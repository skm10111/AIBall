import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { Worker } from 'node:worker_threads';
import { mixStereo, encodeWavStereo, AUDIO_SAMPLE_RATE } from '../../src/engine/audio/mixer';
import { outputSize, TEMPLATE_IDS, type RenderRequest } from '../../src/types/settings';
import type { SoundEvent } from '../../src/types/simulation';
import { requireFfmpeg, runFfmpeg } from '../ffmpeg/ffmpeg';
import { TMP_DIR } from '../config/config';
import { assetPath } from '../assets';
import { FrameSource, requestPlan } from './frameSource';
import { frameWorkerScript } from './workerBundle';
import { frameCount } from '../../src/engine/presentation/plan';
import type { PresentationPlan } from '../../src/types/presentation';

export interface RenderProgress {
  phase: 'rendering' | 'audio' | 'muxing';
  frame: number;
  totalFrames: number;
  /** 0..1 overall */
  progress: number;
  elapsedSec: number;
  etaSec: number;
  renderFps: number;
}

export interface RenderOptions {
  onProgress?: (p: RenderProgress) => void;
  signal?: AbortSignal;
  /** parallel render threads (default: CPU cores − 1, max 6); 1 = render in this thread */
  workers?: number;
}

export interface RenderResult {
  file: string;
  frames: number;
  duration: number;
  width: number;
  height: number;
  fps: number;
  soundEvents: number;
  /** the presentation plan used (sidecar metadata) */
  plan: PresentationPlan;
  /** first sound event time — used by the audio-sync test */
  firstSoundTime: number | null;
}

const QUALITY: Record<string, { crf: number; preset: string; audioBitrate: string }> = {
  standard: { crf: 23, preset: 'veryfast', audioBitrate: '160k' },
  high: { crf: 18, preset: 'fast', audioBitrate: '192k' },
  maximum: { crf: 14, preset: 'slow', audioBitrate: '256k' },
};

export class RenderCancelled extends Error {
  constructor() {
    super('Rendering cancelled');
  }
}

export function validateRequest(req: RenderRequest): void {
  if (!req || !TEMPLATE_IDS.includes(req.template)) throw new Error('Unknown template');
  const e = req.export;
  if (![30, 60].includes(e.fps)) throw new Error('FPS must be 30 or 60');
  if (![720, 1080, 1440, 2160].includes(e.resolution)) throw new Error('Unsupported resolution');
  if (!['9:16', '16:9', '1:1'].includes(e.aspect)) throw new Error('Unsupported aspect ratio');
  if (!(e.duration > 0 && e.duration <= 600)) throw new Error('Duration must be between 1 and 600 seconds');
  if (!req.settings?.params || !req.settings.appearance || !req.settings.overlay || !req.settings.audio) throw new Error('Incomplete settings');
}

export function defaultWorkerCount(): number {
  const env = Number(process.env.RENDER_THREADS);
  if (env >= 1) return Math.min(16, Math.floor(env));
  return Math.max(1, Math.min(6, os.availableParallelism() - 1));
}

/** Produces frames 0..N-1 in order, plus the sound events of the whole video. */
interface FrameProducer {
  next(f: number): Promise<Uint8Array>;
  events(): Promise<SoundEvent[]>;
  dispose(): Promise<void>;
}

class InProcessProducer implements FrameProducer {
  constructor(private src: FrameSource) {}
  async next(f: number): Promise<Uint8Array> {
    return this.src.render(f);
  }
  async events(): Promise<SoundEvent[]> {
    return this.src.finishEvents();
  }
  async dispose(): Promise<void> {}
}

const CREDITS_PER_WORKER = 2;

/**
 * Parallel rendering: every worker runs its own identical deterministic simulation and renders every
 * n-th frame. Frames are reassembled in order here; credits bound the memory used by buffered frames.
 */
class WorkerPoolProducer implements FrameProducer {
  private workers: Worker[] = [];
  private ready = new Map<number, Uint8Array>();
  private waiting = new Map<number, { resolve: (d: Uint8Array) => void; reject: (e: Error) => void }>();
  private failure: Error | null = null;
  private disposed = false;
  private eventsPromise: Promise<SoundEvent[]>;

  constructor(req: RenderRequest, count: number, script: string) {
    let resolveEvents!: (e: SoundEvent[]) => void;
    let rejectEvents!: (e: Error) => void;
    this.eventsPromise = new Promise((res, rej) => {
      resolveEvents = res;
      rejectEvents = rej;
    });
    this.eventsPromise.catch(() => undefined);
    for (let i = 0; i < count; i++) {
      const w = new Worker(script, { execArgv: [], workerData: { req, index: i, count, collectEvents: i === 0 } });
      w.on('message', (m: { type: string; index?: number; data?: ArrayBuffer; events?: SoundEvent[]; message?: string }) => {
        if (m.type === 'frame') {
          const data = new Uint8Array(m.data!);
          const wt = this.waiting.get(m.index!);
          if (wt) {
            this.waiting.delete(m.index!);
            wt.resolve(data);
          } else this.ready.set(m.index!, data);
        } else if (m.type === 'done') {
          if (i === 0) resolveEvents(m.events ?? []);
        } else if (m.type === 'error') {
          this.fail(new Error(`Render worker failed: ${m.message}`));
          rejectEvents(this.failure!);
        }
      });
      w.on('error', (e) => {
        this.fail(e);
        rejectEvents(e);
      });
      w.on('exit', (code) => {
        if (code !== 0 && !this.disposed) {
          const e = new Error(`Render worker ${i} exited with code ${code}`);
          this.fail(e);
          rejectEvents(e);
        }
      });
      w.postMessage({ type: 'credit', n: CREDITS_PER_WORKER });
      this.workers.push(w);
    }
  }

