import { BallSimulation } from '../../engine/core/ballSimulation';
import { ArcRing } from '../../engine/collision/shapes';
import type { Ball } from '../../engine/physics/ball';
import type { BallEscapeParams } from '../../types/settings';
import type { SimConfig, SimStats } from '../../types/simulation';
import { hslToHex } from '../../utils/color';
import { glowStroke } from '../../engine/renderer/glow';

const DEG = Math.PI / 180;
const REGENERATE_DELAY = 0.8;

interface RingState {
  ring: ArcRing;
  color: string;
  /** a ball has escaped through this ring at least once */
  escaped: boolean;
}

/**
 * One or more balls bounce inside concentric rotating rings and try to escape through the gaps.
 * Rings can disappear (with particles) when escaped; fully escaped balls are counted and can respawn.
 */
export class BallEscapeSimulation extends BallSimulation<'ball-escape'> {
  readonly template = 'ball-escape' as const;
  rings: RingState[] = [];
  escapedBalls = 0;
  ringsCleared = 0;
  private cx = 0;
  private cy = 0;
  private regenerateAt = -1;

  constructor(config: SimConfig<'ball-escape'>) {
    super(config);
    this.init();
  }

  get p(): BallEscapeParams {
    return this.params;
  }

  get center(): { x: number; y: number } {
    return { x: this.cx, y: this.cy };
  }

  private angularVelocity(i: number): number {
    const p = this.p;
    const speed = (p.rotationSpeed + i * p.speedIncrement) * DEG;
    const dir = p.rotationDirection === 'clockwise' ? 1 : p.rotationDirection === 'anticlockwise' ? -1 : i % 2 === 0 ? 1 : -1;
    return speed * dir;
  }

  private ringColor(i: number, n: number): string {
    return this.p.ringColorMode === 'fixed' ? this.p.ringColor : hslToHex((i * 300) / Math.max(1, n) + 190, 90, 60);
  }

  protected setup(): void {
    const p = this.p;
    this.cx = this.width / 2;
    this.cy = this.height / 2;
    const maxR = Math.min(this.width, this.height) / 2 - 20 - p.ringThickness / 2;
    const rings: RingState[] = [];
    const want = Math.max(1, Math.floor(p.ringCount));
    for (let i = 0; i < want; i++) {
      const R = p.innerRadius + i * p.ringSpacing;
      if (R > maxR && i > 0) break;
      const ring = new ArcRing(this.cx, this.cy, Math.min(R, maxR), p.ringThickness, this.rng.angle(), Math.max(0, p.gapSize) * DEG, this.angularVelocity(i));
      ring.index = i;
      rings.push({ ring, color: '', escaped: false });
    }
    rings.forEach((r, i) => (r.color = this.ringColor(i, rings.length)));
    this.rings = rings;
    this.world.colliders = rings.map((r) => r.ring);
    this.spawnInitialBalls();
  }

  private spawnInitialBalls(): void {
    const n = Math.max(1, Math.min(this.maxBalls, Math.floor(this.p.initialBalls)));
    const spread = Math.max(0, this.p.innerRadius - this.p.ballRadius * 2) * 0.5;
    for (let i = 0; i < n; i++) {
      const a = this.rng.angle();
      const d = n === 1 ? 0 : spread * Math.sqrt(this.rng.next());
      const [vx, vy] = this.randomVelocity();
      this.spawnBall(this.cx + Math.cos(a) * d, this.cy + Math.sin(a) * d, vx, vy);
    }
    this.spawnedThisStep = 0;
  }

  /** Visible (non-disappeared) rings. */
  get activeRings(): number {
    let n = 0;
    for (const r of this.rings) if (r.ring.enabled) n++;
    return n;
  }

