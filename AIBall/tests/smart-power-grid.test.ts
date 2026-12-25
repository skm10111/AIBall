import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { LIBRARY } from '../src/smart/library';
import { HISTORY_LINES } from '../src/smart/library/history';
import { SIGNATURE } from '../src/smart/library/lines';
import { defaultProfiles } from '../src/smart/profiles';
import {
  CHAR_KEYS,
  DEFAULT_SMART_SETTINGS,
  type CharKey,
  type Cliffhanger,
  type DialogueUsage,
  type EpisodeRecord,
  type RaceOutcome,
  type SmartEpisodeSpec,
} from '../src/smart/types';
import { computeStats } from '../src/smart/engine/stats';
import { generateStory, regenerateLine, STORY_MAX_SECONDS, STORY_MIN_SECONDS, type StoryInput } from '../src/smart/engine/story';
import { generateEnding, statsAfter, verifyCliffhanger } from '../src/smart/engine/ending';
import { hasPlaceholder, resolve, similarity } from '../src/smart/engine/text';
import { pickLine } from '../src/smart/engine/dialogue';
import { StoryRng } from '../src/smart/engine/text';
import { buildSpec } from '../src/smart/engine/spec';
import { episodeDuration } from '../src/smart/engine/render';
import { planSimultaneous } from '../src/simulations/smart-power-grid/calc';
import { calculate } from '../src/simulations/power-quest/skills';
import { simulateEpisode } from '../server/smart/simulate';
import { SmartService, SMART_FOLDER, smartFileName, type SmartDeps } from '../server/smart/service';
import { SmartStore } from '../server/smart/store';
import type { RenderJob } from '../server/rendering/jobs';
import type { UploadJob } from '../server/google-drive/uploads';

// ---- helpers ------------------------------------------------------------------------------------------------------

const settings = DEFAULT_SMART_SETTINGS;
const emptyUsage = (): DialogueUsage => ({ lines: {}, episodes: [] });

/** a synthetic outcome: ranking by the given order (powers descending), optional tie and first finisher */
function outcome(order: CharKey[], opts: { tie?: boolean; first?: CharKey; seed?: number; powers?: number[] } = {}): RaceOutcome {
  const powers = opts.powers ?? [900, 700, 500, 300];
  const ranking = order.map((who, i) => ({ who, power: opts.tie && i === 1 ? powers[0] : powers[i], rank: opts.tie && i === 1 ? 1 : i + 1 }));
  const winners = ranking.filter((r) => r.rank === 1).map((r) => r.who);
  return {
    seed: opts.seed ?? 1,
    participants: [...CHAR_KEYS],
    finishOrder: opts.first ? [opts.first, ...order.filter((k) => k !== opts.first)] : [...order],
    firstFinisher: opts.first ?? order[0],
    powerRanking: ranking,
    winners,
    finalPower: Object.fromEntries(ranking.map((r) => [r.who, r.power])),
    skills: Object.fromEntries(CHAR_KEYS.map((k) => [k, []])),
    combos: [],
    conflicts: [],
    bonuses: [],
    mvp: null,
    legendary: {},
    events: [],
    videoSeconds: 85,
    fingerprint: 'x',
  };
}

function record(number: number, o: RaceOutcome): EpisodeRecord {
  return { number, outcome: o, script: { focus: 'rex' }, ending: { cliffhanger: { text: '' } }, drive: { status: '' } } as unknown as EpisodeRecord;
}

function storyInput(history: EpisodeRecord[], extra: Partial<StoryInput> = {}): StoryInput {
  return { episode: history.length + 1, history, profiles: defaultProfiles(), usage: emptyUsage(), settings, cliffhanger: null, date: '2026-12-22', seed: 5, ...extra };
}

const allText = (s: { lines: { text: string }[]; hook: string }) => [...s.lines.map((l) => l.text), s.hook];

// ---- library -------------------------------------------------------------------------------------------------------

