import { Body, type BodyOptions } from '../rigid/body';
import { RigidWorld } from '../rigid/world';
import type { Manifold } from '../rigid/collide';
import type { Shape } from '../rigid/shapes';
import { FIXED_DT, PHYSICS_HZ } from '../physics/world';
import { ParticleSystem } from '../renderer/particles';
import { SoundThrottle } from '../audio/throttle';
import { OBJECTS } from '../objects/objects';
import { drawObjects, shapePath } from '../objects/draw';
import { glowStroke } from '../renderer/glow';
import { Rng } from '../../utils/random';
import { VIVID_PALETTE, colorName, distinctColors, parsePalette, rgba } from '../../utils/color';
import type { AppearanceSettings, CinemaSettings, TemplateParamsMap, V2TemplateId } from '../../types/settings';
import type { EntEvent, PresentState } from '../../types/presentation';
import { resolveCinema } from '../presentation/profiles';
import { capabilitiesOf } from '../presentation/capabilities';
import type { ObjectKind } from '../../types/templateParams';
import type { HudData, HudRow, RenderAssets, SimConfig, SimMetrics, SimResult, SimStats, Simulation, SoundEvent, SoundType } from '../../types/simulation';

/** Absolute object limit for V2 templates (performance safety, independent of settings). */
export const HARD_MAX_OBJECTS = 1200;
export const SPAWN_BUDGET = 80;
const TRAIL_EVERY = PHYSICS_HZ / 60;
const SAMPLE_EVERY = PHYSICS_HZ / 2;
const MIN_SOUND_IMPACT = 110;
/** steps after spawning during which a body's contacts do not count towards maxOverlap (0.25 s) */
const OVERLAP_GRACE_STEPS = PHYSICS_HZ / 4;
/** presentation ranking is re-evaluated at 20 Hz */
const RANK_EVERY = PHYSICS_HZ / 20;
/** seconds over which a comeback is measured */
const COMEBACK_WINDOW = 6;
/** seconds reserved at the end of a video for the winner announcement */
export const ENDING_HOLD = 3.5;

export interface Competitor {
  index: number;
  name: string;
  color: string;
  score: number;
  /** 0..1 progress (races) */
  progress: number;
  finishTime: number;
  /** elimination time, −1 = still in */
  outTime: number;
  bodies: Body[];
}

export interface SpawnOptions {
  vx?: number;
  vy?: number;
  angle?: number;
  w?: number;
  color?: string;
  color2?: string;
  deco?: string;
  tag?: number;
  team?: number;
  level?: number;
  density?: number;
  friction?: number;
  restitution?: number;
  gravityScale?: number;
  linearDamping?: number;
  /** ignore the max-object cap (competitors must always exist) */
  force?: boolean;
  shape?: Shape;
}

/**
 * Base class of all V2 templates: rigid world, deterministic RNG, competitors, scoreboard / banner HUD,
 * completion and celebration, slow motion (physics time scale while the video clock runs on), camera,
 * quality metrics for the preflight validator, sounds and particles.
 */
export abstract class RigidSimulation<T extends V2TemplateId> implements Simulation {
  abstract readonly template: T;
  stepIndex = 0;
  readonly width: number;
  readonly height: number;
  /** video duration (s); the objective should resolve before duration − ENDING_HOLD */
  readonly duration: number;
  params: TemplateParamsMap[T];
  appearance: AppearanceSettings;
  readonly world: RigidWorld;
  protected rng: Rng;
  /** colour choices only — never affects physics */
  protected colorRng: Rng;
  /** visual effects only (particles) — independent of the physics stream */
  protected fxRng: Rng;
  palette: string[];
  readonly particles = new ParticleSystem();
  protected throttle = new SoundThrottle();
  protected events: SoundEvent[] = [];
  /** game objects (dynamic bodies drawn with the object renderer) */
  objs: Body[] = [];
  competitors: Competitor[] = [];
  /** races: show the live progress tracker (one lane per competitor) at the bottom of the frame */
  protected showTrack = false;
  finished = false;
  protected resultData: SimResult | null = null;
  /** physics time scale — always 1: slow motion is a presentation effect (see slowMotion) */
  timeScale = 1;
  private slowTarget = 1;
  private slowUntil = -1;
  /** resolved presentation settings (drawing / announcements only) */
  readonly cinema: CinemaSettings;
  /** entertainment events for the presentation layer */
  private ent: EntEvent[] = [];
  /** presentation ranking (competitor indices) with hysteresis, and animated rank positions */
  displayOrder: number[] = [];
  rankPos: number[] = [];
  private rankHistory: Array<{ t: number; rank: number[] }> = [];
  private comebackAt: number[] = [];
  /** race progress quarters the leader has passed (1 = 25 %, 2 = 50 %, 3 = 75 %) */
  private quarterHit = 0;
  private lastLeadEvent = -10;
  /** accumulated physics time */
  physTime = 0;
  /** camera centre in world units (the view is width × height) */
  camX: number;
  camY: number;
  camTargetX: number;
  camTargetY: number;
  protected animators: Array<(t: number, h: number) => void> = [];
  private sensorSeen = new Map<number, number>();
  private banner: { text: string; sub: string; color: string; start: number; dur: number } | null = null;
  private celebrateUntil = -1;
  protected spawned = 0;
  protected noteCounter = 0;
  /** extra status text for the HUD */
  status = '';
  readonly metricsData: SimMetrics = {
    events: {},
    samples: [],
    firstEventTime: -1,
    finishTime: -1,
    invalid: false,
    maxCount: 0,
    maxOverlap: 0,
    stuckShare: 0,
    stepMs: 0,
    steps: 0,
  };
  /** measure step time (preflight only; never affects the simulation) */
  measure = false;

