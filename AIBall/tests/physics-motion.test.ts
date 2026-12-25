/**
 * Natural marble movement (Smart Power Grid V2, part K): isolated slopes in the rigid-body engine Power Quest
 * uses, and full races under the development physics probe.
 */
import { describe, expect, it } from 'vitest';
import { Body } from '../src/engine/rigid/body';
import { RigidWorld } from '../src/engine/rigid/world';
import { box, circle } from '../src/engine/rigid/shapes';
import { createSimulation } from '../src/simulations/registry';
import { defaultTemplateSettings } from '../src/settings/defaults';
import { cinemaPreset } from '../src/engine/presentation/profiles';
import { probeRace } from '../src/simulations/power-quest/physicsProbe';
import type { PowerQuestSimulation } from '../src/simulations/power-quest/simulation';

const DT = 1 / 240;
const G = 900;
/** a Power Quest ball (radius, friction and bounciness as the template uses them) */
const ball = (x: number, y: number, o: Partial<Body> = {}) => new Body(circle(18), { x, y, friction: 0.2, restitution: 0.45, ...o });

/** a straight slope from (x1, y1) to (x2, y2): a 14 px thick box like the template's ramps */
function slope(w: RigidWorld, x1: number, y1: number, x2: number, y2: number): Body {
  const len = Math.hypot(x2 - x1, y2 - y1);
  return w.add(new Body(box(len + 7, 14), { type: 'static', x: (x1 + x2) / 2, y: (y1 + y2) / 2, angle: Math.atan2(y2 - y1, x2 - x1), friction: 0.5 }));
}

/** ball resting on a slope at fraction u of it */
function onSlope(x1: number, y1: number, x2: number, y2: number, u: number): [number, number] {
  const l = Math.hypot(x2 - x1, y2 - y1);
  let nx = -(y2 - y1) / l;
  let ny = (x2 - x1) / l;
  // the normal on the upper side of the surface
  if (ny > 0) {
    nx = -nx;
    ny = -ny;
  }
  const x = x1 + (x2 - x1) * u;
  const y = y1 + (y2 - y1) * u;
  return [x + nx * (7 + 18.5), y + ny * (7 + 18.5)];
}

/** run and watch the speed along the downhill direction (dx, dy): returns its history */
function along(w: RigidWorld, b: Body, dx: number, dy: number, seconds: number): number[] {
  const l = Math.hypot(dx, dy);
  const out: number[] = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    w.step(DT);
    out.push((b.vx * dx + b.vy * dy) / l);
  }
  return out;
}

const world = () => new RigidWorld({ gravityX: 0, gravityY: G });

