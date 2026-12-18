import { describe, expect, it } from 'vitest';
import { crush, escape, multiplier, runSeconds } from './helpers';

describe('performance and memory stability', () => {
  it('steps a 3000-ball simulation fast enough for real-time preview', () => {
    const sim = multiplier({ initialBalls: 200, maxBalls: 3000, cooldown: 0.1, ballRadius: 8 });
    while (sim.balls.length < 3000) sim.step();
    const t0 = performance.now();
    runSeconds(sim, 1);
    const msPerStep = (performance.now() - t0) / 240;
    // 4 steps per 60 Hz display frame must fit well inside the 16.7 ms frame budget
    expect(msPerStep).toBeLessThan(8);
  });

  it('memory stays flat during a long simulation at the ball cap (object pooling, no leaks)', () => {
    const sim = crush({ initialBalls: 50, maxBalls: 800 });
    runSeconds(sim, 30); // reach steady state
    sim.drainSoundEvents();
    const g = globalThis as { gc?: () => void };
    g.gc?.();
    const before = process.memoryUsage().heapUsed;
    for (let i = 0; i < 6; i++) {
      runSeconds(sim, 10);
      sim.drainSoundEvents();
    }
    g.gc?.();
    const growthMb = (process.memoryUsage().heapUsed - before) / 1024 / 1024;
    expect(growthMb).toBeLessThan(40);
    expect(sim.balls.length).toBeLessThanOrEqual(800);
  });

  it('a 2-minute Ball Escape simulation runs without errors or runaway ball counts', () => {
    const sim = escape();
    runSeconds(sim, 120);
    expect(sim.balls.length).toBeLessThanOrEqual(sim.maxBalls);
    expect(Number.isFinite(sim.balls[0]?.x ?? 0)).toBe(true);
  });

  it('no NaN positions under extreme settings', () => {
    const sim = multiplier({ gravity: 3000, bounciness: 1.1, ballSpeed: 3000, ballRadius: 3, initialBalls: 200, maxBalls: 5000, cooldown: 0 });
    runSeconds(sim, 5);
    for (const b of sim.balls) {
      expect(Number.isFinite(b.x) && Number.isFinite(b.y) && Number.isFinite(b.vx)).toBe(true);
    }
  });
});