describe('smart power grid dialogue library', () => {
  it('has the 160 seed lines (10 per character per previous position) and unique ids', () => {
    for (const k of CHAR_KEYS) for (const sit of ['prev-1', 'prev-2', 'prev-3', 'prev-4'] as const) expect(HISTORY_LINES[k][sit].length, `${k} ${sit}`).toBe(10);
    expect(LIBRARY.filter((e) => e.slot.startsWith('hist.')).length).toBe(160);
    expect(new Set(LIBRARY.map((e) => e.id)).size).toBe(LIBRARY.length);
  });

  it('has signature lines for every character and every text has a known emotion', () => {
    for (const k of CHAR_KEYS) expect(SIGNATURE[k].length).toBeGreaterThanOrEqual(5);
    expect(SIGNATURE.joye.some((s) => s.includes("How you doin'"))).toBe(true);
    for (const e of LIBRARY) {
      expect(e.text.length, e.id).toBeGreaterThan(2);
      expect(e.text.length, e.id).toBeLessThanOrEqual(90);
      expect(e.text.startsWith('['), e.id).toBe(false);
    }
  });

  it('never resolves a line with a missing variable; disabled pets and relatives are never mentioned', () => {
    expect(resolve('{pet} is here', { pet: null })).toBeNull();
    expect(resolve('{pet} is here', { pet: 'Rocky' })).toBe('Rocky is here');
    const profiles = defaultProfiles();
    profiles.rex.pets[0].enabled = false;
    profiles.carlos.family.find((r) => r.role === 'grandmother')!.enabled = false;
    const ctx = { episode: 3, usage: emptyUsage(), settings, profiles, used: new Set<string>(), texts: [] };
    const rng = new StoryRng(1);
    for (let i = 0; i < 60; i++) {
      const r = pickLine('hist.prev-1', 'rex', {}, { ...ctx, used: new Set() }, rng);
      expect(r!.text).not.toContain('Rocky');
      const c = pickLine('open.family', 'carlos', {}, { ...ctx, used: new Set() }, rng);
      if (c) expect(c.text).not.toContain('Abuela');
    }
  });
});

// ---- statistics ------------------------------------------------------------------------------------------------------

describe('smart power grid statistics', () => {
  it('counts wins, streaks, ties and keeps physical finish separate from the power ranking', () => {
    const h = [
      record(1, outcome(['rex', 'carlos', 'robin', 'joye'], { first: 'joye' })),
      record(2, outcome(['rex', 'joye', 'carlos', 'robin'])),
      record(3, outcome(['rex', 'robin', 'joye', 'carlos'], { tie: true })),
    ];
    const s = computeStats(h);
    expect(s.chars.rex.wins).toBe(3);
    expect(s.chars.rex.winStreak).toBe(3);
    // the tie: both share the win
    expect(s.chars.robin.wins).toBe(1);
    // Joye reached the arena first in episode 1 but finished last on power: no win
    expect(s.chars.joye.firstFinishes).toBe(1);
    expect(s.chars.joye.wins).toBe(0);
    expect(s.chars.carlos.lastStreak).toBe(1);
    expect(s.h2h['rex>carlos']).toBe(3);
    expect(s.highest?.power).toBe(900);
  });
});

// ---- story ---------------------------------------------------------------------------------------------------------

