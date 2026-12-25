/**
 * Story sound effects (Smart Power Grid), synthesized here from sine tones and noise, so they are original and
 * copyright-free: a laughing crowd (small / big), a dog, a cat, the black hole pulling everybody in and letting
 * them out again. They are `cue` sounds, numbered after the music bars (see sounds.ts).
 */
import { Rng } from '../../utils/random';

/** first cue variant of the story effects (right after the music bars) */
export const SFX_BASE = 19;
export const SFX = {
  laugh: SFX_BASE,
  bigLaugh: SFX_BASE + 1,
  dog: SFX_BASE + 2,
  cat: SFX_BASE + 3,
  blackHole: SFX_BASE + 4,
  release: SFX_BASE + 5,
  awfulSong: SFX_BASE + 6,
  hello: SFX_BASE + 7,
  wail: SFX_BASE + 8,
  glass: SFX_BASE + 9,
} as const;
export const SFX_COUNT = 10;
/** the terrible song repeats after this long */
export const AWFUL_SECONDS = 4.8;
/** seconds a crowd laugh lasts */
export const LAUGH_SECONDS = 1.7;

const TAU = Math.PI * 2;
const bump = (x: number, at: number, width: number) => Math.exp(-(((x - at) / width) ** 2));

/** a voiced sound: harmonics of a gliding pitch, shaped by two moving formants (a mouth) */
function voice(
  out: Float32Array,
  sr: number,
  start: number,
  dur: number,
  amp: number,
  pitch: (u: number) => number,
  mouth: (u: number) => [number, number],
  env: (u: number) => number,
  harmonics = 14,
): void {
  const s0 = Math.floor(start * sr);
  const n = Math.min(out.length - s0, Math.floor(dur * sr));
  let ph = 0;
  const gain = new Float32Array(harmonics + 1);
  for (let i = 0; i < n; i++) {
    const u = i / Math.max(1, n);
    const f = pitch(u);
    ph += f / sr;
    // the mouth moves slowly: its shape is refreshed every 64 samples
    if (i % 64 === 0) {
      const [f1, f2] = mouth(u);
      for (let k = 1; k <= harmonics; k++) gain[k] = k * f > sr * 0.45 ? 0 : (0.12 / k + bump(k * f, f1, 230) + 0.55 * bump(k * f, f2, 330)) / Math.sqrt(k);
    }
    let v = 0;
    for (let k = 1; k <= harmonics; k++) if (gain[k] > 0.002) v += gain[k] * Math.sin(TAU * k * ph);
    out[s0 + i] += amp * env(u) * v;
  }
}

/** breath: band-limited noise under a voice */
function breath(out: Float32Array, sr: number, start: number, dur: number, amp: number, cutoff: number, rng: Rng, env: (u: number) => number): void {
  const s0 = Math.floor(start * sr);
  const n = Math.min(out.length - s0, Math.floor(dur * sr));
  const a = 1 - Math.exp((-TAU * cutoff) / sr);
  let lo = 0;
  let slow = 0;
  for (let i = 0; i < n; i++) {
    lo += a * (rng.next() * 2 - 1 - lo);
    slow += a * 0.15 * (lo - slow);
    out[s0 + i] += amp * (lo - slow) * env(i / Math.max(1, n));
  }
}

function normalize(out: Float32Array, sr: number, peak: number): Float32Array {
  let m = 0;
  for (const v of out) m = Math.max(m, Math.abs(v));
  const k = m > 0 ? peak / m : 0;
  // a short fade at the end, so nothing clicks
  const tail = Math.floor(sr * 0.04);
  for (let i = 0; i < out.length; i++) out[i] *= k * Math.min(1, (out.length - i) / tail);
  return out;
}

/** many people going "ha ha ha", everybody at their own pitch and pace, running out of breath */
function crowd(sr: number, people: number, seconds: number, seed: number): Float32Array {
  const out = new Float32Array(Math.floor(sr * seconds));
  const rng = new Rng(seed);
  for (let p = 0; p < people; p++) {
    const high = rng.next() < 0.5;
    const f0 = high ? 230 + rng.next() * 150 : 115 + rng.next() * 75;
    const rate = 4.6 + rng.next() * 1.8;
    const amp = 0.5 + rng.next() * 0.5;
    const f1 = 680 + rng.next() * 220;
    const f2 = 1150 + rng.next() * 350;
    let t = rng.next() * 0.28;
    for (let k = 0; t < seconds - 0.16; k++) {
      const len = (0.62 + rng.next() * 0.12) / rate;
      const loud = amp * Math.min(1, 0.6 + k * 0.25) * Math.max(0, 1 - t / seconds) ** 0.8;
      const f = f0 * (1.18 - 0.035 * k) * (0.97 + rng.next() * 0.06);
      voice(
        out,
        sr,
        t,
        len,
        loud,
        (u) => f * (1.08 - 0.2 * u),
        () => [f1, f2],
        (u) => Math.min(1, u / 0.12) * (1 - u) ** 1.2,
        high ? 8 : 12,
      );
      breath(out, sr, t, len * 0.5, loud * 0.5, 3200, rng, (u) => (1 - u) ** 2);
      t += 1 / rate;
    }
  }
  return out;
}

