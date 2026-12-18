import type { Body } from '../rigid/body';
import { circle, polygon, splitConvex, polygonCentroid, type PolyShape } from '../rigid/shapes';
import type { RigidSimulation } from '../core/rigidSimulation';
import type { V2TemplateId } from '../../types/settings';
import type { ObjectKind } from '../../types/templateParams';
import { OBJECTS } from '../objects/objects';
import { mixHex } from '../../utils/color';
import type { Rng } from '../../utils/random';

type Sim = RigidSimulation<V2TemplateId>;

// ---- navigation -------------------------------------------------------------------------------------------
/** Speed boost: velocity along (dx, dy) becomes at least `speed`. */
export function boost(b: Body, dx: number, dy: number, speed: number): void {
  const l = Math.hypot(dx, dy) || 1;
  const ux = dx / l;
  const uy = dy / l;
  const along = b.vx * ux + b.vy * uy;
  if (along < speed) {
    b.vx += (speed - along) * ux;
    b.vy += (speed - along) * uy;
  }
}

/** Slowdown zone: exponential damping per second (factor 0..1 kept per second). */
export function slow(b: Body, keepPerSecond: number, dt: number): void {
  const k = Math.pow(Math.max(0.01, keepPerSecond), dt);
  b.vx *= k;
  b.vy *= k;
  b.w *= k;
}

/** Teleports a body, keeping its speed; optional exit direction. Returns false while on cooldown. */
export function teleport(sim: Sim, b: Body, x: number, y: number, exitX = 0, exitY = 0, cooldown = 1): boolean {
  if (b.cooldown > 0) return false;
  sim.burst(b.x, b.y, b.color, 10, 260, 4);
  b.x = x;
  b.y = y;
  if (exitX || exitY) {
    const s = Math.max(b.speed, 150);
    const l = Math.hypot(exitX, exitY) || 1;
    b.vx = (exitX / l) * s;
    b.vy = (exitY / l) * s;
  }
  b.syncTransform();
  b.clearTrail();
  b.cooldown = cooldown;
  sim.burst(x, y, b.color, 10, 260, 4);
  sim.emit('portal', 0.7, sim.stepIndex);
  return true;
}

// ---- population -------------------------------------------------------------------------------------------
/** Multiply: creates `n` clones of `b` with rotated velocities. Returns the clones (cap-limited). */
export function cloneObject(sim: Sim, b: Body, n: number, rng: Rng, cooldown = 1): Body[] {
  const out: Body[] = [];
  for (let k = 0; k < n; k++) {
    const ang = rng.range(-0.8, 0.8);
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    const vx = b.vx * c - b.vy * s;
    const vy = b.vx * s + b.vy * c;
    const sp = Math.hypot(vx, vy) || 1;
    const off = b.radius * 0.7 * (k % 2 ? 1 : -1);
    const nb = sim.spawnObject(b.kind as ObjectKind, b.size || b.radius, b.x + (-vy / sp) * off, b.y + (vx / sp) * off, {
      vx,
      vy,
      color: b.color,
      color2: b.color2,
      deco: b.deco,
      tag: b.tag,
      team: b.team,
      level: b.level,
      angle: b.angle,
      shape: b.size ? undefined : b.shape,
    });
    if (!nb) break;
    nb.cooldown = cooldown;
    out.push(nb);
  }
  b.cooldown = cooldown;
  return out;
}

export type SplitRule = 'halves' | 'thirds' | 'smaller' | 'shape-shift' | 'color-shift';

const SHAPE_CYCLE: ObjectKind[] = ['circle', 'triangle', 'square', 'pentagon', 'hexagon', 'star', 'diamond', 'crystal'];

/**
 * Splits an object along the line through (px, py) with normal (nx, ny).
 * 'halves' slices polygons geometrically (circles become two smaller circles); the other rules spawn
 * smaller copies. Returns the new bodies (empty if the result would be below `minSize` or capped).
 */