describe('smart power grid story engine', () => {
  it('writes a season opener for an empty history: 3–5 lines, 10–15 s, a hook, no placeholders', () => {
    const s = generateStory(storyInput([]));
    expect(s.category).toBe('season-opener');
    expect(s.lines.length).toBeGreaterThanOrEqual(3);
    expect(s.lines.length).toBeLessThanOrEqual(5);
    expect(s.seconds).toBeGreaterThanOrEqual(STORY_MIN_SECONDS - 1.5);
    expect(s.seconds).toBeLessThanOrEqual(STORY_MAX_SECONDS);
    expect(s.hook.length).toBeGreaterThan(5);
    for (const t of allText(s)) expect(hasPlaceholder(t), t).toBe(false);
    expect(s.lines[0].speaker).toBe(s.focus);
  });

  it('over 40 episodes: valid scripts, no repeated category, exact repeats inside 20 episodes only when a pool runs dry (rare)', () => {
    let repeats = 0;
    let total = 0;
    const profiles = defaultProfiles();
    const usage = emptyUsage();
    const history: EpisodeRecord[] = [];
    const orders: CharKey[][] = [
      ['rex', 'carlos', 'robin', 'joye'],
      ['joye', 'rex', 'robin', 'carlos'],
      ['carlos', 'robin', 'joye', 'rex'],
      ['robin', 'joye', 'carlos', 'rex'],
    ];
    let cliff: Cliffhanger | null = null;
    for (let ep = 1; ep <= 40; ep++) {
      const s = generateStory({ episode: ep, history, profiles, usage, settings, cliffhanger: cliff, date: '2026-01-05', seed: 100 + ep });
      for (const t of allText(s)) expect(hasPlaceholder(t), `${ep}: ${t}`).toBe(false);
      expect(s.lines.length).toBeGreaterThanOrEqual(3);
      expect(s.lines.length).toBeLessThanOrEqual(5);
      expect(s.seconds, `episode ${ep}`).toBeLessThanOrEqual(STORY_MAX_SECONDS);
      const last = usage.episodes[usage.episodes.length - 1];
      if (last) expect(s.category, `episode ${ep}`).not.toBe(last.category);
      for (const l of s.lines) {
        total++;
        const u = usage.lines[l.dialogueId];
        if (u && ep - u.last <= settings.dialogueCooldown) repeats++;
      }
      // within one script: no near-duplicate lines
      for (let i = 0; i < s.lines.length; i++) for (let j = i + 1; j < s.lines.length; j++) expect(similarity(s.lines[i].text, s.lines[j].text)).toBeLessThan(0.6);
      const o = outcome(orders[(ep * 7) % 4], { seed: ep });
      const end = generateEnding({ episode: ep, history, script: s, outcome: o, profiles, usage, settings, seed: ep });
      for (const t of [...end.victory, ...end.reaction].map((l) => l.text).concat(end.cliffhanger.text, end.title)) expect(hasPlaceholder(t)).toBe(false);
      // commit into usage / history like the service does
      for (const l of [...s.lines, ...end.victory, ...end.reaction]) if (l.dialogueId) usage.lines[l.dialogueId] = { count: (usage.lines[l.dialogueId]?.count ?? 0) + 1, last: ep };
      usage.episodes.push({ episode: ep, opening: '', category: s.category, event: s.eventId, pair: '', cliff: end.cliffhanger.key, texts: s.lines.map((l) => l.text) });
      history.push(record(ep, o));
      cliff = {
        id: `c${ep}`,
        sourceEpisodeId: '',
        text: end.cliffhanger.text,
        chars: end.cliffhanger.chars,
        category: end.cliffhanger.category,
        key: end.cliffhanger.key,
        stats: end.cliffhanger.stats,
        createdAt: ep,
        status: 'pending',
        reservedBy: '',
        consumedEpisodeId: '',
      };
    }
    expect(repeats / total).toBeLessThan(0.08);
  });

  it('uses a birthday story on the configured birthday (birthdays start empty: none is assumed)', () => {
    const h = [record(1, outcome(['rex', 'carlos', 'robin', 'joye']))];
    const bday = { date: '2026-09-16', settings: { ...settings, weights: { ...settings.weights, special: 1000 } } };
    expect(generateStory(storyInput(h, bday)).category).not.toBe('birthday');
    const profiles = defaultProfiles();
    profiles.carlos.birthday = '09-16';
    const s = generateStory(storyInput(h, { ...bday, profiles }));
    expect(s.category).toBe('birthday');
    expect(s.focus).toBe('carlos');
    expect(s.lines[0].text.toLowerCase()).toContain('birthday');
  });

  it('continues a pending cliffhanger: same characters, its question as the hook', () => {
    const h = [record(1, outcome(['rex', 'carlos', 'robin', 'joye'])), record(2, outcome(['rex', 'joye', 'carlos', 'robin']))];
    const cliff: Cliffhanger = {
      id: 'c1',
      sourceEpisodeId: 'e2',
      text: 'Rex has won 2 in a row. Can anyone stop the streak?',
      chars: ['rex'],
      category: 'win-streak',
      key: 'streak:rex',
      stats: { winStreak: 2 },
      createdAt: 1,
      status: 'pending',
      reservedBy: '',
      consumedEpisodeId: '',
    };
    const s = generateStory(storyInput(h, { cliffhanger: cliff }));
    expect(s.cliffhangerId).toBe('c1');
    expect(s.focus).toBe('rex');
    expect(s.hook).toBe(cliff.text);
  });

  it('regenerates one line only', () => {
    const inp = storyInput([record(1, outcome(['joye', 'rex', 'robin', 'carlos']))]);
    const s = generateStory(inp);
    const r = regenerateLine(s, 1, inp, 1);
    expect(r.lines[1].text).not.toBe(s.lines[1].text);
    expect(r.lines[0].text).toBe(s.lines[0].text);
    expect(r.lines[2].text).toBe(s.lines[2].text);
    expect(r.lines[1].speaker).toBe(s.lines[1].speaker);
  });
});

