// The page with the buttons: npm start, then open http://localhost:5210
// It listens on this computer only. Nothing starts by itself: a video is made when the button is pressed.
import { fork, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ENDINGS, EVENTS, INTROS, PAIRS, PLACES, TIMES, WEATHERS, introsFor } from '../src/places.js';
import { POWER, checkComputer, ffmpeg } from './computer.mjs';
import { readHistory, removeFromHistory, videoFile } from './history.mjs';
import { KINDS, readOrder } from './order.mjs';
import { musicFolder, songs } from './sound.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT ?? 5210);
const HOSTS = [`localhost:${PORT}`, `127.0.0.1:${PORT}`];
let job = null; // { stage, done, total, started, plan, error, finished }
let worker = null;

function start(choice) {
  const args = Object.entries(choice).flatMap(([k, v]) => [`--${k}`, v]);
  job = { stage: 'Planning', started: Date.now(), running: true, again: choice.again };
  const mine = job;
  let text = '';
  worker = fork(path.join(root, 'scripts/create.mjs'), args, { silent: true });
  worker.stderr.on('data', (d) => (text = (text + d).slice(-2000)));
  worker.stdout.resume();
  worker.on('message', (m) => {
    if (m.done && !mine.drawing) mine.drawing = Date.now();
    Object.assign(mine, m);
  });
  worker.on('close', (code) => {
    mine.running = false;
    worker = null;
    if (code && !mine.error) mine.error = text.match(/Error: (.*)/)?.[1] ?? 'The video could not be made.';
  });
}
/** Where each intro fits: "place|time|weather". */
const introSpots = Object.fromEntries(Object.keys(INTROS).map((k) => [k, Object.entries(PLACES).flatMap(([place, p]) => p.times.flatMap((time) => p.weathers.filter((weather) => p.roads.some((road) => introsFor({ place, road, time, weather }).includes(k))).map((weather) => [place, time, weather].join('|'))))]));
const names = (list) => Object.fromEntries(Object.entries(list).map(([k, v]) => [k, v.name ?? v]));
const json = (res, body, code = 200) => res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }).end(JSON.stringify(body));
const body = async (req, max) => {
  const parts = [];
  let size = 0;
  for await (const d of req) {
    if ((size += d.length) > max) throw new Error('The file is too big.');
    parts.push(d);
  }
  return Buffer.concat(parts);
};
/** Sends a file, also in parts, so that the player can jump. */
function send(req, res, file, type) {
  const size = fs.statSync(file).size;
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
  let [from, to] = [0, size - 1];
  if (range && (range[1] || range[2])) {
    from = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    to = range[1] && range[2] ? Math.min(size - 1, Number(range[2])) : size - 1;
    if (from > to) return res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end();
  }
  res.writeHead(range ? 206 : 200, { 'Content-Type': type, 'Content-Length': to - from + 1, 'Accept-Ranges': 'bytes', ...(range ? { 'Content-Range': `bytes ${from}-${to}/${size}` } : {}) });
  fs.createReadStream(file, { start: from, end: to }).on('error', () => res.destroy()).pipe(res);
}

