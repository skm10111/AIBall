/**
 * Smart Power Grid: where the story is told (before the race, in the break room, both, nowhere), the black hole in
 * the middle of the race, the story sound effects and the opening title.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { isMusic, MUSIC_BARS, MUSIC_BASE, soundBuffer } from '../src/engine/audio/sounds';
import { SFX, SFX_BASE, SFX_COUNT } from '../src/engine/audio/sfx';
import { COUNTDOWN_SECONDS } from '../src/engine/core/countdownIntro';
import { PHYSICS_HZ } from '../src/engine/physics/world';
import { planPresentation } from '../src/engine/presentation/plan';
import { createSimulation } from '../src/simulations/registry';
import { timeBreak } from '../src/simulations/smart-power-grid/breakRoom';
import { hookCandidates, HOOK_LEAD, HOOK_SECONDS } from '../src/simulations/smart-power-grid/hookDirector';
import { titleRows } from '../src/simulations/smart-power-grid/openingTitle';
import type { SmartPowerGridSimulation } from '../src/simulations/smart-power-grid/simulation';
import { breakLinesSeconds, generateBreak } from '../src/smart/engine/breakRoom';
import { BREAK_LINES_SECONDS, BREAK_ROOM, BREAK_SECONDS, SHORT_BREAK } from '../src/smart/engine/breakTiming';
import { extractOutcome } from '../src/smart/engine/outcome';
import { episodeDuration, episodeSettings } from '../src/smart/engine/render';
import { addLineSounds, petIn } from '../src/smart/engine/sfx';
import { buildSpec } from '../src/smart/engine/spec';
import { generateStory, makeLine } from '../src/smart/engine/story';
import { activeThread } from '../src/smart/engine/thread';
import { defaultProfiles } from '../src/smart/profiles';
import {
  CHAR_KEYS,
  CLASSIC_FORMAT,
  DEFAULT_FORMAT,
  DEFAULT_SMART_SETTINGS,
  DEFAULT_TITLE,
  type EpisodeEnding,
  type EpisodeFormat,
  type EpisodeScript,
  type RaceOutcome,
  type SmartEpisodeSpec,
} from '../src/smart/types';
import { simulateEpisode } from '../server/smart/simulate';
import { SmartService, type SmartDeps } from '../server/smart/service';
import { formatOf, SmartStore } from '../server/smart/store';

const profiles = defaultProfiles();
const usage = () => ({ lines: {}, episodes: [] });
const story = (seed: number, episode = 3): EpisodeScript =>
  generateStory({ episode, history: [], profiles, usage: usage(), settings: DEFAULT_SMART_SETTINGS, cliffhanger: null, date: '2026-12-24', seed });
const middle: EpisodeFormat = { ...DEFAULT_FORMAT, startStory: false, midStory: true };
const both: EpisodeFormat = { ...DEFAULT_FORMAT, startStory: true, midStory: true };
const race = (order = [...CHAR_KEYS]): RaceOutcome => ({ participants: [...CHAR_KEYS], breakRoom: { t: 20, order, power: {} } }) as unknown as RaceOutcome;
const breakOf = (script: EpisodeScript, format: EpisodeFormat, seed: number, order = [...CHAR_KEYS]) =>
  generateBreak({ episode: 3, script, outcome: race(order), format, ending: [], profiles, usage: usage(), settings: DEFAULT_SMART_SETTINGS, seed });
const noEnding = { victory: [], reaction: [], cliffhanger: { text: '', speaker: 'rex', emotion: 'neutral' } } as unknown as EpisodeEnding;

describe('story sound effects', () => {
  it('follow the music bars, are audible, never clip, and are no music', () => {
    expect(SFX_BASE).toBe(MUSIC_BASE + MUSIC_BARS);
    for (let k = 0; k < SFX_COUNT; k++) {
      const b = soundBuffer('cue', SFX_BASE + k, 24000);
      let peak = 0;
      for (const v of b) peak = Math.max(peak, Math.abs(v));
      expect(peak, `effect ${k}`).toBeGreaterThan(0.3);
      expect(peak, `effect ${k}`).toBeLessThan(0.7);
      expect(Math.abs(b[b.length - 1])).toBeLessThan(0.01);
      expect(isMusic({ type: 'cue', variant: SFX_BASE + k })).toBe(false);
    }
  });

  it('a dog or a cat answers when it is mentioned (hot dogs are food), a punchline gets a laugh', () => {
    expect(petIn('My dog walks faster!')).toBe('dog');
    expect(petIn('I got two hot dogs in one bun.')).toBeNull();
    expect(petIn('A category of its own')).toBeNull();
    expect(petIn("That's Rocky! My biggest fan!", [{ name: 'Rocky', kind: 'dog' }])).toBe('dog');
    const l = (text: string, id: string) => makeLine(1, 1, 'rex', text, 'neutral', id);
    const s = addLineSounds([l('Rocky is my coach.', 'v.pet.say.rex.05'), l('Plain.', 'v.money.say.rex.01'), l('Ha.', 'v.roast.joye.rex.01'), l('Mine.', '')], profiles).map(
      (x) => x.sound,
    );
    expect(s).toEqual(['dog', '', 'big laugh', '']);
    // a pet that is switched off is not heard by name
    const off = defaultProfiles();
    off.rex.pets[0].enabled = false;
    expect(addLineSounds([l('Rocky is my coach.', 'v.money.say.rex.05')], off)[0].sound).toBe('');
  });
});

describe('opening title', () => {
  it('shows one sentence per row', () => {
    expect(titleRows(DEFAULT_TITLE)).toEqual(['4 Players.', 'Random Powers.', 'Only ONE Can Win!']);
    expect(titleRows('No dots at all')).toEqual(['No dots at all']);
    expect(titleRows('A. B. C. D. E.')).toEqual(['A.', 'B.', 'C.', 'D. E.']);
    expect(titleRows('  ')).toEqual([]);
  });
});

describe('the break room conversation', () => {
  it('always fits the break and fills it; a bet told only there keeps its offer and its penalty', () => {
    let bets = 0;
    let guests = 0;
    let intros = 0;
    let full = 0;
    let pets = 0;
    for (let seed = 1; seed <= 120; seed++) {
      const s = story(seed);
      const m = breakOf(s, middle, seed);
      expect(m.length, `seed ${seed}`).toBeGreaterThanOrEqual(2);
      expect(breakLinesSeconds(m)).toBeLessThanOrEqual(BREAK_LINES_SECONDS);
      const th = activeThread(s);
      if (th) {
        bets++;
        // the opening card told the bet: here one of them teases the other and somebody else comments
        const beat = CHAR_KEYS.indexOf(th.focus) < CHAR_KEYS.indexOf(th.other) ? 'ahead' : 'behind';
        expect(m[0].dialogueId).toBe(`thread.${th.bet.id}.${beat}.0`);
        expect(breakLinesSeconds(m)).toBeLessThanOrEqual(SHORT_BREAK.lines);
        expect(m[0].speaker).toBe(beat === 'ahead' ? th.focus : th.other);
        guests++;
        expect([th.focus, th.other]).not.toContain(m[1].speaker);
        // without the card the break room still offers the bet, with its penalty
        const plainTitle = breakOf(s, { ...middle, titleText: 'My own title' }, seed);
        expect(plainTitle.some((l) => l.dialogueId.endsWith('.offer'))).toBe(true);
        expect(plainTitle.some((l) => l.dialogueId.endsWith('.forfeit'))).toBe(true);
      } else expect(m[0].dialogueId).toMatch(/^v\.break\.(lead|hole)/);
      if (m[0].dialogueId.startsWith('v.break.hole')) intros++;
      // the story is told before the race: the break is about the race so far
      const order = [...CHAR_KEYS.slice(seed % 4), ...CHAR_KEYS.slice(0, seed % 4)];
      const b = breakOf(s, both, seed, order);
      expect(breakLinesSeconds(b)).toBeLessThanOrEqual(BREAK_LINES_SECONDS);
      expect(b.length).toBeGreaterThanOrEqual(2);
      if (b.length >= 3) full++;
      expect(b[0]).toMatchObject({ speaker: order[0] });
      expect(b[0].dialogueId).toMatch(/^v\.break\.lead/);
      // the last one answers, or somebody's pet turns up
      expect(b[1].dialogueId).toMatch(/^v\.(break\.last|pet\.say)/);
      for (const l of b) expect(s.lines.map((x) => x.text)).not.toContain(l.text);
      if (b.some((l) => l.sound === 'dog' || l.sound === 'cat')) pets++;
      // what the race gets: every line, spread over the whole time
      const timed = timeBreak(buildSpec(3, s, { ...noEnding, breakRoom: b }, [], both).breakRoom!);
      expect(timed.length).toBe(b.length);
      expect(timed[timed.length - 1].t1).toBeGreaterThan(BREAK_ROOM - 0.6);
      expect(timed[timed.length - 1].t1).toBeLessThan(BREAK_ROOM);
      for (let i = 1; i < timed.length; i++) expect(timed[i].t0).toBeGreaterThanOrEqual(timed[i - 1].t1);
    }
    expect(bets).toBeGreaterThan(5);
    expect(guests).toBeGreaterThan(bets * 0.8);
    // the short break has room for two voices, sometimes three (a bet's lines are shorter: see guests)
    expect(full).toBeGreaterThan(0);
    expect(intros).toBeGreaterThan(8);
    expect(pets).toBeGreaterThan(8);
    expect(pets).toBeLessThan(90);
  });

  it('whoever was robbed just before complains first, and the thief answers', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const s = story(seed);
      if (activeThread(s)) continue;
      const outcome = { ...race(), breakRoom: { t: 20, order: [...CHAR_KEYS], power: {}, theft: { by: 'carlos', from: 'rex' } } } as RaceOutcome;
      const b = generateBreak({ episode: 3, script: s, outcome, format: middle, ending: [], profiles, usage: usage(), settings: DEFAULT_SMART_SETTINGS, seed });
      expect(b.slice(0, 2).map((l) => l.speaker)).toEqual(['rex', 'carlos']);
      expect(b[0].dialogueId).toMatch(/^v\.break\.robbed/);
      expect(b[1].dialogueId).toMatch(/^v\.break\.thief/);
    }
  });

  it('nobody brings a pet that is switched off', () => {
    const P = defaultProfiles();
    for (const k of CHAR_KEYS) for (const p of P[k].pets) p.enabled = false;
    for (let seed = 1; seed <= 40; seed++) {
      const b = generateBreak({ episode: 3, script: story(seed), outcome: race(), format: both, ending: [], profiles: P, usage: usage(), settings: DEFAULT_SMART_SETTINGS, seed });
      expect(b.some((l) => l.dialogueId.startsWith('v.pet.'))).toBe(false);
    }
  });
});

describe('episode format', () => {
  it('without options the race gets exactly what it always got', () => {
    const s = story(4);
    const spec = buildSpec(3, s, noEnding);
    expect(spec).toEqual(buildSpec(3, s, noEnding, [], CLASSIC_FORMAT));
    expect('breakRoom' in spec || 'title' in spec).toBe(false);
    expect(spec.opening.length).toBe(s.lines.length);
    expect(episodeDuration(12.3)).toBe(87);
    expect(episodeDuration(12.3, middle)).toBeCloseTo(53 + BREAK_SECONDS, -0.4);
    expect(episodeDuration(12.3, both)).toBeCloseTo(66 + BREAK_SECONDS, -0.4);
  });

  it('a story that is told nowhere is not mentioned on the track', () => {
    const off = { ...DEFAULT_FORMAT, startStory: false, midStory: false, title: false };
    for (let seed = 1; seed <= 12; seed++) {
      const spec = buildSpec(3, story(seed), noEnding, [], off);
      expect(spec.thread).toBeUndefined();
      expect(spec.opening).toEqual([]);
    }
  });

  it('a hook clip never runs into the break', () => {
    const at = (t: number) =>
      hookCandidates({ names: ['A'], colors: ['#fff'], goTime: 0.4, books: [], freefalls: [{ hero: 0, t }], legendary: [], firstFinish: null, breakAt: 30 }).length;
    expect([at(20), at(30 - (HOOK_SECONDS - HOOK_LEAD)), at(30.5), at(30 + HOOK_LEAD), at(35)]).toEqual([1, 0, 0, 0, 1]);
  });
});

type Wrapper = {
  inner: SmartPowerGridSimulation;
  time: number;
  introSeconds: number;
  breakWindow: { from: number; to: number } | null;
  inBreak: boolean;
  advanceToStep(n: number): void;
  drainSoundEvents(): Array<{ type: string; time: number; variant: number }>;
};

function play(spec: SmartEpisodeSpec, seed: number, duration: number) {
  const w = createSimulation('power-quest', episodeSettings(spec, seed), '9:16', duration) as unknown as Wrapper;
  const events: Array<{ type: string; time: number; variant: number }> = [];
  let frozen: string | null = null;
  const where = () => JSON.stringify(w.inner.heroes.map((h) => [h.body.x, h.body.y, h.body.vx, h.body.vy, h.inv.length]));
  const total = Math.round((duration + COUNTDOWN_SECONDS + 2) * PHYSICS_HZ);
  for (let s = 0; s <= total; s += 60) {
    w.advanceToStep(s);
    events.push(...w.drainSoundEvents());
    if (w.inBreak) {
      frozen ??= where();
      expect(where()).toBe(frozen);
    }
  }
  return { w, events, outcome: extractOutcome(w.inner, seed, 0) };
}

describe('the race with a break', () => {
  // the same story option for both, so the only difference is the break itself
  const s = story(5);
  const lines = breakOf(s, both, 5);
  const without = buildSpec(3, s, noEnding);
  const withBreak: SmartEpisodeSpec = { ...without, breakRoom: buildSpec(3, s, { ...noEnding, breakRoom: lines }, [], both).breakRoom };
  const dur = episodeDuration(s.seconds);

  it('has exactly the same result, frozen for the break near the middle, and everything after it comes later', { timeout: 120_000 }, () => {
    const a = play(without, 5, dur);
    const b = play(withBreak, 5, dur + BREAK_SECONDS);
    expect(b.outcome.fingerprint).toBe(a.outcome.fingerprint);
    expect(b.w.inner.ceremonyEnd).toBeCloseTo(a.w.inner.ceremonyEnd, 9);
    expect(a.w.breakWindow).toBeNull();
    const br = b.w.breakWindow!;
    expect(br.to - br.from).toBeCloseTo(BREAK_SECONDS, 6);
    expect(b.outcome.breakRoom!.order.length).toBe(4);
    // nobody is home yet, and there is a real race before and after it
    const inner = b.w.inner;
    const at = inner.breakState!.t;
    expect(at).toBeGreaterThan(8);
    // no conversation is cut in two by it
    expect(inner.talk.lines.some((l) => l.start < at && l.end > at + 0.01)).toBe(false);
    for (const h of inner.heroes) if (h.arrived >= 0) expect(h.arrived).toBeGreaterThan(at + 5);
    // the race itself is silent during the break: only the scene is heard
    const during = b.events.filter((e) => e.time > br.from + 0.01 && e.time < br.to - 0.01);
    expect(during.some((e) => e.type === 'collision' || e.type === 'score')).toBe(false);
    expect(during.some((e) => e.type === 'cue' && e.variant === SFX.blackHole)).toBe(true);
    expect(during.some(isMusic)).toBe(true);
    // every sound of the race is still there, moved by the break
    const bounce = (x: typeof a) => x.events.filter((e) => e.type === 'collision').map((e) => e.time);
    const [ta, tb] = [bounce(a), bounce(b)];
    expect(tb.length).toBe(ta.length);
    ta.forEach((t, i) => expect(tb[i]).toBeCloseTo(t <= at + a.w.introSeconds ? t : t + BREAK_SECONDS, 6));
  });

  it('is planned the same way every time, and the video grows by the length of the break', { timeout: 120_000 }, () => {
    const plan = (spec: SmartEpisodeSpec, d: number) => planPresentation({ template: 'power-quest', settings: episodeSettings(spec, 5), aspect: '9:16', duration: d }).plan;
    const a = plan(without, dur);
    const b = plan(withBreak, dur + BREAK_SECONDS);
    expect(b.finalDuration - a.finalDuration).toBeCloseTo(BREAK_SECONDS, 1);
    expect(b.winner?.name).toBe(a.winner?.name);
  });

  it('several races without an opening: the break always comes, in the middle of the course', { timeout: 120_000 }, () => {
    for (const seed of [11, 12, 13, 14]) {
      const st = story(seed);
      const spec = buildSpec(3, st, { ...noEnding, breakRoom: breakOf(st, middle, seed) }, [], middle);
      const e = simulateEpisode(spec, seed, '9:16', episodeDuration(st.seconds, middle));
      expect(e.sceneLines).toBe(0);
      expect(e.outcome.breakRoom, `seed ${seed}`).toBeDefined();
      expect(e.outcome.winners.length).toBeGreaterThan(0);
      expect(e.videoSeconds).toBeLessThan(105);
    }
  });
});

describe('story options in the workflow', () => {
  const service = () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'smart-break-'));
    const specs: Array<{ spec: SmartEpisodeSpec; duration: number }> = [];
    const store = new SmartStore(path.join(root, 'smart'));
    const deps = {
      store,
      outputDir: () => root,
      simulate: async (spec: SmartEpisodeSpec, seed: number, _a: string, duration: number) => {
        specs.push({ spec, duration });
        const outcome = {
          seed,
          participants: [...CHAR_KEYS],
          finishOrder: [...CHAR_KEYS],
          firstFinisher: 'rex',
          powerRanking: CHAR_KEYS.map((who, i) => ({ who, power: 100 - i * 10, rank: i + 1 })),
          winners: ['rex'],
          finalPower: {},
          skills: {},
          combos: [],
          conflicts: [],
          bonuses: [],
          mvp: null,
          legendary: {},
          events: [],
          breakRoom: { t: 20, order: ['joye', 'rex', 'robin', 'carlos'], power: {} },
          videoSeconds: 85,
          fingerprint: 'x',
        } as unknown as RaceOutcome;
        return { outcome, resultTime: 70, videoSeconds: 85, duration, sceneLines: spec.opening.length, forcedArrivals: 0 };
      },
      driveConnected: () => false,
    } as unknown as SmartDeps;
    return { svc: new SmartService(deps), store, specs };
  };

  it('a new episode starts with the saved defaults; the options reach the race and its render alike, then freeze', async () => {
    const { svc, store, specs } = service();
    svc.generateScript({ mode: 'smart' });
    expect(formatOf(store.readDraft()!)).toEqual(DEFAULT_FORMAT);
    svc.updateFormat({ startStory: true, midStory: true, titleText: '  Who   wins? ' });
    svc.approveScript();
    const d = await svc.simulate();
    expect(d.format).toEqual({ startStory: true, midStory: true, title: true, titleText: 'Who wins?', quickPace: true });
    expect(specs[0].duration).toBe(episodeDuration(d.script!.seconds, d.format));
    expect(specs[0].spec.breakRoom).toEqual([]);
    expect(d.ending!.breakRoom!.length).toBeGreaterThan(1);
    expect(d.ending!.breakRoom![0].speaker).toBe('joye');
    const smart = () => (svc.renderRequest(store.readDraft()!).settings.params as { smart: SmartEpisodeSpec }).smart;
    expect(smart()).toMatchObject({ title: 'Who wins?', opening: specs[0].spec.opening });
    expect(smart().breakRoom!.length).toBe(d.ending!.breakRoom!.length);
    // the story placement is part of the frozen race; the title is not
    expect(() => svc.updateFormat({ midStory: false })).toThrow(/Regenerate Race/);
    svc.updateFormat({ title: false });
    expect(smart().title).toBeUndefined();
  });

  it('the break room lines can be edited, but must fit the break', async () => {
    const { svc, store } = service();
    svc.generateScript({ mode: 'smart' });
    svc.updateFormat({ midStory: true });
    svc.approveScript();
    const d = await svc.simulate();
    const long = 'This is a very long line that nobody can possibly read in the time that is left here.';
    svc.updateEnding({ breakRoom: Array.from({ length: 5 }, (_, i) => makeLine(1, i, CHAR_KEYS[i % 4], `${long} ${i}`, 'neutral', '')) });
    expect(() => svc.approveEnding()).toThrow(/break room lasts 7.2 s/);
    svc.updateEnding({ breakRoom: [] });
    expect(() => svc.approveEnding()).toThrow(/at least one line/);
    svc.updateEnding({ breakRoom: d.ending!.breakRoom });
    expect(svc.approveEnding().endingApproved).toBe(true);
    expect(store.readDraft()!.ending!.breakRoom!.length).toBe(d.ending!.breakRoom!.length);
  });

  it('settings keep the default for the next episode; an older draft without options stays as it was', () => {
    const { svc, store } = service();
    svc.updateSettings({ format: { ...DEFAULT_FORMAT, midStory: false, startStory: true } });
    svc.generateScript({ mode: 'smart' });
    expect(formatOf(store.readDraft()!)).toMatchObject({ startStory: true, midStory: false });
    expect(formatOf({})).toEqual(CLASSIC_FORMAT);
  });
});