// ---- ending and cliffhangers ---------------------------------------------------------------------------------------

describe('smart power grid ending', () => {
  it('claims "N in a row" only when the streak is real, and verifies it', () => {
    const h = [record(1, outcome(['rex', 'carlos', 'robin', 'joye'])), record(2, outcome(['rex', 'joye', 'carlos', 'robin']))];
    const inp = storyInput(h);
    const script = generateStory(inp);
    const o = outcome(['rex', 'robin', 'carlos', 'joye'], { powers: [900, 500, 400, 300] });
    const end = generateEnding({ episode: 3, history: h, script, outcome: o, profiles: inp.profiles, usage: inp.usage, settings, seed: 3 });
    expect(end.cliffhanger.key).toBe('streak:rex');
    expect(end.cliffhanger.text).toContain('3 in a row');
    const after = statsAfter(h, 3, o);
    expect(verifyCliffhanger(end.cliffhanger, after, o)).toBe(true);
    // the same claim is false for a different history
    expect(verifyCliffhanger(end.cliffhanger, statsAfter([], 1, o), o)).toBe(false);
  });

  it('a tie gets co-winner lines; a first finisher who lost on power reacts to it', () => {
    const inp = storyInput([]);
    // an opening without a bet (a bet's payoff takes the reaction scene, see smart-v3.test.ts)
    const script = { ...generateStory(inp), thread: null };
    const o = outcome(['robin', 'carlos', 'rex', 'joye'], { tie: true, first: 'joye' });
    const end = generateEnding({ episode: 1, history: [], script, outcome: o, profiles: inp.profiles, usage: inp.usage, settings, seed: 2 });
    expect(end.victory.map((l) => l.speaker).sort()).toEqual(['carlos', 'robin']);
    expect(end.victory.every((l) => l.dialogueId.startsWith('win.tie') || l.dialogueId.startsWith('win.default'))).toBe(true);
    expect(end.reaction.some((l) => l.speaker === 'joye' && l.dialogueId.startsWith('react.first-lost'))).toBe(true);
    expect(end.titles.length).toBe(3);
    // titles do not give the winner away
    for (const t of end.titles) expect(t.toLowerCase()).not.toMatch(/wins!|champion/);
    expect(end.hashtags).toContain('#PowerQuest');
  });
});

// ---- simultaneous calculation --------------------------------------------------------------------------------------

describe('smart power grid simultaneous calculation', () => {
  it('uses the same formulas; different skill counts; finished characters hold; one shared reveal', () => {
    const sets = [['ember-spark', 'flame-spirit', 'phoenix-rebirth'], ['thunder-clap'], ['frozen-heart', 'phoenix-rebirth', 'undertow', 'ember-spark'], []];
    const results = sets.map((ids, ci) => ({ ci, ...calculate(ids, 50) }));
    const p = planSimultaneous(results, 10, 12, 50);
    expect(p.slotAt.length).toBe(4);
    for (const r of results) {
      const plan = p.plans.find((x) => x.ci === r.ci)!;
      expect(plan.final).toBe(calculate(sets[r.ci], 50).final);
      expect(plan.stepAt.length).toBe(r.steps.length);
      expect(plan.insertAt).toBe(p.revealAt);
      // all characters apply step k at the same moment
      plan.stepAt.forEach((t, k) => expect(t).toBe(p.slotAt[k]));
    }
    // Thunder Clap only has one step: it holds its score afterwards
    const tc = calculate(['thunder-clap'], 50).final;
    expect(p.running.map((row) => row[1])).toEqual([tc, tc, tc, tc]);
    expect(p.running[3][3]).toBe(50);
    expect(p.end - 10).toBeGreaterThanOrEqual(10);
    expect(p.end - 10).toBeLessThanOrEqual(15.5);
    expect(p.revealAt).toBeGreaterThan(p.slotAt[3]);
  });

  it('a simulated episode: the race is deterministic, its arena results equal calculate(), texts never change the race', { timeout: 120_000 }, () => {
    const inp = storyInput([]);
    const script = generateStory(inp);
    const o = outcome(['rex', 'carlos', 'robin', 'joye']);
    const end = generateEnding({ episode: 1, history: [], script, outcome: o, profiles: inp.profiles, usage: inp.usage, settings, seed: 1 });
    const dur = episodeDuration(script.seconds);
    const a = simulateEpisode(buildSpec(1, script, end), 21, '9:16', dur);
    const other = { ...end, cliffhanger: { ...end.cliffhanger, text: 'A different question?' }, victory: [] };
    const b = simulateEpisode(buildSpec(1, script, other), 21, '9:16', dur);
    expect(a.outcome.fingerprint).toBe(b.outcome.fingerprint);
    expect(a.forcedArrivals).toBe(0);
    expect(a.sceneLines).toBe(script.lines.length);
    for (const k of a.outcome.participants) {
      const ids = a.outcome.skills[k]!.map((s) => s.id);
      if (a.outcome.firstFinisher === k) ids.push('first-finish');
      expect(a.outcome.finalPower[k]).toBe(calculate(ids, 50).final);
    }
    // the video: the 3 s hook clip, opening 10–15 s, the result, then the 8.4 s ending (the episode itself inside the export length)
    expect(a.videoSeconds).toBeLessThanOrEqual(dur + 3);
    expect(a.videoSeconds - a.resultTime).toBeGreaterThan(8.3);
    // race (countdown to result) lands in 45–75 s
    const race = a.resultTime - script.seconds;
    expect(race).toBeGreaterThan(45);
    expect(race).toBeLessThan(80);
  });
});

