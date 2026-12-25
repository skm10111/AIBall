import { describe, expect, it } from 'vitest';
import { Body } from '../src/engine/rigid/body';
import { RigidWorld } from '../src/engine/rigid/world';
import { arc, box, circle, regularPolygon, splitConvex, polygon, polygonCentroid } from '../src/engine/rigid/shapes';
import { containsPoint } from '../src/engine/rigid/collide';

const DT = 1 / 240;

function ground(w: RigidWorld, y = 1000, width = 2000): Body {
  return w.add(new Body(box(width, 60), { type: 'static', x: 500, y: y + 30, friction: 0.8 }));
}

function run(w: RigidWorld, seconds: number): void {
  for (let i = 0; i < Math.round(seconds / DT); i++) w.step(DT);
}

describe('rigid-body engine', () => {
  it('a stack of 10 boxes stays standing for 8 s', () => {
    const w = new RigidWorld({ gravityX: 0, gravityY: 1200 });
    ground(w);
    const boxes: Body[] = [];
    for (let i = 0; i < 10; i++) boxes.push(w.add(new Body(box(60, 40), { x: 500, y: 1000 - 20 - i * 40.5, friction: 0.7, restitution: 0 })));
    run(w, 8);
    for (const [i, b] of boxes.entries()) {
      expect(Math.abs(b.x - 500)).toBeLessThan(12);
      expect(Math.abs(b.y - (1000 - 20 - i * 40))).toBeLessThan(7); // 10 contacts × 0.6 px slop
      expect(Math.abs(Math.sin(b.angle))).toBeLessThan(0.05);
    }
    expect(w.invalid).toBe(false);
  });

  it('a pyramid of 15 boxes stays standing', () => {
    const w = new RigidWorld({ gravityX: 0, gravityY: 1200 });
    ground(w);
    const boxes: Body[] = [];
    for (let row = 0; row < 5; row++) {
      for (let k = 0; k < 5 - row; k++) {
        boxes.push(w.add(new Body(box(50, 50), { x: 400 + row * 26 + k * 52, y: 975 - row * 50.5, friction: 0.7, restitution: 0 })));
      }
    }
    const start = boxes.map((b) => [b.x, b.y]);
    run(w, 6);
    boxes.forEach((b, i) => {
      expect(Math.hypot(b.x - start[i][0], b.y - start[i][1])).toBeLessThan(8);
    });
  });

  it('a ball hit sideways topples a domino row (rotation + friction)', () => {
    const w = new RigidWorld({ gravityX: 0, gravityY: 1200 });
    ground(w);
    const dominoes: Body[] = [];
    for (let i = 0; i < 8; i++) dominoes.push(w.add(new Body(box(12, 80), { x: 300 + i * 50, y: 960, friction: 0.6, restitution: 0.1 })));
    w.add(new Body(circle(20), { x: 220, y: 920, vx: 600, density: 4 }));
    run(w, 4);
    const toppled = dominoes.filter((d) => Math.abs(Math.cos(d.angle)) < 0.8).length;
    expect(toppled).toBeGreaterThanOrEqual(7);
  });

  it('balls roll down a ramp (friction gives angular velocity)', () => {
    const w = new RigidWorld({ gravityX: 0, gravityY: 1200 });
    w.add(new Body(box(900, 30), { type: 'static', x: 500, y: 600, angle: 0.3, friction: 0.9 }));
    const ball = w.add(new Body(circle(20), { x: 200, y: 450, friction: 0.9 }));
    run(w, 1);
    expect(ball.x).toBeGreaterThan(260);
    expect(ball.w).toBeGreaterThan(1);
  });

  it('fast balls never tunnel through a thin wall', () => {
    const w = new RigidWorld({ gravityX: 0, gravityY: 0 });
    w.add(new Body(box(16, 2000), { type: 'static', x: 1000, y: 500 }));
    const balls: Body[] = [];
    for (let i = 0; i < 20; i++) balls.push(w.add(new Body(circle(6), { x: 100, y: 100 + i * 40, vx: 4400, restitution: 1 })));
    run(w, 2);
    for (const b of balls) expect(b.x).toBeLessThan(1000);
  });

  it('arc container keeps balls in and lets them escape through the gap only', () => {
    const w = new RigidWorld({ gravityX: 0, gravityY: 900 });
    const ring = w.add(new Body(arc(300, 14, [{ a: -Math.PI / 2, size: 0.5 }]), { type: 'kinematic', x: 540, y: 960, w: 1.2 }));
    ring.data = { pinned: 1 };
    const balls: Body[] = [];
    for (let i = 0; i < 12; i++) balls.push(w.add(new Body(circle(12), { x: 480 + i * 10, y: 960, vx: 300 - i * 50, vy: -200, restitution: 0.95 })));
    let maxD = 0;
    let crossedOutsideGap = false;
    for (let s = 0; s < 240 * 6; s++) {
      const before = balls.map((b) => Math.hypot(b.x - 540, b.y - 960));
      w.step(DT);
      balls.forEach((b, i) => {
        const d = Math.hypot(b.x - 540, b.y - 960);
        if (before[i] < 300 && d >= 300) {
          const phi = Math.atan2(b.y - 960, b.x - 540);
          const gapA = ring.angle - Math.PI / 2;
          const delta = Math.atan2(Math.sin(phi - gapA), Math.cos(phi - gapA));
          if (Math.abs(delta) > 0.25 + 0.12) crossedOutsideGap = true;
        }
        maxD = Math.max(maxD, d);
      });
    }
    expect(crossedOutsideGap).toBe(false);
    expect(w.invalid).toBe(false);
  });

  it('is deterministic', () => {
    const make = () => {
      const w = new RigidWorld({ gravityX: 0, gravityY: 1200 });
      ground(w);
      for (let i = 0; i < 40; i++) {
        const shape = i % 3 === 0 ? circle(15) : i % 3 === 1 ? regularPolygon(5, 18) : box(30, 22);
        w.add(new Body(shape, { x: 300 + (i % 8) * 50, y: 300 + Math.floor(i / 8) * 60, vx: (i * 37) % 200 - 100, w: (i % 5) - 2 }));
      }
      run(w, 3);
      return w.bodies.map((b) => `${b.x.toFixed(6)},${b.y.toFixed(6)},${b.angle.toFixed(6)}`).join('|');
    };
    expect(make()).toBe(make());
  });

  it('splits a convex polygon into two valid halves', () => {
    const sq = [0, 0, 100, 0, 100, 100, 0, 100];
    const r = splitConvex(sq, 50, 0, 1, 0);
    expect(r).not.toBeNull();
    const [a, b] = r!;
    expect(Math.abs(polygonCentroid(a).area)).toBeCloseTo(5000, 3);
    expect(Math.abs(polygonCentroid(b).area)).toBeCloseTo(5000, 3);
    expect(splitConvex(sq, 200, 0, 1, 0)).toBeNull();
    const shape = polygon(a);
    const body = new Body(shape, { x: 0, y: 0 });
    expect(containsPoint(body, 0, 0)).toBe(true);
  });
});
