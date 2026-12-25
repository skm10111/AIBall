/**
 * Pure races (story mode off): one button simulates several races, takes the most exciting one and renders it.
 * No script, no dialogue, no approval steps. It never writes to the story's universe or its draft: no episode number,
 * no statistics, no memories, no cliffhangers. The only thing kept is a list of the finished videos (data/smart/races.json),
 * for the page, for Drive uploads and so that the opening clip does not show the same kind of moment every time.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { episodeExport, episodeSettings, PURE_RACE_SECONDS } from '../../src/smart/engine/render';
import { buildPureSpec } from '../../src/smart/engine/spec';
import type { EpisodeRecord, SmartEpisodeSpec, SmartSettings } from '../../src/smart/types';
import { HOOK_MEMORY } from '../../src/simulations/smart-power-grid/hookDirector';
import type { RenderRequest } from '../../src/types/settings';
import type { UploadJob } from '../google-drive/uploads';
import { FileLock, readJson, writeJsonAtomic } from '../generation/jsonStore';
import type { RenderJob } from '../rendering/jobs';
import type { SimulatedEpisode } from './simulate';
import { SmartError, videoProblem, type SmartDeps } from './service';

export const RACE_FOLDER = 'power-quest-races';
export const RACE_FILE_RE = /^power-quest-race-\d{4}-\d{2}-\d{2}-\d{6}\.mp4$/;
const KEEP_IN_LIST = 100;

export interface RaceVideo {
  id: string;
  createdAt: number;
  file: string;
  seconds: number;
  bytes: number;
  winners: string[];
  hookType: string;
  drive: EpisodeRecord['drive'];
}

export interface RaceJob {
  id: string;
  stage: 'simulating' | 'rendering' | 'failed';
  jobId: string;
  error: string;
  file: string;
  seed: number;
  /** everything the render needs, frozen after the simulation (a retry makes the same video) */
  spec: SmartEpisodeSpec | null;
  aspect: SmartSettings['aspect'];
  seconds: number;
  winners: string[];
  hookType: string;
}

interface RaceData {
  current: RaceJob | null;
  videos: RaceVideo[];
}

const pad = (n: number) => String(n).padStart(2, '0');

export function raceFileName(d: Date): string {
  return `power-quest-race-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.mp4`;
}

/** the drama score, minus a lot for a race outside the wanted lengths (about 40 s of racing, 5–8 s of calculation) */
export function raceScore(r: SimulatedEpisode): number {
  const t = r.timing;
  const off = t ? Math.max(0, 36 - t.race, t.race - 43) + Math.max(0, 5 - t.calc, t.calc - 8) * 4 : 0;
  return (r.drama ?? 0) - off * 25;
}

export class RaceService {
  readonly file: string;
  private lock: FileLock;
  /** the race this process works on: after a restart an unfinished one can only be retried */
  private live = '';

  constructor(private deps: SmartDeps) {
    this.file = path.join(deps.store.dir, 'races.json');
    this.lock = new FileLock(path.join(deps.store.dir, 'races.lock'));
  }

  dir(): string {
    return path.join(this.deps.outputDir(), RACE_FOLDER);
  }

  private read(): RaceData {
    return readJson<RaceData>(
      this.file,
      () => ({ current: null, videos: [] }),
      (v): v is RaceData => !!v && Array.isArray((v as RaceData).videos),
    );
  }

  private update<R>(fn: (d: RaceData) => R): R {
    const r = this.lock.run(() => {
      const d = this.read();
      const out = fn(d);
      writeJsonAtomic(this.file, d);
      return out;
    });
    this.deps.notify?.('smart', { at: Date.now() });
    return r;
  }

  state() {
    const d = this.read();
    let current = d.current;
    if (current && current.stage !== 'failed' && current.id !== this.live) current = { ...current, stage: 'failed', error: 'The app was closed before the video was finished.' };
    const videos = d.videos.map((v) => {
      const exists = fs.existsSync(path.join(this.dir(), v.file));
      const lost = v.drive.status === 'uploading' && !this.deps.uploads.get(v.drive.jobId);
      return { ...v, exists, drive: lost ? { ...v.drive, status: 'error' as const, error: 'Upload interrupted. Retry.' } : v.drive };
    });
    return {
      current: current && { id: current.id, stage: current.stage, jobId: current.jobId, error: current.error, file: current.file, canRetry: !!current.spec },
      videos,
      driveConnected: this.deps.driveConnected(),
    };
  }

  /** simulates, picks the most exciting race and starts its render; returns at once, the page follows the progress */
  start(): { done: Promise<void> } {
    if (this.live) throw new SmartError('A race video is already being made.');
    // (read only: the picture format and the opening title are shared with the episodes)
    const { aspect, format } = this.deps.store.read().settings;
    const job: RaceJob = {
      id: crypto.randomBytes(6).toString('hex'),
      stage: 'simulating',
      jobId: '',
      error: '',
      file: '',
      seed: crypto.randomBytes(4).readUInt32LE(0) % 1_000_000,
      spec: null,
      aspect,
      seconds: 0,
      winners: [],
      hookType: '',
    };
    this.live = job.id;
    try {
      this.update((d) => void (d.current = job));
    } catch (e) {
      this.live = '';
      throw e;
    }
    return { done: this.make(job, format).catch((e: unknown) => this.fail(job.id, (e as Error).message)) };
  }

