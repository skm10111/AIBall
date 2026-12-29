// Is each last accident a surprise, or does the viewer see it coming? Measures it without drawing.
// node scripts/check-surprise.mjs                     -> all accidents, the most predictable first
// node scripts/check-surprise.mjs --ending oil -v     -> one accident, with every sign that comes before it
// node scripts/check-surprise.mjs --series            -> signs that regular viewers can learn over many videos
// node scripts/check-surprise.mjs --ending oil --twist crash --pictures  -> draws the last seconds as one sheet
// All numbers are estimates from the plan of the ride. How it feels must be judged with the pictures and the sound.
import { ENDINGS } from '../src/places.js';
import { makePlan } from '../src/planner.js';
import { HALF, LENGTH, makeRide, visible } from '../src/story.js';
import { drawSheet } from './sheet.mjs';

/** Seconds between the first clear sign and the moment it goes wrong. */
export const LIMITS = { short: 0.25, good: 1.5, late: 2.5 };
const RIDES = 18;
const STEP = 1 / 30;
const option = (n) => (process.argv.includes(`--${n}`) ? process.argv[process.argv.indexOf(`--${n}`) + 1] : undefined);
const has = (n) => process.argv.includes(n);

// sounds that say "danger", and sounds or changes that only make it tense
const ALARM = /^(horn-front|skid|bell|train-horn|reverse|crack|rockfall|stones|bang|gallop|dog-angry|bark|moo|side-swipe|beep|clank|splash|thump)/;
// in these versions a first danger passes and the second one is the hit: the first one is a trick, not a sign
const TRICK = ['second', 'few'];
// how far away flat things can be seen, in metres (estimates)
const FLAT = { water: 32, oil: 22, ice: 15, gravel: 42, manhole: 15, hump: 24, earth: 0 };
const median = (l) => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)];

/** The eyes are not on the road. */
const away = (ride, t) => {
  if (ride.zoom(t) > 2 || ride.headPitch(t) < -0.33 || Math.abs(ride.headYaw(t)) > 0.6) return true;
  return ride.glareAt(t) > 0.6;
};
/** What kind of look it is, or null. */
const glance = (ride, t) => {
  if (ride.headPitch(t) < -0.33 && ride.zoom(t) > 4) return 'look at the fuel';
  if (ride.zoom(t) > 2.4 && Math.abs(ride.headYaw(t)) > 0.3) return 'look into the mirror';
  return Math.abs(ride.headYaw(t)) > 0.8 ? 'long look at the land' : null;
};
/** The second in which the accident can no longer be stopped: the hit, the fall or the drop. */
export const momentOf = (ride) => Math.min(ride.hit, ride.tumble?.from ?? Infinity, ride.drop?.from ?? Infinity);
/** How far the rider can see something, in metres. */
const sight = (ride, t, bright) => {
  let far = ride.plan.time === 'night' && !bright ? 45 : 160;
  if (ride.lampAt(t) < 0.3 && !bright) far = 4;
  if (ride.lightsOff && t > ride.lightsOff.from && !bright) far = Math.min(far, 14);
  for (const [k, v] of Object.entries(ride.veil(t))) if (k !== 'rain') far = Math.min(far, 160 - (160 - (bright ? 26 : 14)) * v);
  return far;
};
/** Would it hit us within 3.5 seconds if everything went on like this? */
const threatens = (ride, a, t) => {
  const d = 0.05;
  const rate = (f) => (f(t + d) - f(t - d)) / (2 * d);
  const ends = a.side ? [-HALF[a.kind], HALF[a.kind]] : LENGTH[a.kind].map((q) => q * a.dir);
  const gap = Math.min(...ends) + a.s(t) - ride.bikeS(t) - 1.1;
  if (Math.max(...ends) + a.s(t) < ride.bikeS(t) - 1.1) return false;
  const closing = rate(ride.bikeS) - rate(a.s);
  const time = gap <= 0 ? 0.5 : closing > 0.5 ? gap / closing : Infinity;
  // closing in on slower traffic is normal riding, until there is hardly time left
  const traffic = a.dir > 0 && !a.parked && !a.side && !a.crossing && !a.onRails;
  if (time > (traffic ? 1.2 : 3.5)) return false;
  const half = a.side ? LENGTH[a.kind][1] : HALF[a.kind];
  return Math.abs(a.x(t) + rate(a.x) * time - ride.bikeX(t)) < half + 0.45;
};

/** A car, van or truck in front of us stands between the eyes and something flat on the road. */
const covered = (ride, s, t) => ride.actors.some((a) => {
  if (!['car', 'van', 'truck'].includes(a.kind) || a.dir < 0 || a.side || a.crossing || t < a.on[0] || t > a.on[1]) return false;
  const rear = a.s(t) + LENGTH[a.kind][0];
  return rear > ride.bikeS(t) && rear < s && rear - ride.bikeS(t) < 20 && Math.abs(a.x(t) - ride.bikeX(t)) < 0.6;
});