  constructor(config: SimConfig<T>) {
    this.width = config.world.width;
    this.height = config.world.height;
    this.duration = config.duration && config.duration > 0 ? config.duration : 60;
    this.params = { ...config.params };
    this.appearance = { ...config.appearance };
    this.cinema = config.cinema ?? resolveCinema(null);
    // mobile-first: heavy glow blurs small objects on a phone screen; cinematic profiles cap it (drawing only)
    if (this.cinema.profile !== 'classic' && this.appearance.glow) this.appearance.glowStrength = Math.min(this.appearance.glowStrength, 0.55);
    this.rng = new Rng(this.params.seed);
    this.colorRng = new Rng(this.params.seed * 31 + 7);
    this.fxRng = new Rng(this.params.seed * 97 + 13);
    this.palette = this.computePalette();
    this.camX = this.camTargetX = this.width / 2;
    this.camY = this.camTargetY = this.height / 2;
    this.world = new RigidWorld({ gravityX: 0, gravityY: this.params.gravity, iterations: 8 });
    this.world.listener = {
      onContact: (m) => this.handleContact(m),
      onSensor: (s, o) => this.handleSensor(s, o),
    };
    this.world.onSubstep = (h) => {
      for (const a of this.animators) a(this.physTime, h);
      this.physTime += h;
    };
  }

  protected init(): void {
    this.setup();
    this.spawned = 0;
  }

  get time(): number {
    return this.stepIndex / PHYSICS_HZ;
  }

  /** time at which a timed objective must be decided */
  get deadline(): number {
    return Math.max(4, this.duration - ENDING_HOLD);
  }

  get maxObjects(): number {
    return Math.min(HARD_MAX_OBJECTS, Math.max(1, Math.floor(this.params.maxBalls)));
  }

  get objectDef() {
    return OBJECTS[this.params.objectType] ?? OBJECTS.circle;
  }

  protected computePalette(): string[] {
    const a = this.appearance;
    if (a.colorMode === 'fixed') return [a.ballColor];
    if (a.colorMode === 'palette') {
      const p = parsePalette(a.palette);
      if (p.length) return p;
    }
    return VIVID_PALETTE.filter((_, i) => i % 3 === 0);
  }

  pickColor(): string {
    return this.colorRng.pick(this.palette);
  }

  // ---- abstract hooks --------------------------------------------------------------------------------------
  protected abstract setup(): void;
  protected beforeStep(_dt: number): void {}
  protected afterStep(_dt: number): void {}
  protected onContact(_m: Manifold): void {}
  protected onSensorEnter(_sensor: Body, _other: Body): void {}
  protected onSensorStay(_sensor: Body, _other: Body): void {}
  protected onLiveUpdate(_prev: TemplateParamsMap[T]): void {}
  /** headline counter for the overlay */
  protected abstract counter(): { label: string; value: number };
  /** value shown for a competitor in the scoreboard */
  protected competitorValue(c: Competitor): string {
    return String(Math.round(c.score));
  }
  protected drawEnvironment(ctx: CanvasRenderingContext2D, _assets: RenderAssets): void {
    this.drawFixedBodies(ctx);
  }
  protected drawForeground(_ctx: CanvasRenderingContext2D): void {}

  /** Registers a kinematic script, called every physics substep with (physics time, substep). */
  addAnimator(fn: (t: number, h: number) => void): void {
    this.animators.push(fn);
  }

