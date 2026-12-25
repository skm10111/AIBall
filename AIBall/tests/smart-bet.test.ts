/** Smart Power Grid: the bet as the thread of the whole video (card, payoff, share line) and the choice of the race. */
import { createCanvas } from '@napi-rs/canvas';
import { describe, expect, it } from 'vitest';
import { decisiveSlot } from '../src/simulations/smart-power-grid/calc';
import { drawProp } from '../src/simulations/smart-power-grid/props';
import { drama, leadStory } from '../src/smart/engine/drama';
import { buildSpec } from '../src/smart/engine/spec';
import { generateStory } from '../src/smart/engine/story';
import { activeThread, threadEnding, TWIN_ENDINGS } from '../src/smart/engine/thread';
import { ACTS, CAPTION_MAX, LAST_MAX, SHARE_MAX } from '../src/smart/library/acts';
import { drawAct } from '../src/simulations/smart-power-grid/acts';
import { CAST } from '../src/simulations/power-quest/characters';
import { BET_CARDS, LABEL_MAX, OTHER_PAYS, PROPS } from '../src/smart/library/betCards';
import { BETS } from '../src/smart/library/bets';
import { defaultProfiles } from '../src/smart/profiles';
import { CLASSIC_FORMAT, DEFAULT_FORMAT, DEFAULT_SMART_SETTINGS, type EpisodeEnding, type RaceOutcome } from '../src/smart/types';

const profiles = defaultProfiles();
const noEnding = { victory: [], reaction: [], cliffhanger: { text: '', speaker: 'rex', emotion: 'neutral' } } as unknown as EpisodeEnding;
const story = (seed: number) =>
  generateStory({ episode: 3, history: [], profiles, usage: { lines: {}, episodes: [] }, settings: DEFAULT_SMART_SETTINGS, cliffhanger: null, date: '2026-12-24', seed });
const withBet = () => {
  for (let seed = 1; seed < 200; seed++) {
    const s = story(seed);
    if (activeThread(s)) return s;
  }
  throw new Error('no story with a bet');
};

describe('bet cards', () => {
  it('every bet has a card with short labels', () => {
    expect(Object.keys(BET_CARDS).sort()).toEqual(BETS.map((b) => b.id).sort());
    for (const id of OTHER_PAYS) expect(BET_CARDS[id], id).toBeDefined();
    for (const [id, c] of Object.entries(BET_CARDS)) {
      for (const label of [c.win, c.lose, c.dare]) expect(label.length, `${id}: ${label}`).toBeLessThanOrEqual(LABEL_MAX);
    }
  });

  it('every bet is paid by a performance, whoever wins', () => {
    expect(Object.keys(ACTS).sort()).toEqual(BETS.map((b) => b.id).sort());
    const [p, o] = Object.values(CAST);
    for (const [id, two] of Object.entries(ACTS))
      for (const act of [two.won, two.lost]) {
        expect(act.caption.replace('{p}', 'CARLOS').replace('{o}', 'ROBIN').length, act.caption).toBeLessThanOrEqual(CAPTION_MAX);
        expect(act.share.length, act.share).toBeLessThanOrEqual(SHARE_MAX);
        expect(act.last.length, act.last).toBeLessThanOrEqual(LAST_MAX);
        const shot = (age: number) => {
          const cv = createCanvas(270, 480);
          const ctx = cv.getContext('2d') as unknown as CanvasRenderingContext2D;
          drawAct(ctx, { W: 270, H: 480, floor: 290, r: 56, age }, act, p, o, false, age);
          return Buffer.from(cv.getContext('2d').getImageData(0, 0, 270, 480).data.buffer).toString('base64');
        };
        // it moves, and the same moment always looks the same
        expect(shot(1.1), id).not.toBe(shot(1.4));
        expect(shot(1.1), id).toBe(shot(1.1));
      }
  });

  it('every prop draws something inside its square', () => {
    for (const p of PROPS) {
      const cv = createCanvas(140, 140);
      const ctx = cv.getContext('2d');
      ctx.translate(70, 70);
      drawProp(ctx as unknown as CanvasRenderingContext2D, p, 100);
      const d = ctx.getImageData(0, 0, 140, 140).data;
      let filled = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i] > 128) filled++;
      expect(filled, p).toBeGreaterThan(900);
    }
  });

  it('opens the video only in the quick format and in place of the standard title', () => {
    const s = withBet();
    const spec = (f: typeof DEFAULT_FORMAT) => buildSpec(3, s, noEnding, [], f).bet;
    expect(spec(DEFAULT_FORMAT)).toMatchObject({ card: true });
    expect(spec({ ...DEFAULT_FORMAT, midStory: true, titleText: 'My own title' })).toMatchObject({ card: false });
    expect(spec({ ...DEFAULT_FORMAT, midStory: true, title: false })).toMatchObject({ card: false });
    expect(spec(CLASSIC_FORMAT)).toBeUndefined();
  });

  it('two of them come to collect when the focus had a twin', () => {
    const s = withBet();
    const lines = threadEnding(s, true, profiles, true).map((l) => l.text);
    expect(TWIN_ENDINGS.won).toContainEqual(lines);
    expect(threadEnding(s, true, profiles).map((l) => l.text)).not.toEqual(lines);
  });
});

describe('the most exciting race', () => {
  const o = (a: number, b: number, first: string, winners = ['rex']) =>
    ({
      powerRanking: [
        { who: 'rex', power: a, rank: 1 },
        { who: 'joye', power: b, rank: 2 },
      ],
      winners,
      firstFinisher: first,
      events: [],
      videoSeconds: 70,
    }) as unknown as RaceOutcome;
  it('is close, turns late and is not won by the fastest ball; who wins does not matter', () => {
    const f = (outcome: RaceOutcome, leadChanges = 0, lastChange = 0) => drama({ outcome, leadChanges, lastChange });
    expect(f(o(500, 480, 'rex'))).toBeGreaterThan(f(o(1000, 200, 'rex')));
    expect(f(o(500, 400, 'joye'))).toBeGreaterThan(f(o(500, 400, 'rex')));
    expect(f(o(500, 400, 'rex'), 1, 1)).toBeGreaterThan(f(o(500, 400, 'rex'), 1, 0.2));
    expect(f(o(500, 400, 'rex'))).toBeGreaterThan(f(o(500, 500, 'rex', ['rex', 'joye'])));
    const swap = o(500, 480, 'joye', ['joye']);
    swap.powerRanking = [
      { who: 'joye', power: 500, rank: 1 },
      { who: 'rex', power: 480, rank: 2 },
    ];
    expect(f(swap)).toBe(f(o(500, 480, 'rex')));
  });
  it('knows the late turn', () => {
    expect(leadStory([[0], [1], [0, 1], [2]])).toEqual({ leadChanges: 2, lastChange: 1 });
    expect(leadStory([[0], [0]])).toEqual({ leadChanges: 0, lastChange: 0 });
    expect(
      decisiveSlot([
        [5, 1],
        [5, 9],
        [5, 9],
        [20, 9],
        [20, 19],
      ]),
    ).toBe(3);
    expect(
      decisiveSlot([
        [5, 1],
        [6, 2],
      ]),
    ).toBe(-1);
  });
});
