// What does the rider meet on the road, and is it different from video to video? Measures it without drawing.
// node scripts/check-traffic.mjs                    -> what 150 videos show, and how often
// node scripts/check-traffic.mjs --try              -> builds every ordinary moment in every place that it fits
// node scripts/check-traffic.mjs --try --event overtaken   -> only this one
// node scripts/check-traffic.mjs --pictures --event overtaken --place coast --time day   -> one sheet of pictures
// (--spread = pictures over the whole moment, --seed 5 = another version of it)
import { EVENTS, INCIDENTS, PLACES } from '../src/places.js';
import { makePlan } from '../src/planner.js';
import { RIDING, makeRide, problemsOf } from '../src/story.js';
import { drawSheet } from './sheet.mjs';

const VIDEOS = 150;
const option = (n) => (process.argv.includes(`--${n}`) ? process.argv[process.argv.indexOf(`--${n}`) + 1] : undefined);
const has = (n) => process.argv.includes(n);
const ROAD_USERS = ['car', 'van', 'truck', 'racer', 'superbike', 'biker', 'cyclist', 'cowcar', 'sofa', 'bathtub', 'haytrike', 'goattruck', 'jogger', 'rowboat', 'pianotruck', 'tractor'];
const middle = (l) => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)];
/** Every name that is not an incident of its own: ordinary moments and false alarms. */
const names = Object.keys(EVENTS).filter((e) => !INCIDENTS[e]);

/** What a road user does, as the rider sees it, and the second in which it is nearest. */
function meeting(ride, a) {
  const [from, to] = [Math.max(0, a.on[0]), Math.min(ride.hit, a.on[1])];
  if (to <= from) return null;
  let [near, best] = [from, Infinity];
  for (let t = from; t <= to; t += 0.1) {
    const d = Math.abs(a.s(t) - ride.bikeS(t));
    if (d < best) [near, best] = [t, d];
  }
  if (best > 60) return null;
  const gap = (t) => a.s(t) - ride.bikeS(t);
  const how = a.parked || a.side || a.crossing ? 'stands or crosses' : a.dir < 0 ? 'comes towards us' : gap(from) > 0 && gap(to) < 0 ? 'we pass it' : gap(from) < 0 && gap(to) > 0 ? 'passes us' : 'rides near us';
  return { t: near, what: `${a.kind} ${how}${a.ambient ? ' (other carriageway)' : ''}` };
}

function measure() {
  const history = [];
  const shows = {};
  const kinds = {};
  const [empty, met, sorts] = [[], [], []];
  for (let i = 0; i < VIDEOS; i++) {
    const plan = makePlan(history, {}, 5000 + i);
    history.push(plan);
    const ride = makeRide(plan);
    for (const e of new Set(plan.events)) if (!INCIDENTS[e]) shows[e] = (shows[e] ?? 0) + 1;
    const list = ride.actors.filter((a) => ROAD_USERS.includes(a.kind) && !a.last).map((a) => meeting(ride, a)).filter((m) => m && m.t < ride.endingAt).sort((a, b) => a.t - b.t);
    for (const w of new Set(list.map((m) => m.what))) kinds[w] = (kinds[w] ?? 0) + 1;
    const close = list.filter((m) => !m.what.includes('other carriageway'));
    met.push(close.length);
    sorts.push(new Set(close.map((m) => m.what)).size);
    let longest = 0;
    let last = RIDING;
    for (const t of [...close.map((m) => m.t), ride.endingAt]) {
      longest = Math.max(longest, t - last);
      last = Math.max(last, t);
    }
    empty.push(longest);
  }
  const share = (n) => `${String(Math.round((100 * n) / VIDEOS)).padStart(4)}%`;
  console.log(`${VIDEOS} videos in a row, without the last accident.\n\nWhat other road users do, and in how many videos:`);
  for (const [k, n] of Object.entries(kinds).sort((a, b) => b[1] - a[1])) console.log(`${share(n)}  ${k}`);
  console.log('\nMoments and false alarms, and in how many videos:');
  for (const e of names.sort((a, b) => (shows[b] ?? 0) - (shows[a] ?? 0))) console.log(`${share(shows[e] ?? 0)}  ${e.padEnd(14)}${EVENTS[e].name}${EVENTS[e].wild ? ' [wild]' : EVENTS[e].scare ? ' [false alarm]' : ''}`);
  console.log(`\nIn one video (middle of all): ${middle(met)} road users near us, ${middle(sorts)} different kinds of meeting, longest time with nobody ${middle(empty).toFixed(0)} s (most ${Math.max(...empty).toFixed(0)} s)`);
}

