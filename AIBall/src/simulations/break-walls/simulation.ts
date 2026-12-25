import { RigidSimulation, type SpawnOptions } from '../../engine/core/rigidSimulation';
import type { Manifold } from '../../engine/rigid/collide';
import type { Body } from '../../engine/rigid/body';
import { arc, box, regularPolygon, type Shape } from '../../engine/rigid/shapes';
import { Arena } from '../../engine/environments/arena';
import { roundZone } from '../../engine/environments/obstacles';
import { cloneObject, damage } from '../../engine/mechanics/mechanics';
import { glowStroke } from '../../engine/renderer/glow';
import { FIXED_DT } from '../../engine/physics/world';
import type { BreakWallsParams, ObjectKind } from '../../types/settings';
import type { HudData, RenderAssets, SimConfig } from '../../types/simulation';
import { distinctColors, VIVID_PALETTE } from '../../utils/color';

type Layout = 'rings' | 'bricks' | 'blocks';

interface BlockSpec {
  shape: Shape;
  x: number;
  y: number;
  angle: number;
  /** collision radius estimate (overlap checks) */
  r: number;
  hp: number;
}

interface StagePlan {
  layout: Layout;
  color: string;
  blocks: BlockSpec[];
  powers: Array<[number, number]>;
}

/**
 * Break the Walls: balls bounce at constant speed and damage destructible blocks (ring segments, brick
 * walls or scattered blocks). Cleared stages make way for the next; power-ups multiply balls or boost
 * damage. Damage per hit adapts to the video length so the last wall falls late in the video.
 */
export class BreakWallsSimulation extends RigidSimulation<'break-walls'> {
  readonly template = 'break-walls' as const;
  arena!: Arena;
  plans: StagePlan[] = [];
  stage = 0;
  blocks: Body[] = [];
  powers: Body[] = [];
  broken = 0;
  totalHp = 0;
  /** hp of the current stage still standing + all later stages */
  remainingHp = 0;
  paceK = 1;
  private cx = 0;
  private cy = 0;
  private R = 0;
  private nextStageAt = -1;

  constructor(config: SimConfig<'break-walls'>) {
    super(config);
    this.init();
  }

  get p(): BreakWallsParams {
    return this.params;
  }

  protected setup(): void {
    const p = this.p;
    this.world.gravityY = p.gravity;
    this.cx = this.width / 2;
    this.cy = this.height * (this.height > this.width ? 0.56 : 0.52);
    this.R = Math.min(this.width, this.height) * 0.44;
    this.arena = new Arena(this, p.arenaShape, this.cx, this.cy, this.R, { thickness: 12 });
    const n = Math.max(1, Math.min(5, Math.floor(p.stages)));
    const order: Layout[] = ['bricks', 'rings', 'blocks'];
    const start = this.rng.int(0, 3);
    const colors = distinctColors([...this.palette, ...VIVID_PALETTE], n);
    for (let s = 0; s < n; s++) {
      const layout: Layout = p.layout === 'mixed' ? order[(start + s) % 3] : p.layout;
      this.plans.push(this.planStage(layout, s, colors[s]));
    }
    for (const pl of this.plans) for (const b of pl.blocks) this.totalHp += b.hp;
    this.remainingHp = this.totalHp;
    // balls start where the first layout leaves room
    const first = this.plans[0].layout;
    const nb = Math.max(1, Math.floor(p.initialBalls));
    for (let i = 0; i < nb; i++) {
      const x = first === 'rings' ? this.cx + this.rng.range(-1, 1) * this.R * 0.1 : this.cx + this.rng.range(-0.4, 0.4) * this.R;
      const y = first === 'rings' ? this.cy + this.rng.range(-1, 1) * this.R * 0.1 : this.cy + this.R * this.rng.range(0.45, 0.65);
      const a = first === 'rings' ? this.rng.angle() : -Math.PI / 2 + this.rng.range(-0.7, 0.7);
      this.spawnObject(p.objectType, p.ballRadius, x, y, { vx: Math.cos(a) * p.ballSpeed, vy: Math.sin(a) * p.ballSpeed, force: true, restitution: 1, friction: 0.05 });
    }
    this.buildStage();
  }

