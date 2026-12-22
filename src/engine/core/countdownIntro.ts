import { PHYSICS_HZ } from '../physics/world';
import type { TemplateId } from '../../types/settings';
import type { HudData, RenderAssets, SimConfig, SimMetrics, SimResult, SimStats, Simulation, SoundEvent } from '../../types/simulation';
import type { EntEvent, PresentState } from '../../types/presentation';

/**
 * Default length of the "pick one" countdown (3 → 1) of the classic profile. Profiles set their own
 * (cinematic: 1.8 s) — viewers decide to swipe within the first seconds, so the race starts at once.
 */
export const COUNTDOWN_SECONDS = 3;
/** how long "GO!" stays on screen once the competition runs */
const GO_SECONDS = 0.8;
/** seconds after GO over which the name tags fade */
const TAG_TAIL = 0.6;
/** below this video length the countdown is skipped (the competition itself needs the time) */
export const COUNTDOWN_MIN_DURATION = 20;

const GO_STEPS = Math.round(GO_SECONDS * PHYSICS_HZ);
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/** what the wrapper reads from a rigid-body race to label the racers */
interface CompetitorView {
  width: number;
  height: number;
  camX: number;
  camY: number;
  competitors?: Array<{ name: string; color: string; bodies: Array<{ x: number; y: number; boundR: number; alive: boolean }> }>;
}

/**
 * An optional scene a competition plays before its countdown (e.g. characters talking). It is drawn over the
 * whole frame in design pixels while the competition stays frozen, and brings its own sounds (prelude time).
 */
export interface Prelude {
  readonly seconds: number;
  draw(ctx: CanvasRenderingContext2D, t: number, assets?: RenderAssets): void;
  sounds(): SoundEvent[];
}

export interface PickOption {
  label: string;
  color: string;
}

/**
 * Wraps a competition template: for the first `introSeconds` the arena is frozen while every
 * competitor is shown ("pick one") with a fast 3 → 1 countdown, then "GO!" and the wrapped simulation
 * starts. The wrapped simulation is created with the remaining duration, so it still times its finish
 * to the end of the video. Times reported outward (sounds, events, result, metrics) are timeline times.
 */
export class CountdownIntro implements Simulation {
  readonly template: TemplateId;
  stepIndex = 0;
  private own: SoundEvent[] = [];
  /** intro length (prelude + countdown) in steps and seconds */
  readonly introSteps: number;
  readonly introSeconds: number;
  /** steps of the prelude scene before the countdown (0 = none) */
  readonly preludeSteps: number;
  private readonly prelude: Prelude | null;

  constructor(
    /** the wrapped competition */
    readonly inner: Simulation,
    private readonly title: string,
    private readonly options: PickOption[],
    introSeconds = COUNTDOWN_SECONDS,
  ) {
    this.template = inner.template;
    const pre = (inner as unknown as { prelude?: Prelude | null }).prelude ?? null;
    this.prelude = pre && pre.seconds > 0 ? pre : null;
    this.preludeSteps = this.prelude ? Math.round(this.prelude.seconds * PHYSICS_HZ) : 0;
    this.introSteps = this.preludeSteps + Math.max(1, Math.round(introSeconds * PHYSICS_HZ));
    this.introSeconds = this.introSteps / PHYSICS_HZ;
    if (this.prelude) this.own.push(...this.prelude.sounds().filter((e) => e.time < this.preludeSteps / PHYSICS_HZ));
    this.beep(this.preludeSteps / PHYSICS_HZ, 3);
    // the wrapped simulation is frozen during the countdown, so its spawn pop-in would stay at its
    // first (small) size: show the starting objects at full size (visual only)
    type WithObjs = { objs?: Array<{ pop: number }>; sub?: WithObjs };
    const w = inner as unknown as WithObjs;
    for (const sim of [w, w.sub]) for (const b of sim?.objs ?? []) b.pop = 1;
  }

  get finished(): boolean {
    return !!this.inner.result?.();
  }

  get time(): number {
    return this.stepIndex / PHYSICS_HZ;
  }

  /** preflight step-time measurement is done by the wrapped simulation */
  set measure(v: boolean) {
    (this.inner as unknown as { measure?: boolean }).measure = v;
  }
  get measure(): boolean {
    return !!(this.inner as unknown as { measure?: boolean }).measure;
  }

  private beep(at: number, n: number): void {
    // cue 0–4 = ticks for 5 → 1 (rising), cue 5 = GO; a 3 → 1 countdown uses the top three ticks
    this.own.push({ type: 'cue', time: at, intensity: n > 0 ? 0.8 : 0.9, variant: n > 0 ? 5 - n : 5 });
  }

  /** step at which beat k (0..3) starts; beat 3 = GO (after the prelude) */
  private beatStep(k: number): number {
    return this.preludeSteps + Math.round((k * (this.introSteps - this.preludeSteps)) / 3);
  }

  step(): void {
    if (this.stepIndex < this.introSteps) {
      this.stepIndex++;
      for (let k = 1; k <= 3; k++) if (this.stepIndex === this.beatStep(k)) this.beep(this.time, 3 - k);
      return;
    }
    this.inner.step();
    this.stepIndex++;
  }

