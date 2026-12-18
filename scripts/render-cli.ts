/**
 * Command-line renderer (no UI needed), e.g.
 *   npm run render -- --template ball-escape --duration 30 --fps 60 --resolution 1080 --seed 42
 *   npm run render -- --template ball-race --duration 66 --seed 7 --profile cinematic   (classic | cinematic | energy | satisfying | minimal)
 * Uses the template defaults merged with an optional JSON settings file (--settings file.json,
 * same shape as TemplateSettings) and writes to the configured output folder.
 */
import path from 'node:path';
import fs from 'node:fs';
import { renderVideo } from '../server/rendering/renderer';
import { probe } from '../server/ffmpeg/ffmpeg';
import { nextFileName } from '../server/rendering/filenames';
import { outputDir } from '../server/config/config';
import { defaultTemplateSettings, DEFAULT_EXPORT } from '../src/settings/defaults';
import { CINEMA_PRESETS, cinemaPreset, resolveCinema } from '../src/engine/presentation/profiles';
import { summarizePlan } from '../src/engine/presentation/plan';
import { TEMPLATE_IDS, type ExportSettings, type TemplateId, type TemplateSettings } from '../src/types/settings';

const args = process.argv.slice(2);
const arg = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

const template = (arg('template') ?? 'ball-multiplier') as TemplateId;
if (!TEMPLATE_IDS.includes(template)) {
  console.error(`--template must be one of ${TEMPLATE_IDS.join(', ')}`);
  process.exit(1);
}
const settings: TemplateSettings = defaultTemplateSettings(template);
const file = arg('settings');
if (file) {
  const j = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<TemplateSettings>;
  settings.params = { ...settings.params, ...(j.params ?? {}) } as TemplateSettings['params'];
  settings.appearance = { ...settings.appearance, ...(j.appearance ?? {}) };
  settings.overlay = { ...settings.overlay, ...(j.overlay ?? {}) };
  settings.audio = { ...settings.audio, ...(j.audio ?? {}) };
  // a settings file without a cinema block is a historical configuration: it keeps the classic presentation
  settings.cinema = j.cinema ? { ...resolveCinema(j as TemplateSettings), ...j.cinema } : cinemaPreset('classic');
}
const profile = arg('profile');
if (profile) {
  if (!(profile in CINEMA_PRESETS)) {
    console.error(`--profile must be one of ${Object.keys(CINEMA_PRESETS).join(', ')}`);
    process.exit(1);
  }
  settings.cinema = cinemaPreset(profile as keyof typeof CINEMA_PRESETS);
}
if (arg('seed')) settings.params.seed = Number(arg('seed'));
const ex: ExportSettings = {
  ...DEFAULT_EXPORT,
  duration: Number(arg('duration') ?? DEFAULT_EXPORT.duration),
  fps: Number(arg('fps') ?? DEFAULT_EXPORT.fps) as ExportSettings['fps'],
  resolution: Number(arg('resolution') ?? DEFAULT_EXPORT.resolution) as ExportSettings['resolution'],
  aspect: (arg('aspect') ?? DEFAULT_EXPORT.aspect) as ExportSettings['aspect'],
  quality: (arg('quality') ?? DEFAULT_EXPORT.quality) as ExportSettings['quality'],
};
const out = arg('out') ? path.resolve(arg('out')!) : path.join(outputDir(), nextFileName(outputDir(), template));

const t0 = Date.now();
const r = await renderVideo({ template, settings, export: ex }, out, {
  onProgress: (p) => process.stdout.write(`\r${p.phase.padEnd(9)} ${p.frame}/${p.totalFrames}  ${p.renderFps.toFixed(1)} fps  ETA ${p.etaSec.toFixed(0)}s   `),
});
console.log(`\nDone in ${((Date.now() - t0) / 1000).toFixed(1)}s → ${r.file}`);
const pr = probe(r.file);
const sum = summarizePlan(r.plan, ex.duration);
console.log(
  `profile ${sum.profile} · requested ${ex.duration}s · result at ${sum.resultTime}s · final ${sum.finalDuration}s (intro ${sum.introSeconds}s, slow-mo +${sum.slowMotionSeconds}s, celebration ${sum.celebrationSeconds}s)`,
);
console.log(
  `winner ${sum.winner ?? '—'} · ${sum.closeFinish ? `CLOSE finish (gap ${sum.finishGap}s)` : `decisive (gap ${sum.finishGap ?? '—'}s)`} · ${sum.stats.leadChanges} lead changes · ${sum.stats.announcements} announcements · longest quiet ${sum.stats.longestQuiet}s`,
);
console.log(`${pr.width}x${pr.height} ${pr.videoCodec}/${pr.pixFmt} ${pr.fps}fps ${pr.frames} frames ${pr.duration.toFixed(3)}s, audio ${pr.audioCodec} ${pr.audioSampleRate}Hz`);
