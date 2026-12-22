import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { LIBRARY } from '../src/smart/library';
import { OPENERS } from '../src/smart/library/lines';
import { defaultProfiles, OLD_DEFAULT_BIRTHDAYS } from '../src/smart/profiles';
import {
  CHAR_KEYS,
  DEFAULT_SMART_SETTINGS,
  type CharKey,
  type DialogueUsage,
  type EpisodeEnding,
  type EpisodeRecord,
  type EpisodeScript,
  type RaceOutcome,
} from '../src/smart/types';
import { computeStats } from '../src/smart/engine/stats';
import { generateStory, type StoryInput } from '../src/smart/engine/story';
import { cliffOptions, generateEnding, statsAfter, verifyCliffhanger } from '../src/smart/engine/ending';
import { defaultMemoryState, pairKey } from '../src/smart/memory/defaults';
import { applyEpisodeMemory, proposeMemories } from '../src/smart/memory/propose';
import { applyRelationshipChange, rel, RIVALRY_CAP, summarize } from '../src/smart/memory/relationships';
import { memoryCandidates } from '../src/smart/memory/select';
import { continuityProblems } from '../src/smart/memory/validate';
import { emptyRefs, type CharacterMemory, type CharacterPromise, type MemoryState } from '../src/smart/memory/types';
import { createSimulation } from '../src/simulations/registry';
import { SmartPowerGridSimulation } from '../src/simulations/smart-power-grid/simulation';
import { defaultTemplateSettings } from '../src/settings/defaults';
import { SmartService, type SmartDeps } from '../server/smart/service';
import { SmartStore, UNIVERSE_VERSION } from '../server/smart/store';
import { CharacterUniverseService } from '../server/smart/memoryService';
import type { RenderJob } from '../server/rendering/jobs';

// ---- helpers ------------------------------------------------------------------------------------------------------

const settings = DEFAULT_SMART_SETTINGS;
const emptyUsage = (): DialogueUsage => ({ lines: {}, episodes: [] });