describe('marble physics on isolated tracks', () => {
  it('1 · downhill: a ball rolls down an unobstructed slope, speeding up, never reversing', () => {
    const w = world();
    slope(w, 0, 300, 1600, 525); // 8°, like the template ramps
    const b = w.add(ball(...onSlope(0, 300, 1600, 525, 0.05), { vx: 120, vy: 17 }));
    const v = along(w, b, 1600, 225, 2.5);
    expect(Math.min(...v)).toBeGreaterThan(0);
    expect(v[v.length - 1]).toBeGreaterThan(v[0] + 100);
    // once sliding has turned into rolling (friction, the first ~0.3 s), it only speeds up
    for (let i = 96; i < v.length; i += 24) expect(v[i]).toBeGreaterThanOrEqual(v[i - 24]);
    expect(w.invalid).toBe(false);
  });

  it('2 · a ball at rest on a slope starts rolling downhill on its own, with no uphill impulse', () => {
    const w = world();
    slope(w, 0, 300, 1600, 525);
    const b = w.add(ball(...onSlope(0, 300, 1600, 525, 0.3)));
    const x0 = b.x;
    const v = along(w, b, 1600, 225, 2);
    expect(Math.min(...v)).toBeGreaterThan(-5); // a settling contact, never a push uphill
    expect(v[v.length - 1]).toBeGreaterThan(150);
    expect(b.x).toBeGreaterThan(x0 + 100);
  });

  it('3 · uphill momentum: the ball slows, stops and rolls back down, without gaining energy', () => {
    const w = world();
    slope(w, 0, 300, 1600, 525);
    const [x, y] = onSlope(0, 300, 1600, 525, 0.7);
    const b = w.add(ball(x, y, { vx: -400, vy: -56 }));
    const v = along(w, b, 1600, 225, 6);
    const turn = v.findIndex((s) => s > 0);
    expect(turn).toBeGreaterThan(0);
    // decelerates steadily while going up
    for (let i = 12; i < turn; i += 12) expect(v[i]).toBeGreaterThan(v[i - 12]);
    // and goes back down: never faster back at the start height than it came (energy is not created)
    expect(v[v.length - 1]).toBeGreaterThan(0);
    expect(Math.max(...v.slice(0, Math.round(1.2 / DT)))).toBeLessThan(420);
  });

  it('4 · a collision may legitimately reverse a ball, without adding energy', () => {
    const w = world();
    w.gravityY = 0;
    w.add(new Body(box(2000, 40), { type: 'static', x: 600, y: 520, friction: 0 }));
    const a = w.add(ball(300, 481, { vx: 500, friction: 0 }));
    const c = w.add(ball(700, 481, { vx: -500, friction: 0 }));
    const e0 = a.vx ** 2 + c.vx ** 2;
    along(w, a, 1, 0, 1.5);
    expect(a.vx).toBeLessThan(0); // reversed by the collision
    expect(c.vx).toBeGreaterThan(0);
    const e1 = a.vx ** 2 + a.vy ** 2 + c.vx ** 2 + c.vy ** 2;
    expect(e1).toBeLessThanOrEqual(e0 * 1.001);
  });

  it('5 · left- and right-facing slopes behave the same (mirror images)', () => {
    const run = (dir: 1 | -1) => {
      const w = world();
      const x1 = dir > 0 ? 0 : 1600;
      const x2 = dir > 0 ? 1600 : 0;
      slope(w, x1, 300, x2, 525);
      const b = w.add(ball(...onSlope(x1, 300, x2, 525, 0.1)));
      const v = along(w, b, x2 - x1, 225, 2);
      return { v: v[v.length - 1], dist: Math.abs(b.x - onSlope(x1, 300, x2, 525, 0.1)[0]), y: b.y };
    };
    const r = run(1);
    const l = run(-1);
    expect(r.v).toBeGreaterThan(100);
    expect(Math.abs(r.v - l.v)).toBeLessThan(0.5);
    expect(Math.abs(r.dist - l.dist)).toBeLessThan(0.5);
    expect(Math.abs(r.y - l.y)).toBeLessThan(0.5);
  });

  it('6 · joined segments (flat → slope → steeper slope) have no invisible barrier, bounce or reversal', () => {
    const w = world();
    slope(w, 0, 300, 500, 300);
    slope(w, 500, 300, 1100, 384); // 8°
    slope(w, 1100, 384, 1700, 603); // 20°
    const b = w.add(ball(...onSlope(0, 300, 500, 300, 0.2), { vx: 200 }));
    let minVx = Infinity;
    let maxLift = 0;
    for (let i = 0; i < Math.round(8 / DT); i++) {
      w.step(DT);
      if (b.x > 1650) break;
      if (i > 120) minVx = Math.min(minVx, b.vx);
      // height above the surface below the ball
      const surf = b.x < 500 ? 300 : b.x < 1100 ? 300 + ((b.x - 500) * 84) / 600 : 384 + ((b.x - 1100) * 219) / 600;
      maxLift = Math.max(maxLift, surf - 7 - 18 - b.y);
    }
    expect(b.x).toBeGreaterThan(1600); // got through both joints
    // never stopped or turned back (it slides → rolls at ~125 px/s first; the 0.5 px lip of the overlapping
    // wall ends costs ~5 px/s at a joint)
    expect(minVx).toBeGreaterThan(100);
    expect(maxLift).toBeLessThan(25); // no launch off a seam (a small hop at the steeper joint is natural)
  });

  it('7 · near-zero speed on a shallow slope: no flipping, no velocity reset, no minimum-speed boost', () => {
    const w = world();
    slope(w, 0, 300, 1600, 328); // 1°
    const b = w.add(ball(...onSlope(0, 300, 1600, 328, 0.2), { vx: 2 }));
    const v = along(w, b, 1600, 28, 3);
    let flips = 0;
    for (let i = 1; i < v.length; i++) if (Math.sign(v[i]) !== Math.sign(v[i - 1]) && Math.abs(v[i] - v[i - 1]) > 1) flips++;
    expect(flips).toBe(0);
    // gentle, steady acceleration: about g·sin(1°)·(2/3) for a rolling ball, never a jump
    for (let i = 1; i < v.length; i++) expect(Math.abs(v[i] - v[i - 1])).toBeLessThan(2);
    expect(v[v.length - 1]).toBeLessThan(40);
  });
});

