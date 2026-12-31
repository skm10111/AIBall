// Turns a plan (place, ending, events, seed) into a ride: where everything is at each second.
// Units: seconds, metres, km/h. "s" is the distance along the road, "x" is sideways
// (0 = the line between the two lanes, + = right). The same plan always gives the same ride.
import { makeIncidents } from './incidents.js';
import { makeIntroScenes } from './intros.js';
import { ENDINGS, EVENTS, INCIDENTS, PLACES } from './places.js';
import { EXTRA, buildWays } from './ways.js';

export const FPS = 30;
/** The pause menu after the hit (menu.js): seconds from the hit on, and how long the video still runs. */
export const MENU = { long: 2, open: 0.5, click: 1.5, close: 1.8 };
export const LANE = 1.9;
/** Rear and front of each vehicle, measured from its own origin. */
export const LENGTH = { car: [-2.25, 2.25], van: [-2.6, 2.6], truck: [0, 11.6], deer: [-0.9, 0.9], rock: [-0.8, 0.8], doe: [-0.9, 0.9], racer: [-2.1, 2.1], superbike: [-1, 1], biker: [-1.05, 1.05], cyclist: [-0.9, 0.85], cowcar: [-1.85, 1.85], sofa: [-0.8, 1], bathtub: [-1.35, 1.1], scarecrow: [-0.3, 0.3], haytrike: [-1.85, 1.55], goattruck: [-2.25, 2.25], jogger: [-0.45, 0.45], busstop: [-1.3, 4], snowman: [-0.6, 0.6], rowboat: [-1.7, 1.95], pianotruck: [-3.3, 2.25], ducks: [-6, 6], tractor: [-1.7, 2.05], haywagon: [-2.3, 2.3], loco: [-8.5, 8.5], wagon: [-8, 8], box: [-0.4, 0.4], log: [-0.24, 0.24], ball: [-0.12, 0.12], person: [-0.25, 0.25], dog: [-0.45, 0.45], cow: [-1.15, 1.15], trunk: [-0.35, 0.35], branch: [-0.3, 0.3], barrier: [-0.12, 0.12], heap: [-4.2, 4.2], gantry: [-0.3, 0.3], bus: [-4, 4], plane: [-30, 4], signtrailer: [-1.3, 8.3], drones: [-1, 1] };
export const HALF = { car: 0.95, van: 1, truck: 1.25, deer: 0.3, rock: 0.8, doe: 0.3, racer: 0.86, superbike: 0.35, biker: 0.42, cyclist: 0.32, cowcar: 0.95, sofa: 1.02, bathtub: 0.6, scarecrow: 1.1, haytrike: 1.2, goattruck: 0.95, jogger: 0.35, busstop: 0.9, snowman: 1.1, rowboat: 1.75, pianotruck: 0.95, ducks: 5.5, tractor: 1.02, haywagon: 1.08, loco: 1.5, wagon: 1.45, box: 0.42, log: 1.75, ball: 0.12, person: 0.25, dog: 0.15, cow: 0.36, trunk: 3.7, branch: 1.5, barrier: 1.6, heap: 7.5, gantry: 0.1, bus: 1.2, plane: 5, signtrailer: 1.15, drones: 0.1 };
/** So many of the looks around during calm riding go to the fuel or the mirror, 0 to 1. */
const HABIT = 0.14;
/** How often the left hand lets go and stretches in a long quiet stretch. */
const STRETCH = 0.4;
/** Sideways place of the railway where the bike races the train. */
const RAILS = 19.2;
const soft = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Height of the ground beside the road, compared with the road. */
export const shoulder = (x) => -0.015 - 0.125 * Math.min(1, Math.max(0, (Math.abs(x) - 4.1) / 2.5));

/** Is this place kept free for a scene: a crossing, a drive, a hole, a bridge? x: metres from the middle of the road. */
export const cleared = (ride, s, x) => ride.open.some((o) => Math.abs(s - o.s) < o.half && (x > 0 || o.left));

/** A wall beside the road in front of a side road: sideways place, end before the side road, length. */
export const WALL = { x: 7.9, gap: 2.3, length: 130 };

