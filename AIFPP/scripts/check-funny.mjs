// Do the funny moments take turns, and how often does a video have one? Works it out without drawing.
// node scripts/check-funny.mjs   -> 200 videos in a row, the rules of the rounds, and what your own videos have shown so far
// (one moment in every place, and its pictures: npm run traffic -- --try --event NAME, or --pictures --event NAME)
import { FUNNY, PLACES } from '../src/places.js';
import { jokeGap, jokeRound, makePlan, nextJoke } from '../src/planner.js';
import { random } from '../src/story.js';
import { readHistory } from './history.mjs';

const VIDEOS = 200;
const names = Object.keys(FUNNY);
let bad = 0;
const fail = (text) => (bad++, console.log(`WRONG  ${text}`));

/** Shown twice in one round, too soon again, or two rounds in the same order? */
function test(history, all, what) {
  const row = history.flatMap((h, i) => h.events.filter((e) => all.includes(e)).map((e) => ({ e, i })));
  const gap = jokeGap(all.length);
  const rounds = [];
  for (let i = 0; i < row.length; i += all.length) rounds.push(row.slice(i, i + all.length));
  for (const r of rounds) if (new Set(r.map((q) => q.e)).size < r.length) fail(`${what}: one comes twice in a round`);
  row.forEach((q, i) => row.slice(0, i).some((p) => p.e === q.e && q.i - p.i <= gap) && fail(`${what}: ${q.e} comes back after fewer than ${gap} other videos`));
  if (history.some((h) => h.events.filter((e) => all.includes(e)).length > 1)) fail(`${what}: two in one video`);
  if (all.length > 2) rounds.slice(1).forEach((r, i) => r.length === all.length && r.map((q) => q.e).join() === rounds[i].map((q) => q.e).join() && fail(`${what}: two rounds have the same order`));
  return rounds;
}

// the rules, with invented names: 2 to 12 of them, some fit only half of the videos
for (const n of [2, 3, 4, 5, 12]) {
  const all = Array.from({ length: n }, (_, i) => `joke-${i}`);
  const rnd = random(n);
  const history = [];
  for (let i = 0; i < 3000; i++) {
    const suit = all.filter((_, j) => j % 3 || rnd() < 0.5);
    const e = rnd() < 0.5 ? nextJoke(history, suit, rnd, all) : null;
    history.push({ events: e ? [e] : [] });
  }
  test(history, all, `${n} invented ones`);
}

const history = [];
for (let i = 0; i < VIDEOS; i++) history.push(makePlan(history, {}, 5000 + i));
const rounds = test(history, names, 'real ones');
const count = (e) => history.filter((h) => h.events.includes(e)).length;
const funny = history.filter((h) => h.events.some((e) => FUNNY[e]));
console.log(`${VIDEOS} videos in a row: ${Math.round((100 * funny.length) / VIDEOS)}% have a funny moment, ${rounds.length} rounds were begun\n\nin videos  chance  places  what`);
for (const e of names) console.log(`${String(Math.round((100 * count(e)) / VIDEOS)).padStart(8)}%  ${String(FUNNY[e].chance).padStart(5)}%  ${String(new Set(funny.filter((h) => h.events.includes(e)).map((h) => h.place)).size).padStart(3)}/${Object.keys(PLACES).length}  ${e}: ${FUNNY[e].name}`);
if (names.length > 1) for (const r of rounds.slice(0, 3)) console.log(`order: ${r.map((q) => q.e).join(', ')}`);
const mine = jokeRound(readHistory());
console.log(`\nYour finished videos: round ${mine.number}; shown in it: ${mine.shown.join(', ') || 'none yet'}; still to come: ${names.filter((e) => !mine.shown.includes(e)).join(', ')}`);
console.log(bad ? `${bad} mistakes` : 'The rules hold: no repeat before all were shown, and every round has a new order.');
if (bad) process.exitCode = 1;
