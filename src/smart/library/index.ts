/**
 * The Smart Power Grid dialogue library as one flat, id'd list. Ids are stable (slot, speaker, position), so the
 * usage counters in the race history keep pointing at the same lines.
 */
import { CHAR_KEYS, EMOTIONS, type CharKey, type Emotion, type StoryCategory } from '../types';
import { HISTORY_EMOTION, HISTORY_LINES, type HistorySituation } from './history';
import { CLOSERS, OPENERS, REACTIONS, RESPONSES, SIGNATURE, VICTORY, type Opener, type Pool } from './lines';
import { sectionEmotion, VOICES } from '../voices';
import { MEMORY_POOLS } from '../memory/lines';
import { ASIDES, MORE_REACTIONS, MORE_VICTORY, RETORTS, REVENGE_ANSWER, REVENGE_MARGIN, RUNNER_UP_AGAIN, VICTORY_V2 } from './v2lines';

export interface DialogueEntry {
  id: string;
  /** where it may be used: hist.prev-1, open.<category>, resp.<kind>, close, sig, win.<kind>, react.<kind>, mem.<…> (memory engine) */
  slot: string;
  speaker: CharKey;
  text: string;
  emotion: Emotion;
  /** personal event id ('' = none) */
  event: string;
  stakes: string;
  grants?: { accessory?: string };
  /** the line makes a promise (role or literal recipient, and what) */
  promise?: { to: string; what: string };
  /** what must be available: variables (var:pet) and relatives named in the text (rel:grandmother) */
  requires: string[];
}

const TAG = /^\[([a-z]+)\]\s*/;

function parse(raw: string, fallback: Emotion): { text: string; emotion: Emotion } {
  const m = TAG.exec(raw);
  if (m && (EMOTIONS as readonly string[]).includes(m[1])) return { text: raw.slice(m[0].length).trim(), emotion: m[1] as Emotion };
  return { text: raw.trim(), emotion: fallback };
}

/** "my sister" is only said while the profile has one (the same words the continuity check looks for) */
const RELATIVES: Array<[RegExp, string]> = [
  [/\bmy (sister|hermana)\b/i, 'rel:sister'],
  [/\bmy (brother|hermano)\b/i, 'rel:brother'],
  [/\bmy (grandmother|grandma|abuela)\b/i, 'rel:grandmother'],
  [/\bmy (mother|mom|mum|mamá|mama)\b/i, 'rel:mother'],
  [/\bmy (cousin|primo|prima)\b/i, 'rel:cousin'],
  [/\bmy dog\b/i, 'pet:dog'],
  [/\bmy cat\b/i, 'pet:cat'],
];

/** variables and relatives a text needs */
export function requirementsOf(text: string): string[] {
  const req = new Set<string>();
  for (const m of text.matchAll(/\{([a-z0-9]+)\}/g)) req.add(`var:${m[1]}`);
  if (/\bAbuela\b/.test(text)) req.add('rel:grandmother');
  if (/\bMamá\b/.test(text)) req.add('rel:mother');
  for (const [re, need] of RELATIVES) if (re.test(text)) req.add(need);
  return [...req];
}

function build(): DialogueEntry[] {
  const out: DialogueEntry[] = [];
  const add = (slot: string, speaker: CharKey, i: number, item: string | Opener, fallback: Emotion) => {
    const o: Opener = typeof item === 'string' ? { text: item } : item;
    const { text, emotion } = parse(o.text, fallback);
    const stakes = o.stakes ?? '';
    out.push({
      id: `${slot}.${speaker}.${String(i + 1).padStart(2, '0')}`,
      slot,
      speaker,
      text,
      emotion,
      event: o.event ?? '',
      stakes,
      ...(o.grants ? { grants: o.grants } : {}),
      ...(o.promise ? { promise: o.promise } : {}),
      requires: [...new Set([...requirementsOf(text), ...requirementsOf(stakes)])],
    });
  };
  const pool = (slot: string, p: Pool, fallback: Emotion) => {
    // a second pool for a slot continues its numbering, so existing ids (and their usage history) never change
    for (const k of CHAR_KEYS) {
      const base = out.filter((e) => e.slot === slot && e.speaker === k).length;
      p[k].forEach((s, i) => add(slot, k, base + i, s, fallback));
    }
  };
  for (const k of CHAR_KEYS)
    for (const sit of Object.keys(HISTORY_LINES[k]) as HistorySituation[])
      HISTORY_LINES[k][sit].forEach((s, i) => add(`hist.${sit}`, k, i, typeof s === 'string' ? s : `[${s[1]}] ${s[0]}`, HISTORY_EMOTION[sit]));
  for (const [cat, p] of Object.entries(OPENERS) as Array<[StoryCategory, Record<CharKey, Array<string | Opener>>]>)
    for (const k of CHAR_KEYS) p[k].forEach((s, i) => add(`open.${cat}`, k, i, s, 'determined'));
  for (const [kind, p] of Object.entries(RESPONSES)) pool(`resp.${kind}`, p, 'neutral');
  pool('close', CLOSERS, 'determined');
  pool('sig', SIGNATURE, 'smug');
  for (const [kind, p] of Object.entries(VICTORY)) pool(`win.${kind}`, p, 'proud');
  for (const [kind, p] of Object.entries(REACTIONS)) pool(`react.${kind}`, p, 'neutral');
  for (const [slot, p] of Object.entries(MEMORY_POOLS)) pool(slot, p, 'neutral');
  for (const [kind, p] of Object.entries(RETORTS)) pool(`retort.${kind}`, p, 'determined');
  pool('aside', ASIDES, 'smug');
  pool('open.revenge-margin', REVENGE_MARGIN, 'determined');
  pool('resp.revenge-margin', REVENGE_ANSWER, 'smug');
  for (const [kind, p] of Object.entries(VICTORY_V2)) pool(`win.${kind}`, p, 'proud');
  pool('react.runner-up-again', RUNNER_UP_AGAIN, 'frustrated');
  for (const [kind, p] of Object.entries(MORE_VICTORY)) pool(`win.${kind}`, p, 'proud');
  for (const [kind, p] of Object.entries(MORE_REACTIONS)) pool(`react.${kind}`, p, 'neutral');
  // every character's own lines (voices/<character>.ts); race lines are read straight from the voice
  for (const k of CHAR_KEYS)
    for (const [section, list] of Object.entries(VOICES[k])) {
      if (section.startsWith('race.') || section.endsWith('.run')) continue;
      list.forEach((s, i) => add(`v.${section}`, k, i, s, sectionEmotion(section)));
    }
  return out;
}

export const LIBRARY: readonly DialogueEntry[] = build();

const BY_ID = new Map(LIBRARY.map((e) => [e.id, e]));
export function entry(id: string): DialogueEntry | undefined {
  return BY_ID.get(id);
}

export function entriesFor(slot: string, speaker: CharKey): DialogueEntry[] {
  return LIBRARY.filter((e) => e.slot === slot && e.speaker === speaker);
}

/** every personal event (id → owner, category, opener ids) */
export function personalEvents(): Array<{ id: string; owner: CharKey; category: StoryCategory; lines: string[] }> {
  const map = new Map<string, { id: string; owner: CharKey; category: StoryCategory; lines: string[] }>();
  for (const e of LIBRARY) {
    if (!e.event || e.event === 'birthday') continue;
    const cat = e.slot.slice('open.'.length) as StoryCategory;
    const cur = map.get(e.event) ?? { id: e.event, owner: e.speaker, category: cat, lines: [] };
    cur.lines.push(e.id);
    map.set(e.event, cur);
  }
  return [...map.values()];
}
