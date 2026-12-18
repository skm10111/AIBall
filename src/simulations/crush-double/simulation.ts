import { BallSimulation } from '../../engine/core/ballSimulation';
import { KinematicBox, RectContainer, type Collider, type Contact } from '../../engine/collision/shapes';
import type { Ball } from '../../engine/physics/ball';
import type { CrushDoubleParams } from '../../types/settings';
import type { SimConfig, SimStats } from '../../types/simulation';
import { rgba } from '../../utils/color';
import { glowRect, glowStroke } from '../../engine/renderer/glow';

const HOLD_TIME = 0.12;
const UP_SPEED_FACTOR = 1.6;
const STUCK_LIMIT_STEPS = 180; // 0.75 s pinned between press and floor → nudge out

export type PressPhase = 'idle' | 'down' | 'hold' | 'up';

/**
 * Balls move inside a container with a mechanical press. When the press compresses a ball (trigger
 * condition met) the ball is replaced by `multiplyFactor` balls. Each press stroke has a cycle id: a ball
 * (and its children) can multiply at most once per cycle.
 */
export class CrushDoubleSimulation extends BallSimulation<'crush-double'> {
  readonly template = 'crush-double' as const;
  container!: RectContainer;
  press!: KinematicBox;
  /** press bottom y at rest */
  restY = 0;
  /** current stroke number (increments at the start of each down stroke) */
  cycle = 0;
  phase: PressPhase = 'idle';
  presses = 0;
  private queue: Ball[] = [];

  constructor(config: SimConfig<'crush-double'>) {
    super(config);
    this.init();
  }

  get p(): CrushDoubleParams {
    return this.params;
  }

  /** Smallest gap between press and floor: compresses a ball (squeeze) but never crushes it flat. */
  get minGap(): number {
    return this.p.ballRadius * 1.5;
  }

  /** Lowest allowed press position. */
  get maxTravel(): number {
    const c = this.container;
    const minGap = this.minGap;
    const wanted = ((c.y1 - c.y0) * Math.min(95, Math.max(5, this.p.pressDistance))) / 100;
    return Math.max(0, Math.min(wanted, c.y1 - minGap - this.restY));
  }

  protected setup(): void {
    const p = this.p;
    const w = (this.width * Math.min(100, Math.max(30, p.containerWidth))) / 100 - 40;
    const h = (this.height * Math.min(95, Math.max(30, p.containerHeight))) / 100;
    const cx = this.width / 2;
    const cy = this.height * (this.height > this.width ? 0.55 : 0.52);
    const y0 = Math.max(20, cy - h / 2);
    const y1 = Math.min(this.height - 20, cy + h / 2);
    this.container = new RectContainer(cx - w / 2, y0, cx + w / 2, y1);
    const pw = (w * Math.min(100, Math.max(10, p.pressWidth))) / 100;
    this.restY = y0 + (y1 - y0) * 0.14;
    this.press = new KinematicBox(cx - pw / 2, y0 - 4000, cx + pw / 2, this.restY);
    const press = this.press;
    press.update = (h: number) => {
      press.y1 += press.vy * h;
      press.y0 += press.vy * h;
    };
    this.world.colliders = [this.container, this.press];

    const n = Math.max(1, Math.min(this.maxBalls, Math.floor(p.initialBalls)));
    const r = p.ballRadius;
    for (let i = 0; i < n; i++) {
      const x = this.rng.range(this.container.x0 + r * 1.5, this.container.x1 - r * 1.5);
      const y = this.rng.range(this.restY + r * 2, this.container.y1 - r * 1.5);
      const [vx, vy] = this.randomVelocity();
      this.spawnBall(x, y, vx, vy);
    }
    this.spawnedThisStep = 0;
  }

