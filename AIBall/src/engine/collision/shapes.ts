import type { Ball } from '../physics/ball';

/** Result of a narrow-phase test of a ball against a collider. */
export interface Contact {
  /** unit normal pointing from the surface towards the ball centre */
  nx: number;
  ny: number;
  depth: number;
  /** velocity of the surface at the contact point (moving / rotating walls) */
  svx: number;
  svy: number;
}

export interface Collider {
  readonly kind: string;
  enabled: boolean;
  /** Smallest feature size (e.g. half wall thickness) — used to choose substeps against tunnelling. */
  minFeature(): number;
  /** Max speed of any point of the surface (for substep selection). */
  maxSurfaceSpeed(): number;
  /** Fill `out` and return true if the ball penetrates the collider. */
  test(ball: Ball, out: Contact): boolean;
  /** Kinematic update (rotation / movement), dt in seconds. */
  update?(dt: number): void;
}

const TAU = Math.PI * 2;

export function wrapAngle(a: number): number {
  a = a % TAU;
  if (a > Math.PI) a -= TAU;
  else if (a <= -Math.PI) a += TAU;
  return a;
}

/** Balls are kept inside a circle of radius R (inner surface). */
export class CircleContainer implements Collider {
  readonly kind = 'circle-container';
  enabled = true;
  constructor(
    public cx: number,
    public cy: number,
    public radius: number,
    public thickness: number,
  ) {}
  /** one-sided constraint: anything outside is pushed back in, so it cannot be tunnelled */
  minFeature() {
    return Infinity;
  }
  maxSurfaceSpeed() {
    return 0;
  }
  test(b: Ball, out: Contact): boolean {
    const dx = b.x - this.cx;
    const dy = b.y - this.cy;
    const d = Math.hypot(dx, dy);
    const limit = this.radius - b.r;
    if (d <= limit) return false;
    if (d < 1e-9) return false;
    out.nx = -dx / d;
    out.ny = -dy / d;
    out.depth = d - limit;
    out.svx = 0;
    out.svy = 0;
    return true;
  }
}

/** Balls are kept inside an axis-aligned rectangle. */
export class RectContainer implements Collider {
  readonly kind = 'rect-container';
  enabled = true;
  /** set by the last test: which wall was hit (0 left, 1 right, 2 top, 3 bottom) */
  lastWall = -1;
  constructor(
    public x0: number,
    public y0: number,
    public x1: number,
    public y1: number,
  ) {}
  minFeature() {
    return Infinity;
  }
  maxSurfaceSpeed() {
    return 0;
  }
  test(b: Ball, out: Contact): boolean {
    // choose the deepest wall penetration; corners are resolved over successive substeps
    let best = 0;
    let wall = -1;
    const l = this.x0 + b.r - b.x;
    const r = b.x - (this.x1 - b.r);
    const t = this.y0 + b.r - b.y;
    const bt = b.y - (this.y1 - b.r);
    if (l > best) {
      best = l;
      wall = 0;
    }
    if (r > best) {
      best = r;
      wall = 1;
    }
    if (t > best) {
      best = t;
      wall = 2;
    }
    if (bt > best) {
      best = bt;
      wall = 3;
    }
    if (wall < 0) return false;
    this.lastWall = wall;
    out.nx = wall === 0 ? 1 : wall === 1 ? -1 : 0;
    out.ny = wall === 2 ? 1 : wall === 3 ? -1 : 0;
    out.depth = best;
    out.svx = 0;
    out.svy = 0;
    return true;
  }
}

/** Solid static disc (e.g. the multiplier object). Balls bounce off its outside. */
export class StaticCircle implements Collider {
  readonly kind = 'static-circle';
  enabled = true;
  constructor(
    public cx: number,
    public cy: number,
    public radius: number,
  ) {}
  minFeature() {
    return this.radius;
  }
  maxSurfaceSpeed() {
    return 0;
  }
  test(b: Ball, out: Contact): boolean {
    const dx = b.x - this.cx;
    const dy = b.y - this.cy;
    const d = Math.hypot(dx, dy);
    const minD = this.radius + b.r;
    if (d >= minD) return false;
    if (d < 1e-9) {
      out.nx = 0;
      out.ny = -1;
    } else {
      out.nx = dx / d;
      out.ny = dy / d;
    }
    out.depth = minD - d;
    out.svx = 0;
    out.svy = 0;
    return true;
  }
}

/**
 * Rotating ring with a gap: a thick arc (capsule swept along an arc). The solid part spans everything except
 * the gap centred at `angle`. Collision uses the closest point on the arc centre-line, so the inner side,
 * the outer side and the rounded gap edges are all handled by one formula.
 */
