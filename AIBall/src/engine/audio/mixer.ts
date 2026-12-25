import type { AudioSettings } from '../../types/settings';
import type { SoundEvent } from '../../types/simulation';
import { isMusic, soundBuffer } from './sounds';
import { soundEnabled } from './throttle';

export const AUDIO_SAMPLE_RATE = 48000;

export function eventGain(ev: SoundEvent, a: AudioSettings): number {
  if (a.muted || !soundEnabled(ev, a)) return 0;
  if (ev.type === 'collision') {
    // soft dynamics: hard hits are louder, but never much louder than gentle taps
    return a.masterVolume * a.collisionVolume * (0.3 + 0.55 * Math.sqrt(Math.max(0, ev.intensity)));
  }
  return a.masterVolume * a.effectsVolume * ev.intensity;
}

/** Stereo position −1 … 1 of an event: bounces spread across the field, show cues stay centred. */
export function eventPan(ev: SoundEvent): number {
  if (ev.type === 'cue' || ev.type === 'win' || ev.type === 'checkpoint' || ev.type === 'type') return 0;
  const x = (Math.abs(ev.variant) * 0.6180339887 + (ev.type === 'collision' ? 0 : 0.37)) % 1;
  return (x * 2 - 1) * (ev.type === 'collision' ? 0.55 : 0.3);
}

/**
 * Mix simulation sound events into a mono float buffer at exact sample positions
 * (sample = round(event.time * sampleRate)), then apply a peak limiter so dense
 * collisions never clip.
 */
export function mixEvents(events: SoundEvent[], durationSec: number, audio: AudioSettings, sampleRate = AUDIO_SAMPLE_RATE): Float32Array {
  const total = Math.max(1, Math.round(durationSec * sampleRate));
  const out = new Float32Array(total);
  for (const ev of events) {
    const g = eventGain(ev, audio);
    if (g <= 0) continue;
    const buf = soundBuffer(ev.type, ev.variant, sampleRate, ev.material ?? 0);
    const start = Math.round(ev.time * sampleRate);
    if (start >= total) continue;
    const n = Math.min(buf.length, total - start);
    for (let i = 0; i < n; i++) out[start + i] += buf[i] * g;
  }
  if (audio.autoBalance) balance(out, sampleRate);
  limit(out, sampleRate);
  return out;
}

/** Target RMS of the active parts of the effects mix (≈ −20 dBFS: relaxed, not shouty). */
const TARGET_RMS = 0.1;

/**
 * Automatic balancing: measures the RMS over 50 ms windows that contain sound and applies one gain so
 * that busy and quiet simulations end up at a similar loudness (gain limited to 0.35 … 2.5).
 */
export function balance(buf: Float32Array, sampleRate: number): number {
  const win = Math.max(1, Math.round(0.05 * sampleRate));
  let sum = 0;
  let n = 0;
  for (let i = 0; i < buf.length; i += win) {
    let e = 0;
    const end = Math.min(buf.length, i + win);
    for (let j = i; j < end; j++) e += buf[j] * buf[j];
    const rms = Math.sqrt(e / (end - i));
    if (rms > 0.005) {
      sum += rms * rms;
      n++;
    }
  }
  if (n === 0) return 1;
  const rms = Math.sqrt(sum / n);
  const gain = Math.max(0.35, Math.min(2.5, TARGET_RMS / rms));
  for (let i = 0; i < buf.length; i++) buf[i] *= gain;
  return gain;
}

/**
 * Deterministic peak limiter: instant attack (with 2 ms look-ahead), 80 ms release, threshold −1 dBFS,
 * followed by a soft clipper as a final guard.
 */
