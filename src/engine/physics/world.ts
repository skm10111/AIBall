import { SpatialHash } from '../collision/spatialHash';
import type { Collider, Contact } from '../collision/shapes';
import type { Ball } from './ball';

/** Fixed physics rate. 240 is divisible by 30 and 60, so preview and every export FPS share the same steps. */
export const PHYSICS_HZ = 240;
export const FIXED_DT = 1 / PHYSICS_HZ;
export const MAX_SUBSTEPS = 48;

export interface ContactListener {
  /** impact = closing speed along the normal (units/s), only reported for approaching contacts */
  onWallContact?(ball: Ball, collider: Collider, impact: number, contact: Contact): void;
  onBallContact?(a: Ball, b: Ball, impact: number): void;
}

export interface WorldOptions {
  width: number;
  height: number;
  gravity: number;
  restitution: number;
  airDrag: number;
  ballCollisions: boolean;
  maxSpeed: number;
}

/**
 * Small deterministic circle physics engine.
 * - fixed dt, adaptive substeps bounded so nothing moves more than ~40% of the smallest feature per substep
 *   (prevents tunnelling through rings / walls at high speed)
 * - impulse-based response with positional correction, moving-surface velocities included
 */
export class PhysicsWorld {
  balls: Ball[] = [];
  colliders: Collider[] = [];
  opts: WorldOptions;
  listener: ContactListener = {};
  lastSubsteps = 1;
  private grid = new SpatialHash();
  private contact: Contact = { nx: 0, ny: 0, depth: 0, svx: 0, svy: 0 };

  constructor(opts: WorldOptions) {
    this.opts = { ...opts };
  }

  chooseSubsteps(dt: number): number {
    let maxV = 0;
    let minR = Infinity;
    for (const b of this.balls) {
      const v = b.vx * b.vx + b.vy * b.vy;
      if (v > maxV) maxV = v;
      if (b.r < minR) minR = b.r;
    }
    maxV = Math.sqrt(maxV) + Math.abs(this.opts.gravity) * dt;
    let minFeature = Number.isFinite(minR) ? minR : 10;
    let surface = 0;
    for (const c of this.colliders) {
      if (!c.enabled) continue;
      minFeature = Math.min(minFeature, c.minFeature());
      surface = Math.max(surface, c.maxSurfaceSpeed());
    }
    const travel = (maxV + surface) * dt;
    const n = Math.ceil(travel / (0.4 * Math.max(1, minFeature)));
    return Math.min(MAX_SUBSTEPS, Math.max(2, n));
  }

  step(dt: number): void {
    const n = this.chooseSubsteps(dt);
    this.lastSubsteps = n;
    const h = dt / n;
    for (let s = 0; s < n; s++) this.substep(h);
  }

  private substep(h: number): void {
    const { gravity, maxSpeed } = this.opts;
    const drag = Math.max(0, 1 - this.opts.airDrag * h);
    const maxSpeed2 = maxSpeed * maxSpeed;
    for (const c of this.colliders) if (c.enabled && c.update) c.update(h);
    for (const b of this.balls) {
      b.vy += gravity * h;
      b.vx *= drag;
      b.vy *= drag;
      const v2 = b.vx * b.vx + b.vy * b.vy;
      if (v2 > maxSpeed2) {
        const k = maxSpeed / Math.sqrt(v2);
        b.vx *= k;
        b.vy *= k;
      }
      b.x += b.vx * h;
      b.y += b.vy * h;
    }
    if (this.opts.ballCollisions && this.balls.length > 1) this.solveBallBall();
    this.solveColliders();
  }

  /** Push a ball out of all colliders without changing its velocity (used for freshly spawned balls). */
  project(b: Ball): void {
    const c = this.contact;
    const cols = this.colliders;
    for (let pass = 0; pass < 2; pass++) {
      for (let k = 0; k < cols.length; k++) {
        // second pass in reverse so static containers are resolved last and always win
        const col = cols[pass === 1 ? cols.length - 1 - k : k];
        if (col.enabled && col.test(b, c)) {
          b.x += c.nx * c.depth;
          b.y += c.ny * c.depth;
        }
      }
    }
  }

  private solveColliders(): void {
    this.solveCollidersPass();
    // second pass: a moving collider (press) may have pushed a ball into a static one (floor);
    // the static containers are resolved again so balls can never leave the container
    if (this.colliders.length > 1) this.solveCollidersPass(true);
  }

  private solveCollidersPass(reverse = false): void {
    const e = this.opts.restitution;
    const c = this.contact;
    const listener = this.listener;
    const cols = this.colliders;
    for (let k = 0; k < cols.length; k++) {
      const col = cols[reverse ? cols.length - 1 - k : k];
      if (!col.enabled) continue;
      for (const b of this.balls) {
        if (!col.test(b, c)) continue;
        b.x += c.nx * c.depth;
        b.y += c.ny * c.depth;
        const rvx = b.vx - c.svx;
        const rvy = b.vy - c.svy;
        const vn = rvx * c.nx + rvy * c.ny;
        if (vn < 0) {
          b.vx -= (1 + e) * vn * c.nx;
          b.vy -= (1 + e) * vn * c.ny;
          listener.onWallContact?.(b, col, -vn, c);
        } else {
          listener.onWallContact?.(b, col, 0, c);
        }
      }
    }
  }

  private solveBallBall(): void {
    const balls = this.balls;
    let maxR = 1;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const b of balls) {
      if (b.r > maxR) maxR = b.r;
      if (b.x < minX) minX = b.x;
      if (b.y < minY) minY = b.y;
      if (b.x > maxX) maxX = b.x;
      if (b.y > maxY) maxY = b.y;
    }
    // bound the grid to the world so a stray ball can't create a huge grid
    minX = Math.max(minX, -this.opts.width);
    minY = Math.max(minY, -this.opts.height);
    maxX = Math.min(maxX, this.opts.width * 2);
    maxY = Math.min(maxY, this.opts.height * 2);
    this.grid.build(balls, minX, minY, maxX, maxY, maxR * 2);
    const e = this.opts.restitution;
    const listener = this.listener;
    this.grid.forEachPair((i, j) => {
      const a = balls[i];
      const b = balls[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const rr = a.r + b.r;
      const d2 = dx * dx + dy * dy;
      if (d2 >= rr * rr) return;
      let d = Math.sqrt(d2);
      let nx: number;
      let ny: number;
      if (d < 1e-6) {
        // perfectly overlapping (e.g. just spawned): separate deterministically by id
        const ang = ((a.id * 7919 + b.id * 104729) % 360) * (Math.PI / 180);
        nx = Math.cos(ang);
        ny = Math.sin(ang);
        d = 0;
      } else {
        nx = dx / d;
        ny = dy / d;
      }
      const pen = rr - d;
      // equal-mass positional correction (80% to keep stacks stable)
      // capped per substep so a large overlap can never shove a ball through a thin wall
      const corr = Math.min(pen * 0.5 * 0.8, Math.min(a.r, b.r) * 0.3);
      a.x -= nx * corr;
      a.y -= ny * corr;
      b.x += nx * corr;
      b.y += ny * corr;
      const rvx = b.vx - a.vx;
      const rvy = b.vy - a.vy;
      const vn = rvx * nx + rvy * ny;
      a.touchingBall = true;
      b.touchingBall = true;
      if (vn < 0) {
        const jImp = (-(1 + e) * vn) / 2;
        a.vx -= jImp * nx;
        a.vy -= jImp * ny;
        b.vx += jImp * nx;
        b.vy += jImp * ny;
        listener.onBallContact?.(a, b, -vn);
      }
    });
  }
}
