import { describe, expect, it } from 'vitest';
import { createCanvas } from '@napi-rs/canvas';
import { bodySignature, harnessConfig, randomParams, runFor } from './v2harness';
import { renderFrame } from '../src/engine/renderer/renderFrame';
import { defaultTemplateSettings } from '../src/settings/defaults';
import { worldSize, type AspectRatio, type Difficulty, type TemplateParamsMap, type TemplateSettings, type V2TemplateId } from '../src/types/settings';
import type { TemplateDefinition } from '../src/templates/types';
import type { RigidSimulation } from '../src/engine/core/rigidSimulation';
import type { SimConfig } from '../src/types/simulation';
import { gravitySwitchDefinition } from '../src/simulations/gravity-switch/definition';
import { GravitySwitchSimulation } from '../src/simulations/gravity-switch/simulation';
import { blackHoleDefinition } from '../src/simulations/black-hole/definition';
import { BlackHoleSimulation } from '../src/simulations/black-hole/simulation';
import { ballSurvivalDefinition } from '../src/simulations/ball-survival/definition';
import { BallSurvivalSimulation } from '../src/simulations/ball-survival/simulation';
import { checkCompatibility } from '../src/engine/mechanics/registry';

type Sim = RigidSimulation<V2TemplateId>;
interface Entry<T extends V2TemplateId> {
  def: TemplateDefinition<T>;
  make: (c: SimConfig<T>) => Sim;
}

const ENTRIES = [
  { def: gravitySwitchDefinition, make: (c: SimConfig<'gravity-switch'>) => new GravitySwitchSimulation(c) as unknown as Sim },
  { def: blackHoleDefinition, make: (c: SimConfig<'black-hole'>) => new BlackHoleSimulation(c) as unknown as Sim },
  { def: ballSurvivalDefinition, make: (c: SimConfig<'ball-survival'>) => new BallSurvivalSimulation(c) as unknown as Sim },
] as unknown as Array<Entry<V2TemplateId>>;

const DIFFS: Difficulty[] = ['easy', 'medium', 'hard'];

function build<T extends V2TemplateId>(e: Entry<T>, params: TemplateParamsMap[T], aspect: AspectRatio = '9:16', duration = 30): Sim {
  return e.make(harnessConfig(e.def, params, aspect, duration));
}

describe.each(ENTRIES.map((e) => [e.def.id, e] as const))('%s', (_id, e) => {
  const def = e.def;

  it('defaults are valid and randomize produces valid, compatible parameter sets', () => {
    expect(def.validate(def.defaults)).toEqual([]);
    for (let i = 0; i < 40; i++) {
      const p = randomParams(def, 300 + i, DIFFS[i % 3]);
      expect(def.validate(p), `seed ${300 + i}`).toEqual([]);
      const d = def.describe(p);
      expect(checkCompatibility([d.primaryMechanic, ...d.secondaryMechanics]).problems).toEqual([]);
      expect(def.conceptName(p).length).toBeGreaterThan(3);
      expect(def.hooks(p).length).toBeGreaterThan(0);
    }
  });

  it('is deterministic for the same seed', () => {
    const p = randomParams(def, 91, 'medium');
    const a = build(e, p);
    const b = build(e, p);
    runFor(a, 10);
    runFor(b, 10);
    expect(bodySignature(a)).toBe(bodySignature(b));
    const c = build(e, { ...p, seed: p.seed + 1 });
    runFor(c, 10);
    expect(bodySignature(c)).not.toBe(bodySignature(a));
  });

  it('passes the preflight rules (pacing, hook, motion, cost) for defaults and random sets at every duration', () => {
    for (let s = 0; s < 8; s++) {
      const p = s === 0 ? { ...def.defaults } : randomParams(def, 500 + s * 17, DIFFS[s % 3]);
      const dur = [def.durationRange[0], Math.round((def.durationRange[0] + def.durationRange[1]) / 2), def.durationRange[1]][s % 3];
      const sim = build(e, p, '9:16', dur);
      sim.measure = true;
      runFor(sim, dur);
      const m = sim.metrics();
      const tag = `seed ${p.seed} dur ${dur} ${def.conceptName(p)}`;
      expect(m.invalid, tag).toBe(false);
      expect(sim.finished, tag).toBe(true);
      const r = sim.result()!;
      expect(r.winner, tag).toBeTruthy();
      expect(r.finishTime, tag).toBeGreaterThanOrEqual(dur * 0.25);
      expect(r.finishTime, tag).toBeLessThanOrEqual(dur - 3.5 + 0.5);
      expect(m.firstEventTime, tag).toBeGreaterThanOrEqual(0);
      expect(m.firstEventTime, tag).toBeLessThanOrEqual(5);
      const moving = m.samples.reduce((x, q) => x + (q.count ? q.moving / q.count : 0), 0) / m.samples.length;
      expect(moving, tag).toBeGreaterThanOrEqual(0.08);
      expect(m.stuckShare / m.samples.length, tag).toBeLessThanOrEqual(0.75);
      expect(m.stepMs / m.steps, tag).toBeLessThan(8);
      expect(m.maxCount, tag).toBeLessThanOrEqual(def.limits.maxObjects);
      const ev = Object.entries(m.events).filter(([k]) => k !== 'collision' && k !== 'finish' && k !== 'win');
      expect(ev.reduce((x, [, v]) => x + v, 0), tag).toBeGreaterThan(0);
    }
  });

  it('renders frames with the HUD in every aspect ratio', () => {
    for (const aspect of ['9:16', '1:1', '16:9'] as const) {
      const p = randomParams(def, 12, 'medium');
      const sim = build(e, p, aspect, 30);
      const s = defaultTemplateSettings('colour-takeover') as unknown as TemplateSettings;
      s.params = p as never;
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
      for (const sec of [0.5, 8, 29]) {
        runFor(sim, sec - sim.time);
        renderFrame(ctx, sim, s, { width: c.width, height: c.height, worldWidth: world.width, worldHeight: world.height }, assets);
      }
      expect(sim.hud()?.rows?.length).toBeGreaterThan(0);
    }
  });
});