export function limit(buf: Float32Array, sampleRate: number, threshold = 0.89): void {
  const look = Math.max(1, Math.round(0.002 * sampleRate));
  const release = Math.exp(-1 / (0.08 * sampleRate));
  let gain = 1;
  // precompute look-ahead peak using a sliding window max (simple O(n·look) is fine for 2 ms)
  const n = buf.length;
  for (let i = 0; i < n; i++) {
    let peak = 0;
    const end = Math.min(n, i + look);
    for (let j = i; j < end; j++) {
      const v = buf[j] < 0 ? -buf[j] : buf[j];
      if (v > peak) peak = v;
    }
    const target = peak > threshold ? threshold / peak : 1;
    gain = target < gain ? target : target + (gain - target) * release;
    let y = buf[i] * gain;
    // soft clip safety
    if (y > 0.98) y = 0.98 + (1 - 0.98) * Math.tanh((y - 0.98) / 0.02);
    else if (y < -0.98) y = -0.98 - (1 - 0.98) * Math.tanh((-y - 0.98) / 0.02);
    buf[i] = y;
  }
}

// ---- stereo master chain ---------------------------------------------------------------------------------------

export interface StereoMix {
  left: Float32Array;
  right: Float32Array;
}

/**
 * Final video mix: every event placed at its exact sample with equal-power panning, then a gentle
 * treble roll-off, a small room reverb, the loudness balance, a soft bus compressor (glues dense
 * passages together instead of letting them get loud) and the peak limiter. Deterministic.
 */
export function mixStereo(events: SoundEvent[], durationSec: number, audio: AudioSettings, sampleRate = AUDIO_SAMPLE_RATE): StereoMix {
  const total = Math.max(1, Math.round(durationSec * sampleRate));
  const left = new Float32Array(total);
  const right = new Float32Array(total);
  // background music bars are mixed on their own and ducked under everything else (see duckMusic)
  let music: Float32Array | null = null;
  for (const ev of events) {
    const g = eventGain(ev, audio);
    if (g > 0 && isMusic(ev)) {
      music ??= new Float32Array(total);
      const buf = soundBuffer(ev.type, ev.variant, sampleRate);
      const start = Math.round(ev.time * sampleRate);
      for (let i = 0; i < buf.length && start + i < total; i++) music[start + i] += buf[i] * g;
      continue;
    }
    if (g <= 0) continue;
    const buf = soundBuffer(ev.type, ev.variant, sampleRate, ev.material ?? 0);
    const start = Math.round(ev.time * sampleRate);
    if (start >= total) continue;
    const p = (eventPan(ev) + 1) * (Math.PI / 4);
    const gl = g * Math.cos(p) * Math.SQRT2;
    const gr = g * Math.sin(p) * Math.SQRT2;
    const n = Math.min(buf.length, total - start);
    for (let i = 0; i < n; i++) {
      left[start + i] += buf[i] * gl;
      right[start + i] += buf[i] * gr;
    }
  }
  softenTreble(left, sampleRate);
  softenTreble(right, sampleRate);
  addReverb(left, right, sampleRate, 0.14);
  if (audio.autoBalance) {
    const gain = balanceGain(left, right, sampleRate);
    for (let i = 0; i < total; i++) {
      left[i] *= gain;
      right[i] *= gain;
    }
  }
  // after the balance, so the music never changes how loud the effects and lines are
  if (music) duckMusic(left, right, music, sampleRate);
  compress(left, right, sampleRate);
  limitStereo(left, right, sampleRate);
  return { left, right };
}

/** how far the music drops under other sounds (gain while something plays) */
export const MUSIC_DUCK = 0.3;

/**
 * Sidechain ducking: the music follows an envelope of everything else (10 ms attack, 400 ms release) and drops to
 * MUSIC_DUCK of its level while a line, a keystroke or an effect sounds, so it never covers them. Returns the
 * gain curve (for tests).
 */
