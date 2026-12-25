import { RigidSimulation, type Competitor } from '../../engine/core/rigidSimulation';
import type { Body } from '../../engine/rigid/body';
import type { Manifold } from '../../engine/rigid/collide';
import { RigidWorld } from '../../engine/rigid/world';
import { box, circle } from '../../engine/rigid/shapes';
import { wrapAngle } from '../../engine/rigid/collide';
import { Arena } from '../../engine/environments/arena';
import { roundZone } from '../../engine/environments/obstacles';
import { glowStroke } from '../../engine/renderer/glow';
import type { ArenaShape, SurvivalParams } from '../../types/settings';
import type { RenderAssets, SimConfig } from '../../types/simulation';
import { rgba } from '../../utils/color';

const HAZARD = '#ef233c';
const SHIELD = '#4cc9f0';
const SAFE = '#06d6a0';
const LIVES = { easy: 5, medium: 4, hard: 3 } as const;
/** seconds before the deadline when every hit becomes fatal */
const SUDDEN_DEATH = 7;

interface Platform {
  body: Body;
  width: number;
  x0: number;
  y: number;
  amp: number;
  period: number;
  phase: number;
}

/**
 * Ball Survival: one ball per competitor in a deadly, shrinking arena (circle / polygon), on crumbling
 * platforms, or in a field of spawning mines. Hits cost lives; the last ball alive wins. A sudden-death
 * phase and an accelerating shrink guarantee a result before the end of the video.
 */
export class BallSurvivalSimulation extends RigidSimulation<'ball-survival'> {
  readonly template = 'ball-survival' as const;
  arena: Arena | null = null;
  platforms: Platform[] = [];
  saws: Body[] = [];
  mines: Body[] = [];
  shieldPickup: Body | null = null;
  safeZone: Body | null = null;
  ball: Array<Body | null> = [];
  lives: number[] = [];
  suddenDeath = false;
  cx = 0;
  cy = 0;
  R = 0;
  private nextShield = 4;
  private nextSafe = 3;
  private nextMine = 2;
  private platformRate = 0;
  private bounceV = 0;
  private pendingShield = false;
  /** deadly boundary sectors (shrinking modes): count, rotation */
  readonly sectorCount = 3;
  sectorPhase = 0;
  private sectorSpin = 0;

  constructor(config: SimConfig<'ball-survival'>) {
    super(config);
    this.init();
  }

  get p(): SurvivalParams {
    return this.params;
  }

  get deadlyWalls(): boolean {
    return this.p.arenaMode === 'shrinking-circle' || this.p.arenaMode === 'shrinking-polygon';
  }

  /** difficulty ramp: obstacles and balls speed up over the video */
  get ramp(): number {
    return this.p.difficultyRamp ? 1 + 0.8 * Math.min(1, this.time / this.deadline) : 1;
  }

