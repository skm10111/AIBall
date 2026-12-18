/// <reference lib="webworker" />
import { createSimulation, simConfig } from '../simulations/registry';
import { renderFrame } from '../engine/renderer/renderFrame';
import { worldSize, type AspectRatio, type TemplateId, type TemplateSettings } from '../types/settings';
import type { RenderAssets, Simulation, SoundEvent, Surface } from '../types/simulation';
import { Presenter, planPresentation } from '../engine/presentation/plan';
import { presentSounds } from '../engine/presentation/audio';
import { resolveCinema } from '../engine/presentation/profiles';
import type { FromWorker, ToWorker } from './protocol';

/**
 * Live preview: physics + rendering run here on an OffscreenCanvas, completely outside React.
 * Uses the same fixed 240 Hz step and the same presentation plan as the exporter (pre-pass + director),
 * so the preview shows the same simulation, slow motion, camera, announcements and video length.
 */
const scope = self as unknown as DedicatedWorkerGlobalScope;

let canvas: OffscreenCanvas | null = null;
let ctx: OffscreenCanvasRenderingContext2D | null = null;
let sim: Simulation | null = null;
let template: TemplateId = 'ball-multiplier';
let settings: TemplateSettings | null = null;
let aspect: AspectRatio = '9:16';
let playing = true;
let last = 0;
let frames = 0;
let fpsT = 0;
let fps = 0;
let lastStats = 0;
let slow = false;
let watermarkId = '';
/** the preview loops at the export duration, so it always shows what the video will contain */
let duration = 60;
/** like the video: restart a few seconds after the winner / result */
let endAfterResult = true;
const MAX_STEPS_PER_FRAME = 40; // never more than ~1/6 s of physics per frame (no spiral of death)
/** presentation of the current run */
let presenter: Presenter | null = null;
/** video clock of the preview (s) */
let clock = 0;
/** the audio director's own cues, posted when the clock passes them */
let cues: SoundEvent[] = [];
let cueIdx = 0;
let cinemaKey = '';

const assets: RenderAssets = {
  createSurface: (w: number, h: number): Surface => {
    const c = new OffscreenCanvas(Math.max(1, w), Math.max(1, h));
    return { canvas: c, ctx: c.getContext('2d') as unknown as CanvasRenderingContext2D };
  },
  cache: new Map(),
};

const post = (m: FromWorker) => scope.postMessage(m);

function rebuild(): void {
  if (!settings) return;
  try {
    // one headless pre-pass directs the presentation (same code as the exporter), then the real run
    presenter = new Presenter(planPresentation({ template, settings, aspect, duration, endAfterResult }).plan, duration);
    cues = presentSounds([], presenter);
    cueIdx = 0;
    cinemaKey = JSON.stringify(settings.cinema ?? null);
    sim = createSimulation(template, settings, aspect, duration);
    clock = 0;
  } catch (e) {
    post({ type: 'error', message: (e as Error).message });
  }
}

async function loadWatermark(id: string): Promise<void> {
  watermarkId = id;
  if (!id) {
    assets.watermark = undefined;
    return;
  }
  try {
    const res = await fetch(`/api/assets/${encodeURIComponent(id)}`);
    const bmp = await createImageBitmap(await res.blob());
    if (watermarkId === id) assets.watermark = bmp;
  } catch {
    assets.watermark = undefined;
  }
}

function frame(now: number): void {
  schedule();
  if (!ctx || !canvas || !sim || !settings) return;
  const dt = last ? (now - last) / 1000 : 0;
  last = now;
  if (playing && presenter) {
    const before = clock;
    clock += Math.min(dt, 0.25);
    const target = presenter.stepAt(clock);
    slow = target - sim.stepIndex > MAX_STEPS_PER_FRAME;
    if (slow) {
      // the machine can't keep up: hold the video clock at what was simulated
      sim.advanceToStep(sim.stepIndex + MAX_STEPS_PER_FRAME);
      clock = Math.max(before, presenter.presAt(sim.time));
    } else sim.advanceToStep(target);
    sim.drainEntEvents?.();
    const ev = sim.drainSoundEvents();
    while (cueIdx < cues.length && cues[cueIdx].time <= clock) ev.push(cues[cueIdx++]);
    if (ev.length) post({ type: 'sounds', events: ev });
    if (clock >= presenter.plan.finalDuration) rebuild();
  }
  const w = worldSize(aspect);
  const view = presenter && sim ? { presenter, p: clock, leaderHighlight: resolveCinema(settings).leaderHighlight } : undefined;
  renderFrame(ctx as unknown as CanvasRenderingContext2D, sim!, settings, { width: canvas.width, height: canvas.height, worldWidth: w.width, worldHeight: w.height }, assets, view);

  frames++;
  if (now - fpsT >= 1000) {
    fps = (frames * 1000) / (now - fpsT);
    frames = 0;
    fpsT = now;
  }
  if (now - lastStats > 200) {
    lastStats = now;
    const s = sim.stats();
    post({ type: 'stats', stats: { time: sim.time, balls: s.balls, counterLabel: s.counterLabel, counterValue: s.counterValue, fps, slow } });
  }
}

function schedule(): void {
  if (typeof scope.requestAnimationFrame === 'function') scope.requestAnimationFrame(frame);
  else setTimeout(() => frame(performance.now()), 16);
}

scope.onmessage = (e: MessageEvent<ToWorker>) => {
  const m = e.data;
  switch (m.type) {
    case 'init':
      canvas = m.canvas;
      canvas.width = Math.max(1, m.width);
      canvas.height = Math.max(1, m.height);
      ctx = canvas.getContext('2d');
      template = m.template;
      settings = m.settings;
      aspect = m.aspect;
      playing = m.playing;
      duration = m.duration;
      endAfterResult = m.endAfterResult !== false;
      rebuild();
      void loadWatermark(m.settings.overlay.watermarkImage);
      schedule();
      break;
    case 'update': {
      const needRestart =
        m.restart || m.template !== template || m.aspect !== aspect || m.duration !== duration || !sim || JSON.stringify(m.settings.cinema ?? null) !== cinemaKey || (m.endAfterResult !== false) !== endAfterResult;
      template = m.template;
      settings = m.settings;
      aspect = m.aspect;
      duration = m.duration;
      endAfterResult = m.endAfterResult !== false;
      if (needRestart) rebuild();
      else sim!.updateLive(simConfig(m.settings, m.aspect, duration));
      if (m.settings.overlay.watermarkImage !== watermarkId) void loadWatermark(m.settings.overlay.watermarkImage);
      break;
    }
    case 'resize':
      if (canvas) {
        canvas.width = Math.max(1, m.width);
        canvas.height = Math.max(1, m.height);
      }
      break;
    case 'play':
      playing = m.playing;
      last = 0;
      break;
    case 'restart':
      rebuild();
      break;
  }
};
