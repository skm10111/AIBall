// Chooses the next ride so that it feels new, using the history of finished videos.
import { ENDINGS, EVENTS, PAIRS, PLACES, fits } from './places.js';
import { makeRide, problemsOf, random } from './story.js';

/** So many other videos come before the same ending returns: 7 or 8, by chance. */
export const ENDING_GAP = [7, 8];
const PLACE_GAP = 3;
/** Seconds of the whole video, the black part included. */
const SHORTEST = 50;
const LONGEST = 57; // the opening title adds 3 to 4 seconds

const lastUse = (history, key, value) => {
  for (let i = history.length - 1; i >= 0; i--) if (history[i][key] === value) return history.length - 1 - i;
  return Infinity;
};
export function possibleEvents(ending, road, place) {
  return Object.keys(EVENTS).filter((e) => EVENTS[e].roads.includes(road) && (!EVENTS[e].land || EVENTS[e].land.includes(PLACES[place].land)) && !EVENTS[e].notWith?.includes(ending));
}

/** The same ride again, drawn with today's program. Only when it no longer works well, chance decides anew. */
export function remakePlan(old, rnd = Math.random) {
  const { twist = ENDINGS[old.ending]?.twists[0], ending, place, road, time, weather, events, seed } = old;
  if (!PAIRS.includes(`${ending}|${place}`)) throw new Error('This ending or place does not exist any more.');
  const known = ENDINGS[ending].twists.includes(twist) && events.every((e) => possibleEvents(ending, road, place).includes(e));
  for (let i = 0; known && i < 200; i++) {
    const plan = { twist, seed: i ? Math.floor(rnd() * 2 ** 31) : seed, ending, place, road, time, weather, events };
    if (!problemsOf(makeRide(plan)).length) return plan;
  }
  return makePlan([], { ending, place, time, weather });
}

/** `choice` may fix the ending, place, time, weather or song; everything else is chosen here. */
export function makePlan(history, choice = {}, seed = Math.floor(Math.random() * 2 ** 31)) {
  const rnd = random(seed);
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  if (choice.ending && choice.place && !fits(choice.ending, choice.place)) throw new Error(`"${ENDINGS[choice.ending].name}" does not fit "${PLACES[choice.place].name}".`);
  const used = new Set(history.map((h) => `${h.ending}|${h.place}`));
  let pairs = PAIRS.map((p) => p.split('|')).filter(([e, p]) => (!choice.ending || e === choice.ending) && (!choice.place || p === choice.place));
  if (choice.weather || choice.time) pairs = pairs.filter(([, p]) => (!choice.time || PLACES[p].times.includes(choice.time)) && (!choice.weather || PLACES[p].weathers.includes(choice.weather)));
  if (!pairs.length) throw new Error('No place has this time and weather. Choose another one, or leave it on "Surprise me".');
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
  for (let i = 0; i < 400; i++) {
    const road = pick(roads);
    const pool = possibleEvents(ending, road, place);
    // the version of this ending that was not shown for the longest time
    const shown = history.filter((h) => h.ending === ending).map((h) => h.twist);
    const old = (w) => shown.lastIndexOf(w);
    const fresh = [...ENDINGS[ending].twists].sort((a, b) => old(a) - old(b));
    const twist = pick(fresh.filter((w) => old(w) === old(fresh[0])));
    const base = { twist, seed: Math.floor(rnd() * 2 ** 31), ending, place, road, time: choice.time ?? pick(PLACES[place].times), weather: choice.weather ?? pick(PLACES[place].weathers) };
    // another time of day or weather than the last time, if the place has one and it was not chosen on the page
    const last = before(ending);
    if (last && last.time === base.time && last.weather === base.weather && ((!choice.time && PLACES[place].times.length > 1) || (!choice.weather && PLACES[place].weathers.length > 1))) continue;
    // any events in any order; one that was not shown for a long time has a better chance
    const age = (e) => Math.min(6, 1 + [...history].reverse().findIndex((h) => h.events?.includes(e)) || 6);
    const draw = (list) => {
      let r = rnd() * list.reduce((sum, e) => sum + age(e), 0);
      return list.find((e) => (r -= age(e)) < 0) ?? list.at(-1);
    };
    const events = [draw(pool.filter((e) => EVENTS[e].wild))];
    // most rides also get a false alarm, but not all of them, so that nobody can be sure
    if (rnd() < 0.8) events.splice(rnd() < 0.5 ? 0 : 1, 0, draw(pool.filter((e) => EVENTS[e].scare && !events.includes(e))));
    while (events.length < 3 || (makeRide({ ...base, events }).end < SHORTEST && events.length < pool.length)) events.splice(Math.floor(rnd() * (events.length + 1)), 0, draw(pool.filter((q) => !events.includes(q))));
    // some night roads have few events: a second overtake, not right after the first one
    if (makeRide({ ...base, events }).end < SHORTEST) {
      const first = events.indexOf('overtake');
      events.splice(first < events.length / 2 ? events.length : 0, 0, 'overtake');
    }
    if (recent.some((h) => h.events?.join() === events.join())) continue;
    const plan = { ...base, events };
    const ride = makeRide(plan);
    if (ride.end >= SHORTEST && ride.end <= LONGEST && !problemsOf(ride).length) return plan;
  }
  throw new Error(`Could not build a good ride for "${ENDINGS[ending].name}" in "${PLACES[place].name}".`);
}
