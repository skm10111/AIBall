import { describe, expect, it } from 'vitest';
import { PhysicsWorld, FIXED_DT } from '../src/engine/physics/world';
import { BallPool } from '../src/engine/physics/ball';
import { ArcRing, CircleContainer, KinematicBox, RectContainer, StaticCircle } from '../src/engine/collision/shapes';
import { SpatialHash } from '../src/engine/collision/spatialHash';
import { Rng } from '../src/utils/random';

function world(gravity = 0, restitution = 1) {
  return new PhysicsWorld({ width: 1080, height: 1920, gravity, restitution, airDrag: 0, ballCollisions: true, maxSpeed: 5000 });
}

describe('collision detection', () => {
  it('ball bounces off a circle container and stays inside', () => {
    const w = world(0, 1);
    const pool = new BallPool();
    w.colliders.push(new CircleContainer(540, 960, 300, 8));
    const b = pool.acquire(540, 960, 2000, 700, 12, '#fff');
    w.balls.push(b);
    for (let i = 0; i < 240 * 5; i++) {
      w.step(FIXED_DT);
      expect(Math.hypot(b.x - 540, b.y - 960)).toBeLessThanOrEqual(300 - 12 + 1e-6);
    }
    // elastic: speed preserved
    expect(Math.hypot(b.vx, b.vy)).toBeCloseTo(Math.hypot(2000, 700), 0);
  });

  it('ball stays inside a rectangle container', () => {
    const w = world(900, 0.9);
    const pool = new BallPool();
    w.colliders.push(new RectContainer(100, 100, 900, 1500));
    const b = pool.acquire(500, 500, 3000, -2500, 15, '#fff');
    w.balls.push(b);
    for (let i = 0; i < 240 * 5; i++) {
      w.step(FIXED_DT);
      expect(b.x).toBeGreaterThanOrEqual(115 - 1e-6);
      expect(b.x).toBeLessThanOrEqual(885 + 1e-6);
      expect(b.y).toBeGreaterThanOrEqual(115 - 1e-6);
      expect(b.y).toBeLessThanOrEqual(1485 + 1e-6);
    }
  });

  it('static circle repels balls', () => {
    const w = world(0, 1);
    const pool = new BallPool();
    const c = new StaticCircle(540, 960, 80);
    w.colliders.push(c);
    const b = pool.acquire(540, 700, 0, 1500, 10, '#fff');
    w.balls.push(b);
    let minD = Infinity;
    for (let i = 0; i < 240; i++) {
      w.step(FIXED_DT);
      minD = Math.min(minD, Math.hypot(b.x - 540, b.y - 960));
    }
    expect(minD).toBeGreaterThanOrEqual(90 - 1e-6);
    expect(b.vy).toBeLessThan(0); // bounced back
  });

  it('two balls collide head-on and exchange velocity (equal mass, elastic)', () => {
    const w = world(0, 1);
    const pool = new BallPool();
    const a = pool.acquire(400, 960, 500, 0, 20, '#f00');
    const b = pool.acquire(680, 960, -500, 0, 20, '#0f0');
    w.balls.push(a, b);
    for (let i = 0; i < 240; i++) w.step(FIXED_DT);
    expect(a.vx).toBeCloseTo(-500, 0);
    expect(b.vx).toBeCloseTo(500, 0);
    expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeGreaterThanOrEqual(40 - 1e-3);
  });

  it('spatial hash finds exactly the same overlapping pairs as brute force', () => {
    const rng = new Rng(5);
    const pool = new BallPool();
    const balls = Array.from({ length: 800 }, () => pool.acquire(rng.range(0, 1000), rng.range(0, 1000), 0, 0, 8, '#fff'));
    const grid = new SpatialHash();
    grid.build(balls, 0, 0, 1000, 1000, 16);
    const found = new Set<string>();
    grid.forEachPair((i, j) => {
      const a = balls[i];
      const b = balls[j];
      if (Math.hypot(a.x - b.x, a.y - b.y) < 16) found.add(i < j ? `${i}-${j}` : `${j}-${i}`);
    });
    const brute = new Set<string>();
    for (let i = 0; i < balls.length; i++)
      for (let j = i + 1; j < balls.length; j++) if (Math.hypot(balls[i].x - balls[j].x, balls[i].y - balls[j].y) < 16) brute.add(`${i}-${j}`);
    expect(found).toEqual(brute);
  });
});

describe('high-speed collision handling (no tunnelling)', () => {
  it('very fast ball never passes through a closed rotating ring', () => {
    const w = world(0, 1);
    const pool = new BallPool();
    const ring = new ArcRing(540, 960, 200, 4, 0, 0, 6); // no gap, fast rotation, thin wall
    w.colliders.push(ring);
    const b = pool.acquire(540, 960, 4900, 3100, 6, '#fff');
    w.balls.push(b);
    for (let i = 0; i < 240 * 10; i++) {
      w.step(FIXED_DT);
      expect(Math.hypot(b.x - 540, b.y - 960)).toBeLessThan(200);
    }
  });

  it('very fast ball outside a ring never gets in', () => {
    const w = world(0, 1);
    const pool = new BallPool();
    w.colliders.push(new ArcRing(540, 960, 200, 4, 0, 0, -4));
    w.colliders.push(new CircleContainer(540, 960, 500, 8));
    const b = pool.acquire(540, 960 - 350, 4000, 4500, 6, '#fff');
    w.balls.push(b);
    for (let i = 0; i < 240 * 10; i++) {
      w.step(FIXED_DT);
      expect(Math.hypot(b.x - 540, b.y - 960)).toBeGreaterThan(200);
    }
  });

  it('ball can pass through the gap of a ring', () => {
    const w = world(0, 1);
    const pool = new BallPool();
    // gap centred at angle 0 (pointing +x), 60° wide
    w.colliders.push(new ArcRing(540, 960, 200, 6, 0, Math.PI / 3, 0));
    const b = pool.acquire(540, 960, 800, 0, 10, '#fff');
    w.balls.push(b);
    for (let i = 0; i < 240; i++) w.step(FIXED_DT);
    expect(Math.hypot(b.x - 540, b.y - 960)).toBeGreaterThan(220);
  });

  it('moving press box pushes balls without letting them inside', () => {
    const w = world(1200, 0.5);
    const pool = new BallPool();
    const box = new KinematicBox(400, -1000, 700, 200);
    box.vy = 600;
    box.update = (h) => {
      box.y0 += box.vy * h;
      box.y1 += box.vy * h;
    };
    w.colliders.push(new RectContainer(100, 0, 1000, 1000));
    w.colliders.push(box);
    const b = pool.acquire(550, 900, 0, 0, 20, '#fff');
    w.balls.push(b);
    for (let i = 0; i < 240; i++) {
      w.step(FIXED_DT);
      if (box.y1 > 940) box.vy = 0;
      const inside = b.x > box.x0 && b.x < box.x1 && b.y < box.y1;
      expect(inside).toBe(false);
    }
  });
});