  protected setup(): void {
    const p = this.p;
    const W = this.width;
    const H = this.height;
    this.cx = W / 2;
    this.cy = H * (H > W ? 0.56 : 0.53);
    this.R = Math.min(W, H) * 0.43;
    const n = Math.max(2, Math.min(12, Math.floor(p.initialBalls)));
    const comps = this.makeCompetitors(n);
    const lives = LIVES[p.difficulty] ?? 3;

    if (p.arenaMode === 'platforms') this.setupPlatforms();
    else {
      let shape: ArenaShape = 'circle';
      if (p.arenaMode === 'shrinking-polygon') shape = this.rng.pick(['hexagon', 'octagon', 'square'] as const);
      if (p.arenaMode === 'hazard-field') shape = 'square';
      const minR = Math.max(p.ballRadius * 3.5, this.R * 0.22);
      // shrink fast enough that the arena reaches its minimum at 70% of the video, whatever the setting
      const rate = this.deadlyWalls ? Math.max(p.shrinkRate, (this.R - minR) / (this.deadline * 0.7)) : 0;
      this.arena = new Arena(this, shape, this.cx, this.cy, this.R, {
        thickness: 12,
        radiusSpeed: -rate,
        minRadius: minR,
        color: this.appearance.boundaryColor,
        restitution: 1,
        friction: 0,
      });
    }
    // moving hazards
    const nSaws = Math.max(0, Math.min(6, Math.floor(p.movingObstacles)));
    for (let k = 0; k < nSaws; k++) this.addSaw(k, nSaws);

    // competitors
    for (const c of comps) {
      let x: number;
      let y: number;
      if (p.arenaMode === 'platforms') {
        const pl = this.platforms[c.index % this.platforms.length];
        x = pl.x0 + this.rng.range(-0.3, 0.3) * pl.width;
        y = pl.y - 90 - Math.floor(c.index / this.platforms.length) * p.ballRadius * 2.6;
      } else {
        const a = (c.index / n) * Math.PI * 2 + this.rng.range(-0.2, 0.2);
        const d = this.R * this.rng.range(0.35, 0.6);
        x = this.cx + Math.cos(a) * d;
        y = this.cy + Math.sin(a) * d;
      }
      const ang = this.rng.angle();
      const sp = p.arenaMode === 'platforms' ? 0 : p.ballSpeed;
      const b = this.spawnObject(p.objectType, p.ballRadius, x, y, {
        vx: Math.cos(ang) * sp,
        vy: Math.sin(ang) * sp,
        team: c.index,
        color: c.color,
        force: true,
        restitution: p.arenaMode === 'platforms' ? 0.5 : 1,
        friction: 0.05,
      });
      if (b) {
        if (!p.ballCollisions) {
          b.category = 2;
          b.mask = 0xffff & ~2;
        }
        c.bodies.push(b);
      }
      this.ball[c.index] = b;
      this.lives[c.index] = lives;
      c.score = lives;
    }
    if (p.arenaMode === 'hazard-field') for (let k = 0; k < 3; k++) this.addMine();
    this.sectorPhase = this.rng.angle();
    this.sectorSpin = this.rng.pick([-1, 1]) * this.rng.range(0.15, 0.35);
  }

  /**
   * Pacing: the number of knock-outs allowed so far grows with the video time, so the field thins out
   * over the whole video instead of in the first seconds (a fatal hit beyond the quota leaves 1 life).
   */
  private mayEliminate(): boolean {
    if (this.suddenDeath) return true;
    const n = this.competitors.length;
    const out = n - this.activeCompetitors().length;
    const allowed = 1 + Math.floor((n - 1) * Math.min(1, this.time / (this.deadline * 0.8)));
    return out < allowed;
  }

  /** share of the boundary that is deadly: grows from 10% to 100% by 75% of the video */
  get hazardCoverage(): number {
    if (!this.deadlyWalls) return 0;
    if (this.suddenDeath) return 1;
    return Math.min(1, 0.1 + (0.9 * this.time) / (this.deadline * 0.75));
  }

  /** true if the boundary next to (x, y) is inside a deadly sector */
  isDeadlyAt(x: number, y: number): boolean {
    const cov = this.hazardCoverage;
    if (cov >= 1) return true;
    const half = (cov * Math.PI) / this.sectorCount;
    const a = Math.atan2(y - this.cy, x - this.cx) - this.sectorPhase;
    for (let j = 0; j < this.sectorCount; j++) if (Math.abs(wrapAngle(a - (j * Math.PI * 2) / this.sectorCount)) < half) return true;
    return false;
  }

  private setupPlatforms(): void {
    const p = this.p;
    const W = this.width;
    const H = this.height;
    this.world.gravityY = Math.max(900, p.gravity);
    const rows = H > W ? [0.42, 0.6, 0.78] : [0.45, 0.66, 0.86];
    const w0 = Math.min(W * 0.34, 420);
    rows.forEach((fy, r) => {
      const perRow = r === 1 ? 1 : 2;
      for (let k = 0; k < perRow; k++) {
        const x0 = perRow === 1 ? W / 2 : W * (k === 0 ? 0.27 : 0.73);
        const y = H * fy;
        const body = this.addKinematic(box(w0, 20), x0, y, { kind: 'platform', friction: 0.6, restitution: 0.2 });
        this.platforms.push({ body, width: w0, x0, y, amp: W * this.rng.range(0.04, 0.1), period: this.rng.range(3, 5.5), phase: this.rng.angle() });
      }
    });
    // every platform is gone by 80% of the deadline → the last ball to fall wins at the latest then
    this.platformRate = Math.max(p.shrinkRate, w0 / (this.deadline * 0.8));
    this.bounceV = Math.sqrt(2 * this.world.gravityY * H * 0.16);
    this.addAnimator((_t, h) => {
      const t = this.time;
      for (const pl of this.platforms) {
        if (!pl.body.alive) continue;
        const x = pl.x0 + Math.sin((t / pl.period) * Math.PI * 2 + pl.phase) * pl.amp * this.ramp;
        RigidWorld.drive(pl.body, x, pl.y, 0, h);
      }
    });
  }

