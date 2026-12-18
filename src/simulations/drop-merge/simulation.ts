import { RigidSimulation } from '../../engine/core/rigidSimulation';
import type { Manifold } from '../../engine/rigid/collide';
import type { Body } from '../../engine/rigid/body';
import { Arena } from '../../engine/environments/arena';
import { wall } from '../../engine/environments/obstacles';
import { mergePair } from '../../engine/mechanics/mechanics';
import { EVOLUTIONS, type EvolutionLevel } from '../../engine/objects/objects';
import { drawObjectShape } from '../../engine/objects/draw';
import { glowStroke } from '../../engine/renderer/glow';
import type { DropMergeParams } from '../../types/settings';
import type { HudData, RenderAssets, SimConfig } from '../../types/simulation';
import { rgba } from '../../utils/color';

const FILL_LIMIT = 0.6;

/**
 * Drop & Merge: objects of an evolution chain drop into a container; two touching objects of the same
 * level merge into the next level. The video ends when the final evolution appears (or at the deadline
 * with the best level reached). Overflow can end the run, pause the drops or clear the lowest level.
 */
export class DropMergeSimulation extends RigidSimulation<'drop-merge'> {
  readonly template = 'drop-merge' as const;
  chain: EvolutionLevel[] = [];
  radii: number[] = [];
  best = 0;
  merges = 0;
  score = 0;
  combo = 0;
  drops = 0;
  overflowing = false;
  arena: Arena | null = null;
  private cx = 0;
  private cy = 0;
  private R = 0;
  private area = 1;
  private nextDropTime = 0.6;
  private nextLevel = 0;
  nextX = 0;
  private lastMerge = -10;
  private cupRimY = 0;
  private openingX = 0;

  constructor(config: SimConfig<'drop-merge'>) {
    super(config);
    this.init();
  }

  get p(): DropMergeParams {
    return this.params;
  }

  get finalLevel(): number {
    return this.chain.length - 1;
  }

  protected setup(): void {
    const p = this.p;
    this.world.gravityY = p.gravity;
    this.chain = EVOLUTIONS[p.evolution] ?? EVOLUTIONS.fruit;
    this.cx = this.width / 2;
    this.cy = this.height * (this.height > this.width ? 0.58 : 0.55);
    this.R = Math.min(this.width, this.height) * (this.height > this.width ? 0.42 : 0.4);
    const n = this.chain.length;
    const base = p.ballRadius;
    const rmax = Math.max(base * 1.5, Math.min(this.R * 0.36, base * Math.pow(1.32, n - 1)));
    const g = Math.pow(rmax / base, 1 / Math.max(1, n - 1));
    this.radii = this.chain.map((_, i) => base * Math.pow(g, i));
    const R = this.R;
    if (p.containerShape === 'cup') {
      const t = 22;
      const top = this.cy - R * 0.95;
      const bottom = this.cy + R;
      wall(this, this.cx - R - t / 2, top, this.cx - R - t / 2, bottom + t / 2, t, 'cup');
      wall(this, this.cx + R + t / 2, top, this.cx + R + t / 2, bottom + t / 2, t, 'cup');
      wall(this, this.cx - R - t, bottom + t / 2, this.cx + R + t, bottom + t / 2, t, 'cup');
      this.cupRimY = top;
      this.area = 2 * R * (bottom - top);
    } else {
      const rot = p.rotatingContainer ? (p.rotationSpeed * Math.PI) / 180 : 0;
      this.arena = new Arena(this, p.containerShape, this.cx, this.cy, R, { rotationSpeed: rot, thickness: 14, friction: 0.5, restitution: 0.2 });
      const sides = this.arena.sides;
      this.area = sides === 0 ? Math.PI * R * R : sides * R * R * Math.tan(Math.PI / sides);
    }
    this.planNext();
  }

  private levelOf(): number {
    const max = Math.max(0, Math.min(this.finalLevel - 1, Math.floor(this.p.maxDropLevel)));
    return Math.min(max, Math.floor(Math.pow(this.rng.next(), 1.6) * (max + 1)));
  }

