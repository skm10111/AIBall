import { describe, expect, it } from 'vitest';
import { createCanvas } from '@napi-rs/canvas';
import { renderFrame } from '../src/engine/renderer/renderFrame';
import { defaultTemplateSettings } from '../src/settings/defaults';
import { worldSize, type Difficulty, type V2TemplateId } from '../src/types/settings';
import type { SimConfig } from '../src/types/simulation';
import type { TemplateDefinition } from '../src/templates/types';
import type { RigidSimulation } from '../src/engine/core/rigidSimulation';
import { PHYSICS_HZ } from '../src/engine/physics/world';
import { bodySignature, harnessConfig, randomParams, runFor } from './v2harness';
import { ballRaceDefinition } from '../src/simulations/ball-race/definition';
import { BallRaceSimulation } from '../src/simulations/ball-race/simulation';
import { escapeRaceDefinition } from '../src/simulations/escape-race/definition';
import { EscapeRaceSimulation } from '../src/simulations/escape-race/simulation';
import { plinkoDefinition } from '../src/simulations/plinko/definition';
import { PlinkoSimulation } from '../src/simulations/plinko/simulation';
import { portalMazeDefinition } from '../src/simulations/portal-maze/definition';
import { PortalMazeSimulation } from '../src/simulations/portal-maze/simulation';

type Sim = RigidSimulation<V2TemplateId>;
interface Entry {
  def: TemplateDefinition<V2TemplateId>;
  make: (c: SimConfig<V2TemplateId>) => Sim;
}

const ENTRIES: Entry[] = [
  { def: ballRaceDefinition as unknown as TemplateDefinition<V2TemplateId>, make: (c) => new BallRaceSimulation(c as SimConfig<'ball-race'>) as unknown as Sim },
  { def: escapeRaceDefinition as unknown as TemplateDefinition<V2TemplateId>, make: (c) => new EscapeRaceSimulation(c as SimConfig<'escape-race'>) as unknown as Sim },
  { def: plinkoDefinition as unknown as TemplateDefinition<V2TemplateId>, make: (c) => new PlinkoSimulation(c as SimConfig<'plinko'>) as unknown as Sim },
  { def: portalMazeDefinition as unknown as TemplateDefinition<V2TemplateId>, make: (c) => new PortalMazeSimulation(c as SimConfig<'portal-maze'>) as unknown as Sim },
];
const DIFFS: Difficulty[] = ['easy', 'medium', 'hard'];
const ONLY = process.env.GROUP_A_ONLY;

for (const { def, make } of ENTRIES.filter((e) => !ONLY || e.def.id === ONLY)) {
  describe(def.id, () => {
    it('defaults are valid and randomize only produces valid parameter sets', () => {
      expect(def.validate(def.defaults)).toEqual([]);
      for (let i = 0; i < 40; i++) {
        const p = randomParams(def, 500 + i, DIFFS[i % 3]);
        expect(def.validate(p), `seed ${500 + i}`).toEqual([]);
        expect(def.describe(p).primaryMechanic).toBeTruthy();
        expect(def.conceptName(p).length).toBeGreaterThan(3);
        expect(def.hooks(p).length).toBeGreaterThan(0);
      }
    });

    it('is deterministic', () => {
      const p = randomParams(def, 42, 'medium');
      const a = make(harnessConfig(def, p, '9:16', 40));
      const b = make(harnessConfig(def, p, '9:16', 40));
      runFor(a, 10);
      runFor(b, 10);
      expect(bodySignature(a)).toBe(bodySignature(b));
    });

    it('resolves inside the video for random seeds and passes the pacing rules', () => {
      for (const seed of [1, 2, 3, 4, 5, 6]) {
        const p = seed === 6 ? { ...def.defaults } : randomParams(def, seed, DIFFS[seed % 3]);
        const dur = seed % 3 === 0 ? def.durationRange[0] : seed % 3 === 1 ? def.durationRange[1] : Math.round((def.durationRange[0] + def.durationRange[1]) / 2);
        const sim = make(harnessConfig(def, p, seed % 2 ? '9:16' : '16:9', dur));
        runFor(sim, dur);
        const m = sim.metrics();
        expect(m.invalid, `seed ${seed}`).toBe(false);
        expect(sim.finished, `seed ${seed} ${JSON.stringify(p)}`).toBe(true);
        expect(sim.result()?.winner).toBeTruthy();
        // preflight pacing rules
        expect(sim.result()!.finishTime, `seed ${seed} too early`).toBeGreaterThanOrEqual(0.25 * dur);
        expect(sim.result()!.finishTime).toBeLessThanOrEqual(sim.deadline + 0.5);
        expect(m.firstEventTime).toBeGreaterThanOrEqual(0);
        expect(m.firstEventTime).toBeLessThanOrEqual(5);
        const moving = m.samples.reduce((a, x) => a + (x.count ? x.moving / x.count : 0), 0) / Math.max(1, m.samples.length);
        expect(moving).toBeGreaterThanOrEqual(0.08);
        expect(m.stuckShare / Math.max(1, m.samples.length)).toBeLessThanOrEqual(0.75);
        expect(Object.values(m.events).reduce((x: number, y: number) => x + y, 0)).toBeGreaterThan(0);
        expect(m.maxCount).toBeLessThanOrEqual(def.limits.maxObjects);
      }
    });

    it('renders in every aspect ratio', () => {
      for (const aspect of ['9:16', '1:1', '16:9'] as const) {
        const p = randomParams(def, 9, 'medium');
        const sim = make(harnessConfig(def, p, aspect, 30));
        const s = defaultTemplateSettings('colour-takeover');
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
        for (const sec of [0.5, 5]) {
          sim.advanceToStep(Math.round(sec * PHYSICS_HZ));
          renderFrame(ctx, sim, s, { width: c.width, height: c.height, worldWidth: world.width, worldHeight: world.height }, assets);
        }
      }
    });
  });
}