export class ArcRing implements Collider {
  readonly kind = 'arc-ring';
  enabled = true;
  /** ring order from the centre (0 = innermost); a ball is outside this ring when ringsEscaped > index */
  index = 0;
  constructor(
    public cx: number,
    public cy: number,
    public radius: number,
    public thickness: number,
    public angle: number, // gap centre (radians)
    public gap: number, // gap size (radians)
    public angularVelocity: number, // rad/s (positive = clockwise on screen, y down)
  ) {}
  minFeature() {
    return Math.max(2, this.thickness / 2);
  }
  maxSurfaceSpeed() {
    return Math.abs(this.angularVelocity) * (this.radius + this.thickness);
  }
  update(dt: number) {
    this.angle = wrapAngle(this.angle + this.angularVelocity * dt);
  }
  /** True if the polar angle `phi` lies in the gap (with an optional margin in radians). */
  inGap(phi: number, margin = 0): boolean {
    return Math.abs(wrapAngle(phi - this.angle)) < this.gap / 2 - margin;
  }
  test(b: Ball, out: Contact): boolean {
    const dx = b.x - this.cx;
    const dy = b.y - this.cy;
    const d = Math.hypot(dx, dy);
    const half = this.thickness / 2;
    const reach = b.r + half;
    // quick reject: far from the ring band
    if (Math.abs(d - this.radius) >= reach) return false;
    const phi = Math.atan2(dy, dx);
    const delta = wrapAngle(phi - this.angle);
    let qx: number;
    let qy: number;
    if (Math.abs(delta) >= this.gap / 2) {
      // closest point is on the solid arc, radially
      if (d < 1e-9) return false;
      qx = this.cx + (dx / d) * this.radius;
      qy = this.cy + (dy / d) * this.radius;
    } else {
      const ea = this.angle + (delta >= 0 ? this.gap / 2 : -this.gap / 2);
      qx = this.cx + Math.cos(ea) * this.radius;
      qy = this.cy + Math.sin(ea) * this.radius;
    }
    const px = b.x - qx;
    const py = b.y - qy;
    const dist = Math.hypot(px, py);
    if (dist >= reach) return false;
    if (dist > 1e-6) {
      out.nx = px / dist;
      out.ny = py / dist;
    } else {
      // centre exactly on the centre-line: push back towards the side the ball came from
      const sgn = b.ringsEscaped > this.index ? 1 : -1;
      out.nx = (sgn * dx) / (d || 1);
      out.ny = (sgn * dy) / (d || 1);
    }
    out.depth = reach - dist;
    // surface velocity of the rotating ring at Q: ω × (Q − C)
    out.svx = -this.angularVelocity * (qy - this.cy);
    out.svy = this.angularVelocity * (qx - this.cx);
    return true;
  }
}

/**
 * Solid axis-aligned box that can move (the press). Balls are pushed out of it along the shortest axis.
 */
export class KinematicBox implements Collider {
  readonly kind = 'kinematic-box';
  enabled = true;
  vx = 0;
  vy = 0;
  /** True when the last contact was against the bottom face. */
  lastFaceBottom = false;
  /** optional kinematic motion, called by the world each substep */
  update?: (dt: number) => void;
  constructor(
    public x0: number,
    public y0: number,
    public x1: number,
    public y1: number,
  ) {}
  minFeature() {
    return Math.max(2, Math.min(this.x1 - this.x0, this.y1 - this.y0) / 2);
  }
  maxSurfaceSpeed() {
    return Math.hypot(this.vx, this.vy);
  }
  test(b: Ball, out: Contact): boolean {
    const cx = b.x < this.x0 ? this.x0 : b.x > this.x1 ? this.x1 : b.x;
    const cy = b.y < this.y0 ? this.y0 : b.y > this.y1 ? this.y1 : b.y;
    const dx = b.x - cx;
    const dy = b.y - cy;
    const d2 = dx * dx + dy * dy;
    if (d2 > 0) {
      if (d2 >= b.r * b.r) return false;
      const d = Math.sqrt(d2);
      out.nx = dx / d;
      out.ny = dy / d;
      out.depth = b.r - d;
      this.lastFaceBottom = cy === this.y1 && dy > 0;
    } else {
      // centre inside the box: push out through the nearest face (anti-stuck)
      const left = b.x - this.x0;
      const right = this.x1 - b.x;
      const top = b.y - this.y0;
      const bottom = this.y1 - b.y;
      const m = Math.min(left, right, top, bottom);
      if (m === bottom) {
        out.nx = 0;
        out.ny = 1;
        out.depth = bottom + b.r;
      } else if (m === left) {
        out.nx = -1;
        out.ny = 0;
        out.depth = left + b.r;
      } else if (m === right) {
        out.nx = 1;
        out.ny = 0;
        out.depth = right + b.r;
      } else {
        out.nx = 0;
        out.ny = -1;
        out.depth = top + b.r;
      }
      this.lastFaceBottom = out.ny > 0;
    }
    out.svx = this.vx;
    out.svy = this.vy;
    return true;
  }
}
