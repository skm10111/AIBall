import { Body } from './body';
import { collide, newManifold, type Manifold } from './collide';

export interface RigidWorldOptions {
  gravityX: number;
  gravityY: number;
  /** velocity iterations per substep */
  iterations?: number;
  /** speed limit (px/s) — protects against explosions */
  maxSpeed?: number;
  maxSubsteps?: number;
  /** broadphase cell size (px) */
  cellSize?: number;
}

export interface RigidListener {
  /** called once per touching pair per substep after solving; impact = approaching speed (px/s) */
  onContact?(m: Manifold): void;
  /** called once per overlapping sensor pair per substep (sensor is always `sensor`) */
  onSensor?(sensor: Body, other: Body): void;
}

const BAUMGARTE = 0.25;
const SLOP = 0.6;
const RESTITUTION_THRESHOLD = 45;
const MAX_CORRECTION_SPEED = 900;
const WARM_MATCH = 4;

const cellKey = (cx: number, cy: number) => (cx + 32768) * 65536 + (cy + 32768);

/**
 * Deterministic 2D rigid-body world: circles, convex polygons and rotating arcs; sequential impulses with
 * friction and restitution, split-impulse position correction (no energy gain), uniform-grid broadphase,
 * adaptive substeps (so fast bodies cannot tunnel through thin walls) and sensors.
 */
export class RigidWorld {
  bodies: Body[] = [];
  gravityX: number;
  gravityY: number;
  iterations: number;
  maxSpeed: number;
  maxSubsteps: number;
  cellSize: number;
  listener: RigidListener = {};
  /** true when a non-finite value was detected (preflight rejects such simulations) */
  invalid = false;
  lastSubsteps = 1;
  /** contacts of the last substep (read-only for game logic) */
  contacts: Manifold[] = [];
  private pool: Manifold[] = [];
  private poolUsed = 0;
  private nextId = 1;
  private staticGrid = new Map<number, Body[]>();
  private staticDirty = true;
  private dynGrid = new Map<number, number[]>();
  private dynCellPool: number[][] = [];
  private moving: Body[] = [];
  private fixed: Body[] = [];
  private queryId = 0;
  private warmPrev = new Map<number, Float64Array>();
  private warmCurr = new Map<number, Float64Array>();
  /** total time simulated (seconds) */
  time = 0;
  /** extra per-body force callback (gravity wells, magnets, wind) applied every substep */
  forceField: ((b: Body, h: number) => void) | null = null;
  /** kinematic scripting callback, called at the start of every substep with the substep time */
  onSubstep: ((h: number) => void) | null = null;

  constructor(o: RigidWorldOptions) {
    this.gravityX = o.gravityX;
    this.gravityY = o.gravityY;
    this.iterations = o.iterations ?? 8;
    this.maxSpeed = o.maxSpeed ?? 4500;
    this.maxSubsteps = o.maxSubsteps ?? 12;
    this.cellSize = o.cellSize ?? 90;
  }

  add(b: Body): Body {
    b.id = this.nextId++;
    b.alive = true;
    b.inWorld = true;
    b.syncTransform();
    this.bodies.push(b);
    if (b.type !== 'dynamic' && !this.isMovingType(b)) this.staticDirty = true;
    return b;
  }

  /** Marks a body for removal (removed at the end of the step, keeping iteration order deterministic). */
  remove(b: Body): void {
    if (!b.alive) return;
    b.alive = false;
    if (b.type !== 'dynamic') this.staticDirty = true;
  }

  /** Call after moving/resizing a static body. */
  markStaticDirty(): void {
    this.staticDirty = true;
  }

  private isMovingType(b: Body): boolean {
    // kinematic arcs only rotate in place → they can live in the static grid
    if (b.type === 'dynamic') return true;
    if (b.type === 'kinematic') return b.data?.pinned !== 1;
    return false;
  }