  private addSaw(k: number, n: number): void {
    const p = this.p;
    const r = Math.max(14, p.ballRadius * 0.9);
    const saw = this.addKinematic(circle(r), this.cx, this.cy, { kind: 'hazard', color: HAZARD, restitution: 1, friction: 0 });
    this.saws.push(saw);
    const dir = k % 2 ? -1 : 1;
    let phase = (k / n) * Math.PI * 2;
    const frac = n > 3 && k % 2 ? 0.3 : 0.58;
    if (p.arenaMode === 'platforms') {
      const y = this.height * (0.33 + 0.18 * (k % 3));
      const speed = this.rng.range(0.25, 0.45);
      this.addAnimator((_t, h) => {
        phase += speed * Math.PI * 2 * h * this.ramp;
        const x = this.width / 2 + Math.sin(phase) * this.width * 0.42;
        RigidWorld.drive(saw, x, y, saw.angle + 8 * h, h);
      });
      return;
    }
    const w = this.rng.range(0.5, 0.9) * dir;
    this.addAnimator((_t, h) => {
      phase += w * h * this.ramp;
      const R = this.arena ? this.arena.radius : this.R;
      const x = this.cx + Math.cos(phase) * R * frac;
      const y = this.cy + Math.sin(phase) * R * frac;
      RigidWorld.drive(saw, x, y, saw.angle + 8 * h, h);
    });
  }

  private addMine(): void {
    if (!this.arena || this.mines.length >= 18) return;
    for (let k = 0; k < 25; k++) {
      const [x, y] = this.arena.randomPoint(this.rng, 40);
      if (this.objs.some((b) => Math.hypot(b.x - x, b.y - y) < 110)) continue;
      if (this.mines.some((m) => Math.hypot(m.x - x, m.y - y) < 70)) continue;
      const m = this.addFixed(circle(16), x, y, { kind: 'mine', color: HAZARD, restitution: 1, friction: 0 });
      m.pop = 0;
      this.mines.push(m);
      this.emit('checkpoint', 0.4, this.mines.length);
      return;
    }
  }

  private competitorOf(b: Body): Competitor | null {
    if (b.team < 0 || this.ball[b.team] !== b) return null;
    return this.competitors[b.team];
  }

  private inSafeZone(b: Body): boolean {
    const z = this.safeZone;
    return !!z && !this.suddenDeath && Math.hypot(b.x - z.x, b.y - z.y) < z.boundR;
  }

  private hit(b: Body): void {
    const c = this.competitorOf(b);
    if (!c || this.finished || c.outTime >= 0) return;
    if (b.cooldown > 0 || b.shield > 0 || this.inSafeZone(b)) return;
    const i = c.index;
    this.lives[i] = this.suddenDeath ? 0 : this.lives[i] - 1;
    if (this.lives[i] <= 0 && !this.mayEliminate()) this.lives[i] = 1;
    c.score = this.lives[i];
    b.cooldown = 1;
    b.flash = 1;
    this.burst(b.x, b.y, HAZARD, 10, 300, 4);
    if (this.lives[i] <= 0) this.knockOut(c, b);
    else this.emit('break', 0.6, i);
  }

  private knockOut(c: Competitor, b: Body): void {
    if (c.outTime >= 0) return;
    this.lives[c.index] = 0;
    c.score = 0;
    c.progress = this.time;
    this.ball[c.index] = null;
    this.removeObject(b);
    this.eliminate(c, b.x, b.y);
  }

