/**
 * Smart Power Grid V2: arena state, victory/reaction history checks, repetition guards, exposure balancing,
 * short cliffhangers and two-character race exchanges.
 */
import { describe, expect, it } from 'vitest';
import { arenaState, gapLine, planSimultaneous, shareRanks } from '../src/simulations/smart-power-grid/calc';
import { calculate } from '../src/simulations/power-quest/skills';
import { exchangeTexts, raceExchange } from '../src/simulations/smart-power-grid/exchanges';
import { claimsHold } from '../src/smart/engine/dialogue';
import { generateEnding, runnerUp, victorySlots } from '../src/smart/engine/ending';
import { exposureBoost, exposureStats } from '../src/smart/engine/exposure';
import { computeStats } from '../src/smart/engine/stats';
import { generateStory } from '../src/smart/engine/story';
import { sharesPhrase } from '../src/smart/engine/text';
import { defaultProfiles } from '../src/smart/profiles';
import { CHAR_KEYS, DEFAULT_SMART_SETTINGS, type CharKey, type DialogueUsage, type EpisodeRecord, type RaceOutcome } from '../src/smart/types';
import { createSimulation } from '../src/simulations/registry';
import { episodeSettings } from '../src/smart/engine/render';
import { buildSpec } from '../src/smart/engine/spec';
import { episodeDuration } from '../src/smart/engine/render';
import { PHYSICS_HZ } from '../src/engine/physics/world';
import { COUNTDOWN_SECONDS } from '../src/engine/core/countdownIntro';
import type { SmartPowerGridSimulation } from '../src/simulations/smart-power-grid/simulation';

const settings = DEFAULT_SMART_SETTINGS;
const usage = (): DialogueUsage => ({ lines: {}, episodes: [] });

