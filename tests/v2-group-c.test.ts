import { describe, expect, it } from 'vitest';
import { createCanvas } from '@napi-rs/canvas';
import { bodySignature, harnessConfig, randomParams, runFor } from './v2harness';
import { qualityRun } from './v2-group-c.quality';
import { defaultTemplateSettings } from '../src/settings/defaults';
import { renderFrame } from '../src/engine/renderer/renderFrame';
import { PHYSICS_HZ } from '../src/engine/physics/world';
import { worldSize, type AspectRatio, type Difficulty, type TemplateParamsMap, type TemplateSettings, type V2TemplateId } from '../src/types/settings';
import type { TemplateDefinition } from '../src/templates/types';
import type { RigidSimulation } from '../src/engine/core/rigidSimulation';
import type { SimConfig } from '../src/types/simulation';
import { magnetArenaDefinition } from '../src/simulations/magnet-arena/definition';
import { MagnetArenaSimulation } from '../src/simulations/magnet-arena/simulation';
import { pinballDefinition } from '../src/simulations/pinball/definition';
import { PinballSimulation } from '../src/simulations/pinball/simulation';
import { towerCollapseDefinition } from '../src/simulations/tower-collapse/definition';
import { TowerCollapseSimulation } from '../src/simulations/tower-collapse/simulation';
import { chainReactionDefinition } from '../src/simulations/chain-reaction/definition';
import { ChainReactionSimulation } from '../src/simulations/chain-reaction/simulation';

type Sim = RigidSimulation<V2TemplateId>;
interface Entry {
  def: TemplateDefinition<V2TemplateId>;
  make: (cfg: SimConfig<V2TemplateId>) => Sim;
}
const DIFFS: Difficulty[] = ['easy', 'medium', 'hard'];

/* eslint-disable @typescript-eslint/no-explicit-any */
const ENTRIES: Entry[] = [
  { def: magnetArenaDefinition as any, make: (c) => new MagnetArenaSimulation(c as any) as unknown as Sim },
  { def: pinballDefinition as any, make: (c) => new PinballSimulation(c as any) as unknown as Sim },
  { def: towerCollapseDefinition as any, make: (c) => new TowerCollapseSimulation(c as any) as unknown as Sim },
  { def: chainReactionDefinition as any, make: (c) => new ChainReactionSimulation(c as any) as unknown as Sim },
];
/* eslint-enable @typescript-eslint/no-explicit-any */

function build(e: Entry, params: TemplateParamsMap[V2TemplateId], aspect: AspectRatio = '9:16', duration = 30): Sim {
  return e.make(harnessConfig(e.def, params, aspect, duration));
}

function settingsWith(e: Entry, params: TemplateParamsMap[V2TemplateId]): TemplateSettings {
  const s = defaultTemplateSettings('colour-takeover');
  return { ...s, params: params as never, appearance: { ...s.appearance, ...(e.def.appearance ?? {}) } } as TemplateSettings;
}

describe.each(ENTRIES.map((e) => [e.def.id, e] as const))('%s', (_id, e) => {
  const def = e.def;

  it('defaults are valid and randomize only produces valid parameter sets', () => {
    expect(def.validate(def.defaults)).toEqual([]);
    for (let i = 0; i < 40; i++) {
      const p = randomParams(def, 500 + i, DIFFS[i % 3]);
      expect(def.validate(p), `seed ${500 + i}`).toEqual([]);
      const d = def.describe(p);
      expect(d.primaryMechanic).toBeTruthy();
      expect(def.conceptName(p).length).toBeGreaterThan(3);
      expect(def.hooks(p).length).toBeGreaterThan(0);
    }
  });

  it('is deterministic for the same seed', () => {
    const p = randomParams(def, 91, 'medium');
    const a = build(e, p, '9:16', def.durationRange[0]);
    const b = build(e, p, '9:16', def.durationRange[0]);
    runFor(a, 8);
    runFor(b, 8);
    expect(bodySignature(a)).toBe(bodySignature(b));
    expect(a.metrics().events).toEqual(b.metrics().events);
  });

  it('passes the preflight rules (paced finish, hook, motion, speed) for defaults and random seeds at every duration', () => {
    const [lo, hi] = def.durationRange;
    const mid = Math.round((lo + hi) / 2);
    const runs: Array<{ seed: number; params: TemplateParamsMap[V2TemplateId]; dur: number }> = [
      { seed: 0, params: def.defaults, dur: lo },
      { seed: 0, params: def.defaults, dur: hi },
    ];
    [3, 14, 15, 92, 65, 7].forEach((seed, i) => runs.push({ seed, params: randomParams(def, seed, DIFFS[seed % 3]), dur: [lo, mid, hi][i % 3] }));
    for (const r of runs) {
      const sim = build(e, r.params, '9:16', r.dur);
      const t0 = performance.now();
      const q = qualityRun(sim, r.dur, def.limits.maxObjects);
      const ms = performance.now() - t0;
      const tag = `seed ${r.seed} @${r.dur}s`;
      expect(q.reasons, tag).toEqual([]);
      expect(sim.finished, tag).toBe(true);
      expect(q.finish, tag).toBeGreaterThanOrEqual(0.25 * r.dur);
      expect(q.finish, tag).toBeLessThanOrEqual(r.dur - 3.5 + 0.5);
      expect(sim.result()?.winner, tag).toBeTruthy();
      expect(ms, `${tag} cpu`).toBeLessThan(12000);
    }
  });

  it('runs in landscape and square too', () => {
    for (const aspect of ['1:1', '16:9'] as const) {
      const p = randomParams(def, 33, 'hard');
      const sim = build(e, p, aspect, def.durationRange[1]);
      const q = qualityRun(sim, def.durationRange[1], def.limits.maxObjects);
      expect(q.reasons, aspect).toEqual([]);
      expect(sim.finished, aspect).toBe(true);
    }
  });

  it('renders frames with the HUD in every aspect ratio', () => {
    for (const aspect of ['9:16', '1:1', '16:9'] as const) {
      const p = randomParams(def, 11, 'medium');
      const s = settingsWith(e, p);
      const sim = build(e, p, aspect, 30);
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
      for (const sec of [0.5, 6, 29]) {
        sim.advanceToStep(Math.round(sec * PHYSICS_HZ));
        renderFrame(ctx, sim, s, { width: c.width, height: c.height, worldWidth: world.width, worldHeight: world.height }, assets);
      }
    }
  });
});

