/**
 * Promise tracking. A promise is kept only by a real race result that meets its condition; the race is never
 * steered toward it. A pending promise may go unmentioned for many episodes and still be remembered.
 */
import { petName, relative } from '../profiles';
import type { CharacterProfile, CharKey, RaceOutcome } from '../types';
import type { UniverseStats } from '../engine/stats';
import type { CharacterPromise, MemoryState, PromiseCondition } from './types';

export const isOpen = (p: CharacterPromise) => p.status === 'pending' || p.status === 'in-progress';

export function openPromises(m: MemoryState | undefined, who?: CharKey): CharacterPromise[] {
  if (!m) return [];
  return m.promises.filter((p) => isOpen(p) && (!who || p.character === who)).sort((a, b) => b.importance - a.importance || a.sourceEpisode - b.sourceEpisode);
}

const rankOf = (o: RaceOutcome, k: CharKey) => o.powerRanking.find((r) => r.who === k)?.rank ?? 0;

/** true when this race result meets the promise's condition (statistics after the race) */
export function conditionMet(p: Pick<CharacterPromise, 'character' | 'condition'>, o: RaceOutcome, after: UniverseStats): boolean {
  const k = p.character;
  if (!o.participants.includes(k)) return false;
  const c = p.condition;
  switch (c.kind) {
    case 'win':
      return o.winners.includes(k);
    case 'podium':
      return rankOf(o, k) > 0 && rankOf(o, k) <= 3;
    case 'beat':
      return !!c.target && rankOf(o, k) > 0 && rankOf(o, c.target) > 0 && rankOf(o, k) < rankOf(o, c.target);
    case 'wins':
      return !!c.count && after.chars[k].wins >= c.count;
    default:
      return false;
  }
}

/** open promises this result keeps */
export function fulfilledBy(m: MemoryState | undefined, o: RaceOutcome, after: UniverseStats): CharacterPromise[] {
  return openPromises(m).filter((p) => conditionMet(p, o, after));
}

export function conditionText(c: PromiseCondition, names: Record<CharKey, string>): string {
  switch (c.kind) {
    case 'win':
      return 'win a race';
    case 'podium':
      return 'finish in the top three';
    case 'beat':
      return c.target ? `finish ahead of ${names[c.target]}` : 'finish ahead of a rival';
    case 'wins':
      return `reach ${c.count ?? '?'} lifetime wins`;
    default:
      return 'marked kept by hand';
  }
}

/** resolves a promise target from a dialogue line ("sister" → "Mia"; "pet" → "Rocky"; "the neighbourhood" as is) */
export function resolveRecipient(to: string, p: CharacterProfile): string | null {
  if (to === 'pet') return petName(p);
  if (/^(the|my|his|her) /i.test(to) || /[A-Z]/.test(to.charAt(0))) return to;
  return relative(p, to);
}

/** "a podium photo" → podium; everything else → a win */
export function conditionFor(what: string): PromiseCondition {
  return /podium|top three|top 3/i.test(what) ? { kind: 'podium' } : { kind: 'win' };
}
