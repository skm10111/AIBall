/**
 * Character exposure over recent completed episodes (derived from the saved history, so it survives video cleanup):
 * how much story attention each character got. The story engine gives a gentle boost to stories about a character
 * who has had less attention; it never touches the race, and never forces anyone to speak.
 */
import { CHAR_KEYS, type CharKey, type EpisodeRecord } from '../types';

export const EXPOSURE_WINDOW = 10;

export interface Exposure {
  /** episodes this character was the opening story's main character */
  primary: number;
  openingLines: number;
  /** victory + reaction lines */
  endingLines: number;
  victories: number;
  /** total characters of dialogue spoken (a proxy for screen time) */
  dialogueChars: number;
  /** last episode it was the main character (0 = never in the window) */
  lastFeatured: number;
  /** 0–1 share of the attention in the window */
  share: number;
}

export function exposureStats(history: readonly EpisodeRecord[], window = EXPOSURE_WINDOW): Record<CharKey, Exposure> {
  const out = Object.fromEntries(
    CHAR_KEYS.map((k) => [k, { primary: 0, openingLines: 0, endingLines: 0, victories: 0, dialogueChars: 0, lastFeatured: 0, share: 0.25 }]),
  ) as Record<CharKey, Exposure>;
  const recent = [...history].sort((a, b) => a.number - b.number).slice(-window);
  for (const e of recent) {
    // tolerate partial or older records: a missing part simply counts as no attention
    const f = e.script?.focus;
    if (f && out[f]) {
      out[f].primary++;
      out[f].lastFeatured = e.number;
    }
    for (const l of e.script?.lines ?? [])
      if (out[l.speaker]) {
        out[l.speaker].openingLines++;
        out[l.speaker].dialogueChars += l.text.length;
      }
    for (const l of [...(e.ending?.victory ?? []), ...(e.ending?.reaction ?? [])])
      if (out[l.speaker]) {
        out[l.speaker].endingLines++;
        out[l.speaker].dialogueChars += l.text.length;
      }
    for (const w of e.outcome?.winners ?? []) if (out[w]) out[w].victories++;
  }
  // attention score: being the main character counts most, then lines spoken
  const score = (x: Exposure) => x.primary * 3 + x.openingLines + x.endingLines;
  const total = CHAR_KEYS.reduce((a, k) => a + score(out[k]), 0);
  if (total > 0) for (const k of CHAR_KEYS) out[k].share = score(out[k]) / total;
  return out;
}

/**
 * Weight factor for a story about `focus`: >1 when it had less than its fair share of attention, <1 when more
 * (0.7–1.6; 1 with fewer than 3 episodes of history).
 */
export function exposureBoost(ex: Record<CharKey, Exposure>, focus: CharKey, episodes: number): number {
  if (episodes < 3) return 1;
  const fair = 1 / CHAR_KEYS.length;
  const d = (fair - ex[focus].share) / fair;
  return Math.max(0.7, Math.min(1.6, 1 + d * 0.9));
}
