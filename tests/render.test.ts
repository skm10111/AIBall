import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { renderVideo, RenderCancelled } from '../server/rendering/renderer';
import { ffmpegStatus, probe } from '../server/ffmpeg/ffmpeg';
import { TMP_DIR } from '../server/config/config';
import { nextFileName } from '../server/rendering/filenames';
import { saveAsset } from '../server/assets';
import { createCanvas } from '@napi-rs/canvas';
import { defaultTemplateSettings } from '../src/settings/defaults';
import type { ExportSettings, RenderRequest, TemplateId } from '../src/types/settings';

const OUT = path.join(os.tmpdir(), 'physics-studio-tests', 'render');

function request(template: TemplateId, ex: Partial<ExportSettings> = {}, tweak?: (r: RenderRequest) => void): RenderRequest {
  const r: RenderRequest = {
    template,
    settings: defaultTemplateSettings(template),
    export: { aspect: '9:16', resolution: 720, fps: 30, duration: 2, quality: 'standard', ...ex },
  };
  tweak?.(r);
  return r;
}

/** Decodes the audio track to mono float32 PCM at 48 kHz. */
function decodeAudio(file: string): Float32Array {
  const { ffmpeg } = ffmpegStatus();
  const r = spawnSync(ffmpeg!, ['-v', 'error', '-i', file, '-map', '0:a:0', '-ac', '1', '-ar', '48000', '-f', 'f32le', 'pipe:1'], { maxBuffer: 256 * 1024 * 1024 });
  const b = r.stdout as Buffer;
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
}

