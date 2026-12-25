import crypto from 'node:crypto';
import fs from 'node:fs';
import { Rng } from '../../src/utils/random';
import type { GenerationRecord, PreflightReport, QueueProgress } from '../../src/types/generation';
import type { RenderRequest } from '../../src/types/settings';
import { RenderCancelled, renderVideo } from '../rendering/renderer';
import { BEHAVIOUR_DUPLICATE, cosine } from './fingerprint';
import { PlanningContext, pickForSlot, type Candidate } from './planner';
import { outputPathsFor, writeMetadata, writeThumbnail } from './output';
import { runPreflight } from './preflight';
import { appendLog, type GenerationStore } from './store';

export interface UploadHandle {
  id: string;
  status: 'uploading' | 'done' | 'error' | 'cancelled';
  link: string;
  driveFileId: string;
  error: string;
}

export interface QueueDeps {
  outputRoot: () => string;
  /** starts a Drive upload, or returns null when Drive is not connected */
  startUpload?: (file: string) => UploadHandle | null;
  uploadStatus?: (jobId: string) => UploadHandle | undefined;
  /** true while a manual (Studio) render is running */
  renderBusy?: () => boolean;
  onChange?: (event: 'queue' | 'record', data: unknown) => void;
  workers?: number;
  /** test hook: replaces the preflight */
  preflight?: typeof runPreflight;
}

/**
 * The persistent render queue. Runs only when you press Start / Resume (or the CLI runs it) — there is no
 * scheduler. One video at a time: claim → preflight (regenerate on failure, bounded) → render →
 * thumbnail + metadata → optional Drive upload. State survives restarts (render-queue.json + history).
 */
export class QueueRunner {
  private running = false;
  private controller: AbortController | null = null;
  private stopAfterCurrent = false;
  private loopPromise: Promise<void> | null = null;
  readonly progress: QueueProgress = { running: false, paused: false, currentId: '', phase: '', progress: 0, etaSec: -1, queueEtaSec: -1, remaining: 0 };
  /** render seconds per second of video (running estimate for the queue ETA) */
  private renderRatio = 0;

  constructor(
    private store: GenerationStore,
    private deps: QueueDeps,
  ) {
    const stats = store.read('stats').templates;
    let sec = 0;
    let n = 0;
    for (const t of Object.values(stats)) {
      if (t && t.rendered) {
        sec += t.renderSecSum;
        n += t.rendered;
      }
    }
    if (n) this.renderRatio = sec / n / 45;
  }

  get isRunning(): boolean {
    return this.running;
  }

  private emit(): void {
    const q = this.store.read('queue');
    this.progress.paused = q.paused;
    this.progress.remaining = q.items.length + (this.progress.currentId ? 1 : 0);
    const recs = this.store.records();
    const secs = q.items.reduce((a, id) => a + (recs.find((r) => r.id === id)?.export.duration ?? 45), 0);
    this.progress.queueEtaSec = this.renderRatio > 0 ? Math.round(secs * this.renderRatio + Math.max(0, this.progress.etaSec)) : -1;
    this.deps.onChange?.('queue', { ...this.progress });
  }

  private recordChanged(r: GenerationRecord | undefined): void {
    if (r) this.deps.onChange?.('record', r);
  }

  /** Starts processing (no-op when already running). Clears the paused flag. */
  start(): boolean {
    this.store.transact(['queue'], (s) => {
      s.queue!.paused = false;
    });
    this.stopAfterCurrent = false;
    if (this.running) {
      this.emit();
      return false;
    }
    this.running = true;
    this.progress.running = true;
    this.loopPromise = this.loop().finally(() => {
      this.running = false;
      this.progress.running = false;
      this.progress.currentId = '';
      this.progress.phase = '';
      this.emit();
    });
    return true;
  }

  /** Pause: the current video finishes, then the queue stops. */
  pause(): void {
    this.store.transact(['queue'], (s) => {
      s.queue!.paused = true;
    });
    this.stopAfterCurrent = true;
    this.emit();
  }

  /** Stops the current video (it returns to 'cancelled'; retry puts it back). */
  cancelCurrent(): boolean {
    if (!this.controller) return false;
    this.controller.abort();
    return true;
  }

  /** Resolves when the loop has drained (for the CLI and tests). */
  async idle(): Promise<void> {
    await this.loopPromise;
  }

  private claimNext(): GenerationRecord | null {
    return this.store.transact(['history', 'queue'], (s) => {
      if (s.queue!.paused) return null;
      while (s.queue!.items.length) {
        const id = s.queue!.items.shift()!;
        const r = s.history!.records.find((x) => x.id === id);
        if (!r || r.status !== 'queued') continue;
        r.status = 'validating';
        r.owner = process.pid;
        r.updatedAt = new Date().toISOString();
        appendLog(r, 'Started');
        return structuredClone(r);
      }
      return null;
    });
  }