function outcome(order: CharKey[], powers = [900, 700, 500, 300]): RaceOutcome {
  const ranking = order.map((who, i) => ({ who, power: powers[i], rank: i + 1 }));
  return {
    seed: 1,
    participants: [...CHAR_KEYS],
    finishOrder: [...order],
    firstFinisher: order[0],
    powerRanking: ranking,
    winners: [order[0]],
    finalPower: Object.fromEntries(ranking.map((r) => [r.who, r.power])),
    skills: {},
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

const record = (number: number, o: RaceOutcome) =>
  ({ number, outcome: o, script: { focus: 'rex' }, ending: { cliffhanger: { text: '' } }, drive: { status: '' } }) as unknown as EpisodeRecord;

/** a history where the given characters won episodes 1..n in order */
const historyOf = (winners: CharKey[]) => winners.map((w, i) => record(i + 1, outcome([w, ...CHAR_KEYS.filter((k) => k !== w)])));

function script(focus: CharKey, extra: Partial<EpisodeScript> = {}): EpisodeScript {
  return {
    mode: 'smart',
    category: 'friendly',
    focus,
    lines: [],
    hook: '',
    cliffhangerId: '',
    eventId: '',
    seconds: 12,
    seed: 1,
    stakes: '',
    responder: '',
    responseKind: '',
    facts: {},
    memory: emptyRefs(),
    ...extra,
  };
}

const emptyEnding = (): EpisodeEnding => ({
  victory: [],
  reaction: [],
  cliffhanger: { text: '', speaker: 'rex', emotion: 'neutral', key: '', category: 'manual', chars: [], stats: {} },
  titles: [],
  title: 't',
  description: '',
  hashtags: [],
});

function promise(k: CharKey, extra: Partial<CharacterPromise> = {}): CharacterPromise {
  return {
    id: `prm-${k}`,
    character: k,
    recipient: 'Abuela Rosa',
    what: 'a trophy',
    description: '',
    sourceEpisode: 1,
    sourceEpisodeId: 'ep-1',
    condition: { kind: 'win' },
    status: 'pending',
    lastReferenced: 1,
    fulfilledEpisode: 0,
    memoryIds: [],
    importance: 80,
    expiresEpisode: 0,
    createdAt: 1,
    progress: [],
    ...extra,
  };
}

function memory(extra: Partial<CharacterMemory>): CharacterMemory {
  return {
    id: 'mem-x',
    sourceEpisodeId: 'ep-2',
    sourceEpisode: 2,
    character: 'rex',
    related: [],
    people: ['Rocky'],
    category: 'pet-incident',
    title: "Rocky steals Rex's lucky cap",
    phrase: 'the day Rocky stole my cap',
    description: '',
    dialogue: '',
    emotion: 'frustrated',
    importance: 80,
    createdAt: 1,
    storyDate: '2026-01-01',
    lastReferenced: 0,
    references: 0,
    cooldown: 0,
    status: 'active',
    arcId: '',
    promiseId: '',
    autoReference: true,
    permanent: false,
    needsResolution: false,
    origin: 'auto',
    ...extra,
  };
}

function storyInput(history: EpisodeRecord[], mem: MemoryState, extra: Partial<StoryInput> = {}): StoryInput {
  return {
    episode: history.length + 1,
    history,
    profiles: defaultProfiles(),
    usage: emptyUsage(),
    settings,
    cliffhanger: null,
    date: '2026-12-22',
    seed: 7,
    memory: mem,
    ...extra,
  };
}

/** weights that make one tier win (the others still exist) */
const only = (tier: keyof typeof settings.weights) => ({
  ...settings,
  weights: Object.fromEntries(Object.keys(settings.weights).map((k) => [k, k === tier ? 1000 : 1])) as typeof settings.weights,
});

/** the service with a fake simulator whose results follow a queue (the race is not what is being tested here) */
function harness(opts: { renderFails?: boolean; root?: string } = {}) {
  const root = opts.root ?? fs.mkdtempSync(path.join(os.tmpdir(), 'ps-memory-'));
  const out = path.join(root, 'output');
  fs.mkdirSync(out, { recursive: true });
  const store = new SmartStore(path.join(root, 'data', 'smart'));
  const queue: CharKey[][] = [];
  let clock = new Date(2026, 11, 22, 10, 0, 0).getTime();
  let n = 0;
  const deps: SmartDeps = {
    store,
    outputDir: () => out,
    simulate: async (_spec, seed) => {
      const order = queue.shift() ?? [CHAR_KEYS[seed % 4], ...CHAR_KEYS.filter((k) => k !== CHAR_KEYS[seed % 4])];
      return { outcome: { ...outcome(order), seed }, resultTime: 76, videoSeconds: 84.4, duration: 86, sceneLines: 9, forcedArrivals: 0 };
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
        if (opts.renderFails) Object.assign(job, { status: 'error', error: 'encoder crashed' });
        else {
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
    uploads: { start: () => ({}) as never, get: () => undefined },
    driveConnected: () => false,
    now: () => new Date((clock += 1000)),
  };
  const svc = new SmartService(deps);
  const mem = new CharacterUniverseService(store);
  const flush = () => new Promise((r) => setTimeout(r, 5));
  const episode = async (order?: CharKey[]) => {
    if (order) queue.push(order);
    svc.generateScript({ mode: 'smart' });
    svc.approveScript();
    await svc.simulate();
    svc.approveEnding();
    svc.render();
    await flush();
    return store.readDraft()!;
  };
  return { svc, mem, store, root, out, episode, flush, queue };
}

const order = (w: CharKey): CharKey[] => [w, ...CHAR_KEYS.filter((k) => k !== w)];
/** an order where `k` finishes in position `pos` (1-based) */
const placed = (k: CharKey, pos: number): CharKey[] => {
  const rest = CHAR_KEYS.filter((x) => x !== k);
  rest.splice(pos - 1, 0, k);
  return rest;
};

// ---- profiles, persistence, migration ------------------------------------------------------------------------------

describe('character universe: profiles and persistence', () => {
  it('starts empty: no memories or promises, six relationships, four running jokes; birthdays wait for the user', () => {
    const { store } = harness();
    const u = store.read();
    expect(u.version).toBe(UNIVERSE_VERSION);
    expect(u.memory.memories).toEqual([]);
    expect(u.memory.promises).toEqual([]);
    expect(Object.keys(u.memory.relationships).sort()).toEqual(['carlos+joye', 'carlos+rex', 'carlos+robin', 'joye+rex', 'joye+robin', 'rex+robin']);
    expect(u.memory.jokes.map((j) => j.owner).sort()).toEqual(['carlos', 'joye', 'rex', 'robin']);
    for (const k of CHAR_KEYS) {
      expect(u.profiles[k].birthday).toBe('');
      expect(u.profiles[k].fears.length).toBeGreaterThan(0);
      expect(u.profiles[k].habits.length).toBeGreaterThan(0);
    }
    expect(u.profiles.carlos.family.map((r) => r.name)).toEqual(expect.arrayContaining(['Abuela Rosa', 'Elena', 'Lucía', 'Mateo']));
    expect(u.profiles.joye.friends[0].name).toBe('Luna');
  });

  it('upgrades a version-1 file: backup first, history kept, unapproved default birthdays cleared, edited ones kept', () => {
    const { store, root } = harness();
    const v1 = store.read() as unknown as Record<string, unknown>;
    delete v1.memory;
    v1.version = 1;
    const profiles = v1.profiles as Record<CharKey, { birthday: string }>;
    for (const k of CHAR_KEYS) profiles[k].birthday = OLD_DEFAULT_BIRTHDAYS[k];
    profiles.rex.birthday = '01-02';
    (v1.episodes as unknown[]).push(record(1, outcome(order('rex'))));
    fs.mkdirSync(store.dir, { recursive: true });
    fs.writeFileSync(store.universeFile, JSON.stringify(v1));
    const again = new SmartStore(store.dir);
    const u = again.read();
    expect(fs.existsSync(path.join(store.dir, 'universe.backup-v1.json'))).toBe(true);
    expect(u.episodes.length).toBe(1);
    expect(u.memory.jokes.length).toBe(4);
    expect(u.profiles.carlos.birthday).toBe('');
    expect(u.profiles.rex.birthday).toBe('01-02');
    expect(root).toBeTruthy();
  });

  it('profile edits (fears, habits, birthday) and manual memories survive a restart', () => {
    const h = harness();
    h.svc.updateProfile('carlos', { birthday: '05-10', fears: ['spiders'], habits: ['hums before races'], emotionalBehaviour: 'cries at weddings' });
    const m = h.mem.addMemory({ character: 'carlos', title: 'Carlos dances at Lucía’s wedding', category: 'family-celebration', importance: 70, related: ['joye'] });
    const restarted = new SmartStore(h.store.dir).read();
    expect(restarted.profiles.carlos.birthday).toBe('05-10');
    expect(restarted.profiles.carlos.fears).toEqual(['spiders']);
    expect(restarted.profiles.carlos.emotionalBehaviour).toBe('cries at weddings');
    expect(restarted.memory.memories.map((x) => x.id)).toEqual([m.id]);
    expect(restarted.memory.memories[0].origin).toBe('manual');
  });

  it('exports and imports the whole universe (versioned), backing the current one up first', async () => {
    const a = harness();
    await a.episode(order('carlos'));
    a.mem.addPromise({ character: 'rex', recipient: 'Mia', what: 'a trophy' });
    const data = JSON.parse(JSON.stringify(a.mem.exportData()));
    expect(data.format).toBe('power-quest-universe');
    expect(data.schema).toBe(UNIVERSE_VERSION);
    const b = harness();
    await b.episode(order('joye'));
    expect(() => b.mem.importData(data, false, false)).toThrow(/Confirm/);
    expect(() => b.mem.importData({ nope: 1 }, true, false)).toThrow(/not a Power Quest/);
    const r = b.mem.importData(data, true, false);
    expect(fs.existsSync(path.join(b.store.dir, r.backup))).toBe(true);
    const u = b.store.read();
    expect(u.episodes.map((e) => e.outcome.winners[0])).toEqual(['carlos']);
    expect(u.memory.promises.map((p) => p.recipient)).toEqual(['Mia']);
  });
});

// ---- automatic memories, promises, workflow ------------------------------------------------------------------------

describe('character memory: automatic creation through the episode workflow', () => {
  it('the first completed episode proposes memories, applies them only at commit, linked to the real episode', async () => {
    const h = harness();
    h.svc.generateScript({ mode: 'smart' });
    h.svc.approveScript();
    h.queue.push(order('robin'));
    const d = await h.svc.simulate();
    const first = d.proposals!.memories.find((m) => m.memory.category === 'first-victory');
    expect(first?.memory.character).toBe('robin');
    expect(h.store.read().memory.memories.length).toBe(0); // nothing before the render
    h.svc.approveEnding();
    h.svc.render();
    await h.flush();
    const u = h.store.read();
    const mem = u.memory.memories.find((m) => m.category === 'first-victory')!;
    expect(mem.sourceEpisodeId).toBe(u.episodes[0].id);
    expect(mem.permanent).toBe(true);
  });

  it('unticked proposals are not saved; edited ones are saved as edited', async () => {
    const h = harness();
    h.svc.generateScript({ mode: 'smart' });
    h.svc.approveScript();
    h.queue.push(order('joye'));
    const d = await h.svc.simulate();
    const n = d.proposals!.memories.length;
    expect(n).toBeGreaterThan(0);
    h.svc.updateProposals({
      memories: d.proposals!.memories.map((m, i) => ({ ...m, accept: i === 0, memory: { ...m.memory, title: i === 0 ? 'Edited title' : m.memory.title } })),
    });
    h.svc.approveEnding();
    h.svc.render();
    await h.flush();
    const titles = h.store
      .read()
      .memory.memories.filter((m) => m.category !== 'storyline')
      .map((m) => m.title);
    expect(titles).toEqual(['Edited title']);
  });

  it('a failed render creates no memory; a retry or a second commit never duplicates one', async () => {
    const ok = harness();
    await ok.episode(order('rex'));
    const before = JSON.stringify(ok.store.read().memory.memories);
    const bad = harness({ renderFails: true });
    fs.cpSync(ok.store.dir, bad.store.dir, { recursive: true });
    bad.queue.push(order('carlos'));
    bad.svc.generateScript({ mode: 'smart' });
    bad.svc.approveScript();
    await bad.svc.simulate();
    bad.svc.approveEnding();
    bad.svc.render();
    await bad.flush();
    expect(bad.store.readDraft()!.stage).toBe('failed');
    expect(JSON.stringify(bad.store.read().memory.memories)).toBe(before);
    // the same draft committed twice (a retried render that finished twice): applied once
    const d = (await ok.episode(order('carlos')))!;
    const count = ok.store.read().memory.memories.length;
    const rels = JSON.stringify(ok.store.read().memory.relationships);
    ok.svc.commit(d);
    expect(ok.store.read().memory.memories.length).toBe(count);
    expect(JSON.stringify(ok.store.read().memory.relationships)).toBe(rels);
  });

  it('deleting old videos (retention) never touches memories, promises or arcs', async () => {
    const h = harness();
    for (let i = 0; i < 6; i++) await h.episode(order(CHAR_KEYS[i % 4]));
    const u = h.store.read();
    expect(u.episodes.filter((e) => e.videoDeleted).length).toBe(1);
    const ids = u.memory.memories.map((m) => m.id);
    expect(ids.length).toBeGreaterThan(0);
    // every first victory is still there, including the one from the deleted video's episode
    expect(
      u.memory.memories
        .filter((m) => m.category === 'first-victory')
        .map((m) => m.character)
        .sort(),
    ).toEqual([...CHAR_KEYS].sort());
    expect(new SmartStore(h.store.dir).read().memory.memories.map((m) => m.id)).toEqual(ids);
  });

  it('a hand-made event is used by the next script, then becomes a memory and a promise', async () => {
    const h = harness();
    await h.episode(order('rex'));
    const ev = h.mem.addEvent({
      character: 'carlos',
      line: "[caring] Today is Abuela Rosa's birthday.",
      stakes: "Abuela Rosa's birthday",
      kinds: ['memory', 'promise'],
      memoryCategory: 'family-celebration',
      promise: { recipient: 'Abuela Rosa', what: 'a birthday trophy', condition: { kind: 'win' } },
    });
    h.mem.setNext({ kind: 'event', id: ev.id });
    h.svc.generateScript({ mode: 'smart' });
    const s = h.store.readDraft()!.script!;
    expect(s.lines[0].text).toBe("Today is Abuela Rosa's birthday.");
    expect(s.focus).toBe('carlos');
    expect(s.memory!.eventId).toBe(ev.id);
    h.svc.approveScript();
    h.queue.push(placed('carlos', 3));
    await h.svc.simulate();
    h.svc.approveEnding();
    h.svc.render();
    await h.flush();
    const m = h.store.read().memory;
    expect(m.events[0].status).toBe('used');
    expect(m.memories.some((x) => x.category === 'family-celebration' && x.character === 'carlos')).toBe(true);
    expect(m.promises.find((p) => p.recipient === 'Abuela Rosa')!.status).toBe('pending');
    expect(m.next.eventId).toBe('');
  });
});

describe('character memory: promises', () => {
  const mem = () => {
    const m = defaultMemoryState();
    m.promises.push(promise('carlos'));
    return m;
  };

  it('stays pending after losses, shows progress after a second place, and is kept only by a real win', () => {
    const m = mem();
    const history = historyOf(['rex', 'joye', 'robin', 'rex']);
    // a loss: no fulfilment; a second place: progress "almost"
    const lose = proposeMemories({
      episode: 5,
      draftId: 'd5aaaa',
      date: '',
      history,
      script: script('carlos', { memory: { ...emptyRefs(), promiseId: 'prm-carlos' } }),
      outcome: outcome(placed('carlos', 2)),
      ending: emptyEnding(),
      profiles: defaultProfiles(),
      memory: m,
    });
    expect(lose.promiseUpdates).toEqual([expect.objectContaining({ id: 'prm-carlos', status: 'in-progress' })]);
    expect(lose.memories.some((x) => x.memory.category === 'promise-fulfilled')).toBe(false);
    applyEpisodeMemory(m, lose, script('carlos', { memory: { ...emptyRefs(), promiseId: 'prm-carlos' } }), 5, 'ep-5');
    expect(m.promises[0].status).toBe('in-progress');
    expect(m.promises[0].progress[0].note).toContain('Almost');
    // the win keeps it: a memory-aware victory line, a permanent memory, not open any more
    const h2 = [...history, record(5, outcome(placed('carlos', 2)))];
    const o = outcome(order('carlos'));
    const ending = generateEnding({
      episode: 6,
      history: h2,
      script: script('carlos', { memory: { ...emptyRefs(), promiseId: 'prm-carlos' } }),
      outcome: o,
      profiles: defaultProfiles(),
      usage: emptyUsage(),
      settings,
      seed: 3,
      memory: m,
    });
    expect(ending.victory[0].dialogueId).toMatch(/^mem\.win\.promise\.carlos/);
    expect(ending.victory[0].text).toContain('Abuela Rosa');
    const win = proposeMemories({ episode: 6, draftId: 'd6aaaa', date: '', history: h2, script: script('carlos'), outcome: o, ending, profiles: defaultProfiles(), memory: m });
    expect(win.promiseUpdates[0]).toMatchObject({ id: 'prm-carlos', status: 'fulfilled' });
    applyEpisodeMemory(m, win, script('carlos'), 6, 'ep-6');
    expect(m.promises[0].status).toBe('fulfilled');
    expect(m.promises[0].fulfilledEpisode).toBe(6);
    const kept = m.memories.find((x) => x.category === 'promise-fulfilled')!;
    expect(kept.permanent).toBe(true);
    // never treated as open again: no promise cliffhanger, no promise story, the validator refuses it
    const after = statsAfter(h2, 6, o);
    const ci = {
      episode: 7,
      history: [...h2, record(6, o)],
      script: script('rex'),
      outcome: outcome(order('rex')),
      profiles: defaultProfiles(),
      usage: emptyUsage(),
      settings,
      seed: 1,
      memory: m,
    };
    expect(cliffOptions(ci, after).some((c) => c.key.startsWith('promise:'))).toBe(false);
    expect(memoryCandidates(storyInput([...h2, record(6, o)], m), computeStats([...h2, record(6, o)])).some((c) => c.refs?.promiseId)).toBe(false);
    const errs = continuityProblems({
      script: script('carlos', { memory: { ...emptyRefs(), promiseId: 'prm-carlos' } }),
      profiles: defaultProfiles(),
      memory: m,
      history: h2,
      before: computeStats(h2),
    });
    expect(errs.join(' ')).toMatch(/fulfilled/);
  });

  it('a losing focus with an open promise reacts to it; the cliffhanger can ask about it (verified)', () => {
    const m = mem();
    const history = historyOf(['rex', 'joye']);
    const o = outcome(placed('carlos', 3));
    const s = script('carlos', { memory: { ...emptyRefs(), promiseId: 'prm-carlos' }, stakes: 'my promise to Abuela Rosa' });
    const e = generateEnding({ episode: 3, history, script: s, outcome: o, profiles: defaultProfiles(), usage: emptyUsage(), settings, seed: 1, memory: m });
    expect(e.reaction[0].speaker).toBe('carlos');
    expect(e.reaction[0].dialogueId).toMatch(/^mem\.react\.promise-lost/);
    const after = statsAfter(history, 3, o);
    const inp = { episode: 3, history, script: s, outcome: o, profiles: defaultProfiles(), usage: emptyUsage(), settings, seed: 1, memory: m };
    const c = cliffOptions(inp, after).find((x) => x.key === 'promise:prm-carlos')!;
    expect(c.text).toBe('Carlos still owes Abuela Rosa a trophy.');
    expect(verifyCliffhanger(c, after, o, m)).toBe(true);
    // a result that keeps it makes the same question false
    expect(verifyCliffhanger(c, statsAfter(history, 3, outcome(order('carlos'))), outcome(order('carlos')), m)).toBe(false);
  });

  it('a promise-making opener creates the promise (and a promise arc) at commit', () => {
    const m = defaultMemoryState();
    const id = LIBRARY.find((e) => e.event === 'carlos-promise-abuela-trophy')!.id;
    const s = script('carlos', {
      category: 'commitment',
      eventId: 'carlos-promise-abuela-trophy',
      stakes: 'my promise to Abuela',
      lines: [
        {
          id: 'l',
          seq: 1,
          speaker: 'carlos',
          text: 'I promised Abuela my next trophy would be hers.',
          emotion: 'determined',
          expression: 'angry',
          action: 'lean',
          duration: 2,
          sound: '',
          dialogueId: id,
        },
      ],
    });
    const p = proposeMemories({
      episode: 5,
      draftId: 'abcdef',
      date: '',
      history: historyOf(['rex', 'rex', 'joye', 'robin']),
      script: s,
      outcome: outcome(placed('carlos', 4)),
      ending: emptyEnding(),
      profiles: defaultProfiles(),
      memory: m,
    });
    expect(p.newPromises[0].promise).toMatchObject({ character: 'carlos', recipient: 'Abuela Rosa', what: 'a trophy', status: 'pending' });
    expect(p.newArcs.some((a) => a.arc.type === 'promise')).toBe(true);
    applyEpisodeMemory(m, p, s, 5, 'ep-5');
    expect(m.promises.length).toBe(1);
    expect(m.arcs.find((a) => a.type === 'promise')!.promiseId).toBe(m.promises[0].id);
    expect(m.memories.find((x) => x.category === 'promise-made')!.status).toBe('unresolved');
  });
});

// ---- arcs, relationships, jokes, callbacks -------------------------------------------------------------------------

describe('character memory: story arcs', () => {
  it('"learning to accept defeat" starts after three losses, develops, and ends only with a real win', () => {
    const m = defaultMemoryState();
    const P = defaultProfiles();
    const h = historyOf(['rex', 'joye', 'robin']);
    const o4 = outcome(placed('rex', 2));
    const p4 = proposeMemories({
      episode: 4,
      draftId: 'aaaaaa',
      date: '',
      history: h,
      script: script('joye'),
      outcome: { ...o4, winners: [o4.powerRanking[0].who] },
      ending: emptyEnding(),
      profiles: P,
      memory: m,
    });
    const arc = p4.newArcs.find((a) => a.arc.type === 'accept-defeat')!;
    expect(arc.arc.character).toBe('rex');
    applyEpisodeMemory(m, p4, script('joye'), 4, 'ep-4');
    const a = m.arcs.find((x) => x.type === 'accept-defeat')!;
    expect(a.status).toBe('active');
    // more losses: it develops, never ends
    let hist = [...h, record(4, o4)];
    for (let ep = 5; ep <= 8; ep++) {
      const o = outcome(placed('rex', 3));
      const p = proposeMemories({
        episode: ep,
        draftId: `ep${ep}xxx`,
        date: '',
        history: hist,
        script: script('rex', { memory: { ...emptyRefs(), arcId: a.id } }),
        outcome: o,
        ending: emptyEnding(),
        profiles: P,
        memory: m,
      });
      applyEpisodeMemory(m, p, script('rex', { memory: { ...emptyRefs(), arcId: a.id } }), ep, `ep-${ep}`);
      hist = [...hist, record(ep, o)];
      expect(m.arcs.find((x) => x.id === a.id)!.status).toBe('active');
    }
    expect(m.arcs.find((x) => x.id === a.id)!.stage).toBeGreaterThanOrEqual(2);
    // the win resolves it and is remembered for good
    const win = outcome(order('rex'));
    const p9 = proposeMemories({ episode: 9, draftId: 'ep9xxx', date: '', history: hist, script: script('rex'), outcome: win, ending: emptyEnding(), profiles: P, memory: m });
    applyEpisodeMemory(m, p9, script('rex'), 9, 'ep-9');
    const done = m.arcs.find((x) => x.id === a.id)!;
    expect(done.status).toBe('resolved');
    expect(done.resolvedEpisode).toBe(9);
    expect(m.memories.some((x) => x.category === 'storyline' && x.arcId === a.id && x.permanent)).toBe(true);
  });

  it('respects the active-arc limit (extra arcs wait as planned) and the user can pause / resume / resolve', () => {
    const h = harness();
    const ids = [1, 2, 3, 4].map((i) => h.mem.addArc({ character: CHAR_KEYS[i % 4], title: `Arc ${i}` }).id);
    const m = h.store.read().memory;
    expect(m.arcs.filter((a) => a.status === 'active').length).toBe(3);
    expect(m.arcs.find((a) => a.id === ids[3])!.status).toBe('planned');
    expect(() => h.mem.setArcStatus(ids[3], 'active')).toThrow(/active story arcs/);
    h.mem.setArcStatus(ids[0], 'paused');
    h.mem.setArcStatus(ids[3], 'active');
    h.mem.setArcStatus(ids[1], 'resolved', 'Done by hand');
    const after = h.store.read().memory.arcs;
    expect(after.find((a) => a.id === ids[1])!).toMatchObject({ status: 'resolved', outcome: 'Done by hand' });
    expect(after.find((a) => a.id === ids[3])!.status).toBe('active');
  });
});

describe('character memory: relationships', () => {
  it('changes gradually, caps rivalry (no permanent hostility) and summarises in plain words', () => {
    const m = defaultMemoryState();
    const k = pairKey('rex', 'joye');
    const start = m.relationships[k].scores.rivalry;
    applyRelationshipChange(m, k, { rivalry: 50 }, 1, 'race', 'x');
    expect(m.relationships[k].scores.rivalry).toBe(start + 4);
    for (let i = 0; i < 40; i++) applyRelationshipChange(m, k, { rivalry: 4 }, i + 2, 'race', 'x');
    expect(m.relationships[k].scores.rivalry).toBe(RIVALRY_CAP);
    // rivalry pulled respect up along the way
    expect(m.relationships[k].scores.respect).toBeGreaterThanOrEqual(RIVALRY_CAP - 25);
    expect(summarize(m.relationships[k])).toMatch(/^Strong competitive rivalry with mutual respect/);
    expect(summarize(rel(defaultMemoryState(), 'carlos', 'robin'))).toMatch(/friends/);
  });

  it('a support line, an encouragement and a close finish move the right pairs a little', () => {
    const m = defaultMemoryState();
    const s = script('carlos', { responder: 'robin', responseKind: 'support', memory: { ...emptyRefs(), pair: pairKey('rex', 'carlos'), pairKind: 'encourage', pairFrom: 'rex' } });
    const p = proposeMemories({
      episode: 3,
      draftId: 'xxxxxx',
      date: '',
      history: historyOf(['rex', 'joye']),
      script: s,
      outcome: outcome(['joye', 'rex', 'robin', 'carlos'], [900, 890, 500, 300]),
      ending: emptyEnding(),
      profiles: defaultProfiles(),
      memory: m,
    });
    const by = (pair: string) => p.relationships.find((r) => r.pair === pair)!;
    expect(by('carlos+robin').changes.friendship).toBeGreaterThan(0);
    expect(by('carlos+rex').changes.trust).toBeGreaterThan(0);
    expect(by('joye+rex').changes.respect).toBeGreaterThan(0);
    // the encouragement is remembered from the encouraged character's side
    const enc = p.memories.find((x) => x.memory.category === 'encouragement')!;
    expect(enc.memory).toMatchObject({ character: 'carlos', related: ['rex'] });
  });

  it('relationships steer who answers: a pair that teases a lot answers with teasing more often', () => {
    const m = defaultMemoryState();
    m.relationships[pairKey('rex', 'joye')].scores.teasing = 95;
    m.relationships[pairKey('rex', 'carlos')].scores.teasing = 5;
    m.relationships[pairKey('rex', 'robin')].scores.teasing = 5;
    let joye = 0;
    const h = historyOf(['joye', 'robin', 'carlos']);
    for (let seed = 1; seed <= 60; seed++) {
      const s = generateStory(storyInput(h, m, { seed, settings: only('recent'), category: 'second-place' }));
      if (s.focus === 'rex' && s.responder === 'joye') joye++;
    }
    expect(joye).toBeGreaterThan(0);
  });
});

describe('character memory: callbacks, running jokes, disabled and archived memories', () => {
  it('brings back a meaningful memory many episodes later, understandable on its own', () => {
    const m = defaultMemoryState();
    m.memories.push(memory({}));
    const h = historyOf(Array.from({ length: 34 }, (_, i) => CHAR_KEYS[i % 4]));
    const s = generateStory(storyInput(h, m, { settings: only('memory') }));
    expect(s.memory!.memoryIds).toEqual(['mem-x']);
    expect(s.category).toBe('memory');
    expect(s.focus).toBe('rex');
    expect(s.lines.some((l) => l.text.includes('the day Rocky stole my cap'))).toBe(true);
    // only one old memory in an opening
    expect(s.memory!.memoryIds.length).toBe(1);
  });

  it('never uses a disabled memory; an archived one only occasionally (lower weight); cooldowns hold', () => {
    const h = historyOf(Array.from({ length: 30 }, (_, i) => CHAR_KEYS[i % 4]));
    const stats = computeStats(h);
    const m = defaultMemoryState();
    m.memories.push(memory({ id: 'off', status: 'disabled' }), memory({ id: 'old', status: 'archived' }), memory({ id: 'live' }), memory({ id: 'recent', lastReferenced: 29 }));
    const c = memoryCandidates(storyInput(h, m), stats).filter((x) => x.refs?.memoryIds?.length);
    const ids = c.map((x) => x.refs!.memoryIds![0]);
    expect(ids).not.toContain('off');
    expect(ids).not.toContain('recent');
    expect(c.find((x) => x.refs!.memoryIds![0] === 'old')!.weight!).toBeLessThan(c.find((x) => x.refs!.memoryIds![0] === 'live')!.weight!);
    const svc = harness();
    svc.mem.addMemory({ character: 'rex', title: 'x', status: 'disabled' });
    const dis = svc.store.read().memory.memories[0];
    expect(() => svc.mem.setNext({ kind: 'memory', id: dis.id })).toThrow(/cannot be used/);
  });

  it('a running joke is told with a different variation each time and waits for its cooldown', () => {
    const m = defaultMemoryState();
    const h = historyOf(['rex', 'joye', 'robin', 'carlos']);
    const first = generateStory(storyInput(h, m, { settings: only('joke') }));
    expect(first.category).toBe('running-joke');
    const jid = first.memory!.jokeId;
    const v1 = first.memory!.jokeVariation;
    applyEpisodeMemory(m, null, first, 5, 'ep-5');
    const j = m.jokes.find((x) => x.id === jid)!;
    expect(j.originalEpisode).toBe(5);
    // inside the cooldown the joke is not offered
    expect(memoryCandidates(storyInput(historyOf(['rex', 'joye', 'robin', 'carlos', 'rex']), m), computeStats(h)).some((c) => c.refs?.jokeId === jid)).toBe(false);
    // after it, it returns with another variation
    const later = historyOf(Array.from({ length: 5 + j.cooldown }, (_, i) => CHAR_KEYS[i % 4]));
    const again = memoryCandidates(storyInput(later, m), computeStats(later)).find((c) => c.refs?.jokeId === jid)!;
    expect(again.refs!.jokeVariation).not.toBe(v1);
  });

  it('a pet joke is not told when the pet is switched off', () => {
    const m = defaultMemoryState();
    const P = defaultProfiles();
    P.rex.pets[0].enabled = false;
    const h = historyOf(['rex', 'joye']);
    const c = memoryCandidates({ ...storyInput(h, m), profiles: P }, computeStats(h));
    const rexJoke = c.find((x) => x.refs?.jokeId === 'joke-rex-pet');
    expect(rexJoke).toBeUndefined();
  });
});

// ---- continuity, long runs, scope ------------------------------------------------------------------------------------

describe('character continuity', () => {
  const base = (lines: Array<[CharKey, string]>, extra: Partial<EpisodeScript> = {}) =>
    script(lines[0][0], {
      lines: lines.map(([speaker, text], i) => ({
        id: `l${i}`,
        seq: i + 1,
        speaker,
        text,
        emotion: 'neutral',
        expression: 'normal',
        action: 'none',
        duration: 2,
        sound: '',
        dialogueId: '',
      })),
      ...extra,
    });
  const check = (s: EpisodeScript, P = defaultProfiles(), m = defaultMemoryState(), h = historyOf(['rex', 'rex'])) =>
    continuityProblems({ script: s, profiles: P, memory: m, history: h, before: computeStats(h) });

  it('rejects relatives that do not exist, switched-off names, unsupported streaks and promises never made', () => {
    expect(check(base([['robin', 'My grandmother will be proud.']])).join(' ')).toMatch(/no grandmother/);
    const P = defaultProfiles();
    P.rex.family = P.rex.family.map((r) => (r.name === 'Mia' ? { ...r, enabled: false } : r));
    expect(check(base([['rex', 'Mia is watching today.']]), P).join(' ')).toMatch(/Mia.*switched off/);
    expect(check(base([['joye', 'Five in a row, baby.']])).join(' ')).toMatch(/five in a row/i);
    expect(check(base([['rex', 'Two in a row. Make it three in a row?']])).length).toBe(0);
    expect(check(base([['rex', 'I have to keep my promise to Mia.']])).join(' ')).toMatch(/never made/);
    const m = defaultMemoryState();
    m.promises.push(promise('rex', { recipient: 'Mia' }));
    expect(check(base([['rex', 'I have to keep my promise to Mia.']]), defaultProfiles(), m)).toEqual([]);
  });

  it('flags a memory from an episode that was never completed', () => {
    const m = defaultMemoryState();
    m.memories.push(memory({ id: 'ghost', sourceEpisode: 9 }));
    expect(check(base([['rex', 'Hi.']], { memory: { ...emptyRefs(), memoryIds: ['ghost'] } }), defaultProfiles(), m).join(' ')).toMatch(/never completed/);
  });

  it('over 60 connected episodes: every generated script passes continuity, memories accumulate, nothing is lost', { timeout: 120_000 }, () => {
    const m = defaultMemoryState();
    m.promises.push(promise('carlos', { sourceEpisode: 0, lastReferenced: 0 }));
    const P = defaultProfiles();
    let history: EpisodeRecord[] = [];
    const usage = emptyUsage();
    const cats = new Set<string>();
    for (let ep = 1; ep <= 60; ep++) {
      const inp = { ...storyInput(history, m, { seed: ep * 31 }), usage };
      const s = generateStory(inp);
      cats.add(s.category);
      const before = computeStats(history);
      expect(continuityProblems({ script: s, profiles: P, memory: m, history, before }), `episode ${ep} opening`).toEqual([]);
      const w = CHAR_KEYS[(ep * 7 + (ep % 3)) % 4];
      const o = outcome(order(w));
      const e = generateEnding({ episode: ep, history, script: s, outcome: o, profiles: P, usage, settings, seed: ep, memory: m });
      expect(continuityProblems({ script: s, ending: e, profiles: P, memory: m, history, before, after: statsAfter(history, ep, o), outcome: o }), `episode ${ep} ending`).toEqual(
        [],
      );
      const prop = proposeMemories({ episode: ep, draftId: `d${ep}xxxxx`, date: '', history, script: s, outcome: o, ending: e, profiles: P, memory: m });
      applyEpisodeMemory(m, prop, s, ep, `ep-${ep}`);
      history = [...history, { ...record(ep, o), script: s, ending: e } as EpisodeRecord];
      usage.episodes.push({
        episode: ep,
        opening: '',
        category: s.category,
        event: s.eventId,
        pair: '',
        cliff: e.cliffhanger.key,
        texts: [...s.lines, ...e.victory, ...e.reaction].map((l) => l.text),
      });
      for (const l of [...s.lines, ...e.victory, ...e.reaction]) if (l.dialogueId) usage.lines[l.dialogueId] = { count: (usage.lines[l.dialogueId]?.count ?? 0) + 1, last: ep };
    }
    expect(m.memories.length).toBeGreaterThan(10);
    expect(m.arcs.filter((a) => a.status === 'active').length).toBeLessThanOrEqual(m.settings.maxActiveArcs);
    // memory stories appear among the race-history ones
    expect([...cats].some((c) => ['promise', 'memory', 'relationship', 'running-joke', 'story-arc'].includes(c))).toBe(true);
    // the Carlos promise is either still open or was kept by a real Carlos win
    const p = m.promises.find((x) => x.id === 'prm-carlos')!;
    if (p.status === 'fulfilled') expect(history[p.fulfilledEpisode - 1].outcome.winners).toContain('carlos');
    else expect(['pending', 'in-progress']).toContain(p.status);
  });
});

describe('scope', () => {
  it('no transformation stories, lines or cliffhangers exist; the Manual Power Quest template is unchanged', () => {
    expect(OPENERS['new-form']).toBeUndefined();
    expect(OPENERS.transformation).toBeUndefined();
    expect(LIBRARY.some((e) => /^open\.(new-form|transformation)/.test(e.slot))).toBe(false);
    expect(LIBRARY.some((e) => (e as { grants?: { form?: string } }).grants?.form)).toBe(false);
    const sim = createSimulation('power-quest', defaultTemplateSettings('power-quest'), '9:16', 60) as unknown as { inner: object };
    expect(sim.inner).not.toBeInstanceOf(SmartPowerGridSimulation);
    expect(sim.inner.constructor.name).toBe('PowerQuestSimulation');
  });
});
