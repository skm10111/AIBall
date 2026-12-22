/**
 * Smart Power Grid race exchanges: a race moment (a real, recorded event) gets one line from the character it
 * happened to and one answer from the rival nearest to it. Manual Power Quest never uses these.
 *
 * `{name}` is the other character's display name. Lines are short so they can be read at a glance on a phone.
 */
import type { CharKey, Mood } from '../power-quest/characters';
import { lineSeconds, type PlannedConversation } from '../power-quest/dialogue';
import { CHATTER, PRIORITY } from '../power-quest/dialogue-data';
import type { RaceTalkKind } from '../power-quest/simulation';

export type ExchangeKind = 'overtake' | 'legendary' | 'curse' | 'first' | 'ahead' | 'behind';

/** what the ball that passed says to the one it passed (the other events use the existing race chatter) */
const OVERTAKE: Record<CharKey, string[]> = {
  rex: ['Excuse me, {name}. Champion coming through.', 'See ya, {name}!'],
  carlos: ['Permiso, {name}! Coming through!', 'Adiós, {name}! Nice try!'],
  robin: ['Overtaken, {name}. As calculated.', 'Move aside, {name}. Efficiency.'],
  joye: ['Oops! Sorry, {name}! Hi, {name}!', 'Beep beep, {name}!'],
};

/** the rival's answer, by event; it is always about what just happened to the actor */
const REPLY: Record<ExchangeKind, Record<CharKey, string[]>> = {
  overtake: {
    rex: ['Hey! That was my lane, {name}!', "Enjoy it, {name}. It won't last."],
    carlos: ['Ay, {name}! I was just being polite!', 'Okay, {name}, you can have that one.'],
    robin: ['Temporary, {name}. Purely temporary.', 'That was a rounding error, {name}.'],
    joye: ['Hey, wait for me, {name}!', 'Whoa! Bye, {name}!'],
  },
  legendary: {
    rex: ['Lucky grab, {name}.', 'Big deal, {name}. Still mine.'],
    carlos: ['Ooh, {name}! Want to trade?', 'How much for that, {name}?'],
    robin: ['Beginner luck, {name}.', 'That changes the maths, {name}.'],
    joye: ['Ooh, shiny, {name}!', 'Nice one, {name}!'],
  },
  curse: {
    rex: ['Ha! Tough break, {name}!', 'Karma, {name}. Pure karma.'],
    carlos: ['Ay, no refunds, {name}!', 'Bad luck, {name}. Very bad.'],
    robin: ['Statistically deserved, {name}.', 'That will cost you, {name}.'],
    joye: ['Oh no, {name}! You okay?', 'Yikes, {name}! Shake it off!'],
  },
  first: {
    rex: ['Crossing first is not winning, {name}.', 'Count the power, {name}.'],
    carlos: ['Fast, {name}. But is it enough?', 'Wait for the maths, {name}!'],
    robin: ['Speed is not power, {name}.', 'The calculation decides, {name}.'],
    joye: ['Yay, {name}! Wait, is that good?', 'Go, {name}! I think?'],
  },
  ahead: {
    rex: ["I'm coming for you, {name}!", "Don't get comfy, {name}."],
    carlos: ['Save me a seat, {name}!', 'Wait up, {name}, amigo!'],
    robin: ['Do not celebrate yet, {name}.', 'Gap closing, {name}.'],
    joye: ['Wait up, {name}!', 'Is this a race, {name}?'],
  },
  behind: {
    rex: ['Keep up, {name}!', 'Need a map, {name}?'],
    carlos: ['Hurry, {name}! Tacos are waiting!', 'Vamos, {name}!'],
    robin: ['Pick up the pace, {name}.', 'This is taking forever, {name}.'],
    joye: ['Come on, {name}! You got this!', 'Hey {name}, wanna race?'],
  },
};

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
  return k in REPLY;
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
  const first = fresh(kind === 'overtake' ? OVERTAKE[actor.key] : CHATTER[actor.key][kind], other.name);
  const reply = fresh(REPLY[kind][other.key], actor.name);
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
    first: (kind === 'overtake' ? OVERTAKE[actor] : CHATTER[actor][kind]).map((l) => fill(l, names[other])),
    reply: REPLY[kind][other].map((l) => fill(l, names[actor])),
  };
}