  private async loop(): Promise<void> {
    for (;;) {
      if (this.stopAfterCurrent) return;
      if (this.deps.renderBusy?.()) return;
      const r = this.claimNext();
      if (!r) return;
      this.progress.currentId = r.id;
      this.progress.progress = 0;
      this.progress.etaSec = -1;
      this.emit();
      try {
        await this.process(r);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        this.recordChanged(this.store.updateRecord(r.id, { status: 'failed', error: msg, owner: 0 }, `Failed: ${msg}`));
        this.store.bumpStats(r.template, { failed: 1 });
      }
      this.controller = null;
      this.progress.currentId = '';
    }
  }

  private behaviourDuplicate(r: GenerationRecord, p: PreflightReport): GenerationRecord | null {
    for (const o of this.store.records()) {
      if (o.id === r.id || o.template !== r.template || !o.preflight || !['rendered', 'uploaded', 'rendering', 'validating', 'queued'].includes(o.status)) continue;
      if (cosine(o.preflight.behaviour, p.behaviour) >= BEHAVIOUR_DUPLICATE) return o;
    }
    return null;
  }

  /** New concept for the same slot and template after a failed preflight. */
  private replacement(r: GenerationRecord, attempt: number): Candidate | null {
    const cfg = this.store.config();
    const ctx = new PlanningContext(this.store.records(), cfg, new Set([r.id]));
    const rng = new Rng((r.seed * 7919 + attempt * 104729) >>> 0 || 1);
    return pickForSlot(r.date, r.slot, rng, ctx, { template: r.template, minNovelty: cfg.minNovelty }).candidate;
  }

  private async process(start: GenerationRecord): Promise<void> {
    const cfg = this.store.config();
    let r = start;
    this.controller = new AbortController();
    const signal = this.controller.signal;
    const preflight = this.deps.preflight ?? runPreflight;

    // ---- validate (preflight), regenerate on failure ----------------------------------------------------
    let report: PreflightReport | null = null;
    for (let attempt = 0; attempt <= cfg.maxRetries; attempt++) {
      this.progress.phase = 'validating';
      this.emit();
      let p: PreflightReport;
      try {
        p = await preflight(r.template, r.settings, r.export, signal);
      } catch (e) {
        if (signal.aborted) return this.cancelled(r);
        throw e;
      }
      if (signal.aborted) return this.cancelled(r);
      // entertainment minimum (never lowered silently: a weak concept is regenerated, not accepted)
      const minScore = cfg.minEntertainmentScore ?? 0;
      if (p.ok && p.entertainment && minScore > 0 && p.entertainment.score < minScore) {
        const e = p.entertainment;
        const weakest = (Object.entries(e.breakdown) as Array<[keyof typeof e.breakdown, number]>)
          .filter(([d]) => !e.skipped.includes(d))
          .sort((x, y) => x[1] - y[1])
          .slice(0, 2)
          .map(([d, v]) => `${d} ${v} (${e.explain[d]})`);
        p = { ...p, ok: false, reasons: [`Entertainment score ${e.score} is below the minimum ${minScore} — weakest: ${weakest.join('; ')}`] };
      }
      const dup = p.ok ? this.behaviourDuplicate(r, p) : null;
      if (dup) p = { ...p, ok: false, reasons: [`Behaves like video #${dup.number}`] };
      this.recordChanged(
        this.store.updateRecord(
          r.id,
          { preflight: p, attempts: attempt + 1 },
          p.ok ? `Preflight passed (quality ${p.quality}${p.entertainment ? `, entertainment ${p.entertainment.score}` : ''})` : `Preflight failed: ${p.reasons.join('; ')}`,
        ),
      );
      if (p.ok) {
        report = p;
        break;
      }
      if (attempt === cfg.maxRetries) break;
      const c = this.replacement(r, attempt + 1);
      if (!c) break;
      const updated = this.store.updateRecord(
        r.id,
        {
          conceptName: c.conceptName,
          hook: c.hook,
          theme: c.theme,
          seed: c.seed,
          settings: c.settings,
          export: c.export,
          structure: c.structure,
          exactHash: c.exactHash,
          structuralFingerprint: c.structuralFingerprint,
          novelty: c.novelty,
        },
        `Regenerated after failed preflight: ${c.conceptName} (novelty ${c.novelty.score})`,
      );
      if (updated) r = structuredClone(updated);
    }
    if (!report) {
      const reasons = this.store.record(r.id)?.preflight?.reasons.join('; ') || 'no valid concept found';
      this.recordChanged(this.store.updateRecord(r.id, { status: 'failed', owner: 0, error: `Preflight failed: ${reasons}` }, 'Gave up after the maximum number of attempts'));
      this.store.bumpStats(r.template, { failed: 1 });
      return;
    }

    // ---- render ----------------------------------------------------------------------------------------
    const paths = outputPathsFor(this.deps.outputRoot(), r);
    this.recordChanged(this.store.updateRecord(r.id, { status: 'rendering' }, `Rendering ${paths.video}`));
    this.progress.phase = 'rendering';
    this.emit();
    // generated videos never carry a title (also for records planned before that rule)
    const settings = { ...r.settings, overlay: { ...r.settings.overlay, title: '', subtitle: '' } };
    const req: RenderRequest = { template: r.template, settings, export: r.export };
    const t0 = Date.now();
    let lastEmit = 0;
    let result;
    try {
      result = await renderVideo(req, paths.video, {
        signal,
        workers: this.deps.workers,
        onProgress: (p) => {
          this.progress.phase = p.phase;
          this.progress.progress = p.progress;
          this.progress.etaSec = p.etaSec;
          const now = Date.now();
          if (now - lastEmit > 400) {
            lastEmit = now;
            this.emit();
          }
        },
      });
    } catch (e) {
      if (e instanceof RenderCancelled || signal.aborted) return this.cancelled(r);
      throw e;
    }
    const renderSec = (Date.now() - t0) / 1000;
    this.renderRatio = this.renderRatio ? this.renderRatio * 0.7 + (renderSec / r.export.duration) * 0.3 : renderSec / r.export.duration;
    const output = {
      video: paths.video,
      metadata: paths.metadata,
      thumbnail: paths.thumbnail,
      size: fs.statSync(paths.video).size,
      duration: result.duration,
      width: result.width,
      height: result.height,
      renderSec: Math.round(renderSec * 10) / 10,
    };
    let done = this.store.updateRecord(
      r.id,
      { status: 'rendered', owner: 0, output, result: { winner: report.winner, summary: report.summary }, error: '' },
      `Rendered in ${output.renderSec} s`,
    )!;
    try {
      await writeThumbnail(paths.thumbnail, done, result.plan);
    } catch (e) {
      done = this.store.updateRecord(r.id, {}, `Thumbnail failed: ${(e as Error).message}`) ?? done;
    }
    writeMetadata(paths.metadata, done, result.plan);
    this.store.bumpStats(r.template, { rendered: 1, renderSecSum: renderSec });
    this.recordChanged(done);

    // ---- optional upload (does not block the next render) ---------------------------------------------
    if (cfg.autoUpload && this.deps.startUpload) this.upload(done);
  }

