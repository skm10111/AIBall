// The order of the next videos, data/order.json. create.mjs takes the next line when you choose nothing, so chance no longer decides what comes first.
// node scripts/order.mjs                -> shows the order, checks it, and tells what the audience numbers say
// node scripts/order.mjs --new          -> makes a new order from the finished videos and the audience numbers (--count 12: so many videos)
// node scripts/order.mjs --off | --on   -> chance decides again | the order decides again
// You may also write into data/order.json by hand. A line needs only `intro` or `kind`; everything that is left out is chosen by chance.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ENDINGS, FUNNY, INTROS, PLACES, TIMES, WEATHERS } from '../src/places.js';
import { TESTS, makePlan } from '../src/planner.js';
import { random } from '../src/story.js';
import { readHistory } from './history.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const file = path.resolve(here, '../data/order.json');
const audienceFile = path.resolve(here, '../data/audience.json');

const BRIGHT = { times: ['day', 'sunset'], weathers: ['clear', 'wind'] };
/** The kinds of video. short: no accident on the way, no funny moment, and nothing long. joke: it has a funny moment. road: a long road, about 90 s. */
export const KINDS = {
  test: { name: 'Short and bright', ...BRIGHT, short: true },
  funny: { name: 'Funny', ...BRIGHT, joke: true },
  bright: { name: 'Bright', ...BRIGHT },
  night: { name: 'Night', times: ['night'], weathers: Object.keys(WEATHERS) },
  rough: { name: 'Bad weather', times: ['day', 'sunset'], weathers: ['rain', 'storm', 'snow'] },
  road: { name: 'Long road', times: Object.keys(TIMES), weathers: Object.keys(WEATHERS), road: true },
};
/** What comes after them, again and again. */
const TURN = ['funny', 'bright', 'night', 'bright', 'funny', 'rough', 'bright', 'road'];
/** The intros that begin. After them comes the one that was not shown for the longest time. */
const FIRST = ['truck-tv', 'leaflets', 'hungry-goat', 'billboard'];
const COUNT = 10;
/** So many good rides are compared for one line. */
const COMPARE = 10;
/** An audience number counts as much as its views. Before any views there are so many with the usual percent, so that 40 views do not decide. */
const USUAL = { views: 500, stayed: 38 };
/** YouTube, percent who stayed: from `keep` on the intros work, below `change` they do not. Together they need so many views. */
const GOAL = { views: 500, keep: 46, change: 41 };
const PLACE_GAP = 3;
const FIELDS = { intro: INTROS, ending: ENDINGS, place: PLACES, time: TIMES, weather: WEATHERS, kind: KINDS };

export function readOrder() {
  if (!fs.existsSync(file)) return { on: true, next: [] };
  const order = JSON.parse(fs.readFileSync(file, 'utf8')); // a damaged file must stop us, not be replaced
  if (!Array.isArray(order.next)) throw new Error('data/order.json has no list "next".');
  return order;
}
const save = (order) => {
  const next = `${file}.new`;
  fs.writeFileSync(next, `${JSON.stringify(order, null, 2)}\n`);
  fs.renameSync(next, file);
};

/** The last YouTube reading of each video that has one: { views, stayed } and what the video was like. */
function readings(history) {
  const { videos } = fs.existsSync(audienceFile) ? JSON.parse(fs.readFileSync(audienceFile, 'utf8')) : { videos: [] };
  return videos.flatMap((v) => {
    const y = v.numbers.findLast((n) => n.youtube?.views && n.youtube.stayed !== null)?.youtube;
    return y ? [{ ...v, intro: v.intro ?? history.find((h) => h.id === v.id)?.intro, views: y.views, stayed: y.stayed }] : [];
  });
}
const together = (list, base = { views: 0, stayed: 0 }) => {
  const views = list.reduce((n, v) => n + v.views, base.views);
  return views ? list.reduce((n, v) => n + v.views * v.stayed, base.views * base.stayed) / views : null;
};
/** How many percent will stay, as far as the numbers tell: the mean of place, time, weather and intro. */
const guess = (seen, plan) => ['place', 'time', 'weather', 'intro'].reduce((sum, k) => sum + together(seen.filter((v) => v[k] && v[k] === plan[k]), USUAL), 0) / 4;