  protected onContact(m: Manifold): void {
    const a = m.a;
    const b = m.b;
    const deadly = (x: Body, ball: Body) => x.kind === 'hazard' || x.kind === 'mine' || (this.deadlyWalls && !!this.arena?.isArenaBody(x) && this.isDeadlyAt(ball.x, ball.y));
    if (a.type === 'dynamic' && deadly(b, a)) this.hit(a);
    else if (b.type === 'dynamic' && deadly(a, b)) this.hit(b);
    // platform bounce: landing balls jump again with a random sideways push
    if (this.p.arenaMode === 'platforms') {
      const pl = a.kind === 'platform' ? a : b.kind === 'platform' ? b : null;
      const ball = pl === a ? b : pl === b ? a : null;
      if (pl && ball && ball.type === 'dynamic' && ball.y < pl.y && ball.vy > -this.bounceV * 0.5) {
        ball.vy = -this.bounceV * this.rng.range(0.85, 1.1);
        ball.vx = ball.vx * 0.5 + this.rng.range(-1, 1) * this.p.ballSpeed * 0.35 * this.ramp + (pl.x - ball.x) * 1.2;
        ball.vx = Math.max(-this.p.ballSpeed * 1.4, Math.min(this.p.ballSpeed * 1.4, ball.vx));
      }
    }
  }

  protected onSensorEnter(sensor: Body, other: Body): void {
    if (sensor.kind === 'shield' && sensor.alive && this.competitorOf(other)) {
      this.world.remove(sensor);
      this.shieldPickup = null;
      other.shield = 3.5;
      this.burst(sensor.x, sensor.y, SHIELD, 14, 280, 4);
      this.emit('score', 0.6, other.team);
      this.pendingShield = true;
    }
  }

  protected afterStep(dt: number): void {
    const p = this.p;
    if (this.stepIndex === 72) {
      // start signal
      this.showBanner('GO!', '', '#ffffff', 0.9);
      this.emit('checkpoint', 0.9, 0);
    }
    const t = this.time;
    this.sectorPhase += this.sectorSpin * dt;
    // keep zero-gravity balls lively (constant-energy style), faster as the ramp rises
    if (p.arenaMode !== 'platforms') {
      const target = p.ballSpeed * this.ramp * (this.suddenDeath ? 1.15 : 1);
      for (const b of this.objs) {
        const s = b.speed;
        if (s < 1) {
          const a = this.rng.angle();
          b.vx = Math.cos(a) * target * 0.5;
          b.vy = Math.sin(a) * target * 0.5;
        } else if (Math.abs(s - target) > target * 0.1) {
          const k = 1 + ((target - s) / s) * Math.min(1, dt * 2.5);
          b.vx *= k;
          b.vy *= k;
        }
      }
    }
    // platforms crumble
    if (this.platforms.length && this.stepIndex % 6 === 0) {
      for (const pl of this.platforms) {
        if (!pl.body.alive) continue;
        pl.width -= this.platformRate * (6 / 240) * (this.suddenDeath ? 2 : 1) * this.ramp;
        if (pl.width < Math.max(24, p.ballRadius * 1.2)) {
          this.world.remove(pl.body);
          this.burst(pl.body.x, pl.y, this.appearance.boundaryColor, 20, 380, 5);
          this.emit('break', 0.9, this.stepIndex);
        } else pl.body.setShape(box(pl.width, 20));
      }
    }
    // out of bounds
    for (const c of this.competitors) {
      const b = this.ball[c.index];
      if (!b || !b.alive || c.outTime >= 0) continue;
      const out = p.arenaMode === 'platforms' ? b.y > this.height + 80 || b.x < -80 || b.x > this.width + 80 : !!this.arena && !this.arena.contains(b.x, b.y, -p.ballRadius * 3);
      if (!out || this.finished) continue;
      if (p.arenaMode === 'platforms') this.fall(c, b);
      else this.knockOut(c, b);
    }
    // shields / safe zones / mines
    if (p.shields && !this.finished) {
      if (this.pendingShield) {
        this.pendingShield = false;
        this.nextShield = t + 4;
      }
      if (!this.shieldPickup && t >= this.nextShield && !this.suddenDeath) this.placeShield();
    }
    if (p.safeZones && !this.finished && t >= this.nextSafe) {
      if (this.safeZone) this.world.remove(this.safeZone);
      this.safeZone = null;
      if (!this.suddenDeath) {
        const pt = this.freePoint(50);
        if (pt) this.safeZone = roundZone(this, 'safe', pt[0], pt[1], Math.max(50, p.ballRadius * 3));
      }
      this.nextSafe = t + 6;
    }
    if (p.arenaMode === 'hazard-field' && t >= this.nextMine && !this.finished) {
      this.addMine();
      this.nextMine = t + 2.6 / this.ramp;
    }
    for (const m of this.mines) if (m.pop < 1) m.pop = Math.min(1, m.pop + dt * 3);
    // sudden death
    if (!this.suddenDeath && t >= this.deadline - SUDDEN_DEATH) {
      this.suddenDeath = true;
      if (this.arena) this.arena.radiusSpeed *= 2.5;
      if (this.safeZone) {
        this.world.remove(this.safeZone);
        this.safeZone = null;
      }
      this.showBanner('SUDDEN DEATH', 'one hit and you are out', HAZARD, 1.8);
      this.emit('checkpoint', 1, 7);
    }
    if (this.stepIndex % 24 === 0) {
      const alive = this.activeCompetitors().length;
      this.status = this.suddenDeath ? `Sudden death · ${alive} left` : `${alive} survivors`;
    }
    if (this.finished) return;
    const alive = this.activeCompetitors();
    if (alive.length === 1) this.finish(alive[0], `last survivor after ${Math.round(t)} s`);
    else if (alive.length === 0) {
      const last = this.ranking()[0];
      this.finish(last, 'lasted the longest');
    } else if (t >= this.deadline) {
      const best = [...alive].sort((a, b) => this.lives[b.index] - this.lives[a.index] || a.index - b.index)[0];
      this.finish(best, `${this.lives[best.index]} lives left`);
    }
  }

