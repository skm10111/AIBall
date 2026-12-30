// Which roads do the videos show, how often, and could one really ride them? Measures it without drawing.
// node scripts/check-roads.mjs                      -> what 100 videos show, and bends, slopes and bridges that are impossible
// node scripts/check-roads.mjs --map --event tunnel --place alps   -> the road of one ride from above, as a picture
// (--seed 5 = another ride). For pictures from the bike: check-traffic.mjs --pictures --spread --event NAME
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EVENTS, PLACES } from '../src/places.js';
import { makePlan } from '../src/planner.js';
import { RIDING, makeRide, problemsOf } from '../src/story.js';
import { ffmpeg } from './computer.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const VIDEOS = 100;
const STEP = 4; // metres
/**
 * What a rider on an old bike can do: sideways force in g, slope in percent, room under a bridge in metres.
 * `built`: the slope of roads in ride.ways. The hills of the plain road are steeper than real ones on purpose.
 */
const LIMITS = { force: 0.5, slope: 32, built: 12, room: 4.8 };
const option = (n) => (process.argv.includes(`--${n}`) ? process.argv[process.argv.indexOf(`--${n}`) + 1] : undefined);
const has = (n) => process.argv.includes(n);
const middle = (l) => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)];

/** The middle of the road at s metres, in the world. `ride.where` is there when a road can turn all the way round. */
const where = (ride, s) => ride.where?.(s, 0) ?? { x: ride.roadX(s), y: ride.roadY(s), z: -s };

/** The roads of a ride, in metres. New kinds are listed by the ride itself: { name, from, to } in ride.ways. */
function waysOf(ride) {
  const s = (t) => ride.bikeS(t);
  const list = [{ name: ride.wide ? 'highway, two carriageways' : 'two-lane road', from: 0, to: s(ride.endingAt) }];
  if (ride.tunnel) list.push({ name: 'tunnel', ...ride.tunnel });
  if (ride.sideRoad !== null) list.push({ name: 'side road comes in', from: ride.sideRoad - 30, to: ride.sideRoad + 10 });
  if (ride.rail) list.push({ name: 'railway beside the road', ...ride.rail });
  for (const c of ride.crossings) list.push({ name: 'railway crossing', from: c.s - 40, to: c.s + 10 });
  for (const b of ride.bridges) list.push({ name: 'broken bridge', from: b.s - b.half, to: b.s + b.half });
  if (ride.trail) list.push({ name: 'earth track beside the road', from: ride.trail.from, to: ride.trail.to });
  return [...list, ...(ride.ways ?? [])];
}

/** The ridden road, point by point: direction, bend, slope and speed. */
function pathOf(ride) {
  const end = ride.bikeS(ride.endingAt);
  const list = [];
  let t = RIDING;
  for (let s = ride.bikeS(RIDING); s < end; s += STEP) {
    while (t < ride.endingAt && ride.bikeS(t) < s) t += 1 / 30;
    const [a, p, b] = [where(ride, s - STEP), where(ride, s), where(ride, s + STEP)];
    const [one, two] = [Math.atan2(p.x - a.x, a.z - p.z), Math.atan2(b.x - p.x, p.z - b.z)];
    const long = Math.hypot(b.x - a.x, b.z - a.z) / 2;
    const turn = Math.atan2(Math.sin(two - one), Math.cos(two - one));
    const v = ride.speedKmh(t) / 3.6;
    list.push({ s, t, ...p, turn, bend: turn / long, slope: (100 * (b.y - a.y)) / (2 * long), force: (v * v * Math.abs(turn)) / long / 9.8 });
  }
  return list;
}

