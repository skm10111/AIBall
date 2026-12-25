/** Smart Power Grid pace: quiet stretches play faster, the calculation is shorter, the race itself never changes. */
import { describe, expect, it } from 'vitest';
import { COUNTDOWN_SECONDS } from '../src/engine/core/countdownIntro';
import { PHYSICS_HZ } from '../src/engine/physics/world';
import { planPresentation } from '../src/engine/presentation/plan';
import { rateAt, TimeMap } from '../src/engine/presentation/timeMap';
import { calculate } from '../src/simulations/power-quest/skills';
import { createSimulation } from '../src/simulations/registry';
import { certainFrom, planSimultaneous, QUICK_CALC, SMART_CALC_MIN } from '../src/simulations/smart-power-grid/calc';
import { FAST_RATE, fastWindows, gaps, LIGHT_RATE } from '../src/simulations/smart-power-grid/pace';
import type { SmartPowerGridSimulation } from '../src/simulations/smart-power-grid/simulation';
import { extractOutcome } from '../src/smart/engine/outcome';
import { episodeDuration, episodeSettings } from '../src/smart/engine/render';
import { buildSpec } from '../src/smart/engine/spec';
import { BET_SHARE_BREAK, generateStory } from '../src/smart/engine/story';
import { activeThread } from '../src/smart/engine/thread';
import { defaultProfiles } from '../src/smart/profiles';
import { CLASSIC_FORMAT, DEFAULT_FORMAT, DEFAULT_SMART_SETTINGS, type EpisodeEnding, type EpisodeFormat, type DialogueUsage } from '../src/smart/types';
import { SFX } from '../src/engine/audio/sfx';

const story = (seed: number, betShare?: number) =>
  generateStory({
    episode: 3,
    history: [],
    profiles: defaultProfiles(),
    usage: { lines: {}, episodes: [] },
    settings: DEFAULT_SMART_SETTINGS,
    cliffhanger: null,
    date: '2026-12-24',
    seed,
    betShare,
  });
const noEnding = { victory: [], reaction: [], cliffhanger: { text: '', speaker: 'rex', emotion: 'neutral' } } as unknown as EpisodeEnding;

describe('fast windows', () => {
  it('leave every kept stretch alone and are faster only where nothing happens', () => {
    expect(
      gaps(0, 10, [
        [2, 3],
        [2.5, 4],
        [9, 12],
      ]),
    ).toEqual([
      [0, 2],
      [4, 9],
    ]);
    const ws = fastWindows({
      from: 0,
      to: 30,
      keep: [[10, 14]],
      light: [
        [3, 6],
        [20, 22],
      ],
    });
    for (let t = 10; t <= 14; t += 0.1) expect(rateAt(ws, t)).toBe(1);
    expect(rateAt(ws, 4.5)).toBeCloseTo(LIGHT_RATE, 6);
    expect(rateAt(ws, 17)).toBeCloseTo(FAST_RATE, 6);
    expect(fastWindows({ from: 0, to: 1, keep: [], light: [] })).toEqual([]);
  });

  it('shorten the video, keep time running forwards, and slow motion wins over them', () => {
    const ws = fastWindows({ from: 2, to: 12, keep: [], light: [] });
    const tm = new TimeMap(ws, 20);
    expect(tm.presSeconds).toBeLessThan(16);
    for (let s = 0.5; s < 20; s += 0.5) {
      expect(tm.presAt(s)).toBeGreaterThan(tm.presAt(s - 0.5));
      expect(Math.abs(tm.simAt(tm.presAt(s)) - s)).toBeLessThan(0.02);
    }
    expect(rateAt([...ws, { s0: 6, s1: 7, rate: 0.5, rampIn: 0.1, rampOut: 0.1, reason: 'winner' }], 6.5)).toBe(0.5);
    // no windows: exactly the simulation's own time
    expect(new TimeMap([], 20).presAt(13)).toBe(13);
  });
});

describe('the short calculation', () => {
  it('has the same steps and numbers in less time', () => {
    const sets = [['ember-spark', 'flame-spirit', 'phoenix-rebirth'], ['thunder-clap'], ['frozen-heart', 'phoenix-rebirth', 'undertow', 'ember-spark'], []];
    const results = sets.map((ids, ci) => ({ ci, ...calculate(ids, 50) }));
    const slow = planSimultaneous(results, 0, 12, 50);
    const quick = planSimultaneous(results, 0, 12, 50, true);
    expect(quick.running).toEqual(slow.running);
    expect(quick.plans.map((p) => p.final)).toEqual(slow.plans.map((p) => p.final));
    expect(slow.end).toBeGreaterThanOrEqual(SMART_CALC_MIN);
    expect(quick.end).toBeLessThanOrEqual(QUICK_CALC.max + 0.01);
  });
});

