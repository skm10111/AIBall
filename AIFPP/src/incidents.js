// The accidents that can happen anywhere in a ride. Every scene works in two ways:
//   scene(t0, false)  the rider gets through; returns how long it takes, and all is calm again after it
//   scene(t0, true)   it ends the ride; returns the second of the hit
// Nobody is ever hit: with people and dogs the rider swerves and falls.
// Only rnd-based chance (rr, pick) may be used here, see README.
import { curve } from './story.js';

export function makeIncidents({ ride, plan, c, wide, place, LANE, at, head, cue, add, ahead, lookAway, rr, pick }) {
  const v = c / 3.6;
  const night = plan.time === 'night';
  /** A gap in metres that `ahead` leaves as it is, although it shrinks long gaps in slow places. */
  const real = (g) => (g > 14 ? 14 + (g - 14) / (c / 88) : g);
  const calm = (a, b) => ride.calm.push([a, b]);
  /** Something that stands there. `gap`: metres in front of the bike at second `when`. */
  const still = (kind, when, gap, x, spec = {}) => add(kind, { parked: true, s: (r) => () => r.bikeS(when) + gap, x: () => x, on: [when - 7, when + 3], ...spec });
  /** Something painted or lying on the road. */
  const patch = (kind, when, off, long, x0, x1, more = {}) => ride.patches.push({ kind, at: when, off, long, x0, x1, ...more });
  const prop = (kind, when, off, more = {}) => ride.things.push({ kind, at: when, off, ...more });
  const puff = (make) => ride.puffs.push(make);

  // ---------------------------------------------------------------- what the rider does
  /** The tyres lose the road at second m. */
  const slip = (m, crash, { side = pick([-1, 1]), slow = 1, x = LANE, long = 0, over = false } = {}) => {
    cue('skid-short', m, { gain: -1 });
    calm(m - 0.1, m + 1.8 + long);
    if (crash) {
      const from = m + 0.5 + long * 0.6;
      const hit = from + (over ? 0.65 : 0.8);
      const len = hit - m;
      at('panic', m, [[-0.05, 0], [0.2, 0.9], [len, 1]]);
      at('x', m, [[0, x], [0.24, x + 0.4 * side], [0.5, x - 0.3 * side], [len, x + 0.8 * side]]);
      at('speed', m, [[0, c * slow], [from - m, c * slow * 0.88], [len, c * slow * 0.55]]);
      ride.tumble = { from, to: hit, way: side, over };
      ride.engineCut = from;
      cue('skid-long', from - 0.1, { length: 1.3, gain: 1 });
      if (!over) cue('sparks', from + 0.25, { length: 1 });
      cue('thump', from + 0.3);
      return hit;
    }
    at('panic', m, [[-0.05, 0], [0.25, 0.85], [1.2 + long, 0.6], [2 + long, 0]]);
    at('x', m, [[0, x], [0.4, x + 0.5 * side], [0.85, x - 0.55 * side], [1.35, x + 0.3 * side], ...(long ? [[1.35 + long, x - 0.25 * side]] : []), [2.4 + long, LANE]]);
    at('speed', m, [[0, c * slow], [1 + long, c * slow * 0.76], [1.7 + long, c * slow * 0.78], [3.3 + long, c]]);
    cue('skid-short', m + 0.65, { gain: -4 });
    return m + 3.4 + long;
  };
  /** Around something: beside it at second m, at the sideways place `to`. */
  const around = (m, to = -0.95, { lead = 1.05, slow = 0.72, stay = 0.45 } = {}) => {
    at('x', m, [[-lead, LANE], [-0.12, to], [stay, to], [stay + 1.7, LANE]]);
    at('speed', m, [[-lead - 0.05, c], [-0.1, c * slow], [stay, c * (slow + 0.02)], [stay + 2.1, c]]);
    cue('skid-short', m - lead + 0.05, { gain: -2 });
    calm(m - lead, m + 0.8);
    return m + stay + 2.2;
  };
  /** Too late: brakes, a last move, and the hit. */
  const into = (hit, to = LANE - 0.5, { lead = 0.42, slow = 0.74 } = {}) => {
    at('speed', hit, [[-lead, c], [0, c * slow]]);
    at('x', hit, [[-lead, LANE], [0, to]]);
    cue('skid-short', hit - lead + 0.02);
    calm(hit - lead - 0.3, hit);
    return hit;
  };
  /** The two ways to meet something that stands in the lane. Returns [end, second beside it]. */
  const block = (t0, crash, wait, act) => {
    const m = t0 + wait + (crash ? rr(0.4, 1.4) : 0);
    act(m);
    return crash ? into(m) : around(m) - t0;
  };
  const done = (t0, crash, end) => (crash ? end : end - t0);
  /** Bad weather comes, stays and goes. In the last scene it stays. */
  const veil = (kind, from, full, m, crash) => ride.veils.push({ kind, from, full, out: crash ? 1e6 : m + 1.2, end: crash ? 1e6 + 1 : m + 4.2 });
  const hop = (when, high, long) => ride.hops.push({ at: when, high, long });

  /** Something falls off a truck in front of us and comes to rest at second `when`, `gap` metres ahead. */
  const drop = (kind, when, gap, x, { slide = 1.15, wait = 1.3, y0 = 1.5, rest = 0.3, spec = {} } = {}) => {
    const t1 = when - wait;
    const turn = [rr(-4, 4), rr(-3, 3), rr(-4, 4)];
    add(kind, {
      parked: true,
      s: (r) => (t) => {
        const u = Math.min(1, Math.max(0, (t - t1) / slide));
        return r.bikeS(when) + gap - ((v * slide) / 2) * (1 - u) ** 2 - (t < t1 ? (t1 - t) * v : 0);
      },
      x: curve([[t1, x * 0.55 + 0.95], [t1 + slide, x]]),
      y: (t) => {
        const u = Math.max(0, t - t1);
        const f = Math.sqrt((y0 - rest) / 4.9);
        if (u < f) return y0 - 4.9 * u * u;
        const b = (u - f) / 0.42;
        return rest + (b < 1 ? 1.3 * b * (1 - b) : 0);
      },
      twist: (t) => turn.map((q) => q * Math.min(slide, Math.max(0, t - t1))),
      on: [t1, when + 3],
      ...spec,
    });
  };
  /** The open truck that loses them. */
  const loaded = (m, load, crash) => {
    // its back is exactly there where the first piece begins to fall
    const g = real(v * 0.74 + 1.6);
    add('truck', { load, s: ahead(m, [[-6.5, 150], [-3.4, 46], [-1.7, g + 1.5], [-1.1, g], [0, g + 3], [1.2, 34], [3, 70], [6, 150]]), x: () => 2.05, on: [m - 15, m + (crash ? 1 : 7)] });
    cue('truck-near', m - 4, { length: 4.4, gain: -3 });
  };
  const walker = (m, side, xs, spec = {}) => add('person', { side: true, turn: (side * Math.PI) / 2, s: (r) => () => r.bikeS(m) + (spec.gap ?? 1.5), x: curve(xs.map(([u, x]) => [m + u, x])), walk: [m + xs[0][0], m + xs.at(-1)[0]], on: [m - 7, m + 3], ...spec });

  return {
    // -------------------------------------------------- loads that fall
    boxes(t0, crash) {
      const m = t0 + 6.2 + (crash ? rr(0, 0.8) : 0);
      loaded(m, 'boxes', crash);
      if (crash) {
        drop('box', m, 1.75, 1.6, { spec: { last: true } });
        drop('box', m + 0.1, 3.5, 3.1, { wait: 1.15 });
        drop('box', m + 0.2, 6, -0.6, { wait: 1 });
      } else {
        drop('box', m, 0.5, 2.9);
        drop('box', m + 0.1, 4, 1.7, { wait: 1.2 });
        drop('box', m + 0.35, 5, 3.6, { wait: 1.2 });
      }
      for (const u of [0.55, 0.45, 0.2]) cue('thump', m - u, { gain: -4 });
      return crash ? into(m, 1.5) : around(m, -0.95, { lead: 0.95, stay: 0.6 }) - t0;
    },
    logs(t0, crash) {
      const m = t0 + 6.2 + (crash ? rr(0, 0.8) : 0);
      loaded(m, 'logs', crash);
      const spec = { twist: (t) => [-(t - m) * 9 * Math.max(0.12, Math.min(1, (m + 0.4 - t) / 1.4)), 0, 0] };
      drop('log', m, crash ? 1.6 : 0.4, 2.7, { rest: 0.24, spec: { ...spec, last: crash } });
      drop('log', m + 0.12, 4.6, 3.1, { rest: 0.24, wait: 1.15, spec });
      for (const u of [0.6, 0.35]) cue('thump', m - u, { gain: 0 });
      return crash ? into(m, 1.5) : around(m, -0.95, { lead: 0.95, stay: 0.6 }) - t0;
    },
    // -------------------------------------------------- the road is slippery
    downpour(t0, crash) {
      const m = t0 + (crash ? 6.4 : 4.4);
      veil('rain', t0 + 0.3, t0 + 2.4, m, crash);
      cue('downpour', t0 + 0.4, { length: m - t0 + (crash ? 2 : 3.4) });
      at('speed', t0, [[1.4, c], [3, c * 0.88]]);
      return done(t0, crash, slip(m, crash, { slow: 0.88 }));
    },
    puddle(t0, crash) {
      const m = t0 + 3.6 + (crash ? rr(1, 2) : 0);
      if (crash) lookAway(m - 0.55, 1.7, 'mirror');
      patch('water', m, 0, 8.5, 0.2, 4.6);
      cue('splash', m + 0.03);
      spray(m, m + 0.45, 1);
      return done(t0, crash, slip(m + 0.1, crash));
    },
    flood(t0, crash) {
      const m = t0 + 3.4 + (crash ? rr(0.6, 1.4) : 0);
      // the last time nobody sees it in time: full speed into the water, and the tyres float
      const slow = crash ? 0.94 : 0.66;
      at('speed', m, [[crash ? -0.3 : -1.5, c], [-0.1, c * slow]]);
      patch('water', m, 0, crash ? 46 : 34, -7, 7, { deep: true });
      if (!crash) cue('skid-short', m - 1.3, { gain: -5 });
      cue('splash', m);
      spray(m, m + (crash ? 1.7 : 34 / (v * slow)), crash ? 2.6 : 1.5);
      return done(t0, crash, slip(m + (crash ? 0.35 : 0.5), crash, { slow }));
    },
    oil(t0, crash) {
      const m = t0 + 3.4 + (crash ? rr(1, 2) : 0);
      if (crash) lookAway(m - 0.5, 1.6, 'fuel');
      patch('oil', m, 0, 11, 0.5, 3.9);
      return done(t0, crash, slip(m + 0.12, crash));
    },
    ice(t0, crash) {
      const m = t0 + 3.2 + (crash ? rr(1, 2.2) : 0);
      patch('ice', m, 0, 20, 0, 4.2);
      return done(t0, crash, slip(m + 0.15, crash, { long: 0.35 }));
    },
    gravel(t0, crash) {
      const m = t0 + 3.8 + (crash ? rr(0.4, 1.2) : 0);
      patch('gravel', m, 0, 24, -0.2, 4.4);
      if (crash) {
        // no sign, and a van in front hides it: the stones come out from under its wheels
        add('van', { color: 0xd8d5cc, s: ahead(m, [[-9, 150], [-4, 40], [-2, 12.5], [0, 11], [1, 13], [3, 24]]), x: () => 2, on: [m - 15, m + 4] });
        for (const u of [12, 19]) prop('cone', m, u, { x: 4.6 });
      } else {
        prop('works', m, -34);
        for (const u of [-9, -2, 5, 12, 19]) prop('cone', m, u, { x: 4.6 });
      }
      cue('stones', m, { length: crash ? 2 : 1.2 });
      at('rough', m, [[-0.1, 0], [0.1, 0.7], [1, 0.6], [1.5, 0]]);
      return done(t0, crash, slip(m + 0.25, crash));
    },
    wave(t0, crash) {
      const m = t0 + 3.6 + (crash ? rr(0.8, 1.6) : 0);
      patch('water', m, -3, 16, -1, 5.2, { from: m - 0.65 });
      cue('splash', m - 0.9, { gain: 3 });
      cue('gust', m - 0.8, { gain: 2 });
      at('gust', m, [[-0.3, 0], [0.05, -1], [0.8, 0]]);
      puff((e) => {
        const s0 = ride.bikeS(m) + 4;
        const white = night ? [0.4, 0.45, 0.5] : [0.85, 0.92, 0.97];
        e.emit(m - 1, m - 0.35, 420, 1.7, (tb, h) => ({ s: s0 + (h(0) - 0.5) * 17, x: 7 + h(1) * 2.5, up: -0.6, vs: (h(2) - 0.5) * 3, vx: -3 - 6.5 * h(3), vy: 6 + 6.5 * h(4), fall: 11, size: 0.5, grow: 1.7, alpha: 0.42, color: white }));
        e.emit(m - 1, m - 0.35, 700, 1.7, (tb, h) => ({ kind: e.CHIP, s: s0 + (h(0) - 0.5) * 17, x: 7 + h(1) * 2.5, up: -0.4, vs: (h(2) - 0.5) * 4, vx: -3 - 8 * h(3), vy: 6 + 8 * h(4), fall: 11, size: 0.02 + 0.05 * h(5), alpha: 1, color: white }));
      });
      spray(m + 0.05, m + 0.6, 1);
      return done(t0, crash, slip(m + 0.1, crash, { side: -1 }));
    },
    // -------------------------------------------------- nothing to see
    fog(t0, crash) {
      const m = t0 + 6 + (crash ? rr(0, 1) : 0);
      veil('fog', t0, t0 + 2.6, m, crash);
      still('van', m, crash ? 3.95 : 0, 2.1, { last: crash, hazard: !crash, color: 0xb9bfc4 });
      if (!crash) cue('beep', m + 0.4, { gain: -3 });
      return crash ? into(m) : around(m, -0.95, { lead: 0.95 }) - t0;
    },
    sandstorm(t0, crash) {
      const m = t0 + 6.4 + (crash ? rr(0, 0.8) : 0);
      veil('sand', t0, t0 + 2.4, m, crash);
      cue('storm-wind', t0 + 0.3, { length: m - t0 + (crash ? 0 : 3) });
      at('gust', t0, [[1.4, 0], [2.2, 0.5], [3.2, -0.35], [4.4, 0.4], [5.6, 0]]);
      if (wide) still('car', m, crash ? 3.6 : 0, 2, { last: crash });
      else {
        // a car on the other side has lost its way too
        add('car', { last: crash, dir: -1, bright: true, s: (r) => (t) => r.bikeS(m) + (crash ? 3.7 : 0) + (m - t) * 15, x: curve(crash ? [[m - 1.4, 0.4], [m, 1.9]] : [[m - 2, 0.6], [m - 0.3, -0.6], [m + 1, -1.8]]), on: [m - 6, m + 3] });
        cue('horn-front', m - 0.6, { gain: -2, length: 0.8 });
      }
      return crash ? into(m, wide ? 1.4 : 2.4) : around(m, wide ? -0.95 : 3.2, { lead: 0.9 }) - t0;
    },
    whiteout(t0, crash) {
      const m = t0 + 6.4 + (crash ? rr(0, 0.8) : 0);
      veil('snow', t0, t0 + 2.6, m, crash);
      cue('snow-wind', t0 + 0.3, { length: m - t0 + (crash ? 0 : 3) });
      // a slow truck, white with snow
      add('truck', { last: crash, unlit: crash, s: ahead(m, crash ? [[-8, real(120)], [-3, real(42)], [-1, real(14)], [0, 1.55], [2, 1.5]] : [[-8, real(130)], [-3, real(52)], [-1, 16], [0, 3], [1.1, -13], [3, -45]]), x: () => 2.1, on: [m - 9, m + 4] });
      return crash ? into(m, 1.5) : around(m, -1.6, { lead: 1.2, slow: 0.86, stay: 1.4 }) - t0;
    },
    glare(t0, crash) {
      const m = t0 + 5 + (crash ? rr(0, 1.2) : 0);
      const u = crash ? 0.5 : 0.95; // the eyes see again so long before it
      ride.glare.push(...[[-u - 1.15, 0], [-u - 0.85, 1], [-u - 0.12, 1], [-u + 0.1, 0]].map(([q, k]) => [m + q, k]));
      cue('flash', m - u - 1.1);
      ride.glareFrom = ride.glareFrom ?? 'sun';
      still('van', m, crash ? 3.95 : 0, 2.2, { last: crash, brake: [m - 7, m + 9], on: [m - u - 0.7, m + 3] });
      return crash ? into(m, LANE - 0.3, { lead: 0.26, slow: 0.86 }) : around(m, -0.95, { lead: 0.95 }) - t0;
    },
    'high-beam'(t0, crash) {
      const m = t0 + 5.4 + (crash ? rr(0, 1) : 0);
      const u = crash ? 0.5 : 1.1;
      add('car', { dir: -1, bright: true, s: (r) => (t) => r.bikeS(m - u - 0.3) + (m - u - 0.3 - t) * 23, x: () => (wide ? -10.8 : -2), on: [m - 6, m + 2] });
      ride.glare.push(...[[-u - 1.2, 0], [-u - 0.85, 1], [-u - 0.12, 1], [-u + 0.1, 0]].map(([q, k]) => [m + q, k]));
      cue('flash', m - u - 1.15);
      ride.glareFrom = 'car';
      cue('car-pass', m - u - 2.6, { gain: -3 });
      still('car', m, crash ? 3.6 : 0, 2.2, { last: crash, unlit: true, color: 0x23262a, on: [m - u - 0.7, m + 3] });
      return crash ? into(m, 1.7, { lead: 0.26, slow: 0.86 }) : around(m, -0.95, { lead: 0.9 }) - t0;
    },
    headlight(t0, crash) {
      const m = t0 + 5.6 + (crash ? rr(0, 1) : 0);
      const back = crash ? 0.38 : 1.15;
      ride.lamp.push(...[[-3.6, 1], [-3.55, 0.1], [-3.4, 0.9], [-3.25, 0.15], [-3.1, 0.7], [-3, 0], [-back, 0], [-back + 0.05, 1]].map(([q, k]) => [m + q + (crash && q < -2 ? 1.5 : 0), k]));
      for (const u of [3.55, 3.25, 3].map((q) => q - (crash ? 1.5 : 0))) cue('lamp-off', m - u);
      at('speed', m, [[-2.8, c], [-1.7, c * 0.9], [-1.2, c * 0.9]]);
      still('car', m, crash ? 3.6 : 0, 2.1, { last: crash, unlit: true, color: 0x1c1e22 });
      if (crash) {
        at('speed', m, [[-0.35, c * 0.88], [0, c * 0.7]]);
        at('x', m, [[-0.33, LANE], [0, 1.5]]);
        cue('skid-short', m - 0.33);
        calm(m - 1.5, m);
        return m;
      }
      return around(m, -0.95, { lead: 0.95 }) - t0;
    },
    // -------------------------------------------------- the wind and the bike itself
    crosswind(t0, crash) {
      const m = t0 + 4.4 + (crash ? rr(0.4, 1.2) : 0);
      const gust = (from, to) => {
        cue('gust', from - 0.2, { gain: 6 });
        puff((e) => e.emit(from - 0.5, to, 46, 1.1, (tb, h) => ({ s: ride.bikeS(tb) + 5 + 40 * h(0), x: wide ? -9 + 3 * h(1) : 5 + 3 * h(1), up: 0.1 + 0.6 * h(2), vs: (h(3) - 0.5) * 3, vx: (wide ? 1 : -1) * (9 + 8 * h(4)), vy: 0.3, size: 0.4, grow: 1.8, alpha: 0.24, color: e.earth, flat: 0.5 })));
      };
      if (wide) {
        gust(m, m + 1.4);
        at('gust', m, [[-0.2, 0], [0.15, 1.6], [0.8, 1], [1.7, 0]]);
        if (crash) return slip(m + 0.1, true, { side: 1, x: 2.3 });
        at('x', m, [[0, LANE], [0.6, 3.9], [1.2, 3.7], [2.6, LANE]]);
        at('panic', m, [[0, 0], [0.3, 0.5], [1.4, 0]]);
        at('speed', m, [[0, c], [0.9, c * 0.84], [2.8, c]]);
        calm(m, m + 1.4);
        return m + 3 - t0;
      }
      // it pushes us to the other lane, and there a truck is coming
      gust(m - 0.75, m + 0.5);
      add('truck', { last: crash, dir: -1, bright: true, s: (r) => (t) => r.bikeS(m) + (crash ? 13 : 6) + (m - t) * 20, x: () => (crash ? -2 : -2.35), on: [m - 7, m + 4] });
      cue('truck-pass', m - 2.6);
      cue('horn-front', m - 0.7, { length: 1 });
      at('gust', m, [[-0.75, 0], [-0.4, -1.6], [0.1, -1], [0.9, 0]]);
      calm(m - 0.7, m + 0.8);
      if (crash) {
        at('x', m, [[-0.75, LANE], [0, -0.95]]);
        at('panic', m, [[-0.6, 0], [-0.25, 0.8], [0, 1]]);
        at('speed', m, [[-0.5, c], [0, c * 0.85]]);
        return m;
      }
      at('x', m, [[-0.75, LANE], [-0.2, 0.45], [0.35, 0.6], [1.9, LANE]]);
      at('panic', m, [[-0.6, 0], [-0.25, 0.5], [0.9, 0]]);
      at('speed', m, [[-0.6, c], [0.3, c * 0.86], [2.2, c]]);
      return m + 2.4 - t0;
    },
    burst(t0, crash) {
      const m = t0 + 3 + (crash ? rr(1, 2.4) : 0);
      cue('bang', m);
      at('gust', m, [[-0.02, 0], [0.06, 0.8], [0.3, 0]]);
      at('rough', m, [[0, 0], [0.1, 1], [1.6, 0.8], [2.4, 0]]);
      cue('bumps', m + 0.15, { length: 1.5, gain: -2 });
      return done(t0, crash, slip(m, crash, { long: 0.5 }));
    },
    brakes(t0, crash) {
      const m = t0 + 6.4 + (crash ? rr(0, 0.8) : 0);
      // the hands pull, the fingers shake, and the needle hardly moves
      at('panic', m, [[-2.1, 0], [-1.7, 0.45], [-0.3, 0.6], ...(crash ? [[0, 1]] : [[0.7, 0]])]);
      add('car', { last: crash, brake: [m - 2.6, m + 9], s: ahead(m, crash ? [[-8, real(120)], [-2.6, real(38)], [-1.2, real(17)], [0, 3.55], [2, 3.5]] : [[-8, real(120)], [-2.6, real(34)], [-1.1, 12], [0, 0], [1.2, -11], [3, -32]]), x: () => 2.1, on: [m - 11, m + 4] });
      at('speed', m, [[-2, c], [0, c * 0.93]]);
      cue('beep', m - 1.3, { gain: 1 });
      calm(m - 1.9, m + 0.5);
      if (crash) {
        at('x', m, [[-0.3, LANE], [0, 1.4]]);
        return m;
      }
      at('x', m, [[-1.3, LANE], [-0.2, -0.95], [0.7, -0.95], [2.2, LANE]]);
      at('speed', m, [[1, c * 0.8], [2.8, c]]);
      return m + 2.9 - t0;
    },
    // -------------------------------------------------- cars, people, animals
    door(t0, crash) {
      const m = t0 + 3.8 + (crash ? rr(0.4, 1.6) : 0);
      ride.space.push(m);
      still('car', m, crash ? 1.6 : 0.5, 4.75, { last: crash, door: m - (crash ? 0.55 : 1) });
      still('car', m, -9, 4.85, {});
      if (crash) {
        at('x', m, [[-2.4, LANE], [-1, 2.55], [-0.3, 2.6], [0, 2.4]]);
        at('speed', m, [[-0.35, c], [0, c * 0.8]]);
        cue('skid-short', m - 0.35);
        calm(m - 0.5, m);
        return m;
      }
      return around(m, 0.55, { lead: 0.85, slow: 0.8 }) - t0;
    },
    pedestrian(t0, crash) {
      const m = t0 + 4 + (crash ? rr(0.4, 1.4) : 0);
      ride.space.push(m);
      still('van', m, -2.6, 4.95, { color: 0xd8d5cc });
      walker(m, 1, [[-2.4, 6.4], [-1.45, 3.1], [-0.95, 2.05], [-0.45, 1.85], [0, 2.15], [1.4, 4.4]]);
      cue('beep', m - 0.9);
      if (!crash) return around(m, -1, { lead: 0.8, slow: 0.6 }) - t0;
      return fallAside(m, -1);
    },
    football(t0, crash) {
      const m = t0 + 4.4 + (crash ? rr(0.2, 1.2) : 0);
      ride.space.push(m);
      still('car', m, -4.6, 4.85, {});
      add('ball', { side: true, turn: 0, s: (r) => () => r.bikeS(m) + 3, x: curve([[m - 2.6, 8.5], [m - 1.3, 3], [m - 0.3, -2.6], [m + 1.5, -5.6]]), y: (t) => 0.11 + Math.abs(Math.sin((t - m) * 5)) * 0.22 * Math.max(0.1, Math.min(1, m + 0.4 - t)), twist: (t) => [0, 0, (t - m) * 14], on: [m - 2.6, m + 3] });
      walker(m, 1, [[-2.3, 8.4], [-1.2, 3.3], [-0.75, 2.3], [-0.25, 2.05], [0.4, 2.4], [2, 4.6]], { gap: 2.6, run: true });
      cue('beep', m - 0.8);
      if (!crash) return around(m, -1, { lead: 0.8, slow: 0.62 }) - t0;
      return fallAside(m, -1.1);
    },
    herd(t0, crash) {
      const m = t0 + 6 + (crash ? rr(0, 0.8) : 0);
      const cow = (gap, x, side, spec = {}) => add('cow', { side: true, turn: (side * Math.PI) / 2, s: (r) => () => r.bikeS(m) + gap, x: (t) => x - side * (t - m) * 0.35, tone: rr(0, 1), on: [m - 9, m + 5], ...spec });
      if (crash) {
        // the eyes are with the cows in the grass on the left; one more walks out on the right
        lookAway(m - 0.95, 2, 'view', -1);
        for (const [gap, x] of [[-52, -7.6], [-45, -10.5], [-39, -8.2], [-31, -11.5], [-24, -8.8]]) cow(gap, x, gap % 2 ? 1 : -1, { x: () => x });
        cow(1.75, 0, 1, { last: true, tone: 0.7, x: curve([[m - 2.7, 5.9], [m - 1.4, 4.2], [m, 1.7], [m + 1, 1.2]]) });
        cow(4.4, 6.4, 1, { x: () => 6.4 });
        at('speed', m, [[-0.7, c], [0, c * 0.62]]);
        at('x', m, [[-0.65, LANE], [0, 1.5]]);
        cue('skid-long', m - 0.68, { length: 0.7, gain: -2 });
        cue('moo-far', m - 6, { gain: 1 });
        cue('moo', m - 0.8);
        calm(m - 1, m);
        return m;
      }
      cow(0.2, 3.55, 1);
      cow(1.4, -0.95, -1);
      cow(3.2, 5.9, 1);
      cow(-1, -3.7, 1);
      cow(5.4, -3.2, -1);
      cow(4.6, 7.6, -1);
      const slow = 0.34;
      at('speed', m, [[-2.6, c], [-0.7, c * slow], [0.7, c * slow], [3.2, c]]);
      at('x', m, [[-1.7, LANE], [-0.4, 1.32], [0.7, 1.3], [2.2, LANE]]);
      cue('skid-long', m - 2.4, { length: 1.3, gain: -2 });
      cue('beep', m - 1.6, { gain: -1 });
      cue('moo-far', m - 6, { gain: 1 });
      cue('moo', m - 1.1);
      cue('moo-2', m + 0.9, { gain: -2 });
      calm(m - 1.2, m + 0.6);
      return m + 3.3 - t0;
    },
    dog(t0, crash) {
      const m = t0 + 6 + (crash ? rr(0, 0.8) : 0);
      const slow = 0.5;
      if (crash) {
        // it gives up and falls behind. All is well again, and then a second one runs out on the other side
        const m1 = m - 3.4;
        at('speed', m1, [[-2.3, c], [-0.9, c * 0.62], [0.2, c * 0.64], [2.4, c * 0.9]]);
        add('dog', { s: ahead(m1, [[-2.5, 13], [-1.4, 4], [-0.4, 2.2], [0.4, -0.5], [1.4, -9], [3, -30]], 0.02, 0.95), x: curve([[m1 - 2.5, 5.6], [m1 - 1.2, 3.9], [m1, 3.7], [m1 + 1.4, 4.2]]), on: [m1 - 2.5, m1 + 3] });
        head(m1, [[-1.5, { yaw: -0.4, pitch: -0.24 }], [0.3, {}]]);
        cue('bark', m1 - 2, { gain: -4, length: 1.6 });
        cue('gallop', m1 - 1.3, { gain: -5 });
        cue('dog-angry', m1 - 0.6);
        add('dog', { side: true, turn: -Math.PI / 2, s: (r) => () => r.bikeS(m) + 5, x: curve([[m - 1.4, -8.6], [m - 0.6, -1.2], [m - 0.2, 0.3], [m + 2, 0.3]]), on: [m - 1.4, m + 2.4] }); // it stops in the light, and we go around it
        cue('gallop', m - 0.8, { gain: -2 });
        cue('bark', m - 0.6, { length: 0.8 });
        return slip(m - 0.35, true, { slow: 0.9, side: 1 });
      }
      at('speed', t0, [[0.2, c], [1.8, c * slow], [m - t0 - 0.4, c * slow]]);
      add('dog', { s: ahead(m, [[-4.6, -9], [-3.4, -3.4], [-2.2, 1.6], [-1, 3], [0, 3.6], [1, 4.2], [2.4, 2]], 0.02, 0.95), x: curve([[m - 4.6, 5], [m - 2.6, 3.9], [m - 0.75, 3.7], [m + 0.1, 0.6], [m + 1, -3], [m + 2.4, -6]]), on: [m - 4.6, m + 2.4] });
      head(m, [[-3.1, { yaw: -0.5, pitch: -0.3 }], [-1.2, {}]]);
      for (const u of [3.6, 2.2, 0.8]) cue('gallop', m - u, { gain: -5 });
      cue('bark', m - 4.1, { gain: -4, length: 1.6 });
      cue('dog-angry', m - 2.5);
      cue('bark', m + 1, { gain: -3, length: 1.9 });
      cue('beep', m - 0.5);
      at('x', m, [[-0.6, LANE], [0.1, 3.1], [0.8, 3], [2.2, LANE]]);
      at('speed', m, [[0.1, c * 0.36], [0.8, c * 0.4], [3, c]]);
      cue('skid-short', m - 0.55);
      calm(m - 0.6, m + 0.9);
      return m + 3.1 - t0;
    },
    'wrong-way'(t0, crash) {
      const m = t0 + 5 + (crash ? rr(0, 1) : 0);
      if (crash) lookAway(m - 0.95, 1.8, pick(['mirror', 'fuel', 'view']));
      add('car', { last: crash, dir: -1, bright: true, s: (r) => (t) => r.bikeS(m) + (crash ? 3.7 : 0) + (m - t) * 24, x: curve(crash ? [[m - 0.8, 1.5], [m, 2.7]] : [[m - 1.4, 1.7], [m, 0.7], [m + 1, 0.4]]), on: [m - 7, m + 3] });
      cue('horn-front', m - 1, { length: 1 });
      if (crash) return into(m, 3, { lead: 0.7 });
      return around(m, 3.55, { lead: 1, slow: 0.78 }) - t0;
    },
    'u-turn'(t0, crash) {
      const m = t0 + 4.6 + (crash ? rr(0, 1.2) : 0);
      ride.space.push(m);
      const e = crash ? 0 : 0.15;
      add('car', { last: crash, crossing: true, blinks: true, color: 0x7a2018, s: (r) => curve([[m - 2, r.bikeS(m) - 3.2], [m - 0.9, r.bikeS(m) - 1.6], [m + e, r.bikeS(m) + 2.6], [m + 1.6, r.bikeS(m) + 3.4]]), x: curve([[m - 2, 4.9], [m - 1.1, 4.4], [m + e, 2.3], [m + 1.6, crash ? 0.5 : 1.9]]), swing: curve([[m - 1.8, 0], [m - 0.7, 0.5], [m + e, 1.25], [m + 1.6, 1.6]]), on: [m - 8, m + 4] });
      cue('horn-front', m - 0.5, { gain: -4, length: 0.8 });
      return crash ? into(m, 1.2, { lead: 0.6, slow: 0.66 }) : around(m, -1.7, { lead: 1.15, slow: 0.62, stay: 0.6 }) - t0;
    },
    reversing(t0, crash) {
      const m = t0 + 4.4 + (crash ? rr(0, 1.2) : 0);
      ride.open.push({ at: m, off: 2, half: 5, left: false });
      patch('earth', m, crash ? -0.6 : -2.4, 5.2, 4.1, 17);
      add('van', { last: crash, side: true, turn: -Math.PI / 2, brake: [m - 3, m + 3], color: 0x7f8f86, s: (r) => () => r.bikeS(m) + (crash ? 2.2 : 0.2), x: curve(crash ? [[m - 1.4, 10.5], [m - 0.7, 7.4], [m, 3.7], [m + 1, 3.2]] : [[m - 3, 10.5], [m - 1.2, 5.6], [m - 0.4, 4.4], [m + 2, 4.3]]), on: [m - 8, m + 3] });
      for (let i = 0; i < 5; i++) if (!crash || i > 2) cue('reverse', m - 2.4 + i * 0.5);
      return crash ? into(m, 1.1, { lead: 0.5 }) : around(m, -0.95) - t0;
    },
    'pile-up'(t0, crash) {
      const m = t0 + 5 + (crash ? rr(0, 1) : 0);
      const wreck = (kind, gap, x, swing, spec = {}) => add(kind, { parked: true, crossing: true, hazard: true, s: (r) => () => r.bikeS(m) + gap, x: () => x, swing: () => swing, on: [m - 8, m + 4], ...spec });
      if (crash) {
        // a truck in front hides them. It pulls out at the last moment, and there they are
        add('truck', { s: ahead(m, [[-9, 150], [-5, 42], [-3, 17], [-1.6, 13], [0, 15], [2, 30], [4, 60]]), x: curve([[m - 1.75, 2.1], [m - 0.75, -2.15], [m + 3, -2.15]]), on: [m - 15, m + 4] });
        cue('truck-near', m - 4.5, { length: 4.6, gain: -3 });
        wreck('car', 2.6, 1.9, 1.2, { last: true, color: 0x2c4a6e });
        wreck('van', 9, 4.3, -0.35);
        wreck('car', 7, -6.6, 0.5);
        return into(m, 1.2, { lead: 0.6, slow: 0.66 });
      }
      wreck('car', 0, 3.3, 0.4, { color: 0x2c4a6e });
      wreck('car', 1.5, -3.6, 2.4);
      wreck('van', 9, 3.5, -0.35);
      wreck('car', 8, -3.5, 0.5);
      puff((e) => e.emit(m - 8, m + 3, 12, 3, (tb, h) => ({ s: ride.bikeS(m) + 1.5 + h(0), x: -3.2 + h(1), up: 1, vs: 0.2, vx: 0.4, vy: 1.3 + h(2), size: 0.4, grow: 2.2, alpha: 0.3, color: [0.4, 0.4, 0.42] })));
      return around(m, -0.15, { lead: 1.2, slow: 0.5, stay: 0.8 }) - t0;
    },
    // -------------------------------------------------- the road is blocked
    'fallen-tree': (t0, crash) => block(t0, crash, 5, (m) => {
      ride.open.push({ at: m, off: 0, half: 3, left: false, ground: false });
      if (!crash) return still('trunk', m, 0, 3.35);
      // it still stands beside the road. It falls while we look at the land, and we only see the end of it
      lookAway(m - 0.75, 2, 'view', -1);
      const down = m - 0.55;
      const lean = (t) => 1.45 * (1 - Math.min(1, Math.max(0, (t - down + 1.3) / 1.3)) ** 2.2);
      const root = 4.4; // it turns around its roots
      still('trunk', m, 1.7, 0, { last: true, x: (t) => 2.9 + root * (1 - Math.cos(lean(t))), y: (t) => root * Math.sin(lean(t)), twist: (t) => [0, 0, -lean(t)] });
      cue('crack', down - 0.9);
      cue('thump', down, { gain: 3 });
    }),
    branch(t0, crash) {
      const m = t0 + 3.8 + (crash ? rr(0.4, 1.6) : 0);
      const land = m - (crash ? 0.08 : 0.75);
      still('branch', m, crash ? 1.5 : 0, 2.7, { last: crash, y: (t) => 0.18 + (t < land ? Math.min(9, 4.9 * (land - t) ** 2 + 2.6 * (land - t)) : 0.35 * Math.max(0, Math.sin(Math.min(Math.PI, (t - land) * 9))) * 0.6), twist: (t) => [Math.max(0, land - t) * 1.2, 0, Math.max(0, land - t) * 0.8], on: [land - 1, m + 3] });
      cue('crack', land - 0.8);
      cue('thump', land, { gain: 1 });
      puff((e) => e.emit(land - 0.8, land + 0.2, 46, 2.2, (tb, h) => ({ kind: e.LEAF, s: ride.bikeS(m) + (h(0) - 0.5) * 4, x: 0.6 + 4 * h(1), up: 2 + 4 * h(2), vs: (h(3) - 0.5) * 2, vx: (h(4) - 0.5) * 3, vy: -1, sway: 0.4, size: 0.05 + 0.04 * h(5), alpha: 1, color: [0.22, 0.3, 0.08] })));
      return crash ? into(m, 1.4, { lead: 0.35 }) : around(m, -0.95, { lead: 0.95 }) - t0;
    },
    barrier: (t0, crash) => block(t0, crash, 5, (m) => {
      if (crash) {
        // it stands along the edge and is in nobody's way, until a gust turns it into the lane
        const go = m - 1.05;
        const turned = curve([[go, 0], [go + 0.85, 1]]);
        still('barrier', m, 1.5, 0, { last: true, x: (t) => 4.75 - 2.4 * turned(t), twist: (t) => [0, (Math.PI / 2) * (1 - turned(t)), 0.05 * Math.sin(turned(t) * 9)] });
        for (const u of [-10, -5, 7, 12]) prop('cone', m, u, { x: 4.7 });
        cue('gust', go - 0.25, { gain: 5 });
        cue('clank', go + 0.25, { gain: -3 });
        at('gust', go, [[-0.1, 0], [0.25, -0.9], [0.8, 0]]);
        return;
      }
      still('barrier', m, 0, 2.35);
      prop('works', m, -40);
      for (let i = 0; i < 4; i++) prop('cone', m, 3 + i * 3.4, { x: 0.7 });
    }),
    // -------------------------------------------------- holes and bumps
    pothole(t0, crash) {
      const m = t0 + 3.4 + (crash ? rr(1, 2) : 0);
      if (crash) lookAway(m - 0.45, 1.6, 'fuel');
      ride.holes.push({ at: m, off: 0.2, long: 1.25, x0: 1.25, x1: 2.6, deep: 0.45 });
      ride.holes.push({ at: m, off: 5.5, long: 0.9, x0: 2.9, x1: 3.7, deep: 0.3 });
      if (!crash) {
        // only the edge of it
        hop(m + 0.03, -0.09, 0.8);
        cue('thump', m + 0.02, { gain: 0 });
        return slip(m + 0.05, false) - t0;
      }
      hop(m + 0.03, -0.2, 1);
      cue('thump', m + 0.02, { gain: 5 });
      return slip(m + 0.05, true, { over: true });
    },
    manhole(t0, crash) {
      const m = t0 + 3.4 + (crash ? rr(1, 2.2) : 0);
      patch('manhole', m, 0, 0.9, 1.45, 2.35);
      hop(m + 0.02, 0.1, 0.7);
      cue('clank', m);
      return done(t0, crash, slip(m + 0.06, crash, { over: true }));
    },
    'speed-bump'(t0, crash) {
      const m = t0 + 3.4 + (crash ? rr(1, 2.2) : 0);
      if (crash) lookAway(m - 0.4, 1.7, 'mirror');
      patch('hump', m, 0, 1.3, -4.2, 4.2);
      hop(m + 0.03, crash ? 0.55 : 0.32, crash ? 13 : 9);
      cue('thump', m, { gain: 3 });
      cue('thump', m + (crash ? 0.5 : 0.36), { gain: 3 });
      return done(t0, crash, slip(m + (crash ? 0.5 : 0.36), crash, { over: true }));
    },
    collapse(t0, crash) {
      const m = t0 + 4.8 + (crash ? rr(0, 1.2) : 0);
      ride.open.push({ at: m, off: 6, half: 9, left: false, ground: false });
      ride.holes.push({ at: m, off: 1, long: 13, x0: 0.35, x1: 11, deep: 7, open: true });
      if (crash) lookAway(m - 0.4, 2, 'view');
      cue('stones', m - (crash ? 0.4 : 0.9), { length: 2 });
      if (!crash) return around(m + 0.35, -1.6, { lead: 1.35, slow: 0.62, stay: 0.5 }) - t0;
      return intoHole(m);
    },
    bridge(t0, crash) {
      const m = t0 + 5 + (crash ? rr(0, 1) : 0);
      ride.open.push({ at: m, off: 4, half: 20, left: true, ground: false });
      ride.bridges.push({ at: m, off: 4, half: 15, deep: 13 });
      ride.holes.push({ at: m, off: 1, long: 9.5, x0: 0.4, x1: 4.9, deep: 13, open: true });
      if (crash) lookAway(m - 0.4, 2, 'view');
      else prop('danger', m, -30);
      cue('stones', m - 0.7, { length: 1.6, gain: -4 });
      if (!crash) return around(m + 0.3, -1.7, { lead: 1.35, slow: 0.6, stay: 0.5 }) - t0;
      return intoHole(m);
    },
    // -------------------------------------------------- the mountain comes down
    avalanche: (t0, crash) => slide(t0, crash, 'snow'),
    mudslide: (t0, crash) => slide(t0, crash, 'mud'),
    crossing(t0, crash) {
      const m = t0 + 5.4 + (crash ? rr(0, 0.8) : 0);
      ride.open.push({ at: m, off: 7, half: 7, left: true });
      const down = m - (crash ? 0.7 : -0.25);
      ride.crossings.push({ at: m, off: crash ? 1.2 : 1, rails: 7, close: [down - (crash ? 1 : 1.9), down], light: m - (crash ? 1.7 : 3.4) });
      if (crash) lookAway(m - 1.1, 2, 'mirror');
      for (let u = -3.4; u < 1.4; u += 0.42) if (!crash || (u < 0 && u > -1.8)) cue('bell', m + u);
      cue('train-horn', m - (crash ? 0.8 : 1.6), { length: 1.5, gain: -2 });
      cue('train', m - (crash ? 2.4 : 5), { length: crash ? 8.4 : 11 });
      const side = pick([-1, 1]);
      const pass = m + (crash ? 0.25 : 1.35); // the engine is in the middle of the road
      for (let i = 0; i < 6; i++) add(i ? 'wagon' : 'loco', { side: true, turn: (side * Math.PI) / 2, bright: true, y: () => 0.0, s: (r) => () => r.bikeS(m) + 8, x: (t) => side * ((i ? 17.9 + 8 + (i - 1) * 16.9 - 8.5 : 0) - (t - pass) * 21), on: [m - 9, m + 5] });
      if (crash) return into(m, 1.7, { lead: 0.95, slow: 0.5 });
      // under the barrier, over the rails, and it thunders past behind us
      at('speed', m, [[-1.6, c], [-0.2, c * 1.12], [0.8, c * 1.14], [3, c]]);
      at('x', m, [[-1.4, LANE], [-0.2, 0.75], [0.7, 0.8], [2.2, LANE]]);
      at('rough', m, [[0.05, 0], [0.2, 0.7], [0.6, 0]]);
      cue('bumps', m + 0.2, { length: 0.35, gain: 2 });
      lookAway(m + 2.6, 1.5, 'mirror');
      calm(m - 1.4, m + 1.4);
      return m + 3.3 - t0;
    },
  };

  // ---------------------------------------------------------------- shared parts, used above
  /** Water that our own wheels throw up. */
  function spray(from, to, much) {
    puff((e) => {
      e.emit(from, to, 150 * much, 0.75, (tb, h) => {
        const side = h(0) < 0.5 ? -1 : 1;
        const own = ride.speedKmh(tb) / 3.6;
        return { s: ride.bikeS(tb) + 1.2, x: ride.bikeX(tb) + side * 0.15, up: 0.05, vs: own * (0.75 + 0.35 * h(1)), vx: side * (1.5 + 4 * h(2)), vy: 0.9 + 2.4 * h(3), fall: 6, size: 0.14, grow: 0.8, alpha: 0.2, color: e.water };
      });
      e.emit(from, to, 170 * much, 0.7, (tb, h) => {
        const side = h(0) < 0.5 ? -1 : 1;
        const own = ride.speedKmh(tb) / 3.6;
        return { kind: e.CHIP, near: true, s: ride.bikeS(tb) + 1.2, x: ride.bikeX(tb) + side * 0.15, up: 0.05, vs: own * (0.9 + 0.35 * h(1)), vx: side * (1 + 4.5 * h(2)), vy: 1.4 + 3 * h(3), fall: 9.8, size: 0.006 + 0.014 * h(5), alpha: 1, color: e.water };
      });
    });
  }
  /** We miss the person, but the bike does not stay up. */
  function fallAside(m, to) {
    const hit = m + 0.95;
    at('x', m, [[-0.62, LANE], [-0.02, to], [0.3, to - 0.2], [0.95, to - 1]]);
    at('speed', m, [[-0.75, c], [0, c * 0.6], [0.95, c * 0.35]]);
    at('panic', m, [[-0.65, 0], [-0.35, 0.8], [0.95, 1]]);
    ride.tumble = { from: m + 0.1, to: hit, way: -1 };
    ride.engineCut = m + 0.1;
    cue('skid-short', m - 0.7);
    cue('skid-long', m, { length: 1.35, gain: 1 });
    cue('sparks', m + 0.35, { length: 1 });
    cue('thump', m + 0.4);
    calm(m - 0.8, hit);
    return hit;
  }
  function intoHole(m) {
    const from = m + 0.08;
    const hit = from + 0.62;
    at('speed', m, [[-0.6, c], [0, c * 0.62], [0.7, c * 0.55]]);
    at('x', m, [[-0.55, LANE], [0, 1.65]]);
    at('panic', m, [[-0.55, 0], [-0.2, 1], [0.7, 1]]);
    at('pitch', m, [[-0.1, -0.17], [0.7, -0.42]]);
    ride.drop = { from, to: hit };
    ride.engineCut = from;
    cue('skid-long', m - 0.55, { length: 0.6, gain: 2 });
    cue('gust', from);
    calm(m - 0.6, hit);
    return hit;
  }
  function slide(t0, crash, kind) {
    const m = t0 + 5.2 + (crash ? rr(0, 0.9) : 0);
    const color = kind === 'snow' ? (night ? [0.4, 0.45, 0.55] : [0.9, 0.94, 1]) : [0.3, 0.22, 0.14];
    const steep = place.land === 'cliff' ? 0.95 : 0.35;
    // the mass comes from the left, over the road
    const way = curve(crash ? [[m - 1.7, -34], [m - 0.75, -13], [m - 0.1, -1.2], [m + 1, 1]] : [[m - 2.8, -36], [m - 1.5, -14], [m - 0.8, -9.6], [m + 0.5, -7.7], [m + 1, -5.4], [m + 1.6, -0.5], [m + 2.9, 2]]);
    add('heap', { last: crash, mass: kind, side: true, turn: 0, s: (r) => () => r.bikeS(m) + (crash ? 8.6 : 5), x: way, y: (t) => Math.max(0, -way(t) - 9) * steep, on: [m - 2.6, m + 4] });
    if (!crash) for (const [gap, x, u] of [[9, 0.2, 0.7], [13, 3.4, 0.2]]) add('heap', { small: true, mass: kind, side: true, turn: 0, s: (r) => () => r.bikeS(m) + gap, x: curve([[m - 2, -20], [m + u - 1.2, -4.4], [m + u + 0.6, -3.2 + x * 0.1]]), y: (t) => Math.max(0, (m + u - 1.3 - t) * 5), on: [m - 2, m + 4] });
    puff((e) => {
      const s0 = ride.bikeS(m) + (crash ? 8 : 5);
      e.emit(m - (crash ? 1.7 : 2.6), m + (crash ? 0.1 : 1.6), kind === 'snow' ? 150 : 70, 2.2, (tb, h) => ({ s: s0 + (h(0) - 0.5) * 20, x: way(tb) + 1 + 4 * h(1), up: 0.4 + 3 * h(2) + Math.max(0, -way(tb) - 9) * steep, vs: (h(3) - 0.5) * 5, vx: 5 + 7 * h(4), vy: 0.6 + 1.6 * h(5), drag: 1.3, size: 0.8, grow: kind === 'snow' ? 4.2 : 2, alpha: kind === 'snow' ? 0.34 : 0.22, color }));
      e.emit(m - (crash ? 1.5 : 2.4), m + 1, 90, 1.6, (tb, h) => ({ kind: e.CHIP, s: s0 + (h(0) - 0.5) * 18, x: way(tb) + 3.4 + 2 * h(1), up: 0.8 + 2 * h(2) + Math.max(0, -way(tb) - 9) * steep, vs: (h(3) - 0.5) * 6, vx: 5 + 8 * h(4), vy: 1.5 + 3 * h(5), fall: 9.8, size: 0.04 + 0.14 * h(6) ** 2, alpha: 1, color: color.map((q) => q * 0.8) }));
    });
    cue('rockfall', m - (crash ? 1.7 : 2.8), { length: crash ? 1.8 : 4, gain: 4 });
    cue('gust', m - 0.8, { gain: 3 });
    at('rough', m, [[-1.8, 0], [-1.2, 0.35], [0.3, 0.45], [1.1, 0]]);
    if (crash) {
      ride.veils.push({ kind: kind === 'snow' ? 'cloud' : 'mud', from: m - 0.7, full: m + 0.02, out: 1e6, end: 1e6 + 1 });
      head(m, [[-1.1, { yaw: 0.4 }], [-0.55, {}]]);
      return into(m, 2.6, { lead: 0.6, slow: 0.62 });
    }
    // no time to brake: full speed, and it closes the road behind us
    head(m, [[-2.2, { yaw: 0.45 }], [-1.2, {}]]);
    at('speed', m, [[-1.9, c], [-0.4, c * 1.2], [0.8, c * 1.24], [3, c]]);
    at('x', m, [[-1.4, LANE], [-0.2, 3.1], [0.6, 3], [2, LANE]]);
    lookAway(m + 2.5, 1.5, 'mirror');
    calm(m - 1.5, m + 1);
    return m + 3.2 - t0;
  }
}