  flush(): void {
    let w = 0;
    let removedFixed = false;
    for (const b of this.bodies) {
      if (b.alive) this.bodies[w++] = b;
      else {
        b.inWorld = false;
        if (b.type !== 'dynamic') removedFixed = true;
      }
    }
    this.bodies.length = w;
    if (removedFixed) this.staticDirty = true;
  }

  chooseSubsteps(dt: number): number {
    let maxTravel = 0;
    let minFeature = Infinity;
    for (const b of this.bodies) {
      if (!b.alive || b.sensor) continue;
      if (b.type === 'static') {
        minFeature = Math.min(minFeature, b.minFeature);
        continue;
      }
      const v = Math.hypot(b.vx, b.vy) + Math.abs(b.w) * b.boundR;
      if (v * dt > maxTravel) maxTravel = v * dt;
      minFeature = Math.min(minFeature, b.minFeature);
    }
    maxTravel += Math.hypot(this.gravityX, this.gravityY) * dt * dt;
    if (!Number.isFinite(minFeature)) minFeature = 10;
    const n = Math.ceil(maxTravel / (0.45 * Math.max(1.5, minFeature)));
    return Math.min(this.maxSubsteps, Math.max(1, n));
  }

  step(dt: number): void {
    const n = this.chooseSubsteps(dt);
    this.lastSubsteps = n;
    const h = dt / n;
    for (let s = 0; s < n; s++) this.substep(h);
    for (const b of this.bodies) {
      b.fx = b.fy = b.torque = 0;
    }
    this.flush();
  }

  // ------------------------------------------------------------------------------------------------------
  private substep(h: number): void {
    this.onSubstep?.(h);
    const maxSpeed = this.maxSpeed;
    // integrate velocities
    for (const b of this.bodies) {
      if (!b.alive || b.type !== 'dynamic') continue;
      if (this.forceField) this.forceField(b, h);
      b.vx += (this.gravityX * b.gravityScale + b.fx * b.invMass) * h;
      b.vy += (this.gravityY * b.gravityScale + b.fy * b.invMass) * h;
      b.w += b.torque * b.invI * h;
      if (b.linearDamping > 0) {
        const k = Math.max(0, 1 - b.linearDamping * h);
        b.vx *= k;
        b.vy *= k;
      }
      if (b.angularDamping > 0) b.w *= Math.max(0, 1 - b.angularDamping * h);
      const v2 = b.vx * b.vx + b.vy * b.vy;
      if (v2 > maxSpeed * maxSpeed) {
        const k = maxSpeed / Math.sqrt(v2);
        b.vx *= k;
        b.vy *= k;
      }
      if (b.w > 60) b.w = 60;
      else if (b.w < -60) b.w = -60;
      b.pvx = b.pvy = b.pw = 0;
    }

    this.findContacts();
    const contacts = this.contacts;
    for (const m of contacts) this.prepare(m, h);
    for (let it = 0; it < this.iterations; it++) {
      for (const m of contacts) this.solveVelocity(m);
      for (const m of contacts) this.solvePosition(m);
    }
    this.storeWarmStart();

    // integrate positions
    for (const b of this.bodies) {
      if (!b.alive || b.type === 'static') continue;
      b.x += (b.vx + b.pvx) * h;
      b.y += (b.vy + b.pvy) * h;
      b.angle += (b.w + b.pw) * h;
      if (!(Number.isFinite(b.x) && Number.isFinite(b.y) && Number.isFinite(b.angle) && Number.isFinite(b.vx) && Number.isFinite(b.vy))) {
        this.invalid = true;
        b.alive = false;
        continue;
      }
      b.syncTransform();
    }
    this.time += h;
    const l = this.listener;
    if (l.onContact) for (const m of contacts) l.onContact(m);
  }

  private manifold(): Manifold {
    if (this.poolUsed >= this.pool.length) this.pool.push(newManifold());
    return this.pool[this.poolUsed++];
  }