describe('gravity-switch behaviour', () => {
  it('changes gravity direction at every interval and warns before it', () => {
    const p = { ...gravitySwitchDefinition.defaults, gravityMode: 'rotate' as const, switchInterval: 2, objective: 'compete' as const };
    const sim = new GravitySwitchSimulation(harnessConfig(gravitySwitchDefinition, p, '9:16', 40));
    const g0 = [sim.world.gravityX, sim.world.gravityY];
    expect(g0[1]).toBeGreaterThan(0);
    runFor(sim, 1.3);
    expect(sim.hud()?.status).toBe('Gravity shift!');
    runFor(sim, 1.5);
    expect(sim.gravity.changes).toBe(1);
    // rotated by 90°: gravity now points sideways
    expect(Math.abs(sim.world.gravityX)).toBeGreaterThan(Math.abs(sim.world.gravityY));
  });

  it('the escape objective is won by a team that gets balls out through the gap', () => {
    let escapes = 0;
    for (let s = 0; s < 4; s++) {
      const p = { ...gravitySwitchDefinition.defaults, seed: 40 + s, objective: 'escape' as const, arenaShape: 'circle' as const, teams: 2, initialBalls: 4 };
      const sim = new GravitySwitchSimulation(harnessConfig(gravitySwitchDefinition, p, '9:16', 55));
      runFor(sim, 55);
      expect(sim.finished).toBe(true);
      escapes += sim.competitors.reduce((a, c) => a + c.score, 0);
    }
    expect(escapes).toBeGreaterThan(0);
  });

  it('collect mode scores pickups', () => {
    const sim = new GravitySwitchSimulation(harnessConfig(gravitySwitchDefinition, { ...gravitySwitchDefinition.defaults, objective: 'collect' }, '9:16', 50));
    runFor(sim, 50);
    expect(sim.competitors.some((c) => c.score > 0)).toBe(true);
  });
});

describe('black-hole behaviour', () => {
  it('absorbs objects, grows and conserves the object count', () => {
    const p = { ...blackHoleDefinition.defaults, initialBalls: 120, collectors: 2, growth: true };
    const sim = new BlackHoleSimulation(harnessConfig(blackHoleDefinition, p, '9:16', 45));
    runFor(sim, 20);
    expect(sim.absorbed).toBeGreaterThan(20);
    expect(sim.absorbed + sim.objs.length + sim.toSpawn).toBe(120);
    expect(Math.max(...sim.holes.map((h) => h.r))).toBeGreaterThan(24);
  });

  it('with one hole the stream is eventually swallowed', () => {
    const p = { ...blackHoleDefinition.defaults, collectors: 1, initialBalls: 100, stream: 'burst' as const, attraction: 1.5, collectorMotion: 'static' as const };
    const sim = new BlackHoleSimulation(harnessConfig(blackHoleDefinition, p, '9:16', 50));
    runFor(sim, 50);
    expect(sim.finished).toBe(true);
    expect(sim.absorbed).toBeGreaterThan(60);
  });
});

describe('ball-survival behaviour', () => {
  it('eliminates competitors over time in every arena mode', () => {
    for (const arenaMode of ['shrinking-circle', 'shrinking-polygon', 'platforms', 'hazard-field'] as const) {
      const p = { ...ballSurvivalDefinition.defaults, arenaMode, gravity: arenaMode === 'platforms' ? 1200 : 0, initialBalls: 6 };
      const sim = new BallSurvivalSimulation(harnessConfig(ballSurvivalDefinition, p, '9:16', 45));
      runFor(sim, 45);
      expect(sim.finished, arenaMode).toBe(true);
      const out = sim.competitors.filter((c) => c.outTime >= 0).length;
      expect(out, arenaMode).toBeGreaterThanOrEqual(3);
      expect(sim.metrics().events.eliminate ?? 0, arenaMode).toBeGreaterThan(0);
    }
  });

  it('the shrinking arena gets smaller', () => {
    const sim = new BallSurvivalSimulation(harnessConfig(ballSurvivalDefinition, ballSurvivalDefinition.defaults, '9:16', 40));
    const r0 = sim.arena!.radius;
    runFor(sim, 10);
    expect(sim.arena!.radius).toBeLessThan(r0 - 50);
  });
});
