import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { renderVideo } from '../server/rendering/renderer';
import { probe } from '../server/ffmpeg/ffmpeg';
import { defaultTemplateSettings } from '../src/settings/defaults';
import { TEMPLATE_IDS } from '../src/types/settings';

/** A short real MP4 for every template, verified with ffprobe (H.264 + AAC, size, frame count). */
const OUT = path.join(os.tmpdir(), 'physics-studio-tests', 'template-mp4');

afterAll(() => {
  fs.rmSync(OUT, { recursive: true, force: true, maxRetries: 5 });
});

describe.each(TEMPLATE_IDS.map((t) => [t]))('MP4 sample: %s', (t) => {
  it('renders a valid 2 s 720p video', async () => {
    const file = path.join(OUT, `${t}.mp4`);
    const r = await renderVideo({ template: t, settings: defaultTemplateSettings(t), export: { aspect: '9:16', resolution: 720, fps: 30, duration: 2, quality: 'standard' } }, file, { workers: 1 });
    expect(r.file).toBe(file);
    const p = probe(file, true);
    expect(p.videoCodec).toBe('h264');
    expect(p.audioCodec).toBe('aac');
    expect(p.width).toBe(720);
    expect(p.height).toBe(1280);
    expect(p.frames).toBe(60);
    expect(Math.abs(p.duration - 2)).toBeLessThan(0.1);
  }, 120_000);
});