/** A ride with only this moment in it. */
function rideWith(event, place, road, seed, time, weather) {
  const p = PLACES[place];
  return { seed, ending: 'boxes', outcome: 'crash', twist: 'crash', place, road, time: time ?? p.times[seed % p.times.length], weather: weather ?? p.weathers[seed % p.weathers.length], events: [event], pauses: [6, 13] };
}
const placesOf = (event) => {
  const e = EVENTS[event];
  return Object.keys(PLACES).filter((k) => (!e.land || e.land.includes(PLACES[k].land)) && (!e.at || e.at.includes(k)) && PLACES[k].roads.some((r) => e.roads.includes(r)) && (!e.times || PLACES[k].times.some((t) => e.times.includes(t))) && (!e.weathers || PLACES[k].weathers.some((w) => e.weathers.includes(w))));
};
const choices = (event, place) => {
  const [e, p] = [EVENTS[event], PLACES[place]];
  return { roads: p.roads.filter((r) => e.roads.includes(r)), times: p.times.filter((t) => !e.times || e.times.includes(t)), weathers: p.weathers.filter((w) => !e.weathers || e.weathers.includes(w)) };
};

function tryAll(list) {
  let bad = 0;
  for (const event of list) {
    const found = {};
    let [good, all] = [0, 0];
    for (const place of placesOf(event)) {
      const { roads, times, weathers } = choices(event, place);
      for (const road of roads) for (let i = 1; i <= 6; i++) {
        const problems = problemsOf(makeRide(rideWith(event, place, road, i * 7919, times[i % times.length], weathers[i % weathers.length])));
        all++;
        if (!problems.length) good++;
        for (const q of problems) {
          const key = q.replace(/\d+-/g, '').replace(/[\d.]+ s/g, '# s');
          found[key] = (found[key] ?? 0) + 1;
        }
      }
    }
    // the planner tries again when a ride has a mistake, so a few are no problem
    const weak = good < all * 0.7;
    if (weak) bad++;
    console.log(`${weak ? 'WEAK' : 'ok  '}  ${event.padEnd(14)}${good}/${all} rides good, ${placesOf(event).length} places`);
    for (const [k, n] of Object.entries(found).sort((a, b) => b[1] - a[1]).slice(0, weak || has('-v') ? 4 : 0)) console.log(`        ${n}x ${k}`);
  }
  if (bad) process.exitCode = 1;
}

function pictures(event) {
  const place = option('place') ?? placesOf(event)[0];
  if (!placesOf(event).includes(place)) throw new Error(`"${event}" does not fit there. Choose one of: ${placesOf(event).join(', ')}`);
  const { roads, times, weathers } = choices(event, place);
  const time = option('time') ?? times[0];
  if (!times.includes(time)) throw new Error(`Choose one of these times: ${times.join(', ')}`);
  let ride;
  for (let i = 1; i < 40; i++) {
    ride = makeRide(rideWith(event, place, roads.at(-1), Number(option('seed') ?? 0) + i * 7919, time, weathers[0]));
    if (!problemsOf(ride).length) break;
  }
  const mark = ride.marks[0];
  // most pictures around the second in which somebody is nearest
  const near = ride.actors.filter((a) => ROAD_USERS.includes(a.kind) && !a.quiet && !a.ambient).map((a) => meeting(ride, a)?.t).filter((t) => t > mark.from && t < mark.to);
  // or around a greeting, or spread over the whole moment
  const greeting = ride.actors.find((a) => a.greet && a.greet[0] > mark.from && a.greet[0] < mark.to)?.greet;
  const m = greeting ? greeting[0] + 0.8 : near.length ? near[0] : (mark.from + mark.to) / 2;
  const at = has('--spread') ? Array.from({ length: 8 }, (_, i) => mark.from + ((mark.to - mark.from) * (i + 0.5)) / 8) : [-3, -2, -1.2, -0.6, -0.2, 0.3, 0.9, 1.8].map((u) => m + u);
  const sheet = drawSheet(ride.plan, `traffic-${event}-${place}${option('seed') ? `-${option('seed')}` : ''}`, at);
  console.log(`\n${event}, ${place}, ${ride.plan.road} road, ${time}, ${ride.plan.weather}; it lasts from ${mark.from.toFixed(1)} to ${mark.to.toFixed(1)} s`);
  if (has('--spread')) console.log('pictures at', at.map((t) => t.toFixed(1)).join(', '), 's');
  else console.log(`3, 2, 1.2, 0.6 s before the meeting at ${m.toFixed(1)} s (upper row); 0.2 s before, 0.3, 0.9, 1.8 s after it (lower row)`);
  console.log('sounds:', ride.cues.filter((q) => q.at > mark.from - 0.5 && q.at < mark.to).map((q) => `${q.name} ${(q.at - m).toFixed(1)}`).join(', ') || 'none');
  console.log(sheet);
}

const one = option('event');
if (one && !names.includes(one)) throw new Error(`Unknown moment "${one}". Choose one of: ${names.join(', ')}`);
if (has('--pictures')) {
  if (!one) throw new Error('Choose what to draw with --event.');
  pictures(one);
} else if (has('--try')) tryAll(one ? [one] : names);
else measure();
