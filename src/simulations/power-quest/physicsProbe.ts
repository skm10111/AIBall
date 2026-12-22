/**
 * Development-only physics probe for Power Quest races (and Smart Power Grid, which shares the physics).
 * Never used by production rendering: tests and `scripts/physics-check.ts` attach it to a simulation.
 *
 * It watches every racing ball each physics step. A ball that was rolling DOWN a sloped surface and is
 * moving UP the same slope one step later is a direction reversal. Each reversal is attributed to a
 * legitimate cause (ball collision, moving obstacle, book effect, a new surface, the anti-stuck rule) or
 * reported as unexplained, with the data needed to debug it.
 */
import type { Body } from '../../engine/rigid/body';
import type { PowerQuestSimulation, Support } from './simulation';

export type ReversalCause = 'ball collision' | 'moving obstacle' | 'book effect' | 'corner / second surface' | 'surface change' | 'anti-stuck rule' | 'unexplained';

/** a captured direction reversal (all values at the step it was detected) */
export interface Reversal {
  cause: ReversalCause;
  step: number;
  time: number;
  hero: number;
  name: string;
  prevX: number;
  prevY: number;
  x: number;
  y: number;
  prevVx: number;
  prevVy: number;
  vx: number;
  vy: number;
  angularVelocity: number;
  /** change of velocity over the step, per second */
  ax: number;
  ay: number;
  gravityX: number;
  gravityY: number;
  gravityScale: number;
  /** surface normal (surface → ball) and downhill tangent */
  normal: [number, number];
  tangent: [number, number];
  slopeDeg: number;
  /** speed along the previous downhill tangent before → after */
  alongBefore: number;
  alongAfter: number;
  contacts: string[];
  substeps: number;
  dt: number;
}

export interface ProbeStats {
  steps: number;
  reversals: Reversal[];
  byCause: Partial<Record<ReversalCause, number>>;
  kicks: number;
  kicksUphill: number;
  maxSpeed: number;
  invalid: boolean;
  /** a ball outside the track walls, or below the arena floor */
  outOfBounds: number;
  /** largest overlap of a ball into track geometry seen (px) */
  maxPenetration: number;
  /** all balls reached the finish */
  completed: boolean;
}

interface Prev {
  slope: boolean;
  tx: number;
  ty: number;
  along: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

const near = (a: Body, b: Body, d: number) => Math.hypot(a.x - b.x, a.y - b.y) < d;

/** Attach to a simulation that has not run yet; call `step()` after each physics step, then `stats()`. */
export class PhysicsProbe {
  private prev: Prev[];
  private kickAt = new Map<number, number>();
  private s: ProbeStats = { steps: 0, reversals: [], byCause: {}, kicks: 0, kicksUphill: 0, maxSpeed: 0, invalid: false, outOfBounds: 0, maxPenetration: 0, completed: false };

  constructor(private sim: PowerQuestSimulation) {
    this.prev = sim.heroes.map(() => ({ slope: false, tx: 0, ty: 0, along: 0, x: 0, y: 0, vx: 0, vy: 0 }));
    sim.onKick = (hi: number, sup: Support) => {
      this.kickAt.set(hi, sim.stepIndex);
      this.s.kicks++;
      const b = sim.heroes[hi].body;
      // after the kick: moving against the slope it rests on?
      if (sup.slope && !sup.wedged && b.vx * sup.tx + b.vy * sup.ty < -20) this.s.kicksUphill++;
    };
  }