describe('a decided calculation', () => {
  it('only hurries once one character is far ahead for good', () => {
    // tied, close, then the first one runs away
    expect(
      certainFrom([
        [50, 50],
        [70, 65],
        [200, 90],
        [500, 95],
      ]),
    ).toBe(2);
    // far ahead, but caught later: open until the end
    expect(
      certainFrom([
        [200, 50],
        [210, 60],
        [220, 215],
      ]),
    ).toBe(3);
    // far ahead, then somebody else is
    expect(
      certainFrom([
        [200, 50],
        [60, 300],
        [60, 400],
      ]),
    ).toBe(1);
  });
});

describe('stories for the break room', () => {
  it('are mostly bets, and an argument nobody heard is not mentioned on the track', () => {
    let few = 0;
    let many = 0;
    for (let seed = 1; seed <= 60; seed++) {
      if (activeThread(story(seed))) few++;
      const s = story(seed, 0.75);
      if (activeThread(s)) many++;
      const spec = buildSpec(3, s, noEnding, [], { ...DEFAULT_FORMAT, startStory: false, midStory: true });
      expect(!!spec.thread).toBe(!!activeThread(s));
    }
    expect(many).toBeGreaterThan(few);
  });
});

describe('a quick race', () => {
  const s = story(5);
  const quickFormat: EpisodeFormat = { ...CLASSIC_FORMAT, quickPace: true };
  const dur = episodeDuration(s.seconds);
  // the same course for both: only the pace differs (the quick format's own course is shorter)
  const settings = (f: EpisodeFormat) => {
    const spec = buildSpec(3, s, noEnding, [], f, { who: 'robin', streak: 2 });
    delete spec.forks;
    return episodeSettings(spec, 5);
  };
  const play = (f: EpisodeFormat) => {
    const w = createSimulation('power-quest', settings(f), '9:16', dur) as unknown as {
      inner: SmartPowerGridSimulation;
      advanceToStep(n: number): void;
      drainSoundEvents(): Array<{ type: string; variant: number; time: number }>;
      introSeconds: number;
    };
    w.advanceToStep(Math.round((dur + COUNTDOWN_SECONDS + 2) * PHYSICS_HZ));
    return w;
  };

  it('has the same result as the old pace, in a clearly shorter video', { timeout: 120_000 }, () => {
    expect(settings(quickFormat).params.smart).toMatchObject({ quickPace: true, champion: { who: 2, streak: 2 } });
    expect(settings(CLASSIC_FORMAT).params.smart).not.toHaveProperty('quickPace');
    const a = play(CLASSIC_FORMAT);
    const b = play(quickFormat);
    expect(extractOutcome(b.inner, 5, 0).fingerprint).toBe(extractOutcome(a.inner, 5, 0).fingerprint);
    expect(b.inner.ceremonyStart).toBeCloseTo(a.inner.ceremonyStart, 9);
    const plan = (f: EpisodeFormat) => planPresentation({ template: 'power-quest', settings: settings(f), aspect: '9:16', duration: dur }).plan;
    const [pa, pb] = [plan(CLASSIC_FORMAT), plan(quickFormat)];
    expect(pa.windows.some((w) => w.rate > 1)).toBe(false);
    expect(pb.windows.some((w) => w.rate >= FAST_RATE)).toBe(true);
    expect(pa.finalDuration - pb.finalDuration).toBeGreaterThan(5);
    // books are always watched at normal speed (slow motion aside)
    for (const bk of b.inner.bookLog) expect(rateAt(pb.windows, bk.t + b.introSeconds)).toBeLessThanOrEqual(1);
    // the crowd laughs only during the last line of an exchange
    const laughs = b.drainSoundEvents().filter((e) => e.type === 'cue' && e.variant === SFX.laugh && e.time > b.introSeconds && e.time < b.inner.ceremonyStart + b.introSeconds);
    for (const l of laughs) {
      const line = b.inner.talk.lines.find((x) => x.start + b.introSeconds <= l.time && l.time <= x.end + b.introSeconds + 0.05)!;
      const conv = b.inner.talk.lines.filter((x) => x.conv === line.conv);
      expect(conv[conv.length - 1]).toBe(line);
    }
  });
});

describe('a story told in the break room', () => {
  it('has a bet in (nearly) every episode, also after many of them, and no bet returns within 12 episodes', () => {
    const usage: DialogueUsage = { lines: {}, episodes: [] };
    const last = new Map<string, number>();
    let bets = 0;
    for (let episode = 1; episode <= 60; episode++) {
      const s = generateStory({
        episode,
        history: [],
        profiles: defaultProfiles(),
        usage,
        settings: DEFAULT_SMART_SETTINGS,
        cliffhanger: null,
        date: '2026-12-24',
        seed: episode * 7919,
        betShare: BET_SHARE_BREAK,
      });
      for (const l of s.lines) if (l.dialogueId) usage.lines[l.dialogueId] = { ...usage.lines[l.dialogueId], last: episode } as DialogueUsage['lines'][string];
      const id = s.thread?.id;
      if (!id) continue;
      bets++;
      if (last.has(id)) expect(episode - last.get(id)!).toBeGreaterThan(12);
      last.set(id, episode);
    }
    expect(bets).toBeGreaterThanOrEqual(58);
    expect(last.size).toBeGreaterThanOrEqual(15);
  });
});