// ---- template-specific behaviour ----------------------------------------------------------------------------
const magnetEntry = ENTRIES[0];
describe('magnet-arena behaviour', () => {
  it('collect: magnets absorb objects and the leader wins', () => {
    const p = { ...magnetArenaDefinition.defaults, objective: 'collect' as const, polarityFlip: 0 };
    const sim = build(magnetEntry, p, '9:16', 40) as unknown as MagnetArenaSimulation;
    runFor(sim, 40);
    expect(sim.collected).toBeGreaterThan(10);
    const best = Math.max(...sim.competitors.map((c) => c.score));
    expect(sim.result()!.winner).toBe(sim.competitors.find((c) => c.score === best)!.name);
  });
  it('polarity flips on schedule', () => {
    const p = { ...magnetArenaDefinition.defaults, polarityFlip: 2 };
    const sim = build(magnetEntry, p, '9:16', 30) as unknown as MagnetArenaSimulation;
    runFor(sim, 9);
    expect(sim.flips).toBe(4);
  });
  it('cluster: objects take the colour of the magnet that touched them', () => {
    const p = { ...magnetArenaDefinition.defaults, objective: 'cluster' as const };
    const sim = build(magnetEntry, p, '9:16', 30) as unknown as MagnetArenaSimulation;
    runFor(sim, 10);
    expect(sim.objs.filter((b) => b.team >= 0).length).toBeGreaterThan(5);
  });
});

const pinballEntry = ENTRIES[1];
describe('pinball behaviour', () => {
  it('launches balls on schedule and scores from bumpers', () => {
    const p = { ...pinballDefinition.defaults, launchInterval: 1 };
    const sim = build(pinballEntry, p, '9:16', 40) as unknown as PinballSimulation;
    runFor(sim, 6);
    expect(sim.launched).toBeGreaterThanOrEqual(5);
    runFor(sim, 10);
    expect(sim.competitors.reduce((s, c) => s + c.score, 0)).toBeGreaterThan(0);
  });
  it('flippers swing (kinematic angle changes)', () => {
    const sim = build(pinballEntry, { ...pinballDefinition.defaults, paddles: 'flippers' as const }, '9:16', 30) as unknown as PinballSimulation;
    const f = sim.paddles[0];
    const angles = new Set<number>();
    for (let i = 0; i < 20 * PHYSICS_HZ; i += 12) {
      sim.advanceToStep(i);
      angles.add(Math.round(f.angle * 10));
    }
    expect(angles.size).toBeGreaterThan(3);
  });
});

const towerEntry = ENTRIES[2];
describe('tower-collapse behaviour', () => {
  it('towers stand still before the first projectile', () => {
    const p = { ...towerCollapseDefinition.defaults, structure: 'column' as const, material: 'stone' as const };
    const sim = build(towerEntry, p, '9:16', 40) as unknown as TowerCollapseSimulation;
    runFor(sim, 1.2);
    expect(sim.fallen).toBe(0);
  });
  it('projectiles topple blocks and glass shatters', () => {
    const p = { ...towerCollapseDefinition.defaults, material: 'glass' as const, projectile: 'cannon' as const };
    const sim = build(towerEntry, p, '9:16', 45) as unknown as TowerCollapseSimulation;
    runFor(sim, 45);
    expect(sim.fallen).toBeGreaterThan(5);
    expect(sim.metrics().events.break ?? 0).toBeGreaterThan(0);
  });
});

const chainEntry = ENTRIES[3];
describe('chain-reaction behaviour', () => {
  it('stages trigger in order and the finale fires', () => {
    for (const seed of [1, 2, 3]) {
      const p = { ...randomParams(chainReactionDefinition, seed, 'medium') };
      const sim = build(chainEntry, p, '9:16', chainReactionDefinition.durationRange[1]) as unknown as ChainReactionSimulation;
      const order: number[] = [];
      let last = -1;
      for (let s = 0; s < chainReactionDefinition.durationRange[1] * PHYSICS_HZ; s += 60) {
        sim.advanceToStep(s);
        if (sim.stage !== last) {
          order.push(sim.stage);
          last = sim.stage;
        }
      }
      for (let i = 1; i < order.length; i++) expect(order[i]).toBeGreaterThan(order[i - 1]);
      expect(sim.finaleFired, `seed ${seed}`).toBe(true);
    }
  });
});
