import type { SoundType } from '../../types/simulation';
import { Rng } from '../../utils/random';
import { SFX_BASE, SFX_COUNT, synthSfx } from './sfx';

/**
 * Original procedurally synthesized sound effects (no third-party samples). The same function produces
 * the buffers for live preview (Web Audio) and for the offline video mix, so both sound identical.
 */

// C-major pentatonic, two octaves from C5: every bounce plays the next note → melodic, satisfying
const PENTA = [72, 74, 76, 79, 81, 84, 86, 88, 91, 93];
const midiToHz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

function envelope(t: number, attack: number, decay: number): number {
  if (t < attack) return t / attack;
  return Math.exp(-(t - attack) / decay);
}

/**
 * Soft kalimba / marimba pluck: warm fundamental, a quick "tine" overtone and a tiny tactile tock.
 * One octave lower than a toy xylophone (C4–A5) so dense bounces stay pleasant, never piercing.
 */
function synthCollision(sr: number, variant: number): Float32Array {
  const f = midiToHz(PENTA[((variant % PENTA.length) + PENTA.length) % PENTA.length] - 12);
  const len = Math.floor(sr * 0.5);
  const out = new Float32Array(len);
  const rng = new Rng(500 + variant);
  let lp = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const body = Math.sin(2 * Math.PI * f * t) * envelope(t, 0.004, 0.2);
    const octave = 0.16 * Math.sin(2 * Math.PI * f * 2 * t) * envelope(t, 0.004, 0.08);
    const tine = 0.1 * Math.sin(2 * Math.PI * f * 5.95 * t) * envelope(t, 0.002, 0.025);
    lp += (rng.next() * 2 - 1 - lp) * 0.2;
    const tock = 0.12 * lp * envelope(t, 0.0005, 0.004);
    out[i] = 0.42 * (body + octave + tine) + tock;
  }
  return out;
}

function synthMultiply(sr: number, variant: number): Float32Array {
  const shift = Math.pow(2, (PENTA[variant % 5] - 72) / 12);
  const len = Math.floor(sr * 0.3);
  const out = new Float32Array(len);
  let phase = 0;
  let phase2 = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const f = (420 + 900 * (1 - Math.exp(-t / 0.05))) * shift;
    phase += (2 * Math.PI * f) / sr;
    phase2 += (2 * Math.PI * f * 2.01) / sr;
    const env = envelope(t, 0.004, 0.07);
    out[i] = 0.5 * env * (Math.sin(phase) + 0.3 * Math.sin(phase2));
  }
  return out;
}

function synthEscape(sr: number, variant: number): Float32Array {
  const base = midiToHz(PENTA[variant % PENTA.length] - 12);
  const partials: Array<[number, number, number]> = [
    [1, 1, 0.6],
    [2, 0.5, 0.4],
    [3, 0.3, 0.25],
    [4.2, 0.2, 0.15],
    [5.4, 0.12, 0.1],
  ];
  const len = Math.floor(sr * 1.4);
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    let v = 0;
    for (const [m, a, d] of partials) v += a * Math.sin(2 * Math.PI * base * m * t) * envelope(t, 0.003, d);
    out[i] = 0.35 * v;
  }
  return out;
}

function synthPress(sr: number, variant: number): Float32Array {
  const rng = new Rng(9001 + variant);
  const heavy = variant === 0;
  const len = Math.floor(sr * (heavy ? 0.5 : 0.35));
  const out = new Float32Array(len);
  let phase = 0;
  let lp = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const f = heavy ? 48 + 60 * Math.exp(-t / 0.06) : 120 + 40 * Math.exp(-t / 0.05);
    phase += (2 * Math.PI * f) / sr;
    const thump = Math.sin(phase) * envelope(t, 0.003, heavy ? 0.14 : 0.06);
    // low-passed noise = hydraulic hiss
    const noise = rng.next() * 2 - 1;
    lp += (noise - lp) * (heavy ? 0.08 : 0.25);
    const hiss = lp * envelope(t, 0.01, heavy ? 0.12 : 0.1) * (heavy ? 1.6 : 0.9);
    out[i] = (heavy ? 0.9 : 0.45) * thump + 0.5 * hiss;
  }
  return out;
}

// ---- V2 sounds ------------------------------------------------------------------------------------------