  /** half width of the drop band for radius r */
  private dropHalfWidth(r: number): number {
    return this.p.containerShape === 'cup' ? this.R - r - 6 : this.R * 0.62 - r;
  }

  private dropY(): number {
    return this.p.containerShape === 'cup' ? this.cupRimY - this.radii[this.nextLevel] - 10 : this.cy - this.R * 0.72;
  }

  private planNext(): void {
    const p = this.p;
    this.nextLevel = this.levelOf();
    // opening hook: the first two drops are identical and land on each other → an instant merge
    if (this.drops < 2) this.nextLevel = 0;
    const r = this.radii[this.nextLevel];
    const W = Math.max(0, this.dropHalfWidth(r));
    if (this.drops === 1) {
      this.nextX = this.openingX;
      return;
    }
    let x = this.cx + this.rng.range(-W, W);
    if (p.dropMode === 'sweep') {
      x = this.cx + Math.sin(this.nextDropTime * 0.9) * W;
    } else if (p.dropMode === 'smart') {
      let target: Body | null = null;
      for (const b of this.objs) if (b.level === this.nextLevel && (!target || b.y < target.y)) target = b;
      if (target) x = target.x + this.rng.range(-r * 0.3, r * 0.3);
    }
    this.nextX = Math.max(this.cx - W, Math.min(this.cx + W, x));
    if (this.drops === 0) this.openingX = this.nextX;
  }

  private makeLevel(level: number, x: number, y: number, vx = 0, vy = 0): Body | null {
    const L = this.chain[level];
    return this.spawnObject(L.kind, this.radii[level], x, y, {
      vx,
      vy,
      level,
      deco: this.p.evolution,
      tag: L.tag,
      color: L.color,
      color2: L.color2,
      restitution: 0.15,
      friction: 0.45,
      force: true,
    });
  }

  protected onContact(m: Manifold): void {
    const a = m.a;
    const b = m.b;
    if (this.finished || a.type !== 'dynamic' || b.type !== 'dynamic') return;
    if (a.level !== b.level || a.level >= this.finalLevel) return;
    const level = a.level + 1;
    // pacing: the final evolution cannot appear in the first part of the video
    if (level === this.finalLevel && this.time < this.deadline * 0.45) return;
    const nb = mergePair(this, a, b, (x, y, vx, vy) => this.makeLevel(level, x, y, vx * 0.5, vy * 0.5 - 60));
    if (!nb) return;
    this.merges++;
    this.combo = this.time - this.lastMerge < 0.7 ? this.combo + 1 : 1;
    this.lastMerge = this.time;
    this.score += ((level + 1) * (level + 2) * 5) * Math.max(1, this.combo);
    const L = this.chain[level];
    this.burst(nb.x, nb.y, L.color, 10 + level * 3, 260 + level * 40, 4);
    this.emit(level >= 3 ? 'evolve' : 'merge', 0.5 + level * 0.06, level);
    if (this.combo >= 3) {
      this.emit('chain', 0.7, this.combo);
      this.showBanner(`Combo ×${this.combo}`, '', L.color, 0.9);
    }
    if (level > this.best) {
      this.best = level;
      if (level === this.finalLevel) {
        this.slowMotion(1.4, 0.35);
        this.finish(`${L.name}!`, `final evolution in ${this.time.toFixed(1)} s`, L.color);
      } else if (level >= 3) this.showBanner(`${L.name}!`, `level ${level + 1} / ${this.chain.length}`, L.color, 1.1);
    }
  }

