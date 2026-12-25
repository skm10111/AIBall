import { describe, expect, it } from 'vitest';
import { crush, escape, multiplier, runSeconds, stateHash } from './helpers';
import { HARD_MAX_BALLS } from '../src/engine/core/ballSimulation';
import { CircleContainer } from '../src/engine/collision/shapes';

describe('Ball Multiplier', () => {
  it('multiplies by exactly the factor on wall collision', () => {
    const sim = multiplier({ initialBalls: 1, gravity: 0, ballCollisions: false, multiplyFactor: 3, cooldown: 100, maxBalls: 1000 });
    expect(sim.balls.length).toBe(1);
    // run until the first wall hit
    let steps = 0;
    while (sim.balls.length === 1 && steps < 240 * 10) {
      sim.step();
      steps++;
    }
    expect(sim.balls.length).toBe(3);
    expect(sim.multiplications).toBe(1);
  });

  it('counts follow factor^n exactly with collisions off and long cooldown windows', () => {
    const sim = multiplier({ initialBalls: 2, gravity: 0, ballCollisions: false, multiplyFactor: 2, cooldown: 0.5, maxBalls: 5000 });
    for (let i = 0; i < 240 * 4; i++) {
      sim.step();
      // every multiplication adds exactly factor-1 balls
      expect(sim.balls.length).toBe(2 + sim.multiplications);
    }
    expect(sim.multiplications).toBeGreaterThan(5);
  });

  it('multiplies only on the multiplier object when configured', () => {
    const sim = multiplier({ initialBalls: 4, multiplyOn: 'object', objectRadius: 120, gravity: 600, cooldown: 0.3, maxBalls: 500 });
    expect(sim.multiplier).not.toBeNull();
    runSeconds(sim, 8);
    expect(sim.multiplications).toBeGreaterThan(0);
    expect(sim.balls.length).toBe(4 + sim.multiplications);
  });

  it('enforces the maximum ball count and never freezes on exponential growth', () => {
    const sim = multiplier({ initialBalls: 20, multiplyFactor: 10, cooldown: 0, maxBalls: 700, ballRadius: 5 });
    const t0 = performance.now();
    for (let i = 0; i < 240 * 6; i++) {
      sim.step();
      expect(sim.balls.length).toBeLessThanOrEqual(700);
    }
    expect(sim.balls.length).toBe(700);
    expect(performance.now() - t0).toBeLessThan(60_000);
  });

  it('caps at the hard limit even if the setting is larger', () => {
    const sim = multiplier({ maxBalls: 999999 });
    expect(sim.maxBalls).toBe(HARD_MAX_BALLS);
  });

  it('keeps every ball inside the boundary', () => {
    const sim = multiplier({ initialBalls: 10, ballSpeed: 2500, maxBalls: 800, cooldown: 0.3 });
    const c = sim.container as CircleContainer;
    for (let i = 0; i < 240 * 6; i++) {
      sim.step();
      for (const b of sim.balls) expect(Math.hypot(b.x - c.cx, b.y - c.cy)).toBeLessThanOrEqual(c.radius - b.r + 0.5);
    }
  });

  it('works with rectangle boundary', () => {
    const sim = multiplier({ boundaryShape: 'rectangle', initialBalls: 3, maxBalls: 300 });
    runSeconds(sim, 6);
    expect(sim.balls.length).toBeGreaterThan(3);
  });
});

describe('Ball Escape', () => {
  it('ball escapes through gaps and rings disappear', () => {
    const sim = escape({ ringCount: 4, gapSize: 60, respawnOnEscape: false, regenerateRings: false });
    expect(sim.activeRings).toBe(4);
    runSeconds(sim, 40);
    expect(sim.ringsCleared).toBeGreaterThan(0);
    expect(sim.activeRings).toBe(4 - sim.ringsCleared);
  });

  it('with no gap the ball can never escape, even at high speed', () => {
    const sim = escape({ ringCount: 3, gapSize: 0, ballSpeed: 3000, gravity: 2000, rotationSpeed: 720 });
    const R = sim.rings[0].ring.radius;
    for (let i = 0; i < 240 * 20; i++) {
      sim.step();
      for (const b of sim.balls) expect(Math.hypot(b.x - sim.center.x, b.y - sim.center.y)).toBeLessThan(R);
    }
    expect(sim.ringsCleared).toBe(0);
    expect(sim.escapedBalls).toBe(0);
  });

  it('counts fully escaped balls and respawns', () => {
    const sim = escape({ ringCount: 2, gapSize: 90, respawnOnEscape: true, regenerateRings: true, innerRadius: 120, ringSpacing: 60 });
    runSeconds(sim, 60);
    expect(sim.escapedBalls).toBeGreaterThan(0);
    expect(sim.balls.length).toBeGreaterThan(0);
  });

  it('supports clockwise, anticlockwise and alternating rotation', () => {
    const cw = escape({ rotationDirection: 'clockwise', speedIncrement: 0 });
    const ccw = escape({ rotationDirection: 'anticlockwise', speedIncrement: 0 });
    const alt = escape({ rotationDirection: 'alternating', speedIncrement: 0 });
    expect(cw.rings.every((r) => r.ring.angularVelocity > 0)).toBe(true);
    expect(ccw.rings.every((r) => r.ring.angularVelocity < 0)).toBe(true);
    expect(alt.rings.map((r) => Math.sign(r.ring.angularVelocity)).slice(0, 4)).toEqual([1, -1, 1, -1]);
  });

  it('rings keep their configured radius and spacing', () => {
    const sim = escape({ ringCount: 5, innerRadius: 100, ringSpacing: 40 });
    expect(sim.rings.map((r) => r.ring.radius)).toEqual([100, 140, 180, 220, 260]);
  });
});