  private rebuildStatic(): void {
    this.staticGrid.clear();
    const cs = this.cellSize;
    this.fixed = [];
    for (const b of this.bodies) {
      if (!b.alive || this.isMovingType(b)) continue;
      this.fixed.push(b);
      const x0 = Math.floor(b.minX / cs);
      const y0 = Math.floor(b.minY / cs);
      const x1 = Math.floor(b.maxX / cs);
      const y1 = Math.floor(b.maxY / cs);
      const isArc = b.shape.kind === 'arc';
      const ar = isArc ? (b.shape as { r: number }).r : 0;
      const at = isArc ? (b.shape as { thickness: number }).thickness / 2 + cs * 0.75 : 0;
      for (let cx = x0; cx <= x1; cx++) {
        for (let cy = y0; cy <= y1; cy++) {
          if (isArc) {
            // only cells touching the ring band
            const mx = (cx + 0.5) * cs - b.x;
            const my = (cy + 0.5) * cs - b.y;
            if (Math.abs(Math.hypot(mx, my) - ar) > at) continue;
          }
          const k = cellKey(cx, cy);
          let list = this.staticGrid.get(k);
          if (!list) this.staticGrid.set(k, (list = []));
          list.push(b);
        }
      }
    }
    this.staticDirty = false;
  }

  private findContacts(): void {
    this.poolUsed = 0;
    this.contacts.length = 0;
    if (this.staticDirty) this.rebuildStatic();
    const cs = this.cellSize;
    // moving bodies: dynamic + translating kinematic
    const moving = this.moving;
    moving.length = 0;
    for (const b of this.bodies) {
      if (b.alive && this.isMovingType(b)) {
        b.index = moving.length;
        b.stamp = -1;
        moving.push(b);
      }
    }
    for (const list of this.dynGrid.values()) {
      list.length = 0;
      this.dynCellPool.push(list);
    }
    this.dynGrid.clear();
    for (let i = 0; i < moving.length; i++) {
      const b = moving[i];
      const x0 = Math.floor(b.minX / cs);
      const y0 = Math.floor(b.minY / cs);
      const x1 = Math.min(x0 + 40, Math.floor(b.maxX / cs));
      const y1 = Math.min(y0 + 40, Math.floor(b.maxY / cs));
      for (let cx = x0; cx <= x1; cx++) {
        for (let cy = y0; cy <= y1; cy++) {
          const k = cellKey(cx, cy);
          let list = this.dynGrid.get(k);
          if (!list) {
            list = this.dynCellPool.pop() ?? [];
            this.dynGrid.set(k, list);
          }
          list.push(i);
        }
      }
    }
    // moving vs moving
    for (let i = 0; i < moving.length; i++) {
      const a = moving[i];
      const x0 = Math.floor(a.minX / cs);
      const y0 = Math.floor(a.minY / cs);
      const x1 = Math.min(x0 + 40, Math.floor(a.maxX / cs));
      const y1 = Math.min(y0 + 40, Math.floor(a.maxY / cs));
      for (let cx = x0; cx <= x1; cx++) {
        for (let cy = y0; cy <= y1; cy++) {
          const list = this.dynGrid.get(cellKey(cx, cy));
          if (!list) continue;
          for (const j of list) {
            if (j <= i) continue;
            const b = moving[j];
            if (b.stamp === i) continue;
            b.stamp = i;
            this.testPair(a, b);
          }
        }
      }
    }
    // moving vs fixed
    for (let i = 0; i < moving.length; i++) {
      const a = moving[i];
      if (a.type !== 'dynamic') continue;
      const q = ++this.queryId;
      const x0 = Math.floor(a.minX / cs);
      const y0 = Math.floor(a.minY / cs);
      const x1 = Math.min(x0 + 40, Math.floor(a.maxX / cs));
      const y1 = Math.min(y0 + 40, Math.floor(a.maxY / cs));
      for (let cx = x0; cx <= x1; cx++) {
        for (let cy = y0; cy <= y1; cy++) {
          const list = this.staticGrid.get(cellKey(cx, cy));
          if (!list) continue;
          for (const s of list) {
            if (s.stamp === q || !s.alive) continue;
            s.stamp = q;
            this.testPair(s, a);
          }
        }
      }
    }
  }

