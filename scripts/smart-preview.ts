/**
 * Development preview for Smart Power Grid: runs episodes in an ISOLATED scratch folder (its own history and
 * output; the real data/smart and episode numbering are never touched) and saves PNG frames of every scene,
 * optionally an MP4 of the last episode.
 *
 *   npx tsx scripts/smart-preview.ts <scratchDir> [--episodes=N] [--seed=S] [--video] [--res=720]
 *
 * The first N-1 episodes are committed without rendering (to build a history: wins, streaks, promises,
 * memories); the last one is rendered as frames (and as a video with --video).
 */
import fs from 'node:fs';
import path from 'node:path';
import { createCanvas } from '@napi-rs/canvas';
import { SmartStore } from '../server/smart/store';
import { SmartService, type SmartDeps } from '../server/smart/service';
import { simulateEpisode } from '../server/smart/simulate';
import { BREAK_SUCK, BREAK_ROOM } from '../src/smart/engine/breakTiming';
import { DEFAULT_FORMAT } from '../src/smart/types';
import { FrameSource } from '../server/rendering/frameSource';
import { startRender, type RenderJob } from '../server/rendering/jobs';
import { probe } from '../server/ffmpeg/ffmpeg';
import type { SmartPowerGridSimulation } from '../src/simulations/smart-power-grid/simulation';