/** The same light as in the videos before looks like a repeat. It weighs more than a small difference in the numbers. */
const SAME = { time: 0.6, weather: 0.4 };
const repeats = (history, plan) => history.slice(-2).reduce((sum, h) => sum + Object.entries(SAME).reduce((n, [k, p]) => n + (h[k] === plan[k] ? p : 0), 0), 0);

const rulesOf = (kind) => (KINDS[kind] ? { short: KINDS[kind].short, joke: KINDS[kind].joke, road: !!KINDS[kind].road } : {});
/** One line of the order: the best of several rides that would be possible now. */
function line(history, kind, seen, rnd) {
  const k = KINDS[kind];
  const shown = (i) => history.findLastIndex((h) => h.intro === i);
  const start = FIRST.find((i) => INTROS[i] && shown(i) < 0 && INTROS[i].times?.some((t) => k.times.includes(t)) !== false);
  const good = [];
  for (let i = 0; i < COMPARE * 5 && good.length < COMPARE; i++) {
    const pick = (list) => list[Math.floor(rnd() * list.length)];
    const wish = { time: pick(k.times), weather: pick(k.weathers), ...rulesOf(kind), ...(start && { intro: start }) };
    try {
      good.push(makePlan(history, wish, Math.floor(rnd() * 2 ** 31)));
    } catch {
      // this time and weather do not go together with the intro or with the rules
    }
  }
  if (!good.length) return null;
  // a time and weather that few places have can bring back the same place too early
  const other = good.filter((p) => !waits(p, history));
  if (other.length) good.splice(0, good.length, ...other);
  const oldest = Math.min(...good.map((p) => shown(p.intro)));
  // first the turn of the intros, then what the audience liked and what looks different
  const worth = (p) => guess(seen, p) - repeats(history, p);
  return good.filter((p) => shown(p.intro) === oldest).sort((a, b) => worth(b) - worth(a))[0];
}

/** Makes a new list. It counts on: finished test videos are not planned again. */
export function planOrder(history, count = COUNT) {
  const seen = readings(history);
  const rnd = random(history.length * 7919 + 17);
  const done = history.filter((h) => h.intro).length;
  const [all, next] = [[...history], []];
  for (let n = done; next.length < count && n < done + count * 2; n++) {
    const kind = n < TESTS ? 'test' : TURN[(n - TESTS) % TURN.length];
    const plan = line(all, kind, seen, rnd);
    if (!plan) continue;
    all.push(plan);
    next.push({ kind, intro: plan.intro, ending: plan.ending, place: plan.place, time: plan.time, weather: plan.weather });
  }
  return { on: true, made: new Date().toISOString().slice(0, 10), next };
}

/** What makePlan needs for a line of the order. */
export const wishOf = ({ kind, intro, ending, place, time, weather }) => ({ ...Object.fromEntries(Object.entries({ intro, ending, place, time, weather }).filter(([, v]) => v)), ...rulesOf(kind) });
/** A video that you chose yourself came in between: then the same place or ending must wait. */
const waits = (q, history) => history.slice(-PLACE_GAP).some((h) => h.place === q.place) || history.slice(-12).some((h) => h.ending === q.ending);

/** The next line, or null when chance decides. An empty list is filled again. */
export function nextInOrder(history) {
  let order = readOrder();
  if (order.on === false) return null;
  if (!order.next.length) save((order = planOrder(history)));
  return order.next.find((q) => !waits(q, history)) ?? order.next[0] ?? null;
}
/** Only a finished video takes its line away. */
export function doneInOrder(entry) {
  const order = readOrder();
  const key = JSON.stringify(entry);
  const i = order.next.findIndex((q) => JSON.stringify(q) === key);
  if (i >= 0) save({ ...order, next: order.next.filter((_, j) => j !== i) });
}

/** The plan for a line. When its parts no longer go together, it lets go of the less important ones. */
export function planFor(entry, history, seed, menu) {
  const wish = { ...wishOf(entry), menu };
  for (const leave of [[], ['ending'], ['ending', 'joke'], ['ending', 'joke', 'place'], ['ending', 'joke', 'place', 'road', 'time', 'weather']]) {
    try {
      return makePlan(history, Object.fromEntries(Object.entries(wish).filter(([k, v]) => v !== undefined && !leave.includes(k))), seed);
    } catch (e) {
      if (leave.length > 4) throw e;
    }
  }
}