/** What a real road would never have. */
function impossible(path, ways = []) {
  const found = [];
  const worst = (key) => path.reduce((m, p) => (Math.abs(p[key]) > Math.abs(m[key]) ? p : m));
  const [f, h] = [worst('force'), worst('slope')];
  if (f.force > LIMITS.force) found.push(`too fast for the bend: ${f.force.toFixed(2)} g, radius ${Math.abs(1 / f.bend).toFixed(0)} m, at ${f.t.toFixed(1)} s`);
  if (Math.abs(h.slope) > LIMITS.slope) found.push(`too steep: ${h.slope.toFixed(0)}%, at ${h.t.toFixed(1)} s`);
  for (const w of ways) {
    const part = path.filter((p) => p.s > w.from && p.s < w.to);
    const top = Math.max(...part.map((p) => Math.abs(p.slope)));
    if (top > LIMITS.built) found.push(`${w.name} is too steep: ${top.toFixed(0)}%`);
  }
  // where the road crosses itself, one part must be high above the other
  for (let i = 0; i < path.length; i++) for (let j = i + 10; j < path.length; j++) {
    const [p, q] = [path[i], path[j]];
    if (Math.hypot(p.x - q.x, p.z - q.z) < 6 && Math.abs(p.y - q.y) < LIMITS.room) return [...found, `the road runs into itself at ${p.t.toFixed(1)} s and ${q.t.toFixed(1)} s, only ${Math.abs(p.y - q.y).toFixed(1)} m of height between`];
  }
  return found;
}

function measure() {
  const history = [];
  const shows = {};
  const bad = [];
  const [sorts, sharp, steep, turned, same] = [[], [], [], [], []];
  for (let i = 0; i < VIDEOS; i++) {
    const plan = makePlan(history, {}, 5000 + i);
    history.push(plan);
    const ride = makeRide(plan);
    const path = pathOf(ride);
    const [from, to] = [path[0].s, path.at(-1).s];
    const ways = waysOf(ride).filter((w) => w.to > from && w.from < to);
    const names = new Set(ways.map((w) => w.name));
    for (const n of names) shows[n] = (shows[n] ?? 0) + 1;
    sorts.push(names.size);
    sharp.push(1 / Math.max(...path.map((p) => Math.abs(p.bend))));
    steep.push(Math.max(...path.map((p) => Math.abs(p.slope))));
    let [angle, low, high] = [0, 0, 0];
    for (const p of path) {
      angle += p.turn;
      [low, high] = [Math.min(low, angle), Math.max(high, angle)];
    }
    turned.push(((high - low) * 180) / Math.PI);
    // the longest time in which only the plain road is seen
    let [quiet, longest] = [RIDING, 0];
    for (const p of path) {
      if (ways.slice(1).some((w) => p.s > w.from && p.s < w.to)) quiet = p.t;
      longest = Math.max(longest, p.t - quiet);
    }
    same.push(longest);
    for (const q of impossible(path, ride.ways)) bad.push(`seed ${plan.seed}, ${plan.place}: ${q}`);
  }
  console.log(`${VIDEOS} videos in a row, without the start and the last accident.\n\nRoads, and in how many videos:`);
  for (const [k, n] of Object.entries(shows).sort((a, b) => b[1] - a[1])) console.log(`${String(Math.round((100 * n) / VIDEOS)).padStart(4)}%  ${k}`);
  console.log(`\nIn one video (middle of all): ${middle(sorts)} kinds of road, longest time with only the plain road ${middle(same).toFixed(0)} s (most ${Math.max(...same).toFixed(0)} s)`);
  console.log(`The road turns by ${middle(turned).toFixed(0)} degrees in all (most ${Math.max(...turned).toFixed(0)}), sharpest bend: radius ${middle(sharp).toFixed(0)} m (least ${Math.min(...sharp).toFixed(0)}), steepest ${middle(steep).toFixed(0)}% (most ${Math.max(...steep).toFixed(0)}%)`);
  console.log(`Impossible roads: ${bad.length || 'none'}`);
  for (const q of bad.slice(0, 8)) console.log(`        ${q}`);
  if (bad.length) process.exitCode = 1;
}

