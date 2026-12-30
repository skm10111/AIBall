// What does the rider do, is it different from video to video, and does it move like a person? Measures it without drawing.
// node scripts/check-rider.mjs                      -> what the rider does in 100 videos, and movements that are too fast or too long
// node scripts/check-rider.mjs --pictures --show brake --place coast --time day   -> one sheet of pictures
// (--close = only the bike and the hands, larger; --seed 5 = another ride). The same words give the same ride, so before and after can be compared.
import { EVENTS, PLACES } from '../src/places.js';
import { makePlan } from '../src/planner.js';
import { RIDING, makeRide, problemsOf } from '../src/story.js';
import { drawSheet } from './sheet.mjs';

const VIDEOS = 100;
const STEP = 1 / 30;
const option = (n) => (process.argv.includes(`--${n}`) ? process.argv[process.argv.indexOf(`--${n}`) + 1] : undefined);
const has = (n) => process.argv.includes(n);
const middle = (l) => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)];

/** The same sums as in main.js: how hard the hands brake, and how far the bike leans. */
const slowing = (r, t) => -(r.speedKmh(t + 0.12) - r.speedKmh(t - 0.04)) / 3.6 / 0.16;
const lean = (r, t) => Math.min(0.4, Math.abs(r.push(t)));
/** How far the eyes are to the side of the road. In a hairpin the road 15 m ahead is far to the left or right, and looking there is no look away. */
const aside = (r, t) => {
  const s = r.bikeS(t);
  const [here, there] = [r.where(s, r.bikeX(t)), r.where(s + 15, r.bikeX(t))];
  const off = Math.atan2(there.x - here.x, here.z - there.z) - here.heading;
  const road = -Math.atan2(Math.sin(off), Math.cos(off)); // yaw: left is +
  const yaw = r.headYaw(t);
  return Math.max(0, yaw - Math.max(0, road), Math.min(0, road) - yaw);
};
/** What can be seen of the rider at second t. */
const DOES = {
  'looks at the land': (r, t) => aside(r, t) > 0.25 && r.zoom(t) < 1.4,
  'looks into the mirror': (r, t) => r.zoom(t) > 2.4 && Math.abs(r.headYaw(t)) > 0.3,
  'looks at the fuel': (r, t) => r.headPitch(t) < -0.35 && r.zoom(t) > 4,
  'fingers on the brake': (r, t) => slowing(r, t) > 3.6,
  'leans into a bend': (r, t) => lean(r, t) > 0.12,
  'lies down behind the meter': (r, t) => r.tuck(t) > 0.4,
  'uses the indicator': (r, t) => r.blinks.some(([a, b]) => t > a && t < b),
};

function measure() {
  const history = [];
  const shows = {};
  const [still, sorts, fast, long] = [[], [], [], []];
  for (let i = 0; i < VIDEOS; i++) {
    const plan = makePlan(history, {}, 5000 + i);
    history.push(plan);
    const ride = makeRide(plan);
    const done = new Set();
    let [quiet, longest, away] = [0, 0, 0];
    for (let t = RIDING; t < ride.endingAt; t += STEP) {
      let busy = false;
      for (const [name, is] of Object.entries(DOES)) if (is(ride, t)) {
        done.add(name);
        busy = true;
      }
      // things that the rider does with a hand, the body or the bike: { name, from, to } in ride.habits
      for (const h of ride.habits ?? []) if (t > h.from && t < h.to) {
        done.add(h.name);
        busy = true;
      }
      quiet = busy ? 0 : quiet + STEP;
      longest = Math.max(longest, quiet);
      const turn = Math.hypot(ride.headYaw(t + STEP) - ride.headYaw(t), ride.headPitch(t + STEP) - ride.headPitch(t)) / STEP;
      if (turn > 4) fast.push(`seed ${plan.seed}, ${t.toFixed(1)} s: ${turn.toFixed(1)} rad/s`);
      away = aside(ride, t) > 0.25 || ride.headPitch(t) < -0.35 ? away + STEP : 0;
      if (away > 4.5 && away - STEP <= 4.5) long.push(`seed ${plan.seed}, ${t.toFixed(1)} s`);
    }
    for (const d of done) shows[d] = (shows[d] ?? 0) + 1;
    sorts.push(done.size);
    still.push(longest);
  }
  console.log(`${VIDEOS} videos in a row, without the start and the last accident.\n\nWhat the rider does, and in how many videos:`);
  for (const name of new Set([...Object.keys(DOES), ...Object.keys(shows)])) console.log(`${String(Math.round((100 * (shows[name] ?? 0)) / VIDEOS)).padStart(4)}%  ${name}`);
  console.log(`\nIn one video (middle of all): ${middle(sorts)} different things, longest time in which the rider does nothing ${middle(still).toFixed(0)} s (most ${Math.max(...still).toFixed(0)} s)`);
  for (const [what, list] of [['Head turns faster than 4 rad/s', fast], ['Eyes away from the road for more than 4.5 s', long]]) {
    console.log(`${what}: ${list.length ? `${list.length} times` : 'never'}`);
    for (const q of list.slice(0, 5)) console.log(`        ${q}`);
  }
}

