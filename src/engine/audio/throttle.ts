import type { AudioSettings } from '../../types/settings';
import { SOUND_TYPES, type SoundEvent, type SoundType } from '../../types/simulation';

/**
 * Deterministic sound-event limiter applied inside the simulation (so the live preview and the
 * exported video produce exactly the same events). Prevents hundreds of simultaneous collision
 * sounds from turning into noise / clipping.
 */
export const MIN_INTERVAL: Record<SoundType, number> = {
  collision: 0.05,
  multiply: 0.03,
  escape: 0.05,
  press: 0.1,
  merge: 0.04,
  split: 0.05,
  evolve: 0.12,
  score: 0.06,
  checkpoint: 0.12,
  eliminate: 0.2,
  portal: 0.12,
  chain: 0.03,
  break: 0.05,
  win: 1,
  cue: 0.05,
  type: 0.028,
};
/** Max events of a type inside a 250 ms window. */
export const MAX_PER_WINDOW: Record<SoundType, number> = {
  collision: 5,
  multiply: 6,
  escape: 4,
  press: 2,
  merge: 5,
  split: 4,
  evolve: 2,
  score: 4,
  checkpoint: 2,
  eliminate: 1,
  portal: 2,
  chain: 7,
  break: 4,
  win: 1,
  cue: 4,
  type: 9,
};
const WINDOW = 0.25;

function perType<T>(make: () => T): Record<SoundType, T> {
  const r = {} as Record<SoundType, T>;
  for (const t of SOUND_TYPES) r[t] = make();
  return r;
}

export class SoundThrottle {
  private last = perType(() => -1);
  private recent = perType<number[]>(() => []);

  allow(type: SoundType, time: number): boolean {
    if (time - this.last[type] < MIN_INTERVAL[type]) return false;
    const r = this.recent[type];
    while (r.length && time - r[0] > WINDOW) r.shift();
    if (r.length >= MAX_PER_WINDOW[type]) return false;
    r.push(time);
    this.last[type] = time;
    return true;
  }

  reset(): void {
    this.last = perType(() => -1);
    this.recent = perType<number[]>(() => []);
  }
}

type SoundToggles = Pick<AudioSettings, 'collisionSounds' | 'multiplySounds' | 'escapeSounds' | 'pressSounds'> & Partial<Pick<AudioSettings, 'gameSounds' | 'celebrationSounds'>>;

/** Which settings toggle controls a sound type. */
export function soundEnabled(ev: SoundEvent, a: SoundToggles): boolean {
  switch (ev.type) {
    case 'collision':
      return a.collisionSounds;
    case 'multiply':
    case 'merge':
    case 'split':
    case 'evolve':
      return a.multiplySounds;
    case 'escape':
      return a.escapeSounds;
    case 'press':
    case 'break':
    case 'chain':
      return a.pressSounds;
    case 'score':
    case 'checkpoint':
    case 'eliminate':
    case 'portal':
    case 'cue':
    case 'type':
      return a.gameSounds !== false;
    case 'win':
      return a.celebrationSounds !== false;
  }
}
