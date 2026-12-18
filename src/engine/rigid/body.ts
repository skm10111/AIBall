import { shapeArea, shapeInertia, shapeMinFeature, shapeRadius, type Shape } from './shapes';

export type BodyType = 'dynamic' | 'kinematic' | 'static';

export interface BodyOptions {
  type?: BodyType;
  x?: number;
  y?: number;
  angle?: number;
  vx?: number;
  vy?: number;
  w?: number;
  /** mass per 1000 px² */
  density?: number;
  friction?: number;
  restitution?: number;
  gravityScale?: number;
  linearDamping?: number;
  angularDamping?: number;
  sensor?: boolean;
  /** collision category bits of this body */
  category?: number;
  /** categories this body collides with */
  mask?: number;
  fixedRotation?: boolean;
}

export const TRAIL_CAPACITY = 32;

/**
 * Rigid body. Game data (kind, team, level, colour …) lives in the public fields at the bottom so that
 * mechanics can share bodies without extra lookup tables.
 */
export class Body {
  id = 0;
  type: BodyType = 'dynamic';
  shape: Shape;
  x = 0;
  y = 0;
  angle = 0;
  vx = 0;
  vy = 0;
  w = 0;
  /** external force / torque accumulated for the next step (cleared after the step) */
  fx = 0;
  fy = 0;
  torque = 0;
  mass = 0;
  invMass = 0;
  inertia = 0;
  invI = 0;
  density = 1;
  friction = 0.3;
  restitution = 0.5;
  gravityScale = 1;
  linearDamping = 0;
  angularDamping = 0.05;
  sensor = false;
  category = 1;
  mask = 0xffff;
  fixedRotation = false;
  alive = true;
  /** true while the body is in a world */
  inWorld = false;
  /** world-space polygon vertices / normals (valid after syncTransform) */
  wv: number[] = [];
  wn: number[] = [];
  boundR = 0;
  minFeature = 1;
  // AABB
  minX = 0;
  minY = 0;
  maxX = 0;
  maxY = 0;
  /** pseudo velocities for split-impulse position correction */
  pvx = 0;
  pvy = 0;
  pw = 0;
  /** broadphase scratch */
  index = 0;
  stamp = -1;

  // ---- game data ----
  /** object family / kind, e.g. 'circle', 'fruit', 'brick', 'wall', 'cutter' */
  kind = '';
  /** drawing decoration set (evolution chain name, 'shard' for sliced polygons); '' = draw by kind */
  deco = '';
  /** nominal object radius used for sprites (0 = draw the raw shape) */
  size = 0;
  /** competitor / team index, −1 = none */
  team = -1;
  /** evolution / merge level */
  level = 0;
  color = '#ffffff';
  color2 = '';
  /** health points (destructible obstacles) */
  hp = 0;
  maxHp = 0;
  /** seconds until the body may trigger a mechanic again */
  cooldown = 0;
  /** step index of the last mechanic that changed this body (prevents double merges in one step) */
  lastChange = -1;
  /** simulation step the body was spawned on (−1 = not spawned by a simulation) */
  bornStep = -1;
  /** generic counters used by mechanics */
  hits = 0;
  score = 0;
  shield = 0;
  /** 0..1 visual flash after a hit */
  flash = 0;
  /** visual scale (spawn pop-in) */
  pop = 1;
  /** free-form numeric tag used by templates */
  tag = 0;
  /** free-form data */
  data: Record<string, number | string> | null = null;
  // trail ring buffer
  trail = new Float32Array(TRAIL_CAPACITY * 2);
  trailHead = 0;
  trailCount = 0;
  stuckTime = 0;