function dog(sr: number): Float32Array {
  const out = new Float32Array(Math.floor(sr * 0.75));
  const rng = new Rng(4711);
  for (const [at, pitch, amp] of [
    [0, 1, 1],
    [0.3, 1.08, 0.85],
  ] as const) {
    const env = (u: number) => Math.min(1, u / 0.06) * (1 - u) ** 1.5;
    voice(
      out,
      sr,
      at,
      0.21,
      amp,
      (u) => pitch * (250 + 330 * Math.sin(Math.PI * Math.min(1, u * 1.5)) * (1 - 0.6 * u)),
      (u) => [620 + 420 * Math.sin(Math.PI * u), 1500],
      env,
      16,
    );
    breath(out, sr, at, 0.17, amp * 1.6, 2100, rng, env);
  }
  return out;
}

function cat(sr: number): Float32Array {
  const out = new Float32Array(Math.floor(sr * 0.95));
  const env = (u: number) => Math.min(1, u / 0.12) * Math.min(1, (1 - u) / 0.45);
  // "mee-ow": the pitch rises and falls while the mouth opens and closes
  voice(
    out,
    sr,
    0,
    0.88,
    1,
    (u) => (470 + 300 * Math.sin(Math.PI * Math.min(1, u * 1.15)) - 90 * u) * (1 + 0.012 * Math.sin(u * 38)),
    (u) => [520 + 620 * Math.sin(Math.PI * u), 2500 - 1500 * u],
    env,
    10,
  );
  return out;
}

/** a deep swirl that rises until everybody is swallowed (2.5 s) */
function blackHole(sr: number): Float32Array {
  const out = new Float32Array(Math.floor(sr * 2.5));
  const rng = new Rng(9090);
  let ph = 0;
  let lo = 0;
  let band = 0;
  for (let i = 0; i < out.length; i++) {
    const u = i / out.length;
    const env = Math.min(1, u / 0.25) * Math.min(1, (1 - u) / 0.08);
    const wobble = 1 + 0.35 * Math.sin(TAU * (2 + 5 * u) * (i / sr));
    ph += (TAU * (42 + 70 * u * u)) / sr;
    const cut = 1 - Math.exp((-TAU * (180 + 2300 * u ** 2.2)) / sr);
    lo += cut * (rng.next() * 2 - 1 - lo);
    band += cut * 0.25 * (lo - band);
    out[i] = env * (0.55 * Math.sin(ph) + 0.18 * Math.sin(2 * ph) + 1.5 * (lo - band) * wobble * (0.35 + 0.65 * u));
  }
  return out;
}

/** the way out: a burst of air and a rising pop */
function release(sr: number): Float32Array {
  const out = new Float32Array(Math.floor(sr * 0.9));
  const rng = new Rng(3030);
  breath(out, sr, 0, 0.8, 2, 2600, rng, (u) => Math.min(1, u / 0.05) * (1 - u) ** 2);
  let ph = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    ph += (TAU * (90 + 420 * Math.min(1, t / 0.25))) / sr;
    out[i] += 0.6 * Math.sin(ph) * Math.min(1, t / 0.01) * Math.exp(-t / 0.14);
  }
  return out;
}

/**
 * Two bars of an original march, played as badly as possible: a tuba that is late, an accordion a quarter-tone too
 * high and full of wobble, a trumpet that misses its last note, and a cowbell nobody asked for.
 */
function awfulSong(sr: number): Float32Array {
  const out = new Float32Array(Math.floor(sr * AWFUL_SECONDS));
  const rng = new Rng(666);
  const beat = AWFUL_SECONDS / 16;
  const hz = (n: number) => 440 * 2 ** ((n - 69) / 12);
  const note = (at: number, dur: number, f: number, amp: number, partials: readonly number[], wobble: number, bend = 0) => {
    const s0 = Math.floor(at * sr);
    const n = Math.min(out.length - s0, Math.floor(dur * sr));
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const u = i / Math.max(1, n);
      const t = i / sr;
      ph += (f * (1 + wobble * Math.sin(TAU * 6.5 * t) + bend * u * u)) / sr;
      const env = Math.min(1, t / 0.018) * Math.min(1, (1 - u) / 0.18);
      let v = 0;
      for (let k = 0; k < partials.length; k++) v += partials[k] * Math.sin(TAU * (k + 1) * ph);
      out[s0 + i] += amp * env * v;
    }
  };
  // oom-pah, the tuba always a little late and once completely wrong
  [36, 43, 36, 43, 41, 36, 44, 43].forEach((n, k) => {
    note(k * 2 * beat + (k % 3 ? 0.035 : 0), beat * 1.1, hz(n), 0.9, [1, 0.7, 0.45, 0.25, 0.12], 0.006);
    for (const c of [60, 64, 67]) note((k * 2 + 1) * beat, beat * 0.55, hz(c) * 1.028, 0.17, [1, 0.6, 0.7, 0.4, 0.3, 0.2], 0.012);
  });
  // the melody: proud, loud, and off
  const tune: Array<[number, number, number]> = [
    [0, 1.5, 72],
    [1.5, 0.5, 74],
    [2, 1, 76],
    [3, 1, 72],
    [4, 1.5, 79],
    [5.5, 0.5, 78],
    [6, 2, 76],
    [8, 1.5, 77],
    [9.5, 0.5, 76],
    [10, 1, 73],
    [11, 1, 71],
    [12, 3.4, 73],
  ];
  tune.forEach(([b, d, n], k) =>
    note(b * beat + 0.01, d * beat * 0.92, hz(n) * (1 + (rng.next() - 0.35) * 0.035), 0.42, [1, 0.8, 0.75, 0.55, 0.4, 0.3, 0.2], 0.014, k === tune.length - 1 ? -0.16 : 0),
  );
  for (const b of [3.5, 7.5, 8, 11.5, 15, 15.5]) {
    note(b * beat, 0.11, 562, 0.4, [1, 0, 0.3], 0);
    note(b * beat, 0.11, 845, 0.35, [1, 0, 0.2], 0);
  }
  return out;
}

