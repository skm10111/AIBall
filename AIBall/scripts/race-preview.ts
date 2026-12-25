/**
 * Development preview of a pure race (story mode off) in an isolated scratch folder: the real data and output are
 * never touched.   npx tsx scripts/race-preview.ts <scratchDir> [--res=720] [--races=10]
 */
import fs from 'node:fs';
import path from 'node:path';
import { probe } from '../server/ffmpeg/ffmpeg';
import { FrameSource } from '../server/rendering/frameSource';
import { startRender } from '../server/rendering/jobs';
import { RaceService } from '../server/smart/raceService';
import type { SmartDeps } from '../server/smart/service';
import { SmartStore } from '../server/smart/store';
import { runEpisodeSimulation } from '../server/smart/worker';
import type { RenderRequest } from '../src/types/settings';

const root = path.join(path.resolve(process.argv[2] ?? 'race-preview'), `run-${new Date().toISOString().replace(/[:.]/g, '-')}`);
const arg = (k: string, d: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const res = Number(arg('res', '720')) as 720 | 1080;
fs.mkdirSync(path.join(root, 'output'), { recursive: true });
let ended: () => void = () => undefined;
const finished = new Promise<void>((ok) => (ended = ok));
let made: RenderRequest | null = null;
const deps: SmartDeps = {
  store: new SmartStore(path.join(root, 'data', 'smart')),
  outputDir: () => path.join(root, 'output'),
  raceChoices: Number(arg('races', '10')),
  simulate: async (spec, seed, aspect, duration) => {
    const r = await runEpisodeSimulation(spec, seed, aspect, duration);
    console.log(
      `race ${seed}: drama ${r.drama}, race ${r.timing!.race.toFixed(1)} s, calculation ${r.timing!.calc.toFixed(1)} s, video ${r.videoSeconds.toFixed(1)} s, hook ${r.hook?.type}`,
    );
    return r;
  },
  startRender: (req, o) => {
    made = req;
    return startRender({ ...req, export: { ...req.export, resolution: res } }, { filePath: o.filePath, onEnd: (j) => (o.onEnd(j), ended()) });
  },
  cancelRender: () => false,
  probe: (f) => probe(f),
  uploads: { start: () => null as never, get: () => undefined },
  driveConnected: () => false,
};
const svc = new RaceService(deps);
await svc.start().done;
if (made) {
  const src = new FrameSource(made);
  const cues = src.finishEvents().filter((e) => e.type === 'cue');
  fs.writeFileSync(path.join(root, 'timeline.txt'), cues.map((e) => `${e.time.toFixed(2)} cue ${e.variant}`).join('\n'));
  await finished;
}
console.log(JSON.stringify(svc.state(), null, 1));
console.log('smart data written:', fs.readdirSync(path.join(root, 'data', 'smart')).join(', '));
process.exit(0);
