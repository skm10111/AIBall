// Chooses the next ride so that it feels new, using the history of finished videos.
import { AVOIDED, ENDINGS, EVENTS, FUNNY, INCIDENT_CHANCE, INTROS, PAIRS, PLACES, WILD_CHANCE, fits, introsFor, timesOf, weathersOf } from './places.js';
import { MENU, makeRide, problemsOf, tooSteep, random } from './story.js';

/** So many other videos come before the same ending returns: 12 or 20, by chance. */
export const ENDING_GAP = [12, 20];
const PLACE_GAP = 3;
/** Seconds of plain riding, in which nothing happens: one calm stretch in each video, short gaps elsewhere, and so much in all at least. */
export const QUIET = { calm: [10, 11.5], gap: [5, 7], all: 20 };
/** Moments of every kind in one video, without the last accident. */
export const MOST = 3;
/**
 * The second of the last accident. Each video draws its own, so that nobody learns when it comes, and never one like in the video before (APART).
 * short: the test videos. road: with the loop onto the highway or the hairpins, which take long.
 */
export const HITS = { short: [50, 57], usual: [48, 80], road: [82, 100] };
const APART = 8;
/** Of the videos in a place that has such a long road, so many show it, 0 to 1. */
const ROAD_CHANCE = 0.1;
/** A short video has no moment that is longer than this, in seconds. */
const LONG = 12;
/** The first videos with an intro are alike: short, without a funny moment and without the menu. So their numbers tell something about the intro. */
export const TESTS = 4;
/** How long the video goes on after the hit, in seconds: these accidents are heard for longer. */
const LOUD = ['rocks', 'off-hill', 'train', 'logs', 'collapse', 'bridge', 'avalanche', 'mudslide', 'crossing'];
const TAIL = { usual: 2.5, loud: 3.5 };
const TRIES = 600;

const lastUse = (history, key, value) => {
  for (let i = history.length - 1; i >= 0; i--) if (history[i][key] === value) return history.length - 1 - i;
  return Infinity;
};
/** What can happen on the way: it must suit the road, the land, the time and the weather, and it is never the last accident itself. */
function possibleEvents(ending, road, place, time, weather) {
  return Object.keys(EVENTS).filter((k) => {
    const e = EVENTS[k];
    return e.roads.includes(road) && (!e.land || e.land.includes(PLACES[place].land)) && (!e.at || e.at.includes(place)) && (!e.times || !time || e.times.includes(time)) && (!e.weathers || !weather || e.weathers.includes(weather))
      && !e.notWith?.includes(ending) && e.like !== ending && !(e.group === 'weather' && ENDINGS[ending].group === 'weather');
  });
}
/** Two incidents that feel the same must not follow each other, and one ride has only one change of weather. */
const varied = (events, ending) => {
  const groups = events.map((e) => (EVENTS[e].scare ? EVENTS[e].group : null)).filter(Boolean);
  const likes = events.map((e) => EVENTS[e].like).filter(Boolean);
  return new Set(likes).size === likes.length && groups.filter((g) => g === 'weather').length < 2 && [...groups, ENDINGS[ending].group].every((g, i, all) => !g || g !== all[i - 1]);
};

/** So many other videos lie between two of the same funny moment. With two or three moments it is one, or their order could never change. */
export const jokeGap = (n) => (n === 2 || n === 3 ? 1 : 2);
/** The round of funny moments that is running: what it has shown so far, and the order of the round before. */
export function jokeRound(history, all = Object.keys(FUNNY)) {
  let [shown, before] = [[], []];
  let number = 1;
  for (const h of history) for (const e of h.events ?? []) {
    if (!all.includes(e)) continue;
    if (!shown.includes(e)) shown.push(e);
    if (shown.length === all.length) [before, shown, number] = [shown, [], number + 1];
  }
  return { number, shown, before };
}
/** The funny moment whose turn it is, out of those that `suit` this ride, or null. None returns before all others were shown. */
export function nextJoke(history, suit, rnd, all = Object.keys(FUNNY)) {
  const { shown, before } = jokeRound(history, all);
  const recent = history.slice(-jokeGap(all.length)).flatMap((h) => h.events ?? []);
  const left = all.filter((e) => suit.includes(e) && !shown.includes(e) && !recent.includes(e));
  // the last choice of a round: when everything came as in the round before, it now goes the other way
  const same = all.length > 2 && shown.length === all.length - 2 && shown.every((e, i) => e === before[i]);
  const list = same ? left.filter((e) => e !== before[shown.length]) : left;
  return list[Math.floor(rnd() * list.length)] ?? null;
}