  protected afterStep(): void {
    const p = this.p;
    if (this.stepIndex % 60 === 0) this.checkOverflow();
    if (this.finished) return;
    if (this.time >= this.nextDropTime && !this.overflowing && this.objs.length < this.maxObjects) {
      this.makeLevel(this.nextLevel, this.nextX, this.dropY(), 0, 40);
      this.drops++;
      this.emit('collision', 0.2, this.drops % 5, 0);
      this.nextDropTime = this.time + (this.drops < 2 ? 0.7 : this.pace() / Math.max(0.2, p.dropRate));
      this.planNext();
    } else if (this.time >= this.nextDropTime) this.nextDropTime = this.time + 0.25;
    if (this.time >= this.deadline) {
      const L = this.chain[this.best];
      this.finish(`${L.name}`, `reached level ${this.best + 1} / ${this.chain.length} · ${this.merges} merges`, L.color);
    }
  }

/** Drop interval multiplier: slower when ahead of the schedule (final level at ~80 % of the deadline), faster when behind. */
  private pace(): number {
    const expected = (this.finalLevel * this.time) / (this.deadline * 0.8);
    if (this.best > expected + 0.5) return 1.8;
    if (this.best < expected - 1.5) return 0.65;
    return 1;
  }

  private fill(): number {
    let a = 0;
    for (const b of this.objs) a += Math.PI * b.radius * b.radius;
    return a / this.area;
  }

  private checkOverflow(): void {
    let over = this.fill() > FILL_LIMIT;
    if (!over && this.p.containerShape === 'cup') {
      for (const b of this.objs) if (b.y - b.radius < this.cupRimY && b.stuckTime >= 1) over = true;
    }
    this.overflowing = over;
    if (!over || this.finished) return;
    if (this.p.overflowMode === 'end' && this.time >= this.deadline * 0.5) {
      const L = this.chain[this.best];
      this.finish(`${L.name}`, `overflow! best: level ${this.best + 1} / ${this.chain.length}`, L.color);
    } else if (this.p.overflowMode !== 'none') {
      let low = Infinity;
      for (const b of this.objs) low = Math.min(low, b.level);
      for (const b of this.objs) {
        if (b.level !== low) continue;
        this.burst(b.x, b.y, b.color, 8, 240, 4);
        this.removeObject(b);
      }
      this.emit('break', 0.8, low);
      this.showBanner('Clear!', `${this.chain[low].name} removed`, this.chain[low].color, 1);
      this.overflowing = false;
    }
  }

  protected counter() {
    return { label: 'Merges', value: this.merges };
  }

  hud(): HudData | null {
    const h = super.hud() ?? {};
    const L = this.chain[this.best];
    h.status = `Best: ${L.name} (${this.best + 1}/${this.chain.length}) · Score ${this.score}`;
    h.bar = this.chain.slice(0, this.best + 1).map((c) => ({ color: c.color, fraction: 1 / this.chain.length }));
    return h;
  }

  protected drawEnvironment(ctx: CanvasRenderingContext2D, _assets: RenderAssets): void {
    const glow = this.appearance.glow ? this.appearance.glowStrength : 0;
    if (this.arena) {
      const arena = this.arena;
      arena.draw(ctx, (path, w) => glowStroke(ctx, this.appearance.boundaryColor, w, glow, path));
      this.drawFixedBodies(ctx, (b) => !arena.isArenaBody(b) || arena.shape === 'circle');
    } else this.drawFixedBodies(ctx);
    if (this.overflowing) {
      ctx.fillStyle = rgba('#ff3355', 0.12 + 0.08 * Math.sin(this.time * 10));
      ctx.fillRect(this.cx - this.R, this.cy - this.R, this.R * 2, this.R * 2);
    }
  }

  protected drawForeground(ctx: CanvasRenderingContext2D): void {
    if (this.finished) return;
    const r = this.radii[this.nextLevel];
    const L = this.chain[this.nextLevel];
    const y = this.dropY();
    const k = Math.min(1, Math.max(0, 1 - (this.nextDropTime - this.time) * 2));
    ctx.save();
    ctx.globalAlpha = 0.35;
    ctx.strokeStyle = L.color;
    ctx.setLineDash([10, 12]);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(this.nextX, y + r);
    ctx.lineTo(this.nextX, this.cy + this.R * 0.9);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 0.5 + 0.5 * k;
    ctx.translate(this.nextX, y);
    drawObjectShape(ctx, L.kind, this.p.evolution, L.tag, r, L.color, L.color2, this.appearance.objectStyle ?? 'glossy');
    ctx.restore();
  }
}
