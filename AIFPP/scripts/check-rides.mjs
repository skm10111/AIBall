// Builds many rides without drawing them. Every ending must work in every place that it fits.
import { ENDINGS, PAIRS, PLACES } from '../src/places.js';
import { makeRide, problemsOf } from '../src/story.js';
import { makePlan, possibleEvents, ENDING_GAP } from '../src/planner.js';

const bad = {};
let tried = 0;
let good = 0;
let n = 1;
for (const pair of PAIRS) {
  const [ending, place] = pair.split('|');
  const road = PLACES[place].roads.find((r) => ENDINGS[ending].roads.includes(r));
  const pool = possibleEvents(ending, road, place);
  let ok = 0;
  for (let i = 0; i < 10; i++) {
    const events = [0, 1, 2].map((q) => pool[(n * 7 + i + q) % pool.length]);
    n++;
    const list = problemsOf(makeRide({ seed: n * 7919, ending, place, road, events: [...new Set(events)], twist: ENDINGS[ending].twists[i % ENDINGS[ending].twists.length], time: PLACES[place].times[0], weather: PLACES[place].weathers[0] }));
    tried++;
    if (!list.length) ok++;
    for (const p of list) {
      const key = `${ending} ${ENDINGS[ending].twists[i % ENDINGS[ending].twists.length]}: ${p.replace(/\d+-/g, '').replace(/[\d.]+ s/g, '# s')} [${events.join('>')}]`;
      bad[key] = (bad[key] ?? 0) + 1;
    }
  }
  good += ok;
  if (ok < 3) console.log(`${pair}: only ${ok} of 10 are good`);
}
console.log(`${PAIRS.length} pairs, ${good}/${tried} rides good at the first try`);
if (process.argv.includes('-v')) Object.entries(bad).sort((a, b) => b[1] - a[1]).slice(0, 40).forEach(([k, v]) => console.log(v, k));

// the history rules, over 60 videos in a row
const history = [];
const times = [];
for (let i = 0; i < 60; i++) {
  const plan = makePlan(history, {}, 1000 + i);
  times.push(makeRide(plan).end);
  history.push(plan);
}
const gaps = history.map((h, i) => i - history.findLastIndex((q, j) => j < i && q.ending === h.ending)).filter((g, i) => history.findIndex((q) => q.ending === history[i].ending) < i);
// every return of an ending must be in another place, and with another time or weather
const alike = history.filter((h, i) => {
  const b = history.slice(0, i).findLast((q) => q.ending === h.ending);
  return b && (b.place === h.place || (b.time === h.time && b.weather === h.weather));
}).length;
const pairsSeen = new Set(history.map((h) => `${h.ending}|${h.place}`)).size;
console.log(`60 videos in a row: the same ending returns after ${Math.min(...gaps)} videos or more (${ENDING_GAP.join(' or ')} others in between), ${alike} returns look like the time before, ${pairsSeen} different ending and place pairs, length ${Math.min(...times).toFixed(0)}-${Math.max(...times).toFixed(0)} s`);
if (Math.min(...gaps) < ENDING_GAP[0] + 1 || alike || pairsSeen < 45) process.exitCode = 1;
