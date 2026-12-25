/**
 * The story thread: one bet that ties the whole episode together, so the opening, the race and the ending tell the
 * same story. Before the race the focus character takes a bet (win today, or pay the forfeit); on the track the two
 * talk about that bet; after the result one of them pays. All of it is text: nothing here touches the race.
 */
import { ASK_EMOTION, ASKS, BETS, BRIDGES, type Bet, type BetMood } from '../library/bets';
import { SHOWPIECES } from '../library/acts';
import type { CharacterProfile, CharKey, DialogueUsage, EpisodeScript, SmartEpisodeSpec, StoryCategory, StoryThread } from '../types';
import { CHAR_KEYS } from '../types';
import type { Emotion } from '../types';
import { isTopic, plain, VOICES, type Topic } from '../voices';
import { hashString, type StoryRng } from './text';

const DOWN: StoryCategory[] = ['last-place', 'third-place', 'second-place', 'loss-streak', 'underdog', 'revenge'];
const UP: StoryCategory[] = ['previous-winner', 'win-streak', 'milestone'];

export function betMood(category: StoryCategory): BetMood {
  return category === 'rivalry' ? 'rival' : DOWN.includes(category) ? 'down' : UP.includes(category) ? 'up' : 'neutral';
}

export const betById = (id: string): Bet | undefined => BETS.find((b) => b.id === id);
const lineId = (bet: string, beat: string) => `thread.${bet}.${beat}`;
const lastUsed = (usage: DialogueUsage, id: string) => usage.lines[lineId(id, 'offer')]?.last ?? -Infinity;

/** a bet for the focus from one of `others` that was not used lately (null: every one of them was) */
export function pickBet(focus: CharKey, others: readonly CharKey[], episode: number, usage: DialogueUsage, cooldown: number, rng: StoryRng, not = ''): Bet | null {
  const pool = BETS.filter((b) => b.other !== focus && b.id !== not && others.includes(b.other) && episode - lastUsed(usage, b.id) > cooldown);
  const best = pool.filter((b) => SHOWPIECES.has(b.id));
  // the funniest payments three times as likely, every other bet still gets its turn
  return pool.length ? rng.pick([...pool, ...best, ...best]) : null;
}