  // ---- bodies ----------------------------------------------------------------------------------------------
  /** Adds a game object of `kind` (or a custom shape) if the caps allow it. */
  spawnObject(kind: ObjectKind, r: number, x: number, y: number, o: SpawnOptions = {}): Body | null {
    if (!o.force) {
      if (this.objs.length >= this.maxObjects) return null;
      if (this.spawned >= SPAWN_BUDGET) return null;
    }
    if (this.objs.length >= HARD_MAX_OBJECTS) return null;
    this.spawned++;
    const def = OBJECTS[kind] ?? OBJECTS.circle;
    const opts: BodyOptions = {
      x,
      y,
      vx: o.vx ?? 0,
      vy: o.vy ?? 0,
      angle: o.angle ?? 0,
      w: o.w ?? 0,
      density: o.density ?? def.density,
      friction: o.friction ?? this.params.friction ?? def.friction,
      restitution: o.restitution ?? Math.min(1, this.params.bounciness * (def.restitution / 0.7)),
      gravityScale: o.gravityScale ?? 1,
      linearDamping: o.linearDamping ?? this.params.airDrag,
    };
    const b = new Body(o.shape ?? def.shape(r), opts);
    b.kind = kind;
    b.size = o.shape ? 0 : r;
    b.color = o.color ?? this.pickColor();
    b.color2 = o.color2 ?? '';
    b.deco = o.deco ?? '';
    b.tag = o.tag ?? 0;
    b.team = o.team ?? -1;
    b.level = o.level ?? 0;
    b.pop = 0.35;
    b.bornStep = this.stepIndex;
    this.world.add(b);
    this.objs.push(b);
    return b;
  }

  removeObject(b: Body): void {
    this.world.remove(b);
  }

  addFixed(shape: Shape, x: number, y: number, o: BodyOptions & { kind?: string; color?: string } = {}): Body {
    const b = new Body(shape, { type: 'static', x, y, restitution: this.params.bounciness, friction: 0.4, ...o });
    b.kind = o.kind ?? 'wall';
    b.color = o.color ?? this.appearance.boundaryColor;
    return this.world.add(b);
  }

  addKinematic(shape: Shape, x: number, y: number, o: BodyOptions & { kind?: string; color?: string; pinned?: boolean } = {}): Body {
    const b = new Body(shape, { restitution: this.params.bounciness, friction: 0.4, ...o, x, y, type: 'kinematic' });
    b.kind = o.kind ?? 'mover';
    b.color = o.color ?? this.appearance.boundaryColor;
    if (o.pinned) b.data = { pinned: 1 };
    return this.world.add(b);
  }

  addSensor(shape: Shape, x: number, y: number, kind: string, o: BodyOptions = {}): Body {
    const b = new Body(shape, { ...o, type: o.type ?? 'static', sensor: true, x, y });
    b.kind = kind;
    return this.world.add(b);
  }

  // ---- competitors -----------------------------------------------------------------------------------------
  protected makeCompetitors(n: number): Competitor[] {
    const colors = distinctColors(this.palette.length >= n ? this.palette : [...this.palette, ...VIVID_PALETTE], n);
    this.competitors = colors.map((color, index) => ({ index, name: colorName(color), color, score: 0, progress: 0, finishTime: -1, outTime: -1, bodies: [] }));
    this.displayOrder = this.competitors.map((c) => c.index);
    this.rankPos = this.competitors.map((c) => c.index);
    this.comebackAt = this.competitors.map(() => -100);
    return this.competitors;
  }

  /** Competitors ordered: finished (by time), active (by score, then progress), eliminated (latest first). */
  ranking(): Competitor[] {
    return [...this.competitors].sort((a, b) => {
      const fa = a.finishTime >= 0;
      const fb = b.finishTime >= 0;
      if (fa !== fb) return fa ? -1 : 1;
      if (fa && fb) return a.finishTime - b.finishTime || a.index - b.index;
      const oa = a.outTime >= 0;
      const ob = b.outTime >= 0;
      if (oa !== ob) return oa ? 1 : -1;
      if (oa && ob) return b.outTime - a.outTime || a.index - b.index;
      return b.score - a.score || b.progress - a.progress || a.index - b.index;
    });
  }

  activeCompetitors(): Competitor[] {
    return this.competitors.filter((c) => c.outTime < 0);
  }