  private testPair(a: Body, b: Body): void {
    if (!a.alive || !b.alive) return;
    if (a.type !== 'dynamic' && b.type !== 'dynamic') {
      // kinematic sensors (cutters, zones) still need to see dynamic bodies only
      return;
    }
    if ((a.category & b.mask) === 0 || (b.category & a.mask) === 0) return;
    if (a.maxX < b.minX || b.maxX < a.minX || a.maxY < b.minY || b.maxY < a.minY) return;
    const m = this.manifold();
    if (!collide(a, b, m) || m.count === 0) {
      this.poolUsed--;
      return;
    }
    if (a.sensor || b.sensor) {
      this.poolUsed--;
      const l = this.listener.onSensor;
      if (l) {
        if (a.sensor) l(a, b);
        if (b.sensor && !a.sensor) l(b, a);
      }
      return;
    }
    m.friction = Math.sqrt(Math.max(0, a.friction) * Math.max(0, b.friction));
    m.restitution = Math.max(a.restitution, b.restitution);
    this.contacts.push(m);
  }

  // ------------------------------------------------------------------------------------------------------
  private prepare(m: Manifold, h: number): void {
    const a = m.a;
    const b = m.b;
    const nx = m.nx;
    const ny = m.ny;
    const tx = -ny;
    const ty = nx;
    m.impact = 0;
    for (let k = 0; k < m.count; k++) {
      const p = m.p[k];
      p.rax = p.x - a.x;
      p.ray = p.y - a.y;
      p.rbx = p.x - b.x;
      p.rby = p.y - b.y;
      const rnA = p.rax * ny - p.ray * nx;
      const rnB = p.rbx * ny - p.rby * nx;
      const kn = a.invMass + b.invMass + a.invI * rnA * rnA + b.invI * rnB * rnB;
      p.nMass = kn > 0 ? 1 / kn : 0;
      const rtA = p.rax * ty - p.ray * tx;
      const rtB = p.rbx * ty - p.rby * tx;
      const kt = a.invMass + b.invMass + a.invI * rtA * rtA + b.invI * rtB * rtB;
      p.tMass = kt > 0 ? 1 / kt : 0;
      p.jn = 0;
      p.jt = 0;
      p.pjn = 0;
      // relative velocity at contact
      const dvx = b.vx - b.w * p.rby - (a.vx - a.w * p.ray);
      const dvy = b.vy + b.w * p.rbx - (a.vy + a.w * p.rax);
      const vn = dvx * nx + dvy * ny;
      if (-vn > m.impact) m.impact = -vn;
      p.velBias = vn < -RESTITUTION_THRESHOLD ? -m.restitution * vn : 0;
      p.posBias = Math.min(MAX_CORRECTION_SPEED, (BAUMGARTE * Math.max(0, p.depth - SLOP)) / h);
    }
    m.block = false;
    if (m.count === 2) {
      const p1 = m.p[0];
      const p2 = m.p[1];
      const rn1A = p1.rax * ny - p1.ray * nx;
      const rn1B = p1.rbx * ny - p1.rby * nx;
      const rn2A = p2.rax * ny - p2.ray * nx;
      const rn2B = p2.rbx * ny - p2.rby * nx;
      const im = a.invMass + b.invMass;
      m.k11 = im + a.invI * rn1A * rn1A + b.invI * rn1B * rn1B;
      m.k22 = im + a.invI * rn2A * rn2A + b.invI * rn2B * rn2B;
      m.k12 = im + a.invI * rn1A * rn2A + b.invI * rn1B * rn2B;
      // ensure a reasonable condition number
      m.block = m.k11 * m.k11 < 1000 * (m.k11 * m.k22 - m.k12 * m.k12);
    }
    // warm start from the previous substep (matched by body pair and contact position)
    const prev = this.warmPrev.get(a.id * 1048576 + b.id);
    m.cache = prev ?? null;
    if (!prev) return;
    const pc = prev[0];
    for (let k = 0; k < m.count; k++) {
      const p = m.p[k];
      for (let q = 0; q < pc; q++) {
        const o = 1 + q * 4;
        if (Math.abs(prev[o] - p.x) < WARM_MATCH && Math.abs(prev[o + 1] - p.y) < WARM_MATCH) {
          p.jn = prev[o + 2];
          p.jt = prev[o + 3];
          const ix = nx * p.jn + tx * p.jt;
          const iy = ny * p.jn + ty * p.jt;
          a.vx -= ix * a.invMass;
          a.vy -= iy * a.invMass;
          a.w -= a.invI * (p.rax * iy - p.ray * ix);
          b.vx += ix * b.invMass;
          b.vy += iy * b.invMass;
          b.w += b.invI * (p.rbx * iy - p.rby * ix);
          break;
        }
      }
    }
  }