  /** platforms: a fall costs a life; survivors drop back in above a remaining platform */
  private fall(c: Competitor, b: Body): void {
    const i = c.index;
    this.lives[i] = this.suddenDeath ? 0 : this.lives[i] - 1;
    if (this.lives[i] <= 0 && !this.mayEliminate()) this.lives[i] = 1;
    c.score = this.lives[i];
    const live = this.platforms.filter((pl) => pl.body.alive);
    if (this.lives[i] <= 0 || !live.length) {
      this.knockOut(c, b);
      return;
    }
    const pl = live[(i + this.stepIndex) % live.length];
    b.x = pl.body.x + this.rng.range(-0.25, 0.25) * pl.width;
    b.y = Math.max(this.p.ballRadius + 10, pl.y - this.height * 0.25);
    b.vx = 0;
    b.vy = 0;
    b.syncTransform();
    b.clearTrail();
    b.shield = 1.5;
    b.pop = 0.3;
    this.emit('break', 0.6, i);
    this.showBanner(`${c.name} fell!`, `${this.lives[i]} ♥ left`, c.color, 1);
  }

  private freePoint(margin: number): [number, number] | null {
    if (this.arena) {
      const shrink = this.arena.radius;
      for (let k = 0; k < 20; k++) {
        const [x, y] = this.arena.randomPoint(this.rng, margin + shrink * 0.2);
        if (!this.mines.some((m) => Math.hypot(m.x - x, m.y - y) < margin + 20)) return [x, y];
      }
      return null;
    }
    const live = this.platforms.filter((pl) => pl.body.alive);
    if (!live.length) return null;
    const pl = this.rng.pick(live);
    return [pl.body.x, pl.y - 70];
  }

  private placeShield(): void {
    const pt = this.freePoint(30);
    if (!pt) {
      this.nextShield = this.time + 2;
      return;
    }
    this.shieldPickup = roundZone(this, 'shield', pt[0], pt[1], 18);
    this.shieldPickup.color = SHIELD;
  }