  /** inspect the state after a physics step */
  step(): void {
    const sim = this.sim;
    const s = this.s;
    s.steps++;
    if (sim.world.invalid) s.invalid = true;
    const r = sim.r;
    for (const m of sim.world.contacts) {
      const ball = m.a.team >= 0 && m.a.type === 'dynamic' ? m.a : m.b.team >= 0 && m.b.type === 'dynamic' ? m.b : null;
      const other = ball === m.a ? m.b : m.a;
      if (!ball || other.type === 'dynamic' || other.sensor) continue;
      for (let k = 0; k < m.count; k++) s.maxPenetration = Math.max(s.maxPenetration, m.p[k].depth);
    }
    sim.heroes.forEach((h, i) => {
      const b = h.body;
      const p = this.prev[i];
      s.maxSpeed = Math.max(s.maxSpeed, Math.hypot(b.vx, b.vy));
      if (b.x < sim.x0 - r * 3 || b.x > sim.x1 + r * 3) s.outOfBounds++;
      const free = h.arrived < 0 && !sim.isFlying(b) && !sim.isGhost(b);
      const sup = free ? sim.support(b) : null;
      if (sup && p.slope && sup.slope && p.along > 20) {
        const along = b.vx * p.tx + b.vy * p.ty;
        if (along < -20) this.record(i, b, p, sup, along);
      }
      p.slope = !!sup?.slope;
      p.tx = sup?.tx ?? 0;
      p.ty = sup?.ty ?? 0;
      p.along = sup ? b.vx * sup.tx + b.vy * sup.ty : 0;
      p.x = b.x;
      p.y = b.y;
      p.vx = b.vx;
      p.vy = b.vy;
    });
  }

  private record(i: number, b: Body, p: Prev, sup: Support, along: number): void {
    const sim = this.sim;
    const r = sim.r;
    const touching = sim.world.contacts.filter((m) => (m.a === b || m.b === b) && m.count > 0).map((m) => (m.a === b ? m.b : m.a));
    const others = [...sim.heroes.map((h) => h.body), ...sim.cloneBodies()].filter((o) => o !== b && o.alive);
    const h = sim.heroes[i];
    const t = sim.time;
    let cause: ReversalCause = 'unexplained';
    const k = this.kickAt.get(i);
    if (k !== undefined && sim.stepIndex - k <= 1) cause = 'anti-stuck rule';
    else if (touching.some((o) => o.type === 'dynamic') || others.some((o) => near(o, b, 2 * r + 12))) cause = 'ball collision';
    else if (touching.some((o) => o.type === 'kinematic')) cause = 'moving obstacle';
    else if (h.hasteUntil > t || h.slowUntil > t || h.doomUntil > t || sim.bookEventNear(t, 0.06)) cause = 'book effect';
    else if (touching.length > 1 || sup.wedged) cause = 'corner / second surface';
    else if (Math.abs(sup.tx * p.tx + sup.ty * p.ty) < 0.97) cause = 'surface change';
    const dt = 1 / 240;
    this.s.byCause[cause] = (this.s.byCause[cause] ?? 0) + 1;
    if (this.s.reversals.length < 200)
      this.s.reversals.push({
        cause,
        step: sim.stepIndex,
        time: t,
        hero: i,
        name: h.comp.name,
        prevX: p.x,
        prevY: p.y,
        x: b.x,
        y: b.y,
        prevVx: p.vx,
        prevVy: p.vy,
        vx: b.vx,
        vy: b.vy,
        angularVelocity: b.w,
        ax: (b.vx - p.vx) / dt,
        ay: (b.vy - p.vy) / dt,
        gravityX: sim.world.gravityX,
        gravityY: sim.world.gravityY,
        gravityScale: b.gravityScale,
        normal: [sup.nx, sup.ny],
        tangent: [sup.tx, sup.ty],
        slopeDeg: (Math.acos(Math.min(1, -sup.ny)) * 180) / Math.PI,
        alongBefore: p.along,
        alongAfter: along,
        contacts: touching.map((o) => `${o.type}:${o.kind}`),
        substeps: sim.world.lastSubsteps,
        dt,
      });
  }

  stats(): ProbeStats {
    this.s.completed = this.sim.heroes.every((h) => h.arrived >= 0);
    return this.s;
  }
}

/** Run a simulation's race (until the calculation starts) under the probe. */
export function probeRace(sim: { inner: PowerQuestSimulation; advanceToStep(n: number): void }, maxSeconds = 140): ProbeStats {
  const probe = new PhysicsProbe(sim.inner);
  for (let s = 1; s <= maxSeconds * 240; s++) {
    sim.advanceToStep(s);
    probe.step();
    if (sim.inner.ceremonyStart >= 0 || sim.inner.world.invalid) break;
  }
  return probe.stats();
}