function check(order, history) {
  const wrong = [];
  const all = [...history];
  order.next.forEach((q, i) => {
    const at = `Line ${i + 1}`;
    const unknown = Object.keys(FIELDS).filter((k) => q[k] && !Object.hasOwn(FIELDS[k], q[k]));
    if (unknown.length) return wrong.push(`${at}: unknown ${unknown.map((k) => `${k} "${q[k]}"`).join(', ')}`);
    if (waits(q, all)) wrong.push(`${at}: the same place or ending was shown shortly before`);
    try {
      all.push(makePlan(all, Object.fromEntries(Object.entries(wishOf(q)).filter(([, v]) => v !== undefined)), 900 + i));
    } catch (e) {
      wrong.push(`${at}: ${e.message}`);
      all.push(q);
    }
  });
  return wrong;
}

function verdict(history) {
  const seen = readings(history);
  const [fresh, old] = [seen.filter((v) => v.intro), seen.filter((v) => !v.intro)];
  const show = (list) => `${together(list).toFixed(0)}% stayed (${list.reduce((n, v) => n + v.views, 0)} views, ${list.length} videos)`;
  if (old.length) console.log(`\nYouTube, videos before the intros: ${show(old)}`);
  if (!fresh.length) return console.log(`No numbers for a video with an intro yet. The first ${TESTS} are a test: write their numbers into data/audience.json.`);
  console.log(`YouTube, videos with an intro:     ${show(fresh)}`);
  for (const v of fresh) console.log(`   ${String(v.stayed).padStart(3)}%  ${String(v.views).padStart(5)} views  ${v.intro}`);
  const [views, stayed] = [fresh.reduce((n, v) => n + v.views, 0), together(fresh)];
  if (fresh.length < TESTS || views < GOAL.views) return console.log(`Too early to judge: it needs ${TESTS} videos and ${GOAL.views} views together.`);
  console.log(stayed >= GOAL.keep ? 'The intros work. Go on like this.' : stayed >= GOAL.change ? `A little better. Make ${TESTS} more before you decide.` : 'The intros do not help enough. Try another kind of beginning.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const has = (n) => process.argv.includes(`--${n}`);
  const history = readHistory();
  if (has('off') || has('on')) save({ ...readOrder(), on: has('on') });
  if (has('new')) {
    const count = has('count') ? Number(process.argv[process.argv.indexOf('--count') + 1]) : COUNT;
    if (!(Number.isInteger(count) && count >= 1 && count <= 30)) throw new Error('--count must be a whole number from 1 to 30.');
    save(planOrder(history, count));
  }
  const order = readOrder();
  if (order.on === false) console.log('The order is off: chance decides. Switch it on with: npm run order -- --on\n');
  if (!order.next.length) console.log('The order is empty. The next video fills it, or: npm run order -- --new');
  else {
    const rows = order.next.map((q, i) => [String(i + 1), KINDS[q.kind]?.name ?? 'Free', INTROS[q.intro]?.name ?? 'Next in turn', PLACES[q.place]?.name ?? 'Any place', [TIMES[q.time], WEATHERS[q.weather]].filter(Boolean).join(', ') || 'Any', ENDINGS[q.ending]?.name ?? 'Any ending']);
    const head = ['', 'Kind', 'Beginning', 'Place', 'Light', 'Last accident'];
    const wide = head.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)));
    for (const r of [head, ...rows]) console.log(r.map((v, i) => v.padEnd(wide[i])).join('  ').trimEnd());
    const wrong = check(order, history);
    console.log(wrong.length ? `\n${wrong.join('\n')}` : '\nEvery line can be made, and nothing repeats too early.');
    if (wrong.length) process.exitCode = 1;
  }
  const never = Object.keys(INTROS).filter((k) => !history.some((h) => h.intro === k) && !order.next.some((q) => q.intro === k));
  if (never.length) console.log(`Not shown and not in the list yet: ${never.join(', ')}`);
  console.log(`Funny moments shown so far: ${Object.keys(FUNNY).filter((k) => history.some((h) => h.events?.includes(k))).join(', ') || 'none'}`);
  verdict(history);
}