/** Collision timbres per material: partial ratios / amplitudes / decays. */
const MATERIAL_PARTIALS: Array<Array<[number, number, number]>> = [
  [], // rubber → synthCollision
  [
    [1, 1, 0.3],
    [2.32, 0.2, 0.12],
    [4.25, 0.06, 0.05],
  ], // glass (soft "tink")
  [
    [1, 1, 0.4],
    [2.76, 0.3, 0.2],
    [5.4, 0.1, 0.08],
  ], // metal (small bell)
  [
    [1, 1, 0.05],
    [2.1, 0.3, 0.02],
  ], // wood (short knock)
  [
    [1, 1, 0.3],
    [2, 0.35, 0.16],
    [3, 0.12, 0.08],
  ], // crystal (chime)
];

function synthMaterialCollision(sr: number, variant: number, material: number): Float32Array {
  const parts = MATERIAL_PARTIALS[material];
  const f = midiToHz(PENTA[((variant % PENTA.length) + PENTA.length) % PENTA.length] - (material === 3 ? 24 : 12));
  const len = Math.floor(sr * (material === 2 ? 0.8 : material === 3 ? 0.18 : 0.55));
  const out = new Float32Array(len);
  const rng = new Rng(77 + variant);
  let lp = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    let v = 0;
    for (const [m, a, d] of parts) v += a * Math.sin(2 * Math.PI * f * m * t) * envelope(t, 0.003, d);
    if (material === 3) {
      lp += (rng.next() * 2 - 1 - lp) * 0.3;
      v += lp * envelope(t, 0.001, 0.01) * 0.5;
    }
    out[i] = 0.36 * v;
  }
  return out;
}

/** Rising "bloop"; pitch climbs one pentatonic step per evolution level. */
function synthMerge(sr: number, level: number): Float32Array {
  const base = midiToHz(PENTA[level % PENTA.length] - 12 + 12 * Math.floor(level / PENTA.length));
  const len = Math.floor(sr * 0.32);
  const out = new Float32Array(len);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const f = base * (1 + 0.6 * (1 - Math.exp(-t / 0.04)));
    ph += (2 * Math.PI * f) / sr;
    out[i] = 0.55 * Math.sin(ph) * envelope(t, 0.005, 0.09) + 0.15 * Math.sin(ph * 3) * envelope(t, 0.002, 0.03);
  }
  return out;
}

/** Short bright "swish" for cutting / splitting. */
function synthSplit(sr: number, variant: number): Float32Array {
  const rng = new Rng(4040 + variant);
  const len = Math.floor(sr * 0.22);
  const out = new Float32Array(len);
  let hp = 0;
  let prev = 0;
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const n = rng.next() * 2 - 1;
    hp = 0.9 * (hp + n - prev);
    prev = n;
    const f = 1800 - 1200 * (t / 0.22) + variant * 60;
    ph += (2 * Math.PI * f) / sr;
    out[i] = 0.35 * hp * envelope(t, 0.004, 0.05) + 0.3 * Math.sin(ph) * envelope(t, 0.002, 0.04);
  }
  return out;
}

/** Three-note upward arpeggio. */
function synthEvolve(sr: number, level: number): Float32Array {
  const root = 60 + (level % 8) * 2;
  const notes = [root, root + 4, root + 7, root + 12];
  const len = Math.floor(sr * 0.6);
  const out = new Float32Array(len);
  notes.forEach((m, k) => {
    const f = midiToHz(m);
    const t0 = k * 0.07;
    for (let i = Math.floor(t0 * sr); i < len; i++) {
      const t = i / sr - t0;
      out[i] += 0.3 * (Math.sin(2 * Math.PI * f * t) + 0.3 * Math.sin(4 * Math.PI * f * t)) * envelope(t, 0.004, 0.16);
    }
  });
  return out;
}

/** Soft two-tone coin "ding" (sine only — no harsh square edges). */
function synthScore(sr: number, variant: number): Float32Array {
  const f1 = midiToHz(PENTA[variant % PENTA.length]);
  const f2 = f1 * 1.5;
  const len = Math.floor(sr * 0.4);
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const a = 0.3 * Math.sin(2 * Math.PI * f1 * t) * envelope(t, 0.003, 0.05);
    const b = t < 0.07 ? 0 : 0.34 * (Math.sin(2 * Math.PI * f2 * (t - 0.07)) + 0.2 * Math.sin(4 * Math.PI * f2 * (t - 0.07))) * envelope(t - 0.07, 0.003, 0.14);
    out[i] = a + b;
  }
  return out;
}

