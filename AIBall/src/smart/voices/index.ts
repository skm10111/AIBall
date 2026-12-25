/**
 * The character voices: every character has one file with all of their own lines (rex.ts, carlos.ts, …).
 *
 * Format: "# section" headings, then one line of dialogue per row. A row may start with an emotion, "[angry] …".
 * Variables like {pet} are filled from the profile; race lines may use {name} (the other character).
 *
 * Sections:
 *   <topic>.say    starts a conversation about the topic
 *   <topic>.reply  answers anything somebody else says about the topic
 *   <topic>.push   the starter doubles down after the reply
 *   <topic>.run    shouted on the track          (at most RACE_MAX characters)
 *   <topic>.won / <topic>.lost   after the race, still on the topic
 *   open.lost / open.won         first line after a lost / won race
 *   roast.<character>            teases that character (also works as an answer to nonsense)
 *   surprise                     something absurd that interrupts everybody
 *   break.hole     swallowed by the black hole, on the way into the break room
 *   break.robbed   a book of theft was used on them just before; break.thief is the thief's answer
 *   break.bet      somebody who has nothing to do with the bet comments on the two who do
 *   break.lead / break.last      in the break room, while in front / in last place
 *   pet.say        the character's own {pet} came to cheer (a dog or cat is heard); pet.reply answers it
 *   race.<event>, race.<event>.reply   reactions on the track
 *
 * A new character needs one new file here (plus their look in characters.ts and a profile).
 */
import { CHAR_KEYS, EMOTIONS, type CharKey, type Emotion } from '../types';
import { CARLOS_LINES } from './carlos';
import { JOYE_LINES } from './joye';
import { REX_LINES } from './rex';
import { ROBIN_LINES } from './robin';

export const TOPICS = ['food', 'money', 'love', 'family', 'training', 'luck', 'fame', 'excuses'] as const;
export type Topic = (typeof TOPICS)[number];
export const RACE_EVENTS = ['go', 'overtake', 'legendary', 'curse', 'ahead', 'behind', 'first', 'freefall', 'close'] as const;
export type RaceVoiceEvent = (typeof RACE_EVENTS)[number];
export const RACE_REPLIES = ['overtake', 'legendary', 'curse', 'first', 'ahead', 'behind'] as const;
/** longest race line (with a name filled in) that is readable while the balls move */
export const RACE_MAX = 48;

const SOURCES: Record<CharKey, string> = { rex: REX_LINES, carlos: CARLOS_LINES, robin: ROBIN_LINES, joye: JOYE_LINES };

export type Voice = Record<string, string[]>;

export function parseVoice(source: string): Voice {
  const out: Voice = {};
  let cur = '';
  for (const raw of source.split('\n')) {
    const row = raw.trim();
    if (!row) continue;
    if (row.startsWith('# ')) {
      cur = row.slice(2).trim();
      if (out[cur]) throw new Error(`Voice section "${cur}" appears twice`);
      out[cur] = [];
    } else if (cur) out[cur].push(row);
    else throw new Error(`Voice line before the first section: "${row}"`);
  }
  return out;
}

export const VOICES = Object.fromEntries(CHAR_KEYS.map((k) => [k, parseVoice(SOURCES[k])])) as Record<CharKey, Voice>;

/** the sections every character must fill */
export function voiceSections(who: CharKey): string[] {
  return [
    ...TOPICS.flatMap((t) => ['say', 'reply', 'push', 'run', 'won', 'lost'].map((b) => `${t}.${b}`)),
    'open.lost',
    'open.won',
    ...CHAR_KEYS.filter((k) => k !== who).map((k) => `roast.${k}`),
    'surprise',
    'break.hole',
    'break.lead',
    'break.last',
    'break.robbed',
    'break.thief',
    'break.bet',
    'pet.say',
    'pet.reply',
    ...RACE_EVENTS.map((e) => `race.${e}`),
    ...RACE_REPLIES.map((e) => `race.${e}.reply`),
  ];
}

/** the face of a line without its own [emotion] */
export function sectionEmotion(section: string): Emotion {
  if (section === 'surprise') return 'confused';
  if (section.startsWith('roast.')) return 'smug';
  if (section === 'break.hole') return 'surprised';
  if (section === 'break.lead') return 'proud';
  if (section === 'break.last') return 'frustrated';
  if (section === 'break.robbed') return 'angry';
  if (section === 'break.thief' || section === 'break.bet') return 'smug';
  if (section === 'pet.say') return 'excited';
  const beat = section.split('.')[1];
  return (
    ({ say: 'confident', reply: 'smug', push: 'proud', won: 'excited', lost: section.startsWith('open.') ? 'frustrated' : 'sad' } as Record<string, Emotion>)[beat] ?? 'neutral'
  );
}

/** the text without its [emotion] tag */
export function plain(line: string): string {
  const m = /^\[([a-z]+)\]\s*/.exec(line);
  return m && (EMOTIONS as readonly string[]).includes(m[1]) ? line.slice(m[0].length) : line;
}

/** what a character may say on the track */
export const raceVoice = (who: CharKey, event: RaceVoiceEvent, reply = false): string[] => VOICES[who][`race.${event}${reply ? '.reply' : ''}`].map(plain);

export const isTopic = (t: string): t is Topic => (TOPICS as readonly string[]).includes(t);
