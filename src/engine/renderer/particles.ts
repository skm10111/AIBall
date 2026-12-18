import type { Rng } from '../../utils/random';

const MAX_PARTICLES = 2000;

/** Pooled particle system in structure-of-arrays form (no per-particle objects). */
export class ParticleSystem {
  count = 0;
  readonly x = new Float32Array(MAX_PARTICLES);
  readonly y = new Float32Array(MAX_PARTICLES);
  readonly vx = new Float32Array(MAX_PARTICLES);
  readonly vy = new Float32Array(MAX_PARTICLES);
  readonly life = new Float32Array(MAX_PARTICLES);
  readonly maxLife = new Float32Array(MAX_PARTICLES);
  readonly size = new Float32Array(MAX_PARTICLES);
  readonly color: string[] = new Array(MAX_PARTICLES).fill('#ffffff');

  burst(rng: Rng, x: number, y: number, color: string, n: number, speed: number, size: number, life = 0.8): void {
    for (let k = 0; k < n; k++) {
      if (this.count >= MAX_PARTICLES) return;
      const i = this.count++;
      const a = rng.angle();
      const s = speed * (0.3 + 0.7 * rng.next());
      this.x[i] = x;
      this.y[i] = y;
      this.vx[i] = Math.cos(a) * s;
      this.vy[i] = Math.sin(a) * s;
      this.maxLife[i] = this.life[i] = life * (0.6 + 0.4 * rng.next());
      this.size[i] = size * (0.5 + 0.5 * rng.next());
      this.color[i] = color;
    }
  }

  update(dt: number, gravity: number): void {
    let i = 0;
    while (i < this.count) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        const last = --this.count;
        this.x[i] = this.x[last];
        this.y[i] = this.y[last];
        this.vx[i] = this.vx[last];
        this.vy[i] = this.vy[last];
        this.life[i] = this.life[last];
        this.maxLife[i] = this.maxLife[last];
        this.size[i] = this.size[last];
        this.color[i] = this.color[last];
        continue;
      }
      this.vy[i] += gravity * 0.5 * dt;
      this.vx[i] *= 1 - 1.5 * dt;
      this.vy[i] *= 1 - 1.5 * dt;
      this.x[i] += this.vx[i] * dt;
      this.y[i] += this.vy[i] * dt;
      i++;
    }
  }

  clear(): void {
    this.count = 0;
  }

  draw(ctx: CanvasRenderingContext2D): void {
    if (this.count === 0) return;
    const prevAlpha = ctx.globalAlpha;
    for (let i = 0; i < this.count; i++) {
      const t = this.life[i] / this.maxLife[i];
      ctx.globalAlpha = t;
      ctx.fillStyle = this.color[i];
      const s = this.size[i] * (0.4 + 0.6 * t);
      ctx.beginPath();
      ctx.arc(this.x[i], this.y[i], s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = prevAlpha;
  }
}
