// How long one picture takes, and where the time goes. It always draws the same 24 pictures.
// npm run speed                      -> a rainy forest by day
// npm run speed -- --scene night     -> rain, day, night or dust
// npm run speed -- --keep            -> also keeps the pictures and times as "before"
// Every later run of the same scene is compared with that "before": time, and does it still look the same?
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ffmpeg } from './computer.mjs';
import { PLACES } from '../src/places.js';
import { makeRide, problemsOf } from '../src/story.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const stills = path.join(root, 'output/stills');
const SCENES = { rain: ['forest', 'day', 'rain'], day: ['coast', 'day', 'clear'], night: ['midnight-highway', 'night', 'storm'], dust: ['desert', 'day', 'wind'] };
const scene = process.argv.includes('--scene') ? process.argv[process.argv.indexOf('--scene') + 1] : 'rain';
if (!SCENES[scene]) throw new Error(`Choose one of: ${Object.keys(SCENES).join(', ')}`);
const keep = process.argv.includes('--keep');
const COUNT = 24;
const WARM = 4; // the first ones are slower and do not count
fs.mkdirSync(stills, { recursive: true });

// "before" also holds its plan and seconds, so that a change in the story does not change what is drawn
const beforeFile = path.join(stills, `speed-before-${scene}.json`);
const before = !keep && fs.existsSync(beforeFile) ? JSON.parse(fs.readFileSync(beforeFile, 'utf8')) : null;
let { plan, at } = before ?? {};
if (!before) {
  const [place, time, weather] = SCENES[scene];
  for (let i = 1; i < 60; i++) {
    plan = { seed: i * 7919, ending: 'boxes', outcome: 'crash', twist: 'crash', place, road: PLACES[place].roads[0], time, weather, events: ['view'], pauses: [8, 13] };
    if (!problemsOf(makeRide(plan)).length) break;
  }
  const { hit } = makeRide(plan);
  at = Array.from({ length: COUNT }, (_, i) => (Math.round((1 + ((hit - 1.5) * i) / (COUNT - 1)) * 30) / 30).toFixed(2));
}

const name = `speed-${keep ? 'before' : 'now'}-${scene}`;
const picture = (n, t) => path.join(stills, `${n}-${t}.jpg`);
const planFile = path.join(stills, `speed-plan-${scene}.json`);
fs.writeFileSync(planFile, JSON.stringify(plan));
const r = spawnSync(process.execPath, [path.join(root, 'scripts/render.mjs'), '--plan', planFile, '--at', at.join(), '--name', name, '--power', 'full', '--parts', String(WARM)], { encoding: 'utf8' });
fs.unlinkSync(planFile);
const line = /^parts (.*)$/m.exec(r.stdout)?.[1];
if (r.status || !line) throw new Error(`The pictures could not be drawn.\n${r.stdout}\n${r.stderr}`);
const now = JSON.parse(line);
const sum = (q) => Object.values(q.ms).reduce((a, b) => a + b, 0);

console.log(`${SCENES[scene].join(', ')}: middle of ${COUNT - WARM} pictures, without cooling pauses\n`);
console.log(`${'part'.padEnd(26)}${before ? '  before' : ''}   ms  share   draws  triangles`);
for (const [part, ms] of Object.entries(now.ms)) console.log(`${part.padEnd(26)}${before ? (before.ms[part] ?? 0).toFixed(0).padStart(8) : ''}${ms.toFixed(0).padStart(5)}${`${((100 * ms) / sum(now)).toFixed(0)}%`.padStart(7)}${now.draws[part] ? `${String(now.draws[part][0]).padStart(8)}${`${(now.draws[part][1] / 1e6).toFixed(2)} M`.padStart(11)}` : ''}`);
console.log(`${'together'.padEnd(26)}${before ? sum(before).toFixed(0).padStart(8) : ''}${sum(now).toFixed(0).padStart(5)}`);
console.log(`The scene was ready after ${/ready after (\d+)/.exec(r.stdout)[1]} s.`);

if (keep) {
  fs.writeFileSync(beforeFile, JSON.stringify({ plan, at, ...now }));
  console.log('Kept as "before".');
} else {
  if (before) {
    const change = (100 * (sum(now) - sum(before))) / sum(before);
    console.log(`\nTime: ${change > 0 ? '+' : ''}${change.toFixed(0)}%. A warm computer is slower: below 20% look at the single part that you changed, and measure twice.`);
    const alike = at.map((t) => {
      const q = spawnSync(ffmpeg, ['-hide_banner', '-i', picture(`speed-before-${scene}`, t), '-i', picture(name, t), '-lavfi', 'psnr', '-f', 'null', '-'], { encoding: 'utf8' });
      const m = / average:(inf|[\d.]+)/.exec(q.stderr);
      if (!m) throw new Error('Two pictures could not be compared. Make a new "before" with --keep.');
      return [m[1] === 'inf' ? 99 : Number(m[1]), t];
    }).sort((a, b) => a[0] - b[0]);
    const [worst, t] = alike[0];
    console.log(`Look: ${worst >= 60 ? 'the same' : worst >= 42 ? 'nearly the same, hard to see' : 'DIFFERENT'} (least alike: ${worst.toFixed(0)} dB at ${t} s; ${alike.filter(([q]) => q >= 60).length} of ${COUNT} are the same).`);
    if (worst < 60) {
      const sheet = path.join(stills, `speed-difference-${scene}.jpg`);
      spawnSync(ffmpeg, ['-v', 'error', '-y', '-i', picture(`speed-before-${scene}`, t), '-i', picture(name, t), '-filter_complex', '[0:v]format=gbrp,split[a][c];[1:v]format=gbrp,split[b][d];[c][d]blend=all_mode=difference,lutrgb=r=val*6:g=val*6:b=val*6[e];[a][b][e]hstack=inputs=3,scale=1620:-2', '-frames:v', '1', sheet]);
      console.log(`Before, now, and the difference made 6 times stronger: ${sheet}`);
    }
  }
  for (const t of at) fs.unlinkSync(picture(name, t));
}