  protected competitorValue(c: Competitor): string {
    if (c.outTime >= 0) return 'OUT';
    return '♥'.repeat(Math.max(0, this.lives[c.index]));
  }

  protected counter() {
    return { label: 'Survivors', value: this.activeCompetitors().length };
  }

  protected drawEnvironment(ctx: CanvasRenderingContext2D, assets: RenderAssets): void {
    void assets;
    const a = this.appearance;
    const glow = a.glow ? a.glowStrength : 0;
    const t = this.time;
    const z = this.safeZone;
    if (z) {
      ctx.fillStyle = rgba(SAFE, 0.16);
      ctx.beginPath();
      ctx.arc(z.x, z.y, z.boundR, 0, Math.PI * 2);
      ctx.fill();
      ctx.setLineDash([12, 10]);
      ctx.lineDashOffset = -t * 30;
      ctx.strokeStyle = rgba(SAFE, 0.8);
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (this.arena) this.arena.draw(ctx, (path, w) => glowStroke(ctx, a.boundaryColor, w, glow, path));
    this.drawFixedBodies(ctx, (b) => b.kind !== 'hazard' && b.kind !== 'mine' && (!this.arena || !this.arena.isArenaBody(b) || this.arena.shape === 'circle'));
    if (this.arena && this.deadlyWalls) this.drawSectors(ctx, glow);
    for (const s of this.saws) this.drawSaw(ctx, s, glow);
    for (const m of this.mines) {
      const r = m.boundR * m.pop * (1 + 0.1 * Math.sin(t * 7 + m.id));
      ctx.fillStyle = rgba(HAZARD, 0.25);
      ctx.beginPath();
      ctx.arc(m.x, m.y, r * 1.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = HAZARD;
      ctx.beginPath();
      ctx.arc(m.x, m.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(m.x, m.y, r * 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
    const sp = this.shieldPickup;
    if (sp && sp.alive) {
      const r = sp.boundR * (1 + 0.12 * Math.sin(t * 6));
      glowStroke(ctx, SHIELD, 4, glow, () => {
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2);
      });
      ctx.fillStyle = rgba(SHIELD, 0.35);
      ctx.fill();
    }
  }

  /** deadly sectors of the boundary, drawn over the safe wall (pulsing in sudden death) */
  private drawSectors(ctx: CanvasRenderingContext2D, glow: number): void {
    const ar = this.arena!;
    const cov = this.hazardCoverage;
    const half = (cov * Math.PI) / this.sectorCount;
    const big = Math.max(this.width, this.height) * 2;
    ctx.save();
    ctx.globalAlpha = this.suddenDeath ? 0.55 + 0.45 * Math.abs(Math.sin(this.time * 8)) : 1;
    ctx.beginPath();
    for (let j = 0; j < this.sectorCount; j++) {
      const c = this.sectorPhase + (j * Math.PI * 2) / this.sectorCount;
      ctx.moveTo(this.cx, this.cy);
      ctx.arc(this.cx, this.cy, big, c - half, c + half);
      ctx.closePath();
    }
    ctx.clip();
    const w = ar.thickness + 4;
    if (ar.shape === 'circle') {
      glowStroke(ctx, HAZARD, w, glow, () => {
        ctx.beginPath();
        ctx.arc(this.cx, this.cy, ar.radius + ar.thickness / 2, 0, Math.PI * 2);
      });
    } else ar.draw(ctx, (path) => glowStroke(ctx, HAZARD, w, glow, path));
    ctx.restore();
  }

  private drawSaw(ctx: CanvasRenderingContext2D, s: Body, glow: number): void {
    const r = s.boundR;
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.angle);
    ctx.beginPath();
    const teeth = 10;
    for (let i = 0; i < teeth * 2; i++) {
      const rr = i % 2 ? r * 0.78 : r * 1.12;
      const ang = (i * Math.PI) / teeth;
      if (i === 0) ctx.moveTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
      else ctx.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
    }
    ctx.closePath();
    ctx.fillStyle = HAZARD;
    ctx.fill();
    if (glow > 0) {
      ctx.strokeStyle = rgba('#ffffff', 0.5);
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.fillStyle = '#2b2d42';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}