  /** Press displacement below rest at time t, deterministic function of time and the settings. */
  pressOffset(t: number): { offset: number; phase: PressPhase; cycle: number } {
    const p = this.p;
    const travel = this.maxTravel;
    const speed = Math.max(50, p.pressSpeed);
    const tDown = travel / speed;
    const tUp = travel / (speed * UP_SPEED_FACTOR);
    const idle = Math.max(0.1, p.pressInterval);
    const period = idle + tDown + HOLD_TIME + tUp;
    const cycle = Math.floor(t / period);
    let u = t - cycle * period;
    if (u < idle) return { offset: 0, phase: 'idle', cycle };
    u -= idle;
    if (u < tDown) return { offset: travel * (u / tDown), phase: 'down', cycle: cycle + 1 };
    u -= tDown;
    if (u < HOLD_TIME) return { offset: travel, phase: 'hold', cycle: cycle + 1 };
    u -= HOLD_TIME;
    return { offset: travel * Math.max(0, 1 - u / tUp), phase: 'up', cycle: cycle + 1 };
  }

  protected beforeStep(dt: number): void {
    const now = this.pressOffset(this.time);
    const next = this.pressOffset(this.time + dt);
    const targetY = this.restY + next.offset;
    // the box is moved inside the substeps by its velocity, reaching targetY at the end of the step
    this.press.vy = (targetY - this.press.y1) / dt;
    if (now.phase !== this.phase) {
      if (now.phase === 'down') {
        this.cycle = now.cycle;
        this.presses++;
        this.emitSound('press', 1, 0);
      } else if (now.phase === 'up') {
        this.emitSound('press', 0.45, 1);
      }
      this.phase = now.phase;
    }
  }

  protected onWallContact(b: Ball, c: Collider, impact: number, contact: Contact): void {
    if (c === this.press) {
      if (contact.ny > 0.5) b.touchingPress = true;
    } else if (c === this.container && this.container.lastWall === 3) {
      b.touchingFloor = true;
    }
    super.onWallContact(b, c, impact, contact);
  }

  private compressed(b: Ball): boolean {
    if (!b.touchingPress) return false;
    if (this.p.triggerMode === 'contact') return true;
    return b.touchingFloor || b.touchingBall;
  }

  protected afterStep(): void {
    const pressing = this.phase === 'down' || this.phase === 'hold';
    for (const b of this.balls) {
      const squeezed = b.touchingPress && (b.touchingFloor || b.touchingBall);
      b.squash = squeezed && pressing ? Math.min(0.4, b.squash + 0.05) : b.squash * 0.88;
      if (this.phase === 'down' && b.cycle !== this.cycle && this.compressed(b)) {
        b.cycle = this.cycle; // at most once per press cycle
        this.queue.push(b);
      }
      // squeezed balls are pushed sideways out from under the press (like being squeezed out)
      if (squeezed && pressing) {
        const mid = (this.press.x0 + this.press.x1) / 2;
        const side = b.x === mid ? (b.id % 2 ? 1 : -1) : Math.sign(b.x - mid);
        b.vx += side * 45;
      }
      // anti-stuck: pinned between press and floor for too long → eject sideways
      if (squeezed) b.stuckSteps++;
      else b.stuckSteps = 0;
      if (b.stuckSteps > STUCK_LIMIT_STEPS) {
        const side = b.x < (this.press.x0 + this.press.x1) / 2 ? -1 : 1;
        b.vx = side * 600;
        b.vy = 0;
        b.stuckSteps = 0;
      }
    }
    if (this.queue.length) this.processMultiply();
  }

