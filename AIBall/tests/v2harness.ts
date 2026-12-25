import { defaultTemplateSettings } from '../src/settings/defaults';
import { worldSize, type AspectRatio, type Difficulty, type V2TemplateId, type TemplateParamsMap } from '../src/types/settings';
import type { SimConfig } from '../src/types/simulation';
import type { TemplateDefinition } from '../src/templates/types';
import type { RigidSimulation } from '../src/engine/core/rigidSimulation';
import { PHYSICS_HZ } from '../src/engine/physics/world';
import { Rng } from '../src/utils/random';

/**
 * Builds a V2 simulation straight from its definition + class, without the catalog / registry.
 * Used while a template is being developed; the shared tests/templates.test.ts covers wired templates.
 */
export function harnessConfig<T extends V2TemplateId>(def: TemplateDefinition<T>, params: TemplateParamsMap[T], aspect: AspectRatio = '9:16', duration = 30): SimConfig<T> {
  const base = defaultTemplateSettings('colour-takeover');
  return { params, appearance: { ...base.appearance, ...(def.appearance ?? {}) }, world: worldSize(aspect), duration } as SimConfig<T>;
}

export function randomParams<T extends V2TemplateId>(def: TemplateDefinition<T>, seed: number, difficulty: Difficulty = 'medium'): TemplateParamsMap[T] {
  const p = def.randomize({ rng: new Rng(seed), difficulty, allowedObjects: [], avoidMechanics: new Set(), avoidEnvironments: new Set() });
  return { ...p, seed };
}

export function runFor(sim: RigidSimulation<V2TemplateId>, seconds: number): void {
  sim.advanceToStep(sim.stepIndex + Math.round(seconds * PHYSICS_HZ));
}

export function bodySignature(sim: RigidSimulation<V2TemplateId>): string {
  let h = 2166136261;
  const mix = (n: number) => {
    h ^= n | 0;
    h = Math.imul(h, 16777619) >>> 0;
  };
  for (const b of sim.world.bodies) {
    mix(Math.round(b.x * 1000));
    mix(Math.round(b.y * 1000));
    mix(Math.round(b.angle * 1000));
    mix(b.team);
  }
  return `${sim.world.bodies.length}:${h}`;
}
