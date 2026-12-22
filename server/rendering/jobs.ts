import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { RenderRequest } from '../../src/types/settings';
import { outputDir } from '../config/config';
import { broadcast } from '../events';
import { nextFileName } from './filenames';
import { RenderCancelled, renderVideo, validateRequest } from './renderer';

export type RenderStatus = 'rendering' | 'audio' | 'muxing' | 'done' | 'error' | 'cancelled';

export interface RenderJob {
  id: string;
  template: string;
  status: RenderStatus;
  progress: number;
  frame: number;
  totalFrames: number;
  etaSec: number;
  elapsedSec: number;
  renderFps: number;
  fileName: string;
  filePath: string;
  fileSize: number;
  error: string;
  startedAt: number;
  finishedAt: number;
  width: number;
  height: number;
  fps: number;
  duration: number;
}

let current: RenderJob | null = null;
let controller: AbortController | null = null;
const listeners: Array<(job: RenderJob) => void> = [];

let gate: () => string = () => '';
/** Lets another component (the generation queue) block manual renders; returns a reason or ''. */
export function setRenderGate(fn: () => string): void {
  gate = fn;
}

export function onRenderComplete(fn: (job: RenderJob) => void): void {
  listeners.push(fn);
}

export function currentJob(): RenderJob | null {
  return current;
}

function emit(): void {
  if (current) broadcast('render', current);
}

/**
 * Starts a render. Only one render runs at a time (they are CPU-bound). `filePath` overrides the default output file
 * (Smart Power Grid writes into its own folder); `onEnd` is called once the job is done, failed or cancelled.
 */
export function startRender(req: RenderRequest, opts: { filePath?: string; onEnd?: (job: RenderJob) => void } = {}): RenderJob {
  if (current && ['rendering', 'audio', 'muxing'].includes(current.status)) {
    throw new Error('A video is already rendering. Cancel it or wait for it to finish.');
  }
  const blocked = gate();
  if (blocked) throw new Error(blocked);
  validateRequest(req);
  const dir = outputDir();
  const filePath = opts.filePath ?? path.join(dir, nextFileName(dir, req.template));
  const fileName = path.basename(filePath);
  if (opts.filePath) fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const job: RenderJob = {
    id: crypto.randomBytes(6).toString('hex'),
    template: req.template,
    status: 'rendering',
    progress: 0,
    frame: 0,
    totalFrames: Math.round(req.export.duration * req.export.fps),
    etaSec: -1,
    elapsedSec: 0,
    renderFps: 0,
    fileName,
    filePath,
    fileSize: 0,
    error: '',
    startedAt: Date.now(),
    finishedAt: 0,
    width: 0,
    height: 0,
    fps: req.export.fps,
    duration: 0,
  };
  current = job;
  controller = new AbortController();
  const signal = controller.signal;
  emit();

  void renderVideo(req, filePath, {
    signal,
    onProgress: (p) => {
      if (current !== job) return;
      Object.assign(job, {
        status: p.phase,
        progress: p.progress,
        frame: p.frame,
        totalFrames: p.totalFrames,
        etaSec: p.etaSec,
        elapsedSec: p.elapsedSec,
        renderFps: p.renderFps,
      });
      emit();
    },
  })
    .then((r) => {
      job.status = 'done';
      job.progress = 1;
      job.etaSec = 0;
      job.width = r.width;
      job.height = r.height;
      job.duration = r.duration;
      job.fileSize = fs.statSync(r.file).size;
      job.finishedAt = Date.now();
      job.elapsedSec = (job.finishedAt - job.startedAt) / 1000;
      emit();
      try {
        opts.onEnd?.(job);
      } catch (err) {
        console.error('render end handler failed', err);
      }
      for (const l of listeners) {
        try {
          l(job);
        } catch (e) {
          console.error('render listener failed', e);
        }
      }
    })
    .catch((e: unknown) => {
      job.finishedAt = Date.now();
      if (e instanceof RenderCancelled || signal.aborted) {
        job.status = 'cancelled';
        job.error = '';
      } else {
        job.status = 'error';
        job.error = e instanceof Error ? e.message : String(e);
        console.error('Render failed:', e);
      }
      emit();
      try {
        opts.onEnd?.(job);
      } catch (err) {
        console.error('render end handler failed', err);
      }
    });

  return job;
}

export function cancelRender(id: string): boolean {
  if (!current || current.id !== id || !controller) return false;
  if (!['rendering', 'audio', 'muxing'].includes(current.status)) return false;
  controller.abort();
  return true;
}