  spawnObject(kind: ObjectKind, r: number, x: number, y: number, o: SpawnOptions = {}): Body | null {
    const b = super.spawnObject(kind, r, x, y, o);
    if (b && !this.p.ballCollisions) {
      b.category = 2;
      b.mask = 1;
    }
    return b;
  }

  private planStage(layout: Layout, s: number, color: string): StagePlan {
    const p = this.p;
    const { cx, cy, R } = this;
    const hp = Math.max(1, Math.round(p.wallHealth * (1 + s * 0.25)));
    const blocks: BlockSpec[] = [];
    if (layout === 'rings') {
      const rings = this.rng.int(2, 4);
      for (let k = 0; k < rings; k++) {
        const rr = R * (0.32 + (k * 0.5) / Math.max(1, rings - 1)) * 0.95;
        const segs = Math.max(8, Math.round((rr / R) * 22));
        const off = this.rng.angle();
        const segA = (Math.PI * 2) / segs;
        for (let i = 0; i < segs; i++) {
          const a = off + i * segA;
          blocks.push({ shape: arc(rr, 16, [{ a: a + Math.PI, size: Math.PI * 2 - segA + 0.05 }]), x: cx, y: cy, angle: 0, r: 0, hp });
        }
      }
    } else if (layout === 'bricks') {
      const rows = this.rng.int(4, 7);
      const cols = this.rng.int(6, 10);
      const gap = 6;
      const w = (R * 1.7) / cols - gap;
      const h = 28;
      const top = cy - R * 0.78;
      for (let j = 0; j < rows; j++) {
        const shift = j % 2 ? (w + gap) / 2 : 0;
        for (let i = 0; i < cols + 1; i++) {
          const x = cx - R * 0.85 + shift + i * (w + gap) + w / 2;
          const y = top + j * (h + gap) + h / 2;
          const inside = [-1, 1].every((sx) => [-1, 1].every((sy) => this.arena.contains(x + (sx * w) / 2, y + (sy * h) / 2, 10)));
          if (inside) blocks.push({ shape: box(w, h), x, y, angle: 0, r: Math.hypot(w, h) / 2, hp });
        }
      }
    } else {
      const count = this.rng.int(10, 19);
      for (let tries = 0; tries < 400 && blocks.length < count; tries++) {
        const r = this.rng.range(28, 48);
        const [x, y] = this.arena.randomPoint(this.rng, r + 20);
        if (y > cy + R * 0.35) continue; // keep the launch area free
        if (blocks.some((b) => Math.hypot(b.x - x, b.y - y) < b.r + r + 24)) continue;
        const sides = this.rng.pick([3, 4, 5, 6, 8]);
        blocks.push({ shape: regularPolygon(sides, r), x, y, angle: this.rng.angle(), r, hp: hp + (sides >= 6 ? 1 : 0) });
      }
    }
    const powers: Array<[number, number]> = [];
    if (p.powerUps) {
      for (let k = 0; k < 2; k++) {
        const [x, y] = this.arena.randomPoint(this.rng, 40);
        powers.push([x, y]);
      }
    }
    return { layout, color, blocks, powers };
  }

