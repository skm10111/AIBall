export const TRAIL_CAPACITY = 40;

export class Ball {
  id = 0;
  x = 0;
  y = 0;
  vx = 0;
  vy = 0;
  r = 10;
  color = '#ffffff';
  alive = true;
  /** seconds until this ball may multiply again */
  cooldown = 0;
  /** press cycle in which this ball was created / last multiplied (Crush & Double) */
  cycle = -1;
  /** number of rings this ball is outside of (Ball Escape) */
  ringsEscaped = 0;
  /** visual squash 0..0.45 (Crush & Double) */
  squash = 0;
  /** contacts this step (used for "squeeze" detection) */
  touchingFloor = false;
  touchingPress = false;
  touchingBall = false;
  stuckSteps = 0;
  /** trail ring buffer [x0,y0,x1,y1,...] */
  trail = new Float32Array(TRAIL_CAPACITY * 2);
  trailHead = 0;
  trailCount = 0;

  reset(id: number, x: number, y: number, vx: number, vy: number, r: number, color: string): this {
    this.id = id;
    this.x = x;
    this.y = y;
    this.vx = vx;
    this.vy = vy;
    this.r = r;
    this.color = color;
    this.alive = true;
    this.cooldown = 0;
    this.cycle = -1;
    this.ringsEscaped = 0;
    this.squash = 0;
    this.touchingFloor = this.touchingPress = this.touchingBall = false;
    this.stuckSteps = 0;
    this.trailHead = 0;
    this.trailCount = 0;
    return this;
  }

  recordTrail(): void {
    const i = this.trailHead * 2;
    this.trail[i] = this.x;
    this.trail[i + 1] = this.y;
    this.trailHead = (this.trailHead + 1) % TRAIL_CAPACITY;
    if (this.trailCount < TRAIL_CAPACITY) this.trailCount++;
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

/** Object pool for balls: avoids GC churn when thousands of balls are created and destroyed. */
export class BallPool {
  private free: Ball[] = [];
  private nextId = 1;

  acquire(x: number, y: number, vx: number, vy: number, r: number, color: string): Ball {
    const b = this.free.pop() ?? new Ball();
    return b.reset(this.nextId++, x, y, vx, vy, r, color);
  }

  release(b: Ball): void {
    b.alive = false;
    if (this.free.length < 20000) this.free.push(b);
  }

  resetIds(): void {
    this.nextId = 1;
  }
}
