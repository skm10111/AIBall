/** Which sound effect belongs to a line: a pet that is mentioned answers, and the crowd laughs at the punchlines. */
import { CHAR_KEYS, type CharacterProfile, type CharKey, type ScriptLine } from '../types';

export type PetSound = 'dog' | 'cat';

/** the pet a text is about ("hot dogs" are food) */
export function petIn(text: string, names: Array<{ name: string; kind: PetSound }> = []): PetSound | null {
  if (/(?<!\bhot[ -])\bdogs?\b/i.test(text)) return 'dog';
  if (/\bcats?\b/i.test(text)) return 'cat';
  const t = ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ')} `;
  return names.find((n) => t.includes(` ${n.name.toLowerCase()} `))?.kind ?? null;
}

/** the enabled dogs and cats of the profiles, by name */
export function petNames(profiles: Record<CharKey, CharacterProfile>): Array<{ name: string; kind: PetSound }> {
  return CHAR_KEYS.flatMap((k) => profiles[k].pets)
    .filter((p) => p.enabled && p.name.trim())
    .flatMap((p) => {
      const kind = /dog/i.test(p.kind) ? 'dog' : /cat/i.test(p.kind) ? 'cat' : null;
      return kind ? [{ name: p.name.trim(), kind } as const] : [];
    });
}

/** library lines written as a punchline: roasts, nonsense, comebacks */
const PUNCHLINE = /^v\.(roast\.|surprise|[a-z]+\.(reply|push|won|lost)|pet\.|break\.)/;

/**
 * Sets the effects of generated lines (hand-written ones keep what was chosen). The strongest joke of a conversation
 * is its last punchline: it gets the big laugh. Before it the crowd laughs at most every other line.
 */
export function addLineSounds(lines: readonly ScriptLine[], profiles: Record<CharKey, CharacterProfile>): ScriptLine[] {
  const names = petNames(profiles);
  const joke = (l: ScriptLine) => PUNCHLINE.test(l.dialogueId);
  const last = lines.reduce((a, l, i) => (joke(l) && !petIn(l.text, names) ? i : a), -1);
  let laughed = -2;
  return lines.map((l, i) => {
    if (!l.dialogueId) return l;
    const pet = petIn(l.text, names);
    if (pet) return { ...l, sound: pet };
    if (i === last || (joke(l) && i > 0 && i - laughed > 1 && last - i > 1)) {
      laughed = i;
      return { ...l, sound: i === last && lines.length > 1 ? 'big laugh' : 'laugh' };
    }
    return l;
  });
}
