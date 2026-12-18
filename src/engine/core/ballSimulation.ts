import { Ball, BallPool } from '../physics/ball';
import { FIXED_DT, PHYSICS_HZ, PhysicsWorld } from '../physics/world';
import type { Collider, Contact } from '../collision/shapes';
import { ParticleSystem } from '../renderer/particles';
import { drawBalls } from '../renderer/drawBalls';
import { SoundThrottle } from '../audio/throttle';
import { Rng } from '../../utils/random';
import { VIVID_PALETTE, parsePalette } from '../../utils/color';
import type { AppearanceSettings, TemplateId, TemplateParamsMap } from '../../types/settings';
import type { RenderAssets, SimConfig, SimStats, Simulation, SoundEvent, SoundType } from '../../types/simulation';

/** Absolute safety limit regardless of user settings. */
export const HARD_MAX_BALLS = 5000;
/** Max new balls created in one physics step — prevents a single step from exploding the ball count. */
export const SPAWN_BUDGET_PER_STEP = 200;
/** Trails are sampled at 60 Hz of simulation time, independent of output FPS. */
const TRAIL_EVERY_STEPS = PHYSICS_HZ / 60;
const MIN_COLLISION_IMPACT = 90;

/**
 * Shared implementation for all three templates: ball pool, physics world, colours, multiplication
 * with caps, particles, trails and deterministic sound events. Templates add geometry and rules.
 */
export abstract class BallSimulation<T extends TemplateId> implements Simulation {
  abstract readonly template: T;
  stepIndex = 0;
  readonly width: number;
  readonly height: number;
  params: TemplateParamsMap[T];
  appearance: AppearanceSettings;
  readonly world: PhysicsWorld;
  /** physics randomness */
  protected rng: Rng;
  /** colour randomness kept separate so colour settings never change the physics */
  protected colorRng: Rng;
  /** visual effects only (particles) — independent of the physics stream */
  protected fxRng: Rng;
  protected pool = new BallPool();
  readonly particles = new ParticleSystem();
  protected throttle = new SoundThrottle();
  protected events: SoundEvent[] = [];
  protected spawnedThisStep = 0;
  protected noteCounter = 0;
  /** total multiplication events (stats) */
  multiplications = 0;

  constructor(config: SimConfig<T>) {
    this.width = config.world.width;
    this.height = config.world.height;
    this.params = { ...config.params };
    this.appearance = { ...config.appearance };
    this.rng = new Rng(this.params.seed);
    this.colorRng = new Rng(this.params.seed * 31 + 7);
    this.fxRng = new Rng(this.params.seed * 97 + 13);
    this.world = new PhysicsWorld({
      width: this.width,
      height: this.height,
      gravity: this.params.gravity,
      restitution: this.params.bounciness,
      airDrag: this.params.airDrag,
      ballCollisions: this.params.ballCollisions,
      maxSpeed: 5000,
    });
    this.world.listener = {
      onWallContact: (b, c, impact, contact) => this.onWallContact(b, c, impact, contact),
      onBallContact: (a, b, impact) => this.onBallContact(a, b, impact),
    };
  }

  /** Must be called by subclasses at the end of their constructor. */
  protected init(): void {
    this.setup();
  }

  get time(): number {
    return this.stepIndex / PHYSICS_HZ;
  }

  get balls(): Ball[] {
    return this.world.balls;
  }

  get maxBalls(): number {
    return Math.min(HARD_MAX_BALLS, Math.max(1, Math.floor(this.params.maxBalls)));
  }

  protected abstract setup(): void;
  protected abstract drawEnvironment(ctx: CanvasRenderingContext2D, assets: RenderAssets): void;
  protected drawForeground(_ctx: CanvasRenderingContext2D): void {}
  protected beforeStep(_dt: number): void {}
  protected afterStep(_dt: number): void {}
  protected onLiveUpdate(_prev: TemplateParamsMap[T]): void {}
  abstract stats(): SimStats;

  // ---- colours -------------------------------------------------------------------------------------------
  pickColor(): string {
    const a = this.appearance;
    if (a.colorMode === 'fixed') return a.ballColor;
    if (a.colorMode === 'palette') {
      const p = parsePalette(a.palette);
      if (p.length) return this.colorRng.pick(p);
    }
    return this.colorRng.pick(VIVID_PALETTE);
  }