/** All signs before the last accident: { at: seconds before the moment, kind, what }. kind "tense" says that something may come, not what. */
export function signsOf(ride) {
  const moment = momentOf(ride);
  const trick = TRICK.includes(ride.plan.twist);
  const from = Math.max(ride.endingAt, moment - (trick ? 1.1 : 12));
  const signs = [];
  const note = (t, kind, what) => t >= from && t <= moment + 0.01 && signs.push({ at: moment - t, kind, what });
  const last = ride.actors.filter((a) => a.last);
  const foes = last.length ? last : ride.actors.filter((a) => ['person', 'dog', 'ball', 'cow'].includes(a.kind));
  for (const a of foes) {
    let seen = 0;
    let first = null;
    for (let t = from; t < moment; t += STEP) {
      const far = a.s(t) - ride.bikeS(t);
      if (t < a.on[0] || far > sight(ride, t, a.bright || a.hazard) || away(ride, t) || !visible(ride, a, t)) continue;
      // it was in the way for a moment and then not any more, as in normal overtaking
      if (!threatens(ride, a, t)) {
        seen = 0;
        first = null;
        continue;
      }
      // three pictures are needed to notice it
      if (++seen === 3) first = t;
    }
    if (first !== null) note(first, 'see', `${a.kind} on a collision course`);
  }
  const flat = [
    ...ride.patches.map((p) => [p.kind, p.s, FLAT[p.kind] ?? 25, p.from ?? -1]),
    ...ride.holes.map((h) => ['hole', h.s, h.open ? 45 : 18, -1]),
    ...ride.things.filter((q) => ['works', 'danger'].includes(q.kind)).map((q) => [`${q.kind} sign`, q.s, 60, -1]),
  ];
  for (const [what, s, reach, since] of flat) {
    if (!reach || s < ride.bikeS(ride.endingAt)) continue;
    let seen = 0;
    for (let t = Math.max(from, since); t < moment; t += STEP) {
      const far = s - ride.bikeS(t);
      if (far < 0) break;
      if (far > Math.min(reach, sight(ride, t, false)) || away(ride, t) || (!what.endsWith('sign') && covered(ride, s, t))) continue;
      if (++seen === 3) {
        note(t, 'see', what);
        break;
      }
    }
  }
  // our own horn is normal before overtaking, and a far cow only sets the scene
  for (const q of ride.cues) if (ALARM.test(q.name)) note(q.at, q.name === 'moo-far' || (q.name === 'beep' && moment - q.at > 1.5) ? 'tense' : 'hear', q.name);
  for (let t = from; t < moment; t += STEP) if (ride.panic(t) > 0.3) {
    note(t, 'feel', 'the rider loses control or panics');
    break;
  }
  for (let t = from; t < moment; t += STEP) if (ride.speedKmh(t) - ride.speedKmh(t + 0.25) > 7) {
    note(t, 'feel', 'hard braking');
    break;
  }
  for (const w of ride.veils) note(w.from + 0.5, 'tense', `${w.kind} comes`);
  if (ride.lightsOff) note(ride.lightsOff.from, 'tense', 'the tunnel lights go off');
  if (ride.glare.length) for (let t = from; t < moment; t += STEP) if (ride.glareAt(t) > 0.5) {
    note(t, 'tense', 'blinded');
    break;
  }
  if (ride.lamp.length) for (let t = from; t < moment; t += STEP) if (ride.lampAt(t) < 0.5) {
    note(t, 'tense', 'the headlight goes out');
    break;
  }
  let look = null;
  for (let t = from; t < moment; t += STEP) {
    const now = glance(ride, t);
    if (now && now !== look) note(t, 'tense', now);
    look = now;
  }
  return signs.sort((a, b) => b.at - a.at);
}

const verdict = (lead) => (lead < LIMITS.short ? 'TOO SUDDEN' : lead <= LIMITS.good ? 'SURPRISE' : lead <= LIMITS.late ? 'BORDERLINE' : 'PREDICTABLE');
const clear = (signs) => signs.filter((s) => s.kind !== 'tense');
/** Rides that end with this accident, sorted by its versions. */
function ridesOf(ending, count = RIDES) {
  const out = {};
  for (let i = 0; i < count; i++) {
    const ride = makeRide(makePlan([], { ending, outcome: 'crash' }, 4000 + i * 131));
    (out[ride.plan.twist] ??= []).push(ride);
  }
  return out;
}

