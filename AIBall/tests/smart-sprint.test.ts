/** The short format: a bet, a sprint, the payoff. */
import { describe, expect, it } from 'vitest';
import { simulateEpisode } from '../server/smart/simulate';
import { FIRST_FINISH_BONUS } from '../src/simulations/power-quest/skills';
import { ACTS } from '../src/smart/library/acts';
import { isDance } from '../src/simulations/smart-power-grid/acts';
import { drama } from '../src/smart/engine/drama';
import { GUEST_NAME_MAX, GUEST_SAYS_MAX, GUESTS } from '../src/smart/library/guests';
import { LOSER_LABEL_MAX, LOSER_LINE_MAX, LOSERS, PANIC_MAX } from '../src/smart/library/losers';
import { PLEA_MAX, PLEAS, SONGS } from '../src/smart/library/pleas';
import { ROAST_MAX, ROASTS } from '../src/smart/library/roasts';
import { episodeDuration } from '../src/smart/engine/render';
import { buildSpec } from '../src/smart/engine/spec';
import { BET_SHARE_BREAK, generateStory } from '../src/smart/engine/story';
import { defaultProfiles } from '../src/smart/profiles';
import { DEFAULT_FORMAT, DEFAULT_SMART_SETTINGS, type EpisodeEnding } from '../src/smart/types';

const line = (speaker: 'rex' | 'joye', text: string) => ({ speaker, text, emotion: 'neutral' });
const ending = {
  victory: [line('rex', 'I won!')],
  reaction: [line('joye', 'The speaker is yours. Be gentle.'), line('rex', 'Volume up. All the way.')],
  cliffhanger: { text: 'Who is next?', speaker: 'rex', emotion: 'neutral' },
} as unknown as EpisodeEnding;

const spec = (seed: number) =>
  buildSpec(
    seed,
    generateStory({
      episode: seed,
      history: [],
      profiles: defaultProfiles(),
      usage: { lines: {}, episodes: [] },
      settings: DEFAULT_SMART_SETTINGS,
      cliffhanger: null,
      date: '2026-12-24',
      seed: seed * 7919,
      betShare: BET_SHARE_BREAK,
    }),
    ending,
    [],
    DEFAULT_FORMAT,
  );

