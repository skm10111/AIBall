// Makes the opening title "Can you guess how it ends?": hook/title.mp4. Every new video starts with it.
// node scripts/make-hook.mjs            -> draws all incidents of hook/shots.json, then the title
// node scripts/make-hook.mjs --only train,deer -> draws only these incidents again
// node scripts/make-hook.mjs --title    -> only the title again, from the pictures of the last time
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FPS, random } from '../src/story.js';
import { chrome, ffmpeg } from './computer.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const stills = path.join(root, 'output/stills');
const work = path.join(root, 'output/hook');
fs.mkdirSync(work, { recursive: true });
const shots = JSON.parse(fs.readFileSync(path.join(root, 'hook/shots.json'), 'utf8'));
const SHOT = 12; // pictures of each incident
const CUTS = [6, 6, 5, 5, 4, 4, 3, 3, 3, 3, 2, 2, 2, 2]; // how long each one is shown: faster and faster
const WIDE = CUTS.reduce((a, b) => a + b); // from here on all incidents are seen together
const FRAMES = WIDE + 64;
const PORT = 5398;
const VOICE = 1.15; // how loud the voice is

if (!process.argv.includes('--title')) {
  const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1].split(',') : null;
  const todo = shots.filter((s) => !only || only.includes(s.name));
  const one = async (port) => {
    for (let s = todo.shift(); s; s = todo.shift()) {
      const plan = path.join(work, `${s.name}.json`);
      fs.writeFileSync(plan, JSON.stringify(s.plan));
      const at = Array.from({ length: SHOT }, (_, k) => (s.from + k / FPS).toFixed(4));
      const child = spawn(process.execPath, [path.join(root, 'scripts/render.mjs'), '--plan', plan, '--at', at.join(), '--name', `hook-${s.name}`, '--port', String(port), '--power', 'full'], { stdio: ['ignore', 'ignore', 'inherit'] });
      if (await new Promise((r) => child.on('close', r))) throw new Error(`${s.name} could not be drawn`);
      at.forEach((t, k) => fs.renameSync(path.join(stills, `hook-${s.name}-${k}.jpg`), path.join(work, `${s.name}-${k}.jpg`)));
      console.log('drawn:', s.name);
    }
  };
  await Promise.all([5198, 5298].map(one));
}