  private processMultiply(): void {
    const factor = Math.max(1, Math.floor(this.p.multiplyFactor));
    for (const b of this.queue) {
      if (!b.alive) continue;
      if (this.balls.length >= this.maxBalls) break;
      // the original ball becomes the first of the `factor` new balls
      const spacing = b.r * 1.1;
      const startX = b.x - ((factor - 1) * spacing) / 2;
      const baseY = b.y;
      let created = 0;
      for (let k = 1; k < factor; k++) {
        const side = k - (factor - 1) / 2;
        const dir = side === 0 ? (k % 2 ? 1 : -1) : Math.sign(side);
        const nb = this.spawnBall(startX + k * spacing, baseY, dir * this.rng.range(250, 520), this.rng.range(-220, -60));
        if (!nb) break;
        nb.cycle = this.cycle;
        nb.squash = 0.2;
        created++;
      }
      if (created === 0) continue;
      b.x = startX;
      b.vx = -this.rng.range(250, 520);
      b.vy = this.rng.range(-220, -60);
      b.color = this.pickColor();
      b.squash = 0.2;
      this.multiplications++;
      this.emitSound('multiply', 0.9, this.balls.length);
      this.burst(b.x, b.y, b.color, 10, 320, 4);
    }
    this.queue.length = 0;
  }

  protected onLiveUpdate(prev: CrushDoubleParams): void {
    const p = this.p;
    if (prev.pressWidth !== p.pressWidth) {
      const c = this.container;
      const cx = (c.x0 + c.x1) / 2;
      const pw = ((c.x1 - c.x0) * Math.min(100, Math.max(10, p.pressWidth))) / 100;
      this.press.x0 = cx - pw / 2;
      this.press.x1 = cx + pw / 2;
    }
  }

  protected drawEnvironment(ctx: CanvasRenderingContext2D): void {
    const c = this.container;
    const color = this.appearance.boundaryColor;
    ctx.save();
    glowStroke(ctx, color, 8, this.appearance.glow ? this.appearance.glowStrength : 0, () => {
      ctx.beginPath();
      ctx.rect(c.x0 - 4, c.y0 - 4, c.x1 - c.x0 + 8, c.y1 - c.y0 + 8);
    });
    ctx.restore();
  }

  protected drawForeground(ctx: CanvasRenderingContext2D): void {
    const pr = this.press;
    const c = this.container;
    const top = c.y0 - 4;
    const plateH = Math.min(46, Math.max(16, pr.y1 - top));
    const color = this.p.pressColor;
    ctx.save();
    // piston body
    const body = ctx.createLinearGradient(pr.x0, 0, pr.x1, 0);
    body.addColorStop(0, rgba(color, 0.55));
    body.addColorStop(0.5, rgba(color, 0.85));
    body.addColorStop(1, rgba(color, 0.55));
    ctx.fillStyle = body;
    ctx.fillRect(pr.x0, top, pr.x1 - pr.x0, Math.max(0, pr.y1 - top - plateH));
    // plate
    const plateTop = pr.y1 - plateH;
    const plate = ctx.createLinearGradient(0, plateTop, 0, pr.y1);
    plate.addColorStop(0, '#f4f4f8');
    plate.addColorStop(1, color);
    glowRect(ctx, color, pr.x0 - 6, plateTop, pr.x1 - pr.x0 + 12, plateH, this.appearance.glow ? this.appearance.glowStrength : 0);
    ctx.fillStyle = plate;
    ctx.fillRect(pr.x0 - 6, plateTop, pr.x1 - pr.x0 + 12, plateH);
    // hazard stripes on the plate
    ctx.beginPath();
    ctx.rect(pr.x0 - 6, plateTop + plateH * 0.3, pr.x1 - pr.x0 + 12, plateH * 0.4);
    ctx.clip();
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    const step = 28;
    for (let x = pr.x0 - 40; x < pr.x1 + 40; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, plateTop + plateH * 0.7);
      ctx.lineTo(x + step / 2, plateTop + plateH * 0.7);
      ctx.lineTo(x + step, plateTop + plateH * 0.3);
      ctx.lineTo(x + step / 2, plateTop + plateH * 0.3);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  stats(): SimStats {
    return {
      balls: this.balls.length,
      counterLabel: 'Balls',
      counterValue: this.balls.length,
      extra: [
        ['Presses', this.presses],
        ['Doubles', this.multiplications],
      ],
    };
  }
}