  private async make(job: RaceJob, format: SmartSettings['format']): Promise<void> {
    const recent = this.read()
      .videos.map((v) => v.hookType)
      .filter(Boolean)
      .slice(0, HOOK_MEMORY);
    const spec = buildPureSpec(recent, format);
    const tries = Math.max(1, this.deps.raceChoices ?? 1);
    const seeds = Array.from({ length: tries }, (_, k) => (job.seed + k * 104_729) % 1_000_000);
    let best: { seed: number; race: SimulatedEpisode } | null = null;
    let problem: unknown = null;
    // a few at a time, so the computer stays usable
    for (let i = 0; i < tries; i += 3) {
      const part = seeds.slice(i, i + 3);
      const res = await Promise.allSettled(part.map((s) => this.deps.simulate(spec, s, job.aspect, PURE_RACE_SECONDS)));
      if (this.live !== job.id) return;
      res.forEach((r, k) => {
        if (r.status === 'rejected') problem = r.reason;
        else if (!best || raceScore(r.value) > raceScore(best.race)) best = { seed: part[k], race: r.value };
      });
    }
    if (!best) throw problem ?? new Error('No race could be simulated.');
    const { seed, race } = best as { seed: number; race: SimulatedEpisode };
    Object.assign(job, { spec, seed, seconds: race.videoSeconds, winners: race.outcome.winners, hookType: race.hook?.type ?? '' });
    this.render(job);
  }

  request(job: Pick<RaceJob, 'spec' | 'seed' | 'aspect'>): RenderRequest {
    return { template: 'power-quest', settings: episodeSettings(job.spec!, job.seed), export: episodeExport(job.aspect, PURE_RACE_SECONDS) };
  }

  private render(job: RaceJob): void {
    fs.mkdirSync(this.dir(), { recursive: true });
    job.file = raceFileName(this.deps.now?.() ?? new Date());
    // (saved first: if another video is rendering right now, this race can still be retried)
    this.update((d) => void (d.current = job));
    const r = this.deps.startRender(this.request(job), { filePath: path.join(this.dir(), job.file), onEnd: (j) => this.onEnd(job, j) });
    Object.assign(job, { stage: 'rendering', jobId: r.id, error: '' });
    this.update((d) => void (d.current = job));
  }

  private onEnd(job: RaceJob, r: RenderJob): void {
    if (this.live !== job.id) return;
    const file = path.join(this.dir(), job.file);
    if (r.status !== 'done') return this.fail(job.id, r.status === 'cancelled' ? 'Cancelled.' : r.error || 'Render failed.');
    let bad = '';
    try {
      bad = videoProblem(this.deps.probe, file, job.seconds);
    } catch (e) {
      bad = `Could not inspect the video: ${(e as Error).message}`;
    }
    if (bad) return this.fail(job.id, bad);
    this.live = '';
    this.update((d) => {
      d.current = null;
      d.videos.unshift({
        id: job.id,
        createdAt: Date.now(),
        file: job.file,
        seconds: job.seconds,
        bytes: fs.statSync(file).size,
        winners: job.winners,
        hookType: job.hookType,
        drive: { status: '', jobId: '', fileId: '', link: '', error: '' },
      });
      d.videos = d.videos.slice(0, KEEP_IN_LIST);
    });
  }

  private fail(id: string, error: string): void {
    if (this.live === id) this.live = '';
    this.update((d) => {
      if (d.current?.id === id) Object.assign(d.current, { stage: 'failed', error });
    });
  }

  cancel(): void {
    const c = this.read().current;
    if (!c || c.id !== this.live) throw new SmartError('No race video is being made.');
    if (c.stage === 'rendering') this.deps.cancelRender(c.jobId);
    else this.fail(c.id, 'Cancelled.');
  }

  /** renders the same race again after a failed or cancelled render */
  retry(): void {
    const c = this.read().current;
    if (this.live) throw new SmartError('A race video is already being made.');
    if (!c?.spec) throw new SmartError('There is no race to retry. Make a new one.');
    this.live = c.id;
    try {
      this.render(c);
    } catch (e) {
      this.live = '';
      throw e;
    }
  }

  /** the local file of a finished video (null = gone) */
  videoFile(id: string): string | null {
    const v = this.read().videos.find((x) => x.id === id);
    if (!v || !RACE_FILE_RE.test(v.file)) return null;
    const file = path.join(path.resolve(this.dir()), v.file);
    return fs.existsSync(file) ? file : null;
  }

  upload(id: string): RaceVideo {
    if (!this.deps.driveConnected()) throw new SmartError('Google Drive is not connected. Connect it in Settings first.', 401);
    const file = this.videoFile(id);
    if (!file) throw new SmartError('The local video is gone.', 404);
    const v = this.read().videos.find((x) => x.id === id)!;
    if (v.drive.status === 'done' || (v.drive.status === 'uploading' && this.deps.uploads.get(v.drive.jobId)?.status === 'uploading')) return v;
    const job = this.deps.uploads.start(file);
    return this.update((d) => {
      const x = d.videos.find((q) => q.id === id)!;
      x.drive = driveOf(job);
      return x;
    });
  }

  /** copies finished / failed uploads into the list */
  onUpload(job: UploadJob): void {
    if (job.status === 'uploading' || !this.read().videos.some((v) => v.drive.jobId === job.id)) return;
    this.update((d) => {
      const v = d.videos.find((x) => x.drive.jobId === job.id);
      if (v) v.drive = driveOf(job);
    });
  }
}

function driveOf(job: UploadJob): EpisodeRecord['drive'] {
  const status = job.status === 'done' ? 'done' : job.status === 'uploading' ? 'uploading' : 'error';
  return { status, jobId: job.id, fileId: job.driveFileId, link: job.link, error: status === 'error' ? job.error || 'Upload cancelled.' : '' };
}
