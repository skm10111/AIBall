/**
 * Smart Power Grid hook director: picks the most extreme moment of the finished race and the video opens with a
 * 3-second clip of it: a clean, spotlit close-up of the character with only the dialogue, no text or power numbers.
 * Candidates, best first:
 *  - comedy: a free fall, a stolen skill, a curse, a swap, a blast, a flight on the Book of Wings, a blocked book;
 *  - a pile-up or an overtake;
 *  - achievement: a legendary / mythical skill, the first ball home.
 * Everything comes from what really happened in the race; nothing here changes the race.
 */
import type { HookPlan } from '../../types/presentation';

export const HOOK_SECONDS = 3;
/** the clip starts this long before the moment, so the viewer sees it coming */
export const HOOK_LEAD = 1.3;

export type HookKind = 'comedy' | 'achievement';

export interface HookMoment {
  /** race time of the moment (simulation seconds of the race) */
  t: number;
  kind: HookKind;
  /** the kind of moment (free-fall, book-theft, calc-lead, …): a type is not used again within HOOK_MEMORY episodes */
  type: string;
  /** the character the clip follows */
  hero: number;
  caption: string;
  /** small tag over the caption (the book, …) */
  sub: string;
  color: string;
  score: number;
}

/** the race facts the director reads (plain data, so it is easy to test) */
export interface HookInput {
  names: string[];
  colors: string[];
  /** race time of GO: nothing right at the start is a hook */
  goTime: number;
  books: Array<{ hero: number; book: string; t: number; target?: number; outcome: string }>;
  freefalls: Array<{ hero: number; t: number }>;
  /** legendary / mythical skills collected */
  legendary: Array<{ hero: number; t: number; rarity: string; name: string }>;
  firstFinish: { hero: number; t: number } | null;
  /** overtakes and balls bunched up */
  moments?: Array<{ kind: string; hero: number; t: number }>;
  /** when somebody is talking (a moment with a line in the clip is more fun) */
  lines?: Array<{ start: number; end: number }>;
  /** race time of the break: a clip around it would show the black hole instead of the moment */
  breakAt?: number;
  /** the one the episode's bet is about: the clip under the card should show them */
  star?: number;
}

const BOOK_NAME: Record<string, string> = {
  twins: 'BOOK OF TWINS',
  theft: 'BOOK OF THEFT',
  wings: 'BOOK OF WINGS',
  doom: 'BOOK OF DOOM',
  valhalla: 'BOOK OF VALHALLA',
  fortune: 'BOOK OF FORTUNE',
  haste: 'BOOK OF HASTE',
  time: 'BOOK OF TIME',
  swap: 'BOOK OF SWAP',
  chaos: 'BOOK OF CHAOS',
};

