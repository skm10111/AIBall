import { describe, expect, it } from 'vitest';
import { createCanvas } from '@napi-rs/canvas';
import { bodySignature, harnessConfig, randomParams, runFor } from './v2harness';
import { renderFrame } from '../src/engine/renderer/renderFrame';
import { defaultTemplateSettings } from '../src/settings/defaults';
import { worldSize, type AspectRatio, type Difficulty, type V2TemplateId, type TemplateParamsMap, type TemplateSettings } from '../src/types/settings';
import type { TemplateDefinition } from '../src/templates/types';
import type { RigidSimulation } from '../src/engine/core/rigidSimulation';
import type { SimConfig } from '../src/types/simulation';
import { polygonCentroid, shapeArea } from '../src/engine/rigid/shapes';
import { cutMultiplyDefinition } from '../src/simulations/cut-multiply/definition';
import { CutMultiplySimulation } from '../src/simulations/cut-multiply/simulation';
import { dropMergeDefinition } from '../src/simulations/drop-merge/definition';
import { DropMergeSimulation } from '../src/simulations/drop-merge/simulation';
import { shapeEvolutionDefinition } from '../src/simulations/shape-evolution/definition';
import { ShapeEvolutionSimulation } from '../src/simulations/shape-evolution/simulation';
import { breakWallsDefinition } from '../src/simulations/break-walls/definition';
import { BreakWallsSimulation } from '../src/simulations/break-walls/simulation';

type Sim = RigidSimulation<V2TemplateId>;
interface Entry<T extends V2TemplateId = V2TemplateId> {
  def: TemplateDefinition<T>;
  make: (c: SimConfig<T>) => Sim;
}

const ENTRIES: Entry[] = [
  { def: cutMultiplyDefinition, make: (c: SimConfig) => new CutMultiplySimulation(c as SimConfig<'cut-multiply'>) },
  { def: dropMergeDefinition, make: (c: SimConfig) => new DropMergeSimulation(c as SimConfig<'drop-merge'>) },
  { def: shapeEvolutionDefinition, make: (c: SimConfig) => new ShapeEvolutionSimulation(c as SimConfig<'shape-evolution'>) },
  { def: breakWallsDefinition, make: (c: SimConfig) => new BreakWallsSimulation(c as SimConfig<'break-walls'>) },
] as unknown as Entry[];

const DIFFS: Difficulty[] = ['easy', 'medium', 'hard'];

function build<T extends V2TemplateId>(e: Entry<T>, params: TemplateParamsMap[T], aspect: AspectRatio = '9:16', duration = 30): Sim {
  return e.make(harnessConfig(e.def, params, aspect, duration));
}

function nodeAssets() {
  return {
    createSurface: (w: number, h: number) => {
      const k = createCanvas(Math.max(1, w), Math.max(1, h));
      return { canvas: k as unknown as CanvasImageSource, ctx: k.getContext('2d') as unknown as CanvasRenderingContext2D };
    },
    cache: new Map(),
  };
}