  private buildStage(): void {
    const plan = this.plans[this.stage];
    const blocked = (s: BlockSpec) => (s.r > 0 ? this.objs.some((b) => Math.hypot(b.x - s.x, b.y - s.y) < b.radius + s.r + 4) : this.objs.some((b) => this.onRing(b, s)));
    if (plan.blocks.length && plan.blocks.every(blocked)) {
      this.nextStageAt = this.time + 0.3; // balls cover every spot: try again shortly
      return;
    }
    for (const s of plan.blocks) {
      // never build a block on top of a ball
      if (s.r > 0 && this.objs.some((b) => Math.hypot(b.x - s.x, b.y - s.y) < b.radius + s.r + 4)) {
        this.remainingHp -= s.hp;
        this.totalHp -= s.hp;
        continue;
      }
      if (s.r === 0 && this.objs.some((b) => this.onRing(b, s))) {
        this.remainingHp -= s.hp;
        this.totalHp -= s.hp;
        continue;
      }
      const b = this.addFixed(s.shape, s.x, s.y, { kind: 'block', color: plan.color, angle: s.angle, restitution: 1, friction: 0.05 });
      b.hp = b.maxHp = s.hp;
      b.color2 = plan.color;
      this.blocks.push(b);
    }
    for (const [x, y] of plan.powers) {
      const z = roundZone(this, 'power', x, y, 18);
      z.color = this.p.multiplyOnPowerUp ? '#06d6a0' : '#ffd60a';
      this.powers.push(z);
    }
  }

  private onRing(b: Body, s: BlockSpec): boolean {
    if (s.shape.kind !== 'arc') return false;
    const d = Math.hypot(b.x - s.x, b.y - s.y);
    if (Math.abs(d - s.shape.r) > b.radius + s.shape.thickness) return false;
    const g = s.shape.gaps[0];
    const half = (Math.PI * 2 - g.size) / 2 + (b.radius + 4) / s.shape.r;
    let diff = Math.atan2(b.y - s.y, b.x - s.x) - (g.a + Math.PI);
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return Math.abs(diff) < half;
  }

  protected onContact(m: Manifold): void {
    const a = m.a;
    const b = m.b;
    let block: Body | null = null;
    let ball: Body | null = null;
    if (a.kind === 'block' && b.type === 'dynamic') {
      block = a;
      ball = b;
    } else if (b.kind === 'block' && a.type === 'dynamic') {
      block = b;
      ball = a;
    }
    const ballHit = a.type === 'dynamic' ? a : b.type === 'dynamic' ? b : null;
    if (ballHit && (a.type !== 'dynamic' || b.type !== 'dynamic')) ballHit.data = { ...(ballHit.data ?? {}), bounced: 1 };
    if (!block || !ball || m.impact < 40 || this.finished) return;
    const powered = Number(ball.data?.power ?? -1) > this.time;
    let amount = this.p.ballDamage * this.paceK * (powered ? 2 : 1);
    const lastStanding = this.stage === this.plans.length - 1 && this.blocks.filter((x) => x.alive).length <= 2;
    if (lastStanding && this.time < this.deadline * 0.45) amount = Math.min(amount, Math.max(0, block.hp - 0.01));
    const before = Math.max(0, block.hp);
    const destroyed = damage(this, block, amount);
    this.countEvent('hit');
    this.remainingHp -= destroyed ? before : Math.min(before, amount);
    if (destroyed) {
      this.broken++;
      if (this.broken % 5 === 0) this.emit('chain', 0.4, this.broken);
    }
  }

  protected onSensorEnter(s: Body, o: Body): void {
    if (s.kind !== 'power' || o.type !== 'dynamic' || !s.alive || this.finished) return;
    this.world.remove(s);
    this.burst(s.x, s.y, s.color, 16, 320, 4);
    if (this.p.multiplyOnPowerUp) {
      const c = cloneObject(this, o, 2, this.rng, 0.5);
      for (const nb of c) {
        const sp = nb.speed || 1;
        nb.vx *= this.p.ballSpeed / sp;
        nb.vy *= this.p.ballSpeed / sp;
      }
      this.emit('multiply', 0.8, this.objs.length);
      this.showBanner(`×${c.length + 1} balls!`, '', s.color, 0.9);
    } else {
      o.data = { ...(o.data ?? {}), power: this.time + 6 };
      o.shield = 6;
      this.emit('score', 0.8, 3);
      this.showBanner('Power hit!', 'double damage', s.color, 0.9);
    }
  }

