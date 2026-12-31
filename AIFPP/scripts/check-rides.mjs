// Builds many rides without drawing them. Every ending must work in every place that it fits.
import { AVOIDED, ENDINGS, EVENTS, INCIDENTS, INCIDENT_CHANCE, PAIRS, PLACES, timesOf, weathersOf } from '../src/places.js';
import { RIDING, makeRide, problemsOf } from '../src/story.js';
import { makePlan, ENDING_GAP, HITS, MOST, QUIET } from '../src/planner.js';

const bad = {};
let tried = 0;
let good = 0;
let n = 1;
for (const pair of PAIRS) {
  const [ending, place] = pair.split('|');
  const road = PLACES[place].roads.find((r) => ENDINGS[ending].roads.includes(r));
  const [e, p] = [ENDINGS[ending], PLACES[place]];
  const [times, weathers] = [timesOf(e, p), weathersOf(e, p)];
  let ok = 0;
  let all = 0;
  // the rider crashes, the rider gets through, and the same thing in the middle of another ride
  for (const way of ['crash', 'avoid', ...(INCIDENTS[ending] ? ['on the way'] : [])]) for (let i = 0; i < 3; i++) {
    n++;
    const mid = way === 'on the way';
    const plan = { seed: n * 7919, ending: mid ? (ending === 'oil' ? 'boxes' : 'oil') : ending, outcome: mid ? 'crash' : way, place, road, events: ['view', ...(mid ? [ending] : [])], twist: mid ? 'crash' : e.twists[i % e.twists.length], time: times[i % times.length], weather: weathers[i % weathers.length], pauses: mid ? [7, 8, 13] : [8, 13] };
    const list = problemsOf(makeRide(plan));
    tried++;
    all++;
    if (!list.length) ok++;
    for (const q of list) {
      const key = `${ending} ${way}: ${q.replace(/\d+-/g, '').replace(/[\d.]+ s/g, '# s')}`;
      bad[key] = (bad[key] ?? 0) + 1;
    }
  }
  good += ok;
  if (ok < all / 3) {
    console.log(`${pair}: only ${ok} of ${all} are good`);
    process.exitCode = 1;
  }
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
const count = INCIDENT_CHANCE.map(() => 0);
for (const h of history) count[h.events.filter((q) => EVENTS[q].scare).length]++;
const twice = history.filter((h) => new Set(h.events).size < h.events.length || h.events.some((q) => EVENTS[q].like === h.ending)).length;
console.log(`rides with 0 to 3 incidents: ${count.join(', ')} (expected ${INCIDENT_CHANCE.map((p) => p * 0.6).join(', ')}); ${twice} rides show something twice; ${history.filter((h) => h.outcome === 'avoid').length} of 60 end well (${AVOIDED * 100}% expected)`);
// the calm: how long nothing dangerous happens, and how much of a ride that is
let [least, calmest, busiest] = [Infinity, 0, 1];
for (const h of history) {
  const ride = makeRide(h);
  const scares = ride.marks.filter((m) => EVENTS[m.name].scare);
  let from = RIDING;
  for (const m of [...scares, { from: ride.endingAt, to: ride.hit }]) {
    least = Math.min(least, m.from - from);
    from = m.to;
  }
  const share = 1 - scares.reduce((sum, m) => sum + m.to - m.from, ride.hit - ride.endingAt) / ride.hit;
  [calmest, busiest] = [Math.max(calmest, share), Math.min(busiest, share)];
}
console.log(`at least ${least.toFixed(1)} s of normal riding before every incident; ${(busiest * 100).toFixed(0)}-${(calmest * 100).toFixed(0)}% of a ride is normal riding`);
const hits = history.map((h) => h.hit);
const near = hits.filter((q, i) => i && Math.abs(q - hits[i - 1]) < 5).length;
const plain = history.map((h) => h.pauses.reduce((a, b) => a + b, 0));
const menus = history.filter((h) => h.menu).length;
const parts = [50, 60, 70, 80, 90].map((q) => `${q}s: ${hits.filter((v) => v >= q && v < q + 10).length}`);
console.log(`the last accident comes in second ${Math.min(...hits)}-${Math.max(...hits)} (${parts.join(', ')}), ${near} times nearly as in the video before; at most ${Math.max(...history.map((h) => h.events.length))} moments; plain riding ${Math.min(...plain).toFixed(0)}-${Math.max(...plain).toFixed(0)} s; ${menus} of 60 with the menu`);
if (history.some((h) => h.events.length > MOST) || Math.min(...plain) < QUIET.all || Math.max(...hits) > HITS.road[1] + 12) process.exitCode = 1;
if (twice || least < QUIET.gap[0] - 0.5) process.exitCode = 1;
if (Math.min(...gaps) < ENDING_GAP[0] + 1 || alike || pairsSeen < 45) process.exitCode = 1;