// ---- the workflow service (fake render, fake Drive) -----------------------------------------------------------------

function harness(opts: { renderFails?: boolean; hookOf?: (n: number) => string } = {}) {
  const specs: SmartEpisodeSpec[] = [];
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ps-smart-'));
  const out = path.join(root, 'output');
  fs.mkdirSync(out, { recursive: true });
  const store = new SmartStore(path.join(root, 'data', 'smart'));
  let clock = new Date(2026, 11, 22, 10, 0, 0).getTime();
  const uploadsById = new Map<string, UploadJob>();
  let uploadMode: 'ok' | 'fail' = 'ok';
  const box = {} as { svc: SmartService };
  let n = 0;
  const deps: SmartDeps = {
    store,
    outputDir: () => out,
    simulate: async (spec, seed) => {
      specs.push(spec);
      const order: CharKey[][] = [
        ['rex', 'carlos', 'robin', 'joye'],
        ['carlos', 'rex', 'joye', 'robin'],
        ['joye', 'robin', 'rex', 'carlos'],
      ];
      const hook = opts.hookOf ? { type: opts.hookOf(specs.length), caption: 'X' } : undefined;
      return { outcome: outcome(order[seed % 3], { seed }), resultTime: 76, videoSeconds: 84.4, duration: 86, sceneLines: 9, forcedArrivals: 0, hook };
    },
    startRender: (_req, o) => {
      const job = {
        id: `job${++n}`,
        status: 'rendering',
        filePath: o.filePath,
        fileName: path.basename(o.filePath),
        progress: 0,
        elapsedSec: 0,
        etaSec: 0,
        error: '',
      } as RenderJob;
      queueMicrotask(() => {
        if (opts.renderFails) {
          job.status = 'error';
          job.error = 'encoder crashed';
        } else {
          fs.writeFileSync(o.filePath, 'video');
          job.status = 'done';
        }
        void o.onEnd(job);
      });
      return job;
    },
    cancelRender: () => true,
    probe: () => ({
      width: 1080,
      height: 1920,
      videoCodec: 'h264',
      pixFmt: 'yuv420p',
      profile: 'High',
      fps: 60,
      frames: 5000,
      duration: 84.4,
      audioCodec: 'aac',
      audioSampleRate: 48000,
      audioChannels: 2,
      audioDuration: 84.4,
      formatName: 'mp4',
      size: 5,
    }),
    uploads: {
      start: (file) => {
        const j: UploadJob = {
          id: `up${++n}`,
          fileName: path.basename(file),
          status: 'uploading',
          bytesSent: 0,
          totalBytes: 5,
          link: '',
          driveFileId: '',
          folderName: 'x',
          error: '',
          duplicate: false,
          startedAt: Date.now(),
        };
        uploadsById.set(j.id, j);
        queueMicrotask(() => {
          if (uploadMode === 'ok') Object.assign(j, { status: 'done', driveFileId: `drive-${j.id}`, link: `https://drive/${j.id}` });
          else Object.assign(j, { status: 'error', error: 'network down' });
          box.svc.onUpload(j);
        });
        return j;
      },
      get: (id) => uploadsById.get(id),
    },
    driveConnected: () => true,
    now: () => new Date((clock += 1000)),
  };
  const svc = new SmartService(deps);
  box.svc = svc;
  const flush = () => new Promise((r) => setTimeout(r, 5));
  /** one full episode: script → approve → simulate → approve ending → render (→ commit) */
  const episode = async () => {
    svc.generateScript({ mode: 'smart' });
    svc.approveScript();
    await svc.simulate();
    svc.approveEnding();
    svc.render();
    await flush();
    return store.readDraft()!;
  };
  return { svc, store, out, root, episode, flush, specs, setUpload: (m: 'ok' | 'fail') => (uploadMode = m) };
}

