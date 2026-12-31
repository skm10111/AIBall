// How do the videos begin? Works it out without drawing.
// node scripts/check-intro.mjs                 -> 200 videos in a row: how often each intro comes, and whether they take turns
// node scripts/check-intro.mjs --try           -> builds every intro in every place, time and weather that it fits (--intro NAME: only this one)
// node scripts/check-intro.mjs --pictures --intro truck-tv   -> one sheet with the first seconds (--place, --time, --weather, --seed: another version)
import { INTROS, PLACES, introsFor } from '../src/places.js';
import { makePlan } from '../src/planner.js';
import { makeRide, problemsOf } from '../src/story.js';
import { readHistory } from './history.mjs';
import { drawSheet } from './sheet.mjs';

const VIDEOS = 200;
const option = (n) => (process.argv.includes(`--${n}`) ? process.argv[process.argv.indexOf(`--${n}`) + 1] : undefined);
const has = (n) => process.argv.includes(`--${n}`);
const names = Object.keys(INTROS);
const one = option('intro');
if (one && !names.includes(one)) throw new Error(`Unknown intro "${one}". Choose one of: ${names.join(', ')}`);
/** Every place, road, time and weather that exists. */
const all = Object.entries(PLACES).flatMap(([place, p]) => p.roads.flatMap((road) => p.times.flatMap((time) => p.weathers.map((weather) => ({ place, road, time, weather })))));
const rideWith = (intro, q, seed) => ({ ...q, seed, start: 'riding', intro, ending: 'boxes', outcome: 'crash', twist: 'crash', events: ['view'], pauses: [6, 13] });
const label = (q) => [q.place, q.road, q.time, q.weather].join(' ');

function measure() {
  let bad = 0;
  const fail = (text) => (bad++, console.log(`WRONG  ${text}`));
  const history = [];
  for (let i = 0; i < VIDEOS; i++) history.push(makePlan(history, {}, 5000 + i));
  history.forEach((h, i) => {
    if (!h.intro) return fail(`video ${i + 1} has no intro`);
    const before = history.findLastIndex((q, j) => j < i && q.intro === h.intro);
    if (before < 0) return;
    const since = history.slice(before + 1, i).map((q) => q.intro);
    const missing = introsFor(h).filter((k) => k !== h.intro && !since.includes(k));
    if (missing.length) fail(`${h.intro} comes back in video ${i + 1} before ${missing.join(', ')}`);
  });
  console.log(`${VIDEOS} videos in a row\n\nin videos  fits  what`);
  for (const k of names) console.log(`${String(Math.round((100 * history.filter((h) => h.intro === k).length) / VIDEOS)).padStart(8)}%  ${String(all.filter((q) => introsFor(q).includes(k)).length).padStart(2)}/${all.length}  ${k}: ${INTROS[k].name}`);
  const few = all.filter((q) => introsFor(q).length < 2);
  if (few.length) fail(`fewer than two intros for: ${few.map(label).join('; ')}`);
  const mine = readHistory().filter((h) => h.intro).map((h) => h.intro);
  console.log(`\nIn your finished videos: ${mine.join(', ') || 'none yet'}`);
  console.log(bad ? `${bad} mistakes` : 'The rules hold: none comes back before all others that fit were shown.');
  if (bad) process.exitCode = 1;
}

function tryAll() {
  for (const k of one ? [one] : names) {
    const found = {};
    let [good, count, turn] = [0, 0, 0];
    for (const q of all.filter((w) => introsFor(w).includes(k))) for (let i = 1; i <= 3; i++) {
      const ride = makeRide(rideWith(k, q, i * 7919));
      const problems = problemsOf(ride);
      for (let t = 0; t < 8; t += 0.05) turn = Math.max(turn, Math.hypot(ride.headYaw(t + 0.05) - ride.headYaw(t), ride.headPitch(t + 0.05) - ride.headPitch(t)) / 0.05);
      count++;
      if (!problems.length) good++;
      for (const p of problems) {
        const key = p.replace(/\d+-/g, '').replace(/[\d.]+ s/g, '# s');
        found[key] = (found[key] ?? 0) + 1;
      }
    }
    const weak = good < count * 0.9 || turn > 4;
    if (weak) process.exitCode = 1;
    console.log(`${weak ? 'WEAK' : 'ok  '}  ${k.padEnd(14)}${good}/${count} rides good, the head turns ${turn.toFixed(1)} rad/s at most`);
    for (const [p, n] of Object.entries(found)) console.log(`        ${n}x ${p}`);
  }
}

function pictures() {
  if (!one) throw new Error('Choose what to draw with --intro.');
  const wish = ['place', 'time', 'weather'].filter(option);
  const fit = all.filter((q) => introsFor(q).includes(one) && wish.every((k) => q[k] === option(k)));
  if (!fit.length) throw new Error(`"${one}" does not fit there. It fits: ${all.filter((q) => introsFor(q).includes(one)).map(label).join('; ')}`);
  const plan = rideWith(one, fit[0], 7919 + Number(option('seed') ?? 0));
  const times = option('at')?.split(',').map(Number) ?? [0, 0.5, 1, 1.6, 2.3, 3, 4, 5.6];
  if (times.length !== 8) throw new Error('--at needs eight seconds.');
  const sheet = drawSheet(plan, `intro-${one}-${plan.place}-${plan.time}${option('seed') ? `-${option('seed')}` : ''}`, times);
  console.log(`\n${one}: ${label(plan)}, pictures at ${times.join(', ')} s\n${sheet}`);
}

if (has('pictures')) pictures();
else if (has('try')) tryAll();
else measure();
