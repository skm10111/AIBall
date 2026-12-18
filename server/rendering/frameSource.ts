import fs from 'node:fs';
import { createCanvas, loadImage, type Canvas } from '@napi-rs/canvas';
import { createSimulation } from '../../src/simulations/registry';
import { renderFrame, type FrameTarget } from '../../src/engine/renderer/renderFrame';
import { PHYSICS_HZ } from '../../src/engine/physics/world';
import { outputSize, worldSize, type RenderRequest } from '../../src/types/settings';
import type { RenderAssets, Simulation, SoundEvent, Surface } from '../../src/types/simulation';
import type { PresentationPlan } from '../../src/types/presentation';
import { Presenter, frameCount, planPresentation } from '../../src/engine/presentation/plan';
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
  return planPresentation({ template: req.template, settings: req.settings, aspect: ex.aspect, duration: Math.round(ex.duration * ex.fps) / ex.fps, endAfterResult: ex.endAfterResult }).plan;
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

  /** video time of frame f */
  timeOf(f: number): number {
    return f / this.req.export.fps;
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
    this.advanceTo(f);
    renderFrame(this.ctx, this.sim, this.req.settings, this.target, this.assets, this.view(f));
    return this.canvas.data();
  }

  /** Advance to the end of the video and return all sound events inside it, on the video timeline. */
  finishEvents(): SoundEvent[] {
    this.advanceTo(this.totalFrames);
    return presentSounds(this.events, this.presenter).filter((e) => e.time < this.duration);
  }
}