describe.each(ENTRIES.map((e) => [e.def.id, e] as const))('%s (group B)', (_id, e) => {
  const def = e.def;

  it('randomizes valid, describable parameter sets', () => {
    for (let i = 0; i < 40; i++) {
      const p = randomParams(def, 500 + i, DIFFS[i % 3]);
      expect(def.validate(p), `seed ${500 + i}`).toEqual([]);
      expect(def.describe(p).primaryMechanic).toBeTruthy();
      expect(def.conceptName(p).length).toBeGreaterThan(3);
      expect(def.hooks(p).length).toBeGreaterThan(0);
    }
    expect(def.validate(def.defaults)).toEqual([]);
  });

  it('is deterministic', () => {
    const p = randomParams(def, 31, 'medium');
    const a = build(e, p);
    const b = build(e, p);
    runFor(a, 7);
    runFor(b, 7);
    expect(bodySignature(a)).toBe(bodySignature(b));
  });

  it('passes the preflight rules (pacing, hook, motion, cost) for defaults and random seeds at every duration', () => {
    const [d0, d1] = def.durationRange;
    const cases: Array<[TemplateParamsMap[V2TemplateId], number, string]> = [
      [def.defaults, d0, 'defaults'],
      [def.defaults, d1, 'defaults'],
    ];
    for (const seed of [3, 4, 5, 6]) cases.push([randomParams(def, seed, DIFFS[seed % 3]), seed % 2 ? d1 : d0, `seed ${seed}`]);
    cases.push([randomParams(def, 8, 'hard'), Math.round((d0 + d1) / 2), 'seed 8']);
    for (const [p, dur, label] of cases) {
      const sim = build(e, p, '9:16', dur);
      const t0 = performance.now();
      runFor(sim, dur);
      const stepMs = (performance.now() - t0) / (dur * 240);
      const m = sim.metrics();
      const tag = `${label} @ ${dur}s`;
      const deadline = dur - 3.5;
      expect(m.invalid, `${tag} invalid`).toBe(false);
      expect(sim.finished, `${tag} finished`).toBe(true);
      const r = sim.result()!;
      expect(r.winner, `${tag} winner`).toBeTruthy();
      expect(r.finishTime, `${tag} too early`).toBeGreaterThanOrEqual(dur * 0.25);
      expect(r.finishTime, `${tag} too late`).toBeLessThanOrEqual(deadline + 0.5);
      expect(m.firstEventTime, `${tag} hook`).toBeGreaterThanOrEqual(0);
      expect(m.firstEventTime, `${tag} hook`).toBeLessThanOrEqual(5);
      const moving = m.samples.reduce((x, smp) => x + (smp.count ? smp.moving / smp.count : 0), 0) / m.samples.length;
      expect(moving, `${tag} moving`).toBeGreaterThanOrEqual(0.08);
      expect(m.stuckShare / m.samples.length, `${tag} stuck`).toBeLessThanOrEqual(0.75);
      expect(m.maxCount).toBeLessThanOrEqual(def.limits.maxObjects);
      expect(stepMs, `${tag} ms/step`).toBeLessThan(8);
    }
  }, 120_000);

  it('renders in every aspect ratio', () => {
    for (const aspect of ['9:16', '1:1', '16:9'] as const) {
      const p = randomParams(def, 12, 'medium');
      const sim = build(e, p, aspect, 30);
      const s = defaultTemplateSettings('colour-takeover') as unknown as TemplateSettings;
      s.params = p as never;
      const world = worldSize(aspect);
      const c = createCanvas(Math.round(world.width / 4), Math.round(world.height / 4));
      const ctx = c.getContext('2d') as unknown as CanvasRenderingContext2D;
      const assets = nodeAssets();
      for (const sec of [0.5, 5]) {
        runFor(sim, sec);
        renderFrame(ctx, sim, s, { width: c.width, height: c.height, worldWidth: world.width, worldHeight: world.height }, assets);
      }
      expect(sim.hud()).toBeTruthy();
    }
  });
});

describe('cut-multiply behaviour', () => {
  it('slices polygons geometrically without creating area', () => {
    const p = { ...cutMultiplyDefinition.defaults, objectType: 'square' as const, splitRule: 'halves' as const, growth: false, ballCollisions: false, initialBalls: 2 };
    const sim = build({ def: cutMultiplyDefinition, make: (c) => new CutMultiplySimulation(c) } as Entry<'cut-multiply'>, p) as CutMultiplySimulation;
    const area0 = sim.objs.reduce((a, b) => a + shapeArea(b.shape), 0);
    runFor(sim, 12);
    expect(sim.splits).toBeGreaterThan(3);
    expect(sim.objs.length).toBeGreaterThan(4);
    const area1 = sim.objs.reduce((a, b) => a + (b.shape.kind === 'poly' ? Math.abs(polygonCentroid(b.shape.v).area) : shapeArea(b.shape)), 0);
    expect(area1).toBeLessThanOrEqual(area0 * 1.01);
    expect(area1).toBeGreaterThan(area0 * 0.97);
  });

  it('copies-based rules multiply the count', () => {
    const p = { ...cutMultiplyDefinition.defaults, objectType: 'circle' as const, splitRule: 'thirds' as const, initialBalls: 1 };
    const sim = new CutMultiplySimulation(harnessConfig(cutMultiplyDefinition, p));
    runFor(sim, 10);
    expect(sim.objs.length).toBeGreaterThanOrEqual(3);
    expect(sim.metrics().events.split).toBeGreaterThan(0);
  });
});