/** Warm bell for checkpoints / laps. */
function synthCheckpoint(sr: number, variant: number): Float32Array {
  const f = midiToHz(72 + (variant % 3) * 4);
  const len = Math.floor(sr * 0.8);
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    out[i] =
      0.3 *
      (Math.sin(2 * Math.PI * f * t) * envelope(t, 0.004, 0.32) +
        0.25 * Math.sin(2 * Math.PI * f * 2.76 * t) * envelope(t, 0.003, 0.1) +
        0.15 * Math.sin(2 * Math.PI * f * 0.5 * t) * envelope(t, 0.01, 0.2));
  }
  return out;
}

/** Descending "bwow". */
function synthEliminate(sr: number): Float32Array {
  const len = Math.floor(sr * 0.55);
  const out = new Float32Array(len);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const f = 520 * Math.exp(-t * 2.6) + 90;
    ph += (2 * Math.PI * f) / sr;
    out[i] = 0.36 * (Math.sin(ph) + 0.2 * Math.sin(ph * 2)) * envelope(t, 0.012, 0.2);
  }
  return out;
}

/** Phaser-like sweep for teleports. */
function synthPortal(sr: number, variant: number): Float32Array {
  const len = Math.floor(sr * 0.45);
  const out = new Float32Array(len);
  let ph = 0;
  const up = variant % 2 === 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const sweep = up ? t / 0.45 : 1 - t / 0.45;
    const f = 300 + 900 * sweep + 40 * Math.sin(2 * Math.PI * 18 * t);
    ph += (2 * Math.PI * f) / sr;
    out[i] = 0.35 * Math.sin(ph) * Math.sin(Math.PI * Math.min(1, t / 0.45)) * (0.7 + 0.3 * Math.sin(ph * 0.5));
  }
  return out;
}

/** Wooden domino click. */
function synthChain(sr: number, variant: number): Float32Array {
  const rng = new Rng(808 + variant);
  const len = Math.floor(sr * 0.09);
  const out = new Float32Array(len);
  const f = 900 + (variant % 6) * 70;
  let lp = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    lp += (rng.next() * 2 - 1 - lp) * 0.45;
    out[i] = 0.45 * Math.sin(2 * Math.PI * f * t) * envelope(t, 0.001, 0.014) + 0.22 * lp * envelope(t, 0.001, 0.005);
  }
  return out;
}

/** Crunchy break: noise burst + low thump. */
function synthBreak(sr: number, variant: number): Float32Array {
  const rng = new Rng(3131 + variant);
  const len = Math.floor(sr * 0.4);
  const out = new Float32Array(len);
  let lp = 0;
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    lp += (rng.next() * 2 - 1 - lp) * 0.35;
    const f = 70 + 80 * Math.exp(-t / 0.04);
    ph += (2 * Math.PI * f) / sr;
    const crackle = rng.next() < 0.08 * envelope(t, 0.001, 0.08) ? rng.next() * 2 - 1 : 0;
    out[i] = 0.32 * lp * envelope(t, 0.002, 0.06) + 0.55 * Math.sin(ph) * envelope(t, 0.003, 0.12) + 0.15 * crackle;
  }
  return out;
}

/** Short major fanfare for winners / final events. */
function synthWin(sr: number): Float32Array {
  const seq: Array<[number, number, number]> = [
    [72, 0, 0.18],
    [76, 0.12, 0.18],
    [79, 0.24, 0.18],
    [84, 0.38, 0.9],
    [76, 0.38, 0.9],
    [79, 0.38, 0.9],
  ];
  const len = Math.floor(sr * 1.6);
  const out = new Float32Array(len);
  for (const [m, t0, d] of seq) {
    const f = midiToHz(m);
    for (let i = Math.floor(t0 * sr); i < len; i++) {
      const t = i / sr - t0;
      const env = envelope(t, 0.01, d);
      out[i] += 0.18 * (Math.sin(2 * Math.PI * f * t) + 0.5 * Math.sin(4 * Math.PI * f * t) + 0.25 * Math.sin(6 * Math.PI * f * t)) * env;
    }
  }
  return out;
}