/** The intro whose turn it is: out of those that `suit` this ride, the one that was not shown for the longest time. So none returns before all others that suit were shown. */
export function nextIntro(history, suit, rnd) {
  const last = (k) => history.findLastIndex((h) => h.intro === k);
  const first = Math.min(...suit.map(last));
  const list = suit.filter((k) => last(k) === first);
  return list[Math.floor(rnd() * list.length)] ?? null;
}

/** How long the plain riding is before each event, and before the last accident. */
function pace({ length: n }, rnd) {
  if (!n) return [QUIET.all];
  const between = ([low, high]) => low + (high - low) * rnd();
  // the calm stretch is never the first one: soon after the intro something happens
  const calm = 1 + Math.floor(rnd() * n);
  const pauses = Array.from({ length: n + 1 }, (_, i) => between(i === calm ? QUIET.calm : QUIET.gap));
  const missing = Math.max(0, QUIET.all - pauses.reduce((x, y) => x + y));
  return pauses.map((p, i) => Math.ceil((i === calm ? p : p + missing / n) * 10) / 10);
}

/** Whether the menu comes after the hit: about every second video, and never three alike in a row. undefined: it is not its turn yet, because the test videos have none. */
function nextMenu(history, { menu, short }, rnd) {
  if (menu) return menu === 'yes';
  if (short || history.filter((h) => h.intro).length < TESTS) return undefined;
  const last = history.filter((h) => h.menu !== undefined).slice(-2).map((h) => h.menu);
  return last.length === 2 && last[0] === last[1] ? !last[0] : rnd() < 0.5;
}

/** The same ride again, drawn with today's program. Only when it no longer works well, chance decides anew. */
export function remakePlan(old, rnd = Math.random) {
  const { ending, place, road, time, weather, seed } = old;
  // rides from before the quiet stretches keep two dangerous moments and no more than one loud one
  let [scares, wild] = [0, 0];
  // and what does not belong in this place, time or weather is left out
  const suits = PAIRS.includes(`${ending}|${place}`) ? possibleEvents(ending, road, place, time, weather) : [];
  const kept = old.events.filter((e) => suits.includes(e));
  const events = old.pauses ? kept : kept.filter((e) => (EVENTS[e]?.scare ? ++scares <= 2 : EVENTS[e]?.wild ? ++wild <= 1 : true));
  // older videos had their own versions in which the rider gets through
  const outcome = old.outcome ?? (old.twist === 'survive' ? 'avoid' : 'crash');
  const twist = outcome === 'avoid' ? ENDINGS[ending]?.twists[0] : old.twist ?? ENDINGS[ending]?.twists[0];
  if (!PAIRS.includes(`${ending}|${place}`)) throw new Error('This ending or place does not exist any more.');
  if (!timesOf(ENDINGS[ending], PLACES[place]).includes(time) || !weathersOf(ENDINGS[ending], PLACES[place]).includes(weather)) return makePlan([], { ending, place, outcome, ...(!old.intro && { intro: 'none' }) });
  const opening = { ...(old.start && { start: old.start }), ...(INTROS[old.intro] && { intro: old.intro }), ...(old.tail && { tail: old.tail }), ...(old.menu !== undefined && { menu: old.menu }), ...(old.hit && { hit: old.hit }) };
  const known = ENDINGS[ending].twists.includes(twist) && events.every((e) => EVENTS[e]);
  for (let i = 0; known && i < 200; i++) {
    const plan = { ...opening, twist, outcome, seed: i ? Math.floor(rnd() * 2 ** 31) : seed, ending, place, road, time, weather, events, pauses: old.pauses && kept.length === old.events.length ? old.pauses : pace(events, rnd) };
    if (!problemsOf(makeRide(plan)).length) return plan;
  }
  return makePlan([], { ending, place, time, weather, outcome, intro: INTROS[old.intro] ? old.intro : 'none' });
}

/**
 * `choice` may fix the ending, place, time, weather, funny moment, song, intro ('none': the ride begins without words) or menu ('yes', 'no'); everything else is chosen here.
 * The order of the next videos (order.mjs) uses three more. short: a test video, without an accident on the way, a funny moment or a long one. It always ends with a hit, and not with the deer, which has a scene of its own after it.
 * joke: it has the funny moment whose turn it is. road: true or false, with or without one of the long roads.
 */
