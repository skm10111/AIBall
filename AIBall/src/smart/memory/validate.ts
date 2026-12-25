/**
 * Character continuity validator: stops an episode from saying what the history and the profiles do not support.
 *  - a "first win" that is not a first win, an "N in a row" that is not a real streak;
 *  - a promise that was never made, or one already kept / cancelled treated as open;
 *  - a relative or pet the speaker does not have (or that is switched off in the profile);
 *  - a memory that is disabled, or from an episode that was never completed.
 * Problems block approval with a message naming the line; nothing is changed silently.
 */
import type { UniverseStats } from '../engine/stats';
import { entry } from '../library';
import type { CharacterProfile, CharKey, EpisodeEnding, EpisodeRecord, EpisodeScript, RaceOutcome } from '../types';
import { CHAR_KEYS } from '../types';
import { isOpen } from './promises';
import type { MemoryState } from './types';

export interface ContinuityInput {
  script: EpisodeScript;
  ending?: EpisodeEnding | null;
  profiles: Record<CharKey, CharacterProfile>;
  memory?: MemoryState;
  history: readonly EpisodeRecord[];
  /** statistics before this episode */
  before: UniverseStats;
  /** statistics including this episode's result (with an ending) */
  after?: UniverseStats;
  outcome?: RaceOutcome | null;
  /** promises this script makes itself (an opener that promises) */
  makesPromise?: boolean;
}

/** words that name a relative or pet → the profile role / pet kind they need */
const ROLE_WORDS: Array<[RegExp, (p: CharacterProfile) => boolean, string]> = [
  [/\bmy (sister|hermana)\b/i, (p) => hasRole(p, 'sister'), 'a sister'],
  [/\bmy (brother|hermano)\b/i, (p) => hasRole(p, 'brother'), 'a brother'],
  [/\bmy (grandmother|grandma|abuela)\b/i, (p) => hasRole(p, 'grandmother'), 'a grandmother'],
  [/\bmy (mother|mom|mum|mamá|mama)\b/i, (p) => hasRole(p, 'mother'), 'a mother'],
  [/\bmy (cousin|primo|prima)\b/i, (p) => hasRole(p, 'cousin'), 'a cousin'],
  [/\bmy dog\b/i, (p) => p.pets.some((x) => x.enabled && /dog/i.test(x.kind)), 'a dog'],
  [/\bmy cat\b/i, (p) => p.pets.some((x) => x.enabled && /cat/i.test(x.kind)), 'a cat'],
];

function hasRole(p: CharacterProfile, role: string): boolean {
  return [...p.family, ...p.friends].some((r) => r.role === role && r.enabled && r.name.trim());
}

/** names known from the profiles: enabled anywhere, or only switched off */
function nameCatalog(profiles: Record<CharKey, CharacterProfile>): Map<string, { on: boolean; owner: string }> {
  const out = new Map<string, { on: boolean; owner: string }>();
  for (const k of CHAR_KEYS) {
    const p = profiles[k];
    for (const r of [...p.family, ...p.friends, ...p.pets]) {
      const n = r.name.trim();
      if (!n) continue;
      const cur = out.get(n);
      out.set(n, { on: (cur?.on ?? false) || r.enabled, owner: cur?.owner ?? p.name });
    }
  }
  return out;
}

const firstWord = (s: string) => s.split(/\s+/)[0];

