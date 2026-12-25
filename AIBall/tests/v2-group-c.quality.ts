import type { RigidSimulation } from '../src/engine/core/rigidSimulation';
import type { V2TemplateId } from '../src/types/settings';
import { PHYSICS_HZ } from '../src/engine/physics/world';

/** Runs a whole video and applies the same acceptance rules as server/generation/preflightCore.ts. */
export function qualityRun(sim: RigidSimulation<V2TemplateId>, duration: number, maxObjects: number): { reasons: string[]; finish: number; moving: number; stuck: number; stepMs: number; first: number } {
  sim.measure = true;
  const total = Math.round(duration * PHYSICS_HZ);
  for (let s = 0; s < total; s++) {
    sim.step();
    if (sim.stepIndex % 240 === 0) sim.drainSoundEvents();
  }
  const m = sim.metrics();
  const res = sim.result();
  const samples = m.samples;
  const moving = samples.length ? samples.reduce((a, s) => a + (s.count ? s.moving / s.count : 0), 0) / samples.length : 0;
  const stuck = samples.length ? m.stuckShare / samples.length : 0;
  const stepMs = m.steps ? m.stepMs / m.steps : 0;
  const deadline = Math.max(4, duration - 3.5);
  const reasons: string[] = [];
  if (m.invalid) reasons.push('invalid');
  if (m.maxOverlap > 2.5) reasons.push(`overlap ${m.maxOverlap.toFixed(1)}`);
  if (!res) reasons.push('unresolved');
  else if (res.finishTime < duration * 0.25) reasons.push(`too early ${res.finishTime.toFixed(1)}/${duration}`);
  else if (res.finishTime > deadline + 0.6) reasons.push('too late');
  if (m.firstEventTime < 0 || m.firstEventTime > 5) reasons.push(`weak hook ${m.firstEventTime.toFixed(1)}`);
  if (stuck > 0.75) reasons.push(`stuck ${stuck.toFixed(2)}`);
  if (moving < 0.08) reasons.push(`static ${moving.toFixed(3)}`);
  if (m.maxCount > maxObjects) reasons.push(`count ${m.maxCount}`);
  if (stepMs > 8) reasons.push(`heavy ${stepMs.toFixed(1)}ms`);
  return { reasons, finish: res?.finishTime ?? -1, moving, stuck, stepMs, first: m.firstEventTime };
}