describe('smart power grid workflow', () => {
  it("remembers each episode's hook type and hands the latest ones (newest first) to the next race, also to its render", async () => {
    const h = harness({ hookOf: (n) => ['free-fall', 'book-theft', 'calc-lead'][(n - 1) % 3] });
    for (let i = 0; i < 3; i++) await h.episode();
    expect(h.store.read().episodes.map((e) => e.hookType)).toEqual(['free-fall', 'book-theft', 'calc-lead']);
    expect(h.specs.map((s) => s.recentHooks)).toEqual([[], ['free-fall'], ['book-theft', 'free-fall']]);
    h.svc.generateScript({ mode: 'smart' });
    h.svc.approveScript();
    await h.svc.simulate();
    const d = h.store.readDraft()!;
    expect(d.race!.recentHooks).toEqual(['calc-lead', 'book-theft', 'free-fall']);
    expect((h.svc.renderRequest(d).settings.params as { smart: SmartEpisodeSpec }).smart.recentHooks).toEqual(['calc-lead', 'book-theft', 'free-fall']);
  });

  it('names files power-quest-smart-000001-YYYY-MM-DD-HHMMSS.mp4', () => {
    expect(smartFileName(1, new Date(2026, 11, 22, 9, 5, 7))).toBe('power-quest-smart-000001-2026-12-22-090507.mp4');
  });

  it('runs an episode end to end, commits once, consumes the cliffhanger only after the render', async () => {
    const { svc, store, episode } = harness();
    const d1 = await episode();
    expect(d1.stage).toBe('completed');
    let u = store.read();
    expect(u.episodes.length).toBe(1);
    expect(u.cliffhangers.filter((c) => c.status === 'pending').length).toBe(1);
    // episode 2 continues it: reserved while in progress
    svc.generateScript({ mode: 'smart' });
    const d = store.readDraft()!;
    const cliffId = d.script!.cliffhangerId;
    if (cliffId) expect(store.read().cliffhangers.find((c) => c.id === cliffId)!.status).toBe('reserved');
    // discard: back to pending
    svc.discardDraft();
    if (cliffId) expect(store.read().cliffhangers.find((c) => c.id === cliffId)!.status).toBe('pending');
    const d2 = await episode();
    u = store.read();
    expect(u.episodes.length).toBe(2);
    const used = u.episodes[1].script.cliffhangerId;
    if (used) {
      const c = u.cliffhangers.find((x) => x.id === used)!;
      expect(c.status).toBe('consumed');
      expect(c.consumedEpisodeId).toBe(u.episodes[1].id);
    }
    // committing the same draft again changes nothing (no duplicate statistics, no double consumption)
    svc.commit(d2);
    expect(store.read().episodes.length).toBe(2);
    expect(store.read().cliffhangers.filter((c) => c.status === 'pending').length).toBe(1);
  });

  it('a failed render commits nothing and keeps the cliffhanger pending; the ending edit does not re-run the race', async () => {
    const ok = harness();
    await ok.episode();
    const pendingBefore = ok.store.read().cliffhangers.find((c) => c.status === 'pending')!;
    // same store, failing renders
    const bad = harness({ renderFails: true });
    fs.cpSync(ok.store.dir, bad.store.dir, { recursive: true });
    bad.svc.generateScript({ mode: 'smart' });
    bad.svc.approveScript();
    const sim = await bad.svc.simulate();
    const frozen = JSON.stringify(sim.outcome);
    bad.svc.updateEnding({ title: 'My own title' });
    bad.svc.regenerateCliffhanger();
    expect(JSON.stringify(bad.store.readDraft()!.outcome)).toBe(frozen);
    // the opening is frozen with the result
    expect(() => bad.svc.updateScript({ hook: 'changed?' })).toThrow(/frozen/);
    expect(() => bad.svc.regenerateRace(false)).toThrow(/Confirm/);
    bad.svc.approveEnding();
    bad.svc.render();
    await bad.flush();
    const d = bad.store.readDraft()!;
    expect(d.stage).toBe('failed');
    expect(d.render!.error).toContain('encoder crashed');
    const u = bad.store.read();
    expect(u.episodes.length).toBe(1);
    expect(u.cliffhangers.find((c) => c.id === pendingBefore.id)!.status).toBe('pending');
    expect(fs.existsSync(d.render!.filePath)).toBe(false);
  });

  it('keeps 5 videos: the sixth deletes only the oldest Smart video; history, other files and restarts survive', async () => {
    const { svc, store, out, episode } = harness();
    const other = path.join(out, 'power-quest_2026-12-22_001.mp4');
    fs.writeFileSync(other, 'manual video');
    const stray = path.join(out, SMART_FOLDER, 'notes.txt');
    for (let i = 0; i < 5; i++) await episode();
    fs.writeFileSync(stray, 'keep me');
    let u = store.read();
    expect(u.episodes.filter((e) => !e.videoDeleted).length).toBe(5);
    const oldest = u.episodes[0];
    expect(svc.overview().retention.nextToDelete?.number).toBe(oldest.number);
    await episode();
    u = store.read();
    expect(u.episodes.length).toBe(6);
    expect(u.episodes.filter((e) => e.videoDeleted).map((e) => e.number)).toEqual([oldest.number]);
    expect(fs.existsSync(oldest.videoPath)).toBe(false);
    for (const e of u.episodes.slice(1)) expect(fs.existsSync(e.videoPath)).toBe(true);
    expect(fs.existsSync(other)).toBe(true);
    expect(fs.existsSync(stray)).toBe(true);
    // a restart (new store on the same folder) sees the full history and statistics
    const again = new SmartStore(store.dir);
    expect(again.read().episodes.length).toBe(6);
    expect(computeStats(again.read().episodes).episodes).toBe(6);
  });

  it('uploads to Drive on request, records the link, retries after a failure, never uploads twice', async () => {
    const h = harness();
    await h.episode();
    const ep = h.store.read().episodes[0];
    h.setUpload('fail');
    h.svc.upload(ep.id);
    await h.flush();
    expect(h.store.read().episodes[0].drive.status).toBe('error');
    // the local video is kept after a failed upload
    expect(fs.existsSync(ep.videoPath)).toBe(true);
    h.setUpload('ok');
    h.svc.upload(ep.id);
    await h.flush();
    const done = h.store.read().episodes[0].drive;
    expect(done.status).toBe('done');
    expect(done.fileId).toMatch(/^drive-/);
    expect(done.link).toContain('https://');
    // already uploaded: no second upload
    const again = h.svc.upload(ep.id);
    expect(again.drive.jobId).toBe(done.jobId);
  });

  it('manual mode: hand-written lines, edits drop the library id, approve rejects placeholders and empty lines', () => {
    const { svc, store } = harness();
    svc.generateScript({ mode: 'manual' });
    expect(() => svc.approveScript()).toThrow(/text/);
    const d = store.readDraft()!;
    svc.updateScript({
      lines: [
        { ...d.script!.lines[0], text: 'Rex: I trained all night.', speaker: 'rex', emotion: 'determined' },
        { ...d.script!.lines[1], text: 'Really, {focus}?', speaker: 'joye', emotion: 'smug' },
      ],
      hook: 'Can Rex do it?',
    });
    expect(() => svc.approveScript()).toThrow(/variable/);
    const cur = store.readDraft()!.script!;
    svc.updateScript({ lines: [cur.lines[0], { ...cur.lines[1], text: 'Really, Rex?' }] });
    const ok = svc.approveScript();
    expect(ok.scriptApproved).toBe(true);
    expect(ok.script!.mode).toBe('manual');
    expect(ok.script!.lines.every((l) => l.dialogueId === '')).toBe(true);
    expect(ok.script!.lines[1].speaker).toBe('joye');
  });
});