describe('drop-merge behaviour', () => {
  it('merges two equal objects into the next level', () => {
    const sim = new DropMergeSimulation(harnessConfig(dropMergeDefinition, { ...dropMergeDefinition.defaults, dropRate: 0.3 }));
    // two level-1 objects dropped onto each other in the middle of the cup
    const s = sim as unknown as { makeLevel(l: number, x: number, y: number): unknown };
    s.makeLevel(1, 540, 1200);
    s.makeLevel(1, 540, 1100);
    runFor(sim, 2);
    expect(sim.objs.some((b) => b.level === 2)).toBe(true);
    expect(sim.merges).toBeGreaterThanOrEqual(1);
  });

  it('never creates the final level in the first part of the video', () => {
    for (const seed of [1, 9]) {
      const sim = new DropMergeSimulation(harnessConfig(dropMergeDefinition, randomParams(dropMergeDefinition, seed), '9:16', 40));
      runFor(sim, (40 - 3.5) * 0.44);
      expect(sim.best).toBeLessThan(sim.finalLevel);
    }
  });
});

describe('shape-evolution behaviour', () => {
  it('evolves shapes through the sequence and changes their collision shape', () => {
    const sim = new ShapeEvolutionSimulation(harnessConfig(shapeEvolutionDefinition, { ...shapeEvolutionDefinition.defaults, trigger: 'wall', hitsPerStage: 1 }, '9:16', 40));
    const kinds0 = sim.objs.map((b) => b.kind);
    runFor(sim, 10);
    expect(sim.evolutions).toBeGreaterThan(0);
    expect(sim.objs.some((b, i) => b.kind !== kinds0[i])).toBe(true);
    expect(sim.stage.some((s) => s > 0)).toBe(true);
  });

  it('every trigger type produces evolutions', () => {
    for (const trigger of ['wall', 'collision', 'gate', 'zone', 'collect', 'rotation', 'speed'] as const) {
      const sim = new ShapeEvolutionSimulation(harnessConfig(shapeEvolutionDefinition, { ...shapeEvolutionDefinition.defaults, trigger, initialBalls: 4 }, '9:16', 40));
      runFor(sim, 36);
      expect(sim.evolutions, trigger).toBeGreaterThan(2);
    }
  });
});

describe('break-walls behaviour', () => {
  it('damages and breaks blocks and advances stages', () => {
    const sim = new BreakWallsSimulation(harnessConfig(breakWallsDefinition, { ...breakWallsDefinition.defaults, stages: 2 }, '9:16', 40));
    const n0 = sim.blocks.length;
    expect(n0).toBeGreaterThan(5);
    runFor(sim, 20);
    expect(sim.broken).toBeGreaterThan(0);
    expect(sim.metrics().events.break).toBeGreaterThan(0);
    runFor(sim, 16.5);
    expect(sim.finished).toBe(true);
    expect(sim.clearedShare()).toBeGreaterThan(0.95);
  });

  it('builds every layout', () => {
    for (const layout of ['rings', 'bricks', 'blocks'] as const) {
      const sim = new BreakWallsSimulation(harnessConfig(breakWallsDefinition, { ...breakWallsDefinition.defaults, layout }, '1:1'));
      expect(sim.blocks.length, layout).toBeGreaterThan(5);
    }
  });
});