export function splitObject(sim: Sim, b: Body, px: number, py: number, nx: number, ny: number, rule: SplitRule, minSize: number, palette: string[], rng: Rng, cooldown = 0.6): Body[] {
  if (b.cooldown > 0 || b.lastChange === sim.stepIndex) return [];
  const sep = 140;
  const out: Body[] = [];
  const baseR = b.size || b.radius;
  if (rule === 'halves' && b.shape.kind === 'poly') {
    const halves = splitConvex(b.wv, px, py, nx, ny);
    if (!halves) return [];
    const areaMin = Math.PI * minSize * minSize;
    if (Math.abs(polygonCentroid(halves[0]).area) < areaMin || Math.abs(polygonCentroid(halves[1]).area) < areaMin) return [];
    if (sim.objs.length + 1 > sim.maxObjects) return [];
    halves.forEach((pts, i) => {
      const off = { x: 0, y: 0 };
      const shape = polygon(pts, off) as PolyShape;
      const dir = i === 0 ? 1 : -1;
      const nb = sim.spawnObject(b.kind as ObjectKind, shape.r, off.x, off.y, {
        shape,
        vx: b.vx + nx * sep * dir,
        vy: b.vy + ny * sep * dir,
        w: b.w,
        color: b.color,
        team: b.team,
        level: b.level + 1,
        deco: 'shard',
      });
      if (nb) {
        nb.cooldown = cooldown;
        nb.lastChange = sim.stepIndex;
        out.push(nb);
      }
    });
  } else {
    const count = rule === 'thirds' ? 3 : 2;
    const k = rule === 'halves' ? Math.SQRT1_2 : rule === 'thirds' ? 0.62 : 0.76;
    const r = baseR * k;
    if (r < minSize) return [];
    if (sim.objs.length + count - 1 > sim.maxObjects) return [];
    let kind = b.kind as ObjectKind;
    if (rule === 'shape-shift') kind = SHAPE_CYCLE[(SHAPE_CYCLE.indexOf(kind) + 1) % SHAPE_CYCLE.length];
    if (b.shape.kind === 'poly' && !b.size) kind = 'circle';
    for (let i = 0; i < count; i++) {
      const a = Math.atan2(ny, nx) + (i * Math.PI * 2) / count;
      const ux = Math.cos(a);
      const uy = Math.sin(a);
      const color = rule === 'color-shift' ? palette[(palette.indexOf(b.color) + 1 + i) % palette.length] ?? rng.pick(palette) : b.color;
      const nb = sim.spawnObject(kind, r, b.x + ux * r * 0.9, b.y + uy * r * 0.9, {
        vx: b.vx + ux * sep,
        vy: b.vy + uy * sep,
        color,
        color2: b.color2,
        deco: b.deco === 'shard' ? '' : b.deco,
        tag: b.tag,
        team: b.team,
        level: b.level + 1,
        angle: b.angle,
      });
      if (nb) {
        nb.cooldown = cooldown;
        nb.lastChange = sim.stepIndex;
        out.push(nb);
      }
    }
  }
  if (out.length) {
    sim.removeObject(b);
    b.lastChange = sim.stepIndex;
  }
  return out;
}

/** Creates the merged object of a and b at their centre of mass; returns it or null. */
export function mergePair(sim: Sim, a: Body, b: Body, make: (x: number, y: number, vx: number, vy: number) => Body | null): Body | null {
  if (a.lastChange === sim.stepIndex || b.lastChange === sim.stepIndex || !a.alive || !b.alive) return null;
  const m = a.mass + b.mass || 1;
  const x = (a.x * a.mass + b.x * b.mass) / m;
  const y = (a.y * a.mass + b.y * b.mass) / m;
  const vx = (a.vx * a.mass + b.vx * b.mass) / m;
  const vy = (a.vy * a.mass + b.vy * b.mass) / m;
  a.lastChange = b.lastChange = sim.stepIndex;
  sim.removeObject(a);
  sim.removeObject(b);
  const nb = make(x, y, vx, vy);
  if (nb) nb.lastChange = sim.stepIndex;
  return nb;
}

/** Changes the shape of a body to another object kind (keeps position and velocity). */
export function transformShape(b: Body, kind: ObjectKind, r = b.size || b.radius): void {
  const def = OBJECTS[kind];
  b.kind = kind;
  b.size = r;
  b.deco = '';
  b.setShape(def.shape(r));
  b.pop = 0.5;
}

/** Grows (k > 1) or shrinks (k < 1) a round or kind-based object. */
export function resize(b: Body, k: number, min = 3, max = 400): void {
  const r = Math.max(min, Math.min(max, (b.size || b.radius) * k));
  if (b.size) {
    b.size = r;
    const def = OBJECTS[b.kind as ObjectKind];
    b.setShape(def ? def.shape(r) : circle(r));
  } else if (b.shape.kind === 'circle') b.setShape(circle(r));
}

// ---- destruction ------------------------------------------------------------------------------------------
/** Applies damage; returns true if the obstacle was destroyed (removed with a burst). */
export function damage(sim: Sim, target: Body, amount: number): boolean {
  if (!target.alive || target.maxHp <= 0) return false;
  target.hp -= amount;
  target.flash = 1;
  if (target.hp > 0) {
    target.color = mixHex(target.color2 || target.color, '#ffffff', 0.5 * (1 - target.hp / target.maxHp));
    sim.emit('collision', 0.4, sim.stepIndex, 3);
    return false;
  }
  sim.world.remove(target);
  const cx = (target.minX + target.maxX) / 2;
  const cy = (target.minY + target.maxY) / 2;
  sim.burst(cx, cy, target.color2 || target.color, 18, 420, 5);
  sim.emit('break', 0.8, sim.stepIndex);
  return true;
}

// ---- forces -----------------------------------------------------------------------------------------------
/** Attraction towards (cx, cy) with softened inverse-square falloff; returns distance. */
export function attract(b: Body, cx: number, cy: number, strength: number, soft = 60): number {
  const dx = cx - b.x;
  const dy = cy - b.y;
  const d2 = dx * dx + dy * dy + soft * soft;
  const d = Math.sqrt(d2);
  const f = (strength * b.mass) / d2;
  b.fx += (dx / d) * f * 1e4;
  b.fy += (dy / d) * f * 1e4;
  return Math.sqrt(dx * dx + dy * dy);
}