export function duckMusic(left: Float32Array, right: Float32Array, music: Float32Array, sr: number): Float32Array {
  const att = Math.exp(-1 / (0.01 * sr));
  const rel = Math.exp(-1 / (0.4 * sr));
  const curve = new Float32Array(music.length);
  let env = 0;
  for (let i = 0; i < music.length; i++) {
    const x = Math.max(Math.abs(left[i]), Math.abs(right[i]));
    env = x > env ? x + (env - x) * att : x + (env - x) * rel;
    // full duck from ~−26 dBFS of other sound
    const g = 1 - (1 - MUSIC_DUCK) * Math.min(1, env / 0.05);
    curve[i] = g;
    // the music sits in the middle, slightly wide
    left[i] += music[i] * g;
    right[i] += music[i] * g * 0.96;
  }
  return curve;
}

/** One-pole low-pass blend: takes the edge off the top end (≈ 7 kHz) without dulling the sound. */
function softenTreble(buf: Float32Array, sr: number): void {
  const a = 1 - Math.exp((-2 * Math.PI * 7000) / sr);
  let y = 0;
  for (let i = 0; i < buf.length; i++) {
    y += (buf[i] - y) * a;
    buf[i] = 0.6 * y + 0.4 * buf[i];
  }
}

/** Small Schroeder room (4 damped combs + 2 all-passes per side, slightly different for width). */
function addReverb(left: Float32Array, right: Float32Array, sr: number, wet: number): void {
  const n = left.length;
  const run = (input: Float32Array, out: Float32Array, spread: number) => {
    const combs = [0.0297, 0.0371, 0.0411, 0.0437].map((d) => ({ buf: new Float32Array(Math.round((d + spread) * sr)), i: 0, lp: 0 }));
    const aps = [0.005, 0.0017].map((d) => ({ buf: new Float32Array(Math.round((d + spread * 0.3) * sr)), i: 0 }));
    for (let s = 0; s < n; s++) {
      const x = input[s] * 0.25;
      let acc = 0;
      for (const c of combs) {
        const y = c.buf[c.i];
        c.lp = y * 0.6 + c.lp * 0.4;
        c.buf[c.i] = x + c.lp * 0.74;
        c.i = (c.i + 1) % c.buf.length;
        acc += y;
      }
      for (const ap of aps) {
        const b = ap.buf[ap.i];
        const y = -acc + b;
        ap.buf[ap.i] = acc + b * 0.5;
        ap.i = (ap.i + 1) % ap.buf.length;
        acc = y;
      }
      out[s] = acc;
    }
  };
  const mid = new Float32Array(n);
  for (let i = 0; i < n; i++) mid[i] = (left[i] + right[i]) * 0.5;
  const wl = new Float32Array(n);
  const wr = new Float32Array(n);
  run(mid, wl, 0);
  run(mid, wr, 0.0023);
  for (let i = 0; i < n; i++) {
    left[i] += wl[i] * wet;
    right[i] += wr[i] * wet;
  }
}

function balanceGain(left: Float32Array, right: Float32Array, sampleRate: number): number {
  const mid = new Float32Array(left.length);
  for (let i = 0; i < mid.length; i++) mid[i] = (left[i] + right[i]) * 0.5;
  const win = Math.max(1, Math.round(0.05 * sampleRate));
  let sum = 0;
  let cnt = 0;
  for (let i = 0; i < mid.length; i += win) {
    let e = 0;
    const end = Math.min(mid.length, i + win);
    for (let j = i; j < end; j++) e += mid[j] * mid[j];
    const rms = Math.sqrt(e / (end - i));
    if (rms > 0.005) {
      sum += rms * rms;
      cnt++;
    }
  }
  if (!cnt) return 1;
  return Math.max(0.35, Math.min(2.5, TARGET_RMS / Math.sqrt(sum / cnt)));
}

