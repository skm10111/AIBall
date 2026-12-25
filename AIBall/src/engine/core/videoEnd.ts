import { PHYSICS_HZ } from '../physics/world';
import type { Simulation } from '../../types/simulation';

/** Seconds of video kept after the winner / result (banner + celebration). */
export const END_HOLD = 3;

/**
 * Length of video to write: when `endAfterResult` is on (the default) and the simulation reaches a
 * result, the video ends END_HOLD seconds after it instead of running on to the full duration.
 * `sim` must be a fresh simulation built with the full duration; it is stepped here (no drawing).
 * The result is frame-aligned for `fps`.
 */
export function videoLength(sim: Simulation, duration: number, fps: number, endAfterResult: boolean | undefined): number {
  if (endAfterResult === false || typeof sim.result !== 'function') return duration;
  const total = Math.round(duration * PHYSICS_HZ);
  while (sim.stepIndex < total) {
    sim.step();
    if (sim.stepIndex % PHYSICS_HZ === 0) sim.drainSoundEvents();
    const r = sim.result();
    if (r) {
      const end = Math.min(duration, r.finishTime + END_HOLD);
      return Math.max(1, Math.ceil(end * fps - 1e-6)) / fps;
    }
  }
  return duration;
}