// each run gets its own new folder (an empty history; nothing is ever overwritten or deleted)
const root = path.join(path.resolve(process.argv[2] ?? 'smart-preview'), `run-${new Date().toISOString().replace(/[:.]/g, '-')}`);
const arg = (k: string, d: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const episodes = Number(arg('episodes', '1'));
const seedBase = Number(arg('seed', '0'));
const video = process.argv.includes('--video');
// where the story is told: --story=start | middle | both | none (default: the app's own defaults)
const story = arg('story', '');
const res = Number(arg('res', '1080')) as 720 | 1080;

fs.mkdirSync(root, { recursive: true });
const out = path.join(root, 'output');
fs.mkdirSync(out, { recursive: true });
const store = new SmartStore(path.join(root, 'data', 'smart'));
const mix = (seed: number) => (seedBase ? (seed ^ seedBase) >>> 0 : seed);
const withSeed = <T extends { settings: { params: { seed: number } } }>(r: T): T => ({
  ...r,
  settings: { ...r.settings, params: { ...r.settings.params, seed: mix(r.settings.params.seed) } },
});
let renderReal = false;
let realDone: Promise<RenderJob> | null = null;
let n = 0;
const deps: SmartDeps = {
  store,
  outputDir: () => out,
  // --seed varies the race; the render must use the very same seed as the simulation, as the service does
  simulate: async (spec, seed, aspect, duration) => simulateEpisode(spec, mix(seed), aspect, duration),
  startRender: (req, o) => {
    if (renderReal) {
      const r = withSeed({ ...req, export: { ...req.export, resolution: res } });
      let resolve!: (j: RenderJob) => void;
      realDone = new Promise((ok) => (resolve = ok));
      return startRender(r, {
        filePath: o.filePath,
        onEnd: (j) => {
          void o.onEnd(j);
          resolve(j);
        },
      });
    }
    const job = { id: `job${++n}`, status: 'rendering', filePath: o.filePath, fileName: path.basename(o.filePath), progress: 0, elapsedSec: 0, etaSec: 0, error: '' } as RenderJob;
    queueMicrotask(() => {
      fs.writeFileSync(o.filePath, 'stub');
      job.status = 'done';
      void o.onEnd(job);
    });
    return job;
  },
  cancelRender: () => true,
  probe: (file) => {
    // a real render is checked with the real ffprobe, exactly as the service does
    if (renderReal) return probe(file);
    return {
      width: 1080,
      height: 1920,
      videoCodec: 'h264',
      pixFmt: 'yuv420p',
      profile: 'High',
      fps: 60,
      frames: 5000,
      duration: store.readDraft()?.race?.videoSeconds ?? 80,
      audioCodec: 'aac',
      audioSampleRate: 48000,
      audioChannels: 2,
      audioDuration: store.readDraft()?.race?.videoSeconds ?? 80,
      formatName: 'mp4',
      size: 4,
    };
  },
  uploads: { start: () => null as never, get: () => undefined },
  driveConnected: () => false,
};
const svc = new SmartService(deps);
if (story) {
  svc.updateSettings({
    format: { ...DEFAULT_FORMAT, startStory: story === 'start' || story === 'both', midStory: story === 'middle' || story === 'both' },
  });
}
const flush = () => new Promise((r) => setTimeout(r, 10));

async function main() {
  for (let e = 1; e <= episodes; e++) {
    const last = e === episodes;
    svc.generateScript({ mode: 'smart' });
    svc.approveScript();
    await svc.simulate();
    svc.approveEnding();
    const d = store.readDraft()!;
    const line = (l: { speaker: string; text: string }) => `${l.speaker}: ${l.text}`;
    console.log(`\n=== Episode ${d.episode} (${d.script!.category}) winner ${d.outcome!.winners.join('+')} ===`);
    console.log(d.script!.lines.map(line).join('\n'));
    console.log('hook:', d.script!.hook);
    if (d.ending!.breakRoom)
      console.log(`break room (order ${d.outcome!.breakRoom?.order.join(' ')}):\n  ` + d.ending!.breakRoom.map((l) => `${line(l)}${l.sound ? ` [${l.sound}]` : ''}`).join('\n  '));
    console.log('victory:', d.ending!.victory.map(line).join(' / '));
    console.log('reaction:', d.ending!.reaction.map(line).join(' / '));
    console.log('cliff:', d.ending!.cliffhanger.text);
    if (!last) {
      svc.render();
      await flush();
      await flush();
      continue;
    }
    // frames of every scene
    const req = withSeed(svc.renderRequest(d));
    const fr = new FrameSource({ ...req, export: { ...req.export, resolution: 720 } });
    const inner = (fr.sim as unknown as { inner: SmartPowerGridSimulation }).inner;
    const fps = req.export.fps;
    // find the scene times by running through once
    const marks: Array<[string, number]> = [];
    let calcAt = -1;
    let endAt = -1;
    for (let f = 0; f < fr.totalFrames; f += 6) {
      fr.advanceTo(f);
      if (calcAt < 0 && inner.ceremonyStart >= 0 && inner.time >= inner.ceremonyStart) calcAt = f;
      if (endAt < 0 && inner.ceremonyEnd >= 0 && inner.time >= inner.ceremonyEnd) endAt = f;
    }
    const fr2 = new FrameSource({ ...req, export: { ...req.export, resolution: 720 } });
    const sec = (s: number) => Math.round(s * fps);
    // the hook clip comes first; the episode's own times start after it
    const hk = fr.hookFrames;
    const hook = fr.plan.hook;
    console.log('hook clip:', hook ? `${hook.kind} "${hook.caption}" (${hook.sub}) from ${hook.from.toFixed(2)} s` : 'none');
    if (hk) marks.push(['00-hook-a', sec(0.3)], ['00-hook-b', sec(1.5)], ['00-hook-c', hk - sec(0.15)]);
    marks.push(
      ['00-first-frame', hk],
      ['01-opening-a', hk + sec(2)],
      ['02-opening-b', hk + sec(6)],
      ['03-opening-c', hk + sec(10)],
      ['04-race-a', hk + sec(22)],
      ['05-race-b', hk + sec(40)],
      ['06-race-c', hk + sec(55)],
    );
    // the camera director's close-ups (first few), a moment after each cut
    const intro = (fr.sim as unknown as { introSeconds: number }).introSeconds;
    const shots = (inner.director?.log ?? []).filter((x) => x.kind !== 'wide');
    console.log(
      'close-ups:',
      shots.length,
      shots
        .slice(0, 12)
        .map((x) => `${x.kind}:${inner.heroes[x.hero]?.comp.name}@${x.since.toFixed(1)}`)
        .join(' '),
    );
    shots
      .filter((_, i) => i % Math.max(1, Math.floor(shots.length / 4)) === 0)
      .slice(0, 4)
      .forEach((x, i) => marks.push([`07-zoom-${i}-${x.kind}`, hk + Math.round(fr.presenter.presAt(x.since + intro + 0.9) * fps)]));
    const br = (fr.sim as unknown as { breakWindow: { from: number; to: number } | null }).breakWindow;
    if (br) {
      const at = (s: number) => hk + Math.round(fr.presenter.presAt(br.from + s) * fps);
      console.log(`break: ${br.from.toFixed(1)}–${br.to.toFixed(1)} s of the episode`);
      [0.25, 0.9, 1.5, 2.0, 2.45].forEach((s, i) => marks.push([`08-hole-${i}`, at(s)]));
      [0.6, 3, 5.5, 8, 9.6].forEach((s, i) => marks.push([`09-break-${i}`, at(BREAK_SUCK + s)]));
      [0.2, 0.45, 0.8, 1.1, 1.45].forEach((s, i) => marks.push([`09-out-${i}`, at(BREAK_SUCK + BREAK_ROOM + s)]));
    }
    if (calcAt >= 0) [0.6, 2.5, 4.5, 6.5, 8.5, 10.5, 12.5, 14].forEach((s, i) => marks.push([`1${i}-calc-${s}s`, calcAt + sec(s)]));
    if (endAt >= 0) [0.4, 1.6, 2.4, 3.4, 4.6, 5.6, 6.6, 7.8].forEach((s, i) => marks.push([`2${i}-ending-${s}s`, endAt + sec(s)]));
    const dir = path.join(root, 'frames');
    fs.mkdirSync(dir, { recursive: true });
    for (const [name, f] of marks.filter(([, f]) => f < fr2.totalFrames).sort((a, b) => a[1] - b[1])) {
      const px = fr2.render(f);
      const c = createCanvas(fr2.width, fr2.height);
      const img = c.getContext('2d').createImageData(fr2.width, fr2.height);
      img.data.set(px);
      c.getContext('2d').putImageData(img, 0, 0);
      fs.writeFileSync(path.join(dir, `${name}.png`), c.toBuffer('image/png'));
    }
    console.log(`frames: ${dir} (video ≈ ${(fr2.totalFrames / fps).toFixed(1)} s, calc at ${(calcAt / fps).toFixed(1)} s, ending at ${(endAt / fps).toFixed(1)} s)`);
    console.log('final powers:', JSON.stringify(d.outcome!.powerRanking.map((r) => [r.who, r.power])));
    if (video) {
      renderReal = true;
      svc.render();
      const j = await realDone!;
      console.log('video:', j.status, j.filePath, j.error);
      await new Promise((ok) => setTimeout(ok, 200));
      const after = store.readDraft();
      console.log(
        'validated:',
        after?.stage,
        after?.render?.error || '',
        fs.existsSync(j.filePath) ? `${probe(j.filePath).duration.toFixed(2)} s (expected ${after?.race?.videoSeconds?.toFixed(2)} s)` : 'file removed',
      );
    }
  }
}
main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
