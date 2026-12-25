/**
 * The pace of the race on screen: stretches where nothing happens play faster, everything worth watching plays at
 * normal speed. Only the presentation changes (the video shows the same simulation steps in less time), so the race
 * and its result are untouched.
 */
import type { SlowWindow } from '../../types/presentation';

/** playback speed when nobody talks and nothing is picked up */
export const FAST_RATE = 2;
/** playback speed while somebody talks or picks up an ordinary skill (still easy to read) */
export const LIGHT_RATE = 1.35;
/** the same two from GO to the first pickup: nothing is decided yet */
export const HEAD_FAST_RATE = 3;
export const HEAD_LIGHT_RATE = 1.5;
/** the same two once the first ball is home: nobody wants to wait for the others */
export const TAIL_FAST_RATE = 3;
export const TAIL_LIGHT_RATE = 1.9;
/** speed changes are eased over this long, and a shorter stretch is not worth a change */
const RAMP = 0.35;
const MIN_SPAN = 1.3;

export type Span = readonly [from: number, to: number];

export interface PaceInput {
  /** the racing part (race time) */
  from: number;
  to: number;
  /** always at normal speed: books, free falls, legendary pickups, the finish, the break, the opening clip's moment */
  keep: readonly Span[];
  /** slightly faster at most: what is said, ordinary pickups */
  light: readonly Span[];
}

/** the stretches of [from, to] outside every span, longest possible */
export function gaps(from: number, to: number, spans: readonly Span[]): Span[] {
  const out: Span[] = [];
  let at = from;
  for (const [a, b] of [...spans].sort((x, y) => x[0] - y[0])) {
    if (a > at) out.push([at, Math.min(a, to)]);
    at = Math.max(at, b);
    if (at >= to) break;
  }
  if (at < to) out.push([at, to]);
  return out.filter(([a, b]) => b > a);
}

const windows = (spans: readonly Span[], rate: number): SlowWindow[] =>
  spans.filter(([a, b]) => b - a >= MIN_SPAN).map(([a, b]) => ({ s0: a + RAMP, s1: b - RAMP, rate, rampIn: RAMP, rampOut: RAMP, reason: 'quiet' }));

/** the fast windows: a light one over everything that may be hurried, a faster one where nothing happens at all */
export function fastWindows(inp: PaceInput, light = LIGHT_RATE, fast = FAST_RATE): SlowWindow[] {
  return [...windows(gaps(inp.from, inp.to, inp.keep), light), ...windows(gaps(inp.from, inp.to, [...inp.keep, ...inp.light]), fast)].sort(
    (a, b) => a.s0 - b.s0 || a.rate - b.rate,
  );
}