const server = http.createServer(async (req, res) => {
  try {
    if (!HOSTS.includes(req.headers.host)) return res.writeHead(403).end();
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (req.method === 'POST') {
      // only our own page may press the buttons
      if (!HOSTS.some((h) => req.headers.origin === `http://${h}`)) return res.writeHead(403).end();
      if (url.pathname === '/api/create') {
        if (job?.running) return json(res, { error: 'A video is being made already.' }, 409);
        const wish = JSON.parse(await body(req, 5000));
        const choice = {};
        if (wish.again) {
          if (!readHistory().some((h) => h.id === wish.again)) return json(res, { error: 'This video is not in the list any more.' }, 404);
          choice.again = wish.again;
        }
        for (const [k, list] of [['ending', Object.keys(ENDINGS)], ['place', Object.keys(PLACES)], ['time', Object.keys(TIMES)], ['weather', Object.keys(WEATHERS)], ['song', ['none', ...songs()]], ['power', Object.keys(POWER)], ['title', ['yes', 'no']], ['intro', [...Object.keys(INTROS), 'none']], ['menu', ['yes', 'no']]]) {
          if (!wish[k]) continue;
          if (!list.includes(wish[k])) return json(res, { error: `Unknown ${k}.` }, 400);
          choice[k] = wish[k];
        }
        start(choice);
        return json(res, { ok: true });
      }
      if (url.pathname === '/api/delete') {
        const { id } = JSON.parse(await body(req, 5000));
        const entry = readHistory().find((h) => h.id === id);
        if (!entry) return json(res, { error: 'This video is not in the list any more.' }, 404);
        if (job?.running && job.again === id) return json(res, { error: 'This video is being made again. Stop that first.' }, 409);
        fs.rmSync(videoFile(entry), { force: true });
        removeFromHistory(id);
        return json(res, { ok: true });
      }
      if (url.pathname === '/api/stop') {
        if (worker?.connected) worker.send('stop');
        return json(res, { ok: true });
      }
      if (url.pathname === '/api/song') {
        const name = path.basename(url.searchParams.get('name') ?? '').replace(/[^\w .()-]/g, '_');
        if (!/^\w.*\.(mp3|wav|ogg|m4a|flac)$/i.test(name)) return json(res, { error: 'Choose an mp3, wav, ogg, m4a or flac file.' }, 400);
        const file = path.join(musicFolder, name);
        if (fs.existsSync(file)) return json(res, { error: 'A song with this name is already there.' }, 409);
        fs.writeFileSync(file, await body(req, 60e6), { flag: 'wx' });
        if (spawnSync(ffmpeg, ['-v', 'error', '-t', '5', '-i', file, '-vn', '-f', 'null', '-']).status !== 0) {
          fs.unlinkSync(file);
          return json(res, { error: 'This file is not a song that can be played.' }, 400);
        }
        return json(res, { ok: true, name });
      }
      return res.writeHead(404).end();
    }
    if (url.pathname === '/') return send(req, res, path.join(root, 'public/index.html'), 'text/html; charset=utf-8');
    if (url.pathname === '/api/state') {
      const history = readHistory().map((h) => ({ ...h, there: fs.existsSync(path.join(root, 'output', h.file)) }));
      const order = readOrder();
      return json(res, {
        order: { on: order.on !== false, next: order.next }, kinds: names(KINDS), intros: names(INTROS), introSpots,
        job, history, computer: checkComputer(), powers: names(POWER), songs: songs(), pairs: PAIRS,
        endings: names(ENDINGS), choices: Object.fromEntries(Object.entries(ENDINGS).filter(([, v]) => !v.retired).map(([k, v]) => [k, { times: v.times, weathers: v.weathers }])), places: names(PLACES), events: names(EVENTS), times: TIMES, weathers: WEATHERS,
        fits: Object.fromEntries(Object.entries(PLACES).map(([k, p]) => [k, { times: p.times, weathers: p.weathers }])),
      });
    }
    if (url.pathname === '/title.mp4' && fs.existsSync(path.join(root, 'hook/title.mp4'))) return send(req, res, path.join(root, 'hook/title.mp4'), 'video/mp4');
    const name = path.basename(decodeURIComponent(url.pathname));
    if (url.pathname.startsWith('/video/') && /^ride-[\d-]+\.mp4$/.test(name) && fs.existsSync(path.join(root, 'output', name))) return send(req, res, path.join(root, 'output', name), 'video/mp4');
    if (url.pathname.startsWith('/music/') && songs().includes(name)) return send(req, res, path.join(musicFolder, name), 'audio/mpeg');
    res.writeHead(404).end();
  } catch (e) {
    if (!res.headersSent) json(res, { error: e.message }, 400);
  }
});
server.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is busy. Is the page already open in another window?` : e.message);
  process.exit(1);
});
server.listen(PORT, '127.0.0.1', () => console.log(`Open http://localhost:${PORT}`));