export function makePlan(history, choice = {}, seed = Math.floor(Math.random() * 2 ** 31)) {
  const rnd = random(seed);
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  if (choice.ending && choice.place && !fits(choice.ending, choice.place)) throw new Error(`"${ENDINGS[choice.ending].name}" does not fit "${PLACES[choice.place].name}".`);
  const used = new Set(history.map((h) => `${h.ending}|${h.place}`));
  let pairs = PAIRS.map((p) => p.split('|')).filter(([e, p]) => (!choice.ending || e === choice.ending) && (!choice.place || p === choice.place));
  if (choice.weather || choice.time) pairs = pairs.filter(([e, p]) => (!choice.time || timesOf(ENDINGS[e], PLACES[p]).includes(choice.time)) && (!choice.weather || weathersOf(ENDINGS[e], PLACES[p]).includes(choice.weather)));
  if (choice.funny) pairs = pairs.filter(([e, p]) => PLACES[p].roads.some((r) => ENDINGS[e].roads.includes(r) && timesOf(ENDINGS[e], PLACES[p]).some((t) => weathersOf(ENDINGS[e], PLACES[p]).some((w) => (!choice.time || t === choice.time) && (!choice.weather || w === choice.weather) && possibleEvents(e, r, p, t, w).includes(choice.funny)))));
  if (choice.short && !choice.ending) pairs = pairs.filter(([e]) => e !== 'animal');
  if (choice.road) pairs = pairs.filter(([e, p]) => PLACES[p].roads.some((r) => ENDINGS[e].roads.includes(r) && possibleEvents(e, r, p, choice.time, choice.weather).some((k) => EVENTS[k].first)));
  if (INTROS[choice.intro]) pairs = pairs.filter(([e, p]) => PLACES[p].roads.some((r) => ENDINGS[e].roads.includes(r) && timesOf(ENDINGS[e], PLACES[p]).some((t) => weathersOf(ENDINGS[e], PLACES[p]).some((w) => (!choice.time || t === choice.time) && (!choice.weather || w === choice.weather) && introsFor({ place: p, road: r, time: t, weather: w }).includes(choice.intro)))));
  if (!pairs.length) throw new Error('This does not go together with the chosen time and weather. Choose another one, or leave it on "Surprise me".');
  // the last video with this ending: when it returns, it must look different
  const before = (e) => history.findLast((h) => h.ending === e);
  const gap = pick(ENDING_GAP);
  // the rules are loosened one by one only when nothing is left
  const rules = [
    ([e]) => choice.ending || lastUse(history, 'ending', e) >= gap,
    ([e, p]) => choice.place || before(e)?.place !== p,
    ([, p]) => choice.place || lastUse(history, 'place', p) >= PLACE_GAP,
    // a new place for this ending, until it was shown in all of its places
    ([e, p]) => !used.has(`${e}|${p}`) || pairs.every(([a, b]) => a !== e || used.has(`${a}|${b}`)),
  ];
  let list = pairs;
  for (const rule of rules) {
    const next = list.filter(rule);
    if (next.length) list = next;
  }
  if (!choice.ending) {
    // the longer an ending was not shown, the better its chance
    const waiting = [...new Set(list.map(([e]) => e))].map((e) => [e, Math.min(30, lastUse(history, 'ending', e)) ** 2]);
    let r = rnd() * waiting.reduce((sum, [, w]) => sum + w, 0);
    const ending = (waiting.find(([, w]) => (r -= w) < 0) ?? waiting.at(-1))[0];
    list = list.filter(([e]) => e === ending);
  }
  const [ending, place] = pick(list);
  const recent = history.slice(-4);
  const roads = PLACES[place].roads.filter((r) => ENDINGS[ending].roads.includes(r));
  const [times, weathers] = [timesOf(ENDINGS[ending], PLACES[place]), weathersOf(ENDINGS[ending], PLACES[place])];
  // separate draws: how many incidents, and how the last accident ends
  let luck = rnd() * 100;
  const drawn = Math.max(0, INCIDENT_CHANCE.findIndex((p) => (luck -= p) < 0));
  const outcome = choice.outcome ?? (rnd() < AVOIDED && !choice.short ? 'avoid' : 'crash');
  const loud = rnd() < WILD_CHANCE;
  // its own row of numbers, so that rides without a funny moment stay as they were
  const fun = random(seed ^ 0x3fa9c5);
  const smile = fun() * 100;
  const open = random(seed ^ 0x24d8e7);
  const close = random(seed ^ 0x51c3b9);
  const winding = !choice.short && (choice.road ?? close() < ROAD_CHANCE);
  const incidents = choice.short ? 0 : winding ? Math.min(1, drawn) : drawn;
  const menu = nextMenu(history, choice, close);
  // when the last accident comes; far from the one before
  const before1 = history.at(-1)?.hit;
  const second = ([low, high]) => {
    let s = low + (high - low) * close();
    for (let i = 0; i < 20 && Math.abs(s - before1) < APART && high - low > 2 * APART; i++) s = low + (high - low) * close();
    return s;
  };
  const aims = { usual: second(choice.short ? HITS.short : HITS.usual), road: second(HITS.road) };
  for (let i = 0; i < TRIES; i++) {
    const road = pick(roads);
    // the version of this ending that was not shown for the longest time
    const shown = history.filter((h) => h.ending === ending && h.outcome !== 'avoid').map((h) => h.twist);
    const old = (w) => shown.lastIndexOf(w);
    const fresh = [...ENDINGS[ending].twists].sort((a, b) => old(a) - old(b));
    const twist = pick(fresh.filter((w) => old(w) === old(fresh[0])));
    const base = { twist, outcome, seed: Math.floor(rnd() * 2 ** 31), ending, place, road, time: choice.time ?? pick(times), weather: choice.weather ?? pick(weathers), start: 'riding', tail: menu ? MENU.long : LOUD.includes(ending) ? TAIL.loud : TAIL.usual, ...(menu !== undefined && { menu }) };
    const intros = introsFor(base);
    if (choice.intro !== 'none') base.intro = INTROS[choice.intro] ? choice.intro : nextIntro(history, intros, open);
    if (base.intro && !intros.includes(base.intro)) continue;
    // another time of day or weather than the last time, if there is one and it was not chosen on the page
    const last = before(ending);
    if (last && last.time === base.time && last.weather === base.weather && ((!choice.time && times.length > 1) || (!choice.weather && weathers.length > 1))) continue;
    const all = possibleEvents(ending, road, place, base.time, base.weather);
    const roads2 = all.filter((e) => EVENTS[e].first);
    // when it does not work out with one, the ride goes on without
    const long = winding && roads2.length > 0 && (choice.road || i < TRIES / 2);
    if (choice.road && !long) continue;
    const pool = all.filter((e) => long || !EVENTS[e].first);
    // one that was not shown for a long time has a better chance
    const age = (e) => Math.min(6, 1 + [...history].reverse().findIndex((h) => h.events?.includes(e)) || 6);
    const draw = (list) => {
      const weight = (e) => age(e) * (EVENTS[e].often ?? 1);
      let r = rnd() * list.reduce((sum, e) => sum + weight(e), 0);
      return list.find((e) => (r -= weight(e)) < 0) ?? list.at(-1);
    };
    const events = [];
    while (events.length < incidents) {
      const free = pool.filter((e) => EVENTS[e].scare && varied([...events, e], ending));
      if (!free.length) break;
      events.push(draw(free));
    }
    if (events.length < incidents) continue;
    // ordinary moments of a ride, one or two in the whole video, anywhere between the incidents
    const wish = choice.funny ?? nextJoke(history, pool, fun);
    if (choice.funny && !pool.includes(wish)) continue;
    const joke = wish && !choice.short && (choice.funny || choice.joke || smile < FUNNY[wish].chance) ? wish : null;
    if (choice.joke && !joke) continue;
    // it takes the place of one of them
    if (joke) events.splice(MOST - 1);
    const moments = Math.min((rnd() < 0.5 ? 1 : 2) + (incidents ? 0 : 1) - (joke ? 1 : 0), MOST - events.length - (joke ? 1 : 0));
    if (long && moments < 1) continue;
    for (let j = 0; j < moments; j++) {
      const free = pool.filter((e) => !EVENTS[e].scare && !EVENTS[e].funny && !events.includes(e) && (long && j === 0 ? EVENTS[e].first : !!EVENTS[e].wild === (loud && j === 0)) && !(EVENTS[e].big && events.some((q) => EVENTS[q].big)));
      if (!free.length) continue;
      const next = draw(free);
      // nothing can happen before a moment that must be the first one
      const low = events.some((q) => EVENTS[q].first) ? 1 : 0;
      events.splice(EVENTS[next].first ? 0 : low + Math.floor(rnd() * (events.length + 1 - low)), 0, next);
    }
    if (joke) {
      const low = events.some((q) => EVENTS[q].first) ? 1 : 0;
      events.splice(low + Math.floor(fun() * (events.length + 1 - low)), 0, joke);
    }
    if (events.length && recent.some((h) => h.events?.join() === events.join())) continue;
    const pauses = pace(events, rnd);
    const plan = { ...base, events, pauses };
    const ride = makeRide(plan);
    if (choice.short && ride.marks.some((m) => m.to - m.from > LONG)) continue;
    // the longer the search takes, the less exact
    if (Math.abs(ride.hit - aims[long ? 'road' : 'usual']) > 3 + i * (choice.short ? 0.02 : 0.05)) continue;
    if (problemsOf(ride).length || tooSteep(ride)) continue;
    plan.hit = Math.round(ride.hit);
    if (!ride.menu && menu) delete plan.menu; // no hit, or the deer: then its turn is still to come
    return plan;
  }
  throw new Error(`Could not build a good ride for "${ENDINGS[ending].name}" in "${PLACES[place].name}".`);
}