  eliminate(c: Competitor, x?: number, y?: number): void {
    if (c.outTime >= 0) return;
    c.outTime = this.time;
    this.emit('eliminate', 0.9);
    if (x !== undefined && y !== undefined) this.burst(x, y, c.color, 26, 520, 6);
    this.showBanner(`${c.name} is out!`, '', c.color, 1.2);
    this.entEvent({ type: 'eliminated', comps: [c.index], intensity: 0.8, importance: 6, x, y });
  }

  // ---- entertainment events / presentation state -------------------------------------------------------------
  /** Records an entertainment event at the current time (positions in world space are converted to draw space). */
  entEvent(e: Omit<EntEvent, 't'>): void {
    const ox = this.width / 2 - this.camX;
    const oy = this.height / 2 - this.camY;
    this.ent.push({ ...e, t: this.time, x: e.x !== undefined ? e.x + ox : undefined, y: e.y !== undefined ? e.y + oy : undefined });
  }

  drainEntEvents(): EntEvent[] {
    const e = this.ent;
    this.ent = [];
    return e;
  }

  /** the competition has started (races: start gate released); default from the first step */
  protected raceStarted(): boolean {
    return true;
  }

  /** finish line in world space (races) */
  protected finishLine(): [number, number, number, number] | null {
    return null;
  }

  /** value the presentation ranking compares (finished first, eliminated last) */
  protected rankMetric(c: Competitor): number {
    if (c.finishTime >= 0) return 10 - c.finishTime / 1000;
    if (c.outTime >= 0) return -10 + c.outTime / 1000;
    return capabilitiesOf(this.template).kind === 'race' ? c.progress : c.score + c.progress * 1e-3;
  }

  /**
   * Stable presentation ranking: follows ranking(), but two neighbours only swap when the difference is
   * real (hysteresis), so the leaderboard does not flicker on tiny fluctuations. Emits lead changes,
   * overtakes and comebacks from the stable order — the underlying race state stays exact.
   */
  private updateRanking(): void {
    const n = this.competitors.length;
    if (n < 2) return;
    const target = this.ranking().map((c) => c.index);
    const pos = new Array<number>(n);
    target.forEach((ci, i) => (pos[ci] = i));
    const race = capabilitiesOf(this.template).kind === 'race';
    const order = this.displayOrder.length === n ? [...this.displayOrder] : target;
    const m = (ci: number) => this.rankMetric(this.competitors[ci]);
    for (let pass = 0; pass < n; pass++) {
      let swapped = false;
      for (let i = 0; i < n - 1; i++) {
        const a = order[i];
        const b = order[i + 1];
        if (pos[b] >= pos[a]) continue;
        const ma = m(a);
        const mb = m(b);
        const eps = race ? 0.006 : 0.001 + 0.01 * Math.max(Math.abs(ma), Math.abs(mb));
        const statusChange = this.competitors[a].finishTime >= 0 || this.competitors[b].finishTime >= 0 || this.competitors[a].outTime >= 0 || this.competitors[b].outTime >= 0;
        if (!statusChange && mb - ma < eps) continue;
        order[i] = b;
        order[i + 1] = a;
        swapped = true;
      }
      if (!swapped) break;
    }
    const prev = this.displayOrder;
    this.displayOrder = order;
    if (!this.raceStarted() || this.finished || prev.length !== n) return;
    const t = this.time;
    // lead change
    if (prev[0] !== order[0] && t - this.lastLeadEvent > 1.2) {
      this.lastLeadEvent = t;
      const c = this.competitors[order[0]];
      const b = c.bodies.find((q) => q.alive);
      this.entEvent({ type: 'lead-change', comps: [order[0], prev[0]], prevRank: prev.indexOf(order[0]), rank: 0, intensity: 0.7, importance: 5, x: b?.x, y: b?.y });
    } else {
      // overtakes inside the top three
      for (let i = 1; i < Math.min(3, n); i++) {
        const ci = order[i];
        const was = prev.indexOf(ci);
        if (was > i) this.entEvent({ type: 'overtake', comps: [ci, prev[i]], prevRank: was, rank: i, intensity: 0.4, importance: 3 });
      }
    }
    // comebacks: up at least two places into the top two within COMEBACK_WINDOW seconds
    const past = this.rankHistory.find((h) => t - h.t <= COMEBACK_WINDOW);
    if (past) {
      for (let r = 0; r < Math.min(2, n); r++) {
        const ci = order[r];
        const before = past.rank[ci];
        if (before - r >= 2 && t - this.comebackAt[ci] > 8 && this.competitors[ci].outTime < 0) {
          this.comebackAt[ci] = t;
          this.entEvent({ type: 'comeback', comps: [ci], prevRank: before, rank: r, intensity: 0.8, importance: 6 });
        }
      }
    }
    // race progress: the leader passing 25 / 50 / 75 % of the course (a real, visible milestone)
    if (race) {
      const lp = this.competitors[order[0]].progress;
      while (this.quarterHit < 3 && lp >= (this.quarterHit + 1) * 0.25) {
        this.quarterHit++;
        this.entEvent({ type: 'milestone', comps: [order[0]], intensity: 0.5, importance: 3, label: `quarter-${this.quarterHit}` });
      }
    }
    const rankOf = new Array<number>(n);
    order.forEach((ci, i) => (rankOf[ci] = i));
    this.rankHistory.push({ t, rank: rankOf });
    while (this.rankHistory.length && t - this.rankHistory[0].t > COMEBACK_WINDOW + 0.5) this.rankHistory.shift();
  }

