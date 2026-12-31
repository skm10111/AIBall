// Builds the sound track of a ride: engine, wind, weather, events, the hit and the music.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ffmpeg } from './computer.mjs';
import { GO, MENU, curve, makeRide, random } from '../src/story.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const musicFolder = path.join(root, 'music');
const SR = 48000;
const db = (x) => 10 ** (x / 20);
/**
 * How loud everything is: sounds/mix.json, the only place for these values. The user chose them; change them only when the user asks.
 * The engine leads, wind and weather lie around it, and the music is behind the engine but always heard.
 * wind, music: dB as the ear hears it (see `heard`). Above its value more wind adds only a fifth; below it, wind is lifted a little.
 */
const MIX = JSON.parse(fs.readFileSync(path.join(root, 'sounds/mix.json'), 'utf8'));
for (const v of [MIX.engine, MIX.wind, MIX.music]) if (!Number.isFinite(v)) throw new Error('sounds/mix.json: engine, wind and music must be numbers.');
/** Calm songs that have a wilder version of the same tune, used for the last scene. */
const TWINS = { '01-road-1-chill.mp3': '02-road-1-fight.mp3', '03-cliff-road-chill.mp3': '04-cliff-road-fight.mp3' };
export const songs = () => fs.readdirSync(musicFolder).filter((f) => /\.(mp3|wav|ogg|m4a|flac)$/i.test(f) && !f.startsWith('song-samples')).sort();

