import { RigidSimulation, type SpawnOptions } from '../../engine/core/rigidSimulation';
import type { Body } from '../../engine/rigid/body';
import { scaleShape } from '../../engine/rigid/shapes';
import { Arena } from '../../engine/environments/arena';
import { resize, splitObject } from '../../engine/mechanics/mechanics';
import { glowStroke } from '../../engine/renderer/glow';
import type { CutMultiplyParams, ObjectKind } from '../../types/settings';
import type { HudData, RenderAssets, SimConfig } from '../../types/simulation';
import { cutCapacity, splitFactor } from './definition';

interface Cutter {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  laser: boolean;
}

const MILESTONES = [10, 25, 50, 100, 200, 300, 500, 750, 1000];

export function formatCount(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/**
 * Cut & Multiply: objects bounce through an arena crossed by moving cutters (rotating blades, sweeping
 * lasers, oscillating or orbiting blades). Every object a cutter slices splits into pieces (geometric
 * halves for polygons, or smaller copies), so the population escalates towards a finale.
 */
export class CutMultiplySimulation extends RigidSimulation<'cut-multiply'> {
  readonly template = 'cut-multiply' as const;
  arena!: Arena;
  cutters: Cutter[] = [];
  splits = 0;
  target = 0;
  private cx = 0;
  private cy = 0;
  private R = 0;
  private lastSplitTime = 0;
  private milestone = 0;
  private accent = '#ffffff';
  private n0 = 1;
  /** cutters are hot (cut) only while the population is below the pacing curve */
  active = true;
  private activeFor = 0;
  private arenaArea = 1;
  private growR = 0;
  /** share of the arena covered by objects */
  fill = 0;

  constructor(config: SimConfig<'cut-multiply'>) {
    super(config);
    this.init();
  }

  get p(): CutMultiplyParams {
    return this.params;
  }

  protected setup(): void {
    const p = this.p;
    this.world.gravityY = p.gravity;
    this.cx = this.width / 2;
    this.cy = this.height * (this.height > this.width ? 0.56 : 0.52);
    this.R = Math.min(this.width, this.height) * 0.44;
    this.arena = new Arena(this, p.arenaShape, this.cx, this.cy, this.R, { thickness: 12 });
    this.accent = this.pickColor();
    const n = Math.max(1, Math.floor(p.initialBalls));
    for (let i = 0; i < n; i++) {
      const [x, y] = this.arena.randomPoint(this.rng, p.ballRadius * 1.3);
      const a = this.rng.angle();
      this.spawnObject(p.objectType, p.ballRadius, x, y, {
        vx: Math.cos(a) * p.ballSpeed,
        vy: Math.sin(a) * p.ballSpeed,
        force: true,
        restitution: Math.min(1, p.bounciness),
        w: this.rng.range(-2, 2),
      });
    }
    const sides = this.arena.sides;
    this.arenaArea = sides === 0 ? Math.PI * this.R * this.R : sides * this.R * this.R * Math.tan(Math.PI / sides);
    this.n0 = n;
    this.target = Math.max(n * 2, Math.min(Math.floor(this.maxObjects * 0.97), Math.floor(cutCapacity(p) * 0.55)));
    // pieces never grow beyond the size at which the target population would cover ~35 % of the arena
    this.growR = Math.max(p.minSize * 2.4, Math.min(p.ballRadius * 0.85, Math.sqrt((0.35 * this.arenaArea) / (this.target * Math.PI))));
    this.updateCutters();
  }

  /** Objects ignore each other when ball collisions are off (walls still collide). */
  spawnObject(kind: ObjectKind, r: number, x: number, y: number, o: SpawnOptions = {}): Body | null {
    const b = super.spawnObject(kind, r, x, y, o);
    if (b && !this.p.ballCollisions) {
      b.category = 2;
      b.mask = 1;
    }
    return b;
  }

  private updateCutters(): void {
    this.cutters = this.cuttersAt(this.physTime);
  }

  /** Cutter segments at physics time t (also used to lead the catch-up aim). */
  cuttersAt(t: number): Cutter[] {
    const p = this.p;
    const w = p.cutterSpeed;
    const n = Math.max(1, Math.floor(p.cutterCount));
    const { cx, cy, R } = this;
    const out: Cutter[] = [];
    const seg = (x: number, y: number, a: number, half: number, laser = false) =>
      out.push({ x1: x - Math.cos(a) * half, y1: y - Math.sin(a) * half, x2: x + Math.cos(a) * half, y2: y + Math.sin(a) * half, laser });
    switch (p.cutterType) {
      case 'rotating':
        for (let i = 0; i < n; i++) seg(cx, cy, w * t + (i * Math.PI) / n, R * 0.94);
        break;
      case 'multi-rotating':
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + Math.PI / 4;
          const d = n === 1 ? 0 : R * 0.48;
          seg(cx + Math.cos(a) * d, cy + Math.sin(a) * d, (i % 2 ? -1 : 1) * w * t + i, R * (n === 1 ? 0.94 : 0.42));
        }
        break;
      case 'laser':
        for (let i = 0; i < n; i++) {
          const y = cy + Math.sin(w * t + (i * Math.PI * 2) / n) * R * 0.82;
          const half = Math.sqrt(Math.max(0, R * R - (y - cy) * (y - cy))) * 0.98;
          seg(cx, y, 0, half, true);
        }
        break;
      case 'oscillating':
        for (let i = 0; i < n; i++) {
          const x = cx + Math.sin(w * t + (i * Math.PI * 2) / n) * R * 0.8;
          const half = Math.sqrt(Math.max(0, R * R - (x - cx) * (x - cx))) * 0.98;
          seg(x, cy, Math.PI / 2, half);
        }
        break;
      case 'orbit':
        for (let i = 0; i < n; i++) {
          const a = w * t + (i * Math.PI * 2) / n;
          seg(cx + Math.cos(a) * R * 0.52, cy + Math.sin(a) * R * 0.52, a * 3, R * 0.26);
        }
        break;
    }
    return out;
  }

  /** Pacing curve: the population allowed at time t grows exponentially to the target at ~85 % of the deadline. */
  allowed(t: number): number {
    const T = this.deadline * 0.85;
    return this.n0 * Math.pow(this.target / this.n0, Math.min(1, t / T)) + 2 + t * 0.15;
  }

  private canSplit(b: Body): boolean {
    const p = this.p;
    if (b.cooldown > 0) return false;
    if (p.splitCondition === 'fast') return b.speed > p.ballSpeed * 0.75;
    if (p.splitCondition === 'grown') return (b.size || b.radius) >= Math.min(Math.max(p.minSize * 2.2, p.ballRadius * 0.55), this.growR * 0.95);
    return true;
  }

  protected afterStep(dt: number): void {
    const p = this.p;
    this.updateCutters();
    // keep the arena lively: relax every object towards the base speed
    for (const b of this.objs) {
      const s = b.speed;
      if (s < 1) {
        const a = this.rng.angle();
        b.vx = Math.cos(a) * p.ballSpeed * 0.5;
        b.vy = Math.sin(a) * p.ballSpeed * 0.5;
      } else if (Math.abs(s - p.ballSpeed) > p.ballSpeed * 0.2) {
        const k = 1 + ((p.ballSpeed - s) / s) * Math.min(1, dt * 1.5);
        b.vx *= k;
        b.vy *= k;
      }
    }
    if (p.growth && this.stepIndex % 6 === 0 && this.fill < 0.4) this.grow(dt * 6);
    let area = 0;
    for (const b of this.objs) area += b.radius * b.radius * Math.PI;
    this.fill = area / this.arenaArea;
    const wasActive = this.active;
    this.active = !this.finished && this.fill < 0.5 && this.objs.length < this.allowed(this.time);
    this.activeFor = this.active && wasActive ? this.activeFor + dt : 0;
    if (this.active) {
      this.cut();
      // catch-up: nothing cut for a while → send one object straight at a cutter
      if (this.time - this.lastSplitTime > (this.splits === 0 ? 0.9 : 3) && this.stepIndex % 120 === 0) this.aimAtCutter();
    }
    const n = this.objs.length;
    while (this.milestone < MILESTONES.length && n >= MILESTONES[this.milestone]) {
      if (MILESTONES[this.milestone] < this.target) this.showBanner(`${formatCount(MILESTONES[this.milestone])}!`, '', this.accent, 0.9);
      this.milestone++;
    }
    if (this.finished) return;
    if (n >= this.target) {
      this.slowMotion(1.6, 0.3);
      this.finish(`${formatCount(n)} pieces!`, `from ${Math.floor(p.initialBalls)} in ${this.time.toFixed(1)} s`, this.accent);
    } else if (!p.growth && this.time > this.deadline * 0.5 && !this.anySplittable()) {
      this.finish(`${formatCount(n)} pieces!`, 'every piece is too small to cut', this.accent);
    } else if (this.time >= this.deadline) {
      this.finish(`${formatCount(n)} pieces!`, `${this.splits} cuts`, this.accent);
    }
  }

  /** True while at least one object is still large enough to be split by the rule. */
  private anySplittable(): boolean {
    const p = this.p;
    const { k } = splitFactor(p.splitRule);
    return this.objs.some((b) => {
      const r = b.size || b.radius;
      return p.splitRule === 'halves' && b.shape.kind === 'poly' ? r * Math.SQRT1_2 >= p.minSize * 1.2 : r * k >= p.minSize;
    });
  }

  private aimAtCutter(): void {
    const p = this.p;
    const { k } = splitFactor(p.splitRule);
    const cands = this.objs.filter((b) => b.cooldown <= 0 && (b.size || b.radius) * k >= p.minSize);
    if (!cands.length || !this.cutters.length) return;
    const b = this.rng.pick(cands);
    const sp = Math.max(b.speed, p.ballSpeed);
    let [tx, ty] = this.nearestCutterPoint(b, this.cutters);
    // lead the target: aim where the cutter will be when the object arrives
    for (let it = 0; it < 3; it++) {
      const tau = Math.hypot(tx - b.x, ty - b.y) / sp;
      [tx, ty] = this.nearestCutterPoint(b, this.cuttersAt(this.physTime + tau));
    }
    const a = Math.atan2(ty - b.y, tx - b.x);
    b.vx = Math.cos(a) * sp;
    b.vy = Math.sin(a) * sp;
  }

  private nearestCutterPoint(b: Body, cutters: Cutter[]): [number, number] {
    let best = Infinity;
    let tx = this.cx;
    let ty = this.cy;
    for (const c of cutters) {
      for (const u of [0.25, 0.5, 0.75]) {
        const x = c.x1 + (c.x2 - c.x1) * u;
        const y = c.y1 + (c.y2 - c.y1) * u;
        const d = (x - b.x) * (x - b.x) + (y - b.y) * (y - b.y);
        if (d < best) {
          best = d;
          tx = x;
          ty = y;
        }
      }
    }
    return [tx, ty];
  }

  private grow(dt: number): void {
    const maxR = this.growR;
    const rate = 1 + dt * 0.12;
    for (const b of this.objs) {
      const r = b.size || b.radius;
      if (r >= maxR) continue;
      if (b.size) resize(b, Math.min(rate, maxR / r));
      else if (b.shape.kind === 'poly') {
        b.setShape(scaleShape(b.shape, Math.min(rate, maxR / r)));
      }
    }
  }

  private cut(): void {
    const p = this.p;
    const list = this.objs.slice();
    for (const b of list) {
      if (!b.alive || !this.canSplit(b)) continue;
      const r = b.size || b.radius;
      for (const c of this.cutters) {
        const dx = c.x2 - c.x1;
        const dy = c.y2 - c.y1;
        const l2 = dx * dx + dy * dy || 1;
        const u = Math.max(0, Math.min(1, ((b.x - c.x1) * dx + (b.y - c.y1) * dy) / l2));
        const px = c.x1 + dx * u;
        const py = c.y1 + dy * u;
        if ((b.x - px) * (b.x - px) + (b.y - py) * (b.y - py) > r * r * 0.25) continue;
        const l = Math.sqrt(l2);
        const nx = -dy / l;
        const ny = dx / l;
        const pieces = splitObject(this, b, px, py, nx, ny, p.splitRule, p.minSize, this.palette, this.rng, p.cooldown);
        if (pieces.length) {
          this.splits++;
          this.lastSplitTime = this.time;
          this.burst(px, py, c.laser ? '#ff2d55' : b.color, 8, 260, 3);
          this.emit('split', 0.5 + Math.min(0.5, r / 80), this.splits % 7);
        }
        break;
      }
    }
  }

  protected counter() {
    return { label: 'Pieces', value: this.objs.length };
  }

  hud(): HudData | null {
    const h = super.hud() ?? {};
    h.status = `Pieces ${formatCount(this.objs.length)} / ${formatCount(this.target)}`;
    h.bar = [{ color: this.accent, fraction: Math.min(1, this.objs.length / Math.max(1, this.target)) }];
    return h;
  }

  protected drawEnvironment(ctx: CanvasRenderingContext2D, _assets: RenderAssets): void {
    const glow = this.appearance.glow ? this.appearance.glowStrength : 0;
    this.arena.draw(ctx, (path, w) => glowStroke(ctx, this.appearance.boundaryColor, w, glow, path));
    this.drawFixedBodies(ctx, (b) => !this.arena.isArenaBody(b) || this.arena.shape === 'circle');
  }

  protected drawForeground(ctx: CanvasRenderingContext2D): void {
    const glow = this.appearance.glow ? Math.max(0.6, this.appearance.glowStrength) : 0;
    ctx.lineCap = 'round';
    ctx.save();
    if (!this.active) ctx.globalAlpha = 0.35;
    for (const c of this.cutters) {
      const path = () => {
        ctx.beginPath();
        ctx.moveTo(c.x1, c.y1);
        ctx.lineTo(c.x2, c.y2);
      };
      if (c.laser) {
        glowStroke(ctx, '#ff2d55', 5, glow, path);
        ctx.strokeStyle = '#ffe0e6';
        ctx.lineWidth = 1.5;
        path();
        ctx.stroke();
        for (const [x, y] of [
          [c.x1, c.y1],
          [c.x2, c.y2],
        ]) {
          ctx.fillStyle = '#ff2d55';
          ctx.beginPath();
          ctx.arc(x, y, 9, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        glowStroke(ctx, '#cfd8ff', 8, glow * 0.6, path);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.5;
        path();
        ctx.stroke();
        const mx = (c.x1 + c.x2) / 2;
        const my = (c.y1 + c.y2) / 2;
        ctx.fillStyle = this.appearance.boundaryColor;
        ctx.beginPath();
        ctx.arc(mx, my, 10, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}