/**
 * Pairwise charge forces (like charges repel, opposite attract) with a cutoff radius, using a grid so
 * that hundreds of charges stay cheap. `charge` is read from body.tag (+1 / −1).
 */
export function chargeForces(bodies: Body[], k: number, cutoff: number): void {
  const cell = cutoff;
  const grid = new Map<number, Body[]>();
  for (const b of bodies) {
    const key = Math.floor(b.x / cell) * 65536 + Math.floor(b.y / cell);
    let l = grid.get(key);
    if (!l) grid.set(key, (l = []));
    l.push(b);
  }
  const c2 = cutoff * cutoff;
  for (const a of bodies) {
    const cx = Math.floor(a.x / cell);
    const cy = Math.floor(a.y / cell);
    for (let ix = cx - 1; ix <= cx + 1; ix++) {
      for (let iy = cy - 1; iy <= cy + 1; iy++) {
        const l = grid.get(ix * 65536 + iy);
        if (!l) continue;
        for (const b of l) {
          if (b.id <= a.id) continue;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const d2 = dx * dx + dy * dy;
          if (d2 > c2 || d2 < 1) continue;
          const d = Math.sqrt(d2);
          const soft = Math.max(d, a.radius + b.radius);
          // positive product → repel
          const f = (k * a.tag * b.tag * (1 - d / cutoff)) / (soft * soft) * 1e5;
          const fx = (dx / d) * f;
          const fy = (dy / d) * f;
          a.fx -= fx;
          a.fy -= fy;
          b.fx += fx;
          b.fy += fy;
        }
      }
    }
  }
}

export type GravityMode = 'rotate' | 'random' | 'flip' | 'zero-phases';

/** Periodic gravity changes; deterministic for a given rng. */
export class GravityController {
  angle = Math.PI / 2;
  strength: number;
  private next: number;
  private targetAngle = Math.PI / 2;
  private targetStrength: number;
  changes = 0;
  constructor(
    public mode: GravityMode,
    public interval: number,
    public baseStrength: number,
    private rng: Rng,
  ) {
    this.strength = this.targetStrength = baseStrength;
    this.next = interval;
  }

  /** Advances by dt (physics time); returns true when gravity changed this call. */
  update(t: number, dt: number): boolean {
    let changed = false;
    if (t >= this.next) {
      this.next += this.interval;
      this.changes++;
      changed = true;
      switch (this.mode) {
        case 'rotate':
          this.targetAngle += Math.PI / 2;
          break;
        case 'flip':
          this.targetAngle += Math.PI;
          break;
        case 'random':
          this.targetAngle = this.rng.angle();
          break;
        case 'zero-phases':
          this.targetStrength = this.targetStrength > 0 ? 0 : this.baseStrength;
          if (this.targetStrength > 0) this.targetAngle = Math.PI / 2 + this.rng.range(-0.8, 0.8);
          break;
      }
    }
    const k = Math.min(1, dt * 4);
    this.angle += (this.targetAngle - this.angle) * k;
    this.strength += (this.targetStrength - this.strength) * k;
    return changed;
  }

  get gx(): number {
    return Math.cos(this.angle) * this.strength;
  }
  get gy(): number {
    return Math.sin(this.angle) * this.strength;
  }
}

// ---- territory --------------------------------------------------------------------------------------------
/** Paintable grid: each cell belongs to a team (−1 = neutral). */
export class TerritoryGrid {
  readonly cells: Int8Array;
  readonly counts: number[];
  inside: Uint8Array;
  total = 0;
  constructor(
    public x0: number,
    public y0: number,
    public cols: number,
    public rows: number,
    public cell: number,
    teams: number,
    insideFn: (x: number, y: number) => boolean,
  ) {
    this.cells = new Int8Array(cols * rows).fill(-1);
    this.inside = new Uint8Array(cols * rows);
    this.counts = new Array(teams).fill(0);
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        if (insideFn(x0 + (i + 0.5) * cell, y0 + (j + 0.5) * cell)) {
          this.inside[j * cols + i] = 1;
          this.total++;
        }
      }
    }
  }

  paint(x: number, y: number, r: number, team: number): void {
    const i0 = Math.max(0, Math.floor((x - r - this.x0) / this.cell));
    const i1 = Math.min(this.cols - 1, Math.floor((x + r - this.x0) / this.cell));
    const j0 = Math.max(0, Math.floor((y - r - this.y0) / this.cell));
    const j1 = Math.min(this.rows - 1, Math.floor((y + r - this.y0) / this.cell));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const k = j * this.cols + i;
        if (!this.inside[k]) continue;
        const cx = this.x0 + (i + 0.5) * this.cell - x;
        const cy = this.y0 + (j + 0.5) * this.cell - y;
        if (cx * cx + cy * cy > r * r) continue;
        const prev = this.cells[k];
        if (prev === team) continue;
        if (prev >= 0) this.counts[prev]--;
        this.cells[k] = team;
        this.counts[team]++;
      }
    }
  }

  share(team: number): number {
    return this.total ? this.counts[team] / this.total : 0;
  }
}