  private fail(e: Error): void {
    if (this.failure) return;
    this.failure = e;
    for (const w of this.waiting.values()) w.reject(e);
    this.waiting.clear();
  }

  next(f: number): Promise<Uint8Array> {
    if (this.failure) return Promise.reject(this.failure);
    // the frame we hand out frees a buffer slot in the worker that produced it
    const grant = () => this.workers[f % this.workers.length].postMessage({ type: 'credit', n: 1 });
    const have = this.ready.get(f);
    if (have) {
      this.ready.delete(f);
      grant();
      return Promise.resolve(have);
    }
    return new Promise((resolve, reject) => {
      this.waiting.set(f, {
        resolve: (d) => {
          grant();
          resolve(d);
        },
        reject,
      });
    });
  }

  events(): Promise<SoundEvent[]> {
    return this.eventsPromise;
  }

  async dispose(): Promise<void> {
    this.disposed = true;
    this.fail(new RenderCancelled());
    await Promise.all(this.workers.map((w) => w.terminate()));
    this.ready.clear();
  }
}

/** Writes a buffer to a stream, waiting for 'drain' when the pipe is full (backpressure). */
function writeChunk(stream: NodeJS.WritableStream, buf: Uint8Array): Promise<void> {
  return new Promise((resolve, reject) => {
    const ok = stream.write(buf, (err) => {
      if (err) reject(err);
    });
    if (ok) resolve();
    else stream.once('drain', resolve);
  });
}

function safeUnlink(f: string): void {
  try {
    fs.rmSync(f, { force: true, maxRetries: 8, retryDelay: 100 }); // Windows may hold a killed process's file briefly
  } catch {
    /* ignore */
  }
}

/**
 * Deterministic frame-by-frame offline render:
 *   simulation (fixed 240 Hz) → Skia canvas → raw RGBA → ffmpeg (libx264) → video-only mp4
 *   sound events → offline mix → WAV → mux with optional music → final MP4 (H.264 + AAC, yuv420p, faststart)
 */