  private storeWarmStart(): void {
    const curr = this.warmCurr;
    curr.clear();
    for (const m of this.contacts) {
      const arr = m.cache ?? new Float64Array(9);
      arr[0] = m.count;
      for (let k = 0; k < m.count; k++) {
        const p = m.p[k];
        const o = 1 + k * 4;
        arr[o] = p.x;
        arr[o + 1] = p.y;
        arr[o + 2] = p.jn;
        arr[o + 3] = p.jt;
      }
      curr.set(m.a.id * 1048576 + m.b.id, arr);
    }
    this.warmCurr = this.warmPrev;
    this.warmPrev = curr;
  }

  private solveVelocity(m: Manifold): void {
    const a = m.a;
    const b = m.b;
    const nx = m.nx;
    const ny = m.ny;
    const tx = -ny;
    const ty = nx;
    // friction first (bounded by the current normal impulse)
    for (let k = 0; k < m.count; k++) {
      const p = m.p[k];
      const dvx = b.vx - b.w * p.rby - (a.vx - a.w * p.ray);
      const dvy = b.vy + b.w * p.rbx - (a.vy + a.w * p.rax);
      const vt = dvx * tx + dvy * ty;
      let jt = -vt * p.tMass;
      const maxF = m.friction * p.jn;
      const oldT = p.jt;
      p.jt = Math.max(-maxF, Math.min(maxF, oldT + jt));
      jt = p.jt - oldT;
      this.applyImpulse(a, b, p, tx * jt, ty * jt);
    }
    if (m.block) {
      this.solveBlock(m);
      return;
    }
    for (let k = 0; k < m.count; k++) {
      const p = m.p[k];
      const dvx = b.vx - b.w * p.rby - (a.vx - a.w * p.ray);
      const dvy = b.vy + b.w * p.rbx - (a.vy + a.w * p.rax);
      const vn = dvx * nx + dvy * ny;
      let jn = (-vn + p.velBias) * p.nMass;
      const old = p.jn;
      p.jn = Math.max(0, old + jn);
      jn = p.jn - old;
      this.applyImpulse(a, b, p, nx * jn, ny * jn);
    }
  }

  private applyImpulse(a: Body, b: Body, p: { rax: number; ray: number; rbx: number; rby: number }, px: number, py: number): void {
    a.vx -= px * a.invMass;
    a.vy -= py * a.invMass;
    a.w -= a.invI * (p.rax * py - p.ray * px);
    b.vx += px * b.invMass;
    b.vy += py * b.invMass;
    b.w += b.invI * (p.rbx * py - p.rby * px);
  }