/** a very small somebody says something: four quick squeaky syllables */
function hello(sr: number): Float32Array {
  const out = new Float32Array(Math.floor(sr * 0.95));
  [
    [0.02, 0.17, 520, 640],
    [0.21, 0.24, 700, 560],
    [0.49, 0.14, 540, 600],
    [0.66, 0.24, 760, 480],
  ].forEach(([at, dur, f0, f1], k) =>
    voice(
      out,
      sr,
      at,
      dur,
      0.5,
      (u) => f0 + (f1 - f0) * u + 14 * Math.sin(u * 40),
      (u) => (k % 2 ? [700 - 250 * u, 1300 - 300 * u] : [500 + 300 * u, 1900 - 200 * u]),
      (u) => Math.min(1, u * 9, (1 - u) * 5),
      9,
    ),
  );
  return out;
}

/** somebody who should not sing sings one line, with all their heart: a birthday song (the tune is in the public domain), none of the notes right */
function wail(sr: number): Float32Array {
  const out = new Float32Array(Math.floor(sr * 2.9));
  const sung: Array<[at: number, dur: number, from: number, to: number, mouth: [number, number]]> = [
    [0.02, 0.2, 255, 262, [700, 1250]],
    [0.24, 0.2, 262, 250, [350, 2100]],
    [0.48, 0.45, 330, 300, [480, 1300]],
    [0.96, 0.42, 262, 232, [550, 1900]],
    [1.42, 0.3, 395, 362, [350, 850]],
    [1.76, 1.1, 372, 338, [320, 2200]],
  ];
  for (const [at, dur, f0, f1, mouth] of sung)
    voice(
      out,
      sr,
      at,
      dur,
      0.5,
      // slides into every note, shakes, and cracks near the end of a long one
      (u) => (f0 + (f1 - f0) * u) * (1 - 0.14 * Math.exp(-u * 9)) * (1 + 0.03 * Math.sin(u * dur * TAU * 6.2)) * (dur > 0.5 && u > 0.62 && u < 0.74 ? 1.48 : 1),
      () => mouth,
      (u) => Math.min(1, u * 12, (1 - u) * 7),
      18,
    );
  return out;
}

/** a pane of glass gives up: a crack, then falling splinters */
function glass(sr: number): Float32Array {
  const out = new Float32Array(Math.floor(sr * 0.9));
  const rng = new Rng(4242);
  for (let i = 0; i < sr * 0.05; i++) out[i] += (rng.next() * 2 - 1) * Math.exp(-i / (sr * 0.012));
  for (let k = 0; k < 26; k++) {
    const at = Math.floor(sr * (0.01 + 0.5 * rng.next() ** 1.7));
    const f = 2300 + rng.next() * 5200;
    const len = 0.02 + rng.next() * 0.07;
    const amp = 0.34 * (1 - at / (sr * 0.7));
    for (let i = 0; i < sr * len * 5 && at + i < out.length; i++) out[at + i] += amp * Math.exp(-i / (sr * len)) * Math.sin((TAU * f * i) / sr);
  }
  return out;
}

/** effect k (0 … SFX_COUNT − 1) */
export function synthSfx(sr: number, k: number): Float32Array {
  switch (k) {
    case 0:
      return normalize(crowd(sr, 9, LAUGH_SECONDS, 101), sr, 0.42);
    case 1:
      return normalize(crowd(sr, 20, LAUGH_SECONDS + 0.4, 202), sr, 0.55);
    case 2:
      return normalize(dog(sr), sr, 0.6);
    case 3:
      return normalize(cat(sr), sr, 0.42);
    case 4:
      return normalize(blackHole(sr), sr, 0.6);
    case 6:
      return normalize(awfulSong(sr), sr, 0.5);
    case 7:
      return normalize(hello(sr), sr, 0.45);
    case 8:
      return normalize(wail(sr), sr, 0.6);
    case 9:
      return normalize(glass(sr), sr, 0.5);
    default:
      return normalize(release(sr), sr, 0.55);
  }
}
