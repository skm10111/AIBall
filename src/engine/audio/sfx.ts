/**
 * Story sound effects (Smart Power Grid), synthesized here from sine tones and noise, so they are original and
 * copyright-free: a laughing crowd (small / big), a dog, a cat, the black hole pulling everybody in and letting
 * them out again. They are `cue` sounds, numbered after the music bars (see sounds.ts).
 */
import { Rng } from '../../utils/random';

/** first cue variant of the story effects (right after the music bars) */
export const SFX_BASE = 19;
export const SFX = { laugh: SFX_BASE, bigLaugh: SFX_BASE + 1, dog: SFX_BASE + 2, cat: SFX_BASE + 3, blackHole: SFX_BASE + 4, release: SFX_BASE + 5 } as const;
export const SFX_COUNT = 6;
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
    default:
      return normalize(release(sr), sr, 0.55);
  }
}
