import { defaultTemplateSettings } from '../src/settings/defaults';
import { createSimulation } from '../src/simulations/registry';
import type { AspectRatio, TemplateId, TemplateParamsMap, TemplateSettings } from '../src/types/settings';
import { BallMultiplierSimulation } from '../src/simulations/ball-multiplier/simulation';
import { BallEscapeSimulation } from '../src/simulations/ball-escape/simulation';
import { CrushDoubleSimulation } from '../src/simulations/crush-double/simulation';
import { PHYSICS_HZ } from '../src/engine/physics/world';

export function settingsFor<T extends TemplateId>(t: T, params: Partial<TemplateParamsMap[T]> = {}): TemplateSettings<T> {
  const s = defaultTemplateSettings(t);
  s.params = { ...s.params, ...params };
  return s;
}

export function multiplier(params: Partial<TemplateParamsMap['ball-multiplier']> = {}, aspect: AspectRatio = '9:16') {
  return createSimulation('ball-multiplier', settingsFor('ball-multiplier', params), aspect) as BallMultiplierSimulation;
}
export function escape(params: Partial<TemplateParamsMap['ball-escape']> = {}, aspect: AspectRatio = '9:16') {
  return createSimulation('ball-escape', settingsFor('ball-escape', params), aspect) as BallEscapeSimulation;
}
export function crush(params: Partial<TemplateParamsMap['crush-double']> = {}, aspect: AspectRatio = '9:16') {
  return createSimulation('crush-double', settingsFor('crush-double', params), aspect) as CrushDoubleSimulation;
}

export function runSeconds(sim: { advanceToStep(n: number): void; stepIndex: number }, seconds: number): void {
  sim.advanceToStep(sim.stepIndex + Math.round(seconds * PHYSICS_HZ));
}

/** Hash of the full simulation state (positions, velocities, colours). */
export function stateHash(sim: { balls?: { x: number; y: number; vx: number; vy: number; color: string }[] }): string {
  let h = 2166136261;
  const mix = (n: number) => {
    h ^= n;
    h = Math.imul(h, 16777619) >>> 0;
  };
  for (const b of sim.balls ?? []) {
    mix(Math.round(b.x * 1000));
    mix(Math.round(b.y * 1000));
    mix(Math.round(b.vx * 1000));
    mix(Math.round(b.vy * 1000));
    for (let i = 0; i < b.color.length; i++) mix(b.color.charCodeAt(i));
  }
  return `${(sim.balls ?? []).length}:${h.toString(16)}`;
}