describe('the short format', () => {
  it('has a complaint for every bet, short enough to read', () => {
    expect(Object.keys(PLEAS).sort()).toEqual(Object.keys(ACTS).sort());
    for (const p of Object.values(PLEAS)) expect(p.length, p).toBeLessThanOrEqual(PLEA_MAX);
    expect(new Set(Object.values(PLEAS)).size).toBe(Object.keys(PLEAS).length);
    for (const s of SONGS) expect(s.length).toBeLessThanOrEqual(36);
  });

  it('has a fight for every bet, every line short enough to read', () => {
    expect(Object.keys(ROASTS).sort()).toEqual(Object.keys(ACTS).sort());
    const texts = Object.values(ROASTS).flatMap((r) => r.map((l) => l[1]));
    for (const x of texts) expect(x.length, x).toBeLessThanOrEqual(ROAST_MAX);
    expect(new Set(texts).size).toBe(texts.length);
  });

  it('has one rule for every bet: whoever loses does it, with words short enough to read', () => {
    expect(Object.keys(LOSERS).sort()).toEqual(Object.keys(ACTS).sort());
    const lines = Object.values(LOSERS).flatMap((b) => [...b.open, ...b.race.map((l) => l[1]), b.act.last]);
    for (const l of lines) expect(l.length, l).toBeLessThanOrEqual(LOSER_LINE_MAX);
    expect(new Set(lines).size).toBe(lines.length);
    // on the screen for a second and a half
    for (const b of Object.values(LOSERS)) expect(b.panic.length, b.panic).toBeLessThanOrEqual(PANIC_MAX);
    for (const [id, b] of Object.entries(LOSERS)) {
      expect(b.label.length, b.label).toBeLessThanOrEqual(LOSER_LABEL_MAX);
      expect(b.act.caption, id).toContain('{p}');
      // every payment ends with an answer
      expect(!!b.act.reply || !!b.act.guest, id).toBe(true);
    }
    const bet = spec(1).bet!;
    expect(bet.acts.won.who).toBe('other');
    expect(bet.acts.lost.who).toBe('focus');
    expect(bet.acts.won.caption).toBe(bet.acts.lost.caption);
    expect(bet.open?.map((l) => l.speaker)).toEqual([bet.focus, bet.other]);
  });

  it('has somebody or something answer at the end of nearly every payment, readable', () => {
    for (const [id, x] of Object.entries(ACTS))
      for (const act of [x.won, x.lost]) {
        // a dance has its song, a duet its partner, the invention its dress
        if (act.reply) expect(act.reply.length, act.reply).toBeLessThanOrEqual(ROAST_MAX);
        if (isDance(act)) expect(!!act.reply, id).toBe(id !== 'playlist');
        if (isDance(act) || act.kind === 'boom') expect(act.guest, id).toBeUndefined();
        else expect(act.guest, `${id}: ${act.caption}`).toBeDefined();
      }
    const all = Object.values(GUESTS).flatMap((x) => [x.won, x.lost].flatMap((v) => (v ? [v] : [])));
    for (const v of all) {
      expect(v.name.length, v.name).toBeLessThanOrEqual(GUEST_NAME_MAX);
      expect(v.says.length, v.says).toBeLessThanOrEqual(GUEST_SAYS_MAX);
    }
    expect(new Set(all.map((v) => v.says)).size).toBe(all.length);
  });

  it('prefers a race with lead changes, whoever wins it, and one that does not drag', () => {
    const f = (winner: string, videoSeconds = 27, swaps = 0, forced = 0) =>
      drama({
        outcome: {
          powerRanking: [
            { who: winner, power: 90 },
            { who: 'x', power: 80 },
          ],
          winners: [winner],
          firstFinisher: winner,
          events: [],
          videoSeconds,
        } as unknown as Parameters<typeof drama>[0]['outcome'],
        leadChanges: 0,
        lastChange: 0,
        sprint: true,
        swaps,
        forced,
      });
    expect(f('rex')).toBe(f('joye'));
    expect(f('rex', 27, 2)).toBeGreaterThan(f('rex'));
    expect(f('rex', 34)).toBeLessThan(f('rex'));
    // a race in which a ball got stuck loses against any other
    expect(f('rex', 20, 4, 1)).toBeLessThan(f('rex', 34));
  });

  it('is the default, and any break or story before the race turns it off', () => {
    const s = spec(1);
    expect(s).toMatchObject({ sprint: true, forks: 1, bet: { card: true } });
    expect(s.breakRoom).toBeUndefined();
  });

  it('is a plain race of 18 to 26 seconds: the first one home wins, nobody gets stuck or is always the fastest, the ending is complete, the result repeats', () => {
    const dur = episodeDuration(0, DEFAULT_FORMAT, true);
    const lengths: number[] = [];
    const won = new Set<string>();
    let focusWins = 0;
    for (let seed = 1; seed <= 14; seed++) {
      const e = simulateEpisode(spec(seed), seed * 101, '9:16', dur);
      expect(e.forcedArrivals, `seed ${seed}`).toBe(0);
      lengths.push(e.videoSeconds);
      // no sum changes what everybody saw
      expect(e.outcome.winners).toEqual([e.outcome.firstFinisher]);
      won.add(e.outcome.firstFinisher!);
      // only the two of the bet race: one of them wins, and the other one is second
      const bet = spec(seed).bet!;
      const two = [bet.focus, bet.other].map((i) => e.outcome.participants[i]);
      expect([...e.outcome.finishOrder.slice(0, 2)].sort()).toEqual([...two].sort());
      if (e.outcome.firstFinisher === two[0]) focusWins++;
      // the ending is never cut by the end of the video
      expect(e.videoSeconds - 4, `seed ${seed}`).toBeLessThan(dur - 0.5);
      expect(Math.max(...e.outcome.powerRanking.map((r) => r.power))).toBe(e.outcome.powerRanking[0].power);
      if (seed === 3) expect(simulateEpisode(spec(seed), seed * 101, '9:16', dur).outcome).toEqual(e.outcome);
    }
    expect(FIRST_FINISH_BONUS).toBe(100);
    expect(won.size).toBe(4);
    expect(focusWins).toBeGreaterThan(2);
    expect(focusWins).toBeLessThan(12);
    expect(Math.min(...lengths)).toBeGreaterThan(18);
    expect(Math.max(...lengths)).toBeLessThan(26);
  });
});