export async function renderVideo(req: RenderRequest, outFile: string, opts: RenderOptions = {}): Promise<RenderResult> {
  validateRequest(req);
  const { ffmpeg } = requireFfmpeg();
  const { signal, onProgress } = opts;
  const ex = req.export;
  const { width, height } = outputSize(ex.aspect, ex.resolution);
  const fps = ex.fps;
  // the presentation plan (one deterministic pre-pass, shared with every worker): video length, slow
  // motion, camera, announcements — the video ends after the winner celebration
  const plan = requestPlan(req);
  req = { ...req, plan };
  const totalFrames = req.cut !== undefined ? Math.min(frameCount(plan, fps), Math.max(1, Math.round(req.cut * fps))) : frameCount(plan, fps);
  const duration = totalFrames / fps;
  const q = QUALITY[ex.quality] ?? QUALITY.high;

  const id = crypto.randomBytes(6).toString('hex');
  fs.mkdirSync(TMP_DIR, { recursive: true });
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  const tmpVideo = path.join(TMP_DIR, `${id}_video.mp4`);
  const tmpWav = path.join(TMP_DIR, `${id}_sfx.wav`);
  const tmpOut = `${outFile}.${id}.partial.mp4`;
  const started = Date.now();

  const cleanupTemps = () => {
    safeUnlink(tmpVideo);
    safeUnlink(tmpWav);
  };

  try {
    // ---------- frame producer (parallel worker threads, or this thread) ----------
    const threads = Math.max(1, Math.min(opts.workers ?? defaultWorkerCount(), totalFrames));
    let producer: FrameProducer;
    if (threads > 1) producer = new WorkerPoolProducer(req, threads, await frameWorkerScript());
    else {
      const src = new FrameSource(req);
      await src.loadAssets();
      producer = new InProcessProducer(src);
    }

    // ---------- video encode ----------
    const args = [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgba',
      '-s',
      `${width}x${height}`,
      '-framerate',
      String(fps),
      '-i',
      'pipe:0',
      '-an',
      // RGB → YUV with the BT.709 matrix (matches the bt709 tags below; correct colours on phones / YouTube)
      '-vf',
      'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
      '-c:v',
      'libx264',
      '-preset',
      q.preset,
      '-crf',
      String(q.crf),
      '-pix_fmt',
      'yuv420p',
      '-profile:v',
      'high',
      '-g',
      String(fps * 2),
      '-bf',
      '2',
      '-colorspace',
      'bt709',
      '-color_primaries',
      'bt709',
      '-color_trc',
      'bt709',
      '-r',
      String(fps),
      '-frames:v',
      String(totalFrames),
      '-movflags',
      '+faststart',
      tmpVideo,
    ];
    const proc = spawn(ffmpeg, args, { windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] });
    let ffErr = '';
    proc.stderr.on('data', (d: Buffer) => {
      ffErr = (ffErr + d.toString()).slice(-4000);
    });
    const exited = new Promise<number>((resolve, reject) => {
      proc.on('error', reject);
      proc.on('close', (code) => resolve(code ?? -1));
    });
    const onAbort = () => {
      proc.kill('SIGKILL');
      void producer.dispose();
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    proc.stdin.on('error', () => {
      /* reported through exit code / abort */
    });

    let events: SoundEvent[] = [];
    let lastReport = 0;
    try {
      for (let f = 0; f < totalFrames; f++) {
        if (signal?.aborted) throw new RenderCancelled();
        const frame = await producer.next(f);
        if (signal?.aborted) throw new RenderCancelled();
        if (frame.byteLength !== width * height * 4) throw new Error(`Frame ${f} has the wrong size`);
        await writeChunk(proc.stdin, frame);
        const now = Date.now();
        if (onProgress && (now - lastReport > 200 || f === totalFrames - 1)) {
          lastReport = now;
          const elapsed = (now - started) / 1000;
          const done = f + 1;
          const rate = done / Math.max(1e-3, elapsed);
          onProgress({
            phase: 'rendering',
            frame: done,
            totalFrames,
            progress: (done / totalFrames) * 0.95,
            elapsedSec: elapsed,
            etaSec: (totalFrames - done) / rate + 2,
            renderFps: rate,
          });
        }
      }
      proc.stdin.end();
      // sound events up to the very end of the last frame interval
      events = await producer.events();
      const code = await exited;
      if (signal?.aborted) throw new RenderCancelled();
      if (code !== 0) throw new Error(`Video encoding failed (ffmpeg exit ${code}): ${ffErr.trim()}`);
    } catch (e) {
      proc.kill('SIGKILL');
      await exited.catch(() => -1);
      if (signal?.aborted) throw new RenderCancelled();
      throw e;
    } finally {
      signal?.removeEventListener('abort', onAbort);
      await producer.dispose();
    }

    // ---------- audio ----------
    onProgress?.({ phase: 'audio', frame: totalFrames, totalFrames, progress: 0.96, elapsedSec: (Date.now() - started) / 1000, etaSec: 2, renderFps: 0 });
    const mix = mixStereo(events, duration, req.settings.audio, AUDIO_SAMPLE_RATE);
    fs.writeFileSync(tmpWav, encodeWavStereo(mix, AUDIO_SAMPLE_RATE));
    if (signal?.aborted) throw new RenderCancelled();

    // ---------- mux ----------
    onProgress?.({ phase: 'muxing', frame: totalFrames, totalFrames, progress: 0.98, elapsedSec: (Date.now() - started) / 1000, etaSec: 1, renderFps: 0 });
    const a = req.settings.audio;
    const musicFile = a.musicAsset && !a.muted ? assetPath(a.musicAsset) : null;
    const musicVol = a.muted ? 0 : a.musicVolume * a.masterVolume;
    const muxArgs = ['-y', '-i', tmpVideo, '-i', tmpWav];
    if (musicFile && musicVol > 0) {
      muxArgs.push('-stream_loop', '-1', '-i', musicFile);
      muxArgs.push(
        '-filter_complex',
        `[2:a]aresample=${AUDIO_SAMPLE_RATE},aformat=sample_fmts=fltp:channel_layouts=stereo,volume=${musicVol.toFixed(3)}[m];` +
          `[1:a]aformat=sample_fmts=fltp:channel_layouts=stereo[s];` +
          `[s][m]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0.95:level=disabled[aout]`,
        '-map',
        '0:v:0',
        '-map',
        '[aout]',
      );
    } else {
      muxArgs.push('-map', '0:v:0', '-map', '1:a:0');
    }
    muxArgs.push(
      '-c:v',
      'copy',
      '-c:a',
      'aac',
      '-b:a',
      q.audioBitrate,
      '-ar',
      String(AUDIO_SAMPLE_RATE),
      '-ac',
      '2',
      '-t',
      duration.toFixed(6),
      '-movflags',
      '+faststart',
      '-f',
      'mp4',
      tmpOut,
    );
    await runFfmpeg(muxArgs, signal).catch((e: Error) => {
      if (signal?.aborted) throw new RenderCancelled();
      throw e;
    });
    fs.renameSync(tmpOut, outFile);

    return {
      file: outFile,
      frames: totalFrames,
      duration,
      width,
      height,
      fps,
      soundEvents: events.length,
      plan,
      firstSoundTime: events.length ? events[0].time : null,
    };
  } catch (e) {
    safeUnlink(tmpOut);
    safeUnlink(outFile + '.tmp');
    throw e;
  } finally {
    cleanupTemps();
  }
}