  advanceToStep(targetStep: number): void {
    while (this.stepIndex < targetStep) this.step();
  }

  updateLive(config: SimConfig): void {
    this.inner.updateLive(config);
  }

  drainSoundEvents(): SoundEvent[] {
    const inner = this.inner.drainSoundEvents().map((e) => ({ ...e, time: e.time + this.introSeconds }));
    const out = this.own.length ? [...this.own, ...inner].sort((a, b) => a.time - b.time) : inner;
    this.own = [];
    return out;
  }

  stats(): SimStats {
    return this.inner.stats();
  }

  /** The arena with a bobbing name tag over every racer (the opening camera move is the director's). */
  drawWorld(ctx: CanvasRenderingContext2D, assets: RenderAssets): void {
    if (this.prelude && this.stepIndex < this.preludeSteps) {
      this.prelude.draw(ctx, this.time, assets);
      return;
    }
    this.inner.drawWorld(ctx, assets);
    const view = this.view();
    const alpha = 1 - clamp01((this.time - this.introSeconds) / TAG_TAIL);
    if (view && alpha > 0) this.drawTags(ctx, view, alpha);
  }

  presentState(): PresentState | null {
    const s = this.inner.presentState?.() ?? null;
    return s ? { ...s, started: s.started && this.stepIndex >= this.introSteps } : null;
  }

  drainEntEvents(): EntEvent[] {
    return (this.inner.drainEntEvents?.() ?? []).map((e) => ({ ...e, t: e.t + this.introSeconds }));
  }

  private view(): CompetitorView | null {
    const v = this.inner as unknown as Partial<CompetitorView>;
    if (typeof v.width !== 'number' || typeof v.height !== 'number' || typeof v.camX !== 'number' || typeof v.camY !== 'number') return null;
    return v as CompetitorView;
  }

  /** bobbing name tags above every racer during the countdown (fade out after GO) */
  private drawTags(ctx: CanvasRenderingContext2D, v: CompetitorView, alpha: number): void {
    const comps = v.competitors ?? [];
    if (alpha <= 0 || comps.length < 2) return;
    // ~2.6% of the arena width: scales with the output resolution and grows with the intro zoom
    const px = v.width * 0.026;
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.font = `bold ${Math.round(px * 100) / 100}px Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let i = 0;
    for (const c of comps) {
      const b = c.bodies.find((q) => q.alive);
      if (!b) continue;
      const x = b.x + v.width / 2 - v.camX;
      // alternate heights so neighbours in the start gate don't cover each other
      const lift = b.boundR + px * (i % 2 ? 2.6 : 1.2) + Math.sin(this.time * 5 + i * 1.3) * px * 0.25;
      const y = b.y + v.height / 2 - v.camY - lift;
      const w = ctx.measureText(c.name).width + px * 0.9;
      const h = px * 1.35;
      ctx.fillStyle = c.color;
      ctx.beginPath();
      ctx.roundRect(x - w / 2, y - h / 2, w, h, h / 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x - px * 0.3, y + h / 2 - px * 0.05);
      ctx.lineTo(x + px * 0.3, y + h / 2 - px * 0.05);
      ctx.lineTo(x, y + h / 2 + px * 0.35);
      ctx.closePath();
      ctx.fill();
      ctx.lineJoin = 'round';
      ctx.lineWidth = px * 0.16;
      ctx.strokeStyle = 'rgba(0,0,0,0.7)';
      ctx.strokeText(c.name, x, y + px * 0.04);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(c.name, x, y + px * 0.04);
      i++;
    }
    ctx.restore();
  }

  hud(): HudData | null {
    // during the prelude no overlay at all (an invisible pick strip also keeps the intro text away)
    if (this.stepIndex < this.preludeSteps) return { pick: { title: '', options: [], count: 3, phase: 0, alpha: 0, t: 0 } };
    if (this.stepIndex < this.introSteps) {
      let k = 0;
      while (k < 2 && this.stepIndex >= this.beatStep(k + 1)) k++;
      const a = this.beatStep(k);
      const b = this.beatStep(k + 1);
      return {
        pick: {
          title: this.title,
          options: this.options,
          count: 3 - k,
          phase: (this.stepIndex - a) / Math.max(1, b - a),
          alpha: 1,
          t: (this.stepIndex - this.preludeSteps) / PHYSICS_HZ,
        },
      };
    }
    const h = this.inner.hud?.() ?? null;
    const since = this.stepIndex - this.introSteps;
    if (since < GO_STEPS) return { ...(h ?? {}), pick: { title: '', options: [], count: 0, phase: since / GO_STEPS, alpha: 1 - since / GO_STEPS, t: since / PHYSICS_HZ } };
    return h;
  }

  result(): SimResult | null {
    const r = this.inner.result?.() ?? null;
    return r ? { ...r, finishTime: r.finishTime + this.introSeconds } : null;
  }

  metrics(): SimMetrics {
    const m = this.inner.metrics!();
    const shift = (t: number) => (t >= 0 ? t + this.introSeconds : t);
    return {
      ...m,
      firstEventTime: shift(m.firstEventTime),
      finishTime: shift(m.finishTime),
      samples: m.samples.map((s) => ({ ...s, t: s.t + this.introSeconds })),
      startTime: this.introSeconds,
    };
  }
}