export function random(seed) {
  let a = (seed >>> 0) + 0x6d2b79f5;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth curve through [time, value] points that never overshoots them. */
export function curve(input) {
  const points = [];
  for (const p of [...input].sort((a, b) => a[0] - b[0])) {
    if (points.length && p[0] - points.at(-1)[0] < 1e-4) points[points.length - 1] = p;
    else points.push(p);
  }
  const n = points.length;
  if (n === 1) return () => points[0][1];
  const slope = points.slice(1).map((p, i) => (p[1] - points[i][1]) / (p[0] - points[i][0]));
  const tangent = points.map((_, i) => {
    if (i === 0 || i === n - 1) return 0;
    const a = slope[i - 1];
    const b = slope[i];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  return (t) => {
    if (t <= points[0][0]) return points[0][1];
    if (t >= points[n - 1][0]) return points[n - 1][1];
    let i = 0;
    while (t > points[i + 1][0]) i++;
    const w = points[i + 1][0] - points[i][0];
    const u = (t - points[i][0]) / w;
    const u2 = u * u;
    const u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * points[i][1] + (u3 - 2 * u2 + u) * w * tangent[i] + (3 * u2 - 2 * u3) * points[i + 1][1] + (u3 - u2) * w * tangent[i + 1];
  };
}

/** Distance driven since `from` at a speed curve in m/s. */
function travel(speed, from, to) {
  const step = 1 / 120;
  const table = [0];
  const n = Math.ceil((to - from) / step) + 2;
  for (let i = 1; i <= n; i++) table.push(table[i - 1] + speed(from + (i - 0.5) * step) * step);
  return (t) => {
    const k = Math.max(0, Math.min(n - 1.001, (t - from) / step));
    const i = Math.floor(k);
    return table[i] + (table[i + 1] - table[i]) * (k - i);
  };
}

/**
 * Lets a vehicle follow a wished position, but only at speeds that it can really drive.
 * The position at `anchor` is exact; from there it is worked out backwards and forwards.
 */
function drive(wish, anchor, min, max, end) {
  const step = 1 / 60;
  const from = -4;
  const n = Math.ceil((end + 2 - from) / step);
  const mid = Math.max(1, Math.min(n - 1, Math.round((anchor - from) / step)));
  const v = new Float64Array(n + 1);
  v[mid] = wish(from + mid * step);
  for (let i = mid - 1; i >= 0; i--) v[i] = Math.min(v[i + 1] - min * step, Math.max(v[i + 1] - max * step, wish(from + i * step)));
  for (let i = mid + 1; i <= n; i++) v[i] = Math.max(v[i - 1] + min * step, Math.min(v[i - 1] + max * step, wish(from + i * step)));
  // soften sudden changes of speed
  const soft = v.map((_, i) => {
    const w = Math.min(14, i, n - i);
    let sum = 0;
    for (let j = -w; j <= w; j++) sum += v[i + j];
    return sum / (2 * w + 1);
  });
  return (t) => {
    const q = Math.max(0, Math.min(n - 1e-3, (t - from) / step));
    const i = Math.floor(q);
    return soft[i] + (soft[i + 1] - soft[i]) * (q - i);
  };
}

const BIKES = [0x6e1512, 0x14202e, 0x2c4a34, 0xc9b98e, 0x8a4a14, 0x1a1a1c];
const HELMETS = [0xe8e2d0, 0x1a1a1c, 0xa8281c, 0x2e5a7a, 0xd8a020];
/** Old cars on a tour. */
const TOUR = [0xa81414, 0x0c4a2c, 0x1c4f9c, 0xe8e0c8, 0xe0a010, 0x4aa0c8];
const CAR_COLORS = [0x8c1f1a, 0xb9bfc4, 0x23415f, 0x2a2c2f, 0xd8d5cc, 0x4a5a3a, 0x7a5a2a, 0x5a1f3a];

export function makeRide(plan) {
  const place = PLACES[plan.place];
  const rnd = random(plan.seed);
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  const rr = (a, b) => a + (b - a) * rnd();
  const wet = ['rain', 'storm', 'snow'].includes(plan.weather);
  const c = place.cruise * (wet ? 0.94 : 1);
  const k = c / 88; // slower places need shorter gaps
  const wide = plan.road === 'wide';

  const keys = { speed: [], x: [], yaw: [], pitch: [], rough: [], gust: [], zoom: [], panic: [] };
  const rest = { speed: c, x: LANE, yaw: 0, pitch: -0.17, rough: 0, gust: 0, zoom: 1, panic: 0 };
  const actors = [];
  const cues = [];
  const blinks = [];
  const ride = { plan, place, wide, wet, actors, cues, blinks, tunnel: null, sideRoad: null, bend: null, lowFuel: 1e9, lightsOff: null, drop: null, calm: [], straights: [], radars: [], trail: null, rail: null, jump: null, tumble: null, flicker: null, after: null,
    // used by the scenes in incidents.js
    habits: [], // what the rider does with a hand: { name, hand, from, to }
    ways: [], // special roads, for the checks: { name, from, to } in metres
    ramp: null, fork: null, over: null, avenue: null, pins: null, viaduct: null, busy: [], level: [],
    patches: [], holes: [], bridges: [], crossings: [], things: [], open: [], space: [], hops: [], veils: [], puffs: [], glare: [], lamp: [], glareFrom: null };
  const pin = (t) => Object.entries(rest).forEach(([name, v]) => keys[name].push([t, v]));
  // its own random numbers, so that the rest of the ride stays as it is
  const mood = random(plan.seed ^ 0x51ed27);
  const habit = random(plan.seed ^ 0x2c9a41);
  const luck = random(plan.seed ^ 0x6e13b7);
  const fidget = random(plan.seed ^ 0x35c1d9);
  const path = random(plan.seed ^ 0x1b7e63);
  /** The left hand goes up and greets back. */
  const greet = (from, to) => ride.habits.push({ name: 'greets a biker', hand: 'greet', from, to });
  const FRONT = { yaw: 0, pitch: -0.17, zoom: 1 };
  /**
   * The rider looks somewhere: one even movement, then the head stays still until the next one.
   * Fast to check something, slow for the scenery. list: [when it begins, { yaw, pitch, zoom }, slow].
   */
  const head = (t0, list, now = FRONT) => {
    const names = Object.keys(FRONT).filter((n) => list.some(([, to]) => n in to));
    now = { ...FRONT, ...now };
    for (const [u, to, slow] of list) {
      const next = { ...FRONT, ...to };
      const far = Math.max(Math.abs(next.yaw - now.yaw), Math.abs(next.pitch - now.pitch));
      const time = (slow ? 1 + 0.5 * far : 0.28 + 0.27 * far) * (0.92 + 0.16 * mood());
      for (const n of names) keys[n].push([t0 + u, now[n]], [t0 + u + time, next[n]]);
      now = next;
    }
  };
  const at = (name, t0, list) => list.forEach(([u, v]) => keys[name].push([t0 + u, v]));
  const cue = (name, t, extra = {}) => cues.push({ name, at: t, ...extra });
  const blink = (from, to) => blinks.push([from, to]);
  /** Position given as a gap in front of the bike. Gaps far away shrink with the cruise speed. */
  const ahead = (t0, list, min = 0.3, max = 1.25) => (r) => {
    const keep = list[0][1] > 0 ? [[list[0][0] - 9, list[0][1] + 190], ...list] : list;
    const gap = curve(keep.map(([u, g]) => [t0 + u, g > 14 ? 14 + (g - 14) * k : g < -6 ? -6 + (g + 6) * k : g]));
    const near = list.reduce((a, b) => (Math.abs(b[1]) <= Math.abs(a[1]) ? b : a));
    return drive((t) => r.bikeS(t) + gap(t), t0 + near[0], (min * c) / 3.6, (max * c) / 3.6, r.end);
  };
  const approach = (r, wish, anchor) => {
    const s = drive(wish, anchor, (0.45 * c) / 3.6, (1.3 * c) / 3.6, r.end);
    const shift = wish(anchor) - s(anchor);
    return (t) => (t < anchor ? s(t) + shift : wish(t));
  };
  const oncoming = (meet, ms) => (r) => (t) => r.bikeS(meet) + (meet - t) * ms;
  const add = (kind, spec) => actors.push({ id: `${actors.length}-${kind}`, kind, dir: 1, color: pick(CAR_COLORS), x: () => LANE + 0.15, ...spec });
  /** Overtaking: out of the lane, past, and back. */
  const passMoves = (t0) => {
    at('x', t0, [[2.3, LANE], [3.8, -1.6], [5.4, -1.6], [6.9, LANE]]);
    at('speed', t0, [[2, c], [3.4, c + 17], [5.5, c + 19], [6.9, c + 6], [8, c]]);
    head(t0, [[1.7, { yaw: 0.36 }], [2.55, {}], [6, { yaw: -0.12 }], [6.6, {}]]);
    blink(t0 + 2, t0 + 3.9);
  };

  /** Full speed through the gap between two trucks; m is the second in the middle of it. */
  const betweenTrucks = (m, last) => {
    const list = [[-10, 170], [-5, 62], [-2, 20], [-0.65, 1.2], [0, -5.8], [0.7, -13], [3, -45], [6, -90]];
    add('truck', { last, s: ahead(m, list), x: last ? curve([[m - 0.75, 2.2], [m + 0.45, 1.83], [m + 0.8, 1.4]]) : () => 2.2, on: [m - 16, m + 8] });
    if (wide) add('truck', { s: ahead(m, list.map(([u, g]) => [u, g + 1.6])), x: () => -2.2, on: [m - 16, m + 8] });
    else add('truck', { dir: -1, bright: true, s: (r) => (t) => r.bikeS(m) + 5.8 + (m - t) * 20, x: () => -2.2, on: [m - 8, m + 4] });
    at('speed', m, [[-4.4, c], [-1.6, c + 26], [0.6, c + 34]]);
    at('x', m, [[-2.9, LANE], [-1.3, 0], [0.4, 0]]);
    at('gust', m, [[-0.8, 0], [-0.45, 0.9], [-0.1, -0.7], [0.3, 0.8], [0.7, -0.4], [1.1, 0]]);
    ride.straights.push([m - 3, m + 3]);
    cue('truck-near', m - 2.6, { length: 3.6 });
    if (!wide) cue('truck-pass', m - 2.4, { gain: -2 });
    cue('horn-front', m - 1.9, { length: 1.3, gain: -4 });
    cue('gust', m - 0.6, { gain: 3 });
  };

  /** A stone that comes down the slope and lands `gap` metres in front of the bike. */
  const fall = (land, gap, x, size, last) =>
    add('rock', {
      last, size, color: 0x8d8272, spin: rr(3, 7),
      s: (r) => () => r.bikeS(land) + gap,
      x: (t) => x - Math.max(0, land - t) * 5.2 + Math.min(1.2, Math.max(0, t - land)) * (last ? 0 : 1.6),
      y: (t) => {
        const u = land - t;
        if (u > 0) return size * 0.75 + 4.9 * u * u + 3.2 * u;
        const b = Math.min(1, -u / 0.55);
        return size * 0.75 + (last ? 0.3 : 0.9) * 4 * b * (1 - b);
      },
      on: [land - 1.5, land + 6],
    });
  /** The eyes leave the road for `len` seconds and are back at `back`. */
  const lookAway = (back, len, kind, side = 1, then = 0) => {
    const [yaw, pitch, zoom] = { fuel: [0, -0.42, 6.8], mirror: [-side * 0.443, -0.185, 3.1], view: [-side * 0.9, -0.07, 1.2] }[kind];
    // the scenery needs more time, because the head turns slowly; back to the road is always fast
    const a = back - len - (kind === 'view' ? 0.9 : 0);
    const home = back - 0.31 - 0.29 * Math.max(Math.abs(yaw - then), Math.abs(pitch + 0.17));
    head(0, [[a - 0.25, { yaw, pitch, zoom }, kind === 'view'], [home, { yaw: then }]]);
    if (kind === 'fuel') {
      ride.lowFuel = Math.min(ride.lowFuel, a - 0.35);
      for (let i = 0; i < 3; i++) cue('fuel-beep', a - 0.35 + i * 0.7);
    }
  };

  const scenes = makeIncidents({ ride, plan, c, wide, place, LANE, at, head, cue, add, ahead, lookAway, rr, pick });

  // ---------------------------------------------------------------- the start
  // new videos begin in the middle of the ride. Older ones stand first, and stay so when they are made again
  ride.running = plan.start === 'riding';
  if (ride.running) {
    for (const [name, v] of Object.entries(rest)) if (!plan.intro || ['rough', 'gust', 'panic'].includes(name)) keys[name].push([0, v]);
    if (plan.intro) {
      const own = random(plan.seed ^ 0x19e6b5);
      makeIntroScenes({ ride, c, wide, place, LANE, at, head, cue, blink, curve, greet, lookAway, shoulder, rnd: own, pick: (list) => list[Math.floor(own() * list.length)],
        add: (kind, spec) => add(kind, { color: 0x8c1f1a, intro: true, ...spec }) })[plan.intro]();
      // what an intro does not say is as always
      for (const name of ['speed', 'x', 'yaw', 'pitch', 'zoom']) if (!keys[name].length) keys[name].push([0, rest[name]]);
    }
  } else {
    keys.speed.push([0, 0], [GO, 0], [GO + 2.4, c * 0.5], [GO + 2.8, c * 0.52], [GO + 5, c * 0.85], [GO + 6.7, c]);
    keys.x.push([0, 2.7], [GO, 2.7], [GO + 2.5, LANE]);
    keys.yaw.push([0, 0]);
    keys.pitch.push([0, -0.44], [GO - 0.8, -0.44], [GO, -0.17], [GO + 5.4, -0.17]);
    keys.rough.push([0, 0]);
    keys.gust.push([0, 0]);
    keys.zoom.push([0, 1]);
    keys.panic.push([0, 0]);
  }

  // ---------------------------------------------------------------- middle events; each returns its length
  const events = {
    // the rider lies down behind the meter; that follows from the speed, see ride.tuck
    sprint(t0) {
      const [more, stay] = [rr(30, 44), rr(2.2, 3.6)];
      at('speed', t0, [[0.3, c], [2.6, c + more], [2.6 + stay, c + more + 2], [4.8 + stay, c]]);
      at('x', t0, [[1.6, LANE], [2.8, 1.1], [2.4 + stay, 1.2], [4 + stay, LANE]]);
      cue('gust', t0 + 1.8, { length: 1.6 + stay });
      return 5.2 + stay;
    },
    // a display with our speed. In time: it turns green. Too late: red, and the camera flashes
    'speed-check'(t0) {
      const late = rnd() < 0.5;
      const limit = Math.round((c * 0.76) / 10) * 10;
      const p = t0 + 5.4;
      ride.radars.push({ at: p, limit, late });
      if (late) at('speed', t0, [[0.2, c], [1.6, c + 15], [3.9, c + 15], [5.4, Math.max(limit + 13, c - 2)], [6.5, limit], [7.4, limit + 2], [9, c]]);
      else at('speed', t0, [[1.4, c], [3.6, limit - 4], [5.8, limit - 4], [7.6, c - 4], [8.8, c]]);
      head(p, [[-2.4, { yaw: -0.2, pitch: -0.02, zoom: 1.6 }], [-0.45, {}]]);
      if (late) {
        for (let i = 0; i < 5; i++) cue('radar-red', p - 1.5 + i * 0.24);
        cue('skid-short', p - 1.3, { gain: -7 });
        ride.snap = p - 0.45;
        cue('shutter', ride.snap);
      } else cue('radar-green', p - 1.75);
      return 9.2;
    },
    'truck-gap'(t0) {
      const m = t0 + 4.7;
      betweenTrucks(m, false);
      at('x', m, [[1.2, 0], [2.9, LANE]]);
      at('speed', m, [[2.4, c + 10], [4, c]]);
      return 8.8;
    },
    // so fast that there is only a shape, a push of wind and the sound
    'speed-bike'(t0) {
      const n = pick([1, 1, 2, 3]);
      for (let i = 0; i < n; i++) {
        const m = t0 + 1.7 + i * rr(0.5, 0.8);
        const v = rr(46, 56);
        add('superbike', { flash: true, color: pick([0xd01818, 0x1450c8, 0x18a048, 0xf0f0f0, 0xf08010]), s: (r) => (t) => r.bikeS(m) + (t - m) * (v + c / 3.6), x: curve([[m, 0.45], [m + 0.9, -0.33]]), on: [m - 1.4, m + 3.4] });
        cue('flyby', m, { speed: v, rate: rr(3, 3.5), gain: 9 });
        at('gust', m, [[-0.06, 0], [0.07, 0.75], [0.22, -0.4], [0.42, 0]]);
      }
      head(t0, [[1.7, { yaw: 0.1 }], [2.5, {}]]);
      return 3.8 + (n - 1) * 0.6;
    },
    racers(t0) {
      const n = pick([2, 3, 3, 4]);
      const colors = [0xa81414, 0x0c4a2c, 0x1c4f9c, 0xe8e0c8, 0xe0a010, 0x4aa0c8];
      // no random sort: Chrome and Node would call it differently, and sound and picture would not match
      const first = Math.floor(rnd() * colors.length);
      let u = 0;
      for (let i = 0; i < n; i++) {
        const t1 = t0 + u;
        const color = colors[(first + i * 5) % colors.length];
        add('racer', { color, number: 1 + Math.floor(rnd() * 98), design: Math.floor(rnd() * 3), dodge: true, s: ahead(t1, [[-3, -125], [0.4, -36], [2.6, -3], [3.5, 6], [4.9, 15], [6.8, 50], [10, 165]], 0.3, Math.min(2.2, 212 / c)), x: curve([[t1 + 4.2, -1.75], [t1 + 5.8, LANE - 0.3]]), on: [t1 - 3, t1 + 10] });
        cue('flyby', t1 + 2.75, { speed: 11, rate: rr(1.55, 1.95), gain: -1 });
        u += rr(1.1, 1.7);
      }
      head(t0, [[2.1, { yaw: 0.17, zoom: 1.35 }], [3 + u * 0.75, {}]]);
      return 5.2 + u;
    },
    // over a hill of earth beside the road
    stunt(t0) {
      const [high, long] = [rr(2.2, 3.3), rr(24, 29)];
      const lip = t0 + 4.4;
      const v = (c + 13) / 3.6;
      const vy = ((2 * high) / long) * v;
      const down = lip + (vy + Math.sqrt(vy * vy + 19.6 * high)) / 9.8;
      const far = rr(13, 15);
      ride.jump = { lip, high, long, down };
      ride.trailTime = [t0, down + 3.2];
      ride.straights.push([t0, down + 3]);
      at('x', t0, [[0.6, LANE], [2.9, far], [down - t0 + 0.3, far], [down - t0 + 2.6, LANE]]);
      at('speed', t0, [[0.6, c], [2, c - 4], [3, c + 6], [4.4, c + 13], [down - t0, c + 9], [down - t0 + 1.4, c - 4], [down - t0 + 3, c]]);
      head(t0, [[0, { yaw: -0.3 }], [1, {}]]);
      at('pitch', lip, [[-0.6, -0.17], [-0.1, -0.1], [0.6, -0.3], [down - lip, -0.24], [down - lip + 0.6, -0.17]]);
      for (const [a, b] of [[t0 + 1.3, lip], [down, down + 1.6]]) {
        at('rough', a, [[0, 0], [0.4, 0.8], [b - a - 0.2, 0.8], [b - a, 0]]);
        cue('bumps', a + 0.2, { length: b - a - 0.3, gain: -3 });
        cue('stones', a + 0.1, { length: b - a, gain: -7 });
      }
      cue('gust', lip, { length: down - lip });
      cue('thump', down);
      return down - t0 + 3.3;
    },
    // three versions: a car with its horn, a biker or two who greet, a tour of old cars
    oncoming(t0) {
      const any = (list) => list[Math.floor(luck() * list.length)];
      const kind = wet ? 'horn' : any(['horn', 'biker', 'biker', 'tour']);
      if (kind === 'horn') {
        add('car', { dir: -1, s: oncoming(t0 + 3, 21), x: () => -2, on: [t0 - 6, t0 + 8] });
        cue('horn-pass', t0 + 1);
        return 4.6;
      }
      if (kind === 'biker') {
        const m = t0 + 4.2;
        const n = any([1, 1, 2]);
        for (let i = 0; i < n; i++) {
          const meet = m + i * 0.95;
          add('biker', { dir: -1, color: any(BIKES), outfit: Math.floor(luck() * 3), helmet: any(HELMETS), bags: luck() < 0.6, greet: [meet - 1.35, meet + 0.6], look: -1, s: oncoming(meet, 8.5), x: () => (i ? -1.9 : -1.35), on: [t0 - 5, meet + 5] });
          cue('flyby', meet, { speed: 8.5 + (c * 0.72) / 3.6, rate: 1.1 + 0.3 * luck(), gain: -1 });
        }
        // we slow down a little, greet with the hand and the horn, and look after them
        greet(m - 1.2, m + 0.8 + (n - 1) * 0.8);
        at('speed', t0, [[0.8, c], [3, c * 0.72], [4.4, c * 0.74], [7, c]]);
        head(m, [[-1.6, { yaw: 0.13, zoom: 1.5 }], [-0.45, { yaw: 0.42 }], [0.35 + (n - 1) * 0.8, {}]]);
        cue('beep', m - 0.7, { gain: -7 });
        return 7 + (n - 1) * 0.7;
      }
      const n = any([3, 4, 5]);
      const first = Math.floor(luck() * TOUR.length);
      for (let i = 0; i < n; i++) {
        const meet = t0 + 3.6 + i * 0.62;
        add('racer', { dir: -1, color: TOUR[(first + i * 5) % TOUR.length], number: 1 + Math.floor(luck() * 98), design: Math.floor(luck() * 3), s: oncoming(meet, 15), x: () => -1.95, on: [t0 - 5, meet + 4] });
        cue('flyby', meet, { speed: 15 + c / 3.6, rate: 1.35 + 0.3 * luck(), gain: -4 });
      }
      cue('horn-pass', t0 + 2.2, { gain: -5 });
      head(t0, [[1.9, { yaw: 0.16, zoom: 1.15 }], [3.6 + n * 0.5, {}]]);
      return 5.2 + n * 0.62;
    },
    // they come up in the mirror and go past one by one; the last one stays beside us, looks over and greets
    bikers(t0) {
      const n = pick([2, 3, 3, 4]);
      for (let i = 0; i < n; i++) {
        const t1 = t0 + i * 1.5;
        const last = i === n - 1;
        const way = last ? [[-4, -95], [0, -34], [2.4, -7], [3.6, 1.6], [4.4, 3.9], [6, 4.8], [7.3, 12], [9, 34], [13, 130]] : [[-4, -95], [0, -34], [2.4, -7], [3.6, 3], [5, 15], [7.4, 40], [11, 110]];
        add('biker', { color: pick(BIKES), outfit: Math.floor(rnd() * 3), helmet: pick(HELMETS), bags: rnd() < 0.6, look: 1, greet: last ? [t1 + 4.1, t1 + 6] : undefined, s: ahead(t1, way, 0.3, 1.9), x: last ? curve([[t1 + 6.3, -1.25], [t1 + 8.2, LANE - 0.5]]) : curve([[t1 + 4.2, i % 2 ? -1.8 : -1.3], [t1 + 6, i % 2 ? 1.1 : 2.1]]), on: [t1 - 4, t1 + 12] });
        cue('flyby', t1 + 3.4 + (last ? 0.8 : 0), { speed: last ? 3.5 : 8, rate: rr(1.05, 1.35), gain: last ? -4 : -1 });
      }
      const m = t0 + (n - 1) * 1.5 + 4.4;
      at('x', t0, [[1.4, LANE], [3, LANE + 0.45], [m - t0 + 1.6, LANE + 0.4], [m - t0 + 3.4, LANE]]);
      at('speed', t0, [[1.4, c], [3, c * 0.92], [m - t0 + 1.4, c * 0.92], [m - t0 + 3.6, c]]);
      head(m, [[-0.5, { yaw: 0.42, pitch: -0.1 }], [1.6, {}]]);
      greet(m + 0.05, m + 2);
      cue('beep', m + 0.8, { gain: -7 });
      return m - t0 + 4.4;
    },
    // funny: a bell behind us at 80 km/h. Somebody on a city bicycle comes past, sees us, pedals faster, and even at full speed we cannot catch up
    cyclist(t0) {
      const top = Math.max(124, c + 30) + rr(0, 8);
      const beside = t0 + 4.4;
      const go = t0 + 8.1;
      const long = 17.6;
      at('speed', t0, [[0.2, c], [2.4, 80], [8.5, 80], [11.6, top], [13.2, top + 1], [16.2, c]]);
      at('x', t0, [[3, LANE], [4.2, LANE + 0.35], [9, LANE + 0.35], [11, LANE]]);
      ride.straights.push([t0 - 1, t0 + long]);
      ride.level.push([t0 - 1, t0 + long]);
      ride.busy.push([t0 - 1, t0 + long]);
      const near = curve([[beside - 0.2, 0], [beside + 0.2, 1], [beside + 1.3, 1], [beside + 1.6, 0], [go - 1.3, 0], [go - 1, 1], [go - 0.1, 1], [go + 0.2, 0]]);
      add('cyclist', {
        wear: Math.floor(rnd() * 3), s: ahead(t0, [[-3, -62], [0, -30], [2.4, -9], [4, 2.2], [4.8, 3.2], [7.8, 3.5], [9, 6], [10.4, 11], [11.8, 13.4], [12.8, 14], [13.8, 24], [15.4, 66], [17.6, 150]], 0.3, 170 / c),
        x: curve([[t0 + 2, -0.9], [t0 + 4, -0.4], [t0 + 9, -0.4], [t0 + 11.5, 0.7]]), on: [t0 - 3, t0 + 19],
        // calm at first; then the legs become a blur
        turns: (t) => 6.5 * t + 13 * Math.max(0, t - go) ** 2 / (Math.max(0, t - go) + 0.8), push: curve([[go, 0], [go + 0.7, 1], [go + 3.4, 1], [go + 4.2, 0.25]]),
        look: near, nod: (t) => near(t) * Math.max(0, Math.sin((t - beside) * 7)) * (t < beside + 1.2 ? 1 : 0), wave: [t0 + 11.9, t0 + 13.9],
      });
      for (const u of [1.7, 2.35, 7.6]) cue('bike-bell', t0 + u);
      lookAway(t0 + 3.4, 1.1, 'mirror', -1);
      // at him, at the meter, and at him again
      head(t0, [[3.75, { yaw: 0.66, pitch: -0.13, zoom: 1.15 }], [5.5, { yaw: 0, pitch: -0.42, zoom: 3.6 }], [6.75, { yaw: 0.62, pitch: -0.13, zoom: 1.15 }], [8.05, { yaw: 0.06 }], [10.9, { pitch: -0.42, zoom: 3.6 }], [11.75, { zoom: 1.35, pitch: -0.12 }]]);
      // no chance. The head says so too
      head(t0, [[14.2, { yaw: 0.13 }], [14.65, { yaw: -0.13 }], [15.1, { yaw: 0.1 }], [15.55, {}]], { zoom: 1.35, pitch: -0.12 });
      cue('gust', t0 + 9.2, { length: 4.4 });
      return long;
    },
    // funny: an open car comes past. A cow sits in it. We look again: now it looks at us, chewing, until it is far away
    'cow-car'(t0) {
      const long = 14.4;
      ride.straights.push([t0, t0 + long]);
      ride.busy.push([t0 - 1, t0 + long]);
      add('cowcar', {
        wear: Math.floor(rnd() * 3), s: ahead(t0, [[-4, -100], [0, -34], [2.4, -11], [4.2, 3], [5.2, 4.7], [9.2, 5.4], [10.6, 9], [12.4, 24], [16, 110]], 0.3, 1.9),
        x: curve([[t0 + 10.4, -1.8], [t0 + 12.8, LANE - 0.3]]), look: curve([[t0 + 5.9, 0], [t0 + 6.8, 1]]), on: [t0 - 4, t0 + 16],
      });
      at('x', t0, [[2.4, LANE], [4, LANE + 0.35], [10, LANE + 0.35], [12, LANE]]);
      at('speed', t0, [[1, c], [3.4, c * 0.9], [10, c * 0.9], [13, c]]);
      lookAway(t0 + 2.3, 1, 'mirror', -1);
      // a short look, back to the road, and then: what was that?
      head(t0, [[4.3, { yaw: 0.66, pitch: -0.1, zoom: 1.15 }], [5.15, {}], [5.75, { yaw: 0.64, pitch: -0.06, zoom: 1.6 }], [8.6, { yaw: 0.1 }], [9.7, { yaw: 0.22, pitch: -0.1, zoom: 1.7 }], [12.2, {}]]);
      cue('car-pass', t0 + 0.6, { gain: -5 });
      cue('moo-2', t0 + 7.2, { gain: 1 });
      return long;
    },
    // funny: a sofa drives in front of us, with a lamp. When we are beside it, the reader lowers the newspaper and raises the cup
    sofa(t0) {
      const m = t0 + 3;
      const long = 14.4;
      ride.straights.push([t0, t0 + long]);
      ride.busy.push([t0 - 1, t0 + long]);
      add('sofa', { wear: Math.floor(rnd() * 3), s: ahead(m, [[-7, 170], [-1, 54], [1.8, 20], [4, 7.5], [5, 3.6], [7.9, 2.3], [9.1, -5], [10.4, -20], [13.5, -65]], 0.25, 1.2), x: () => LANE + 0.1, toast: curve([[m + 6, 0], [m + 6.6, 1], [m + 7.9, 1], [m + 8.5, 0]]), on: [t0 - 8, t0 + 16] });
      at('x', m, [[2.1, LANE], [3.8, -1.7], [8.8, -1.7], [10.6, LANE]]);
      at('speed', m, [[-0.5, c], [2, c * 0.84], [7.8, c * 0.8], [9.4, c + 12], [11.4, c]]);
      head(m, [[-1.6, { pitch: -0.12, zoom: 1.9 }, true], [1.2, {}], [1.7, { yaw: 0.34 }], [2.4, {}], [4.5, { yaw: -0.88, pitch: -0.12, zoom: 1.3 }], [8.1, {}]]);
      blink(m + 1.7, m + 3.7);
      cue('beep', m + 7.1, { gain: -7 });
      return long;
    },
    // funny: a bathtub overtakes us. Somebody has a bath in it, uses a rubber duck as the horn, pulls in, and the bubbles fly into our face
    bathtub(t0) {
      const long = 15.6;
      ride.straights.push([t0, t0 + long]);
      ride.busy.push([t0 - 1, t0 + long]);
      add('bathtub', {
        wear: Math.floor(rnd() * 3), s: ahead(t0, [[-4, -100], [0, -34], [2.4, -11], [4.2, 2.4], [5.2, 3.5], [8, 3.9], [9.8, 6], [12.8, 7], [14.4, 20], [17.4, 110]], 0.3, 1.9),
        x: curve([[t0 + 8.2, -0.4], [t0 + 10.2, LANE - 0.1]]), eye: (t) => ({ x: ride.bikeX(t), s: ride.bikeS(t) }),
        look: curve([[t0 + 5, 0], [t0 + 5.5, 1], [t0 + 7.3, 1], [t0 + 7.8, 0]]), squeak: curve([[t0 + 6.1, 0], [t0 + 6.6, 0.6], [t0 + 6.75, 1], [t0 + 6.9, 0.6], [t0 + 7.05, 1], [t0 + 7.2, 0.6], [t0 + 7.8, 0]]), on: [t0 - 4, t0 + 17],
      });
      at('x', t0, [[2.4, LANE], [4, LANE + 0.35], [11, LANE + 0.35], [13, LANE]]);
      at('speed', t0, [[1, c], [3.4, c * 0.88], [12.4, c * 0.88], [14.6, c]]);
      lookAway(t0 + 2.3, 1, 'mirror', -1);
      head(t0, [[4, { yaw: 0.62, pitch: -0.12, zoom: 1.15 }], [7.8, { yaw: 0.1, pitch: -0.12 }], [9.7, { yaw: 0.02, pitch: -0.12, zoom: 1.5 }], [12.6, { yaw: 0.12, pitch: -0.12, zoom: 1.2 }], [13.05, { yaw: -0.12, zoom: 1.2 }], [13.5, { yaw: 0.09, zoom: 1.2 }], [13.95, {}]]);
      cue('car-pass', t0 + 0.8, { gain: -8 });
      for (const u of [6.75, 7.05]) cue('rubber-duck', t0 + u);
      return long;
    },
    // funny: a scarecrow stands at the road, stiff, with a crow on its arm. We look again: it waves. In the mirror it stands stiff again
    scarecrow(t0) {
      const m = t0 + 10; // we are beside it
      const left = ['cliff', 'coast'].includes(place.land);
      const x = left ? -5.6 : 5.7;
      const way = left ? 1 : -1;
      const late = left ? 1.5 : 0; // on the far side it comes into the mirror later
      const wave = [m - 3.3, m + 0.6];
      ride.straights.push([t0 + 1, m + 5 + late]);
      ride.level.push([t0 + 1, m + 5 + late]);
      ride.busy.push([t0, m + 5 + late]);
      if (left) ride.open.push({ at: m, off: 0, half: 3, left: true, ground: false });
      else ride.space.push(m);
      add('scarecrow', { parked: true, wear: Math.floor(rnd() * 3), s: (r) => () => r.bikeS(m), x: () => x, y: () => shoulder(x), arm: -way, swing: () => Math.PI + way * 0.3, wave: curve([[wave[0], 0], [wave[0] + 0.35, 1], [wave[1], 1], [wave[1] + 0.3, 0]]), off: wave[0] + 0.1, eye: (t) => ({ x: ride.bikeX(t), s: ride.bikeS(t) }), on: [t0 - 4, m + 14] });
      at('speed', t0, [[0.6, c], [4.4, 25], [m - t0 + 2.4 + late, 25], [m - t0 + 5.4 + late, c]]);
      const see = (u) => way * Math.atan(Math.abs(x - LANE) / (u * 6.95));
      head(m, [[-6.4, { yaw: see(4.7), pitch: -0.07, zoom: 3 }, true], [-4.1, {}], [-3.2, { yaw: see(2.4), pitch: -0.06, zoom: 2.4 }], [-1.9, { yaw: see(left ? 1.3 : 1), pitch: -0.03, zoom: 1.5 }], [-0.6, {}]]);
      lookAway(m + 2.6 + late, 1.3, 'mirror', -way);
      // did that happen?
      head(m + late, [[3.1, { yaw: 0.13 }], [3.55, { yaw: -0.13 }], [4, { yaw: 0.1 }], [4.45, {}]]);
      cue('caw', m - 5.4, { gain: -6 });
      for (const u of [-3.15, -2.7]) cue('caw', m + u);
      cue('beep', m - 0.3, { gain: -8 });
      return m - t0 + 5.6 + late;
    },
    // funny: a mountain of hay drives in front of us. Beside it we see the tiny three-wheeler under it, and that its front wheel is in the air
    hay(t0) {
      const long = 15.6;
      ride.straights.push([t0, t0 + long]);
      ride.busy.push([t0 - 1, t0 + long]);
      add('haytrike', {
        wear: Math.floor(rnd() * 3), s: ahead(t0, [[-5, 150], [0, 50], [2.6, 17], [5.2, 11], [7.2, 6], [8.2, 2.4], [10.2, 1.9], [11.5, -5], [12.8, -21], [15.5, -70]], 0.25, 1.2),
        x: () => LANE + 0.1, eye: (t) => ({ x: ride.bikeX(t), s: ride.bikeS(t) }),
        tilt: curve([[t0 + 8, 0], [t0 + 8.5, 0.17], [t0 + 9.7, 0.15], [t0 + 9.95, 0], [t0 + 10.1, 0.035], [t0 + 10.25, 0]]), on: [t0 - 6, t0 + 18],
      });
      // we look past it: the road is free
      at('x', t0, [[2.6, LANE], [3.7, -0.4], [5.3, -0.4], [6.9, -2.2], [11, -2.2], [12.9, LANE]]);
      at('speed', t0, [[0.2, c], [2.8, c * 0.6], [9.9, c * 0.6], [11.8, c + 10], [13.6, c]]);
      head(t0, [[1.2, { yaw: 0, pitch: -0.06, zoom: 1.5 }, true], [3.4, { yaw: -0.12, pitch: -0.08, zoom: 1.8 }], [5.3, {}], [6.6, { yaw: -0.45, pitch: -0.05 }], [7.7, { yaw: -0.9, pitch: -0.04 }], [10.6, {}]]);
      blink(t0 + 2.6, t0 + 6.8);
      cue('beep', t0 + 10.4, { gain: -7 });
      for (const u of [4.4, 11.1]) cue('toot', t0 + u);
      return long;
    },
    // funny: a small truck with cabbages. A goat stands on the cab and eats them. We use the horn, and the driver only greets us
    goat(t0) {
      const long = 17;
      ride.straights.push([t0, t0 + long]);
      ride.busy.push([t0 - 1, t0 + long]);
      add('goattruck', {
        wear: Math.floor(rnd() * 3), s: ahead(t0, [[-5, 150], [0, 48], [2.4, 15], [4, 8.6], [7.2, 7.4], [9.2, 4.6], [11.8, 3.8], [13, -5], [14.3, -21], [17, -70]], 0.25, 1.2),
        x: () => LANE + 0.1, eye: (t) => ({ x: ride.bikeX(t), s: ride.bikeS(t) }), look: curve([[t0 + 4.3, 0], [t0 + 4.75, 1], [t0 + 7.1, 1], [t0 + 7.6, 0]]),
        wave: curve([[t0 + 10.2, 0], [t0 + 10.55, 1], [t0 + 12.2, 1], [t0 + 12.6, 0]]), on: [t0 - 6, t0 + 18.5],
      });
      at('x', t0, [[6.9, LANE], [8.7, -1.95], [12.5, -1.95], [14.4, LANE]]);
      at('speed', t0, [[0.2, c], [2.8, c * 0.6], [11.5, c * 0.6], [13.4, c + 10], [15.4, c]]);
      head(t0, [[1.4, { yaw: 0, pitch: -0.08, zoom: 1.6 }, true], [3.6, { yaw: 0, pitch: -0.05, zoom: 2 }], [6.7, {}], [8.5, { yaw: -0.7, pitch: -0.06 }], [12.2, {}]]);
      // well, not our cabbages
      head(t0, [[14.6, { yaw: 0.12 }], [15.05, { yaw: -0.12 }], [15.5, {}]]);
      blink(t0 + 6.2, t0 + 8.8);
      cue('bleat', t0 + 5.4);
      for (const u of [9.6, 9.95]) cue('beep', t0 + u, { gain: -7 });
      cue('toot', t0 + 11);
      return long;
    },
    // funny: somebody jogs beside us at 80 km/h, drinks, offers us water, looks at the watch: too slow! Later the same one stands at the road, does exercises and greets
    runner(t0) {
      const go = t0 + 8.6;
      const swap = t0 + 11.3; // we look at the meter
      const m = t0 + 16.6; // we ride past
      const left = ['cliff', 'coast'].includes(place.land);
      const x = left ? -5.4 : 5.5;
      const way = left ? 1 : -1;
      const wear = Math.floor(rnd() * 3);
      const eye = (t) => ({ x: ride.bikeX(t), s: ride.bikeS(t) });
      ride.straights.push([t0 - 1, m + 2]);
      ride.level.push([t0 - 1, m + 2]);
      ride.busy.push([t0 - 1, m + 2]);
      if (left) ride.open.push({ at: m, off: 0, half: 3, left: true, ground: false });
      else ride.space.push(m);
      const part = (a, b, soft = 0.35) => curve([[t0 + a, 0], [t0 + a + soft, 1], [t0 + b - soft, 1], [t0 + b, 0]]);
      add('jogger', {
        wear, eye, go, s: ahead(t0, [[-3, -62], [0, -30], [2.4, -9], [4, 2.2], [4.8, 3.2], [8.6, 3.5], [9.4, 6.5], [10.4, 24], [11.3, 60], [12, 95]], 0.3, 215 / c),
        x: curve([[t0 + 2, -0.9], [t0 + 4, -0.4], [t0 + 8.8, -0.4], [t0 + 10.6, 0.8]]), on: [t0 - 3, swap],
        // the legs stay slow. That is the joke; only at the end they become a blur
        turns: (t) => 9.2 * t + 16 * Math.max(0, t - go) ** 2 / (Math.max(0, t - go) + 0.6),
        drink: part(4.2, 5.5), look: part(5.9, 7.4), offer: part(6.1, 7.4), watch: part(7.3, 8.5, 0.3), no: part(8.1, 8.8, 0.15),
      });
      add('jogger', { rest: true, parked: true, wear, eye, arm: -way, s: (r) => () => r.bikeS(m), x: () => x, y: () => shoulder(x), swing: () => Math.PI + way * 0.45, stare: () => 0, wave: curve([[m - 2.3, 0], [m - 2, 1], [m + 0.8, 1], [m + 1.2, 0]]), on: [swap, m + 8] });
      at('speed', t0, [[0.2, c], [2.4, 80], [10.6, 80], [13.6, 40], [m - t0 + 0.6, 40], [m - t0 + 3, c]]);
      at('x', t0, [[3, LANE], [4.2, LANE + 0.35], [9, LANE + 0.35], [11, LANE]]);
      lookAway(t0 + 3.4, 1.1, 'mirror', -1);
      const see = (u) => way * Math.atan(Math.abs(x - LANE) / (u * 11.1));
      head(t0, [[3.75, { yaw: 0.66, pitch: -0.13, zoom: 1.15 }], [5.2, {}], [5.7, { yaw: 0.63, pitch: -0.13, zoom: 1.2 }], [8.9, { yaw: 0.05, pitch: -0.1, zoom: 1.4 }], [10.7, { yaw: 0, pitch: -0.42, zoom: 3.6 }], [11.6, {}]]);
      head(m, [[-2.9, { yaw: see(2.2), pitch: -0.07, zoom: 2.3 }], [-1.35, { yaw: see(0.6), pitch: -0.08, zoom: 1.35 }], [-0.2, {}]]);
      head(m, [[0.4, { yaw: 0.12 }], [0.85, { yaw: -0.12 }], [1.3, {}]]);
      cue('gust', go, { length: 2.4 });
      cue('beep', m - 0.9, { gain: -8 });
      return m - t0 + 1.8;
    },
    // funny: sheep wait at a bus stop. They look at us, the first one gives a sign with the leg. But we are not the bus
    'bus-stop'(t0) {
      const m = t0 + 10; // we are beside the first one
      const left = ['cliff', 'coast'].includes(place.land);
      const x = left ? -5.9 : 5.9;
      const way = left ? 1 : -1;
      const late = left ? 2 : 0; // on the far side they come into the mirror later
      ride.straights.push([t0 + 1, m + 5 + late]);
      ride.level.push([t0 + 1, m + 5 + late]);
      ride.busy.push([t0, m + 5 + late]);
      if (left) ride.open.push({ at: m, off: 1.5, half: 5, left: true });
      else ride.space.push(m);
      add('busstop', { parked: true, wear: Math.floor(rnd() * 3), arm: way, s: (r) => () => r.bikeS(m), x: () => x, y: () => shoulder(x), eye: (t) => ({ x: ride.bikeX(t), s: ride.bikeS(t) }), hope: curve([[m - 5.6, 0], [m - 4.4, 1], [m + 0.4, 1], [m + 0.9, 0]]), sad: curve([[m - 1.7, 0], [m - 0.8, 1], [m + 1.2, 1], [m + 2, 0]]), on: [t0 - 4, m + 14] });
      at('speed', t0, [[0.6, c], [4.4, 24], [6, 24], [7, 14], [m - t0 + 1, 14], [m - t0 + 2.2, 24], [m - t0 + 2.6 + late, 24], [m - t0 + 5.4 + late, c]]);
      const see = (u) => way * Math.atan(Math.abs(x - LANE) / (u * 3.9 + Math.max(0, u - 3.5) * 2.5 + 1.5));
      head(m, [[-6.3, { yaw: see(4.8), pitch: -0.07, zoom: 2.6 }, true], [-3.9, {}], [-3.2, { yaw: see(2.4), pitch: -0.08, zoom: 2.1 }], [-1.75, { yaw: see(left ? 1.6 : 0.85), pitch: -0.11, zoom: 1.4 }], [-0.1, {}]]);
      lookAway(m + 2.7 + late, 1.3, 'mirror', -way);
      cue('beep', m - 2.3, { gain: -7 });
      cue('bleat', m - 3.6, { low: 1, gain: -3 });
      for (const [u, gain] of [[-1.35, 0], [-0.75, -3], [0.1, -5]]) cue('bleat', m + u, { low: 1, gain });
      return m - t0 + 5 + late;
    },
    // funny: a snowman in the sun wants a lift. We ride past. A moment later an open car overtakes us, and there it sits and waves
    snowman(t0) {
      const m = t0 + 6; // we are beside it
      const swap = m + 1.1;
      const left = ['cliff', 'coast'].includes(place.land);
      const x = left ? -5.4 : 5.5;
      const way = left ? 1 : -1;
      const wear = Math.floor(rnd() * 3);
      const long = m - t0 + 8.8;
      ride.straights.push([t0 - 1, t0 + long]);
      ride.level.push([t0 - 1, m + 2]);
      ride.busy.push([t0 - 1, t0 + long]);
      if (left) ride.open.push({ at: m, off: 0, half: 3, left: true, ground: false });
      else ride.space.push(m);
      add('snowman', { parked: true, wear, arm: -way, s: (r) => () => r.bikeS(m), x: () => x, y: () => shoulder(x), swing: () => Math.PI + way * 0.35, eye: (t) => ({ x: ride.bikeX(t), s: ride.bikeS(t) }), sad: curve([[m - 0.9, 0], [m - 0.1, 1]]), on: [t0 - 4, swap] });
      add('cowcar', {
        snowman: true, wear, s: ahead(m, [[1.1, -46], [3.2, -10], [4.5, 3], [5.1, 4.3], [7, 4.9], [8, 9], [9.6, 34], [12, 110]], 0.3, 2.2),
        x: curve([[m + 7.6, -1.8], [m + 9.6, LANE - 0.3]]), look: curve([[m + 4.6, 0], [m + 5.1, 1], [m + 7.6, 1], [m + 8.2, 0]]), on: [swap, m + 13],
      });
      at('speed', t0, [[0.2, c], [2.6, 27], [m - t0 + 0.2, 27], [m - t0 + 3.4, c * 0.85], [m - t0 + 7.2, c * 0.85], [m - t0 + 8.8, c]]);
      at('x', m, [[2.6, LANE], [4, LANE + 0.35], [7.6, LANE + 0.35], [8.8, LANE]]);
      const see = (u) => way * Math.atan(Math.abs(x - LANE) / (u * 7.5));
      head(m, [[-4.6, { yaw: see(3.4), pitch: -0.05, zoom: 3 }, true], [-2.5, { yaw: see(1.25), pitch: -0.05, zoom: 1.9 }], [-0.7, {}]]);
      // no room on this bike
      head(m, [[0.5, { yaw: 0.12 }], [0.95, { yaw: -0.12 }], [1.4, {}], [4.1, { yaw: 0.62, pitch: -0.1, zoom: 1.35 }], [7.4, { yaw: 0.2, pitch: -0.12, zoom: 1.4 }], [8.3, {}]]);
      cue('beep', m - 1.2, { gain: -8 });
      cue('car-pass', m + 1.4, { gain: -6 });
      for (const u of [5.5, 5.85]) cue('toot', m + u);
      return long;
    },
    // funny: somebody rows a boat on wheels in front of us, and so looks at us all the time. A nod, a glance at the way, and then he rows away from us
    rowboat(t0) {
      const go = t0 + 7;
      const long = 13.4;
      ride.straights.push([t0, t0 + long]);
      ride.level.push([t0 + 1, t0 + long]);
      ride.busy.push([t0 - 1, t0 + long]);
      const faster = (t) => Math.max(0, t - go);
      const turns = (t) => 3.7 * (t - t0) + 7.5 * faster(t) ** 2 / (faster(t) + 0.9);
      add('rowboat', {
        wear: Math.floor(rnd() * 3), turns, s: ahead(t0, [[-5, 150], [0, 46], [2.4, 9], [3.8, 5.2], [7, 4.9], [8.2, 7], [9.6, 17], [11.4, 48], [14, 130]], 0.25, 175 / c), x: () => LANE,
        hail: curve([[t0 + 4, 0], [t0 + 4.2, 1], [t0 + 5, 1], [t0 + 5.2, 0]]), glance: curve([[t0 + 5.4, 0], [t0 + 5.8, 1], [t0 + 6.3, 1], [t0 + 6.7, 0]]), on: [t0 - 6, t0 + 15],
      });
      at('speed', t0, [[0.2, c], [2.8, c * 0.7], [7.4, c * 0.7], [10.4, c + 14], [11.6, c + 14], [13.2, c]]);
      head(t0, [[1.1, { yaw: 0, pitch: -0.1, zoom: 1.7 }, true], [3.7, { yaw: 0, pitch: -0.1, zoom: 1.7 }], [8.9, { yaw: 0, pitch: -0.42, zoom: 3.6 }], [9.75, { yaw: 0, pitch: -0.1, zoom: 1.8 }]]);
      head(t0, [[11.4, { yaw: 0.12, zoom: 1.4 }], [11.85, { yaw: -0.12, zoom: 1.4 }], [12.3, {}]], { yaw: 0, pitch: -0.1, zoom: 1.8 });
      // the blades meet the road at the beginning of each stroke
      for (let n = Math.ceil(turns(t0 + 2.6) / (2 * Math.PI)), t = t0 + 2.6; t < t0 + 10.6; t += 0.01) if (turns(t) >= n * 2 * Math.PI) (cue('oar', t, { gain: t > t0 + 9.4 ? -7 : t < t0 + 3.6 ? -5 : 0 }), n++);
      cue('beep', t0 + 3.9, { gain: -8 });
      return long;
    },
    // funny: a small truck overtakes us with a grand piano, and somebody in a tailcoat plays it. We nod with the beat, and the music sheets fly past us
    piano(t0) {
      const long = 13.4;
      ride.straights.push([t0, t0 + long]);
      ride.busy.push([t0 - 1, t0 + long]);
      add('pianotruck', {
        wear: Math.floor(rnd() * 3), s: ahead(t0, [[-4, -100], [0, -34], [2.4, -9], [4.2, 5.6], [5.2, 7.2], [8.8, 7.8], [10.2, 12.5], [12, 28], [15.5, 110]], 0.3, 1.9),
        x: curve([[t0 + 9.4, -1.8], [t0 + 11.6, LANE - 0.2]]), eye: (t) => ({ x: ride.bikeX(t), s: ride.bikeS(t) }), nod: curve([[t0 + 6.7, 0], [t0 + 7.1, 1], [t0 + 8.2, 1], [t0 + 8.6, 0]]), on: [t0 - 4, t0 + 15.5],
      });
      at('x', t0, [[2.4, LANE], [4, LANE + 0.35], [9.4, LANE + 0.35], [11.4, LANE]]);
      at('speed', t0, [[1, c], [3.4, c * 0.9], [9.4, c * 0.9], [12, c]]);
      lookAway(t0 + 2.3, 1, 'mirror', -1);
      const beside = { yaw: 0.6, zoom: 1.2 };
      head(t0, [[4.2, { ...beside, pitch: -0.05 }], [6.1, { ...beside, pitch: -0.11 }], [6.65, { ...beside, pitch: -0.03 }], [7.2, { ...beside, pitch: -0.11 }], [7.75, { ...beside, pitch: -0.03 }], [8.5, { yaw: 0.12, pitch: -0.1, zoom: 1.3 }], [11.6, {}]]);
      cue('car-pass', t0 + 0.8, { gain: -8 });
      cue('piano', t0 + 2.6, { length: 9.9 });
      ride.calm.push([t0 + 2.8, t0 + 11.6]); // our own music would not fit to it
      return long;
    },
    // funny: a row of ducks crosses. We wait, and use the horn a little. All of them stop and look at us, until we look away
    ducks(t0) {
      const m = t0 + 7.6; // we stand
      const horn = m + 0.7;
      const [stop, go] = [horn + 0.15, horn + 1.9];
      const count = 11;
      const line = (t) => 7.6 + 1.25 * (Math.min(t, stop) - m) + 1.9 * Math.max(0, t - go);
      const free = m + 4.9;
      const from = -4.85;
      const wide2 = 9.6;
      ride.straights.push([t0, t0 + 14]);
      ride.level.push([t0 + 2, t0 + 14]);
      ride.busy.push([t0 - 1, t0 + 14.5]);
      add('ducks', {
        parked: true, count, small: 3, s: (r) => () => r.bikeS(m) + 7.5, x: () => 0, ground: shoulder, eye: { x: LANE, ds: -7.5 }, on: [t0 - 3, t0 + 18],
        stare: curve([[stop + 0.1, 0], [stop + 0.7, 1], [go, 1], [go + 0.5, 0]]),
        // along the edge towards us, over the road, and away along the other edge
        at: (i, t) => {
          const d = line(t) - i * 0.5 - (i > 8 ? 0.12 * (i - 8) : 0);
          return { way: d, x: from + Math.min(wide2, Math.max(0, d)), ds: Math.max(0, -d) + Math.max(0, d - wide2), turn: (-Math.PI / 2) * (2 - soft(-0.3, 0.3, d) - soft(wide2 - 0.3, wide2 + 0.3, d)) };
        },
      });
      at('speed', t0, [[0.6, c], [3, c * 0.6], [5.8, 15], [7.6, 0], [free - t0, 0], [free - t0 + 2.6, c * 0.52], [free - t0 + 5, c]]);
      head(m, [[-4.6, { yaw: 0.06, pitch: -0.13, zoom: 1.5 }, true], [-1.6, { yaw: 0.1, pitch: -0.18, zoom: 1.5 }, true], [1.1, { yaw: 0.08, pitch: -0.18, zoom: 1.9 }], [2.15, { yaw: 0.5, pitch: 0.1, zoom: 1 }], [3.15, { yaw: -0.1, pitch: -0.18, zoom: 1.6 }], [4.6, {}]]);
      for (const [u, gain] of [[-2.2, -6], [-1.2, -3], [-0.2, 0], [0.25, -4], [2.75, 0], [3, -3], [3.2, -1], [3.7, -5]]) cue('quack', m + u, { gain });
      cue('beep', horn, { gain: -8 });
      return free - t0 + 4.4;
    },
    // slow and wide, with hay: we wait behind it, it indicates and turns into its field
    tractor(t0) {
      const m = t0 + 9.4; // we ride past the way into the field
      const turn = m - 3.5; // it begins to turn
      const R = 6.5;
      ride.open.push({ at: m, off: 0, half: 5, left: false });
      ride.patches.push({ kind: 'earth', at: m, off: -2.6, long: 5.2, x0: 4.1, x1: 26 });
      ride.straights.push([m - 8, m + 1]);
      // the way it drives, in metres: straight on, a quarter of a circle, and straight into the field
      const gone = curve([[turn - 14, -14 * 8.6], [turn - 1.6, -1.6 * 8.6 + 1], [turn, 0], [turn + 2, 10], [turn + 8, 38]]);
      const path = (u) => {
        const a = Math.min(Math.PI / 2, Math.max(0, u / R));
        const more = Math.max(0, u - (R * Math.PI) / 2);
        return { s: Math.min(0, u) - R + R * Math.sin(a), x: 1.95 + R * (1 - Math.cos(a)) + more, a };
      };
      for (const [kind, back] of [['tractor', 0], ['haywagon', 4.4]]) {
        const p = (t) => path(gone(t) - back);
        add(kind, { crossing: true, blinks: true, color: pick([0xb03a1e, 0x2f6a34, 0x2a5a8c]), s: (r) => (t) => r.bikeS(m) + p(t).s, x: (t) => p(t).x, y: (t) => shoulder(p(t).x) + 0.015, swing: (t) => -p(t).a, on: [t0 - 7, m + 2.5] });
      }
      cue('tractor', t0 + 2.4, { length: 8.2 });
      at('speed', t0, [[0, c], [3.4, c * 0.46], [m - t0 - 2.2, c * 0.42], [m - t0 - 1, c * 0.48], [m - t0 + 3, c]]);
      at('x', m, [[-3, LANE], [-0.7, 0.9], [0.3, 0.9], [2.2, LANE]]);
      head(m, [[-1.5, { yaw: -0.42 }], [-0.2, {}]]);
      cue('beep', m - 0.9, { gain: -7 });
      return 13;
    },
    overtake(t0) {
      const kind = pick(['van', 'van', 'car']);
      add(kind, { color: kind === 'van' ? pick([0xd8d5cc, 0x9fb0b8, 0xc2b184]) : pick(CAR_COLORS), s: ahead(t0, [[-6, 165], [-1, 66], [2.2, 19], [4.7, 0], [7.4, -24], [11, -60]]), on: [t0 - 14, t0 + 11] });
      passMoves(t0);
      cue('van-pass', t0 + 1.9);
      return 8.4;
    },
    // over the highway, round the loop, and onto it. Until `join` we ride on a road of its own, see ways.js. Always the first moment of a ride
    interchange(t0) {
      const radius = rr(44, 51);
      const v = Math.sqrt(0.31 * 9.8 * radius) * 3.6 * (1 + EXTRA / radius);
      const soft = 42; // so many metres until the bend is at its narrowest
      const long = 1.5 * Math.PI * (radius + EXTRA) + soft;
      const curve = t0 + 6;
      const join = curve + long / (v / 3.6);
      ride.ramp = { curve, join, end: join + 6.4, soft };
      ride.busy.push([t0 - 2, join + 7]);
      at('speed', t0, [[0.6, c], [5.6, v]]);
      at('speed', join, [[-0.8, v], [2.5, v * 1.35], [7, c]]);
      at('x', t0, [[0, LANE], [4.4, EXTRA]]);
      at('x', join, [[1, EXTRA], [6, LANE]]);
      blink(t0 - 0.8, t0 + 4.6);
      blink(join - 1.6, join + 5.6);
      const lap = join - curve;
      // down to the highway from the bridge, into the bend, across the loop to the bridge, and over the shoulder before we join
      head(t0, [[1.3, { yaw: -0.85, pitch: -0.22, zoom: 1.08 }, true], [4.1, {}, true]]);
      head(curve, [[-0.3, { yaw: -0.24 }, true], [lap * 0.36, { yaw: -0.85, pitch: -0.08, zoom: 1.08 }, true], [lap * 0.36 + 2.6, { yaw: -0.24 }, true], [lap - 3.4, {}, true]]);
      head(join, [[-0.9, { yaw: 0.443, pitch: -0.185, zoom: 2.4 }], [0.35, {}]]);
      cue('gust', t0 + 0.6, { length: 2, gain: -2 });
      // the country road has people in both directions, the highway too
      for (let m = RIDING + rr(0, 4); m < t0 + 2; m += rr(4, 8)) {
        add(pick(['car', 'car', 'van']), { dir: -1, quiet: true, line: 'road', s: oncoming(m, rr(18, 21)), x: () => -2.05, on: [m - 9, m + 3] });
        cue('car-pass', m - 2.6, { gain: -6 });
      }
      const past = (kind, m, x, ms, on) => add(kind, { line: 'main', s: (r) => (t) => r.ramp.join + 70 + (t - m) * ms, x: () => x, on });
      for (let m = t0 - 3; m < join - 7; m += rr(2.2, 4.6)) past(pick(['car', 'car', 'van', 'truck']), m, 1.95, 24, [m - 13, m + 11]);
      // this one is seen in the mirror; it leaves us room and passes on the left
      past('car', join + 0.6, -2, 27, [join - 13, join + 12]);
      cue('flyby', join + 2.6, { speed: 9, rate: 1.1, gain: -3 });
      return join + 7.2 - t0;
    },
    // two hairpins, up or down a mountainside, on a line of its own like the loop. Always the first moment of a ride
    hairpins(t0) {
      const down = rnd() < 0.5;
      const radius = rr(11, 13.5);
      const v = Math.sqrt(0.34 * 9.8 * radius) * 3.6;
      const soft = 13;
      const long = (Math.PI * radius + soft) / (v / 3.6);
      const fast = Math.min(c * 0.78, 50);
      const leg = rr(7.6, 10);
      const one = t0 + 5.6;
      const two = one + long + leg;
      const join = two + long + 1.2;
      ride.pins = { bends: [[one, one + long], [two, two + long]], join, down, soft, steep: rr(0.075, 0.095), wall: rr(2, 2.8) };
      ride.busy.push([t0 - 1, join + 7]);
      at('speed', t0, [[0.6, c], [5.2, v]]);
      at('speed', one + long, [[0, v], [2.7, fast], [leg - 3, fast], [leg - 0.2, v]]);
      at('speed', two + long, [[0, v], [5, c]]);
      // the head goes into the bend first: left is +
      const side = down ? -1 : 1;
      head(one, [[-1.1, { yaw: side * 0.52, pitch: -0.13 }, true], [long - 2, { yaw: side * 0.12 }, true]]);
      head(two, [[-1.1, { yaw: -side * 0.52, pitch: -0.13 }, true], [long - 2, {}, true]], { yaw: 0 });
      // the other legs: below us on the side of the valley, or above us
      head(one + long, [[1.2, { yaw: 0.7, pitch: down ? -0.24 : -0.2, zoom: 1.05 }, true], [3.9, {}, true]], { yaw: side * 0.12 });
      head(join, [[1.8, down ? { yaw: 0.75, pitch: 0.02, zoom: 1.05 } : { yaw: -0.85, pitch: -0.25, zoom: 1.05 }, true], [4.5, {}, true]]);
      // somebody rides the same way in front of us, others come towards us
      const lead = rr(6.5, 8.5);
      add(pick(['car', 'car', 'van']), { line: 'pass', s: (r) => (t) => r.bikeS(t + lead + Math.max(0, t - join) * 0.7), brake: [one - lead - 3, one - lead + 1], on: [t0 - 7, join + 13] });
      for (const m of [t0 + 1.4, one + long + leg * 0.62]) {
        add(pick(['car', 'car', 'van']), { dir: -1, line: 'pass', s: oncoming(m, 8.5), x: () => -2.05, on: [m - 9, m + 7] });
        cue('car-pass', m - 2.6, { gain: -7 });
      }
      return join + 9 - t0;
    },
    // the ledge ends, and a long bridge goes over the valley
    viaduct(t0) {
      const long = rr(9.5, 13);
      ride.viaduct = { at: t0 + 2.4, out: t0 + 2.4 + long, deep: place.land === 'coast' ? 17 : rr(42, 56), span: rr(38, 48) };
      ride.level.push([t0 + 1, t0 + long + 3]);
      ride.straights.push([t0 + 1, t0 + long + 3]);
      const m = t0 + 2.4;
      const slow = c * 0.86;
      at('speed', t0, [[0.8, c], [3.4, slow], [2.4 + long - 1.5, slow], [2.4 + long + 1.5, c]]);
      // down over the right side, later a look up the valley on the left
      head(m, [[-0.2, { yaw: -0.16, zoom: 1.12 }, true], [1.9, { yaw: -0.68, pitch: -0.17, zoom: 1.12 }, true], [4.9, {}, true], [long - 3.6, { yaw: 0.5, pitch: -0.14 }, true], [long - 1.4, {}, true]]);
      at('gust', m, [[0.8, 0], [1.7, 0.4], [2.7, -0.15], [3.8, 0.3], [5.4, 0.05], [6.6, 0.35], [8, 0]]);
      cue('gust', m + 0.9, { length: 2.4, gain: -1 });
      cue('gust', m + 5.6, { length: 2.2, gain: -3 });
      return long + 5;
    },
    // the road splits. Chance decides which arm is ours; somebody in front of us takes the other one
    fork(t0) {
      const side = pick([-1, 1]);
      const s = t0 + 5.4;
      const slow = Math.min(c * 0.8, 62);
      ride.fork = { at: s, side };
      ride.busy.push([t0 - 1, s + 5]);
      ride.level.push([t0 - 1, s + 6]);
      at('speed', t0, [[0.8, c], [5, slow], [8.2, slow], [12, c]]);
      blink(s - 3, s + 1.8);
      add(pick(['car', 'van']), { line: 'branch', s: ahead(t0, [[-9, 170], [0, 74], [4, 40], [5.4, 40], [8, 62], [13, 150]], 0.3, 1.5), brake: [t0 + 2.4, t0 + 4.6], on: [t0 - 10, t0 + 14] });
      head(s, [[-2.6, { yaw: side * 0.16, pitch: -0.1, zoom: 1.12 }, true], [-0.6, { yaw: -side * 0.2 }, true], [1.2, { yaw: side * 0.62, pitch: -0.08, zoom: 1.08 }, true], [3.9, {}, true]]);
      return 12.4;
    },
    // another road goes over ours
    overbridge(t0) {
      const m = t0 + 5;
      ride.over = { at: m, skew: rr(-0.22, 0.22) };
      ride.level.push([m - 2, m + 2]);
      let q = m - rr(1.4, 2.2);
      for (let i = 0; i < 3; i++, q += rr(1, 2.2)) {
        const [dir, mid] = [i % 2 ? 1 : -1, q];
        add(pick(['car', 'van', 'truck']), { dir, line: 'over', s: () => (t) => dir * (t - mid) * 16, x: () => (dir > 0 ? LANE : -2), on: [mid - 7, mid + 7] });
      }
      head(m, [[-3.2, { pitch: 0.04, zoom: 1.1 }, true], [-0.9, {}, true]]);
      cue('gust', m - 0.25, { length: 0.8, gain: -3 });
      return 7;
    },
    // old trees at both sides, and their crowns close over the road
    avenue(t0) {
      const long = rr(11, 15);
      ride.avenue = { at: t0 + 1.6, out: t0 + long - 1 };
      ride.level.push([t0 + 1, t0 + long]);
      at('speed', t0, [[0.5, c], [3, c * 0.86], [long - 2, c * 0.88], [long, c]]);
      head(t0, [[3, { pitch: 0.12, zoom: 1 }, true], [5.6, {}, true], [7.6, { yaw: pick([-0.4, 0.4]), pitch: -0.02 }, true], [long - 2, {}, true]]);
      return long + 0.4;
    },
    tunnel(t0) {
      ride.tunnelTime = [t0 + 1.2, t0 + 6.8];
      add('car', { dir: -1, s: oncoming(t0 + 4.5, 20), x: () => -2, on: [t0 - 3, t0 + 9] });
      cue('beep', t0 + 3.2, { gain: -7, echo: true });
      cue('car-pass', t0 + 2, { gain: -6, echo: true });
      // sometimes the lamps go out, as in the bad ending, and then they simply come back
      if (rnd() < 0.5) {
        ride.flicker = { from: t0 + 2.6, to: t0 + 3.5, back: t0 + 4.9 };
        for (let i = 0; i < 4; i++) cue('lamp-off', t0 + 2.6 + i * 0.25, { gain: -7 + i * 1.3, echo: true });
        cue('lamp-off', t0 + 4.9, { gain: -2, echo: true });
        ride.calm.push([t0 + 2.6, t0 + 4.8]);
      }
      return 8;
    },
    // three versions: a short look; a long one, and nothing happens; a long one, and it was nearly too long
    fuel(t0, kind = pick(['short', 'long', 'long', 'close'])) {
      if (kind === 'short') {
        head(t0, [[0.4, { pitch: -0.5 }], [1.8, {}]]);
        ride.lowFuel = Math.min(ride.lowFuel, t0 + 0.4);
        return 2.9;
      }
      lookAway(t0 + 3, 2.4, 'fuel');
      if (kind === 'long') return 4;
      add('car', { s: ahead(t0, [[-12, 330], [-5, 150], [0, 66], [3, 21], [4.1, 11.5], [5.2, 14], [7, 30], [11, 120]]), brake: [t0 + 1.8, t0 + 4.4], on: [t0 - 13, t0 + 12] });
      at('speed', t0, [[3.05, c], [4.1, c * 0.68], [5.2, c * 0.7], [7.2, c]]);
      at('x', t0, [[3.1, LANE], [4, 3], [5.2, 2.9], [6.6, LANE]]);
      cue('skid-short', t0 + 3.15);
      ride.calm.push([t0 + 3, t0 + 4.6]);
      return 7.4;
    },
    // ------------- false alarms: they look like the bad endings, and then nothing happens
    // a deer crosses far enough away, or it only stands there and looks
    'deer-pass'(t0) {
      const m = t0 + 3.4;
      if (rnd() < 0.4) {
        const side = pick([-1, 1]);
        add('doe', { side: true, turn: (side * Math.PI) / 2, look: -1, s: (r) => () => r.bikeS(m) + 1, x: () => side * 6.4, on: [t0 - 6, m + 2] });
        head(m, [[-1.9, { yaw: -side * 0.22 }], [-0.4, {}]]);
        at('speed', m, [[-2.2, c], [-0.6, c * 0.82], [0.4, c * 0.84], [2, c]]);
        return 5;
      }
      const gap = rr(13, 18);
      add('deer', { side: true, turn: Math.PI / 2, s: (r) => () => r.bikeS(m) + gap, x: (t) => (m - 0.75 - t) * 8, hop: m, on: [m - 2.2, m + 1.6] });
      cue('gallop', m - 1.5, { gain: -4 });
      cue('skid-short', m - 1, { gain: -3 });
      at('speed', m, [[-1.15, c], [0, c * 0.62], [0.6, c * 0.64], [2.6, c]]);
      at('pitch', m, [[-1.1, -0.17], [-0.7, -0.27], [-0.2, -0.27], [0.2, -0.17]]);
      ride.calm.push([m - 1, m + 0.6]);
      return 6.2;
    },
    // small stones, and the big one does not come
    'small-stones'(t0) {
      const e = t0 + 1.2;
      for (let i = 0; i < 6; i++) fall(e + rr(0.2, 1.9), rr(16, 34), rr(-3.4, 0.4), rr(0.1, 0.32));
      at('speed', e, [[0.2, c], [1.7, c * 0.7], [2.6, c * 0.72], [4.6, c]]);
      head(e, [[-0.5, { yaw: 0.24, pitch: 0.06 }], [0.65, {}]]);
      at('x', e, [[0.9, LANE], [1.7, 3.1], [2.8, 3], [4, LANE]]);
      cue('rockfall', e - 0.8, { length: 3, gain: -2 });
      cue('stones', e + 0.3, { length: 2 });
      ride.calm.push([e + 0.2, e + 2.2]);
      return 6;
    },
    // beside the truck the eyes go somewhere else, it comes closer, and it stays in its lane after all
    'truck-drift'(t0) {
      const m = t0 + 7.6;
      add('truck', { s: ahead(t0, [[-6, 175], [0, 58], [3, 17], [5, 6], [7, -1], [8.4, -6], [9.8, -13], [11.4, -24], [15, -60]]), x: curve([[m - 1, 2.1], [m, 1.35], [m + 0.5, 1.4], [m + 1.4, 2.15]]), on: [t0 - 14, t0 + 16] });
      at('speed', t0, [[0, c], [3, c * 0.84], [4.4, c * 0.84], [6.2, c * 1.04], [8.4, c * 1.12], [10.6, c * 1.08], [12, c]]);
      at('x', t0, [[3.6, LANE], [5.2, -1.55], [m - t0 - 0.3, -1.55], [m - t0 + 0.3, -2.15], [m - t0 + 1.2, -1.7], [10.2, -1.6], [11.8, LANE]]);
      head(t0, [[3, { yaw: 0.36 }], [3.85, {}]]);
      if (rnd() < 0.6) lookAway(m, 1.7, pick(['fuel', 'mirror']), -1);
      blink(t0 + 3.2, t0 + 5.3);
      cue('truck-near', t0 + 2.6, { length: 8, gain: -2 });
      cue('beep', m + 0.1, { gain: 1 });
      cue('gust', m - 0.3);
      return 12.2;
    },
    // headlights fill the mirror, and at the last moment the car goes around us
    tailgate(t0) {
      add('car', { bright: true, dodge: true, s: ahead(t0, [[-4, -110], [0, -34], [2, -11], [3.4, -5.6], [4.5, -5.6], [5.5, -1], [6.6, 8], [8.4, 40], [12, 170]], 0.3, 1.9), x: curve([[t0 + 4.2, LANE], [t0 + 5, -1.75], [t0 + 7, -1.75], [t0 + 8.2, LANE]]), on: [t0 - 4, t0 + 12] });
      lookAway(t0 + 4.3, 2.5, 'mirror');
      head(t0, [[5, { yaw: 0.16 }], [6.3, {}]]);
      cue('car-fast', t0 + 1.4, { gain: -1 });
      cue('beep', t0 + 2.6, { gain: 1 });
      cue('skid-short', t0 + 4, { gain: -5 });
      return 8;
    },
    // a car overtakes an oncoming truck, in our lane, and gets back in time
    'head-on'(t0) {
      const m = t0 + 5.6;
      add('car', { dir: -1, bright: true, s: oncoming(m, 26), x: curve([[m - 5, -2], [m - 3.9, 1.5], [m - 1.75, 1.5], [m - 0.8, -2]]), on: [t0 - 3, m + 3] });
      add('truck', { dir: -1, bright: true, s: oncoming(m + 1.25, 20), x: () => -2.15, on: [t0 - 3, m + 5] });
      at('x', m, [[-2.1, LANE], [-1, 3.2], [0.2, 3.1], [1.8, LANE]]);
      at('speed', m, [[-2.1, c], [-0.6, c * 0.74], [0.4, c * 0.76], [2.6, c]]);
      cue('horn-pass', m - 1.9, { gain: 2 });
      cue('skid-short', m - 1.6, { gain: -4 });
      cue('truck-pass', m - 1.4, { gain: -3 });
      cue('gust', m + 0.8);
      ride.calm.push([m - 1.8, m + 0.4]);
      return 9;
    },
    // the bars begin to shake at full speed, and the rider catches the bike
    wobble(t0) {
      at('speed', t0, [[0.3, c], [2.4, c + 28], [3.2, c + 28], [5, c * 0.86], [6.8, c]]);
      at('x', t0, [[2.5, LANE], [2.8, 2.2], [3.15, 1.5], [3.5, 2.25], [3.85, 1.6], [4.3, 2], [5.4, LANE]]);
      at('panic', t0, [[2.3, 0], [2.8, 0.9], [3.8, 0.8], [4.9, 0]]);
      cue('gust', t0 + 1.6);
      cue('skid-short', t0 + 2.9, { gain: -3 });
      cue('skid-short', t0 + 3.6, { gain: -6 });
      ride.calm.push([t0 + 2.6, t0 + 4.6]);
      return 7;
    },
    'near-miss'(t0) {
      const t1 = t0 + 3.2;
      const slow = curve([[t1, c / 3.6], [t1 + 1.5, 2.2], [t1 + 3.3, 2.6], [t1 + 4.4, 4], [t1 + 5.8, 0.4], [t1 + 6.8, 0]]);
      add('car', {
        s: (r) => {
          const go = travel(slow, t1, t1 + 14);
          const g1 = 10.9 - (go(t1 + 2.3) - (r.bikeS(t1 + 2.3) - r.bikeS(t1)));
          const before = curve([[t0 - 13, 330 * k], [t0 - 5, 150 * k], [t0 + 0.5, g1 + 22 * k], [t1, g1]]);
          const s1 = r.bikeS(t1) + g1;
          return approach(r, (t) => (t <= t1 ? r.bikeS(t) + before(t) : s1 + go(t)), t1);
        },
        x: curve([[t1 + 3.4, LANE + 0.1], [t1 + 4.9, 5.25]]),
        brake: [t1 - 0.05, t1 + 4],
        on: [t0 - 13, t0 + 13],
      });
      at('speed', t1, [[0.3, c], [2.1, 13], [3.8, 13], [5.4, c * 0.52], [5.7, c * 0.53], [7.8, c * 0.86], [9.2, c]]);
      at('x', t1, [[0.4, LANE], [1.4, 1.5], [3.8, 1.35], [5.8, LANE]]);
      at('pitch', t1, [[0.4, -0.17], [0.9, -0.28], [1.9, -0.28], [2.4, -0.17]]);
      head(t1, [[3.9, { yaw: -0.2 }], [5, {}]]);
      cue('skid-short', t1 + 0.4);
      cue('beep', t1 + 1.8, { gain: -4 });
      ride.calm.push([t1 + 0.4, t1 + 4.4]);
      return 12.5;
    },
    overtaken(t0) {
      add('car', { s: ahead(t0, [[-3, -120], [0.4, -34], [2.6, -3], [3.6, 10], [6, 68], [10, 210]], 0.3, 2), dodge: true, x: curve([[t0 + 4, -1.75], [t0 + 5.4, LANE]]), on: [t0 - 3, t0 + 10] });
      head(t0, [[2, { yaw: 0.15 }], [3, {}]]);
      cue('beep', t0 + 0.9, { gain: -6 });
      cue('car-pass', t0 - 0.1, { gain: -3 });
      return 5.6;
    },
    'big-truck'(t0) {
      add('truck', { dir: -1, s: oncoming(t0 + 2.8, 19), x: () => -2.05, on: [t0 - 6, t0 + 8] });
      at('gust', t0, [[2.4, 0], [2.85, 1], [3.3, -0.6], [3.9, 0.2], [4.4, 0]]);
      cue('truck-pass', t0 + 0.3);
      cue('gust', t0 + 2.4);
      return 4.8;
    },
    view(t0) {
      const side = ['cliff', 'coast'].includes(place.land) || rnd() < 0.5 ? 1 : -1;
      head(t0, [[0.2, { yaw: -side * 0.9, pitch: -0.05, zoom: 1.15 }, true], [2.9, {}, true]]);
      return 4.7;
    },
    bumpy(t0) {
      at('rough', t0, [[0.6, 0], [1.1, 1], [3.7, 1], [4.3, 0]]);
      at('speed', t0, [[0.4, c], [1.5, c - 13], [3.6, c - 13], [4.6, c]]);
      at('pitch', t0, [[0.6, -0.17], [1.2, -0.25], [3.4, -0.25], [4.2, -0.17]]);
      cue('bumps', t0 + 0.8, { length: 3.2 });
      return 4.8;
    },
  };

  // ---------------------------------------------------------------- endings; each returns the second of the hit
  // Every ending has its own surprise. `twist` is the version of it that this video shows.
  const avoid = plan.outcome === 'avoid';
  const twist = avoid ? 'survive' : plan.twist ?? ENDINGS[plan.ending].twists[0];
  /** The danger is over: back into the lane, calm down, ride on, and the picture fades. */
  const rideOn = (m) => {
    at('speed', m, [[0.5, c * 0.6], [2.2, c * 0.62], [5, c * 0.85], [8, c * 0.85]]);
    at('x', m, [[2.4, LANE], [8, LANE]]);
    head(m, [[0.5, { yaw: 0.12 }], [1.7, {}]]);
    ride.calm.push([m - 0.6, m + 2]);
    ride.survived = true;
    ride.fade = [m + 5.6, m + 7.4];
    return m + 7.4;
  };
  /** Driving close behind a slow truck, so that it hides the road. */
  const behindTruck = (t0, last) => {
    add('truck', { s: ahead(t0, [[-7, 200], [0, 76], [3, 27], [5, 8.8], [7, 4.9], [last, 4.3], [last + 1.3, 3.3], [last + 6, 3.3]]), x: () => 2.1, on: [t0 - 15, t0 + 40] });
    at('speed', t0, [[0, c], [3, c * 0.93], [5.4, c * 0.72], [last, c * 0.71]]);
    at('x', t0, [[2, LANE], [4, 2.15], [last + 0.15, 2.2]]);
    head(t0, [[5.6, { yaw: -0.2 }], [6.6, {}]]);
    cue('truck-near', t0 + 2.4, { length: last - 0.4 });
    cue('beep', t0 + last - 1.9, { gain: -2 });
  };
  /** Nothing happened. We just go on, and the picture fades. */
  const goOn = (m) => {
    at('speed', m, [[0.2, c], [2.4, c * 0.88], [5, c * 0.84]]);
    at('x', m, [[0.2, LANE], [5, LANE]]);
    ride.survived = true;
    ride.fade = [m + 2.8, m + 4.6];
    return m + 4.6;
  };
  const endings = {
    // everything looks like the start of a bad ending
    quiet(t0) {
      if (twist === 'fuel') return goOn(t0 + 0.8 + events.fuel(t0 + 0.8, rnd() < 0.6 ? 'long' : 'close'));
      return goOn(t0 + events[{ mirror: 'tailgate', truck: 'truck-drift', wobble: 'wobble' }[twist]](t0));
    },
    // the truck hides the car until the bike pulls out; the rider still tries to get back in
    'truck-car'(t0) {
      if (twist === 'survive') return endings.safe(t0);
      const last = 8.6 + rr(0, 0.8);
      const hit = t0 + last + 1.3;
      behindTruck(t0, last);
      at('speed', t0, [[last + 0.85, c * 0.96], [last + 1.3, c * 0.78]]);
      at('x', t0, [[last + 1, -0.75], [last + 1.3, -0.45]]);
      head(t0, [[last - 0.4, { yaw: 0.16 }], [last + 0.55, {}]]);
      blink(t0 + last - 0.8, hit);
      add('car', { last: true, shock: true, dir: -1, bright: true, s: (r) => (t) => r.bikeS(hit) + 4.1 + (hit - t) * 23, x: () => -1.15, on: [hit - 2.5, hit + 1] });
      cue('horn-front', hit - 0.62);
      return hit;
    },
    // the view closes in on the blinking petrol sign; when it opens again the car is standing in front
    brake(t0) {
      const hit = t0 + 7.6 + rr(0, 0.8);
      const t1 = hit - 2.05;
      const slow = curve([[t1, c / 3.6], [t1 + 1.5, 1.5], [t1 + 2, 0.6]]);
      const saved = twist === 'survive';
      lookAway(hit - (saved ? 0.95 : 0.3), 2.35, 'fuel');
      at('speed', hit, saved ? [[-0.9, c], [0, c * 0.7]] : [[-0.28, c], [0, c * 0.84]]);
      at('x', hit, saved ? [[-0.85, LANE], [-0.2, -0.95], [0.5, -1.05]] : [[-0.25, LANE], [0, 1.6]]);
      add('car', {
        last: !saved,
        s: (r) => {
          const go = travel(slow, t1, t1 + 4);
          const s1 = r.bikeS(hit) + 3.75 - go(hit);
          const g1 = s1 - r.bikeS(t1);
          const before = curve([[t0 - 14, 340 * k], [t0 - 6, 170 * k], [t0, g1 + 40 * k], [t0 + 4, g1 + 2], [t1, g1]]);
          return approach(r, (t) => (t <= t1 ? r.bikeS(t) + before(t) : s1 + go(t)), t1);
        },
        brake: [t1, t1 + 9],
        on: [t0 - 14, hit + (saved ? 4 : 1)],
      });
      cue('skid-short', hit - (saved ? 0.9 : 0.3));
      if (saved) return rideOn(hit + 0.6);
      return hit;
    },
    // a car jumps out from behind an oncoming truck. hit: no room left. second: we get out of its way and
    // there is a van standing on the shoulder. survive: it passes by a hand's width
    'wrong-lane'(t0) {
      const m = t0 + 6 + rr(0, 1);
      const far = twist !== 'hit';
      add('truck', { dir: -1, s: (r) => (t) => r.bikeS(m) + 5.4 + (m - t) * 20, x: () => -2.1, on: [t0 - 3, m + 2] });
      add('car', { last: !far, shock: true, dir: -1, bright: true, s: (r) => (t) => r.bikeS(m) + 4.1 + Math.min(m - t, 0.62) * 26.7 + Math.max(0, m - 0.62 - t) * 20, x: far ? curve([[m - 1.2, -2.1], [m - 0.12, 1.1], [m + 1, 1]]) : curve([[m - 1.2, -2.1], [m - 0.1, 2], [m + 0.3, 2.2]]), on: [t0 - 3, m + 2] });
      cue('truck-pass', m - 2.6, { gain: -3 });
      cue('horn-front', m - 0.7, { length: 0.75 });
      if (!far) {
        at('x', t0, [[m - t0 - 0.55, LANE], [m - t0, 2.9]]);
        at('speed', t0, [[m - t0 - 0.45, c], [m - t0, c * 0.8]]);
        return m;
      }
      at('x', m, [[-0.62, LANE], [-0.05, 3.75], [0.35, 3.95]]);
      at('speed', m, [[-0.5, c], [0, c * 0.84], [0.8, c * 0.66]]);
      cue('skid-short', m - 0.4);
      if (twist === 'survive') return rideOn(m + 0.5);
      const hit = m + 0.95;
      at('x', m, [[0.95, 3.5]]);
      add('van', { last: true, parked: true, s: (r) => () => r.bikeS(hit) + 3.8, x: () => 4.25, brake: [t0 - 8, hit + 9], on: [t0 - 8, hit + 1] });
      cue('skid-short', m + 0.35);
      return hit;
    },
    // the truck is nearly behind us; the eyes are somewhere else for a moment, and it jerks across
    'truck-side'(t0) {
      const hit = t0 + 10.4;
      if (twist === 'survive') return rideOn(t0 + events['truck-drift'](t0) - 0.4);
      add('truck', { last: true, s: ahead(t0, [[-6, 175], [0, 58], [3, 17], [5, 6], [7, 0.5], [8.4, -3.6], [10.4, -6.6], [12, -8]]), x: curve([[hit - 0.6, 2.1], [hit, 0.8], [hit + 0.3, -0.3]]), on: [t0 - 14, hit + 1] });
      at('speed', t0, [[0, c], [3, c * 0.8], [4.4, c * 0.8], [6.2, c * 1.02], [10.1, c], [10.4, c * 0.9]]);
      at('x', t0, [[3.6, LANE], [5.2, -1.55], [10, -1.55], [10.4, -2.15]]);
      head(t0, [[3, { yaw: 0.36 }], [3.85, {}]]);
      lookAway(hit - 0.33, 2.1, twist === 'fuel' ? 'fuel' : twist === 'mirror' ? 'mirror' : 'view', -1, -0.3);
      blink(t0 + 3.2, t0 + 5.3);
      cue('beep', t0 + 2.2, { gain: -2 });
      cue('truck-near', t0 + 2.6, { length: 7.8 });
      cue('horn-front', hit - 0.4, { gain: -3 });
      cue('skid-short', hit - 0.3);
      return hit;
    },
    // the lamps go off one by one; the rider slows down and looks for the way; a truck without lights is there
    'dark-tunnel'(t0) {
      const hit = t0 + 10.4 + rr(0, 1);
      ride.tunnelTime = [t0 + 1.4, hit + 14];
      ride.lightsOff = { from: t0 + 5.2, to: t0 + 7 };
      const saved = twist === 'survive';
      add('truck', { last: !saved, unlit: true, s: (r) => () => r.bikeS(hit) + 1.7, x: () => 1.95, on: [t0 + 6.6, hit + (saved ? 3 : 1)] });
      at('speed', t0, [[6.2, c], [8.2, c * 0.85], [hit - t0 - (saved ? 0.95 : 0.35), c * 0.88], [hit - t0, c * 0.7]]);
      at('pitch', t0, [[5, -0.17], [5.6, 0], [6.5, 0], [7.1, -0.17]]);
      lookAway(hit - (saved ? 1.15 : 0.55), 1.7, 'fuel');
      cue('beep', t0 + 3, { gain: -8, echo: true });
      for (let i = 0; i < 6; i++) cue('lamp-off', t0 + 5.2 + i * 0.32, { gain: -7 + i * 1.3, echo: true });
      ride.calm.push([t0 + 5.2, hit]);
      cue('skid-short', hit - (saved ? 0.9 : 0.35));
      if (saved) {
        at('x', hit, [[-0.95, LANE], [-0.1, -0.95], [0.8, -0.95]]);
        return rideOn(hit + 0.9);
      }
      return hit;
    },
    // nothing announces it: a quiet road, a standing truck, and a car out of the wall beside it
    'side-road'(t0) {
      const hit = t0 + 6.2 + rr(0, 1.2);
      const saved = twist === 'survive';
      ride.sideRoadTime = { hit, offset: 2.4 };
      add('truck', { parked: true, s: (r) => () => r.bikeS(hit) + 2.4 - 15.2, x: () => 5.95, on: [t0 - 8, hit + 1] });
      add('car', { last: !saved, shock: true, side: true, bright: true, turn: Math.PI / 2, s: (r) => () => r.bikeS(hit) + (saved ? 0.6 : 2.4), x: saved ? curve([[hit - 4, 46], [hit - 0.75, 9.8], [hit + 0.1, 4.1], [hit + 0.5, 3.9]]) : (t) => 1.5 + (hit - t) * 11, on: [hit - 4, hit + (saved ? 4 : 1)] });
      at('speed', t0, [[hit - t0 - 0.35, c], [hit - t0, c * 0.86]]);
      at('x', t0, [[hit - t0 - 2.4, LANE], [hit - t0 - 1.2, 1.2], [hit - t0 - (saved ? 0.75 : 0.4), 1.1], [hit - t0, saved ? -0.9 : 0.1]]);
      cue('horn-front', hit - 0.4, { gain: -3 });
      cue('skid-short', hit - 0.38);
      if (saved) return rideOn(hit + 0.5);
      return hit;
    },
    // one deer jumps, and we get around it. second: another one was behind it
    animal(t0) {
      const m = t0 + 5.6 + rr(0, 1.4);
      const deer = (when, x, last) => add('deer', { last, side: true, turn: Math.PI / 2, s: (r) => () => r.bikeS(when) + 1.75, x: (t) => x + (when - t) * 8, hop: when, on: [when - 1.6, when + 1.5] });
      cue('gallop', m - 0.9);
      cue('skid-short', m - 0.45);
      if (twist === 'hit') {
        deer(m, 1.6, true);
        at('speed', m, [[-0.4, c], [0, c * 0.82]]);
        at('x', m, [[-0.45, LANE], [0, 0.95]]);
        return m;
      }
      deer(m, -0.6, false);
      at('speed', m, [[-0.6, c], [0.3, c * 0.68], [0.9, c * 0.68]]);
      at('x', m, [[-0.6, LANE], [0, 3], [0.4, 3]]);
      if (twist === 'survive') return rideOn(m + 0.6);
      const hit = m + 1.15;
      at('x', m, [[1.15, 2.3]]);
      at('speed', m, [[1.15, c * 0.66]]);
      deer(hit, 2.35, true);
      cue('gallop', hit - 0.7);
      return hit;
    },
    // few: small stones, a lucky escape, and when all is quiet again the big one. sudden: no warning at all
    rocks(t0) {
      const few = twist !== 'sudden';
      const saved = twist === 'survive';
      const hit = t0 + (few ? 10.6 : 6.4) + rr(0, 0.8);
      if (few) {
        const e = hit - 6.4;
        for (let i = 0; i < 7; i++) fall(e + rr(0.2, 1.9), rr(16, 34), rr(-3.4, 0.4), rr(0.12, 0.36));
        fall(e + 1.1, 17, -0.5, 0.6);
        at('speed', e, [[0.2, c], [1.7, c * 0.66], [2.6, c * 0.68], [5.2, c]]);
        head(e, [[-0.5, { yaw: 0.24, pitch: 0.06 }], [0.65, {}], [2.8, { yaw: 0.34 }], [3.8, {}]]);
        at('x', e, [[0.9, LANE], [1.7, 3.1], [2.8, 3], [4, LANE]]);
        cue('rockfall', e - 0.8, { length: 3 });
        cue('stones', e + 0.3, { length: 2 });
        cue('skid-short', e + 0.7, { gain: -5 });
        ride.calm.push([e + 0.2, e + 2.4]);
      }
      if (saved) {
        fall(hit - 0.5, 9, -0.6, 1.35, true);
        at('speed', hit, [[-0.75, c], [0.2, c * 0.66]]);
        at('x', hit, [[-0.75, LANE], [0, 3.4], [0.7, 3.4]]);
        cue('skid-short', hit - 0.7);
        cue('thump', hit - 0.5);
        return rideOn(hit + 0.6);
      }
      fall(hit - 0.06, 2.3, 1.75, 1.35, true);
      at('speed', hit, [[-0.3, c], [0, c * 0.86]]);
      at('x', hit, [[-0.35, LANE], [0, 2.4]]);
      cue('skid-short', hit - 0.3);
      return hit;
    },
    // too fast into a bend: full brakes, bars turned, tyres slide, and it is still not enough
    'off-hill'(t0) {
      if (twist === 'survive') {
        // full brakes in time: to the very edge, and around
        const bend = t0 + 5.8 + rr(0, 0.8);
        ride.bendTime = bend;
        at('speed', bend, [[-3.4, c], [-1, c * 1.18], [0.1, c * 1.18], [1.5, c * 0.55], [3.4, c * 0.5]]);
        at('x', bend, [[0.2, LANE], [1.5, 4.5], [2.3, 4.6], [4.2, LANE]]);
        at('panic', bend, [[0.15, 0], [0.4, 0.9], [1.6, 0.8], [2.6, 0]]);
        head(bend, [[-0.3, { yaw: 0.28 }], [2.6, {}]]);
        cue('skid-long', bend + 0.2, { length: 1.5, gain: 2 });
        cue('stones', bend + 1.4, { length: 1, gain: -4 });
        ride.calm.push([bend + 0.1, bend + 2.8]);
        ride.survived = true;
        at('speed', bend, [[8, c * 0.8]]);
        ride.fade = [bend + 6, bend + 7.8];
        return bend + 7.8;
      }
      const view = twist === 'view';
      const go = t0 + 5.8 + rr(0, 0.8); // the bend begins
      const speed = [[-3.4, c], [-1, c * 1.22], [0.25, c * 1.22], [1.2, c * 0.86], [2.4, c * 0.52], [4, c * 0.42]];
      // how long until the bike is over the edge? (the same bend as below)
      const v = curve(speed);
      let [u, s, side, bent] = [0, 0, LANE, 0];
      while (side < 7 && u < 5) {
        const ds = (v(u) / 3.6) * 0.01;
        bent += (0.0125 * Math.min(1, s / 10) - 0.006 * bent) * ds;
        if (s > 6) side += bent * ds;
        s += ds;
        u += 0.01;
      }
      const hit = go + u + 1.35;
      ride.bendTime = go;
      ride.drop = { from: go + u, to: hit };
      at('speed', go, speed);
      if (view) lookAway(go + 0.1, 2, 'view', 1, 0.28);
      else head(go, [[-0.3, { yaw: 0.28 }]]);
      head(go, [[u - 0.45, {}]], { yaw: 0.28 });
      at('pitch', go, [[0.3, -0.17], [0.7, -0.26], [u - 0.4, -0.3], [u + 0.5, -0.42], [u + 1.35, -0.5]]);
      at('panic', go, [[0.15, 0], [0.4, 1], [u, 1], [u + 1.35, 0.7]]);
      cue('skid-long', go + 0.35, { length: Math.max(1, u - 0.45), gain: 3 });
      cue('stones', go + u - 0.25, { length: 1, gain: -4 });
      cue('gust', go + u);
      ride.calm.push([go + 0.2, hit]);
      ride.engineCut = go + u;
      return hit;
    },
    // we saw the oncoming car and are safe again. The danger comes from behind, and only the mirror shows it
    race(t0) {
      const color = pick([0xc99a12, 0xb8321f, 0x1f6f8f]);
      const out = t0 + 11.4;
      const hit = t0 + 15.6;
      const saved = twist === 'survive';
      add('car', {
        last: !saved, fromBehind: true, bright: true, color,
        s: ahead(t0, [[-3, -80], [0, -28], [2.6, -1.2], [4.2, 2.4], [6, 0.6], [7.6, -7.5], [9, -11.5], [out - t0 + 1.4, -12.5], [hit - t0 - 1.35, -11.5], [hit - t0, saved ? -4.6 : -3.5], ...(saved ? [[hit - t0 + 1, 2], [hit - t0 + 2.6, 18], [hit - t0 + 5, 60]] : [[hit - t0 + 1, -3.2]])], 0.3, 1.7),
        x: curve([[t0 - 0.5, LANE], [t0 + 0.9, -1.75], [t0 + 7.9, -1.75], [t0 + 9.2, LANE], ...(saved ? [[hit - 1.3, LANE], [hit - 0.1, -1.75]] : [[hit - 2.5, LANE], [hit - 0.6, 2.75]])]),
        on: [t0 - 3, hit + (saved ? 7 : 1)],
      });
      add('truck', { s: ahead(t0, [[0, 330], [5, 220], [9, 64], [11, 19], [12.2, 10.5], [13.3, 7.5], [hit - t0, 7], [hit - t0 + 2, saved ? 9 : 7], ...(saved ? [[hit - t0 + 7, 40]] : [])]), x: () => 2.1, on: [t0, hit + (saved ? 9 : 1)] });
      const meet = out + 2.2;
      add('car', { dir: -1, bright: true, s: oncoming(meet, 21), x: () => -2, on: [meet - 7, meet + 3] });
      at('speed', t0, [[0, c], [3, c], [4.4, c + 12], [7.4, c + 26], [9.6, c + 22], [11.4, c * 0.92], [12.2, c * 0.88], [13.4, c * 0.72], [hit - t0, c * 0.7]]);
      at('x', t0, [[11, LANE], [12.1, -0.75], [12.4, -0.75], [13.2, LANE], [hit - t0 - 0.35, LANE + 0.1], [hit - t0, LANE - 0.15]]);
      head(t0, [[2.6, { yaw: 0.4 }], [4, {}], [5.6, { yaw: 0.32 }], [6.5, {}], [10.6, { yaw: 0.18 }], [11.7, {}], [14, { yaw: -0.443, pitch: -0.185, zoom: 3 }]]);
      cue('beep', t0 + 1.8, { gain: -4 });
      cue('car-fast', t0 + 0.2, { gain: -2 });
      cue('horn-pass', out + 0.25, { gain: 2 });
      cue('truck-near', t0 + 10.4, { length: 5.2, gain: -4 });
      cue('skid-long', hit - 1.2, { length: 1.2, gain: 2 });
      cue('horn-front', hit - 0.7, { gain: -7 });
      ride.calm.push([out + 2.6, hit]);
      if (saved) {
        head(hit, [[0.1, {}]], { yaw: -0.443, pitch: -0.185, zoom: 3 });
        return rideOn(hit + 0.6);
      }
      return hit;
    },
    // a truck comes over the middle. hit: it takes the whole road. second: we get behind it, and a car follows it
    'truck-cross'(t0) {
      const m = t0 + 6.4 + rr(0, 1);
      cue('horn-front', m - 1.5, { gain: -7, length: 1.4 });
      cue('side-swipe', m - 1.35, { gain: -4, length: 1.6 });
      cue('skid-long', m - 1.2, { length: 1.2, gain: -2 });
      cue('skid-short', m - 0.7);
      if (twist === 'hit') {
        add('truck', { last: true, crossing: true, dir: -1, bright: true, on: [t0 - 3, m + 1], s: (r) => (t) => r.bikeS(m) + 1.9 + (m - t) * 17, x: curve([[m - 2.3, -11.2], [m - 1.2, -6.4], [m - 0.4, -0.7], [m, 0.9]]), swing: curve([[m - 2.3, 0], [m - 1.1, 0.62], [m, 0.95]]) });
        at('speed', m, [[-1, c], [0, c * 0.62]]);
        at('x', m, [[-1.1, LANE], [-0.5, 3], [0, 3.3]]);
        head(m, [[-1.9, { yaw: 0.13 }], [-0.4, {}]]);
        return m;
      }
      add('truck', { crossing: true, dir: -1, bright: true, on: [t0 - 3, m + 3], s: (r) => (t) => r.bikeS(m) + 3 + Math.max(-1.2, m - t) * 15, x: curve([[m - 2.4, -11.2], [m - 1.3, -4.6], [m - 0.4, 2.6], [m, 5], [m + 1.2, 9]]), swing: curve([[m - 2.4, 0], [m - 1.2, 0.7], [m, 1]]) });
      at('speed', m, [[-1.4, c], [-0.2, c * 0.55], [0.7, c * 0.6]]);
      at('x', m, [[-1.3, LANE], [-0.2, -1.7], [0.6, -1.7]]);
      head(m, [[-1.9, { yaw: 0.14 }], [-1.05, {}], [-0.55, { yaw: -0.19 }], [0.4, {}]]);
      if (twist === 'survive') return rideOn(m + 0.6);
      const hit = m + 1.3;
      at('x', m, [[0.85, -1.7], [1.3, -1.05]]);
      at('speed', m, [[1.3, c * 0.5]]);
      add('car', { last: true, crossing: true, dir: -1, bright: true, on: [t0 - 3, hit + 1], s: (r) => (t) => r.bikeS(hit) + 3.7 + (hit - t) * 22, x: curve([[hit - 1.5, -11.1], [hit - 0.35, -3.4], [hit, -1.35]]), swing: curve([[hit - 1.5, 0], [hit - 0.7, 0.4], [hit, 0.25]]) });
      cue('skid-short', hit - 0.45);
      return hit;
    },
    // fall: through the gap, but the bars begin to shake and the bike goes down. squeeze: the gap closes
    'between-trucks'(t0) {
      const m = t0 + 5.6 + rr(0, 0.8);
      if (twist === 'survive') {
        const end = t0 + events['truck-gap'](t0);
        cue('side-swipe', t0 + 4.6, { gain: -3 });
        pin(end);
        return goOn(end);
      }
      const squeeze = twist === 'squeeze';
      betweenTrucks(m, squeeze);
      if (squeeze) {
        const hit = m + 0.45;
        at('x', m, [[0.45, 0.1]]);
        at('panic', m, [[-0.3, 0], [0.1, 0.8], [0.45, 1]]);
        cue('side-swipe', m - 0.25, { gain: 2 });
        cue('skid-short', m - 0.1);
        return hit;
      }
      const fall = m + 1.9;
      const hit = fall + 1.25;
      at('x', m, [[0.75, 0], [1.05, 0.3], [1.35, -0.25], [1.65, 0.4], [1.9, 0.2], [3.15, 2.6]]);
      at('speed', m, [[1.3, c + 26], [1.9, c + 6], [3.15, c * 0.45]]);
      at('panic', m, [[0.6, 0], [1, 0.9], [3.15, 1]]);
      ride.tumble = { from: fall, to: hit };
      cue('skid-short', m + 1.1, { gain: -2 });
      cue('skid-long', fall - 0.1, { length: 1.3, gain: 1 });
      cue('sparks', fall + 0.25, { length: 1 });
      cue('thump', fall + 0.3);
      ride.calm.push([m + 0.9, hit]);
      ride.engineCut = fall;
      return hit;
    },
    // off the road to race the train. cross: in front of it, too late. slip: the loose stones win.
    // the hit itself is not shown: the picture is black and only the sound goes on
    train(t0) {
      const saved = twist === 'survive';
      const slip = twist === 'slip';
      const hit = t0 + (slip ? 11.6 : 12.4) + rr(0, 0.6);
      const beside = RAILS - 4.6;
      ride.trailTime = [t0 + 1, hit + (saved ? 7 : 3)];
      ride.railTime = t0;
      const v = (c + 13) / 3.6;
      const front = slip ? 6 : -1.4;
      for (let i = 0; i < 8; i++) {
        const kind = i ? 'wagon' : 'loco';
        const back = i ? 17 + 0.9 + 8 + (i - 1) * 16.9 : 8.5;
        const spec = { last: !saved, onRails: true, bright: true, color: 0, s: (r) => (t) => r.bikeS(hit) + front - back - (hit - t) * v, y: () => 0.34, on: [t0 - 9, hit + (saved ? 8 : 1)] };
        spec.x = (t) => ride.rail.x(spec.s(t));
        add(kind, spec);
        // add() copies the values, and x needs the finished s of the copy
        const real = actors.at(-1);
        real.x = (t) => ride.rail.x(real.s(t));
      }
      at('speed', t0, [[2.2, c], [3.2, c * 0.92], [5.2, c + 6], [7.6, c + 32], [hit - t0 - 1.5, c + 36]]);
      at('x', t0, [[2.2, LANE], [5, beside], [hit - t0 - 1.6, beside]]);
      head(t0, [[0.4, { yaw: -1 }], [2, {}], [5.8, { yaw: -0.42 }], [7.6, {}]]);
      at('rough', t0, [[2.9, 0], [3.6, 0.75], [hit - t0, 0.9]]);
      cue('bumps', t0 + 3.4, { length: hit - t0 - 3.6, gain: -6 });
      cue('train', t0 - 3, { length: hit - t0 + 7 });
      cue('train-horn', t0 + 0.1, { length: 1.5, gain: -7 });
      cue('train-horn', t0 + 5.9, { length: 1.1, gain: -3 });
      cue('train-horn', hit - 1.5, { length: 1.5, gain: 2 });
      ride.calm.push([hit - 1.4, hit]);
      if (saved) {
        // the rider gives up in the last second, and the whole train goes past
        at('x', hit, [[0.4, beside - 1.6], [7, beside - 2.4]]);
        at('speed', hit, [[0.6, c * 0.45], [3, c * 0.4], [7, c * 0.42]]);
        head(hit, [[-1.2, { yaw: -0.4 }], [2.4, {}]]);
        at('rough', hit, [[1, 0.5], [6.5, 0.4]]);
        cue('skid-long', hit - 0.9, { length: 1.3 });
        ride.survived = true;
        ride.fade = [hit + 4.8, hit + 6.6];
        return hit + 6.6;
      }
      if (slip) {
        ride.tumble = { from: hit - 1.15, to: hit };
        at('x', hit, [[-1.6, beside + 0.3], [-1.35, beside - 0.2], [-1.1, beside + 0.3], [0, RAILS - 1.9], [0.3, RAILS - 1.2]]);
        at('speed', hit, [[-1.1, c + 24], [0, c + 4]]);
        head(hit, [[-1.6, { yaw: -0.38 }]]);
        at('panic', hit, [[-1.9, 0], [-1.5, 1], [0, 1]]);
        cue('skid-long', hit - 1.25, { length: 1.25 });
        cue('stones', hit - 1.1, { length: 1.1, gain: 2 });
        ride.engineCut = hit - 1.1;
      } else {
        at('x', hit, [[0, RAILS - 0.3]]);
        at('speed', hit, [[-1, c + 26], [0, c * 0.86]]);
        head(hit, [[-1.4, { yaw: -0.443, pitch: -0.185, zoom: 2.8 }]]);
        cue('skid-short', hit - 0.5);
      }
      return hit;
    },
    // the same truck as in the first ending, but this time there is just enough room
    safe(t0) {
      const last = 8.6;
      const look = t0 + last;
      behindTruck(t0, last);
      const meet = look + 1.75;
      add('car', { dir: -1, bright: true, s: oncoming(meet, 23), x: () => -2.1, on: [meet - 6, meet + 3] });
      const v = c * 0.71;
      at('x', look, [[1, 0.1], [1.15, 0.1], [1.75, 2.35], [4.2, 2.1], [5.6, -1.55], [8.6, -1.6], [10.2, LANE]]);
      at('speed', look, [[1.1, v * 1.02], [2.6, v * 0.97], [4.4, v], [6.6, c * 1.12], [8.8, c * 1.14], [10.6, c * 0.95], [14.5, c * 0.72]]);
      head(look, [[-0.4, { yaw: 0.16 }], [0.7, {}], [3.3, { yaw: 0.36 }], [4.3, {}], [9, { yaw: -0.16 }], [9.8, {}]]);
      const truck = actors.find((a) => a.kind === 'truck' && a.on[0] === t0 - 15);
      truck.s = ahead(t0, [[-7, 200], [0, 76], [3, 27], [5, 8.8], [7, 4.9], [last, 4.3], [last + 1.3, 4], [last + 2.6, 5.2], [last + 4.2, 6], [last + 8.8, -16], [last + 13, -48]]);
      blink(look - 0.8, look + 1);
      blink(look + 3.6, look + 5.4);
      cue('horn-pass', look + 0.1, { gain: 3 });
      cue('truck-near', look + 1.2, { length: 6.5, gain: -2 });
      ride.calm.push([look + 0.9, look + 3.2]);
      ride.survived = true;
      ride.fade = [look + 12.4, look + 14.2];
      return look + 14.2;
    },
  };

  // ---------------------------------------------------------------- put it together
  /**
   * Nothing special for `len` seconds: the main part of every video. The speed breathes a little, the bike moves
   * softly in its lane, the eyes go to the land now and then, and other people are on the road too.
   */
  const cruise = (t0, len, shaken) => {
    const end = t0 + len;
    // after a fright the rider goes on slowly for a while
    if (shaken && len > 7) at('speed', t0, [[2.4, c * 0.84], [4.4, c * 0.85]]);
    for (let q = t0 + (shaken ? 8 : 3.5); q < end - 3; q += rr(3.5, 6)) at('speed', q, [[0, c * rr(0.91, 1.04)]]);
    for (let q = t0 + rr(2, 3.5); q < end - 2.5; q += rr(2.8, 4.6)) at('x', q, [[0, LANE + rr(-0.28, 0.24)]]);
    for (let q = t0 + rr(1.5, 5); q < end - 6; q += rr(9, 15)) {
      const side = ['cliff', 'coast'].includes(place.land) ? (rnd() < 0.8 ? 1 : -1) : pick([-1, 1]);
      const look = { yaw: -side * rr(0.3, 0.75), pitch: rr(-0.12, -0.03), zoom: rr(1, 1.12) };
      const back = rr(2.4, 3.4);
      // now and then the fuel or the mirror instead, and nothing happens: so these looks do not announce an accident
      if (habit() < HABIT) lookAway(q + 2.6, 1.6 + 0.6 * habit(), habit() < 0.55 ? 'fuel' : 'mirror');
      else head(q, [[0, look, true], [back, {}, true]]);
    }
    // on a long quiet stretch the left hand lets go for a moment and stretches. Several times are tried, see `habits` below
    if (len > 8 && fidget() < STRETCH) {
      const tries = Array.from({ length: 6 }, () => t0 + 1.5 + fidget() * (len - 7));
      ride.habits.push({ name: 'stretches the left hand', hand: 'stretch', from: tries[0], to: tries[0] + 2.4, tries });
    }
    // cars that come towards us and simply go past; the wide road has its own traffic
    if (!wide) for (let m = t0 + rr(3.5, 7); m < end - 5; m += rr(4.5, 10)) {
      const kind = pick(['car', 'car', 'car', 'van', 'truck']);
      add(kind, { dir: -1, quiet: true, s: oncoming(m, kind === 'truck' ? 18 : rr(19, 23)), x: () => -2.05, on: [m - 8, m + 3] });
      cue(kind === 'truck' ? 'truck-pass' : 'car-pass', m - 2.6, { gain: -6 });
    }
    return end;
  };
  let t = plan.pauses ? RIDING : GO + 5.6;
  pin(9.4);
  ride.marks = []; // what happens when, for the checks
  let shaken = false;
  plan.events.forEach((name, i) => {
    if (plan.pauses) {
      pin(t);
      t = cruise(t, plan.pauses[i], shaken);
    }
    const start = t;
    if (start > RIDING - 0.2) pin(start);
    t += INCIDENTS[name] ? scenes[name](start, false) : events[name](start);
    ride.marks.push({ name, from: start, to: t });
    shaken = !!EVENTS[name].scare;
  });
  if (plan.pauses) {
    pin(t);
    t = cruise(t, plan.pauses.at(-1), shaken);
  }
  if (t > RIDING - 0.2) pin(t);
  const final = (t0) => {
    if (!INCIDENTS[plan.ending]) return endings[plan.ending](t0);
    if (!avoid) return scenes[plan.ending](t0, true);
    const end = t0 + scenes[plan.ending](t0, false);
    pin(end);
    return goOn(end);
  };
  const hit = Math.round(final(Math.max(t, RIDING) + 0.2) * FPS) / FPS;
  ride.safe = !!ride.survived;
  ride.hit = hit;
  ride.endingAt = t;
  // videos from before the short end have no `tail`: they stay dark for a long time
  ride.end = hit + (ride.safe ? 2.2 : plan.tail ?? 6.4);
  ride.incident = INCIDENTS[plan.ending] ? plan.ending : null;
  ride.shown = hit; // the pictures end here, then it is black
  if (plan.ending === 'animal' && !ride.safe) {
    // the rider lies on the road, opens the eyes, and the deer stands there and looks. Then it goes its way
    const from = hit + 1.6;
    ride.after = { from, to: from + 7.4 };
    ride.shown = ride.after.to;
    ride.end = ride.shown + 0.7;
    add('doe', { side: true, turn: Math.PI / 2, look: from, s: (r) => () => r.downS + 2.9, x: (t) => 1.75 - 0.95 * Math.max(0, t - from - 3.7) ** 1.35, on: [hit + 0.4, ride.end] });
    cue('steps', from + 3.9, { length: 3 });
  } else if (plan.menu && !ride.safe) {
    ride.menu = true;
    ride.shown = ride.end;
  }

  for (const name of Object.keys(keys)) keys[name] = keys[name].filter(([q]) => q <= hit + 1);
  ride.speedKmh = curve(keys.speed);
  const lane = curve(keys.x);
  ride.headYaw = curve(keys.yaw);
  ride.headPitch = curve(keys.pitch);
  ride.rough = curve(keys.rough);
  ride.gust = curve(keys.gust);
  ride.zoom = curve(keys.zoom);
  ride.panic = curve(keys.panic);
  const go = travel((q) => ride.speedKmh(q) / 3.6, 0, ride.end + 1);
  ride.bikeS = (q) => go(Math.max(0, q));
  ride.downS = ride.bikeS(hit) + 2.5;
  const length = ride.bikeS(ride.end);
  ride.length = length;
  if (ride.tunnelTime) ride.tunnel = { from: ride.bikeS(ride.tunnelTime[0]), to: ride.bikeS(Math.min(ride.tunnelTime[1], hit)) + Math.max(0, ride.tunnelTime[1] - hit) * 20 };
  if (ride.sideRoadTime) ride.sideRoad = ride.bikeS(hit) + ride.sideRoadTime.offset;
  if (ride.bendTime) ride.bend = ride.bikeS(ride.bendTime);
  // where the things of the scenes are, in metres along the road
  for (const p of [...ride.patches, ...ride.holes, ...ride.bridges, ...ride.crossings, ...ride.things, ...ride.open, ...ride.hops]) p.s = ride.bikeS(p.at) + (p.off ?? 0);
  ride.space = ride.space.map((q) => ride.bikeS(q));
  /** How much of each kind of bad weather there is, 0 to 1. */
  ride.veil = (q) => {
    const now = {};
    for (const w of ride.veils) now[w.kind] = Math.max(now[w.kind] ?? 0, soft(w.from, w.full, q) * (1 - soft(w.out, w.end, q)));
    return now;
  };
  ride.glareAt = ride.glare.length ? curve(ride.glare) : () => 0;
  ride.lampAt = ride.lamp.length ? curve(ride.lamp) : () => 1;
  /** How far the rider leans forward over the tank: 0 to 1, only when it is really fast. */
  ride.tuck = (q) => soft(c + 9, c + 30, ride.speedKmh(q)) * (1 - ride.panic(q));
  for (const r of ride.radars) {
    r.s = ride.bikeS(r.at);
    r.from = r.s - 75;
  }
  if (ride.railTime) {
    const near = ride.bikeS(ride.railTime);
    ride.rail = { from: Math.max(-250, near - 420), to: length + 600, x: (s) => RAILS + 30 * (1 - soft(near - 160, near + 75, s)) };
  }
  if (ride.trailTime) {
    // the way beside the road: its place and height at every metre
    const [a, b] = ride.trailTime;
    const from = ride.bikeS(a);
    const to = ride.bikeS(b);
    const way = [];
    let q = a;
    for (let s = Math.floor(from); s <= Math.ceil(to); s++) {
      while (q < b && ride.bikeS(q) < s) q += 1 / 240;
      way.push(lane(Math.min(q, hit)));
    }
    const lip = ride.jump ? ride.bikeS(ride.jump.lip) : 0;
    ride.trail = {
      from, to,
      x(s) {
        const p = Math.max(0, Math.min(way.length - 1.001, s - Math.floor(from)));
        const i = Math.floor(p);
        return way[i] + (way[i + 1] - way[i]) * (p - i);
      },
      h(s) {
        if (!ride.jump) return 0;
        const u = (s - lip) / ride.jump.long + 1;
        return u <= 0 ? 0 : u <= 1 ? ride.jump.high * u * u : ride.jump.high * (1 - soft(0, 3, s - lip));
      },
    };
    if (ride.jump) ride.jump.vy = ((2 * ride.jump.high) / ride.jump.long) * (ride.speedKmh(ride.jump.lip) / 3.6);
  }
  /** In the air? */
  const flying = (q) => !!ride.jump && q > ride.jump.lip && ride.jump.high + ride.jump.vy * (q - ride.jump.lip) - 4.9 * (q - ride.jump.lip) ** 2 > 0;
  /** Height of the wheels above the road, off the road and in a jump. */
  ride.lift = (q) => {
    if (!ride.trail || q < ride.trailTime[0] || q > ride.trailTime[1]) return 0;
    const low = Math.min(0, shoulder(lane(q)) + 0.015);
    if (!ride.jump) return low;
    const { lip, high, vy } = ride.jump;
    const u = q - lip;
    if (u <= 0) return low + ride.trail.h(ride.bikeS(q));
    if (flying(q)) return low + high + vy * u - 4.9 * u * u;
    const down = u - (vy + Math.sqrt(vy * vy + 19.6 * high)) / 9.8;
    return low - 0.24 * Math.exp(-down * 5) * Math.sin(Math.min(Math.PI * 2, down * 11));
  };
  ride.flying = flying;

  // the road: bends and hills come from smoothly changing turn rates, so nothing ever kinks
  const FIRST = -320;
  const LAST = Math.ceil(length) + 1100;
  const waves = (count, short, long) => Array.from({ length: count }, () => [rr(short, long), rr(0, 6.28), rr(0.6, 1)]);
  const wx = waves(3, 42, 105);
  const wy = waves(3, 34, 90);
  const climb = pick([-1, 1]) * rr(0.2, 1) * (place.land === 'coast' ? 0.006 : 0.035) * place.hill;
  const mix = (list, s) => list.reduce((sum, [l, p, a]) => sum + a * Math.sin(s / l + p), 0) / 1.6;
  const stretch = (from, to, s, soft = 60) => Math.min(1, Math.max(0, (s - from + soft) / soft)) * Math.min(1, Math.max(0, (to + soft - s) / soft));
  // endings that depend on what is hidden need a calmer road
  const straight = { 'truck-car': 0.25, 'wrong-lane': 0.2, 'side-road': 0.15, 'dark-tunnel': 0.35, race: 0.35, safe: 0.3, 'truck-cross': 0.35, 'truck-side': 0.45, animal: 0.4, brake: 0.5, rocks: 0.45, 'off-hill': 0.2, 'between-trucks': 0.2, train: 0.2, quiet: 0.35 }[plan.ending] ?? 0.4;
  const s1 = ride.bikeS(t) - 20;
  const straights = ride.straights.map((q) => q.map(ride.bikeS));
  const level = ride.level.map((q) => q.map(ride.bikeS)); // pieces with hardly any hills
  const { ramp, fork, over, avenue, pins, viaduct } = ride;
  if (ramp) {
    for (const key of ['curve', 'join', 'end']) ramp[key] = ride.bikeS(ramp[key]);
    ramp.ease = ramp.soft;
    level.push([ramp.join - 420, ramp.join + 260]);
    straights.push([ramp.join - 420, ramp.join + 260]);
  }
  if (pins) {
    pins.bends = pins.bends.map(([a, b]) => ({ from: ride.bikeS(a), to: ride.bikeS(b) }));
    pins.join = ride.bikeS(pins.join);
    const leg = pins.bends[1].from - pins.bends[0].to;
    for (const list of [level, straights]) list.push([pins.join - 60, pins.join + leg + 90]);
  }
  if (viaduct) Object.assign(viaduct, { from: ride.bikeS(viaduct.at), to: ride.bikeS(viaduct.out) });
  if (fork) fork.s = ride.bikeS(fork.at);
  if (over) over.s = ride.bikeS(over.at);
  if (avenue) Object.assign(avenue, { from: ride.bikeS(avenue.at), to: ride.bikeS(avenue.out) });
  const X = [0];
  const XS = [0];
  const Y = [0];
  const YS = [climb];
  for (let s = FIRST; s <= LAST; s++) {
    const calm = 1 - (1 - straight) * stretch(s1, length + 90, s);
    let turn = 0.0043 * place.curve * calm * mix(wx, s) * (wide ? 0.7 : 1);
    for (const [a, b] of straights) turn *= 1 - 0.85 * stretch(a, b, s, 40);
    if (ride.bend !== null && s > ride.bend && s < ride.bend + 75) turn = -0.0125 * Math.min(1, (s - ride.bend) / 10) * Math.min(1, (ride.bend + 75 - s) / 15);
    if (fork) turn = turn * (1 - 0.95 * stretch(fork.s - 60, fork.s + 90, s, 50)) + fork.side * 0.0064 * soft(fork.s, fork.s + 22, s) * (1 - soft(fork.s + 52, fork.s + 80, s));
    // first towards the hill, then over the valley in a long bend, so that one sees the side of the bridge
    if (viaduct) turn += 0.0036 * soft(viaduct.from - 15, viaduct.from + 25, s) * (1 - soft(viaduct.to - 25, viaduct.to + 15, s)) - 0.0042 * soft(viaduct.from - 95, viaduct.from - 65, s) * (1 - soft(viaduct.from - 45, viaduct.from - 15, s));
    const inside = ride.tunnel ? stretch(ride.tunnel.from - 20, ride.tunnel.to + 20, s, 30) : 0;
    let rise = 0.0021 * place.hill * calm * mix(wy, s) * (1 - 0.8 * inside);
    for (const [a, b] of level) rise *= 1 - 0.85 * stretch(a, b, s, 60);
    XS.push(XS.at(-1) + turn - 0.006 * XS.at(-1));
    X.push(X.at(-1) + (XS.at(-1) + XS.at(-2)) / 2);
    // a long bridge is nearly level
    const flat = viaduct ? stretch(viaduct.from - 10, viaduct.to + 10, s, 70) : 0;
    YS.push(YS.at(-1) + rise - 0.007 * (YS.at(-1) - climb) - flat * 0.06 * (YS.at(-1) - Math.max(-0.03, Math.min(0.03, climb))));
    Y.push(Y.at(-1) + (YS.at(-1) + YS.at(-2)) / 2);
  }
  const read = (V, D) => (s) => {
    const q = Math.max(0, Math.min(V.length - 1.001, s - FIRST));
    const i = Math.floor(q);
    const u = q - i;
    const u2 = u * u;
    const u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * V[i] + (u3 - 2 * u2 + u) * D[i] + (3 * u2 - 2 * u3) * V[i + 1] + (u3 - u2) * D[i + 1];
  };
  ride.roadX = read(X, XS);
  ride.roadY = read(Y, YS);
  ride.limits = [FIRST + 20, LAST - 20];
  buildWays(ride, (a, b) => a + (b - a) * path());
  if (ramp) ride.ways.push({ name: 'overbridge and loop onto the highway', from: ramp.cross - 60, to: ramp.end });
  if (fork) ride.ways.push({ name: 'fork', from: fork.s - 30, to: fork.nose + 60 });
  if (over) ride.ways.push({ name: 'under an overbridge', from: over.s - 60, to: over.s + 10 });
  if (pins) ride.ways.push({ name: 'hairpins', from: pins.bends[0].from - 20, to: pins.bends[1].to });
  if (viaduct) ride.ways.push({ name: 'bridge over a valley', from: viaduct.from, to: viaduct.to });
  if (avenue) ride.ways.push({ name: 'avenue of old trees', from: avenue.from, to: avenue.to });
  /** The push to the side in a bend, in g: + = to the right. */
  ride.push = (second) => {
    // a bike that already rides has no place before second 0, and would seem to be thrown aside there
    const q = ride.running ? Math.max(0.31, second) : second;
    const s = ride.bikeS(q);
    const h = 0.3;
    if (ride.join !== null && s < ride.join + (ramp ? 12 : 3)) {
      const v = ride.speedKmh(q) / 3.6;
      const turn = (ride.where(s + 1.5).heading - ride.where(s - 1.5).heading) / 3;
      return (v * v * turn + (lane(q + h) - 2 * lane(q) + lane(q - h)) / (h * h)) / 9.8;
    }
    const side = (u) => ride.roadX(ride.bikeS(u)) + ride.bikeX(u);
    return (side(q + h) - 2 * side(q) + side(q - h)) / (h * h) / 9.8;
  };
  /** Small bumps, felt by the rider and used for the camera only. */
  ride.bump = (q) => {
    if (flying(q)) return 0;
    const s = ride.bikeS(q);
    const small = Math.sin(s / 2.7) * 0.5 + Math.sin(s / 1.31 + 1) * 0.3 + Math.sin(s / 5.9 + 2) * 0.6;
    // holes and humps: down or up, and the springs swing after it
    let kick = 0;
    for (const { s: s0, high, long } of ride.hops) {
      const u = s - s0;
      if (u > 0 && u < long) kick += high * Math.sin((u / long) * Math.PI);
      else if (u >= long && u < long + 26) kick -= high * 0.3 * Math.sin((u - long) / 2.2) * Math.exp(-(u - long) / 6);
    }
    return kick + small * (0.007 * place.rough + 0.032 * ride.rough(q)) * Math.min(1, ride.speedKmh(q) / 30);
  };

  // off the edge: the road turns left, the bike goes straight on
  if (ride.bend !== null && ride.drop) {
    const from = ride.bend + 6;
    const line = ride.roadX(from);
    const tilt = (ride.roadX(from + 1) - ride.roadX(from - 1)) / 2;
    const start = lane(ride.bendTime);
    ride.bikeX = (q) => {
      const s = ride.bikeS(q);
      return s < from ? lane(q) : start + line + (tilt - 0.02) * (s - from) - ride.roadX(s);
    };
  } else ride.bikeX = lane;
  // a hand leaves the bar only when the road is straight, nobody brakes, and the eyes are not somewhere else
  const steady = (from, to, most) => {
    if (ride.busy.some(([a, b]) => to > a && from < b)) return false;
    const side = (q) => ride.roadX(ride.bikeS(q)) + ride.bikeX(q);
    for (let q = from - 0.3; q < to + 0.3; q += 0.1) {
      const push = Math.abs(side(q + 0.3) - 2 * side(q) + side(q - 0.3)) / 0.09 / 9.8;
      if (push > most || ride.speedKmh(q) - ride.speedKmh(q + 0.2) > 2.2 || ride.panic(q) > 0 || q > ride.hit - 4) return false;
    }
    return true;
  };
  ride.habits = ride.habits.filter((h) => {
    if (!h.tries) return steady(h.from, h.to, 0.22);
    const from = h.tries.find((q) => steady(q, q + 2.4, 0.13) && [0, 0.8, 1.6, 2.4].every((u) => ride.headYaw(q + u) > -0.12 && ride.zoom(q + u) < 1.15));
    if (from === undefined) return false;
    Object.assign(h, { from, to: from + 2.4 });
    return true;
  });
  dirt(ride, steady, cue);
  // what the meter shows: the same old bike, on another day. Little fuel when the petrol sign comes on in this ride,
  // but also in others, so that it does not tell anything
  const gauge = random(plan.seed ^ 0x4bd1f3);
  ride.odometer = 14100 + 850 * gauge();
  ride.fuel = 1 + Math.floor(gauge() * (ride.lowFuel < 1e8 ? 2 : 6));
  /** The left hand at the clutch, 0 to 1: when the bike pulls away, at the change of gear that one hears, and when it nearly stops. */
  ride.clutch = (q) => (q < GO + 3.4 && !ride.running ? Math.max(soft(GO - 0.9, GO - 0.5, q) * (1 - soft(GO - 0.1, GO + 0.7, q)), soft(GO + 2.2, GO + 2.4, q) * (1 - soft(GO + 2.6, GO + 2.9, q))) : 1 - soft(14, 28, ride.speedKmh(q)));
  ride.fall = (q) => (ride.drop && q > ride.drop.from ? 4.9 * (q - ride.drop.from) ** 2 : 0);

  // cars on the other carriageway of the wide road
  if (wide) {
    const stop = plan.ending === 'truck-cross' ? (avoid ? t + 2 : hit - 3.5) : hit + 6;
    for (let m = rr(1.5, 3); m < stop; m += rr(1.6, 4)) {
      const kind = rnd() < 0.18 ? 'truck' : rnd() < 0.3 ? 'van' : 'car';
      const ms = kind === 'truck' ? 21 : rr(24, 27);
      // before we are on the highway, they pass the bridge
      const early = ride.ramp && ride.bikeS(m) < ride.ramp.join + 60;
      add(kind, { dir: -1, ambient: true, line: ride.ramp ? 'main' : undefined, s: early ? (r) => (t) => r.ramp.join + 60 + (m - t) * ms : oncoming(m, ms), x: () => (kind === 'truck' ? -15 : -11.1), on: early ? [m - 14, m + 12] : [m - 8, m + 3] });
    }
  }
  ride.flashes = [];
  if (plan.weather === 'storm') for (let q = rr(3.5, 6); q < hit - 1; q += rr(6.5, 12)) {
    ride.flashes.push(q);
    cue(pick(['thunder-near', 'thunder-roll', 'thunder-far']), q + rr(0.5, 1.6), { gain: rr(-4, 0) });
  }
  ride.flash = (q) => ride.flashes.reduce((sum, f) => {
    const u = q - f;
    return u < 0 || u > 0.7 ? sum : sum + (u < 0.07 ? 1 : u < 0.13 ? 0.2 : Math.exp(-(u - 0.13) * 8) * 0.8);
  }, 0);

  for (const a of actors) a.s = a.s(ride);
  // a fast car goes around the slower ones in front of it
  for (const a of actors.filter((q) => q.dodge)) {
    const own = a.x;
    const slow = actors.filter((b) => b !== a && b.dir > 0 && b.kind !== 'racer' && !b.flash && !b.onRails && !b.side && !b.unlit && !b.crossing && !b.parked && b.kind !== 'dog');
    a.x = (q) => {
      const out = Math.max(0, ...slow.map((b) => (q < b.on[0] ? 0 : Math.min(1, Math.max(0, (34 - Math.abs(b.s(q) - a.s(q))) / 18)))));
      return own(q) + (-1.75 - own(q)) * out * out * (3 - 2 * out);
    };
  }
  ride.shot = (q) => ({ s: ride.bikeS(q), x: ride.bikeX(q) });
  return ride;
}

/** The second in which the bike moves off, and the one from which it rides at its normal speed. Everything later follows from these. */
export const GO = 1;
export const RIDING = GO + 7;
/** Seconds that the hand needs for the visor, and when it moves over it. */
export const WIPE = { long: 2.3, from: 0.5, to: 1.4 };
/** Rain or dust slowly collects on the visor of the helmet, until the left hand wipes it clean. It also makes the bike wet. */
function dirt(ride, steady, cue) {
  const { plan, place } = ride;
  const chance = random(plan.seed ^ 0x7d2f15);
  const STEP = 0.1;
  const N = Math.ceil(ride.end / STEP) + 2;
  const land = { desert: 0.028, himalaya: 0.026, countryside: 0.02 }[plan.place] ?? 0.016;
  const wetSky = { rain: 0.055, storm: 0.07, snow: 0.045 }[plan.weather] ?? 0;
  const drySky = plan.weather === 'wind' ? land : plan.weather === 'clear' && plan.place === 'desert' ? 0.015 : 0;
  /** What arrives in one second at second q: [water, dust]. */
  const falls = (q) => {
    const s = ride.bikeS(q);
    if (ride.tunnel && s > ride.tunnel.from && s < ride.tunnel.to) return [-0.03, 0];
    const v = ride.veil(q);
    const fast = 0.4 + 0.6 * Math.min(1, ride.speedKmh(q) / 60);
    return [fast * Math.max(wetSky, 0.13 * (v.rain ?? 0), 0.1 * (v.snow ?? 0)), fast * Math.max(drySky, 0.14 * (v.sand ?? 0))];
  };
  const arrives = Array.from({ length: N }, (_, i) => falls(i * STEP));
  /** A layer that is clean at second `from` and grows from then on. */
  const layer = (from) => {
    const list = [[0, 0]];
    const first = Math.round(from / STEP);
    for (let i = first; i < N; i++) list.push(list.at(-1).map((v, k) => Math.max(0, v + arrives[i][k] * STEP * (arrives[i][k] > 0 ? 1.15 - v : 1))));
    return (q) => {
      const p = Math.max(0, Math.min(list.length - 1.001, q / STEP - first));
      const i = Math.floor(p);
      return list[i].map((v, k) => v + (list[i + 1][k] - v) * (p - i));
    };
  };
  const never = layer(0);
  const layers = [{ from: -1, at: never }];
  const wipe = (from) => {
    ride.habits.push({ name: 'wipes the visor', hand: 'wipe', from, to: from + WIPE.long });
    cue('wipe', from + WIPE.from, { length: WIPE.to - WIPE.from });
    layers.push({ from, at: layer(from + (WIPE.from + WIPE.to) / 2) });
  };
  if (ride.wipeAt) wipe(ride.wipeAt); // in the intro
  // the hand comes when one sees badly, on a quiet piece of road: once, sometimes twice
  const most = (chance() < 0.35 ? 3 : 2) + (ride.wipeAt ? 1 : 0);
  let next = RIDING - 0.6;
  while (layers.length < most) {
    const enough = 0.42 + 0.2 * chance();
    let found;
    for (let q = next + 3 * chance(); q < ride.endingAt - WIPE.long && !found; q += 0.4) {
      const busy = ride.habits.some((h) => q < h.to + 2 && q + WIPE.long > h.from - 2) || ride.marks.some((m) => EVENTS[m.name].scare && q < m.to && q + WIPE.long + 1 > m.from);
      if (busy || Math.max(...layers.at(-1).at(q)) < enough) continue;
      if (steady(q, q + WIPE.long, 0.15) && [0, 0.75, 1.5, 2.3].every((u) => Math.abs(ride.headYaw(q + u)) < 0.16 && ride.headPitch(q + u) > -0.26 && ride.zoom(q + u) < 1.15 && ride.tuck(q + u) < 0.2)) found = q;
    }
    if (!found) break;
    wipe(found);
    next = found + 13;
  }
  /** The visor at second q. Each kind: [where the hand never comes, before the last wipe, after it]. front: how far the hand is, 0 left to 1 right. */
  ride.visor = (q) => {
    const k = layers.findLastIndex((w) => q >= w.from);
    const [out, was, now] = [never(q), layers[Math.max(0, k - 1)].at(q), layers[Math.max(0, k)].at(q)];
    const u = k > 0 ? q - layers[k].from : 9;
    return { water: [out[0], was[0], now[0]], dust: [out[1], was[1], now[1]], front: -0.12 + 1.24 * soft(WIPE.from, WIPE.to, u), smear: k > 0 && u > WIPE.from ? Math.exp(-Math.max(0, u - WIPE.to) / 1.6) : 0 };
  };
  // the bike gets wet faster than the visor and dries slowly
  const wet = [0];
  for (let i = 0; i < N; i++) wet.push(Math.max(0, Math.min(1, wet[i] + (arrives[i][0] > 0 && plan.weather !== 'snow' ? arrives[i][0] * 1.5 : -0.012) * STEP)));
  // it already rained while the bike stood there
  const start = ['rain', 'storm'].includes(plan.weather) ? 0.45 : 0;
  ride.wet = (q) => Math.min(1, start + wet[Math.max(0, Math.min(N, Math.round(q / STEP)))]);
  ride.rains = start > 0 || ride.veils.some((v) => v.kind === 'rain');
}

/** How far a vehicle turns to the side: it always points where it drives. */
export const turnOf = (a, t) => Math.atan((a.x(t + 0.05) - a.x(t - 0.05)) / Math.max(0.4, Math.abs(a.s(t + 0.05) - a.s(t - 0.05))));

/** Hills are steeper than real ones on purpose, but nobody would build more than 30%. Only asked for new rides, so that old ones can be made again. */
export const tooSteep = (ride) => {
  for (let s = ride.bikeS(0); s < ride.bikeS(ride.hit); s += 2) if (Math.abs(ride.where(s + 1).y - ride.where(s - 1).y) / 2 > 0.3) return true;
  return false;
};
/** Finds everything that would look wrong. An empty list means that the ride is good. */
export function problemsOf(ride) {
  const out = new Set();
  const seen = {};
  for (let t = 0; t < ride.hit; t += 1 / 30) {
    const s = ride.bikeS(t);
    const x = ride.bikeX(t);
    const live = ride.actors.filter((a) => t >= a.on[0] && t <= a.on[1]);
    for (const a of live) {
      if (a.kind === 'ducks') {
        // each duck by itself, for us and for everybody else
        for (let i = 0; i < a.count; i++) {
          const d = a.at(i, t);
          const place = a.s(t) + d.ds;
          if (Math.abs(place - s) < 1.6 && Math.abs(d.x - x) < 0.8) out.add(`the bike touches a duck at ${t.toFixed(1)} s`);
          for (const b of live) if (b !== a && Math.abs(place - b.s(t)) < 4 && Math.abs(d.x - b.x(t)) < 1.5) out.add(`${b.id} touches a duck at ${t.toFixed(1)} s`);
        }
        continue;
      }
      if (['rock', 'ball'].includes(a.kind)) continue;
      const apart = !!a.line && !a.ambient && !(a.line === 'main' && s > ride.ramp.join) && !(a.line === 'branch' && s < ride.fork.s); // on another road than we are
      const as = a.s(t);
      const v = (a.s(t + 0.01) - a.s(t - 0.01)) / 0.02;
      if (!a.side && !a.parked && !a.unlit && a.dir * v < -0.6) out.add(`${a.id} drives backwards at ${t.toFixed(0)} s`);
      if (v > 62 && !a.flash) out.add(`${a.id} is too fast at ${t.toFixed(0)} s`);
      const [rear, front] = a.side ? [-HALF[a.kind], HALF[a.kind]] : LENGTH[a.kind].map((q) => q * a.dir).sort((m, n) => m - n);
      const half = a.side ? LENGTH[a.kind][1] : HALF[a.kind];
      const along = Math.max(as + rear - (s + 1.1), s - 1.1 - (as + front));
      const swing = a.kind === 'truck' && !a.side ? turnOf(a, t) * (s - as) * a.dir : 0;
      const side = Math.abs(a.x(t) + swing - x) - half - 0.4;
      if (apart) {
        // nothing to hit
      } else if (a.crossing) {
        const q = a.swing(t);
        const [dx, ds] = [x - a.x(t), s - as];
        const lengthwise = -a.dir * (dx * Math.sin(q) - ds * Math.cos(q));
        const sideways = Math.abs(dx * Math.cos(q) + ds * Math.sin(q));
        const [from, to] = LENGTH[a.kind];
        if (lengthwise > from - 1 && lengthwise < to + 1 && sideways < HALF[a.kind] + 0.4 && t < ride.hit - (a.last ? 0.2 : 0)) out.add(`${a.id} touches the bike at ${t.toFixed(1)} s, ${(ride.hit - t).toFixed(2)} s before the end`);
      } else if (along < 0 && side < (a.last ? 0 : 0.12) && t < ride.hit - (a.last ? 0.14 : 0)) out.add(`${a.id} touches the bike at ${t.toFixed(1)} s, ${(ride.hit - t).toFixed(2)} s before the end`);
      for (const b of live) {
        if (b === a || a.line !== b.line || ['rock', 'box', 'log', 'ducks'].includes(b.kind) || ['box', 'log'].includes(a.kind) || a.onRails || b.onRails || a.side || b.side || a.crossing || b.crossing || Math.abs(a.x(t) - b.x(t)) > (a.flash || b.flash ? HALF[a.kind] + HALF[b.kind] + 0.1 : 1.9)) continue;
        const p = LENGTH[a.kind].map((q) => as + q * a.dir);
        const q = LENGTH[b.kind].map((w) => b.s(t) + w * b.dir);
        const near = Math.max(Math.min(...p) - Math.max(...q), Math.min(...q) - Math.max(...p));
        if (near < 0.3 && Math.min(Math.abs(as - s), Math.abs(b.s(t) - s)) < 230) out.add(`${a.id} overlaps ${b.id} at ${t.toFixed(0)} s`);
      }
      if (a.shock && seen[a.id] === undefined && visible(ride, a, t)) seen[a.id] = (a.last ? ride.hit : closest(ride, a)) - t;
    }
  }
  // on the bridge and in the loop nobody else is on our own line
  if (ride.join !== null) for (const a of ride.actors) if (!a.line && !a.intro && a.on[0] < ride.busy[0][1] - 8) out.add(`${a.id} is there before we are on the ${ride.ramp ? 'highway' : 'ledge'}`);
  const warn = Math.max(0, ...Object.values(seen));
  ride.warning = warn;
  if (!ride.safe && ['truck-car', 'wrong-lane', 'side-road'].includes(ride.plan.ending) && (warn < 0.35 || warn > 1.25)) out.add(`the last car is visible for ${warn.toFixed(2)} s`);
  return [...out];
}
/** The second in which an oncoming vehicle is beside the bike. */
const closest = (ride, a) => {
  let t = a.on[0];
  while (t < a.on[1] && a.s(t) - ride.bikeS(t) > 4.1) t += 1 / 30;
  return t;
};
/** Can the rider see the actor, or does a truck hide it? */
export function visible(ride, a, t) {
  const s = ride.bikeS(t);
  const ds = a.s(t) - (a.side ? 0 : 2.2) - s;
  if (ds < 0) return true;
  const eye = ride.roadX(s) + ride.bikeX(t);
  const half = a.side ? LENGTH[a.kind][1] : HALF[a.kind];
  const target = ride.roadX(s + ds) + a.x(t);
  for (const edge of [-half, half]) {
    const goal = target + edge;
    // the wall along the road hides the side road
    if (a.side && ride.sideRoad !== null && goal > WALL.x + 0.2) {
      const cross = s + (ds * (ride.roadX(s) + WALL.x - eye)) / (goal - eye);
      if (cross < ride.sideRoad - WALL.gap) continue;
    }
    const hidden = ride.actors.some((b) => {
      if (b === a || b.kind !== 'truck' || t < b.on[0] || t > b.on[1]) return false;
      return [0, 0.5, 1].some((f) => {
        const d = b.s(t) + b.dir * 11.6 * f - s;
        if (d < 0.5 || d > ds - 0.2) return false;
        const line = eye + ((goal - eye) * d) / ds;
        return Math.abs(line - (ride.roadX(s + d) + b.x(t))) < 1.25;
      });
    });
    if (!hidden) return true;
  }
  return false;
}