function outcome(order: CharKey[], powers = [900, 700, 500, 300]): RaceOutcome {
  const ranking = order.map((who, i) => ({ who, power: powers[i], rank: 1 + powers.filter((p) => p > powers[i]).length }));
  return {
    seed: 1,
    participants: [...CHAR_KEYS],
    finishOrder: [...order],
    firstFinisher: order[0],
    powerRanking: ranking,
    winners: ranking.filter((r) => r.rank === 1).map((r) => r.who),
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

function record(number: number, o: RaceOutcome, focus: CharKey = 'rex', lines: Array<{ speaker: CharKey; text: string }> = []): EpisodeRecord {
  return { number, outcome: o, script: { focus, lines }, ending: { cliffhanger: { text: '' }, victory: [], reaction: [] }, drive: { status: '' } } as unknown as EpisodeRecord;
}

const R = ['rex', 'carlos', 'robin', 'joye'] as CharKey[];
const C = ['carlos', 'rex', 'robin', 'joye'] as CharKey[];

// ---- calculation arena ------------------------------------------------------------------------------------------------

describe('calculation arena', () => {
  const sets = [['ember-spark', 'fire-fist'], ['flame-spirit'], [], ['frost-bite', 'thorn-prick', 'phoenix-rebirth']];
  const results = sets.map((ids, ci) => ({ ci, ...calculate(ids, 50) }));

  it('settles on exactly the scoring engine finals, and ranks share places on ties', () => {
    const plan = planSimultaneous(results, 0, 12, 50);
    const end = arenaState(plan, plan.revealAt + 1, 50);
    expect(end.decided).toBe(true);
    expect(end.phase).toBe('reveal');
    for (const f of end.fighters) {
      expect(f.settled).toBe(results[f.ci].final);
      expect(f.shown).toBe(results[f.ci].final);
    }
    const best = Math.max(...results.map((r) => r.final));
    expect(end.leaders).toEqual(results.filter((r) => r.final === best).map((r) => r.ci));
    expect(shareRanks([500, 400, 400, 300])).toEqual([1, 2, 2, 4]);
    expect(shareRanks([7, 7])).toEqual([1, 1]);
  });

  it('starts everyone at the start power, never shows a value outside a step, and reports the real top-two gap', () => {
    const plan = planSimultaneous(results, 0, 12, 50);
    const start = arenaState(plan, 0, 50);
    expect(start.fighters.every((f) => f.settled === 50)).toBe(true);
    for (let t = 0; t <= plan.revealAt + 0.5; t += 0.05) {
      const s = arenaState(plan, t, 50);
      const sorted = s.fighters.map((f) => f.settled).sort((a, b) => b - a);
      expect(s.gap).toBe(sorted[0] - sorted[1]);
      for (const f of s.fighters) {
        const allowed = [50, ...results[f.ci].steps.map((st) => st.after)];
        expect(allowed).toContain(f.settled);
      }
    }
  });

  it('a character with no skills is done at once; the gap line is honest', () => {
    const plan = planSimultaneous(
      [
        { ci: 0, steps: [], final: 50 },
        { ci: 1, steps: [], final: 50 },
      ],
      0,
      10,
      50,
    );
    const s = arenaState(plan, plan.revealAt, 50);
    expect(s.tied).toBe(true);
    expect(s.leaders).toEqual([0, 1]);
    expect(gapLine(0, 50, true).text).toBe('DEAD HEAT!');
    expect(gapLine(0, 50, false).text).toBe('TIED AT THE TOP!');
    expect(gapLine(8, 400, true)).toEqual({ text: '8 POWER APART!', close: true });
    expect(gapLine(300, 900, true)).toEqual({ text: 'LEADS BY 300', close: false });
  });
});

// ---- victory and reactions match the history ------------------------------------------------------------------------

describe('victory lines follow the real history', () => {
  const P = defaultProfiles();
  const slots = (history: EpisodeRecord[], o: RaceOutcome) => {
    const before = computeStats(history);
    const after = computeStats([...history, record(history.length + 1, o)]);
    return victorySlots(o, before, after, P);
  };

  it('first win, second win, three in a row', () => {
    expect(slots([], outcome(R))[0]).toBe('win.first');
    const h1 = [record(1, outcome(R)), record(2, outcome(C))];
    expect(slots(h1, outcome(R))).toContain('win.second');
    const h2 = [record(1, outcome(R)), record(2, outcome(R))];
    const s = slots(h2, outcome(R));
    expect(s).toContain('win.three');
    expect(s).not.toContain('win.first');
  });

  it('a win after a drought, a close win, and never a collection line on a first win', () => {
    const h = [
      record(1, outcome(R)),
      record(
        2,
        outcome(
          C,
          [900, 700, 500, 300].reverse().map((_, i) => [900, 800, 700, 100][i]),
        ),
      ),
      record(3, outcome(['carlos', 'robin', 'joye', 'rex'])),
      record(4, outcome(['carlos', 'robin', 'joye', 'rex'])),
      record(5, outcome(['carlos', 'robin', 'joye', 'rex'])),
    ];
    expect(slots(h, outcome(R))).toContain('win.drought');
    expect(slots([], outcome(R, [900, 895, 500, 300]))).toContain('win.close');
    expect(claimsHold('Another one for the shelf.', { wins: 1 })).toBe(false);
    expect(claimsHold('Another one for the shelf.', { wins: 2 })).toBe(true);
    expect(claimsHold('I love racing.', { wins: 1 })).toBe(true);
  });

  it('runner-up says "again" only when it was second last time too', () => {
    const before = computeStats([record(1, outcome(R))]);
    expect(runnerUp(before, 'carlos')[0]).toBe('react.runner-up-again');
    expect(runnerUp(before, 'robin')).toEqual(['react.runner-up']);
  });

  it('a first-ever victory never uses a collection or "again" line', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const script = generateStory({ episode: 1, history: [], profiles: P, usage: usage(), settings, cliffhanger: null, date: '2026-12-22', seed });
      const end = generateEnding({ episode: 1, history: [], script, outcome: outcome(R), profiles: P, usage: usage(), settings, seed });
      for (const l of end.victory) {
        expect(l.text, l.text).not.toMatch(/\b(shelf|collection|another (one|trophy|win)|again)\b/i);
      }
    }
  });
});

// ---- repetition, opening, cliffhanger, exposure ------------------------------------------------------------------------

