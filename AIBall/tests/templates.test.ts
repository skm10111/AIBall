import { describe, expect, it } from 'vitest';
import { createCanvas } from '@napi-rs/canvas';
import { V2_TEMPLATE_IDS, TEMPLATE_IDS, type TemplateId } from '../src/types/settings';
import { templateDef } from '../src/templates/catalog';
import { defaultTemplateSettings } from '../src/settings/defaults';
import { createSimulation } from '../src/simulations/registry';
import { renderFrame } from '../src/engine/renderer/renderFrame';
import { worldSize } from '../src/types/settings';
import { Rng } from '../src/utils/random';
import type { RigidSimulation } from '../src/engine/core/rigidSimulation';
import type { Difficulty, TemplateSettings, V2TemplateId } from '../src/types/settings';

type Sim = RigidSimulation<V2TemplateId>;
import { PHYSICS_HZ } from '../src/engine/physics/world';

const DIFFS: Difficulty[] = ['easy', 'medium', 'hard'];

function randomSettings(t: TemplateId, seed: number, difficulty: Difficulty): TemplateSettings {
  const def = templateDef(t);
  const s = defaultTemplateSettings(t);
  const p = def.randomize({ rng: new Rng(seed), difficulty, allowedObjects: [], avoidMechanics: new Set(), avoidEnvironments: new Set() });
  s.params = { ...p, seed } as never;
  return s;
}

function signature(outer: Sim): string {
  // competitions are wrapped in the pick-one countdown: compare the physics of the wrapped template
  const sim = ((outer as unknown as { inner?: Sim }).inner ?? outer) as Sim;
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

function run(sim: Sim, seconds: number): void {
  sim.advanceToStep(Math.round(seconds * PHYSICS_HZ));
}

describe('template catalog', () => {
  it('has a definition with consistent metadata for every template id', () => {
    for (const t of TEMPLATE_IDS) {
      const d = templateDef(t);
      expect(d.id).toBe(t);
      expect(d.name.length).toBeGreaterThan(2);
      expect(d.durationRange[0]).toBeLessThan(d.durationRange[1]);
      expect(d.validate(d.defaults as never)).toEqual([]);
    }
  });
});

describe.each(V2_TEMPLATE_IDS.map((t) => [t]))('%s', (t) => {
  const def = templateDef(t);

  it('randomizes only valid parameter sets', () => {
    for (let i = 0; i < 60; i++) {
      const s = randomSettings(t, 1000 + i, DIFFS[i % 3]);
      expect(def.validate(s.params as never), `seed ${1000 + i}`).toEqual([]);
      const d = def.describe(s.params as never);
      expect(d.primaryMechanic).toBeTruthy();
      expect(def.conceptName(s.params as never).length).toBeGreaterThan(3);
      expect(def.hooks(s.params as never).length).toBeGreaterThan(0);
    }
  });

  it('is deterministic for the same seed', () => {
    const s = randomSettings(t, 77, 'medium');
    const dur = def.durationRange[0];
    const a = createSimulation(t, s, '9:16', dur) as unknown as Sim;
    const b = createSimulation(t, s, '9:16', dur) as unknown as Sim;
    run(a, 8);
    run(b, 8);
    expect(signature(a)).toBe(signature(b));
  });

  it('plays out to a result within the duration, without invalid physics', () => {
    for (const seed of [5, 6, 7]) {
      const s = randomSettings(t, seed, DIFFS[seed % 3]);
      const dur = def.durationRange[1];
      const sim = createSimulation(t, s, '9:16', dur) as unknown as Sim;
      run(sim, dur);
      const m = sim.metrics();
      expect(m.invalid, `seed ${seed}`).toBe(false);
      expect(sim.finished, `seed ${seed} finished`).toBe(true);
      expect(sim.result()?.winner, `seed ${seed} winner`).toBeTruthy();
      expect(
        Object.values(m.events).reduce((x: number, y: number) => x + y, 0),
        `seed ${seed} events`,
      ).toBeGreaterThan(0);
      expect(m.maxCount).toBeLessThanOrEqual(def.limits.maxObjects);
    }
  });

  it('renders frames with the HUD in every aspect ratio', () => {
    for (const aspect of ['9:16', '1:1', '16:9'] as const) {
      const s = randomSettings(t, 11, 'medium');
      const sim = createSimulation(t, s, aspect, 30);
      const world = worldSize(aspect);
      const c = createCanvas(Math.round(world.width / 4), Math.round(world.height / 4));
      const ctx = c.getContext('2d') as unknown as CanvasRenderingContext2D;
      const assets = {
        createSurface: (w: number, h: number) => {
          const k = createCanvas(Math.max(1, w), Math.max(1, h));
          return { canvas: k as unknown as CanvasImageSource, ctx: k.getContext('2d') as unknown as CanvasRenderingContext2D };
        },
        cache: new Map(),
      };
      for (const sec of [0.5, 6]) {
        sim.advanceToStep(Math.round(sec * PHYSICS_HZ));
        renderFrame(ctx, sim, s, { width: c.width, height: c.height, worldWidth: world.width, worldHeight: world.height }, assets);
      }
    }
  });
});