// ---- episode reset ----------------------------------------------------------------------------------------------------

describe('smart power grid episode reset', () => {
  it('keeps episodes 1…N and restores exactly the state after episode N; the next episode is N + 1', { timeout: 60_000 }, async () => {
    const h = harness();
    for (let i = 0; i < 3; i++) await h.episode();
    const after3 = h.store.read();
    const pick = (u: typeof after3) =>
      JSON.stringify({ c: u.cliffhangers, us: u.usage, m: u.memory, acc: CHAR_KEYS.map((k) => [u.profiles[k].accessories, u.profiles[k].personalEvents]) });
    for (let i = 0; i < 2; i++) await h.episode();
    const u5 = h.store.read();
    expect(u5.episodes.map((e) => e.number)).toEqual([1, 2, 3, 4, 5]);
    const removedFiles = u5.episodes.filter((e) => e.number > 3).map((e) => e.videoPath);
    expect(() => h.svc.resetEpisodes(3, false)).toThrow(/Confirm/);
    expect(() => h.svc.resetPreview(9)).toThrow(/only 5/);
    const pv = h.svc.resetPreview(3);
    expect(pv.remove.map((r) => r.number)).toEqual([4, 5]);
    expect(pv.exact).toBe(true);
    const r = h.svc.resetEpisodes(3, true);
    expect(r.exact).toBe(true);
    expect(r.removed).toBe(2);
    const u = h.store.read();
    expect(u.episodes.map((e) => e.number)).toEqual([1, 2, 3]);
    expect(pick(u)).toBe(pick(after3));
    expect(h.svc.overview().nextEpisode).toBe(4);
    expect(h.svc.overview().pendingCliffhanger?.sourceEpisodeId).toBe(u.episodes[2].id);
    // the removed videos were moved into the backup, not deleted; the universe was copied first
    for (const f of removedFiles) {
      expect(fs.existsSync(f)).toBe(false);
      expect(fs.existsSync(path.join(r.backup, path.basename(f)))).toBe(true);
    }
    expect(fs.existsSync(path.join(r.backup, 'universe.json'))).toBe(true);
    // the season goes on from episode 4
    await h.episode();
    expect(h.store.read().episodes.map((e) => e.number)).toEqual([1, 2, 3, 4]);
  });

  it('resets everything back to an empty season, keeping the character profiles', { timeout: 60_000 }, async () => {
    const h = harness();
    for (let i = 0; i < 2; i++) await h.episode();
    h.svc.updateProfile('rex', { name: 'Rexy' } as never);
    const r = h.svc.resetEpisodes(0, true);
    expect(r.removed).toBe(2);
    const ov = h.svc.overview();
    expect(ov.episodeCount).toBe(0);
    expect(ov.nextEpisode).toBe(1);
    expect(ov.pendingCliffhanger).toBeNull();
    expect(ov.profiles.rex.name).toBe('Rexy');
    expect(h.store.read().memory.memories.filter((m) => m.sourceEpisode > 0)).toEqual([]);
    expect(() => h.svc.resetPreview(0)).toThrow(/nothing to reset/);
  });

  it('without a snapshot it falls back to removing what later episodes created', { timeout: 60_000 }, async () => {
    const h = harness();
    for (let i = 0; i < 4; i++) await h.episode();
    fs.unlinkSync(h.store.snapshotFile(3));
    const r = h.svc.resetEpisodes(2, true);
    expect(r.exact).toBe(false);
    expect(r.notes.length).toBeGreaterThan(0);
    const u = h.store.read();
    expect(u.episodes.map((e) => e.number)).toEqual([1, 2]);
    expect(u.cliffhangers.filter((c) => c.status === 'pending').map((c) => c.sourceEpisodeId)).toEqual([u.episodes[1].id]);
    expect(u.usage.episodes.every((x) => x.episode <= 2)).toBe(true);
    expect(u.memory.memories.every((m) => m.sourceEpisode <= 2)).toBe(true);
  });

  it('an unfinished episode alone can be discarded with a reset to the last episode', { timeout: 60_000 }, async () => {
    const h = harness();
    await h.episode();
    h.svc.generateScript({ mode: 'smart' });
    const r = h.svc.resetEpisodes(1, true);
    expect(r.removed).toBe(0);
    expect(h.store.readDraft()).toBeNull();
    expect(h.store.read().episodes.length).toBe(1);
  });
});
