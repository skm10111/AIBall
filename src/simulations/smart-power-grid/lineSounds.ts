/** Sounds of a talking scene: a few keystrokes per line, the line's own effect, and the background music. */
import type { SceneLine } from '../power-quest/scene';
import type { LineSound, SpecLine } from '../../smart/types';
import type { SoundEvent } from '../../types/simulation';
import { MUSIC_BAR, musicVariant } from '../../engine/audio/sounds';
import { SFX } from '../../engine/audio/sfx';

/** music level (before ducking) */
export const MUSIC_LEVEL = 0.45;

/** music bars (opening = part 0, ending = part 1) filling [from, to): the last bar rings out past `to` */
export function musicBars(part: 0 | 1, from: number, to: number): SoundEvent[] {
  const out: SoundEvent[] = [];
  for (let k = 0; from + k * MUSIC_BAR + MUSIC_BAR * 0.5 <= to; k++) out.push({ type: 'cue', time: from + k * MUSIC_BAR, intensity: MUSIC_LEVEL, variant: musicVariant(part, k) });
  return out;
}

const EFFECT: Record<Exclude<LineSound, ''>, [SoundEvent['type'], number, number]> = {
  cheer: ['win', 0.35, 2],
  sting: ['break', 0.5, 1],
  boing: ['press', 0.6, 3],
  chime: ['checkpoint', 0.6, 6],
  laugh: ['cue', 0.55, SFX.laugh],
  'big laugh': ['cue', 0.65, SFX.bigLaugh],
  dog: ['cue', 0.7, SFX.dog],
  cat: ['cue', 0.65, SFX.cat],
};

/** the effect of one line on screen from t0 to t1: people laugh once the joke has been read, the rest comes at once */
export function effectOf(sound: LineSound | undefined, t0: number, t1: number): SoundEvent | null {
  if (!sound) return null;
  const [type, intensity, variant] = EFFECT[sound];
  const time = sound === 'laugh' || sound === 'big laugh' ? t0 + (t1 - t0) * 0.6 : t0 + 0.05;
  return { type, time, intensity, variant };
}

export function lineSounds(lines: readonly SceneLine[], spec: readonly SpecLine[]): SoundEvent[] {
  const out: SoundEvent[] = [];
  lines.forEach((l, i) => {
    // the text appears almost at once: a few soft keystrokes per line instead of one per letter
    for (let k = 0; k < 3; k++) out.push({ type: 'type', time: l.t0 + ((l.typeEnd - l.t0) * k) / 3, intensity: 0.75, variant: (k + i) % 4 });
    const e = effectOf(spec[i]?.sound, l.t0, l.t1);
    if (e) out.push(e);
  });
  return out;
}