  /** Solves both normal impulses of a 2-point manifold together (Box2D block solver) — prevents rocking. */
  private solveBlock(m: Manifold): void {
    const a = m.a;
    const b = m.b;
    const nx = m.nx;
    const ny = m.ny;
    const p1 = m.p[0];
    const p2 = m.p[1];
    const ax = p1.jn;
    const ay = p2.jn;
    const vn1 = (b.vx - b.w * p1.rby - (a.vx - a.w * p1.ray)) * nx + (b.vy + b.w * p1.rbx - (a.vy + a.w * p1.rax)) * ny;
    const vn2 = (b.vx - b.w * p2.rby - (a.vx - a.w * p2.ray)) * nx + (b.vy + b.w * p2.rbx - (a.vy + a.w * p2.rax)) * ny;
    const bx = vn1 - p1.velBias - (m.k11 * ax + m.k12 * ay);
    const by = vn2 - p2.velBias - (m.k12 * ax + m.k22 * ay);
    const det = m.k11 * m.k22 - m.k12 * m.k12;
    let x1: number;
    let x2: number;
    // case 1: both active
    x1 = -(m.k22 * bx - m.k12 * by) / det;
    x2 = -(-m.k12 * bx + m.k11 * by) / det;
    if (!(x1 >= 0 && x2 >= 0)) {
      // case 2: only point 1
      x1 = -bx / m.k11;
      x2 = 0;
      const v2 = m.k12 * x1 + by;
      if (!(x1 >= 0 && v2 >= 0)) {
        // case 3: only point 2
        x1 = 0;
        x2 = -by / m.k22;
        const v1 = m.k12 * x2 + bx;
        if (!(x2 >= 0 && v1 >= 0)) {
          // case 4: none
          x1 = 0;
          x2 = 0;
          if (!(bx >= 0 && by >= 0)) {
            // degenerate: fall back to the old impulses
            return;
          }
        }
      }
    }
    const d1 = x1 - ax;
    const d2 = x2 - ay;
    p1.jn = x1;
    p2.jn = x2;
    this.applyImpulse(a, b, p1, nx * d1, ny * d1);
    this.applyImpulse(a, b, p2, nx * d2, ny * d2);
  }

  /** Split impulse: pseudo velocities push overlapping bodies apart without adding kinetic energy. */
  private solvePosition(m: Manifold): void {
    const a = m.a;
    const b = m.b;
    const nx = m.nx;
    const ny = m.ny;
    for (let k = 0; k < m.count; k++) {
      const p = m.p[k];
      if (p.posBias <= 0) continue;
      const dvx = b.pvx - b.pw * p.rby - (a.pvx - a.pw * p.ray);
      const dvy = b.pvy + b.pw * p.rbx - (a.pvy + a.pw * p.rax);
      const vn = dvx * nx + dvy * ny;
      let j = (p.posBias - vn) * p.nMass;
      const old = p.pjn;
      p.pjn = Math.max(0, old + j);
      j = p.pjn - old;
      const px = nx * j;
      const py = ny * j;
      a.pvx -= px * a.invMass;
      a.pvy -= py * a.invMass;
      a.pw -= a.invI * (p.rax * py - p.ray * px);
      b.pvx += px * b.invMass;
      b.pvy += py * b.invMass;
      b.pw += b.invI * (p.rbx * py - p.rby * px);
    }
  }

  /** Moves a kinematic body towards a target pose over `dt` by setting its velocities (contact-correct). */
  static drive(b: Body, tx: number, ty: number, tAngle: number, dt: number): void {
    b.vx = (tx - b.x) / dt;
    b.vy = (ty - b.y) / dt;
    b.w = (tAngle - b.angle) / dt;
  }

  /** Bodies whose shape contains the point. */
  queryPoint(px: number, py: number, out: Body[] = []): Body[] {
    for (const b of this.bodies) {
      if (!b.alive) continue;
      if (px < b.minX || px > b.maxX || py < b.minY || py > b.maxY) continue;
      out.push(b);
    }
    return out;
  }

  dynamicCount(): number {
    let n = 0;
    for (const b of this.bodies) if (b.alive && b.type === 'dynamic') n++;
    return n;
  }
}

export { Body };
