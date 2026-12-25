import { BallSimulation } from '../../engine/core/ballSimulation';
import { CircleContainer, RectContainer, StaticCircle, type Collider, type Contact } from '../../engine/collision/shapes';
import type { Ball } from '../../engine/physics/ball';
import type { BallMultiplierParams } from '../../types/settings';
import type { SimConfig, SimStats } from '../../types/simulation';
import { rgba } from '../../utils/color';
import { glowCircle, glowStroke } from '../../engine/renderer/glow';

const MIN_MULTIPLY_IMPACT = 20;

/**
 * Balls bounce inside a circle or rectangle and multiply (×factor) when they hit the wall
 * or a designated multiplier object, limited by a per-ball cooldown and the max ball count.
 */
export class BallMultiplierSimulation extends BallSimulation<'ball-multiplier'> {
  readonly template = 'ball-multiplier' as const;
  container!: CircleContainer | RectContainer;
  multiplier: StaticCircle | null = null;
  private queue: Ball[] = [];

  constructor(config: SimConfig<'ball-multiplier'>) {
    super(config);
    this.init();
  }

  get p(): BallMultiplierParams {
    return this.params;
  }

  /** Centre of the play area (slightly below middle in portrait to leave room for the title). */
  get center(): { x: number; y: number } {
    const portrait = this.height > this.width;
    return { x: this.width / 2, y: this.height * (portrait ? 0.54 : 0.5) };
  }

  protected setup(): void {
    const p = this.p;
    const { x: cx, y: cy } = this.center;
    const size = Math.min(100, Math.max(20, p.boundarySize)) / 100;
    if (p.boundaryShape === 'circle') {
      const R = (Math.min(this.width, this.height) / 2 - 40) * size;
      this.container = new CircleContainer(cx, cy, R, p.boundaryThickness);
    } else {
      const w = (this.width - 80) * size;
      const h = Math.min(this.height * 0.72, w * 1.25);
      this.container = new RectContainer(cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2);
    }
    const colliders: Collider[] = [this.container];
    if (p.multiplyOn === 'object') {
      this.multiplier = new StaticCircle(cx, cy, Math.max(10, p.objectRadius));
      colliders.push(this.multiplier);
    }
    this.world.colliders = colliders;

    const n = Math.max(1, Math.min(this.maxBalls, Math.floor(p.initialBalls)));
    for (let i = 0; i < n; i++) {
      const [x, y] = this.randomInteriorPoint();
      const [vx, vy] = this.randomVelocity();
      const b = this.spawnBall(x, y, vx, vy);
      if (b) b.cooldown = 0.2;
    }
    this.spawnedThisStep = 0;
  }

  private randomInteriorPoint(): [number, number] {
    const r = this.p.ballRadius;
    const c = this.container;
    for (let tries = 0; tries < 50; tries++) {
      let x: number;
      let y: number;
      if (c instanceof CircleContainer) {
        const a = this.rng.angle();
        const d = Math.sqrt(this.rng.next()) * Math.max(0, c.radius - r * 1.5);
        x = c.cx + Math.cos(a) * d;
        y = c.cy + Math.sin(a) * d;
      } else {
        x = this.rng.range(c.x0 + r * 1.5, c.x1 - r * 1.5);
        y = this.rng.range(c.y0 + r * 1.5, c.y1 - r * 1.5);
      }
      if (this.multiplier && Math.hypot(x - this.multiplier.cx, y - this.multiplier.cy) < this.multiplier.radius + r * 2) {
        continue;
      }
      return [x, y];
    }
    // fallback: just above the multiplier object / centre
    return [this.center.x, this.center.y - (this.multiplier ? this.multiplier.radius + r * 3 : 0)];
  }

  protected onWallContact(b: Ball, c: Collider, impact: number, contact: Contact): void {
    super.onWallContact(b, c, impact, contact);
    if (impact < MIN_MULTIPLY_IMPACT || b.cooldown > 0) return;
    const trigger = this.p.multiplyOn === 'object' ? c === this.multiplier : c === this.container;
    if (!trigger) return;
    b.cooldown = Math.max(0.02, this.p.cooldown); // mark immediately: one multiplication per contact
    this.queue.push(b);
  }

  protected afterStep(): void {
    if (!this.queue.length) return;
    const factor = Math.max(1, Math.floor(this.p.multiplyFactor));
    for (const b of this.queue) {
      if (!b.alive) continue;
      let created = 0;
      for (let k = 1; k < factor; k++) {
        const ang = this.rng.range(-0.7, 0.7);
        const cos = Math.cos(ang);
        const sin = Math.sin(ang);
        const vx = b.vx * cos - b.vy * sin;
        const vy = b.vx * sin + b.vy * cos;
        const speed = Math.hypot(vx, vy) || 1;
        // offset sideways (perpendicular to the velocity) so clones don't start perfectly overlapped
        const ox = (-vy / speed) * b.r * 0.6 * (k % 2 ? 1 : -1);
        const oy = (vx / speed) * b.r * 0.6 * (k % 2 ? 1 : -1);
        const nb = this.spawnBall(b.x + ox, b.y + oy, vx, vy);
        if (!nb) break;
        nb.cooldown = Math.max(0.02, this.p.cooldown);
        created++;
      }
      if (created > 0) {
        this.multiplications++;
        this.emitSound('multiply', 0.8, this.balls.length);
        this.burst(b.x, b.y, b.color, 6, 260, 4);
      }
    }
    this.queue.length = 0;
  }

  protected onLiveUpdate(prev: BallMultiplierParams): void {
    const p = this.p;
    if (this.container instanceof CircleContainer) this.container.thickness = p.boundaryThickness;
    if (this.multiplier && prev.objectRadius !== p.objectRadius) this.multiplier.radius = Math.max(10, p.objectRadius);
  }

  protected drawEnvironment(ctx: CanvasRenderingContext2D): void {
    const color = this.appearance.boundaryColor;
    const t = this.p.boundaryThickness;
    const glow = this.appearance.glow ? this.appearance.glowStrength : 0;
    const c = this.container;
    ctx.save();
    glowStroke(ctx, color, t, glow, () => {
      ctx.beginPath();
      if (c instanceof CircleContainer) ctx.arc(c.cx, c.cy, c.radius + t / 2, 0, Math.PI * 2);
      else ctx.rect(c.x0 - t / 2, c.y0 - t / 2, c.x1 - c.x0 + t, c.y1 - c.y0 + t);
    });
    ctx.restore();

    const m = this.multiplier;
    if (m) {
      ctx.save();
      const g = ctx.createRadialGradient(m.cx, m.cy, m.radius * 0.2, m.cx, m.cy, m.radius);
      g.addColorStop(0, rgba(color, 0.95));
      g.addColorStop(1, rgba(color, 0.55));
      glowCircle(ctx, color, m.cx, m.cy, m.radius, glow * 1.4);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(m.cx, m.cy, m.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0b0b12';
      ctx.font = `bold ${Math.round(m.radius * 0.7)}px Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`×${Math.floor(this.p.multiplyFactor)}`, m.cx, m.cy + m.radius * 0.04);
      ctx.restore();
    }
  }

  stats(): SimStats {
    return {
      balls: this.balls.length,
      counterLabel: 'Balls',
      counterValue: this.balls.length,
      extra: [
        ['Multiplications', this.multiplications],
        ['Max', this.maxBalls],
      ],
    };
  }
}