const decode = (file, filter = 'anull') => {
  const b = execFileSync(ffmpeg, ['-v', 'error', '-i', file, '-af', filter, '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1e9 });
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
};
const clips = new Map();
const clip = (name, filter) => {
  const key = `${name}|${filter}`;
  if (!clips.has(key)) {
    const chosen = fs.readdirSync(path.join(root, 'sounds')).find((f) => f.startsWith(name) && f.endsWith('.wav'));
    clips.set(key, decode(chosen ? path.join(root, 'sounds', chosen) : path.join(root, 'sounds/source', `${name}.flac`), filter));
  }
  return clips.get(key);
};
/** How loud the ear hears it, in dB, ten times a second, each over `seconds`. The ear hardly hears deep tones. */
const heard = (b, seconds) => {
  const step = SR / 10;
  const keep = Math.exp((-2 * Math.PI * 500) / SR);
  const sums = [0];
  let [x, y, sum] = [0, 0, 0];
  for (let i = 0; i < b.length; i++) {
    y = keep * (y + b[i] - x);
    x = b[i];
    sum += y * y;
    if ((i + 1) % step === 0) sums.push(sum);
  }
  const half = Math.round(seconds * 5);
  return sums.map((_, i) => {
    const [from, to] = [Math.max(0, i - half), Math.min(sums.length - 1, i + half)];
    return 10 * Math.log10((sums[to] - sums[from]) / (Math.max(1, to - from) * step) + 1e-12);
  });
};
/** Changes the loudness in place. `change` gets the dB of a moment and returns how many dB to add. */
const even = (b, seconds, change) => {
  const k = heard(b, seconds).map((v) => db(change(v)));
  for (let i = 0; i < b.length; i++) {
    const p = (i / SR) * 10;
    const n = Math.min(k.length - 1, Math.floor(p));
    b[i] *= k[n] + ((k[n + 1] ?? k[n]) - k[n]) * (p - n);
  }
  return b;
};
/** Loudest third of a second, in dB. */
const loudest = (b) => {
  const w = Math.min(b.length, Math.round(SR * 0.3));
  let sum = 0;
  let max = 0;
  for (let i = 0; i < b.length; i++) {
    sum += b[i] ** 2 - (i >= w ? b[i - w] ** 2 : 0);
    if (sum > max) max = sum;
  }
  return 10 * Math.log10(max / w + 1e-12);
};

// from, length: the used part of the recording. level: how loud its loudest moment is (dB), or gain: change of its own level.
const CUES = {
  'horn-pass': { clip: 'horn-3', gain: -2, out: 0.3 },
  beep: { clip: 'horn-1', gain: 0 },
  'horn-front': { clip: 'horn-2', gain: -3, from: 0.05, rate: 1.12, rise: 4, untilHit: true },
  'van-pass': { clip: 'van', from: 9.6, length: 6.4, gain: -4, in: 0.8, out: 1.2 },
  'car-pass': { clip: 'car-pass', from: 2.6, length: 6.6, gain: -2, in: 0.6, out: 1 },
  'car-fast': { clip: 'car-fast', from: 8, length: 6, level: -17, in: 0.8, out: 1.5 },
  'truck-pass': { clip: 'truck', from: 28, length: 5, level: -16, in: 2, out: 2 },
  'truck-near': { clip: 'truck', from: 26, gain: -2, in: 2, out: 0.3 },
  tractor: { clip: 'truck', from: 26, rate: 0.72, gain: -5, in: 2.5, out: 1.8 },
  'skid-short': { clip: 'skid-short', from: 18, length: 1.5, gain: -3, in: 0.03, out: 0.25 },
  'skid-long': { clip: 'skid-long', from: 3.4, level: -18, in: 0.06, out: 0.12 },
  'side-swipe': { clip: 'side-swipe', from: 0, length: 4, level: -19, untilHit: true },
  gallop: { clip: 'gallop', from: 8.6, length: 1.6, level: -17, in: 0.15, out: 0.2, untilHit: true },
  moo: { clip: 'cows', from: 11.4, length: 2.2, level: -14, in: 0.2, out: 0.5, untilHit: true },
  'moo-2': { clip: 'cows', from: 5.4, length: 2.4, level: -15, in: 0.25, out: 0.6 },
  'moo-far': { clip: 'cows', from: 2.9, length: 4.7, level: -21, in: 0.8, out: 1.2 },
  bark: { clip: 'dog-bark', from: 0.95, length: 3, level: -15, out: 0.2 },
  'bark-far': { clip: 'dog-bark', from: 3.7, length: 3.4, level: -24, in: 0.1, out: 0.5 },
  'dog-angry': { clip: 'dog-angry', from: 6.4, length: 3.4, level: -14, in: 0.1, out: 0.3, untilHit: true },
  rockfall: { clip: 'collapse', from: 1, length: 4, level: -18, in: 0.5, untilHit: true },
  stones: { clip: 'stones', from: 2.4, length: 3, level: -17, untilHit: true },
  gust: { clip: 'wind-gusty', from: 6, length: 3, level: -18, in: 0.35, out: 1.4 },
  bumps: { clip: 'hit-3', bumps: true, level: -21 },
  'lamp-off': { clip: 'hit-3', from: 0, length: 0.14, level: -20, rate: 1.7, out: 0.1 },
  steps: { clip: 'gallop', from: 8.6, length: 2.6, level: -30, rate: 0.55, in: 0.3, out: 0.8 },
  sparks: { clip: 'sparks', from: 0.5, level: -19, in: 0.04, untilHit: true },
  thump: { clip: 'hit-3', from: 0, length: 0.6, level: -15, rate: 0.7, out: 0.3 },
  clank: { clip: 'hit-3', from: 0, length: 0.45, level: -13, rate: 1.35, out: 0.3 },
  'thunder-near': { clip: 'thunder-near', from: 0, length: 9, level: -15, in: 0.03, out: 4 },
  'thunder-roll': { clip: 'thunder-roll', from: 0, length: 10, level: -17, in: 0.1, out: 4 },
  'thunder-far': { clip: 'thunder-far', from: 0, length: 9, level: -19, in: 0.3, out: 4 },
};
const AMBIENT = {
  rain: [['rain', -25]],
  storm: [['rain', -22], ['wind-gusty', -27]],
  snow: [['wind-snow', -26]],
  wind: [['wind-gusty', -23]],
  clear: [],
};

/** Writes the sound track of the plan to `out` and returns its peak and loudness. */
export function makeSound(plan, out) {
  const ride = makeRide(plan);
  const { hit, end } = ride;
  const rnd = random(plan.seed + 1);
  const N = Math.round(end * SR);
  const bus = () => new Float32Array(N);
  const [eng, fx, echo, air, music, blow] = [bus(), bus(), bus(), bus(), bus(), bus()]; // blow: the hit itself
  const at = (b, p) => {
    const i = Math.floor(p);
    const f = p - i;
    return i < 0 || i + 1 >= b.length ? 0 : b[i] * (1 - f) + b[i + 1] * f;
  };
  const add = (o, from, to, fn) => {
    for (let i = Math.max(0, Math.round(from * SR)); i < Math.min(N, Math.round(to * SR)); i++) o[i] += fn(i / SR);
  };
  const looper = (b, from, length, cross) => (p) => {
    const L = length * SR;
    const X = cross * SR;
    const x = p % L;
    const v = at(b, from * SR + x);
    if (p < L || x >= X) return v;
    const k = ((x / X) * Math.PI) / 2;
    return v * Math.sin(k) + at(b, from * SR + L + x) * Math.cos(k);
  };
  /** Slow values are worked out 100 times a second and joined with lines. */
  const slow = (fn) => {
    const v = Float32Array.from({ length: Math.ceil(end * 100) + 2 }, (_, i) => fn(i / 100));
    return (t) => at(v, t * 100);
  };

  // --- engine: its note follows the speed, and rises when it pulls ---
  const cruise = ride.place.cruise;
  const pull = slow((t) => {
    const a = (ride.speedKmh(Math.min(hit, t + 0.15)) - ride.speedKmh(t - 0.15)) / 3.6 / 0.3;
    return Math.max(-1, Math.min(1, a / 4));
  });
  const flying = ride.engineCut ?? 1e9;
  const rate = slow((t) => {
    if (ride.flying(t)) return 1.45; // the wheel turns freely in a jump
    if (t > flying) return 1.18 + 0.2 * Math.min(1, (t - flying) / 0.4);
    const gear = t < GO + 2.6 && !ride.running ? 0.55 : 0;
    return Math.max(0.68, 0.7 + (0.3 + gear) * Math.min(1.35, ride.speedKmh(t) / cruise) + 0.13 * pull(t));
  });
  const shift = ride.running ? () => 1 : curve([[GO + 2.4, 1], [GO + 2.55, 0.45], [GO + 2.8, 1]]);
  const gain = slow((t) => shift(t) * (pull(t) < -0.25 ? Math.max(0.32, 1 + pull(t) * 1.3) : 1 + 0.25 * Math.max(0, pull(t))) * (ride.fade && t > ride.fade[1] - 0.4 ? Math.max(0, 1 - (t - ride.fade[1] + 0.4) / 0.9) : 1));
  const [e1, e2] = [clip('engine-1', 'lowpass=f=1400'), clip('engine-2')];
  const loop = looper(clip('engine-3', plan.song ? MIX.room.engine : undefined), 0.4, 11, 0.5);
  // in the intros the bike already rides
  const from = ride.running ? 0 : GO;
  const first = curve([[0, 1], [GO + 0.4, 1], [GO + 1.8, 0]]);
  const second = ride.running ? () => 1 : curve([[GO + 0.4, 0], [GO + 1.6, 1]]);
  // the recording is quiet at first; the engine must be there at once
  if (!ride.running) add(eng, 0, GO + 1.8, (t) => at(e2, (t + 0.4) * SR) * first(t) * db(-1));
  let p = 0;
  const stop = ride.safe ? end : hit;
  add(eng, ride.running ? 0 : GO + 0.4, stop, (t) => {
    p += rate(t) * (1 + 0.012 * Math.sin(t * 2.1) + 0.008 * Math.sin(t * 5.3));
    return loop(p) * gain(t) * second(t) * db(MIX.engine);
  });

  // --- wind of the ride, and the weather; both are quiet in the tunnel ---
  const inside = slow((t) => {
    const s = ride.bikeS(Math.min(t, hit));
    // for a moment also under a bridge
    const bridge = ride.over?.s ?? ride.ramp?.bridge;
    if (bridge && Math.abs(s - bridge) < 12) return 0.75 * Math.max(0, Math.min(1, (8.5 - Math.abs(s - bridge)) / 4));
    if (!ride.tunnel) return 0;
    return Math.max(0, Math.min(1, (s - ride.tunnel.from) / 6 + 0.5, (ride.tunnel.to - s) / 6 + 0.5));
  });
  const wind = looper(clip('wind-ride', `highpass=f=120${plan.song ? `,${MIX.room.wind}` : ''}`), 0.5, 11.5, 0.8);
  let wp = 0;
  add(air, from, stop, (t) => {
    wp++;
    const v = ride.speedKmh(t) / 88;
    return wind(wp) * 0.72 * v * v * (1 - 0.65 * inside(t)) * (1 + 0.7 * Math.abs(ride.gust(t))) * (t > flying ? 1.8 : 1);
  });
  const beds = [...AMBIENT[plan.weather]];
  if (ride.place.land === 'coast') beds.push(['surf', -30]);
  for (const [name, level] of beds) {
    const b = clip(name, `highpass=f=60${plan.song ? `,${MIX.room.wind}` : ''}`);
    const k = db(level - loudest(b));
    const long = Math.min(20, b.length / SR - 2.2);
    const bed = looper(b, 0.5, long, 1.5);
    let q = 0;
    const last = ride.after ? curve([[hit, 1], [hit + 0.05, 0.25], [hit + 1.6, 0.2], [hit + 4, 0.7], [end - 1.5, 0.5], [end - 0.1, 0]]) : ride.safe ? curve([[end - 1.6, 1], [end - 0.1, 0]]) : curve([[hit, 1], [hit + 0.05, 0.4], [plan.tail ? hit + plan.tail * 0.6 : hit + 4.4, 0]]);
    add(air, 0, end, (t) => bed(q++) * k * Math.min(1, t / (ride.running ? 0.05 : 0.6)) * (1 - 0.88 * inside(t)) * last(t));
  }

  // --- the events ---
  const play = (o, name, t0, extra = {}) => {
    const c = CUES[name];
    const b = clip(c.clip);
    const speed = c.rate ?? 1;
    const from = (c.from ?? 0) * SR;
    let length = extra.length ?? c.length ?? (b.length - from) / SR / speed;
    if (c.untilHit) length = Math.min(length, hit - t0);
    if (t0 < hit) length = Math.min(length, hit - t0 + (name.startsWith('thunder') ? 3 : 0));
    if (length <= 0) return;
    const own = c.level === undefined ? c.gain : c.level - loudest(b.subarray(from, from + Math.ceil(length * SR * speed)));
    const k = db(own + (extra.gain ?? 0));
    const [fi, fo] = [c.in ?? 0.02, c.untilHit ? 0.004 : c.out ?? 0.05];
    add(o, t0, t0 + length, (t) => {
      const u = t - t0;
      return at(b, from + u * SR * speed) * k * db((c.rise ?? 0) * u) * Math.min(1, u / fi, Math.max(0, length - u) / fo);
    });
  };
  /** Something fast goes past: louder and higher while it comes, lower when it is gone. */
  const flyby = (m, { speed, rate: note, gain: own = 0 }) => {
    const motor = looper(clip('engine-3'), 0.4, 11, 0.5);
    const air = looper(clip('wind-gusty', 'highpass=f=500'), 1, 8, 0.5);
    const k = db(-7 + own);
    const w = db(-13 + own - loudest(clip('wind-gusty', 'highpass=f=500')));
    let q = m * 9000;
    let n = 0;
    add(fx, m - 2.2, Math.min(hit, m + 3), (t) => {
      const d = speed * (t - m);
      const r = Math.hypot(d, 2.2);
      q += note / (1 + ((speed * d) / r / 343) * 1.6);
      const near = 2.2 / r;
      const ends = Math.min(1, (t - m + 2.2) / 0.4, (m + 3 - t) / 0.8);
      return ends * (motor(q) * k * near ** 0.75 + air(n++) * w * near ** 1.6);
    });
  };
  const tones = (o, from, length, list, level, soft = 0.01) => add(o, from, from + length, (t) => {
    const u = t - from;
    return level * Math.min(1, u / soft, (length - u) / soft) * list.reduce((sum, f) => sum + Math.sin(2 * Math.PI * f * u), 0);
  });
  /** The horn of the train: five notes, each with its overtones. It sinks a little at the end. */
  const trainHorn = (t0, { length, gain: own = 0 }) => add(fx, t0, Math.min(hit, t0 + length), (t) => {
    const u = t - t0;
    const bend = u + 0.004 * Math.sin(u * 5);
    let v = 0;
    for (const f of [311, 370, 415, 494, 622]) for (const [h, a] of [[1, 1], [2, 0.7], [3, 0.45], [4, 0.25], [5, 0.12]]) v += a * Math.sin(2 * Math.PI * f * h * bend + h);
    return v * 0.028 * db(own) * Math.min(1, u / 0.09, (length - u) / 0.12);
  });
  /** Rumble and the beat of the wheels. It goes on for a while when the picture is already black. */
  const trainRun = (t0, { length }) => {
    const deep = clip('truck', 'lowpass=f=420');
    const rumble = looper(deep, 27, 5, 1);
    const k = db(-15 - loudest(deep.subarray(27 * SR, 33 * SR)));
    const loud = curve([[t0, 0], [t0 + 4, 0.16], [t0 + 7, 0.5], [hit, 1], [hit + 1.8, 0.8], [t0 + length, 0]]);
    let n = 0;
    add(fx, t0, t0 + length, (t) => rumble(n++) * k * loud(t));
    const wheel = clip('hit-3', 'lowpass=f=1500');
    const beat = db(-20 - loudest(wheel.subarray(0, 0.15 * SR)));
    for (let u = t0 + 3; u < t0 + length - 0.3; u += 0.62) for (const d of [0, 0.095]) add(fx, u + d, u + d + 0.12, (t) => at(wheel, (t - u - d) * SR * 0.8) * beat * loud(u) * Math.min(1, (u + d + 0.12 - t) / 0.06));
  };
  /** Heavy rain or a storm that comes over the road for a while. */
  const layer = (name, level) => (t0, { length, gain: own = 0 }) => {
    const b = clip(name, 'highpass=f=60');
    const bed = looper(b, 0.5, Math.min(20, b.length / SR - 2.2), 1.5);
    const k = db(level + own - loudest(b));
    let n = 0;
    add(air, t0, Math.min(stop, t0 + length), (t) => bed(n++) * k * Math.min(1, (t - t0) / 1.4, Math.max(0, t0 + length - t) / 1.2) * (1 - 0.88 * inside(t)));
  };
  /** Noise that dies away. soft: 0 is a hard crack, 0.9 is dull. fall: how fast it is gone. */
  const burst = (t0, level, soft, fall, rise = 0.002) => {
    let low = 0;
    add(fx, t0, Math.min(hit, t0 + 6 / fall), (t) => {
      const u = t - t0;
      low += (1 - soft) * (rnd() * 2 - 1 - low);
      return level * low * Math.min(1, u / rise) * Math.exp(-u * fall);
    });
  };
  const speak = (name, t0) => {
    const b = decode(path.join(root, 'hook', `${name}.wav`), 'highpass=f=260,lowpass=f=3800,acompressor=threshold=0.1:ratio=4:attack=3:release=60');
    const k = db(-9.5 - loudest(b));
    add(fx, t0, Math.min(hit, t0 + b.length / SR), (t) => Math.tanh(at(b, (t - t0) * SR) * k * 1.4) / 1.2);
  };
  const made = {
    // the glove on the visor: a soft rub
    wipe: (t, { length }) => {
      let low = 0;
      add(fx, t, Math.min(hit, t + length), (q) => {
        const u = (q - t) / length;
        low += 0.16 * (rnd() * 2 - 1 - low);
        return 0.16 * low * Math.max(0, Math.sin(Math.PI * u)) ** 0.7 * (1 + 0.35 * Math.sin(q * 95));
      });
    },
    flyby,
    // the television asks: the voice of the title out of a small old loudspeaker
    'voice-1': (t) => speak('voice-1', t),
    'voice-2': (t) => speak('voice-2', t),
    // stiff paper: many small cracks, close together
    paper: (t, { gain: own = 0 }) => {
      for (let i = 0; i < 9; i++) burst(t + i * 0.018 + 0.02 * rnd(), 0.34 * db(own) * (1 - i / 12), 0.25, 60);
      burst(t, 0.5 * db(own), 0.7, 22);
    },
    // the small plane: a rough beat that comes and goes
    propeller: (t, { length }) => add(fx, t, Math.min(hit, t + length), (q) => {
      const u = q - t;
      const f = 86 * u + 1.4 * Math.sin(u * 2.2);
      let v = 0;
      for (let h = 1; h < 12; h++) v += Math.sin(2 * Math.PI * h * f + h * h) / h ** 0.8;
      return 0.05 * v * (0.75 + 0.25 * Math.sin(2 * Math.PI * 21 * u)) * Math.min(1, 0.55 + u / 2, (length - u) / 1.6);
    }),
    // many small rotors far above
    drones: (t, { length }) => add(fx, t, Math.min(hit, t + length), (q) => {
      const u = q - t;
      return 0.011 * [410, 433, 446, 471, 822, 869].reduce((sum, f, i) => sum + Math.sin(2 * Math.PI * f * u + 3 * Math.sin(u * (2 + i * 0.7))), 0) * Math.min(1, u / 0.1 + 0.3, (length - u) / 1.8);
    }),
    // the light hits the eyes: a soft high rush
    flash: (t) => (burst(t, 0.4, 0.2, 5, 0.22), tones(fx, t + 0.1, 0.9, [2350, 3140], 0.018, 0.3)),
    downpour: layer('rain', -18),
    'storm-wind': layer('wind-gusty', -17),
    'snow-wind': layer('wind-snow', -17),
    splash: (t, { gain: own = 0 }) => (burst(t, 0.7 * db(own), 0.62, 7, 0.02), burst(t + 0.12, 0.3 * db(own), 0.3, 5, 0.08)),
    crack: (t) => {
      for (const [u, a] of [[0, 0.7], [0.05, 0.35], [0.11, 0.5], [0.24, 0.3], [0.3, 0.6], [0.42, 0.25]]) burst(t + u, a, 0.45, 55);
    },
    reverse: (t) => tones(fx, t, 0.26, [1220], 0.07),
    bell: (t) => add(fx, t, Math.min(hit, t + 0.9), (q) => {
      const u = q - t;
      return 0.09 * [[740, 1, 5], [1480, 0.6, 7], [2210, 0.45, 9], [3120, 0.25, 14]].reduce((sum, [f, a, d]) => sum + a * Math.exp(-u * d) * Math.sin(2 * Math.PI * f * u), 0) * Math.min(1, u / 0.002);
    }),
    // the little hammer runs round in the bell of a bicycle
    'bike-bell': (t) => add(fx, t, Math.min(hit, t + 1), (q) => {
      const u = q - t;
      const strike = (u % 0.052) / 0.052;
      const loud = u < 0.42 ? 0.55 + 0.45 * Math.exp(-strike * 3) : Math.exp(-(u - 0.42) * 7);
      return 0.085 * loud * [[2350, 1], [2391, 0.7], [4720, 0.4], [6900, 0.16]].reduce((sum, [f, a]) => sum + a * Math.sin(2 * Math.PI * f * u), 0) * Math.min(1, u / 0.003, (1 - u) / 0.1);
    }),
    // a voice through a beak: a rough low tone that sinks
    quack: (t, { gain: own = 0 }) => {
      const pitch = 1 + 0.16 * Math.sin(t * 91);
      add(fx, t, Math.min(hit, t + 0.2), (q) => {
        const u = q - t;
        const f = pitch * (330 * u - 260 * u * u);
        let v = 0;
        for (let h = 1; h < 14; h++) v += Math.sin(2 * Math.PI * h * f) * (Math.exp(-(((h * 330 * pitch - 1250) / 420) ** 2)) + 0.55 * Math.exp(-(((h * 330 * pitch - 2500) / 500) ** 2)) + 0.12);
        return 0.075 * db(own) * v * Math.min(1, u / 0.012, (0.2 - u) / 0.07);
      });
    },
    // the small horn of the three-wheeler
    toot: (t) => [0, 0.2].forEach((u) => tones(fx, t + u, 0.13, [622, 740, 1244], 0.06, 0.02)),
    // a goat or a sheep (low): a nasal tone that shakes
    bleat: (t, { gain: own = 0, low = 0 }) => {
      const long = low ? 0.95 : 0.75;
      const base = low ? 235 : 340;
      add(fx, t, Math.min(hit, t + long), (q) => {
        const u = q - t;
        const f = base * (u + 0.0035 * Math.sin(2 * Math.PI * 8.5 * u) - 0.09 * u * u);
        let v = 0;
        for (let h = 1; h < 16; h++) v += Math.sin(2 * Math.PI * h * f) * (Math.exp(-(((h * base - 800) / 320) ** 2)) + 0.7 * Math.exp(-(((h * base - 1900) / 450) ** 2)) + 0.05);
        return 0.06 * db(own) * v * (0.72 + 0.28 * Math.sin(2 * Math.PI * 8.5 * u)) * Math.min(1, u / 0.05, (long - u) / 0.2);
      });
    },
    // a crow: rough and loud, the tone sinks a little
    caw: (t, { gain: own = 0 }) => {
      const pitch = 1 + 0.07 * Math.sin(t * 77);
      add(fx, t, Math.min(hit, t + 0.34), (q) => {
        const u = q - t;
        const f = pitch * (560 * u - 260 * u * u);
        let v = 0;
        for (let h = 1; h < 10; h++) v += Math.sin(2 * Math.PI * h * f + 0.9 * Math.sin(2 * Math.PI * 71 * u)) * (Math.exp(-(((h * 520 * pitch - 1500) / 600) ** 2)) + 0.1);
        return 0.075 * db(own) * v * (0.7 + 0.3 * Math.sin(2 * Math.PI * 71 * u)) * Math.min(1, u / 0.02, (0.34 - u) / 0.12);
      });
    },
    // the horn of the bathtub: air is pressed out, then it goes back in
    // the blades of the oars on the road: a wooden knock, and a short scrape
    oar: (t, { gain: own = 0 }) => {
      tones(fx, t, Math.min(0.07, Math.max(0.001, hit - t)), [205, 332, 540], 0.05 * db(own), 0.004);
      burst(t + 0.02, 0.3 * db(own), 0.75, 11, 0.05);
    },
    // a grand piano that comes past: a small waltz of our own. Every string is a row of overtones that die away, the high ones first
    piano: (t0, { length }) => {
      const near = curve([[t0, 0], [t0 + 1.8, 0.8], [t0 + 2.6, 1], [t0 + 6.4, 1], [t0 + length, 0]]);
      const note = (from, key, level) => {
        const f = 440 * 2 ** ((key - 69) / 12);
        add(fx, from, Math.min(hit, t0 + length, from + 1.7), (t) => {
          const u = t - from;
          let v = 0;
          for (let h = 1; h <= 7; h++) v += (Math.sin(2 * Math.PI * f * h * Math.sqrt(1 + 0.0004 * h * h) * u) / h ** 1.25) * Math.exp(-u * (1.5 + 0.9 * h));
          return 0.13 * level * near(t) * v * Math.min(1, u / 0.003, (1.7 - u) / 0.1);
        });
      };
      const bars = [[48, [64, 67], [76, 79, 84]], [45, [60, 64], [81, 76, 72]], [41, [57, 60], [77, 81, 84]], [43, [59, 65], [83, 79, 74]], [48, [64, 67], [84, 88, 91]], [52, [62, 68], [88, 83, 80]], [45, [60, 64], [81, 84, 88]], [43, [59, 65], [86, 83, 79]], [48, [64, 67], [84, 79, 76]]];
      const beat = 0.55 * (2 / 3);
      bars.forEach(([low, chord, song], b) => {
        const from = t0 + b * 3 * beat;
        note(from, low, 1);
        for (const n of [1, 2]) for (const key of chord) note(from + n * beat, key, 0.45);
        song.forEach((key, n) => (note(from + n * beat, key, 0.85), n === 1 && note(from + 1.5 * beat, key + 2 - (key % 2), 0.45)));
      });
    },
    'rubber-duck': (t) => {
      for (const [from, long, low, high] of [[0, 0.13, 1500, 2300], [0.15, 0.08, 2100, 1700]])
        add(fx, t + from, Math.min(hit, t + from + long), (q) => {
          const u = (q - t - from) / long;
          const f = long * (low * u + ((high - low) * u * u) / 2);
          return 0.09 * [1, 0.5, 0.22].reduce((sum, a, h) => sum + a * Math.sin(2 * Math.PI * (h + 1) * f), 0) * Math.min(1, u / 0.1, (1 - u) / 0.25);
        });
    },
    'train-horn': trainHorn,
    train: trainRun,
    'radar-green': (t) => (tones(fx, t, 0.14, [1047], 0.13), tones(fx, t + 0.15, 0.28, [1568], 0.13, 0.03)),
    'radar-red': (t) => tones(fx, t, 0.11, [620, 930], 0.1),
    shutter: (t) => {
      for (const d of [0, 0.075]) add(fx, t + d, t + d + 0.03, (q) => (rnd() - 0.5) * 0.5 * Math.exp(-(q - t - d) * 160));
    },
  };
  for (const { name, at: t0, ...extra } of ride.cues) {
    if (made[name]) made[name](t0, extra);
    else if (name === 'fuel-beep') add(fx, t0, t0 + 0.24, (t) => (t - t0 < 0.09 || t - t0 > 0.13 ? 0.055 * Math.sin(2 * Math.PI * 1870 * t) * Math.min(1, (t - t0) / 0.006, Math.max(0, t0 + 0.24 - t) / 0.02) : 0));
    else if (CUES[name].bumps) for (let u = 0; u < extra.length; u += 0.16 + 0.3 * rnd()) play(fx, name, t0 + u, { length: 0.3, gain: -7 * rnd() });
    else play(extra.echo ? echo : fx, name, t0, extra);
  }
  // farms beside the road: now and then a far cow or dog while nothing else happens
  if (plan.place === 'countryside' && plan.pauses) {
    const far = random(plan.seed + 7);
    let next = 9 + 8 * far();
    while (next < stop - 7) {
      const busy = ride.marks.find((q) => next + 5 > q.from && next < q.to + 1);
      if (busy) next = busy.to + 1.5;
      else {
        play(fx, far() < 0.6 ? 'moo-far' : 'bark-far', next);
        next += 16 + 12 * far();
      }
    }
  }
  // tunnel echo: short repeating delays
  if (ride.tunnel) {
    const wet = bus();
    for (const [d, back] of [[0.0437, 0.72], [0.0571, 0.7], [0.0683, 0.68], [0.0797, 0.66]]) {
      const n = Math.round(d * SR);
      const line = new Float32Array(N);
      let low = 0;
      const last = Math.min(N, Math.round(stop * SR));
      for (let i = n; i < last; i++) {
        const x = eng[i] * 0.5 * inside(i / SR) + echo[i];
        low += 0.35 * (line[i - n] - low);
        line[i] = x + low * back;
        wet[i] += (line[i] - x) * 0.22;
      }
    }
    for (let i = 0; i < N; i++) fx[i] += wet[i];
  }
  for (let i = 0; i < N; i++) fx[i] += echo[i];

  // a storm at full speed must not cover the engine and the music; gusts are still heard
  even(air, 1.2, (v) => (v > MIX.wind ? 0.8 * (MIX.wind - v) : Math.min(2.5, 0.5 * (MIX.wind - v))));

  // --- the hit, then the dark: dying engine, a long far horn, the last piece, silence ---
  if (!ride.safe) {
    const long = ['rocks', 'off-hill', 'train', 'logs', 'collapse', 'bridge', 'avalanche', 'mudslide', 'crossing'].includes(plan.ending);
    const b = clip(long ? 'hit-2' : 'hit-1');
    const k = long ? db(loudest(clip('hit-1')) + 5 - loudest(b)) : db(6);
    // a short end: the hit is over sooner, and there is no far horn and no dying engine
    const brief = plan.tail && !ride.after;
    const stay = !brief ? (long ? 3 : 2) : ride.menu ? 1.35 : plan.tail - 0.8;
    add(blow, hit, hit + stay, (t) => at(b, (t - hit) * SR) * k * 1.5 * Math.min(1, (hit + stay - t) / 0.6));
    // it happens to us: metal at the ears, a punch in the chest, and then the body on the ground
    const crunch = clip('hit-3');
    const near = db(-3 - loudest(crunch));
    add(blow, hit, hit + 0.9, (t) => at(crunch, (t - hit) * SR * 0.85) * near * Math.min(1, (hit + 0.9 - t) / 0.4));
    const punch = (t0, gain, low, fall) => {
      let p = 0;
      add(blow, t0, t0 + 0.7, (t) => {
        p += (low + 95 * Math.exp(-(t - t0) * 24)) / SR;
        return gain * Math.sin(2 * Math.PI * p) * Math.exp(-(t - t0) * fall) * Math.min(1, (t - t0) / 0.002, (t0 + 0.7 - t) / 0.1);
      });
    };
    punch(hit, 1, 52, 7);
    punch(hit + 0.42, 0.6, 46, 9);
    // rounded off, so that it is dense and loud without a hard crack
    for (let i = Math.round(hit * SR); i < Math.min(N, Math.round((hit + stay) * SR)); i++) blow[i] = 0.84 * Math.tanh(blow[i] * 0.75);
    if (brief) {
      if (ride.menu) {
        // one soft click of the mouse; then the engine comes back, as the video begins again
        for (const [d, a, f] of [[0, 0.3, 2100], [0.075, 0.18, 1500]]) add(fx, hit + MENU.click + d, hit + MENU.click + d + 0.03, (t) => { const u = t - hit - MENU.click - d; return a * (Math.sin(2 * Math.PI * f * u) + 0.6 * Math.sin(2 * Math.PI * f * 2.7 * u)) * Math.exp(-u * 260) * Math.min(1, u / 0.0006); });
        let e = 0;
        add(eng, end - 0.25, end, (t) => { e += rate(0); return loop(e) * db(MIX.engine) * ((t - end + 0.25) / 0.25) ** 2; });
      } else {
        // the last small piece of metal comes to rest
        const piece = clip('hit-3');
        const t0 = end - 0.75;
        add(fx, t0, end, (t) => at(piece, (t - t0) * SR) * db(-6) * Math.min(1, (end - t) / 0.35));
      }
    } else {
      let q = 0.8 * SR;
      const [r, g] = [curve([[hit + 0.7, 1], [hit + 2, 0.85], [hit + 3.7, 0.42]]), curve([[hit + 0.7, 0], [hit + 1.1, 1], [hit + 2.4, 0.8], [hit + 3.8, 0]])];
      add(eng, hit + 0.7, hit + 3.8, (t) => {
        q += r(t);
        return at(e1, q) * g(t) * db(-1);
      });
    }
    if (ride.after) {
      // a high ringing in the ears, and the heart, which becomes slower
      const { from, to } = ride.after;
      const ring = curve([[hit + 0.3, 0], [hit + 0.8, 1], [from + 2, 0.55], [to, 0]]);
      add(fx, hit + 0.3, to, (t) => 0.018 * ring(t) * (Math.sin(2 * Math.PI * 3150 * t) + 0.6 * Math.sin(2 * Math.PI * 3158 * t)));
      for (let t0 = from - 1; t0 < to - 0.4; t0 += 0.78 + 0.04 * (t0 - from)) for (const [d, a] of [[0, 0.34], [0.24, 0.22]]) add(fx, t0 + d, t0 + d + 0.3, (t) => a * Math.sin(2 * Math.PI * (58 - 40 * (t - t0 - d)) * (t - t0 - d)) * Math.exp(-(t - t0 - d) * 13) * Math.min(1, (t - t0 - d) / 0.008));
    } else if (!brief) {
    const horn = clip('horn-2', 'lowpass=f=1800');
    add(fx, hit + 1.4, hit + 4, (t) => at(horn, (t - hit - 1.4) * SR) * db(-7) * Math.min(1, (hit + 4 - t) / 0.3));
    const piece = clip('hit-3');
    add(fx, hit + 3.9, hit + 5, (t) => at(piece, (t - hit - 3.9) * SR) * db(-3) * Math.min(1, (hit + 5 - t) / 0.25));
    }
  }

  // --- music ---
  if (plan.song) {
    const file = path.join(musicFolder, path.basename(plan.song));
    // every song equally loud, and its quiet parts not lost
    const song = (f) => {
      const b = decode(f, MIX.room.music);
      const all = heard(b, 1).filter((v) => v > -60).sort((x, y) => x - y);
      const usual = all[Math.floor(all.length / 2)] ?? MIX.music;
      return even(b, 3, (v) => MIX.music - usual + Math.max(-5, Math.min(7, 0.7 * (usual - v))));
    };
    const main = song(file);
    const quiet = slow((t) => (plan.pauses ? ride.calm.filter(([a]) => a < ride.endingAt) : ride.calm).reduce((k, [a, b]) => Math.min(k, 1 - 0.9 * Math.max(0, Math.min(1, (t - a) / 0.12 + 1, (b - t) / 0.5 + 1))), 1));
    const twin = TWINS[path.basename(plan.song)];
    // in the calm rides the music does not change before the last accident: it would give it away
    const other = !plan.pauses && twin && fs.existsSync(path.join(musicFolder, twin)) ? song(path.join(musicFolder, twin)) : null;
    const turn = ride.endingAt;
    // a long ride needs the song again: its end and its beginning lie over each other for four seconds
    const loopSong = (b) => {
      const X = Math.min(4 * SR, b.length / 4);
      const L = b.length - 2 - X;
      return (x) => {
        const p = x % L;
        if (x < L || p >= X) return at(b, p);
        const k = ((p / X) * Math.PI) / 2;
        return at(b, p) * Math.sin(k) + at(b, L + p) * Math.cos(k);
      };
    };
    const [m1, m2] = [loopSong(main), other && loopSong(other)];
    const rise = curve([...(ride.running ? [[0.3, 0], [2.6, 0.7], [4, 1]] : [[1.5, 0], [4, 0.6], [6, 1]]), [turn, 1], [Math.max(turn + 1, hit - 0.5), ride.safe || plan.pauses ? 1 : 1.3]]);
    const leave = ride.safe ? curve([[end - 2.4, 1], [end - 0.2, 0]]) : () => 1;
    const begin = ride.running ? 0.3 : 1.5;
    add(music, begin, stop, (t) => {
      const change = other ? Math.max(0, Math.min(1, (t - turn) / 0.35)) : 0;
      const a = change < 1 ? m1((t - begin) * SR) * (1 - change) : 0;
      const b = change > 0 ? m2((t - turn) * SR) * change : 0;
      return (a + b) * rise(t) * quiet(t) * leave(t) * (1 - 0.35 * inside(t));
    });
  }

  const mix = bus();
  for (let i = 0; i < N; i++) {
    // everything steps back for a moment just before the hit: that makes it feel harder
    const u = ride.safe ? 1 : (hit - i / SR) / 0.16;
    mix[i] = (eng[i] + fx[i] + air[i] + music[i]) * (u > 0 && u < 1 ? 0.45 + 0.55 * u : 1) + blow[i];
  }
  // the short end must not cut off a sound that is still there. Only the engine of the menu goes on, into the first picture
  if (plan.tail && !ride.safe && !ride.after) for (let i = Math.round(hit * SR); i < N; i++) {
    const left = end - i / SR;
    const k = Math.min(1, left / 0.3);
    mix[i] = ride.menu ? mix[i] * k + eng[i] * (1 - k) : mix[i] * k;
  }
  // a very short fade takes away the click at the end of the ride
  const temp = `${out}.f32`;
  fs.writeFileSync(temp, Buffer.from(mix.buffer));
  execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(SR), '-ac', '1', '-i', temp, '-af', 'volume=0.5dB,alimiter=limit=0.87:level=false:attack=2:release=80', '-c:a', 'flac', '-sample_fmt', 's16', out]);
  fs.unlinkSync(temp);
  const parts = { eng, fx, air, music, blow };
  const level = (b, a, z) => {
    let sum = 0;
    for (let i = Math.round(a * SR); i < Math.round(z * SR); i++) sum += b[i] ** 2;
    return Math.round(10 * Math.log10(sum / ((z - a) * SR) + 1e-9));
  };
  return { hit, end, parts, levels: Object.fromEntries(Object.entries(parts).map(([k, b]) => [k, { ride: level(b, 9, hit - 1), lastSecond: level(b, hit - 1, hit), hit: level(b, hit, Math.min(end, hit + 0.4)), lastPart: level(b, end - 1.2, end) }])), info: spawnSync(ffmpeg, ['-hide_banner', '-nostats', '-i', out, '-af', 'ebur128,volumedetect', '-f', 'null', '-'], { encoding: 'utf8' }).stderr };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [planFile, out] = process.argv.slice(2);
  const r = makeSound(JSON.parse(fs.readFileSync(planFile, 'utf8')), out);
  const loud = [...r.info.matchAll(/t:\s*([\d.]+).*? M:\s*(-?[\d.]+)/g)].map((x) => [+x[1], +x[2]]);
  const max = (a, b) => Math.max(...loud.filter(([t]) => t >= a && t <= b).map((x) => x[1]));
  console.log(path.basename(planFile), 'peak', r.info.match(/max_volume: (.*)/)?.[1], '| loudest in the ride', max(5, r.hit - 0.1), '| at the hit', max(r.hit, r.hit + 0.6), '| last second', max(r.end - 0.8, r.end));
  if (process.argv.includes('-v')) console.log(JSON.stringify(r.levels));
}