  constructor(shape: Shape, o: BodyOptions = {}) {
    this.shape = shape;
    this.type = o.type ?? 'dynamic';
    this.x = o.x ?? 0;
    this.y = o.y ?? 0;
    this.angle = o.angle ?? 0;
    this.vx = o.vx ?? 0;
    this.vy = o.vy ?? 0;
    this.w = o.w ?? 0;
    this.density = o.density ?? 1;
    this.friction = o.friction ?? 0.3;
    this.restitution = o.restitution ?? 0.5;
    this.gravityScale = o.gravityScale ?? 1;
    this.linearDamping = o.linearDamping ?? 0;
    this.angularDamping = o.angularDamping ?? 0.05;
    this.sensor = o.sensor ?? false;
    this.category = o.category ?? 1;
    this.mask = o.mask ?? 0xffff;
    this.fixedRotation = o.fixedRotation ?? false;
    this.updateMass();
    this.syncTransform();
  }

  /** Recomputes mass / inertia / bounds after a shape or density change. */
  updateMass(): void {
    this.boundR = shapeRadius(this.shape);
    this.minFeature = shapeMinFeature(this.shape);
    if (this.type !== 'dynamic' || this.shape.kind === 'arc') {
      this.mass = this.invMass = this.inertia = this.invI = 0;
      return;
    }
    const area = shapeArea(this.shape);
    this.mass = Math.max(1e-4, (this.density * area) / 1000);
    this.invMass = 1 / this.mass;
    this.inertia = (this.density * shapeInertia(this.shape)) / 1000;
    this.invI = this.fixedRotation || this.inertia <= 0 ? 0 : 1 / this.inertia;
  }

  setShape(shape: Shape): void {
    this.shape = shape;
    this.updateMass();
    this.syncTransform();
  }

  /** Updates world-space vertices and the AABB. */
  syncTransform(): void {
    const s = this.shape;
    if (s.kind === 'poly') {
      const c = Math.cos(this.angle);
      const sn = Math.sin(this.angle);
      const n = s.count;
      if (this.wv.length !== n * 2) {
        this.wv = new Array(n * 2);
        this.wn = new Array(n * 2);
      }
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (let i = 0; i < n; i++) {
        const lx = s.v[i * 2];
        const ly = s.v[i * 2 + 1];
        const x = this.x + lx * c - ly * sn;
        const y = this.y + lx * sn + ly * c;
        this.wv[i * 2] = x;
        this.wv[i * 2 + 1] = y;
        const nx = s.n[i * 2];
        const ny = s.n[i * 2 + 1];
        this.wn[i * 2] = nx * c - ny * sn;
        this.wn[i * 2 + 1] = nx * sn + ny * c;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
      this.minX = minX;
      this.minY = minY;
      this.maxX = maxX;
      this.maxY = maxY;
    } else {
      const r = this.boundR;
      this.minX = this.x - r;
      this.minY = this.y - r;
      this.maxX = this.x + r;
      this.maxY = this.y + r;
    }
  }

  get speed(): number {
    return Math.hypot(this.vx, this.vy);
  }

  /** Approximate radius for gameplay (size comparisons, spawn spacing). */
  get radius(): number {
    return this.boundR;
  }

  applyImpulse(ix: number, iy: number): void {
    this.vx += ix * this.invMass;
    this.vy += iy * this.invMass;
  }

  recordTrail(): void {
    const i = this.trailHead * 2;
    this.trail[i] = this.x;
    this.trail[i + 1] = this.y;
    this.trailHead = (this.trailHead + 1) % TRAIL_CAPACITY;
    if (this.trailCount < TRAIL_CAPACITY) this.trailCount++;
  }

  clearTrail(): void {
    this.trailCount = 0;
    this.trailHead = 0;
  }

  /** k = 0 is the newest trail point. */
  trailPoint(k: number, out: { x: number; y: number }): boolean {
    if (k >= this.trailCount) return false;
    const idx = (this.trailHead - 1 - k + TRAIL_CAPACITY * 2) % TRAIL_CAPACITY;
    out.x = this.trail[idx * 2];
    out.y = this.trail[idx * 2 + 1];
    return true;
  }
}
