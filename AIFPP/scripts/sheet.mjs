// Draws eight seconds of a ride and puts them on one sheet of pictures, for the checks.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ffmpeg } from './computer.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/** `times`: eight seconds of the ride, four for each row. `fit`: another cut or size for each picture. Returns the file. */
export function drawSheet(plan, name, times, fit = 'scale=400:-2') {
  const dir = path.join(root, 'output/stills');
  fs.mkdirSync(dir, { recursive: true });
  const planFile = path.join(dir, `${name}.json`);
  fs.writeFileSync(planFile, JSON.stringify(plan));
  const at = times.map((t) => Math.round(t * 30) / 30);
  const r = spawnSync(process.execPath, [path.join(root, 'scripts/render.mjs'), '--plan', planFile, '--at', at.join(','), '--name', name], { stdio: 'inherit' });
  if (r.status) throw new Error('The pictures could not be drawn.');
  const files = at.map((t) => path.join(dir, `${name}-${t.toFixed(2)}.jpg`));
  const sheet = path.join(dir, `${name}.jpg`);
  const f = spawnSync(ffmpeg, ['-v', 'error', '-y', ...files.flatMap((q) => ['-i', q]), '-filter_complex', `${files.map((_, i) => `[${i}:v]${fit},setsar=1[p${i}]`).join(';')};${files.map((_, i) => `[p${i}]`).join('')}xstack=inputs=8:layout=${files.map((_, i) => `${['0', 'w0', 'w0+w1', 'w0+w1+w2'][i % 4]}_${i < 4 ? '0' : 'h0'}`).join('|')}`, '-frames:v', '1', sheet], { stdio: 'inherit' });
  if (f.status) throw new Error('The sheet could not be made.');
  for (const q of [...files, planFile]) fs.unlinkSync(q);
  return sheet;
}