describe('story texts', () => {
  const P = defaultProfiles();

  it('sharesPhrase catches repeated phrases, not common words', () => {
    expect(sharesPhrase('Rex wins the trophy again', 'the trophy again is mine')).toBe(true);
    expect(sharesPhrase('I am the best', 'you are the one')).toBe(false);
  });

  it('no line in an episode shares a phrase with another, and openers are not generic', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const s = generateStory({ episode: 1, history: [], profiles: P, usage: usage(), settings, cliffhanger: null, date: '2026-12-22', seed });
      const texts = s.lines.map((l) => l.text);
      for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) expect(sharesPhrase(texts[i], texts[j]), `${texts[i]} | ${texts[j]}`).toBe(false);
    }
  });

  it('cliffhangers are short (at most 12 words) for many histories', () => {
    const h: EpisodeRecord[] = [];
    const orders: CharKey[][] = [R, C, R, ['robin', 'rex', 'carlos', 'joye'], R, ['joye', 'robin', 'rex', 'carlos']];
    orders.forEach((o, i) => {
      const script = generateStory({ episode: i + 1, history: h, profiles: P, usage: usage(), settings, cliffhanger: null, date: '2026-12-22', seed: i + 3 });
      const end = generateEnding({ episode: i + 1, history: h, script, outcome: outcome(o), profiles: P, usage: usage(), settings, seed: i + 3 });
      expect(end.cliffhanger.text.split(/\s+/).length, end.cliffhanger.text).toBeLessThanOrEqual(12);
      h.push(record(i + 1, outcome(o)));
    });
  });

  it('exposure: a neglected character gets a boost, an over-featured one less; no effect with little history', () => {
    const h = [1, 2, 3, 4, 5].map((n) => record(n, outcome(R), 'rex', [{ speaker: 'rex', text: 'hi there' }]));
    const ex = exposureStats(h);
    expect(ex.rex.primary).toBe(5);
    expect(ex.joye.primary).toBe(0);
    expect(exposureBoost(ex, 'joye', 5)).toBeGreaterThan(1);
    expect(exposureBoost(ex, 'rex', 5)).toBeLessThan(1);
    expect(exposureBoost(ex, 'joye', 2)).toBe(1);
  });
});

// ---- race exchanges ------------------------------------------------------------------------------------------------------

describe('race exchanges', () => {
  const names = { rex: 'Rex', carlos: 'Carlos', robin: 'Robin', joye: 'Joye' } as Record<CharKey, string>;
  const ch = (key: CharKey) => ({ key, name: names[key] });

  it('two different speakers, names filled in, never a repeated line', () => {
    const used = new Set<string>();
    let i = 0;
    const pick = (n: number) => i++ % n;
    const seen: string[] = [];
    for (let k = 0; k < 6; k++) {
      const c = raceExchange('overtake', ch('rex'), ch('robin'), pick, used);
      if (!c) break;
      expect(c.lines.map((l) => l.who)).toEqual(['rex', 'robin']);
      for (const l of c.lines) {
        expect(l.text).not.toContain('{');
        expect(seen).not.toContain(l.text);
        seen.push(l.text);
      }
    }
    expect(raceExchange('go', ch('rex'), ch('robin'), pick, new Set())).toBeNull();
    expect(raceExchange('overtake', ch('rex'), ch('rex'), pick, new Set())).toBeNull();
  });

  it('every exchange text is short enough for a race bubble', () => {
    for (const kind of ['overtake', 'legendary', 'curse', 'first', 'ahead', 'behind'] as const)
      for (const a of CHAR_KEYS)
        for (const b of CHAR_KEYS) {
          if (a === b) continue;
          const t = exchangeTexts(kind, a, b, names);
          for (const s of [...t.first, ...t.reply]) expect(s.length, s).toBeLessThanOrEqual(48);
        }
  });

  it('a Smart race has some two-character exchanges, one line at a time, and they never change the race', { timeout: 180_000 }, () => {
    let exchanges = 0;
    for (const seed of [3, 8]) {
      const script = generateStory({ episode: 1, history: [], profiles: defaultProfiles(), usage: usage(), settings, cliffhanger: null, date: '2026-12-22', seed });
      const end = generateEnding({ episode: 1, history: [], script, outcome: outcome(R), profiles: defaultProfiles(), usage: usage(), settings, seed });
      const dur = episodeDuration(script.seconds);
      const spec = buildSpec(1, script, end);
      const run = () => {
        const w = createSimulation('power-quest', episodeSettings(spec, seed), '9:16', dur) as unknown as { inner: SmartPowerGridSimulation; advanceToStep(n: number): void };
        w.advanceToStep(Math.round((dur + COUNTDOWN_SECONDS + 2) * PHYSICS_HZ));
        return w.inner;
      };
      const a = run();
      exchanges += a.chatter.filter((c) => c.other !== undefined).length;
      const lines = [...a.talk.lines].sort((x, y) => x.start - y.start);
      for (let i = 1; i < lines.length; i++) expect(lines[i].start).toBeGreaterThanOrEqual(lines[i - 1].end - 1e-6);
      for (const c of a.chatter) if (c.other !== undefined) expect(c.other).not.toBe(c.hero);
      const b = run();
      expect(b.heroes.map((h) => [Math.round(h.body.x), Math.round(h.body.y), h.inv.length])).toEqual(
        a.heroes.map((h) => [Math.round(h.body.x), Math.round(h.body.y), h.inv.length]),
      );
    }
    expect(exchanges).toBeGreaterThan(0);
  });
});