/** Filtered-noise whoosh rising (up) or falling over `dur` seconds. */
function whoosh(out: Float32Array, sr: number, start: number, dur: number, up: boolean, amp: number, seed: number): void {
  const rng = new Rng(seed);
  let lp = 0;
  let lp2 = 0;
  const s0 = Math.floor(start * sr);
  const n = Math.floor(dur * sr);
  for (let i = 0; i < n && s0 + i < out.length; i++) {
    const x = i / n;
    const sweep = up ? x : 1 - x;
    const k = 0.02 + 0.35 * sweep * sweep;
    lp += (rng.next() * 2 - 1 - lp) * k;
    lp2 += (lp - lp2) * k;
    const env = up ? Math.pow(x, 1.6) * (1 - Math.max(0, (x - 0.92) / 0.08)) : Math.pow(1 - x, 1.5) * Math.min(1, x / 0.05);
    out[s0 + i] += amp * (lp - lp2) * 2.2 * env;
  }
}

function addTone(out: Float32Array, sr: number, start: number, f: number, amp: number, decay: number, attack = 0.004): void {
  const s0 = Math.floor(start * sr);
  for (let i = s0; i < out.length; i++) {
    const t = i / sr - start;
    const e = envelope(t, attack, decay);
    if (t > attack && e < 1e-4) break;
    out[i] += amp * (Math.sin(2 * Math.PI * f * t) + 0.25 * Math.sin(4 * Math.PI * f * t)) * e;
  }
}

/**
 * Show cues: 0–4 countdown ticks (5 → 1, rising marimba with a soft thump), 5 = GO (bright chord +
 * whoosh), 6 = round intro (rising whoosh into a deep boom + bell chord; the hit lands at 0.45 s),
 * 7 = round over (falling whoosh + soft gong). Audio-director cues (presentation plan): 8 = heartbeat
 * (soft double thump before a close finish), 9 = whoosh (under an announcement), 10 = victory sting
 * (bright rising arpeggio when the winner crosses).
 */
function synthCue(sr: number, v: number): Float32Array {
  if (v >= SFX_BASE) return synthSfx(sr, v - SFX_BASE);
  if (v >= MUSIC_BASE) return synthMusicBar(sr, v - MUSIC_BASE);
  if (v <= 4) {
    const len = Math.floor(sr * 0.5);
    const out = new Float32Array(len);
    addTone(out, sr, 0, midiToHz([67, 69, 72, 74, 76][v]), 0.42, 0.16, 0.003);
    let ph = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      ph += (2 * Math.PI * (60 + 90 * Math.exp(-t / 0.03))) / sr;
      out[i] += 0.35 * Math.sin(ph) * envelope(t, 0.002, 0.06);
    }
    return out;
  }
  if (v === 5) {
    const len = Math.floor(sr * 1.4);
    const out = new Float32Array(len);
    for (const m of [72, 76, 79, 84]) addTone(out, sr, 0, midiToHz(m), 0.16, 0.5, 0.006);
    let ph = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      ph += (2 * Math.PI * (45 + 70 * Math.exp(-t / 0.05))) / sr;
      out[i] += 0.45 * Math.sin(ph) * envelope(t, 0.003, 0.18);
    }
    whoosh(out, sr, 0, 0.6, false, 0.22, 5151);
    return out;
  }
  if (v === 6) {
    const hit = 0.45;
    const len = Math.floor(sr * 2.2);
    const out = new Float32Array(len);
    whoosh(out, sr, 0, hit, true, 0.3, 6161);
    let ph = 0;
    for (let i = Math.floor(hit * sr); i < len; i++) {
      const t = i / sr - hit;
      ph += (2 * Math.PI * (40 + 70 * Math.exp(-t / 0.08))) / sr;
      out[i] += 0.6 * Math.sin(ph) * envelope(t, 0.004, 0.35);
    }
    for (const m of [60, 67, 72, 79]) addTone(out, sr, hit, midiToHz(m), 0.12, 0.7, 0.008);
    return out;
  }
  if (v === 8) {
    // heartbeat (lub-dub): low, soft thumps for close-finish suspense
    const len = Math.floor(sr * 0.55);
    const out = new Float32Array(len);
    for (const [at, amp] of [
      [0, 0.55],
      [0.2, 0.4],
    ] as const) {
      let ph = 0;
      for (let i = Math.floor(at * sr); i < len; i++) {
        const t = i / sr - at;
        ph += (2 * Math.PI * (48 + 30 * Math.exp(-t / 0.04))) / sr;
        out[i] += amp * Math.sin(ph) * envelope(t, 0.004, 0.09);
      }
    }
    return out;
  }
  if (v === 9) {
    // short whoosh + soft accent under an announcement
    const len = Math.floor(sr * 0.7);
    const out = new Float32Array(len);
    whoosh(out, sr, 0, 0.28, true, 0.18, 9191);
    addTone(out, sr, 0.28, midiToHz(79), 0.08, 0.3, 0.004);
    addTone(out, sr, 0.28, midiToHz(84), 0.06, 0.3, 0.004);
    return out;
  }
  if (v === 10) {
    // victory sting: rising arpeggio into a bright chord
    const len = Math.floor(sr * 1.8);
    const out = new Float32Array(len);
    [72, 76, 79, 84].forEach((m, k) => addTone(out, sr, k * 0.08, midiToHz(m), 0.12, 0.35, 0.004));
    for (const m of [72, 76, 79, 84, 88]) addTone(out, sr, 0.34, midiToHz(m), 0.07, 1.2, 0.01);
    let ph = 0;
    for (let i = Math.floor(0.34 * sr); i < len; i++) {
      const t = i / sr - 0.34;
      ph += (2 * Math.PI * (55 + 50 * Math.exp(-t / 0.06))) / sr;
      out[i] += 0.3 * Math.sin(ph) * envelope(t, 0.003, 0.25);
    }
    return out;
  }
  const len = Math.floor(sr * 1.6);
  const out = new Float32Array(len);
  whoosh(out, sr, 0, 0.5, false, 0.22, 7171);
  for (const [m, a] of [
    [48, 0.25],
    [55, 0.12],
    [60, 0.1],
  ] as const)
    addTone(out, sr, 0.05, midiToHz(m), a, 0.6, 0.01);
  return out;
}