describe('template behaviour', () => {
  it('ball race: finish order follows finish times and elimination removes racers', () => {
    for (const trackType of ['zigzag', 'shaft', 'serpentine', 'spiral', 'circular'] as const) {
      const p = { ...ballRaceDefinition.defaults, trackType, initialBalls: 5, teamMode: false, elimination: true };
      const sim = new BallRaceSimulation(harnessConfig(ballRaceDefinition, p, '9:16', 40));
      runFor(sim, 40);
      expect(sim.finished, trackType).toBe(true);
      const done = sim.racers.filter((r) => r.finished).sort((a, b) => a.place - b.place);
      for (let i = 1; i < done.length; i++) expect(done[i].comp.finishTime).toBeGreaterThanOrEqual(done[i - 1].comp.finishTime);
      expect(sim.racers.filter((r) => r.out).length, trackType).toBeGreaterThan(0);
      expect(sim.metrics().events.eliminate).toBeGreaterThan(0);
    }
  });

  it('ball race: team mode awards points by place to two teams', () => {
    const p = { ...ballRaceDefinition.defaults, initialBalls: 6, teamMode: true, elimination: false };
    const sim = new BallRaceSimulation(harnessConfig(ballRaceDefinition, p, '9:16', 45));
    runFor(sim, 45);
    expect(sim.competitors.length).toBe(2);
    expect(sim.competitors[0].score + sim.competitors[1].score).toBeGreaterThan(0);
    expect(sim.result()?.summary).toContain('team points');
  });

  it('escape race: nobody escapes before the exit ring opens', () => {
    for (const seed of [3, 8, 13, 21]) {
      for (const ringShape of ['circle', 'hexagon', 'square'] as const) {
        const p = { ...randomParams(escapeRaceDefinition, seed, 'hard'), ringShape, breakableRings: false };
        const sim = new EscapeRaceSimulation(harnessConfig(escapeRaceDefinition, p, '9:16', 40));
        runFor(sim, 40);
        const first = Math.min(...sim.competitors.filter((c) => c.finishTime >= 0).map((c) => c.finishTime));
        if (Number.isFinite(first)) expect(first, `${seed} ${ringShape}`).toBeGreaterThanOrEqual(sim.deadline * 0.5 - 0.01);
        expect(sim.finished).toBe(true);
      }
    }
  });

  it('plinko: every dropped ball is scored exactly once', () => {
    const p = { ...plinkoDefinition.defaults, initialBalls: 4, ballsPerRound: 3, rounds: 3, eliminateLowest: false, slotStyle: 'points' as const };
    const sim = new PlinkoSimulation(harnessConfig(plinkoDefinition, p, '9:16', 40));
    runFor(sim, 40);
    expect(sim.landed).toBe(4 * 3 * sim.rounds);
    expect(sim.metrics().events.score).toBe(sim.landed);
    expect(sim.competitors.every((c) => c.score > 0)).toBe(true);
  });

  it('plinko: knockout eliminates the lowest scorer after each round', () => {
    const p = { ...plinkoDefinition.defaults, initialBalls: 5, rounds: 4, eliminateLowest: true };
    const sim = new PlinkoSimulation(harnessConfig(plinkoDefinition, p, '9:16', 50));
    runFor(sim, 50);
    expect(sim.competitors.filter((c) => c.outTime >= 0).length).toBe(Math.min(3, sim.rounds - 1));
  });

  it('portal maze: every cell is connected to the exit and portals are used', () => {
    let teleports = 0;
    for (const seed of [1, 2, 3, 4, 5]) {
      const p = { ...randomParams(portalMazeDefinition, seed, 'medium'), portalPairs: 3 };
      const sim = new PortalMazeSimulation(harnessConfig(portalMazeDefinition, p, '9:16', 45));
      expect(sim.dist.every((d) => d < 1e9), `seed ${seed}`).toBe(true);
      // two-way portals pair up; one-way portals never lead back
      for (const [a, b] of sim.portalOf) expect(sim.portalOf.get(b)).toBe(p.oneWayPortals ? undefined : a);
      runFor(sim, 45);
      teleports += sim.metrics().events.portal ?? 0;
      expect(sim.finished).toBe(true);
    }
    expect(teleports).toBeGreaterThan(0);
  });
});
