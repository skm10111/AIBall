import fs from 'node:fs';
import { createCanvas, loadImage, type Canvas } from '@napi-rs/canvas';
import { createSimulation } from '../../src/simulations/registry';
import { renderFrame, type FrameTarget } from '../../src/engine/renderer/renderFrame';
import { PHYSICS_HZ } from '../../src/engine/physics/world';
import { outputSize, worldSize, type RenderRequest } from '../../src/types/settings';
import type { RenderAssets, Simulation, SoundEvent, Surface } from '../../src/types/simulation';
import type { PresentationPlan } from '../../src/types/presentation';
import { Presenter, frameCount, hookFrames, planPresentation } from '../../src/engine/presentation/plan';
import { drawOpeningTitle, TITLE_SECONDS } from '../../src/simulations/smart-power-grid/openingTitle';
import { drawHookFlash } from '../../src/simulations/smart-power-grid/hookDirector';
import { isMusic } from '../../src/engine/audio/sounds';
import { presentSounds } from '../../src/engine/presentation/audio';
import { resolveCinema } from '../../src/engine/presentation/profiles';
import type { PresentationView } from '../../src/engine/renderer/renderFrame';
import { assetPath } from '../assets';

export function nodeSurface(w: number, h: number): Surface {
  const canvas = createCanvas(Math.max(1, w), Math.max(1, h));
  return { canvas: canvas as unknown as CanvasImageSource, ctx: canvas.getContext('2d') as unknown as CanvasRenderingContext2D };
}

/** The plan of a request: the one it carries (shared with workers) or a freshly directed one. */
export function requestPlan(req: RenderRequest): PresentationPlan {
  if (req.plan) return req.plan;
  const ex = req.export;
  return planPresentation({
    template: req.template,
    settings: req.settings,
    aspect: ex.aspect,
    duration: Math.round(ex.duration * ex.fps) / ex.fps,
    endAfterResult: ex.endAfterResult,
  }).plan;
}

/**
 * Deterministic frame producer: owns one simulation + one canvas. Every producer built from the same
 * request yields bit-identical frames, which is what allows frames to be rendered in parallel threads.
 * Frame f shows video time f / fps; the presentation plan maps it to a simulation step (slow motion
 * changes only that mapping — the physics always advances in fixed 240 Hz steps).
 */
export class FrameSource {
  readonly sim: Simulation;
  readonly width: number;
  readonly height: number;
  readonly totalFrames: number;
  readonly stepsPerFrame: number;
  readonly duration: number;
  private canvas: Canvas;
  private ctx: CanvasRenderingContext2D;
  private target: FrameTarget;
  private assets: RenderAssets;
  readonly events: SoundEvent[] = [];
  readonly plan: PresentationPlan;
  readonly presenter: Presenter;
  private leaderHighlight: boolean;
  /** frames of the opening hook clip (0 = none): frame f < hookFrames shows the main video at hook.from + f / fps */
  readonly hookFrames: number;
  /** a second copy of the race for the hook clip (created on first use, so the main one starts at step 0) */
  private hookSim: Simulation | null = null;
  private readonly simDuration: number;

  constructor(private req: RenderRequest) {
    const ex = req.export;
    const size = outputSize(ex.aspect, ex.resolution);
    const world = worldSize(ex.aspect);
    this.width = size.width;
    this.height = size.height;
    // the simulation always runs with the full duration (its pacing depends on it); the plan decides the length
    const simDuration = Math.round(ex.duration * ex.fps) / ex.fps;
    this.plan = requestPlan(req);
    this.presenter = new Presenter(this.plan, simDuration);
    this.simDuration = simDuration;
    this.hookFrames = hookFrames(this.plan, ex.fps);
    this.leaderHighlight = resolveCinema(req.settings).leaderHighlight;
    const planned = frameCount(this.plan, ex.fps);
    this.totalFrames = req.cut !== undefined ? Math.min(planned, Math.max(1, Math.round(req.cut * ex.fps))) : planned;
    this.duration = this.totalFrames / ex.fps;
    this.stepsPerFrame = PHYSICS_HZ / ex.fps;
    this.sim = createSimulation(req.template, req.settings, ex.aspect, simDuration);
    this.canvas = createCanvas(this.width, this.height);
    this.ctx = this.canvas.getContext('2d') as unknown as CanvasRenderingContext2D;
    this.target = { width: this.width, height: this.height, worldWidth: world.width, worldHeight: world.height };
    this.assets = { createSurface: nodeSurface, cache: new Map() };
  }