function frameHashes(file: string): string[] {
  const { ffmpeg } = ffmpegStatus();
  const r = spawnSync(ffmpeg!, ['-v', 'error', '-i', file, '-map', '0:v:0', '-f', 'framemd5', 'pipe:1'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return r.stdout
    .split(/\r?\n/)
    .filter((l) => l && !l.startsWith('#'))
    .map((l) => l.split(',').pop()!.trim());
}

beforeAll(() => {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  expect(ffmpegStatus().ok).toBe(true);
});
afterAll(() => {
  fs.rmSync(OUT, { recursive: true, force: true });
});

describe('MP4 export (real files verified with ffprobe)', () => {
  it.each(['ball-multiplier', 'ball-escape', 'crush-double'] as const)('%s renders a valid H.264/AAC MP4 with exact frame count', async (t) => {
    const file = path.join(OUT, `${t}.mp4`);
    const res = await renderVideo(request(t), file, { workers: 2 });
    expect(fs.existsSync(file)).toBe(true);
    const p = probe(file, true);
    expect(p.formatName).toContain('mp4');
    expect(p.videoCodec).toBe('h264');
    expect(p.pixFmt).toBe('yuv420p');
    expect(p.profile).toBe('High');
    expect([p.width, p.height]).toEqual([720, 1280]);
    expect(p.fps).toBe(30);
    expect(p.frames).toBe(60);
    expect(res.frames).toBe(60);
    expect(p.duration).toBeCloseTo(2, 2);
    expect(p.audioCodec).toBe('aac');
    expect(p.audioSampleRate).toBe(48000);
    expect(p.audioChannels).toBe(2);
    expect(Math.abs(p.audioDuration - 2)).toBeLessThan(0.05);
  });

  it('1080×1920 at 60 FPS (default output) — resolution, frame rate and frame count', async () => {
    const file = path.join(OUT, 'hd60.mp4');
    await renderVideo(request('ball-multiplier', { resolution: 1080, fps: 60, duration: 1.5, quality: 'high' }), file);
    const p = probe(file, true);
    expect([p.width, p.height]).toEqual([1080, 1920]);
    expect(p.fps).toBe(60);
    expect(p.frames).toBe(90);
    expect(p.duration).toBeCloseTo(1.5, 2);
  });

  it.each([
    ['16:9', 720, [1280, 720]],
    ['1:1', 720, [720, 720]],
    ['9:16', 1440, [1440, 2560]],
  ] as const)('aspect %s at %ip → %j', async (aspect, resolution, size) => {
    const file = path.join(OUT, `ar_${aspect.replace(':', 'x')}_${resolution}.mp4`);
    await renderVideo(request('crush-double', { aspect, resolution, duration: 0.5 }), file);
    const p = probe(file, true);
    expect([p.width, p.height]).toEqual(size);
    expect(p.frames).toBe(15);
  });

  it('4K (2160×3840) output has the right size', async () => {
    const file = path.join(OUT, '4k.mp4');
    await renderVideo(request('ball-escape', { resolution: 2160, duration: 0.2 }), file);
    const p = probe(file, true);
    expect([p.width, p.height]).toEqual([2160, 3840]);
    expect(p.frames).toBe(6);
  });

  it('custom duration gives an exact frame count (2.5 s @ 60 fps = 150 frames)', async () => {
    const file = path.join(OUT, 'custom.mp4');
    await renderVideo(request('ball-escape', { fps: 60, duration: 2.5 }), file);
    const p = probe(file, true);
    expect(p.frames).toBe(150);
    expect(p.duration).toBeCloseTo(2.5, 2);
  });

  it('parallel rendering is frame-identical to single-thread rendering (deterministic, no missing/duplicated frames)', async () => {
    const a = path.join(OUT, 'single.mp4');
    const b = path.join(OUT, 'multi.mp4');
    const req = request('ball-multiplier', { duration: 2 });
    await renderVideo(req, a, { workers: 1 });
    await renderVideo(req, b, { workers: 3 });
    const ha = frameHashes(a);
    const hb = frameHashes(b);
    expect(ha.length).toBe(60);
    expect(hb).toEqual(ha);
    // consecutive frames differ → the animation advances every frame (no duplicated frames)
    let dup = 0;
    for (let i = 1; i < ha.length; i++) if (ha[i] === ha[i - 1]) dup++;
    expect(dup).toBe(0);
  });

  it('audio is synchronised with the simulation (first collision sound onset)', async () => {
    const file = path.join(OUT, 'sync.mp4');
    const req = request('ball-multiplier', { duration: 3, fps: 60 }, (r) => {
      r.settings.params = { ...r.settings.params, gravity: 0, ballSpeed: 700, ballCollisions: false };
      r.settings.audio = { ...r.settings.audio, multiplySounds: false };
    });
    const res = await renderVideo(req, file);
    expect(res.firstSoundTime).not.toBeNull();
    const pcm = decodeAudio(file);
    let onset = -1;
    for (let i = 0; i < pcm.length; i++) {
      if (Math.abs(pcm[i]) > 0.02) {
        onset = i / 48000;
        break;
      }
    }
    expect(onset).toBeGreaterThan(0);
    // within one video frame at 60 fps
    expect(Math.abs(onset - res.firstSoundTime!)).toBeLessThan(1 / 60);
    // no clipping in the mixed track
    let peak = 0;
    for (const v of pcm) peak = Math.max(peak, Math.abs(v));
    expect(peak).toBeLessThanOrEqual(1.0);
  });

  it('muted audio still produces a (silent) AAC track of the right length', async () => {
    const file = path.join(OUT, 'muted.mp4');
    await renderVideo(request('crush-double', {}, (r) => (r.settings.audio = { ...r.settings.audio, muted: true })), file);
    const p = probe(file);
    expect(p.audioCodec).toBe('aac');
    const pcm = decodeAudio(file);
    expect(Math.max(...pcm.slice(0, 48000).map(Math.abs))).toBeLessThan(1e-3);
  });

  it('can be cancelled: rejects, deletes partial output and temp files', async () => {
    const file = path.join(OUT, 'cancel.mp4');
    const before = new Set(fs.readdirSync(TMP_DIR));
    const ctrl = new AbortController();
    const p = renderVideo(request('ball-multiplier', { duration: 60, resolution: 1080, fps: 60 }), file, { signal: ctrl.signal, workers: 2 });
    setTimeout(() => ctrl.abort(), 2500);
    await expect(p).rejects.toBeInstanceOf(RenderCancelled);
    expect(fs.existsSync(file)).toBe(false);
    expect(fs.readdirSync(OUT).filter((f) => f.includes('cancel'))).toEqual([]);
    const leftovers = fs.readdirSync(TMP_DIR).filter((f) => !before.has(f));
    expect(leftovers).toEqual([]);
  });

  it('includes a watermark image and looping background music from imported files', async () => {
    // a solid green 64×64 PNG watermark
    const c = createCanvas(64, 64);
    const x = c.getContext('2d');
    x.fillStyle = '#00ff00';
    x.fillRect(0, 0, 64, 64);
    const wm = saveAsset('logo.png', c.toBuffer('image/png'));
    // a 0.7 s 440 Hz tone as music (shorter than the video → must loop)
    const { ffmpeg } = ffmpegStatus();
    const tone = path.join(OUT, 'tone.wav');
    spawnSync(ffmpeg!, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=0.7', tone]);
    const music = saveAsset('tone.wav', fs.readFileSync(tone));
    const file = path.join(OUT, 'assets.mp4');
    await renderVideo(
      request('ball-escape', { duration: 2 }, (r) => {
        r.settings.overlay = { ...r.settings.overlay, watermarkImage: wm, watermarkOpacity: 1 };
        r.settings.audio = { ...r.settings.audio, musicAsset: music, musicVolume: 1, masterVolume: 1, collisionSounds: false, escapeSounds: false };
      }),
      file,
    );
    // music present throughout, including after the 0.7 s source ended (looped)
    const pcm = decodeAudio(file);
    const rms = (a: number, b: number) => Math.sqrt(pcm.slice(a * 48000, b * 48000).reduce((s, v) => s + v * v, 0) / ((b - a) * 48000));
    expect(rms(0.1, 0.6)).toBeGreaterThan(0.05);
    expect(rms(1.2, 1.8)).toBeGreaterThan(0.05);
    // watermark pixels in the bottom-right corner are green
    const r = spawnSync(ffmpeg!, ['-v', 'error', '-i', file, '-frames:v', '1', '-vf', 'crop=20:20:660:1210', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'], { maxBuffer: 1 << 20 });
    const px = r.stdout as Buffer;
    let g = 0;
    for (let i = 0; i < px.length; i += 3) g += px[i + 1] > 180 && px[i] < 90 && px[i + 2] < 90 ? 1 : 0;
    expect(g / (px.length / 3)).toBeGreaterThan(0.8);
  });

  it('rejects invalid export settings', async () => {
    await expect(renderVideo(request('ball-escape', { fps: 25 as 30 }), path.join(OUT, 'bad.mp4'))).rejects.toThrow(/FPS/);
    await expect(renderVideo(request('ball-escape', { duration: 0 }), path.join(OUT, 'bad.mp4'))).rejects.toThrow(/Duration/);
  });
});

describe('output file names', () => {
  it('uses template_date_NNN.mp4 with a per-day counter', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ps-names-'));
    const d = new Date(2026, 11, 16);
    expect(nextFileName(dir, 'ball-multiplier', d)).toBe('ball-multiplier_2026-12-16_001.mp4');
    fs.writeFileSync(path.join(dir, 'ball-multiplier_2026-12-16_001.mp4'), '');
    expect(nextFileName(dir, 'ball-escape', d)).toBe('ball-escape_2026-12-16_002.mp4');
    fs.writeFileSync(path.join(dir, 'ball-escape_2026-12-16_002.mp4'), '');
    expect(nextFileName(dir, 'crush-double', d)).toBe('crush-double_2026-12-16_003.mp4');
    expect(nextFileName(dir, 'crush-double', new Date(2026, 11, 17))).toBe('crush-double_2026-12-17_001.mp4');
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