/**
 * Typewriter key: a short filtered noise click with a tiny woody resonance (four slightly different keys).
 * Used only by the pre-race scene, never during the race.
 */
function synthType(sr: number, variant: number): Float32Array {
  const len = Math.floor(sr * 0.09);
  const out = new Float32Array(len);
  const rng = new Rng(900 + variant);
  const thock = 170 + variant * 23;
  const ring = 2300 + variant * 310;
  let hp = 0;
  let prev = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    // sharp key click: high-passed noise, 3 ms
    const n = rng.next() * 2 - 1;
    hp = 0.82 * (hp + n - prev);
    prev = n;
    const click = hp * envelope(t, 0.0003, 0.003);
    // the key bottoming out: a short low thock
    const body = Math.sin(2 * Math.PI * thock * t) * envelope(t, 0.0008, 0.022);
    // a tiny metallic ring from the typebar
    const metal = 0.25 * Math.sin(2 * Math.PI * ring * t) * envelope(t, 0.001, 0.014);
    out[i] = 0.75 * click + 0.55 * body + metal;
  }
  return out;
}

// ---- background music --------------------------------------------------------------------------------------
/**
 * Background music for the talking parts of an episode (opening scene, ending): one bar per cue event
 * (variants MUSIC_BASE …). Composed here in code from plain sine tones, so it is original and copyright-free:
 * a soft pad chord, a bass note on beats 1 and 3 and a quiet plucked arpeggio. 100 BPM, one bar = MUSIC_BAR s.
 * Bars 0–3: the opening (calm, curious: C – Am – F – G); bars 4–7: the ending (warm: F – G – Em – Am → C lift).
 * The mixer ducks the music under every other sound (see mixStereo), so lines and effects stay clear.
 */
export const MUSIC_BASE = 11;
export const MUSIC_BARS = 8;
export const MUSIC_BAR = 2.4;
/** music cue variant of bar k of the opening (0) or ending (1) loop */
export const musicVariant = (part: 0 | 1, k: number) => MUSIC_BASE + part * 4 + (((k % 4) + 4) % 4);
export const isMusic = (e: { type: string; variant: number }) => e.type === 'cue' && e.variant >= MUSIC_BASE && e.variant < MUSIC_BASE + MUSIC_BARS;

// chords as MIDI notes (root in the bass octave, then the pad voicing)
const MUSIC_CHORDS: Array<{ bass: number; pad: number[] }> = [
  { bass: 48, pad: [60, 64, 67, 71] }, // Cmaj7
  { bass: 45, pad: [60, 64, 69, 72] }, // Am
  { bass: 41, pad: [60, 65, 69, 72] }, // F
  { bass: 43, pad: [59, 62, 67, 74] }, // G
  { bass: 41, pad: [57, 60, 65, 69] }, // F
  { bass: 43, pad: [59, 62, 67, 71] }, // G
  { bass: 40, pad: [59, 64, 67, 71] }, // Em
  { bass: 45, pad: [60, 64, 69, 76] }, // Am (add9 feel)
];