  protected afterStep(dt: number): void {
    const p = this.p;
    const homing = this.homingStrength();
    for (const b of this.objs) {
      const s = b.speed;
      if (s < 1) {
        const a = this.rng.angle();
        b.vx = Math.cos(a) * p.ballSpeed;
        b.vy = Math.sin(a) * p.ballSpeed;
      } else if (Math.abs(s - p.ballSpeed) > p.ballSpeed * 0.05) {
        const k = 1 + ((p.ballSpeed - s) / s) * Math.min(1, dt * 4);
        b.vx *= k;
        b.vy *= k;
      }
      if (homing > 0 && b.data?.bounced === 1) {
        b.data.bounced = 0;
        if (this.rng.next() < Math.min(1, homing / 2)) this.aim(b);
      }
      // avoid endless horizontal / vertical loops
      if (Math.abs(b.vy) < p.ballSpeed * 0.12) b.vy += (b.vy >= 0 ? 1 : -1) * p.ballSpeed * 0.05;
    }
    for (const b of this.blocks) if (b.flash > 0) b.flash -= FIXED_DT * 4;
    if (this.stepIndex % 4 === 0) {
      let w = 0;
      for (const b of this.blocks) if (b.alive) this.blocks[w++] = b;
      this.blocks.length = w;
      this.powers = this.powers.filter((z) => z.alive);
    }
    if (this.stepIndex % 120 === 0) this.updatePace();
    if (this.finished) return;
    if (this.nextStageAt >= 0) {
      if (this.time >= this.nextStageAt) {
        this.nextStageAt = -1;
        this.buildStage();
      }
      return;
    }
    if (this.blocks.length === 0 || this.blocks.every((b) => !b.alive)) {
      for (const z of this.powers) this.world.remove(z);
      this.powers = [];
      if (this.stage >= this.plans.length - 1) {
        this.remainingHp = 0;
        this.slowMotion(1.2, 0.35);
        this.finish(
          'All walls down!',
          `${this.plans.length} stage${this.plans.length > 1 ? 's' : ''} · ${this.broken} blocks in ${this.time.toFixed(1)} s`,
          this.plans[this.stage].color,
        );
        return;
      }
      this.stage++;
      this.emit('checkpoint', 0.9, this.stage);
      this.showBanner(`Stage ${this.stage + 1}`, `${this.plans.length - this.stage} to go`, this.plans[this.stage].color, 1.2);
      this.nextStageAt = this.time + 0.8;
      return;
    }
    if (this.time >= this.deadline) {
      const pct = Math.round(this.clearedShare() * 100);
      this.finish(`${pct}% cleared`, `${this.broken} blocks broken · stage ${this.stage + 1}/${this.plans.length}`, this.plans[this.stage].color);
    }
  }

  /** Catch-up: balls curve towards the nearest block when few are left or the run is behind schedule (rad/s). */
  private homingStrength(): number {
    if (this.finished || this.nextStageAt >= 0 || this.blocks.length === 0) return 0;
    const behind = this.time / (this.deadline * 0.8) - this.clearedShare();
    const few = this.blocks.length <= Math.max(3, Math.ceil(this.plans[this.stage].blocks.length * 0.15));
    if (!few && behind < 0.08) return 0;
    return Math.min(2.5, (few ? 0.9 : 0) + Math.max(0, behind) * 6);
  }

  private target(b: Body): [number, number] {
    if (b.shape.kind === 'arc') {
      const mid = b.shape.gaps[0].a + Math.PI;
      return [b.x + Math.cos(mid) * b.shape.r, b.y + Math.sin(mid) * b.shape.r];
    }
    return [b.x, b.y];
  }