/** One ride with only this moment, seen from above: blue is low, red is high, the special road is white, the roads of others are grey. */
function map(event) {
  const e = EVENTS[event];
  if (!e) throw new Error(`Unknown moment "${event}".`);
  const fits = Object.keys(PLACES).filter((k) => (!e.at || e.at.includes(k)) && (!e.land || e.land.includes(PLACES[k].land)) && PLACES[k].roads.some((r) => e.roads.includes(r)));
  const place = option('place') ?? fits[0];
  if (!fits.includes(place)) throw new Error(`"${event}" does not fit there. Choose one of: ${fits.join(', ')}`);
  const p = PLACES[place];
  const suits = (all, some) => all.find((q) => !some || some.includes(q));
  let ride;
  for (let i = 1; i < 40; i++) {
    ride = makeRide({ seed: Number(option('seed') ?? 0) + i * 7919, ending: 'boxes', outcome: 'crash', twist: 'crash', place, road: suits(p.roads, e.roads), time: suits(p.times, e.times), weather: suits(p.weathers, e.weathers), events: [event], pauses: [6, 13] });
    if (!problemsOf(ride).length) break;
  }
  const path = pathOf(ride);
  const ways = waysOf(ride).slice(1);
  const range = (key) => [Math.min(...path.map((q) => q[key])), Math.max(...path.map((q) => q[key]))];
  const [[x0, x1], [y0, y1], [z0, z1]] = ['x', 'y', 'z'].map(range);
  const SIZE = 900;
  const scale = (SIZE - 60) / Math.max(x1 - x0, z1 - z0);
  const dots = Buffer.alloc(SIZE * SIZE * 3, 28);
  const others = (ride.roads ?? []).flatMap((r) => Array.from({ length: Math.floor((r.to - r.from) / 3) }, (_, i) => ({ ...r.at(r.from + i * 3, r.shift), other: true })));
  if (ride.ramp) for (let s = 0; s < path.at(-1).s; s += 3) for (const x of [0, -13]) others.push({ ...ride.main.at(s, x), other: true });
  const order = [...path, ...others].sort((a, b) => a.y - b.y); // the upper road is drawn over the lower one
  for (const q of order) {
    const u = (q.y - y0) / Math.max(1, y1 - y0);
    const colour = q.other ? [110, 110, 110] : ways.some((w) => q.s > w.from && q.s < w.to) ? [255, 255, 255] : [60 + 195 * u, 120, 255 - 195 * u];
    const [cx, cy] = [SIZE / 2 + (q.x - (x0 + x1) / 2) * scale, SIZE / 2 + (q.z - (z0 + z1) / 2) * scale];
    const r = Math.max(2, 4.2 * scale);
    for (let y = Math.max(0, Math.floor(cy - r)); y < Math.min(SIZE, cy + r); y++) for (let x = Math.max(0, Math.floor(cx - r)); x < Math.min(SIZE, cx + r); x++) if (Math.hypot(x - cx, y - cy) < r) dots.set(colour, (y * SIZE + x) * 3);
  }
  const folder = resolve(ROOT, 'output/stills');
  mkdirSync(folder, { recursive: true });
  const file = resolve(folder, `road-${event}-${place}${option('seed') ? `-${option('seed')}` : ''}.png`);
  execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${SIZE}x${SIZE}`, '-i', '-', '-frames:v', '1', file], { input: dots });
  console.log(`${event}, ${place}, ${ride.plan.road} road: ${(path.at(-1).s - path[0].s).toFixed(0)} m, from low (blue) to high (red) ${(y1 - y0).toFixed(0)} m; white: ${ways.map((w) => `${w.name} ${w.from.toFixed(0)}-${w.to.toFixed(0)} m`).join(', ') || 'nothing special'}`);
  console.log(impossible(path, ride.ways).join('\n') || 'The road is possible.');
  console.log(file);
}

if (has('--map')) map(option('event') ?? 'tunnel');
else measure();