/** the one character the opener talks to or about (null: nobody, or several): that one answers */
export function addressed(text: string, focus: CharKey, profiles: Record<CharKey, CharacterProfile>): CharKey | null {
  const hit = CHAR_KEYS.filter((k) => k !== focus && new RegExp(`\\b${profiles[k].name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(text));
  return hit.length === 1 ? hit[0] : null;
}

export interface ThreadLine {
  speaker: CharKey;
  text: string;
  emotion: Emotion;
  id: string;
}

const fill = (text: string, focus: string) => text.split('{focus}').join(focus);

/** the four opening beats after the focus's first line: offer, "and if I lose?", forfeit, deal */
export function threadOpening(bet: Bet, focus: CharKey, category: StoryCategory, profiles: Record<CharKey, CharacterProfile>, rng: StoryRng, opener = ''): ThreadLine[] {
  const n = profiles[focus].name;
  // a question to somebody gets a reply that fits any question
  const mood = opener.trim().endsWith('?') ? 'neutral' : betMood(category);
  return [
    { speaker: bet.other, text: `${rng.pick(BRIDGES[bet.other][mood])} ${fill(bet.offer, n)}`, emotion: 'confident', id: lineId(bet.id, 'offer') },
    { speaker: focus, text: rng.pick(ASKS[focus]), emotion: ASK_EMOTION[focus], id: lineId(bet.id, 'ask') },
    { speaker: bet.other, text: fill(bet.forfeit, n), emotion: 'smug', id: lineId(bet.id, 'forfeit') },
    { speaker: focus, text: fill(bet.accept, n), emotion: 'determined', id: lineId(bet.id, 'accept') },
  ];
}

export const threadHook = (bet: Bet, focus: string): string => fill(bet.hook, focus);

/** the script's bet, only while its offer and forfeit are still in the opening as written (an edit ends the thread) */
export function activeThread(script: EpisodeScript): { bet: Bet; focus: CharKey; other: CharKey } | null {
  const th: StoryThread | null | undefined = script.thread;
  const bet = th ? betById(th.id) : undefined;
  if (!th || !bet || th.focus !== script.focus) return null;
  const has = (beat: string) => script.lines.some((l) => l.dialogueId === lineId(bet.id, beat) && l.speaker === bet.other);
  return has('offer') && has('forfeit') ? { bet, focus: th.focus, other: bet.other } : null;
}

/** the topic the opening argues about, while the focus still says one of their own lines on it */
export function activeTopic(script: EpisodeScript): { topic: Topic; focus: CharKey; other: CharKey } | null {
  const th = script.thread;
  if (!th?.topic || !isTopic(th.topic) || th.focus !== script.focus) return null;
  return script.lines.some((l) => l.speaker === th.focus && l.dialogueId.startsWith('v.')) ? { topic: th.topic, focus: th.focus, other: th.other } : null;
}

/** the two shout about the topic on the track (which line: fixed by the script, never by the race) */
function topicSpec(script: EpisodeScript): SmartEpisodeSpec['thread'] {
  const tp = activeTopic(script);
  if (!tp) return undefined;
  const f = CHAR_KEYS.indexOf(tp.focus);
  const o = CHAR_KEYS.indexOf(tp.other);
  const h = hashString(script.lines.map((l) => l.dialogueId).join('|'));
  const line = (k: CharKey, i: number) => {
    const list = VOICES[k][`${tp.topic}.run`];
    return plain(list[(h + i) % list.length]);
  };
  return {
    focus: f,
    other: o,
    ahead: [
      { speaker: f, text: line(tp.focus, 0), mood: 'smug' },
      { speaker: o, text: line(tp.other, 0), mood: 'angry' },
    ],
    behind: [
      { speaker: o, text: line(tp.other, 1), mood: 'smug' },
      { speaker: f, text: line(tp.focus, 1), mood: 'shock' },
    ],
  };
}

/** what the two say about the bet (or the topic) on the track */
export function threadSpec(script: EpisodeScript): SmartEpisodeSpec['thread'] {
  const th = activeThread(script);
  if (!th) return topicSpec(script);
  const n = script.thread!.name;
  const f = CHAR_KEYS.indexOf(th.focus);
  const o = CHAR_KEYS.indexOf(th.other);
  return {
    focus: f,
    other: o,
    ahead: [
      { speaker: f, text: fill(th.bet.ahead[0], n), mood: 'smug' },
      { speaker: o, text: fill(th.bet.ahead[1], n), mood: 'shock' },
    ],
    behind: [
      { speaker: o, text: fill(th.bet.behind[0], n), mood: 'smug' },
      { speaker: f, text: fill(th.bet.behind[1], n), mood: 'angry' },
    ],
  };
}

/** the focus read the Book of Twins in this race: two of them turn up when the bet is paid (fits every bet) */
export const TWIN_ENDINGS: Record<'won' | 'lost', ReadonlyArray<[string, string]>> = {
  won: [
    ['Wait. There are TWO of you?!', 'Two winners. Two prizes. Pay up!'],
    ['The deal was for ONE of you!', 'We both won. We both collect.'],
    ['Nobody told me you come in pairs!', 'Double me, double the bill.'],
  ],
  lost: [
    ['Two of you? Perfect. Twice the work.', 'The other me lost. I was great!'],
    ['Excellent. You can both pay.', 'I have never seen that guy before.'],
    ['One of you starts. The other one helps.', 'Then I pick the other one!'],
  ],
};

/** after the result the bet is paid: the other character first, then the focus has the last word */
export function threadEnding(script: EpisodeScript, focusWon: boolean, profiles: Record<CharKey, CharacterProfile>, twins = false): ThreadLine[] {
  const th = activeThread(script);
  if (!th) return [];
  const n = profiles[th.focus].name;
  const beat = focusWon ? 'won' : 'lost';
  const pairs = TWIN_ENDINGS[beat];
  const [a, b] = twins ? pairs[hashString(script.lines.map((l) => l.dialogueId).join('|')) % pairs.length] : th.bet[beat];
  return [
    { speaker: th.other, text: fill(a, n), emotion: focusWon ? 'frustrated' : 'smug', id: lineId(th.bet.id, `${beat}.0`) },
    { speaker: th.focus, text: fill(b, n), emotion: focusWon ? 'smug' : 'surprised', id: lineId(th.bet.id, `${beat}.1`) },
  ];
}

export const isThreadLine = (dialogueId: string): boolean => dialogueId.startsWith('thread.');