  /** Re-aims a ball (after a bounce) straight at the nearest standing block, with a little jitter. */
  private aim(ball: Body): void {
    let best = Infinity;
    let tx = 0;
    let ty = 0;
    for (const blk of this.blocks) {
      if (!blk.alive) continue;
      const [x, y] = this.target(blk);
      const d = (x - ball.x) * (x - ball.x) + (y - ball.y) * (y - ball.y);
      if (d < best) {
        best = d;
        tx = x;
        ty = y;
      }
    }
    if (best === Infinity) return;
    const a = Math.atan2(ty - ball.y, tx - ball.x) + this.rng.range(-0.12, 0.12);
    const sp = ball.speed || this.p.ballSpeed;
    ball.vx = Math.cos(a) * sp;
    ball.vy = Math.sin(a) * sp;
  }

  clearedShare(): number {
    return this.totalHp > 0 ? Math.max(0, Math.min(1, 1 - this.remainingHp / this.totalHp)) : 1;
  }

  /** Adaptive damage: the last wall should fall at ~80 % of the deadline. */
  private updatePace(): void {
    const expected = this.time / (this.deadline * 0.8);
    const actual = this.clearedShare();
    if (actual > expected + 0.05) this.paceK = Math.max(0.08, this.paceK * 0.75);
    else if (actual < expected - 0.05) this.paceK = Math.min(8, this.paceK * 1.2);
  }

  protected counter() {
    return { label: 'Walls left', value: this.blocks.length };
  }

  hud(): HudData | null {
    const h = super.hud() ?? {};
    h.status = `Stage ${this.stage + 1}/${this.plans.length} · ${this.blocks.length} left`;
    h.bar = [{ color: this.plans[this.stage]?.color ?? '#ffffff', fraction: this.clearedShare() }];
    return h;
  }

  protected drawEnvironment(ctx: CanvasRenderingContext2D, _assets: RenderAssets): void {
    const a = this.appearance;
    const glow = a.glow ? a.glowStrength : 0;
    this.arena.draw(ctx, (path, w) => glowStroke(ctx, a.boundaryColor, w, glow, path));
    this.drawFixedBodies(ctx, (b) => b.kind !== 'block' && (!this.arena.isArenaBody(b) || this.arena.shape === 'circle'));
    for (const b of this.blocks) {
      if (!b.alive) continue;
      this.drawFixed(ctx, b, glow * 0.5);
      if (b.hp < b.maxHp) this.drawCracks(ctx, b);
    }
    for (const z of this.powers) {
      const pulse = 1 + 0.18 * Math.sin(this.time * 7 + z.id);
      ctx.fillStyle = z.color;
      ctx.beginPath();
      ctx.arc(z.x, z.y, 16 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 18px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(this.p.multiplyOnPowerUp ? '×' : '!', z.x, z.y + 1);
    }
  }

  /** Crack lines that grow with damage (deterministic per block). */
  private drawCracks(ctx: CanvasRenderingContext2D, b: Body): void {
    const dmg = 1 - Math.max(0, b.hp) / Math.max(1e-6, b.maxHp);
    const n = 1 + Math.floor(dmg * 4);
    let cx: number;
    let cy: number;
    let len: number;
    if (b.shape.kind === 'arc') {
      // middle of the segment
      const g = b.shape.gaps[0];
      const mid = g.a + Math.PI;
      cx = b.x + Math.cos(mid) * b.shape.r;
      cy = b.y + Math.sin(mid) * b.shape.r;
      len = b.shape.thickness * 1.2;
    } else {
      cx = b.x;
      cy = b.y;
      len = b.boundR * 0.8;
    }
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let k = 0; k < n; k++) {
      const a = ((b.id * 2.399 + k * 1.7) % (Math.PI * 2)) - Math.PI;
      ctx.moveTo(cx, cy);
      const mx = cx + Math.cos(a) * len * 0.5 * dmg + Math.cos(a + 0.6) * 3;
      const my = cy + Math.sin(a) * len * 0.5 * dmg + Math.sin(a + 0.6) * 3;
      ctx.lineTo(mx, my);
      ctx.lineTo(cx + Math.cos(a - 0.3) * len * dmg, cy + Math.sin(a - 0.3) * len * dmg);
    }
    ctx.stroke();
  }
}
