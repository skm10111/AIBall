import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';

const require = createRequire(import.meta.url);

export interface FfmpegStatus {
  ok: boolean;
  ffmpeg: string | null;
  ffprobe: string | null;
  version: string;
  hasLibx264: boolean;
  hasAac: boolean;
  source: 'env' | 'path' | 'bundled' | 'none';
  installHelp: string;
}

export const INSTALL_HELP = `FFmpeg was not found.
Physics Studio normally uses the FFmpeg bundled with "npm install" (ffmpeg-static). If that download was blocked:

Option A (recommended): open PowerShell and run
    winget install --id Gyan.FFmpeg -e
then close and reopen the terminal and restart Physics Studio.

Option B: download "ffmpeg-release-essentials.zip" from https://www.gyan.dev/ffmpeg/builds/,
extract it to C:\\ffmpeg, and either add C:\\ffmpeg\\bin to your PATH or set in .env:
    FFMPEG_PATH=C:\\ffmpeg\\bin\\ffmpeg.exe
    FFPROBE_PATH=C:\\ffmpeg\\bin\\ffprobe.exe

Option C: re-run "npm install" (or "npm rebuild ffmpeg-static") with internet access.`;

function works(bin: string): string | null {
  try {
    const r = spawnSync(bin, ['-hide_banner', '-version'], { encoding: 'utf8', timeout: 15000, windowsHide: true });
    if (r.status === 0 && r.stdout) return r.stdout.split(/\r?\n/)[0];
  } catch {
    /* not runnable */
  }
  return null;
}

function bundled(kind: 'ffmpeg' | 'ffprobe'): string | null {
  try {
    const p = kind === 'ffmpeg' ? (require('ffmpeg-static') as string) : (require('ffprobe-static') as { path: string }).path;
    return p && fs.existsSync(p) ? p : null;
  } catch {
    return null;
  }
}

function resolve(kind: 'ffmpeg' | 'ffprobe'): { bin: string | null; version: string; source: FfmpegStatus['source'] } {
  const env = kind === 'ffmpeg' ? process.env.FFMPEG_PATH : process.env.FFPROBE_PATH;
  const candidates: Array<[string | null | undefined, FfmpegStatus['source']]> = [
    [env, 'env'],
    [kind, 'path'],
    [bundled(kind), 'bundled'],
  ];
  for (const [c, source] of candidates) {
    if (!c) continue;
    const v = works(c);
    if (v) return { bin: c, version: v, source };
  }
  return { bin: null, version: '', source: 'none' };
}

let status: FfmpegStatus | null = null;

export function ffmpegStatus(refresh = false): FfmpegStatus {
  if (status && !refresh) return status;
  const f = resolve('ffmpeg');
  const p = resolve('ffprobe');
  let hasLibx264 = false;
  let hasAac = false;
  if (f.bin) {
    const r = spawnSync(f.bin, ['-hide_banner', '-encoders'], { encoding: 'utf8', timeout: 15000, windowsHide: true });
    hasLibx264 = /\blibx264\b/.test(r.stdout ?? '');
    hasAac = /\baac\b/.test(r.stdout ?? '');
  }
  status = {
    ok: !!f.bin && !!p.bin && hasLibx264 && hasAac,
    ffmpeg: f.bin,
    ffprobe: p.bin,
    version: f.version,
    hasLibx264,
    hasAac,
    source: f.source,
    installHelp: INSTALL_HELP,
  };
  return status;
}

export function requireFfmpeg(): { ffmpeg: string; ffprobe: string } {
  const s = ffmpegStatus();
  if (!s.ffmpeg || !s.ffprobe) throw new Error(INSTALL_HELP);
  if (!s.hasLibx264) throw new Error(`The FFmpeg at ${s.ffmpeg} has no libx264 (H.264) encoder. Install a full build (see README).`);
  return { ffmpeg: s.ffmpeg, ffprobe: s.ffprobe };
}

/** Run ffmpeg to completion, collecting stderr for error messages. */
export function runFfmpeg(args: string[], signal?: AbortSignal): Promise<void> {
  const { ffmpeg } = requireFfmpeg();
  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-nostdin', ...args], { windowsHide: true });
    let err = '';
    proc.stderr.on('data', (d: Buffer) => {
      err = (err + d.toString()).slice(-4000);
    });
    const onAbort = () => proc.kill('SIGKILL');
    signal?.addEventListener('abort', onAbort, { once: true });
    proc.on('error', reject);
    proc.on('close', (code) => {
      signal?.removeEventListener('abort', onAbort);
      if (signal?.aborted) reject(new Error('cancelled'));
      else if (code === 0) resolve();
      else reject(new Error(`ffmpeg exited with code ${code}: ${err.trim()}`));
    });
  });
}

export interface ProbeResult {
  width: number;
  height: number;
  videoCodec: string;
  pixFmt: string;
  profile: string;
  fps: number;
  frames: number;
  duration: number;
  audioCodec: string | null;
  audioSampleRate: number;
  audioChannels: number;
  audioDuration: number;
  formatName: string;
  size: number;
}

/** Inspect a video with ffprobe. `countFrames` decodes the stream to count the real number of frames. */
export function probe(file: string, countFrames = false): ProbeResult {
  const { ffprobe } = requireFfmpeg();
  const args = ['-v', 'error', '-print_format', 'json', '-show_streams', '-show_format'];
  if (countFrames) args.push('-count_frames');
  args.push(file);
  const r = spawnSync(ffprobe, args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, windowsHide: true });
  if (r.status !== 0) throw new Error(`ffprobe failed: ${r.stderr}`);
  const j = JSON.parse(r.stdout) as {
    streams: Array<Record<string, string | number | undefined>>;
    format: Record<string, string | number | undefined>;
  };
  const v = j.streams.find((s) => s.codec_type === 'video') ?? {};
  const a = j.streams.find((s) => s.codec_type === 'audio');
  const [num, den] = String(v.avg_frame_rate ?? '0/1').split('/').map(Number);
  return {
    width: Number(v.width),
    height: Number(v.height),
    videoCodec: String(v.codec_name),
    pixFmt: String(v.pix_fmt),
    profile: String(v.profile),
    fps: den ? num / den : 0,
    frames: Number(countFrames ? v.nb_read_frames : v.nb_frames),
    duration: Number(v.duration ?? j.format.duration),
    audioCodec: a ? String(a.codec_name) : null,
    audioSampleRate: a ? Number(a.sample_rate) : 0,
    audioChannels: a ? Number(a.channels) : 0,
    audioDuration: a ? Number(a.duration) : 0,
    formatName: String(j.format.format_name),
    size: Number(j.format.size),
  };
}