describe('Crush & Double', () => {
  it('press multiplies squeezed balls (one ball → factor balls)', () => {
    const sim = crush({ initialBalls: 8, multiplyFactor: 2, maxBalls: 400 });
    runSeconds(sim, 10);
    expect(sim.presses).toBeGreaterThan(2);
    expect(sim.multiplications).toBeGreaterThan(0);
    expect(sim.balls.length).toBe(8 + sim.multiplications);
  });

  it('factor 3 adds two balls per multiplication', () => {
    const sim = crush({ initialBalls: 8, multiplyFactor: 3, maxBalls: 2000 });
    runSeconds(sim, 8);
    expect(sim.multiplications).toBeGreaterThan(0);
    expect(sim.balls.length).toBe(8 + 2 * sim.multiplications);
  });

  it('never multiplies the same ball twice in one press cycle', () => {
    const sim = crush({ initialBalls: 10, maxBalls: 3000 });
    const seen = new Map<number, number>(); // ball id -> cycle in which it multiplied
    let lastMult = 0;
    for (let i = 0; i < 240 * 12; i++) {
      const before = new Map(sim.balls.map((b) => [b.id, b.cycle]));
      sim.step();
      if (sim.multiplications !== lastMult) {
        for (const b of sim.balls) {
          const prev = before.get(b.id);
          if (prev !== undefined && prev !== b.cycle) {
            // ball multiplied in cycle b.cycle — must be the first time for that cycle
            expect(seen.get(b.id)).not.toBe(b.cycle);
            seen.set(b.id, b.cycle);
          }
        }
        lastMult = sim.multiplications;
      }
    }
    expect(sim.multiplications).toBeGreaterThan(0);
  });

  it('respects the maximum ball count', () => {
    const sim = crush({ initialBalls: 20, maxBalls: 60, multiplyFactor: 4 });
    for (let i = 0; i < 240 * 15; i++) {
      sim.step();
      expect(sim.balls.length).toBeLessThanOrEqual(60);
    }
  });

  it('balls never remain inside the press or below the floor', () => {
    const sim = crush({ initialBalls: 30, maxBalls: 300 });
    for (let i = 0; i < 240 * 15; i++) {
      sim.step();
      const p = sim.press;
      for (const b of sim.balls) {
        const insidePress = b.x > p.x0 + 1 && b.x < p.x1 - 1 && b.y < p.y1 - 1;
        expect(insidePress).toBe(false);
        expect(b.y).toBeLessThanOrEqual(sim.container.y1 - b.r + 1);
      }
    }
  });

  it('press keeps a minimum gap above the floor and no ball stays pinned', () => {
    const sim = crush({ pressDistance: 95, initialBalls: 30, maxBalls: 200 });
    let lowest = -Infinity;
    for (let i = 0; i < 240 * 15; i++) {
      sim.step();
      lowest = Math.max(lowest, sim.press.y1);
      for (const b of sim.balls) expect(b.stuckSteps).toBeLessThanOrEqual(181);
    }
    expect(sim.container.y1 - lowest).toBeGreaterThanOrEqual(sim.p.ballRadius * 1.5 - 1e-6);
  });
});

describe('determinism', () => {
  it.each(['ball-multiplier', 'ball-escape', 'crush-double'] as const)('%s reproduces identical state for same seed', (t) => {
    const make = () => (t === 'ball-multiplier' ? multiplier() : t === 'ball-escape' ? escape() : crush());
    const a = make();
    const b = make();
    runSeconds(a, 10);
    runSeconds(b, 10);
    expect(stateHash(a)).toBe(stateHash(b));
    expect(a.drainSoundEvents()).toEqual(b.drainSoundEvents());
  });

  it('different seeds give different results', () => {
    const a = multiplier({ seed: 1 });
    const b = multiplier({ seed: 2 });
    runSeconds(a, 5);
    runSeconds(b, 5);
    expect(stateHash(a)).not.toBe(stateHash(b));
  });

  it('stepping frame-by-frame at 30 or 60 fps gives the same physics', () => {
    const a = crush();
    const b = crush();
    for (let f = 0; f <= 30 * 5; f++) a.advanceToStep((f * 240) / 30);
    for (let f = 0; f <= 60 * 5; f++) b.advanceToStep((f * 240) / 60);
    expect(stateHash(a)).toBe(stateHash(b));
  });
});