export function continuityProblems(inp: ContinuityInput): string[] {
  const errs: string[] = [];
  const { script, ending, profiles: P, memory: m } = inp;
  const opener = script.lines[0]?.dialogueId ? entry(script.lines[0].dialogueId) : undefined;
  const makesPromise = !!inp.makesPromise || !!opener?.promise;
  type Said = { where: string; speaker: CharKey | null; text: string; when: 'before' | 'after' };
  const said: Said[] = [
    ...script.lines.map((l, i): Said => ({ where: `Opening line ${i + 1}`, speaker: l.speaker, text: l.text, when: 'before' })),
    { where: 'Hook', speaker: null, text: script.hook, when: 'before' },
  ];
  if (ending) {
    (ending.breakRoom ?? []).forEach((l, i) => said.push({ where: `Break room line ${i + 1}`, speaker: l.speaker, text: l.text, when: 'before' }));
    ending.victory.forEach((l, i) => said.push({ where: `Victory line ${i + 1}`, speaker: l.speaker, text: l.text, when: 'after' }));
    ending.reaction.forEach((l, i) => said.push({ where: `Reaction line ${i + 1}`, speaker: l.speaker, text: l.text, when: 'after' }));
    said.push({ where: 'Cliffhanger', speaker: ending.cliffhanger.speaker, text: ending.cliffhanger.text, when: 'after' });
  }
  const names = nameCatalog(P);
  for (const s of said) {
    if (!s.text.trim()) continue;
    // relatives and pets
    for (const [n, info] of names)
      if (!info.on && new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(s.text))
        errs.push(`${s.where} mentions ${n}, who is switched off in ${info.owner}'s profile.`);
    if (s.speaker) {
      const p = P[s.speaker];
      for (const [re, ok, what] of ROLE_WORDS) if (re.test(s.text) && !ok(p)) errs.push(`${s.where}: ${p.name} has no ${what.replace(/^an? /, '')} in the profile ("${s.text}").`);
      if (/\bAbuela\b/.test(s.text) && s.speaker === 'carlos' && !hasRole(p, 'grandmother')) errs.push(`${s.where}: Carlos's grandmother is switched off in the profile.`);
    }
    // statistics: "first win", "N in a row"
    const stats = s.when === 'after' ? (inp.after ?? inp.before) : inp.before;
    if (s.when === 'after' && s.speaker && /\bfirst (win|victory|trophy|championship)\b/i.test(s.text) && s.where.startsWith('Victory') && stats.chars[s.speaker].wins !== 1)
      errs.push(`${s.where} calls it a first victory, but ${P[s.speaker].name} now has ${stats.chars[s.speaker].wins} wins.`);
    for (const mm of s.text.matchAll(/\b(\d+|two|three|four|five|six|seven|eight|nine|ten) (?:wins? |races? |times? )?in a row\b/gi)) {
      const words: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
      const n = words[mm[1].toLowerCase()] ?? Number(mm[1]);
      const ok = CHAR_KEYS.some((k) => {
        const c = stats.chars[k];
        // talk about the next race (opening, hook, cliffhanger) may name the streak it would make
        return (
          [c.winStreak, c.lastStreak, c.lossStreak].includes(n) ||
          ((s.when === 'before' || s.where === 'Cliffhanger') && [c.winStreak + 1, c.lastStreak + 1, c.lossStreak + 1].includes(n))
        );
      });
      if (!ok) errs.push(`${s.where} claims "${mm[0]}", which the race history does not support.`);
    }
  }
  // promises
  const refs = script.memory;
  for (const [what, id] of [
    ['story', refs?.promiseId],
    ['supporting theme', refs?.supportPromiseId],
  ] as const) {
    if (!id) continue;
    const p = m?.promises.find((x) => x.id === id);
    if (!p) errs.push(`The ${what} refers to a promise that does not exist.`);
    else if (!isOpen(p)) errs.push(`The ${what} treats ${P[p.character].name}'s promise to ${p.recipient} as open, but it is ${p.status}.`);
  }
  const promiseTalk = /\b(keep|kept|keeps) (the|my|his|her|a) promise\b|\bpromise to\b/i;
  const openFor = (k: CharKey) => !!m?.promises.some((p) => p.character === k && isOpen(p));
  const keptBy = (k: CharKey) => !!m?.promises.some((p) => p.character === k && p.status === 'fulfilled');
  const pastKept = /\bkept (the|my|his|her|a) promise\b/i;
  const opening = said.filter((s) => s.when === 'before');
  if (!makesPromise && !refs?.eventId)
    for (const s of opening) {
      const who = s.speaker ?? script.focus;
      // a memory of a kept promise needs a kept promise; any other promise talk needs an open one
      if (
        pastKept.test(s.text)
          ? !keptBy(who) && !openFor(who)
          : promiseTalk.test(s.text) && !openFor(who) && !(s.where === 'Hook' && /promise/i.test(script.stakes) && script.lines.some((l) => /promis/i.test(l.text)))
      )
        errs.push(`${s.where} talks about a promise ${P[who].name} never made.`);
    }
  if (ending && promiseTalk.test(ending.cliffhanger.text)) {
    const k = ending.cliffhanger.chars[0] ?? ending.cliffhanger.speaker;
    if (!openFor(k) && !makesPromise && !ending.cliffhanger.key.startsWith('promise:')) errs.push(`The cliffhanger asks about a promise ${P[k].name} has not made.`);
  }
  // memories referenced by the story
  const done = new Set(inp.history.map((e) => e.number));
  for (const id of refs?.memoryIds ?? []) {
    const mem = m?.memories.find((x) => x.id === id);
    if (!mem) errs.push('The story refers to a memory that no longer exists.');
    else if (mem.status === 'disabled') errs.push(`The story uses the memory "${mem.title}", which is disabled.`);
    else if (mem.sourceEpisode && !done.has(mem.sourceEpisode)) errs.push(`The memory "${mem.title}" comes from episode ${mem.sourceEpisode}, which was never completed.`);
  }
  return [...new Set(errs)].map((e) => e.replace(/ {2,}/g, ' ')).filter((e) => !!firstWord(e));
}