function table(endings) {
  const rows = [];
  for (const ending of endings) for (const [twist, rides] of Object.entries(ridesOf(ending))) {
    const all = rides.map(signsOf);
    const leads = all.map((s) => clear(s)[0]?.at ?? 0);
    const lead = median(leads);
    const typical = all[leads.indexOf(lead)];
    const tense = median(all.map((s) => s.find((q) => q.kind === 'tense')?.at ?? 0));
    rows.push({ name: `${ending}/${twist}`, lead, most: Math.max(...leads), tense, first: clear(typical)[0], typical });
  }
  rows.sort((a, b) => b.lead - a.lead);
  console.log('Seconds from the first clear sign to the moment it goes wrong (middle of several rides, and the most).');
  console.log('"tense" = seconds since something hinted that anything could happen. That is allowed.\n');
  for (const r of rows) {
    console.log(`${verdict(r.lead).padEnd(12)}${r.name.padEnd(24)}${r.lead.toFixed(1).padStart(5)} s  most ${r.most.toFixed(1).padStart(4)}  tense ${r.tense.toFixed(1).padStart(4)}  ${r.first ? `${r.first.kind}: ${r.first.what}` : 'no sign at all'}`);
    if (has('-v')) for (const s of r.typical) console.log(`${' '.repeat(14)}-${s.at.toFixed(2)} s  ${s.kind.padEnd(6)}${s.what}`);
  }
  const count = {};
  for (const r of rows) count[verdict(r.lead)] = (count[verdict(r.lead)] ?? 0) + 1;
  console.log(`\n${rows.length} versions: ${Object.entries(count).map(([k, v]) => `${v} ${k}`).join(', ')}`);
}

/** What a regular viewer can learn: how often is a sign followed by the last accident? */
function series(n = 250) {
  const seen = {};
  const history = [];
  for (let i = 0; i < n; i++) {
    const plan = makePlan(history, {}, 9000 + i);
    history.push(plan);
    const ride = makeRide(plan);
    if (ride.safe) continue;
    const moment = momentOf(ride);
    const add = (what, t) => {
      if (t < 9.6 || t > moment) return;
      const s = (seen[what] ??= { all: 0, bad: 0 });
      s.all++;
      if (moment - t < 4) s.bad++;
    };
    let look = null;
    for (let t = 9.6; t < moment; t += STEP) {
      const now = glance(ride, t);
      if (now && now !== look) add(now, t);
      look = now;
    }
    let before = {};
    for (const q of [...ride.cues].sort((a, b) => a.at - b.at)) {
      if (q.at - (before[q.name] ?? -9) > 3) add(`sound: ${q.name}`, q.at);
      before[q.name] = q.at;
    }
    for (const w of ride.veils) add(`weather: ${w.kind}`, w.from);
  }
  console.log(`${n} videos in a row. How often the last accident follows within 4 s of a sign:`);
  console.log('(a high share means that regular viewers can learn it; under about 40% it stays open)\n');
  for (const [what, s] of Object.entries(seen).filter(([, s]) => s.all >= 8).sort((a, b) => b[1].bad / b[1].all - a[1].bad / a[1].all)) console.log(`${String(Math.round((100 * s.bad) / s.all)).padStart(4)}%  ${what.padEnd(28)}${s.bad} of ${s.all}`);
}

/** The last seconds as one sheet of pictures. */
function pictures(ending, twist) {
  const rides = ridesOf(ending);
  const ride = rides[twist ?? Object.keys(rides)[0]]?.[0];
  if (!ride) throw new Error(`No ride with this version. Choose one of: ${Object.keys(rides).join(', ')}`);
  const name = `surprise-${ending}-${ride.plan.twist}`;
  const moment = momentOf(ride);
  const times = [-5, -3.5, -2.5, -1.8, -1.2, -0.8, -0.4, -0.1].map((u) => moment + u);
  const sheet = drawSheet(ride.plan, name, times);
  console.log(`\n${ending}/${ride.plan.twist}, ${ride.plan.place}, ${ride.plan.time}, ${ride.plan.weather}`);
  console.log('5, 3.5, 2.5, 1.8 s before the moment (upper row); 1.2, 0.8, 0.4, 0.1 s before it (lower row)');
  for (const s of signsOf(ride)) console.log(`  -${s.at.toFixed(2)} s  ${s.kind.padEnd(6)}${s.what}`);
  console.log(sheet);
}

const all = Object.keys(ENDINGS).filter((e) => !ENDINGS[e].retired);
const one = option('ending');
if (one && !all.includes(one)) throw new Error(`Unknown ending "${one}". Choose one of: ${all.join(', ')}`);
if (has('--series')) series();
else if (has('--pictures')) {
  if (!one) throw new Error('Choose which accident to draw with --ending.');
  pictures(one, option('twist'));
} else table(one ? [one] : all);
