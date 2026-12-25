/**
 * Smart Power Grid race exchanges: a race moment (a real, recorded event) gets one line from the character it
 * happened to and one answer from the rival nearest to it. Manual Power Quest never uses these.
 *
 * The lines are the characters' own (smart/voices). `{name}` is the other character's display name. Lines are short so they can be read at a glance on a phone.
 */
import type { CharKey, Mood } from '../power-quest/characters';
import { lineSeconds, type PlannedConversation } from '../power-quest/dialogue';
import { CHATTER_PRIORITY, PRIORITY } from '../power-quest/dialogue-data';
import { RACE_REPLIES, raceVoice, type RaceVoiceEvent } from '../../smart/voices';
import type { RaceTalkKind } from '../power-quest/simulation';

export type ExchangeKind = 'overtake' | 'legendary' | 'curse' | 'first' | 'ahead' | 'behind';

const ACTOR_MOOD: Record<ExchangeKind, Mood> = { overtake: 'smug', legendary: 'happy', curse: 'angry', first: 'happy', ahead: 'smug', behind: 'shock' };
const REPLY_MOOD: Record<ExchangeKind, Mood> = { overtake: 'angry', legendary: 'shock', curse: 'smug', first: 'smug', ahead: 'angry', behind: 'smug' };
/** an exchange outranks plain chatter; a first finish is close to race completion */
const EXCHANGE_PRIORITY: Record<ExchangeKind, number> = {
  overtake: PRIORITY.position,
  legendary: PRIORITY.chatter + 5,
  curse: PRIORITY.chatter + 5,
  first: PRIORITY.finish,
  ahead: PRIORITY.position,
  behind: PRIORITY.position,
};

export function isExchangeKind(k: RaceTalkKind): k is ExchangeKind {
  return (RACE_REPLIES as readonly string[]).includes(k);
}

const fill = (s: string, name: string) => s.replaceAll('{name}', name);

/**
 * The exchange for one event, or null when it is not an exchange event. `used` holds texts already said in this
 * race: no line repeats, and an exchange with nothing fresh left falls back to the single chatter line.
 */
export function raceExchange(
  kind: RaceTalkKind,
  actor: { key: CharKey; name: string },
  other: { key: CharKey; name: string },
  pick: (n: number) => number,
  used: Set<string>,
): PlannedConversation | null {
  if (!isExchangeKind(kind) || actor.key === other.key) return null;
  const fresh = (list: string[], name: string) => list.map((l) => fill(l, name)).filter((l) => !used.has(l));
  const first = fresh(raceVoice(actor.key, kind), other.name);
  const reply = fresh(raceVoice(other.key, kind, true), actor.name);
  if (!first.length || !reply.length) return null;
  const a = first[pick(first.length)];
  const b = reply[pick(reply.length)];
  used.add(a);
  used.add(b);
  return {
    id: `exchange-${kind}-${actor.key}-${other.key}`,
    priority: EXCHANGE_PRIORITY[kind],
    lines: [
      { who: actor.key, text: a, mood: ACTOR_MOOD[kind], dur: lineSeconds(a) },
      { who: other.key, text: b, mood: REPLY_MOOD[kind], dur: lineSeconds(b) },
    ],
  };
}

/** every text an exchange can produce, with names filled in (tests) */
export function exchangeTexts(kind: ExchangeKind, actor: CharKey, other: CharKey, names: Record<CharKey, string>): { first: string[]; reply: string[] } {
  return {
    first: raceVoice(actor, kind).map((l) => fill(l, names[other])),
    reply: raceVoice(other, kind, true).map((l) => fill(l, names[actor])),
  };
}

const SOLO: Partial<Record<RaceTalkKind, { event: RaceVoiceEvent; mood: Mood }>> = {
  go: { event: 'go', mood: 'smug' },
  mythical: { event: 'legendary', mood: 'happy' },
  freefall: { event: 'freefall', mood: 'shock' },
  close: { event: 'close', mood: 'angry' },
};

/** a race moment only one character comments on, in their own voice (null: not one of those moments) */
export function raceSolo(kind: RaceTalkKind, who: CharKey, pick: (n: number) => number, used: Set<string>): PlannedConversation | null {
  const s = SOLO[kind];
  if (!s || kind === 'overtake') return null;
  const list = raceVoice(who, s.event).filter((l) => !used.has(l));
  if (!list.length) return null;
  const text = list[pick(list.length)];
  used.add(text);
  return { id: `solo-${kind}-${who}`, priority: CHATTER_PRIORITY[kind], lines: [{ who, text, mood: s.mood, dur: lineSeconds(text) }] };
}