function synthMusicBar(sr: number, k: number): Float32Array {
  const bar = MUSIC_BAR;
  const tail = 0.9;
  const len = Math.floor(sr * (bar + tail));
  const out = new Float32Array(len);
  const ch = MUSIC_CHORDS[((k % MUSIC_CHORDS.length) + MUSIC_CHORDS.length) % MUSIC_CHORDS.length];
  const ending = k >= 4;
  // pad: two slightly detuned sines per note, slow swell, held through the bar, released in the tail
  for (const m of ch.pad) {
    const f = midiToHz(m);
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const env = t < 0.35 ? t / 0.35 : t < bar ? 1 : Math.max(0, 1 - (t - bar) / tail);
      const w = Math.sin(2 * Math.PI * f * t) + 0.6 * Math.sin(2 * Math.PI * f * 1.003 * t + 1.3);
      out[i] += 0.028 * env * env * w;
    }
  }
  // bass on beats 1 and 3 (round, low)
  const beat = bar / 4;
  addTone(out, sr, 0, midiToHz(ch.bass), 0.16, 0.5, 0.01);
  addTone(out, sr, beat * 2, midiToHz(ch.bass), 0.12, 0.45, 0.01);
  // plucked arpeggio on the eighths, quiet; the ending one climbs a little higher
  const notes = [...ch.pad, ch.pad[1] + 12, ch.pad[2] + 12];
  const pattern = ending ? [0, 2, 4, 5, 3, 4, 2, 5] : [0, 2, 1, 3, 2, 4, 1, 3];
  pattern.forEach((p, j) => addTone(out, sr, j * (beat / 2), midiToHz(notes[p] + 12), j % 2 ? 0.035 : 0.05, 0.22, 0.004));
  // a soft brush on beats 2 and 4 in the ending (a gentle groove)
  if (ending) {
    const rng = new Rng(900 + k);
    for (const b of [1, 3]) {
      const s0 = Math.floor(b * beat * sr);
      let hp = 0;
      let prev = 0;
      for (let i = 0; i < Math.floor(0.12 * sr) && s0 + i < len; i++) {
        const n = rng.next() * 2 - 1;
        hp = 0.7 * (hp + n - prev);
        prev = n;
        out[s0 + i] += 0.03 * hp * envelope(i / sr, 0.002, 0.04);
      }
    }
  }
  return out;
}

const VARIANTS: Record<SoundType, number> = {
  collision: PENTA.length,
  multiply: 5,
  escape: PENTA.length,
  press: 2,
  merge: 16,
  split: 4,
  evolve: 8,
  score: PENTA.length,
  checkpoint: 3,
  eliminate: 1,
  portal: 2,
  chain: 6,
  break: 3,
  win: 1,
  // ticks and show cues, music bars, story effects (sfx.ts)
  cue: SFX_BASE + SFX_COUNT,
  type: 4,
};

const cache = new Map<string, Float32Array>();

export function soundBuffer(type: SoundType, variant: number, sampleRate: number, material = 0): Float32Array {
  const v = type === 'press' ? (variant === 0 ? 0 : 1) : Math.abs(Math.floor(variant)) % VARIANTS[type];
  const mat = type === 'collision' ? Math.max(0, Math.min(4, Math.floor(material))) : 0;
  const key = `${type}|${v}|${mat}|${sampleRate}`;
  let buf = cache.get(key);
  if (!buf) {
    buf = synth(type, v, mat, sampleRate);
    cache.set(key, buf);
  }
  return buf;
}

function synth(type: SoundType, v: number, mat: number, sr: number): Float32Array {
  switch (type) {
    case 'collision':
      return mat === 0 ? synthCollision(sr, v) : synthMaterialCollision(sr, v, mat);
    case 'multiply':
      return synthMultiply(sr, v);
    case 'escape':
      return synthEscape(sr, v);
    case 'press':
      return synthPress(sr, v);
    case 'merge':
      return synthMerge(sr, v);
    case 'split':
      return synthSplit(sr, v);
    case 'evolve':
      return synthEvolve(sr, v);
    case 'score':
      return synthScore(sr, v);
    case 'checkpoint':
      return synthCheckpoint(sr, v);
    case 'eliminate':
      return synthEliminate(sr);
    case 'portal':
      return synthPortal(sr, v);
    case 'chain':
      return synthChain(sr, v);
    case 'break':
      return synthBreak(sr, v);
    case 'win':
      return synthWin(sr);
    case 'cue':
      return synthCue(sr, v);
    case 'type':
      return synthType(sr, v);
  }
}