  protected afterStep(): void {
    const p = this.p;
    const half = p.ringThickness / 2;
    const n = this.rings.length;
    for (const b of this.balls) {
      const d = Math.hypot(b.x - this.cx, b.y - this.cy);
      // centre moved past the outer surface of the next ring → escaped it (works even when rings are
      // packed closer than a ball diameter)
      while (b.ringsEscaped < n) {
        const rs = this.rings[b.ringsEscaped];
        if (d > rs.ring.radius + half) {
          b.ringsEscaped++;
          this.onRingEscaped(b, rs);
          if (b.ringsEscaped === n) this.onFullyEscaped(b);
        } else break;
      }
      // fell back inward through a gap?
      while (b.ringsEscaped > 0) {
        const rs = this.rings[b.ringsEscaped - 1];
        if (d < rs.ring.radius - half) b.ringsEscaped--;
        else break;
      }
      // left the screen
      const m = b.r * 4;
      if (b.x < -m || b.x > this.width + m || b.y < -m || b.y > this.height + m) this.removeBall(b);
    }

    // regenerate rings when everything is cleared, so long videos keep going
    if (p.regenerateRings && this.regenerateAt < 0) {
      const allGone = this.activeRings === 0;
      const noneInside = this.balls.every((b) => !b.alive || b.ringsEscaped >= n);
      if ((allGone && noneInside) || this.balls.every((b) => !b.alive)) this.regenerateAt = this.time + REGENERATE_DELAY;
    }
    if (this.regenerateAt >= 0 && this.time >= this.regenerateAt) {
      this.regenerateAt = -1;
      this.regenerate();
    }
  }

  private onRingEscaped(b: Ball, rs: RingState): void {
    if (!rs.ring.enabled) return;
    const first = !rs.escaped;
    rs.escaped = true;
    if (this.p.disappearOnEscape) {
      rs.ring.enabled = false;
      this.ringsCleared++;
      this.emitSound('escape', 1, this.ringsCleared);
      this.ringBurst(rs);
    } else if (first) {
      this.emitSound('escape', 0.7, this.rings.indexOf(rs));
      this.burst(b.x, b.y, rs.color, 14, 300, 4);
    }
  }

  private onFullyEscaped(b: Ball): void {
    this.escapedBalls++;
    this.emitSound('escape', 1, 100 + this.escapedBalls);
    this.burst(b.x, b.y, b.color, 24, 420, 5);
    // respawn only while there is something left to escape from; otherwise the rings get rebuilt
    if (this.p.respawnOnEscape && this.activeRings > 0) {
      const [vx, vy] = this.randomVelocity();
      this.spawnBall(this.cx, this.cy, vx, vy);
    }
  }

  private ringBurst(rs: RingState): void {
    if (!this.appearance.particles) return;
    const points = 36;
    for (let k = 0; k < points; k++) {
      const a = (k / points) * Math.PI * 2;
      if (rs.ring.inGap(a)) continue;
      this.burst(this.cx + Math.cos(a) * rs.ring.radius, this.cy + Math.sin(a) * rs.ring.radius, rs.color, 2, 240, 4);
    }
  }

  private regenerate(): void {
    for (const rs of this.rings) {
      rs.ring.enabled = true;
      rs.escaped = false;
    }
    for (const b of this.balls) this.removeBall(b);
    this.spawnInitialBalls();
  }

  protected onLiveUpdate(prev: BallEscapeParams): void {
    const p = this.p;
    const n = this.rings.length;
    this.rings.forEach((rs, i) => {
      rs.ring.angularVelocity = this.angularVelocity(i);
      rs.ring.gap = Math.max(0, p.gapSize) * DEG;
      rs.color = this.ringColor(i, n);
    });
    void prev;
  }

  protected drawEnvironment(ctx: CanvasRenderingContext2D): void {
    const glow = this.appearance.glow ? this.appearance.glowStrength * 0.7 : 0;
    ctx.save();
    ctx.lineCap = 'round';
    for (const rs of this.rings) {
      const r = rs.ring;
      if (!r.enabled) continue;
      glowStroke(ctx, rs.color, this.p.ringThickness, glow, () => {
        ctx.beginPath();
        if (r.gap <= 0) ctx.arc(this.cx, this.cy, r.radius, 0, Math.PI * 2);
        else ctx.arc(this.cx, this.cy, r.radius, r.angle + r.gap / 2, r.angle - r.gap / 2 + Math.PI * 2);
      });
    }
    ctx.restore();
  }

  stats(): SimStats {
    return {
      balls: this.balls.length,
      counterLabel: 'Escaped',
      counterValue: this.escapedBalls,
      extra: [
        ['Rings', `${this.activeRings}/${this.rings.length}`],
        ['Balls', this.balls.length],
      ],
    };
  }
}
