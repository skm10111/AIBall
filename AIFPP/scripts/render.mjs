// Draws one ride. The plan is a JSON file made by the planner (see create.mjs).
// node scripts/render.mjs --plan plan.json --sound sound.m4a --out video.mp4  -> the whole video
// node scripts/render.mjs --plan plan.json --at 3,11,hit --name forest        -> only single pictures, output/stills/*.jpg
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chrome, encoderOf, ffmpeg, keepCool, lengthOf } from './computer.mjs';
import { FPS, makeRide } from '../src/story.js';

const option = (name) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : null);
// --parts: measure where the time goes, after so many pictures
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const parts = option('--parts');
const plan = JSON.parse(fs.readFileSync(option('--plan'), 'utf8'));
const { end: END, hit: HIT, shown: SHOWN } = makeRide(plan); // SHOWN: the last second with a picture
const sound = option('--sound');
const name = option('--name') ?? 'still';
const stills = option('--at')?.split(',').map((q) => (q.startsWith('hit') ? HIT + Number(q.slice(3) || 0) - 0.034 : Number(q))) ?? null;
const PORT = Number(option('--port') ?? 5198);
const DEBUG = PORT + 4181;
const out = path.join(root, 'output');
fs.mkdirSync(path.join(out, 'stills'), { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

let encoder = null;
let count = 0;
let failed = null;
const file = option('--out');
// --frames: only the first pictures, to try things out
const total = Math.min(Math.round(SHOWN * FPS), Number(option('--frames') ?? 1e9));
// --title: a finished clip that is put in front of the ride
const title = option('--title');
const seconds = (option('--frames') ? total / FPS : END) + (title ? lengthOf(title) : 0);
os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL); // other programs go first
const cooler = keepCool(option('--power') ?? 'cool');
if (!stills) {
  // pictures up to the hit (or until the eyes close), then black; the sound track runs over both
  const { name: maker, format, args } = encoderOf();
  console.log('video file made by:', maker);
  encoder = spawn(ffmpeg, ['-v', 'error', '-y', '-filter_complex_threads', '1', '-threads', '1', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(FPS), '-i', '-', '-i', sound, ...(title ? ['-i', title] : []), '-filter_complex', `[0:v]scale=out_color_matrix=bt709:out_range=tv,format=${format},tpad=stop_mode=add:stop_duration=${END - SHOWN}:color=black,setsar=1[${title ? 'ride' : 'v'}]${title ? `;[2:v]fps=${FPS},format=${format},setsar=1[t];[2:a]aresample=48000,aformat=channel_layouts=mono[ta];[1:a]aresample=48000,aformat=channel_layouts=mono[ra];[t][ta][ride][ra]concat=n=2:v=1:a=1[v][a]` : ''}`, '-map', '[v]', '-map', title ? '[a]' : '1:a', '-t', String(seconds), ...args, '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', file], { stdio: ['pipe', 'inherit', 'inherit'] });
  encoder.stdin.on('error', (e) => (failed = e));
}
const server = http.createServer((req, res) => {
  if (req.method === 'POST') {
    const parts = [];
    req.on('data', (d) => parts.push(d)).on('end', async () => {
      const data = Buffer.concat(parts);
      const name = req.url.split('/').pop();
      if (stills) fs.writeFileSync(path.join(out, 'stills', `${name}.jpg`), data);
      else if (+name !== count) failed = new Error(`frame ${name} arrived out of order`);
      else if (!encoder.stdin.write(data)) await new Promise((r) => encoder.stdin.once('drain', r));
      count++;
      await cooler.pause(() => !!failed);
      res.end('ok');
    });
    return;
  }
  if (req.url === '/plan.json') return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(plan));
  const p = path.join(root, req.url === '/' ? 'src/index.html' : decodeURIComponent(req.url.split('?')[0]));
  const allowed = [path.join(root, 'src'), path.join(root, 'node_modules'), path.join(root, 'textures')].some((d) => p.startsWith(d + path.sep));
  if (!allowed || !fs.existsSync(p)) return res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': p.endsWith('.js') ? 'text/javascript' : p.endsWith('.jpg') ? 'image/jpeg' : p.endsWith('.hdr') ? 'application/octet-stream' : 'text/html' }).end(fs.readFileSync(p));
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
const browser = spawn(chrome, ['--headless=new', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-background-timer-throttling', `--user-data-dir=${path.join(root, '.chrome', String(PORT))}`, `--remote-debugging-port=${DEBUG}`, '--window-size=700,1000', `http://127.0.0.1:${PORT}/`], { stdio: 'ignore' });
// the page's Stop button, or the program that started us has gone
process.on('message', (m) => m === 'stop' && (failed = new Error('stopped')));
process.on('disconnect', () => (failed ??= new Error('stopped')));
try {
  let tab;
  for (let i = 0; i < 120 && !tab; i++) {
    await wait(300);
    tab = await fetch(`http://127.0.0.1:${DEBUG}/json`).then((r) => r.json()).then((l) => l.find((x) => x.type === 'page' && x.url.includes(String(PORT)))).catch(() => null);
  }
  if (!tab) throw new Error('Chrome did not start');
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const pending = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.method === 'Runtime.consoleAPICalled' && /error|warning/.test(m.params.type)) console.log('page:', String(m.params.args[0]?.value).slice(0, 1500));
    pending.get(m.id)?.(m.result);
  };
  const call = (method, params = {}) => new Promise((r) => (pending.set(++id, r), ws.send(JSON.stringify({ id, method, params }))));
  await call('Runtime.enable');
  const js = async (expression, awaitPromise = false) => {
    const r = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  const t0 = Date.now();
  console.log('building the scene');
  while (!(await js('!!window.ready'))) {
    const bad = failed ?? (await js('window.failed'));
    if (bad) throw new Error(bad.message ?? bad);
    if (Date.now() - t0 > 120000) throw new Error('the scene did not load');
    await wait(400);
  }
  console.log(`scene ready after ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  const t1 = Date.now();
  if (stills) {
    const list = [];
    const middle = (a) => a.sort((x, y) => x - y)[a.length >> 1];
    for (const [i, t] of stills.entries()) {
      if (parts) await js('window.timing = { ms: {}, draws: {} }, 0');
      await js(`window.send(${t}, '${name}-${name.startsWith('hook-') ? i : t.toFixed(2)}')`, true);
      if (parts && i >= Number(parts)) list.push(JSON.parse(await js('JSON.stringify(window.timing)')));
    }
    if (parts) {
      const ms = Object.fromEntries(Object.keys(list[0].ms).map((k) => [k, middle(list.map((q) => q.ms[k]))]));
      console.log(`parts ${JSON.stringify({ ms, draws: list.at(-1).draws })}`);
    }
  }
  else {
    await js(`window.record(${total}), 0`);
    let last = -1;
    let still = 0;
    while (!(await js('!!window.finished'))) {
      const bad = failed ?? (await js('window.failed'));
      if (bad) throw new Error(bad.message ?? bad);
      still = count === last && !cooler.now.resting ? still + 1 : 0;
      if (still > 30) throw new Error(`stuck at frame ${count}`);
      last = count;
      const { load, temperature, resting } = cooler.now;
      console.log(`${count}/${total} frames, ${((Date.now() - t1) / 1000).toFixed(0)} s, load ${load}, temperature ${temperature ?? 'unknown'}${resting ? ', cooling down' : ''}, rest ${cooler.rest.toFixed(0)} ms`);
      await wait(2000);
    }
    encoder.stdin.end();
    const code = await new Promise((r) => encoder.on('close', r));
    if (code) throw new Error('ffmpeg failed');
    console.log('saved', file);
  }
  console.log(`${((Date.now() - t1) / count).toFixed(0)} ms per picture`);
} catch (e) {
  console.error('FAILED', e.message);
  encoder?.kill();
  process.exitCode = 1;
} finally {
  cooler.end();
  browser.kill();
  server.close();
  setTimeout(() => process.exit(), 300);
}