  // ---- balls ---------------------------------------------------------------------------------------------
  /** Adds a ball if the caps allow it. Returns null when the max ball count / step budget is reached. */
  spawnBall(x: number, y: number, vx: number, vy: number, color?: string, r = this.params.ballRadius): Ball | null {
    if (this.world.balls.length >= this.maxBalls) return null;
    if (this.spawnedThisStep >= SPAWN_BUDGET_PER_STEP) return null;
    this.spawnedThisStep++;
    const b = this.pool.acquire(x, y, vx, vy, r, color ?? this.pickColor());
    this.world.project(b);
    this.world.balls.push(b);
    return b;
  }

  /** Random velocity with magnitude = ballSpeed. */
  randomVelocity(speed = this.params.ballSpeed): [number, number] {
    const a = this.rng.angle();
    return [Math.cos(a) * speed, Math.sin(a) * speed];
  }

  removeBall(b: Ball): void {
    b.alive = false;
  }

  private compact(): void {
    const arr = this.world.balls;
    let w = 0;
    for (let i = 0; i < arr.length; i++) {
      const b = arr[i];
      if (b.alive) arr[w++] = b;
      else this.pool.release(b);
    }
    arr.length = w;
  }

  // ---- events --------------------------------------------------------------------------------------------
  emitSound(type: SoundType, intensity: number, variant = 0): void {
    if (!this.throttle.allow(type, this.time)) return;
    this.events.push({ type, time: this.time, intensity: Math.max(0.05, Math.min(1, intensity)), variant });
  }

  drainSoundEvents(): SoundEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  burst(x: number, y: number, color: string, n: number, speed = 380, size = 5): void {
    if (!this.appearance.particles) return;
    // effects draw from their own stream: particles on / off never changes the physics
    this.particles.burst(this.fxRng, x, y, color, n, speed, size);
  }

  protected onWallContact(_b: Ball, _c: Collider, impact: number, _contact: Contact): void {
    if (impact > MIN_COLLISION_IMPACT) this.emitSound('collision', impact / 1400, this.noteCounter++);
  }

  protected onBallContact(_a: Ball, _b: Ball, impact: number): void {
    if (impact > MIN_COLLISION_IMPACT * 2) this.emitSound('collision', impact / 2200, this.noteCounter++);
  }

  // ---- stepping ------------------------------------------------------------------------------------------
  step(): void {
    const dt = FIXED_DT;
    this.spawnedThisStep = 0;
    for (const b of this.world.balls) {
      b.touchingBall = b.touchingFloor = b.touchingPress = false;
    }
    this.beforeStep(dt);
    this.world.step(dt);
    this.stepIndex++;
    this.afterStep(dt);
    for (const b of this.world.balls) {
      if (b.cooldown > 0) b.cooldown -= dt;
    }
    this.compact();
    if (this.appearance.particles || this.particles.count) this.particles.update(dt, this.params.gravity);
    if (this.stepIndex % TRAIL_EVERY_STEPS === 0) {
      for (const b of this.world.balls) b.recordTrail();
    }
  }

  advanceToStep(targetStep: number): void {
    while (this.stepIndex < targetStep) this.step();
  }

  updateLive(config: SimConfig): void {
    const prev = this.params;
    this.params = { ...(config.params as TemplateParamsMap[T]) };
    const prevColorKey = `${this.appearance.colorMode}|${this.appearance.ballColor}|${this.appearance.palette}`;
    this.appearance = { ...config.appearance };
    const o = this.world.opts;
    o.gravity = this.params.gravity;
    o.restitution = this.params.bounciness;
    o.airDrag = this.params.airDrag;
    o.ballCollisions = this.params.ballCollisions;
    if (prev.ballRadius !== this.params.ballRadius) {
      for (const b of this.world.balls) b.r = this.params.ballRadius;
    }
    const colorKey = `${this.appearance.colorMode}|${this.appearance.ballColor}|${this.appearance.palette}`;
    if (colorKey !== prevColorKey) {
      // recolour with a throwaway RNG so the physics RNG stream is untouched
      const r = new Rng(this.params.seed + this.stepIndex);
      const p = parsePalette(this.appearance.palette);
      for (const b of this.world.balls) {
        b.color = this.appearance.colorMode === 'fixed' ? this.appearance.ballColor : this.appearance.colorMode === 'palette' && p.length ? r.pick(p) : r.pick(VIVID_PALETTE);
      }
    }
    this.onLiveUpdate(prev);
  }

  drawWorld(ctx: CanvasRenderingContext2D, assets: RenderAssets): void {
    this.drawEnvironment(ctx, assets);
    drawBalls(ctx, this.world.balls, this.appearance, assets);
    this.particles.draw(ctx);
    this.drawForeground(ctx);
  }
}