/** Soft-knee RMS bus compressor: threshold −20 dBFS, ratio 2.5:1, 15 ms attack, 180 ms release, +2 dB make-up. */
function compress(left: Float32Array, right: Float32Array, sr: number): void {
  const thr = 0.1;
  const ratio = 2.5;
  const att = Math.exp(-1 / (0.015 * sr));
  const rel = Math.exp(-1 / (0.18 * sr));
  const makeup = 1.26;
  let env = 0;
  for (let i = 0; i < left.length; i++) {
    const x = Math.max(Math.abs(left[i]), Math.abs(right[i]));
    env = x > env ? x + (env - x) * att : x + (env - x) * rel;
    let g = 1;
    if (env > thr) g = Math.pow(env / thr, 1 / ratio - 1);
    left[i] *= g * makeup;
    right[i] *= g * makeup;
  }
}

/** Linked stereo version of the peak limiter. */
function limitStereo(left: Float32Array, right: Float32Array, sampleRate: number, threshold = 0.89): void {
  const n = left.length;
  const peakBuf = new Float32Array(n);
  for (let i = 0; i < n; i++) peakBuf[i] = Math.max(Math.abs(left[i]), Math.abs(right[i]));
  const look = Math.max(1, Math.round(0.002 * sampleRate));
  const release = Math.exp(-1 / (0.08 * sampleRate));
  let gain = 1;
  const clip = (y: number) => (y > 0.98 ? 0.98 + 0.02 * Math.tanh((y - 0.98) / 0.02) : y < -0.98 ? -0.98 - 0.02 * Math.tanh((-y - 0.98) / 0.02) : y);
  for (let i = 0; i < n; i++) {
    let peak = 0;
    const end = Math.min(n, i + look);
    for (let j = i; j < end; j++) if (peakBuf[j] > peak) peak = peakBuf[j];
    const target = peak > threshold ? threshold / peak : 1;
    gain = target < gain ? target : target + (gain - target) * release;
    left[i] = clip(left[i] * gain);
    right[i] = clip(right[i] * gain);
  }
}

/** 16-bit PCM WAV from separate left / right channels. */
export function encodeWavStereo(m: StereoMix, sampleRate = AUDIO_SAMPLE_RATE): Uint8Array {
  const frames = m.left.length;
  const buf = new ArrayBuffer(44 + frames * 4);
  const v = new DataView(buf);
  const str = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  str(0, 'RIFF');
  v.setUint32(4, 36 + frames * 4, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 2, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 4, true);
  v.setUint16(32, 4, true);
  v.setUint16(34, 16, true);
  str(36, 'data');
  v.setUint32(40, frames * 4, true);
  let o = 44;
  const pcm = (x: number) => {
    const s = Math.max(-1, Math.min(1, x));
    return s < 0 ? s * 0x8000 : s * 0x7fff;
  };
  for (let i = 0; i < frames; i++) {
    v.setInt16(o, pcm(m.left[i]), true);
    v.setInt16(o + 2, pcm(m.right[i]), true);
    o += 4;
  }
  return new Uint8Array(buf);
}

/** 16-bit PCM WAV (stereo, the mono mix duplicated on both channels). */
export function encodeWav(mono: Float32Array, sampleRate = AUDIO_SAMPLE_RATE): Uint8Array {
  const channels = 2;
  const dataBytes = mono.length * channels * 2;
  const buf = new ArrayBuffer(44 + dataBytes);
  const v = new DataView(buf);
  const str = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  str(0, 'RIFF');
  v.setUint32(4, 36 + dataBytes, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, channels, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * channels * 2, true);
  v.setUint16(32, channels * 2, true);
  v.setUint16(34, 16, true);
  str(36, 'data');
  v.setUint32(40, dataBytes, true);
  let o = 44;
  for (let i = 0; i < mono.length; i++) {
    const s = Math.max(-1, Math.min(1, mono[i]));
    const x = s < 0 ? s * 0x8000 : s * 0x7fff;
    v.setInt16(o, x, true);
    v.setInt16(o + 2, x, true);
    o += 4;
  }
  return new Uint8Array(buf);
}