  /** Starts a Drive upload for a rendered record and tracks it into the history. */
  upload(r: GenerationRecord): void {
    if (!r.output || !this.deps.startUpload) return;
    let h: UploadHandle | null;
    try {
      h = this.deps.startUpload(r.output.video);
    } catch (e) {
      this.recordChanged(
        this.store.updateRecord(
          r.id,
          { upload: { status: 'error', jobId: '', driveFileId: '', link: '', error: (e as Error).message } },
          `Upload failed to start: ${(e as Error).message}`,
        ),
      );
      return;
    }
    if (!h) {
      this.recordChanged(
        this.store.updateRecord(
          r.id,
          { upload: { status: 'error', jobId: '', driveFileId: '', link: '', error: 'Google Drive is not connected' } },
          'Upload skipped: Google Drive is not connected',
        ),
      );
      return;
    }
    const jobId = h.id;
    this.recordChanged(this.store.updateRecord(r.id, { upload: { status: 'uploading', jobId, driveFileId: '', link: '', error: '' } }, 'Uploading to Google Drive'));
    const poll = setInterval(() => {
      const j = this.deps.uploadStatus?.(jobId);
      if (!j || j.status === 'uploading') return;
      clearInterval(poll);
      const upload = { status: j.status, jobId, driveFileId: j.driveFileId, link: j.link, error: j.error };
      // the local video is kept whatever happens
      this.recordChanged(
        this.store.updateRecord(
          r.id,
          j.status === 'done' ? { upload, status: 'uploaded' } : { upload },
          j.status === 'done' ? 'Uploaded to Google Drive' : `Upload ${j.status}: ${j.error}`,
        ),
      );
      if (j.status === 'done') this.store.bumpStats(r.template, { uploaded: 1 });
    }, 1000);
    poll.unref?.();
  }

  private cancelled(r: GenerationRecord): void {
    this.recordChanged(this.store.updateRecord(r.id, { status: 'cancelled', owner: 0 }, 'Cancelled'));
  }
}

export function randomSeed(): number {
  return crypto.randomBytes(4).readUInt32LE(0);
}