  /** Competitors, ranking and finish line in draw space for the presentation layer. */
  presentState(): PresentState | null {
    const ox = this.width / 2 - this.camX;
    const oy = this.height / 2 - this.camY;
    const fl = this.finishLine();
    return {
      width: this.width,
      height: this.height,
      started: this.raceStarted(),
      order: this.displayOrder.length === this.competitors.length ? this.displayOrder : this.competitors.map((c) => c.index),
      finish: fl ? { x0: fl[0] + ox, y0: fl[1] + oy, x1: fl[2] + ox, y1: fl[3] + oy } : undefined,
      competitors: this.competitors.map((c) => {
        const b = c.bodies.find((q) => q.alive);
        return {
          index: c.index,
          name: c.name,
          color: c.color,
          x: b ? b.x + ox : 0,
          y: b ? b.y + oy : 0,
          r: b ? b.boundR : 0,
          progress: c.finishTime >= 0 ? 1 : c.progress,
          done: c.finishTime >= 0,
          out: c.outTime >= 0,
          visible: !!b,
        };
      }),
    };
  }

  // ---- events / effects ------------------------------------------------------------------------------------
  /** Counts an event (metrics) and plays a sound if the throttle allows. */
  emit(type: SoundType, intensity: number, variant = 0, material = 0): void {
    this.countEvent(type);
    if (!this.throttle.allow(type, this.time)) return;
    this.events.push({ type, time: this.time, intensity: Math.max(0.05, Math.min(1, intensity)), variant, material });
  }