// ---- full races ---------------------------------------------------------------------------------------------------

function race(seed: number, aspect: '9:16' | '16:9' = '9:16') {
  const st = defaultTemplateSettings('power-quest');
  st.params = { ...st.params, seed };
  st.cinema = cinemaPreset('cinematic');
  return createSimulation('power-quest', st, aspect, 125) as unknown as { inner: PowerQuestSimulation; advanceToStep(n: number): void };
}

describe('marble physics in real races (probe)', () => {
  it('12 races: no unexplained reversal, the anti-stuck rule never pushes a ball uphill, every race finishes', () => {
    let kicks = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const s = probeRace(race(seed, seed % 2 ? '9:16' : '16:9'));
      expect(s.invalid, `seed ${seed}`).toBe(false);
      expect(s.completed, `seed ${seed}`).toBe(true);
      expect(s.byCause.unexplained ?? 0, `seed ${seed}: ${JSON.stringify(s.reversals.filter((r) => r.cause === 'unexplained')[0])}`).toBe(0);
      expect(s.byCause['anti-stuck rule'] ?? 0, `seed ${seed}`).toBe(0);
      expect(s.kicksUphill, `seed ${seed}`).toBe(0);
      expect(s.outOfBounds, `seed ${seed}`).toBe(0);
      kicks += s.kicks;
    }
    // the anti-stuck rule is still there for balls that are really stuck
    expect(kicks).toBeGreaterThan(0);
  }, 120_000);

  it('8 · boost pads still push balls along their ramp (legitimate gameplay force)', () => {
    const sim = race(3);
    const pq = sim.inner;
    const pads = pq.world.bodies.filter((b) => b.kind === 'boost');
    expect(pads.length).toBeGreaterThan(0);
    let boosted = 0;
    for (let s = 1; s <= 70 * 240 && pq.ceremonyStart < 0; s++) {
      sim.advanceToStep(s);
      for (const h of pq.heroes)
        for (const p of pads) if (p.alive && Math.abs(h.body.x - p.x) < 60 && Math.abs(h.body.y - p.y) < 30 && h.body.vx * Number(p.data?.dir ?? 1) > 300) boosted++;
    }
    expect(boosted).toBeGreaterThan(0);
  }, 60_000);

  it('9 · the trajectory does not depend on how the renderer samples frames (30 / 60 fps / every step)', () => {
    const track = (perFrame: number) => {
      const sim = race(7);
      const pos: number[] = [];
      const end = 40 * 240;
      for (let s = perFrame; s <= end; s += perFrame) {
        sim.advanceToStep(s);
        if (s % 240 === 0) for (const h of sim.inner.heroes) pos.push(h.body.x, h.body.y);
      }
      return pos;
    };
    const a = track(8); // 30 fps
    const b = track(4); // 60 fps
    const c = track(1);
    expect(b).toEqual(a);
    expect(c).toEqual(a);
  }, 60_000);

  it('10 · fairness: every character has the same ball (size, mass, friction, bounciness) and the same rules', () => {
    const pq = race(5).inner;
    const props = pq.heroes.map((h) => {
      const b = h.body;
      return [b.shape.kind, b.mass, b.inertia, b.friction, b.restitution, b.gravityScale, b.linearDamping, b.mask].join('|');
    });
    expect(new Set(props).size).toBe(1);
    // and the same ball on the same isolated slope behaves identically whoever it is
    const runs = pq.heroes.map((h) => {
      const w = world();
      slope(w, 0, 300, 1600, 525);
      const b = w.add(new Body(circle(18), { ...onSlopeXY(), friction: h.body.friction, restitution: h.body.restitution, density: h.body.density }));
      along(w, b, 1600, 225, 2);
      return [b.x, b.y].join(',');
    });
    expect(new Set(runs).size).toBe(1);
  });
});

function onSlopeXY() {
  const [x, y] = onSlope(0, 300, 1600, 525, 0.1);
  return { x, y };
}