// --- the sound: a hit at every cut, a rising noise, a deep blow when the words land, and the voice ---
const SR = 48000;
const N = Math.round((FRAMES / FPS) * SR);
const out = new Float32Array(N);
const rnd = random(5);
const read = (file, filter) => {
  const b = execFileSync(ffmpeg, ['-v', 'error', '-i', path.join(root, 'sounds', file), '-af', filter, '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1e9 });
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
};
const play = (b, t0, length, gain, { from = 0, rate = 1, fade = 0.05 } = {}) => {
  for (let i = 0; i < length * SR; i++) {
    const [k, p] = [Math.round(t0 * SR) + i, Math.floor(from * SR + i * rate)];
    if (k < N && p < b.length) out[k] += b[p] * gain * Math.min(1, i / 100, (length * SR - i) / (fade * SR));
  }
};
const boom = (t0, gain, low, length) => {
  let p = 0;
  for (let i = 0; i < length * SR; i++) {
    const [k, u] = [Math.round(t0 * SR) + i, i / SR];
    p += (low + 75 * Math.exp(-u * 22)) / SR;
    if (k < N) out[k] += gain * Math.sin(p * 2 * Math.PI) * Math.exp((-u * 3.2) / length) * Math.min(1, i / 60, (length * SR - i) / 2000);
  }
};
const metal = read('hit-3-metal-bump.wav', 'highpass=f=90');
const crash = read('hit-2-heavy-long.wav', 'lowpass=f=5000');
const horn = read('horn-2-long-blast.wav', 'anull');
const engine = read('engine-3-large-bike-steady.wav', 'anull');
let f = 0;
CUTS.forEach((n, i) => {
  boom(f / FPS, 0.34, 48, 0.16);
  play(metal, f / FPS, Math.min(0.22, n / FPS + 0.06), 0.55 + 0.02 * i, { rate: 0.9 + 0.05 * i });
  f += n;
});
const land = (WIDE + 11) / FPS;
play(engine, 0, land, 0.5, { rate: 1.5 });
play(horn, 0.45, 0.35, 0.3, { from: 0.1 });
play(horn, WIDE / FPS - 0.35, 0.4, 0.34, { from: 0.1, rate: 1.12 });
let [slow, fast] = [0, 0];
for (let i = 0; i < land * SR; i++) {
  // noise that becomes louder and brighter until the words land
  const u = i / SR / land;
  const x = rnd() * 2 - 1;
  fast += (0.03 + 0.35 * u * u) * (x - fast);
  slow += 0.01 * (fast - slow);
  out[i] += (fast - slow) * 0.55 * u ** 2.5;
}
boom(land, 0.85, 38, 1.5);
play(crash, land, 1.3, 0.75, { rate: 0.8, fade: 0.9 });
for (const d of [0.75, 1.0]) boom(land + d, 0.4, 46, 0.3); // the heart
// the voice says the words when they appear; everything else becomes quieter under it
const voice = new Float32Array(N);
for (const [name, t0] of [['voice-1.wav', 5 / FPS], ['voice-2.wav', land + 0.04]]) {
  read(`../hook/${name}`, 'anull').forEach((x, i) => {
    const k = Math.round(t0 * SR) + i;
    if (k < N) voice[k] += x;
  });
}
const AHEAD = Math.round(0.02 * SR);
let speaking = 0;
for (let i = 0; i < N; i++) {
  const x = Math.abs(voice[Math.min(N - 1, i + AHEAD)]);
  speaking += (x - speaking) * (x > speaking ? 0.004 : 0.00012);
  out[i] = out[i] * (1 - 0.72 * Math.min(1, speaking / 0.12)) + voice[i] * VOICE;
}
for (let i = 0; i < N; i++) out[i] *= Math.min(1, (N - i) / (0.12 * SR));
const raw = path.join(work, 'title.f32');
fs.writeFileSync(raw, Buffer.from(out.buffer));

// --- the pictures ---
const file = path.join(root, 'hook/title.mp4');
const encoder = spawn(ffmpeg, ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(FPS), '-i', '-', '-f', 'f32le', '-ar', String(SR), '-ac', '1', '-i', raw, '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-crf', '15', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-af', 'alimiter=limit=0.8:level=false:attack=2:release=60', '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', '-t', String(FRAMES / FPS), file], { stdio: ['pipe', 'inherit', 'inherit'] });
let finish;
const finished = new Promise((r) => (finish = r));
const server = http.createServer((req, res) => {
  if (req.method === 'POST') {
    const parts = [];
    req.on('data', (d) => parts.push(d)).on('end', () => {
      if (req.url === '/finished') finish();
      else encoder.stdin.write(Buffer.concat(parts));
      res.end('ok');
    });
    return;
  }
  const shot = /^\/shot\/([\w-]+)\/(\d+)\.jpg$/.exec(req.url);
  if (req.url === '/') return res.writeHead(200, { 'Content-Type': 'text/html' }).end(fs.readFileSync(path.join(root, 'scripts/hook-page.html')));
  if (req.url === '/set.json') return res.end(JSON.stringify({ names: shots.map((s) => s.name), FRAMES, SHOT, CUTS, WIDE }));
  if (shot) return res.writeHead(200, { 'Content-Type': 'image/jpeg' }).end(fs.readFileSync(path.join(work, `${shot[1]}-${shot[2]}.jpg`)));
  res.writeHead(404).end();
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
const browser = spawn(chrome, ['--headless=new', '--disable-background-timer-throttling', `--user-data-dir=${path.join(root, '.chrome', String(PORT))}`, `--remote-debugging-port=${PORT + 4181}`, '--window-size=1080,1920', `http://127.0.0.1:${PORT}/`], { stdio: 'ignore' });
const late = setTimeout(() => (console.error('The title page did not finish.'), browser.kill(), process.exit(1)), 120000);
await finished;
clearTimeout(late);
encoder.stdin.end();
const code = await new Promise((r) => encoder.on('close', r));
browser.kill();
server.close();
if (code) throw new Error('ffmpeg failed');
console.log(`saved ${file}, ${(FRAMES / FPS).toFixed(1)} s`);
process.exit(0);