/** every hook candidate of the race with its score (pure) */
export function hookCandidates(r: HookInput): HookMoment[] {
  const N = (i: number | undefined) => (i !== undefined && r.names[i] ? r.names[i].toUpperCase() : 'SOMEONE');
  const C = (i: number) => r.colors[i] ?? '#ffd84d';
  const out: HookMoment[] = [];
  const push = (m: HookMoment) => {
    if (m.t < r.goTime + 2) return;
    if (r.breakAt !== undefined && m.t > r.breakAt - (HOOK_SECONDS - HOOK_LEAD) - 0.2 && m.t < r.breakAt + HOOK_LEAD + 0.2) return;
    // somebody says something in the clip: the scene tells itself
    const spoken = (r.lines ?? []).some((l) => l.start < m.t + HOOK_SECONDS - HOOK_LEAD - 0.6 && l.end > m.t - HOOK_LEAD + 0.6);
    out.push({ ...m, score: m.score + (spoken ? 1 : 0) + (r.star === m.hero ? 4 : 0) });
  };
  for (const f of r.freefalls)
    push({ t: f.t, hero: f.hero, kind: 'comedy', type: 'free-fall', caption: `${N(f.hero)} FALLS THROUGH EVERYTHING!`, sub: 'FREE FALL', color: C(f.hero), score: 10.5 });
  for (const b of r.books) {
    const sub = BOOK_NAME[b.book] ?? 'BOOK';
    const a = N(b.hero);
    if (b.outcome === 'blocked') {
      push({ t: b.t, hero: b.hero, kind: 'comedy', type: 'book-blocked', caption: `${a}'S BOOK GETS BLOCKED!`, sub, color: C(b.hero), score: 8.2 });
      continue;
    }
    if (b.outcome !== 'done') continue;
    const text: Record<string, [string, number]> = {
      theft: [`${a} ROBS ${N(b.target)}!`, 9],
      doom: [`${a} CURSES ${N(b.target)}!`, 9],
      swap: [`${a} SWAPS WITH ${N(b.target)}!`, 9],
      chaos: [`${a} BLASTS EVERYONE OFF COURSE!`, 9.2],
      wings: [`${a} FLIES OVER THE TRACK!`, 8.6],
      time: [`${a} FREEZES EVERYONE!`, 8],
      twins: [`TWO ${a}S ON THE TRACK!`, 10],
    };
    const hit = text[b.book];
    if (hit) push({ t: b.t, hero: b.hero, kind: 'comedy', type: `book-${b.book}`, caption: hit[0], sub, color: C(b.hero), score: hit[1] });
  }
  for (const m of r.moments ?? [])
    push(
      m.kind === 'overtake'
        ? { t: m.t, hero: m.hero, kind: 'achievement', type: 'overtake', caption: `${N(m.hero)} OVERTAKES!`, sub: 'OVERTAKE', color: C(m.hero), score: 7 }
        : { t: m.t, hero: m.hero, kind: 'comedy', type: 'pile-up', caption: `${N(m.hero)} IN A PILE-UP!`, sub: 'PILE-UP', color: C(m.hero), score: 6.8 },
    );
  for (const l of r.legendary)
    push({
      t: l.t,
      hero: l.hero,
      kind: 'achievement',
      type: `skill-${l.rarity}`,
      caption: `${N(l.hero)} GRABS A ${l.rarity.toUpperCase()} SKILL!`,
      sub: l.name.toUpperCase(),
      color: C(l.hero),
      score: l.rarity === 'mythical' ? 8.4 : 7.8,
    });
  if (r.firstFinish)
    push({
      t: r.firstFinish.t,
      hero: r.firstFinish.hero,
      kind: 'achievement',
      type: 'first-finish',
      caption: `${N(r.firstFinish.hero)} CROSSES THE LINE FIRST!`,
      sub: 'FIRST FINISH',
      color: C(r.firstFinish.hero),
      score: 6,
    });
  return out;
}

/** a hook type is not used again for this many episodes (when the race offers anything else) */
export const HOOK_MEMORY = 12;

/**
 * The best moment whose type was not used in the last HOOK_MEMORY episodes (`recent`: hook types of the latest
 * episodes, newest first): highest score, then the earliest. When every moment of this race was used recently, the
 * one used longest ago wins. Deterministic.
 */
export function pickHook(r: HookInput, recent: readonly string[] = []): HookMoment | null {
  const all = hookCandidates(r);
  if (!all.length) return null;
  const mem = recent.slice(0, HOOK_MEMORY);
  // how long ago the type was used (Infinity = not within the memory)
  const age = (m: HookMoment) => {
    const i = mem.indexOf(m.type);
    return i < 0 ? Infinity : i;
  };
  all.sort((a, b) => age(b) - age(a) || b.score - a.score || a.t - b.t);
  return all[0];
}

/** the hook clip fades up from the dark and flashes white into the episode (design pixels; `age` = seconds in) */
export function drawHookFlash(ctx: CanvasRenderingContext2D, W: number, H: number, hook: HookPlan, age: number): void {
  const left = hook.seconds - age;
  if (left < 0.2) {
    ctx.fillStyle = `rgba(255,255,255,${Math.min(1, (0.2 - left) / 0.2) * 0.9})`;
    ctx.fillRect(0, 0, W, H);
  }
}