  async loadAssets(): Promise<void> {
    const id = this.req.settings.overlay.watermarkImage;
    if (!id) return;
    const p = assetPath(id);
    if (p) this.assets.watermark = (await loadImage(fs.readFileSync(p))) as unknown as RenderAssets['watermark'];
  }

  /** main-video time of frame f (the hook clip's frames come first) */
  timeOf(f: number): number {
    return Math.max(0, f - this.hookFrames) / this.req.export.fps;
  }

  /** Simulate up to frame `f` (frames must be requested in increasing order) and collect sound events. */
  advanceTo(f: number): void {
    this.sim.advanceToStep(this.presenter.stepAt(this.timeOf(f)));
    for (const e of this.sim.drainSoundEvents()) this.events.push(e);
    this.sim.drainEntEvents?.();
  }

  view(f: number): PresentationView {
    return { presenter: this.presenter, p: this.timeOf(f), leaderHighlight: this.leaderHighlight };
  }

  /** Render frame `f` and return raw RGBA pixels (frames are opaque, so premultiplied = straight RGBA). */
  render(f: number): Buffer {
    if (f < this.hookFrames) this.renderHook(f);
    else {
      this.advanceTo(f);
      renderFrame(this.ctx, this.sim, this.req.settings, this.target, this.assets, this.view(f));
    }
    this.renderTitle(f);
    return this.canvas.data();
  }

  /** the opening title (Smart Power Grid) over the first seconds of the video, whatever is playing there */
  private renderTitle(f: number): void {
    const t = f / this.req.export.fps;
    const title = (this.req.settings.params as { smart?: { title?: string } }).smart?.title;
    if (!title || t >= TITLE_SECONDS) return;
    this.ctx.save();
    this.ctx.setTransform(this.width / this.target.worldWidth, 0, 0, this.height / this.target.worldHeight, 0, 0);
    drawOpeningTitle(this.ctx, this.target.worldWidth, this.target.worldHeight, title, t);
    this.ctx.restore();
  }

  /** a frame of the hook clip: the race at the hook's moment as a clean, spotlit close-up (no text but the dialogue) */
  private renderHook(f: number): void {
    const hook = this.plan.hook!;
    const ex = this.req.export;
    if (!this.hookSim) {
      this.hookSim = createSimulation(this.req.template, this.req.settings, ex.aspect, this.simDuration);
      (this.hookSim as unknown as { setHookShot?: (hero: number) => void }).setHookShot?.(hook.hero);
    }
    const p = hook.from + f / ex.fps;
    this.hookSim.advanceToStep(this.presenter.stepAt(p));
    this.hookSim.drainSoundEvents();
    this.hookSim.drainEntEvents?.();
    renderFrame(this.ctx, this.hookSim, this.req.settings, this.target, this.assets, { presenter: this.presenter, p, leaderHighlight: false, clean: true });
    this.ctx.save();
    this.ctx.setTransform(this.width / this.target.worldWidth, 0, 0, this.height / this.target.worldHeight, 0, 0);
    drawHookFlash(this.ctx, this.target.worldWidth, this.target.worldHeight, hook, f / ex.fps);
    this.ctx.restore();
  }

  /** Advance to the end of the video and return all sound events inside it, on the video timeline. */
  finishEvents(): SoundEvent[] {
    this.advanceTo(this.totalFrames);
    const main = presentSounds(this.events, this.presenter);
    const hook = this.plan.hook;
    if (!hook) return main.filter((e) => e.time < this.duration);
    // the hook clip plays the sounds of its stretch of the video (no music), then a whoosh into the episode
    const lead = this.hookFrames / this.req.export.fps;
    const clip = main.filter((e) => e.time >= hook.from && e.time < hook.from + lead && !isMusic(e)).map((e) => ({ ...e, time: e.time - hook.from }));
    clip.push({ type: 'cue', time: 0, intensity: 0.6, variant: 9 }, { type: 'cue', time: Math.max(0, lead - 0.45), intensity: 0.8, variant: 9 });
    const shifted = main.map((e) => ({ ...e, time: e.time + lead }));
    return [...clip, ...shifted].filter((e) => e.time < this.duration).sort((a, b) => a.time - b.time);
  }
}