/** What to draw: the ordinary moment that contains it, and how strong it is at second t. `at`: fixed seconds. `calm`: the eyes are on the road. */
const SHOW = {
  start: { at: [0.2, 0.6, 1, 1.5, 2, 2.8, 4, 6] },
  ride: { event: 'view', calm: true },
  land: { event: 'view', best: (r, t) => Math.abs(r.headYaw(t)) },
  brake: { event: 'near-miss', best: slowing },
  lean: { event: 'view', best: lean },
  fast: { event: 'sprint', best: (r, t) => r.tuck(t) },
  fuel: { event: 'fuel', best: (r, t) => -r.headPitch(t) },
  mirror: { event: 'tailgate', best: (r, t) => r.zoom(t) * Math.abs(r.headYaw(t)) },
};

function pictures(show) {
  const habit = option('habit');
  const { best, at, calm } = SHOW[show];
  const event = option('event') ?? SHOW[show].event; // another ordinary moment, for a habit that belongs to it
  const e = EVENTS[event ?? 'view'];
  const fits = Object.keys(PLACES).filter((k) => (!e.at || e.at.includes(k)) && (!e.land || e.land.includes(PLACES[k].land)) && PLACES[k].roads.some((r) => e.roads.includes(r)));
  const place = option('place') ?? (fits.includes('coast') ? 'coast' : fits[0]);
  if (!fits.includes(place)) throw new Error(`"${show}" does not fit there. Choose one of: ${fits.join(', ')}`);
  const p = PLACES[place];
  const time = option('time') ?? (p.times.includes('day') ? 'day' : p.times[0]);
  const weather = option('weather') ?? p.weathers[0];
  if (!p.times.includes(time)) throw new Error(`Choose one of these times: ${p.times.join(', ')}`);
  if (!p.weathers.includes(weather)) throw new Error(`Choose one of these weathers: ${p.weathers.join(', ')}`);
  let ride;
  let act;
  for (let i = 1; i < 60; i++) {
    ride = makeRide({ seed: Number(option('seed') ?? 0) + i * 7919, ending: 'boxes', outcome: 'crash', twist: 'crash', place, road: p.roads.find((r) => e.roads.includes(r)), time, weather, events: [event ?? 'view'], pauses: [8, 13] });
    act = habit && ride.habits?.find((h) => h.name === habit && h.to < ride.endingAt);
    if (!problemsOf(ride).length && (!habit || act)) break;
  }
  if (habit && !act) throw new Error(`No ride with "${habit}" was found.`);
  let times = at;
  if (act) times = Array.from({ length: 8 }, (_, i) => act.from + ((act.to - act.from) * (i + 0.5)) / 8);
  else if (calm) {
    const list = [];
    for (let t = 10; t < ride.endingAt; t += STEP) if (Math.abs(ride.headYaw(t)) < 0.03 && ride.zoom(t) < 1.05 && ride.headPitch(t) > -0.25) list.push(t);
    times = Array.from({ length: 8 }, (_, i) => list[Math.floor((list.length * (i + 0.5)) / 8)]);
  } else if (best) {
    let m = 10;
    for (let t = 10; t < ride.endingAt; t += STEP) if (best(ride, t) > best(ride, m) + 1e-6) m = t;
    times = [-1.4, -0.9, -0.5, -0.2, 0.1, 0.5, 1, 1.6].map((u) => m + u);
  }
  const name = `rider-${habit ? habit.replace(/\W+/g, '-') : show}-${place}-${time}${option('seed') ? `-${option('seed')}` : ''}${has('--close') ? '-close' : ''}`;
  const sheet = drawSheet(ride.plan, name, times, has('--close') ? 'crop=1080:1000:0:920,scale=640:-2' : undefined);
  console.log(`\n${habit ?? show}, ${place}, ${ride.plan.road} road, ${time}, ${weather}; pictures at ${times.map((t) => t.toFixed(1)).join(', ')} s`);
  console.log(sheet);
}

if (has('--pictures')) {
  const show = option('show') ?? 'ride';
  if (!SHOW[show]) throw new Error(`Unknown "${show}". Choose one of: ${Object.keys(SHOW).join(', ')}`);
  pictures(show);
} else measure();
