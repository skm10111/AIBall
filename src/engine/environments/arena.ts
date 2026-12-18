import type { Body } from '../rigid/body';
import { arc, box, type ArcGap } from '../rigid/shapes';
import type { RigidSimulation } from '../core/rigidSimulation';
import type { ArenaShape, V2TemplateId } from '../../types/settings';
import type { Rng } from '../../utils/random';
import { RigidWorld } from '../rigid/world';

type Sim = RigidSimulation<V2TemplateId>;

export const ARENA_SIDES: Record<ArenaShape, number> = { circle: 0, square: 4, hexagon: 6, octagon: 8 };

export interface ArenaOptions {
  thickness?: number;
  /** rad/s */
  rotationSpeed?: number;
  /** px/s (negative = shrink) */
  radiusSpeed?: number;
  minRadius?: number;
  /** gaps (circle arenas only), relative to the arena angle */
  gaps?: ArcGap[];
  color?: string;
  restitution?: number;
  friction?: number;
}

/**
 * Closed arena (circle or regular polygon) that can rotate and shrink. Polygon walls are kinematic boxes
 * driven every substep so moving walls push objects correctly; the circle is a thick arc body.
 */
export class Arena {
  bodies: Body[] = [];
  angle = 0;
  readonly sides: number;
  rotationSpeed: number;
  radiusSpeed: number;
  minRadius: number;
  readonly thickness: number;
  private arcBody: Body | null = null;

  constructor(
    sim: Sim,
    public shape: ArenaShape,
    public cx: number,
    public cy: number,
    /** inner radius (circle radius / polygon inradius) */
    public radius: number,
    o: ArenaOptions = {},
  ) {
    this.sides = ARENA_SIDES[shape];
    this.rotationSpeed = o.rotationSpeed ?? 0;
    this.radiusSpeed = o.radiusSpeed ?? 0;
    this.minRadius = o.minRadius ?? radius * 0.3;
    this.thickness = o.thickness ?? 14;
    const color = o.color ?? sim.appearance.boundaryColor;
    const moving = this.rotationSpeed !== 0 || this.radiusSpeed !== 0;
    if (this.sides === 0) {
      const t = this.thickness;
      const b = moving
        ? sim.addKinematic(arc(radius + t / 2, t, o.gaps ?? []), cx, cy, { kind: 'arena', color, pinned: this.radiusSpeed === 0, restitution: o.restitution, friction: o.friction })
        : sim.addFixed(arc(radius + t / 2, t, o.gaps ?? []), cx, cy, { kind: 'arena', color, restitution: o.restitution, friction: o.friction });
      b.w = this.rotationSpeed;
      this.arcBody = b;
      this.bodies.push(b);
    } else {
      const wallT = 40;
      for (let i = 0; i < this.sides; i++) {
        const len = this.edgeLength(radius) + wallT * 1.2;
        const [x, y, a] = this.wallPose(i, radius, wallT);
        const opts = { kind: 'arena', color, angle: a, restitution: o.restitution, friction: o.friction };
        const b = moving ? sim.addKinematic(box(len, wallT), x, y, opts) : sim.addFixed(box(len, wallT), x, y, opts);
        b.data = { ...(b.data ?? {}), visualT: this.thickness };
        this.bodies.push(b);
      }
    }
    if (moving) {
      sim.addAnimator((_t, h) => this.animate(h));
    }
  }

  private edgeLength(r: number): number {
    return 2 * r * Math.tan(Math.PI / this.sides);
  }

  /** pose of wall i (centre + angle) for inradius r */
  private wallPose(i: number, r: number, wallT: number, angle = this.angle): [number, number, number] {
    const a = angle + (i * Math.PI * 2) / this.sides - Math.PI / 2 + (this.sides === 4 ? Math.PI / 4 : 0) + Math.PI / this.sides;
    const d = r + wallT / 2;
    return [this.cx + Math.cos(a) * d, this.cy + Math.sin(a) * d, a + Math.PI / 2];
  }

  private animate(h: number): void {
    const nextAngle = this.angle + this.rotationSpeed * h;
    let nextR = this.radius + this.radiusSpeed * h;
    if (nextR < this.minRadius) nextR = this.minRadius;
    if (this.arcBody) {
      const b = this.arcBody;
      b.w = this.rotationSpeed;
      if (nextR !== this.radius) {
        const s = b.shape as ReturnType<typeof arc>;
        s.r = nextR + this.thickness / 2;
        b.updateMass();
        b.syncTransform();
      }
    } else {
      for (let i = 0; i < this.bodies.length; i++) {
        const b = this.bodies[i];
        const [x, y, a] = this.wallPose(i, nextR, 40, nextAngle);
        // unwrap the target angle next to the current one
        let ta = a;
        while (ta - b.angle > Math.PI) ta -= Math.PI * 2;
        while (ta - b.angle < -Math.PI) ta += Math.PI * 2;
        RigidWorld.drive(b, x, y, ta, h);
        if (nextR !== this.radius) {
          const len = this.edgeLength(nextR) + 48;
          if (Math.abs(len - (b.maxX - b.minX)) > 0.5) b.setShape(box(len, 40));
        }
      }
    }
    this.angle = nextAngle;
    this.radius = nextR;
  }

  /** True if (x, y) is inside the arena with a margin. */
  contains(x: number, y: number, margin = 0): boolean {
    const dx = x - this.cx;
    const dy = y - this.cy;
    if (this.sides === 0) return Math.hypot(dx, dy) < this.radius - margin;
    for (let i = 0; i < this.sides; i++) {
      const a = this.angle + (i * Math.PI * 2) / this.sides - Math.PI / 2 + (this.sides === 4 ? Math.PI / 4 : 0) + Math.PI / this.sides;
      if (dx * Math.cos(a) + dy * Math.sin(a) > this.radius - margin) return false;
    }
    return true;
  }

  /** Uniform random interior point (rejection sampling). */
  randomPoint(rng: Rng, margin = 0): [number, number] {
    const R = this.sides === 0 ? this.radius : this.radius / Math.cos(Math.PI / this.sides);
    for (let k = 0; k < 60; k++) {
      const x = this.cx + rng.range(-R, R);
      const y = this.cy + rng.range(-R, R);
      if (this.contains(x, y, margin)) return [x, y];
    }
    return [this.cx, this.cy];
  }

  /** Draws the arena outline (polygon walls are drawn as their inner edge, thick line). */
  draw(ctx: CanvasRenderingContext2D, stroke: (path: () => void, width: number) => void): void {
    if (this.sides === 0) return; // the arc is drawn by the generic fixed-body renderer
    const R = this.radius / Math.cos(Math.PI / this.sides) + this.thickness / 2 / Math.cos(Math.PI / this.sides);
    stroke(() => {
      ctx.beginPath();
      for (let i = 0; i <= this.sides; i++) {
        const a = this.angle + (i * Math.PI * 2) / this.sides - Math.PI / 2 + (this.sides === 4 ? Math.PI / 4 : 0);
        const x = this.cx + Math.cos(a) * R;
        const y = this.cy + Math.sin(a) * R;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
    }, this.thickness);
  }

  isArenaBody(b: Body): boolean {
    return this.bodies.includes(b);
  }
}