  countEvent(type: string): void {
    const m = this.metricsData;
    m.events[type] = (m.events[type] ?? 0) + 1;
    if (m.firstEventTime < 0 && type !== 'collision') m.firstEventTime = this.time;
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

  showBanner(text: string, sub: string, color: string, dur = 2): void {
    this.banner = { text, sub, color, start: this.time, dur };
  }

  /**
   * Requests slow motion for `duration` seconds of video at playback speed `scale`. This is a
   * presentation request: the physics keeps its fixed 240 Hz step and its outcome; the presentation
   * plan decides (per profile) whether and how the moment is slowed down.
   */
  slowMotion(duration: number, scale = 0.3): void {
    this.entEvent({ type: 'slowmo', dur: duration, scale, intensity: 1, importance: 0 });
  }

  /** Ends the competition / objective (only once) and starts the celebration. */
  finish(winner: Competitor | string | null, summary: string, color?: string): void {
    if (this.finished) return;
    this.finished = true;
    const name = typeof winner === 'string' ? winner : (winner?.name ?? null);
    const col = typeof winner === 'object' && winner ? winner.color : (color ?? this.appearance.boundaryColor);
    this.resultData = { winner: name, winnerColor: col, summary, finishTime: this.time };
    this.metricsData.finishTime = this.time;
    this.countEvent('finish');
    this.emit('win', 1);
    this.celebrateUntil = this.time + 3;
    const title = typeof winner === 'object' && winner ? `${winner.name.toUpperCase()} WINS!` : (name ?? summary);
    this.showBanner(title, typeof winner === 'object' && winner ? summary : '', col, 4.5);
    const wb = typeof winner === 'object' && winner ? winner.bodies.find((q) => q.alive) : undefined;
    this.entEvent({ type: 'winner', comps: typeof winner === 'object' && winner ? [winner.index] : [], intensity: 1, importance: 10, x: wb?.x, y: wb?.y, label: title });
  }

  // ---- contacts / sensors ----------------------------------------------------------------------------------
  private handleContact(m: Manifold): void {
    const a = m.a;
    const b = m.b;
    // freshly spawned bodies (merges, forced spawns) may start inside a neighbour; the solver separates them
    // within a few steps, so only contacts between settled bodies count towards the tunnelling metric
    const settled = this.stepIndex - OVERLAP_GRACE_STEPS;
    if (a.type === 'dynamic' && b.type === 'dynamic' && a.bornStep <= settled && b.bornStep <= settled) {
      const r = Math.min(a.boundR, b.boundR);
      const d = m.p[0].depth / Math.max(1, r);
      if (d > this.metricsData.maxOverlap) this.metricsData.maxOverlap = d;
    }
    if (m.impact > MIN_SOUND_IMPACT) {
      const obj = a.type === 'dynamic' ? a : b;
      const def = (OBJECTS as Record<string, { material: number }>)[obj.kind];
      this.emit('collision', m.impact / 1600, this.noteCounter++, def?.material ?? 0);
    }
    this.onContact(m);
  }

  private handleSensor(s: Body, o: Body): void {
    const key = s.id * 4194304 + o.id;
    const last = this.sensorSeen.get(key);
    this.sensorSeen.set(key, this.stepIndex);
    if (last === undefined || last < this.stepIndex - 1) this.onSensorEnter(s, o);
    else if (last !== this.stepIndex) this.onSensorStay(s, o);
  }

  // ---- stepping --------------------------------------------------------------------------------------------
  step(): void {
    const t0 = this.measure ? (globalThis.performance?.now() ?? 0) : 0;
    const dt = FIXED_DT * this.timeScale;
    this.spawned = 0;
    this.beforeStep(dt);
    if (dt > 0) this.world.step(dt);
    this.stepIndex++;
    this.compact();
    this.afterStep(dt);
    for (const b of this.objs) {
      if (b.cooldown > 0) b.cooldown -= dt;
      if (b.flash > 0) b.flash -= FIXED_DT * 4;
      if (b.pop < 1) b.pop = Math.min(1, b.pop + FIXED_DT * 4);
      if (b.shield > 0) b.shield -= dt;
    }
    if (this.appearance.particles || this.particles.count) this.particles.update(FIXED_DT, Math.abs(this.world.gravityY) + Math.abs(this.world.gravityX) > 1 ? 600 : 0);
    if (this.stepIndex % TRAIL_EVERY === 0 && (this.appearance.trails || (this.cinema.speedTrails && this.competitors.length))) {
      if (this.appearance.trails) for (const b of this.objs) b.recordTrail();
      else for (const c of this.competitors) for (const b of c.bodies) b.recordTrail();
    }
    if (this.competitors.length >= 2) {
      if (this.stepIndex % RANK_EVERY === 0) this.updateRanking();
      // leaderboard slots glide to their new rank (deterministic, stepped with the simulation)
      for (const [i, ci] of this.displayOrder.entries()) this.rankPos[ci] += (i - this.rankPos[ci]) * Math.min(1, FIXED_DT * 7);
    }
    // slow motion easing (video clock based → deterministic)
    const target = this.time < this.slowUntil ? this.slowTarget : 1;
    this.timeScale += (target - this.timeScale) * Math.min(1, FIXED_DT * 6);
    if (Math.abs(this.timeScale - target) < 0.002) this.timeScale = target;
    // camera follow
    this.camX += (this.camTargetX - this.camX) * Math.min(1, FIXED_DT * 3);
    this.camY += (this.camTargetY - this.camY) * Math.min(1, FIXED_DT * 3);
    if (this.finished && this.time < this.celebrateUntil && this.stepIndex % 48 === 0) this.celebrate();
    if (this.stepIndex % SAMPLE_EVERY === 0) this.sample();
    if (this.stepIndex % 480 === 0) this.pruneSensors();
    if (this.world.invalid) this.metricsData.invalid = true;
    if (this.measure) {
      this.metricsData.stepMs += (globalThis.performance?.now() ?? 0) - t0;
      this.metricsData.steps++;
    }
  }

  advanceToStep(targetStep: number): void {
    while (this.stepIndex < targetStep) this.step();
  }

  private compact(): void {
    let w = 0;
    for (const b of this.objs) if (b.alive) this.objs[w++] = b;
    this.objs.length = w;
    if (w > this.metricsData.maxCount) this.metricsData.maxCount = w;
  }

  private pruneSensors(): void {
    for (const [k, v] of this.sensorSeen) if (v < this.stepIndex - 2) this.sensorSeen.delete(k);
  }

  private sample(): void {
    let speed = 0;
    let moving = 0;
    let stuck = 0;
    for (const b of this.objs) {
      const v = b.speed;
      speed += v;
      if (v > 15) moving++;
      if (v < 6) b.stuckTime += 0.5;
      else b.stuckTime = 0;
      if (b.stuckTime > 2) stuck++;
    }
    const n = this.objs.length;
    this.metricsData.samples.push({ t: this.time, count: n, meanSpeed: n ? speed / n : 0, moving });
    if (n) this.metricsData.stuckShare += stuck / n;
  }

  private celebrate(): void {
    const style = this.appearance.celebration ?? 'confetti';
    if (style === 'none') return;
    const x = this.camX + (this.colorRng.next() - 0.5) * this.width * 0.8;
    const y = this.camY + (this.colorRng.next() - 0.5) * this.height * 0.6;
    const c = this.resultData?.winnerColor ?? this.pickColor();
    if (style === 'fireworks') {
      this.burst(x, y, c, 40, 700, 5);
      this.burst(x, y, '#ffffff', 12, 400, 3);
    } else if (style === 'sparkles') {
      this.burst(x, y, '#ffffff', 16, 260, 3);
      this.burst(x, y, c, 10, 200, 3);
    } else {
      for (let i = 0; i < 3; i++) this.burst(x + (i - 1) * 60, y, this.pickColor(), 14, 520, 6);
    }
  }

  updateLive(config: SimConfig): void {
    const prev = this.params;
    this.params = { ...(config.params as TemplateParamsMap[T]) };
    const paletteKey = `${this.appearance.colorMode}|${this.appearance.ballColor}|${this.appearance.palette}`;
    this.appearance = { ...config.appearance };
    if (`${this.appearance.colorMode}|${this.appearance.ballColor}|${this.appearance.palette}` !== paletteKey) {
      this.palette = this.computePalette();
      const r = new Rng(this.params.seed + this.stepIndex);
      for (const b of this.objs) if (b.team < 0 && !b.deco) b.color = r.pick(this.palette);
    }
    if (prev.gravity !== this.params.gravity) this.applyGravityParam();
    this.onLiveUpdate(prev);
  }

  /** Templates with their own gravity control override this. */
  protected applyGravityParam(): void {
    this.world.gravityY = this.params.gravity;
  }

  // ---- drawing ---------------------------------------------------------------------------------------------
  drawWorld(ctx: CanvasRenderingContext2D, assets: RenderAssets): void {
    ctx.save();
    ctx.translate(this.width / 2 - this.camX, this.height / 2 - this.camY);
    this.drawEnvironment(ctx, assets);
    drawObjects(ctx, this.objs, this.appearance, assets, this.heroLook());
    this.particles.draw(ctx);
    this.drawForeground(ctx);
    ctx.restore();
  }

  private heroCache: import('../objects/draw').HeroLook | undefined | null = null;
  /** competitor look (visual size, marble shading, speed trails) — drawing only */
  protected heroLook(): import('../objects/draw').HeroLook | undefined {
    if (this.heroCache !== null) return this.heroCache;
    const c = this.cinema;
    if (!this.competitors.length || (c.ballScale <= 1 && !c.marble && !c.speedTrails)) return (this.heroCache = undefined);
    const heroes = new Set<number>();
    for (const comp of this.competitors) for (const b of comp.bodies) heroes.add(b.id);
    // competitors' bodies are created in setup(); later spawns of a competitor are matched by team
    return (this.heroCache = {
      isHero: (b) => heroes.has(b.id) || (b.team >= 0 && this.competitors.some((comp) => comp.bodies.includes(b))),
      scale: c.ballScale,
      marble: c.marble,
      speedTrails: c.speedTrails,
    });
  }

  /** Default environment rendering: every static / kinematic non-sensor body with the arena style. */
  protected drawFixedBodies(ctx: CanvasRenderingContext2D, filter?: (b: Body) => boolean): void {
    const a = this.appearance;
    const glow = a.glow ? a.glowStrength : 0;
    for (const b of this.world.bodies) {
      if (b.type === 'dynamic' || b.sensor || !b.alive) continue;
      if (filter && !filter(b)) continue;
      this.drawFixed(ctx, b, glow);
    }
  }

  protected drawFixed(ctx: CanvasRenderingContext2D, b: Body, glow: number, color = b.color): void {
    const a = this.appearance;
    const s = b.shape;
    if (s.kind === 'arc') {
      const lw = s.thickness;
      const path = () => {
        ctx.beginPath();
        if (!s.gaps.length) {
          ctx.arc(b.x, b.y, s.r, 0, Math.PI * 2);
          return;
        }
        const gaps = [...s.gaps].map((g) => ({ a: b.angle + g.a, size: g.size })).sort((x, y) => x.a - y.a);
        for (let i = 0; i < gaps.length; i++) {
          const g = gaps[i];
          const n = gaps[(i + 1) % gaps.length];
          const start = g.a + g.size / 2;
          let end = n.a - n.size / 2;
          if (i === gaps.length - 1) end += Math.PI * 2;
          if (end > start) {
            ctx.moveTo(b.x + Math.cos(start) * s.r, b.y + Math.sin(start) * s.r);
            ctx.arc(b.x, b.y, s.r, start, end);
          }
        }
      };
      ctx.lineCap = 'round';
      if (a.arenaStyle === 'neon') glowStroke(ctx, color, lw, glow, path);
      else {
        ctx.strokeStyle = a.arenaStyle === 'glass' ? rgba(color, 0.55) : color;
        ctx.lineWidth = lw;
        path();
        ctx.stroke();
        if (a.arenaStyle === 'metal') {
          ctx.strokeStyle = 'rgba(255,255,255,0.35)';
          ctx.lineWidth = Math.max(1, lw * 0.25);
          path();
          ctx.stroke();
        }
      }
      return;
    }
    if (a.arenaStyle === 'neon') {
      ctx.lineJoin = 'round';
      glowStroke(ctx, color, 3, glow, () => shapePath(ctx, b));
      ctx.fillStyle = rgba(color, 0.18);
      shapePath(ctx, b);
      ctx.fill();
    } else {
      shapePath(ctx, b);
      if (a.arenaStyle === 'glass') {
        ctx.fillStyle = rgba(color, 0.25);
        ctx.fill();
        ctx.strokeStyle = rgba(color, 0.8);
        ctx.lineWidth = 2;
        ctx.stroke();
      } else if (a.arenaStyle === 'metal') {
        const g = ctx.createLinearGradient(b.minX, b.minY, b.maxX, b.maxY);
        g.addColorStop(0, color);
        g.addColorStop(0.5, '#ffffff');
        g.addColorStop(1, color);
        ctx.fillStyle = g;
        ctx.fill();
      } else {
        ctx.fillStyle = color;
        ctx.fill();
      }
    }
  }

  // ---- reporting -------------------------------------------------------------------------------------------
  hud(): HudData | null {
    const h: HudData = {};
    if (this.competitors.length) {
      const ordered = this.displayOrder.length === this.competitors.length ? this.displayOrder.map((i) => this.competitors[i]) : this.ranking();
      const rows: HudRow[] = ordered.map((c) => ({
        label: c.name,
        color: c.color,
        value: this.competitorValue(c),
        state: c.outTime >= 0 ? 'out' : this.finished && this.resultData?.winner === c.name ? 'win' : c.finishTime >= 0 ? 'done' : 'normal',
      }));
      h.rows = rows;
      const mode = this.cinema.leaderboard;
      if ((mode === 'top3' || mode === 'leader') && this.competitors.length >= 2 && capabilitiesOf(this.template).leaderboard) {
        h.board = {
          mode,
          entries: this.competitors.map((c, i) => ({
            label: c.name,
            color: c.color,
            pos: this.rankPos[c.index] ?? i,
            state: c.outTime >= 0 ? 'out' : this.finished && this.resultData?.winner === c.name ? 'win' : c.finishTime >= 0 ? 'done' : 'normal',
          })),
        };
      } else if (mode === 'hidden') h.board = { mode: 'leader', entries: [] };
      if (this.showTrack && this.competitors.length >= 2) {
        h.track = this.competitors.map((c) => ({
          label: c.name,
          color: c.color,
          progress: c.finishTime >= 0 ? 1 : c.progress,
          done: c.finishTime >= 0,
          out: c.outTime >= 0,
        }));
      }
    }
    if (this.status) h.status = this.status;
    const bn = this.banner;
    if (bn) {
      const age = this.time - bn.start;
      if (age <= bn.dur) {
        const alpha = Math.min(1, age / 0.2, (bn.dur - age) / 0.4);
        h.banner = { text: bn.text, sub: bn.sub, color: bn.color, alpha: Math.max(0, alpha) };
      }
    }
    return h;
  }

  result(): SimResult | null {
    return this.resultData;
  }

  metrics(): SimMetrics {
    return this.metricsData;
  }

  stats(): SimStats {
    const c = this.counter();
    return { balls: this.objs.length, counterLabel: c.label, counterValue: c.value, extra: [] };
  }
}
