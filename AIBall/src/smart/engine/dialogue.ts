/**
 * Picks dialogue from the library with the anti-repetition rules: an exact line not within `dialogueCooldown`
 * episodes, the same opening shape not within 5 episodes, no line similar to one in this script or in the last 5
 * episodes, rarely used lines preferred. When the pool runs dry the rules relax one at a time (never: unresolved
 * variables, a relative or pet that is disabled, or the same line twice in one script).
 */
import { relative, petName } from '../profiles';
import { entriesFor, type DialogueEntry } from '../library';
import type { CharacterProfile, CharKey, DialogueUsage, SmartSettings } from '../types';
import { openingShape, resolve, sharesPhrase, similarity, SIMILAR, type StoryRng, type Vars } from './text';

export const OPENING_WINDOW = 5;
export const SIMILAR_WINDOW = 5;

export interface PickContext {
  /** episode number being written */
  episode: number;
  usage: DialogueUsage;
  settings: SmartSettings;
  profiles: Record<CharKey, CharacterProfile>;
  /** library ids already in this script */
  used: Set<string>;
  /** resolved texts already in this script */
  texts: string[];
}

export interface Picked {
  entry: DialogueEntry;
  text: string;
  stakes: string;
  /** 0 = every rule held; higher = rules relaxed */
  relaxed: number;
}

/** the speaker's own personal variables (their pet, relatives, food) */
export function personalVars(p: CharacterProfile): Vars {
  return {
    pet: petName(p),
    sister: relative(p, 'sister'),
    brother: relative(p, 'brother'),
    cousin: relative(p, 'cousin'),
    friend: relative(p, 'friend'),
    grandmother: relative(p, 'grandmother'),
    mother: relative(p, 'mother'),
    food: p.favouriteFood || null,
    accessory: p.accessories[0] ?? null,
  };
}

function relativesOk(e: DialogueEntry, p: CharacterProfile): boolean {
  for (const r of e.requires) {
    if (r.startsWith('rel:') && !relative(p, r.slice(4))) return false;
    if (r.startsWith('pet:') && !p.pets.some((x) => x.enabled && x.kind.toLowerCase().includes(r.slice(4)))) return false;
  }
  return true;
}

export function allNames(profiles: Record<CharKey, CharacterProfile>): string[] {
  const out: string[] = [];
  for (const p of Object.values(profiles)) {
    out.push(p.name);
    for (const r of [...p.family, ...p.friends]) out.push(r.name);
    for (const x of p.pets) out.push(x.name);
  }
  return out.filter(Boolean);
}

/** the lines usable at all (requirements met), resolved */
export function candidates(slot: string, speaker: CharKey, vars: Vars, ctx: PickContext): Array<{ entry: DialogueEntry; text: string; stakes: string }> {
  const p = ctx.profiles[speaker];
  if (slot === 'sig' && !p.dialogueCategories.includes('signature')) return [];
  const all: Vars = { ...vars, ...personalVars(p) };
  const out: Array<{ entry: DialogueEntry; text: string; stakes: string }> = [];
  for (const e of entriesFor(slot, speaker)) {
    if (ctx.used.has(e.id) || !relativesOk(e, p)) continue;
    const raw = resolve(e.text, all);
    if (!raw) continue;
    // a variable at the start of a sentence ("{memory}. I have not forgotten!") is capitalised
    const text = raw.replace(/(^|[.!?]\s+)([a-z])/g, (_m, p: string, c: string) => p + c.toUpperCase());
    const stakes = e.stakes ? resolve(e.stakes, all) : '';
    if (stakes === null) continue;
    out.push({ entry: e, text, stakes });
  }
  return out;
}

export function pickLine(slot: string, speaker: CharKey, vars: Vars, ctx: PickContext, rng: StoryRng, opts: { opening?: boolean; maxRelax?: number } = {}): Picked | null {
  const pool = candidates(slot, speaker, vars, ctx);
  if (!pool.length) return null;
  const names = allNames(ctx.profiles);
  const recent = ctx.usage.episodes.filter((u) => ctx.episode - u.episode <= SIMILAR_WINDOW && u.episode < ctx.episode);
  const recentShapes = new Set(ctx.usage.episodes.filter((u) => ctx.episode - u.episode <= OPENING_WINDOW && u.episode < ctx.episode).map((u) => u.opening));
  const recentTexts = recent.flatMap((u) => u.texts);
  const cooldown = ctx.settings.dialogueCooldown;
  const lastUse = (id: string) => ctx.usage.lines[id]?.last ?? -Infinity;
  const rules: Array<(c: (typeof pool)[number]) => boolean> = [
    // 0: exact repeat window
    (c) => ctx.episode - lastUse(c.entry.id) > cooldown,
    // 1: opening sentence shape
    (c) => !opts.opening || !recentShapes.has(openingShape(c.text, names)),
    // 2: similar to a recent episode's line
    (c) => !recentTexts.some((t) => similarity(t, c.text) >= SIMILAR),
    // 3: similar to a line already in this script
    (c) => !ctx.texts.some((t) => similarity(t, c.text) >= SIMILAR),
  ];
  // relax from the least important rule: opening shape, then recent similarity, then the exact window
  const relaxOrder = [[0, 1, 2, 3], [0, 2, 3], [0, 3], [3], []];
  for (let level = 0; level < Math.min(relaxOrder.length, (opts.maxRelax ?? 9) + 1); level++) {
    // never relaxed: a line never repeats a phrase of a line already in this episode, and never claims a
    // collection of trophies the character does not have
    const ok = pool.filter((c) => relaxOrder[level].every((r) => rules[r](c)) && !ctx.texts.some((t) => sharesPhrase(t, c.text)) && claimsHold(c.text, vars));
    if (!ok.length) continue;
    const c = rng.weighted(ok, (x) => {
      const u = ctx.usage.lines[x.entry.id];
      const age = u ? ctx.episode - u.last : 1000;
      return (1 / (1 + (u?.count ?? 0))) * Math.min(3, 1 + age / 20);
    });
    return { ...c, relaxed: level };
  }
  return null;
}

/** a line that talks about a trophy collection ("another one for the shelf") needs 2+ real wins */
const COLLECTION = /\b(shelf|shelves|collection|trophy wall|another (one|trophy|win)|trophies)\b/i;
export function claimsHold(text: string, vars: Vars): boolean {
  if (typeof vars.wins === 'number' && vars.wins < 2 && COLLECTION.test(text)) return false;
  return true;
}

/** tries every slot with all rules first, then relaxes (so a dry pool borrows from a related one before repeating) */
export function pickAny(slots: readonly string[], speaker: CharKey, vars: Vars, ctx: PickContext, rng: StoryRng, opts: { opening?: boolean } = {}): Picked | null {
  for (const slot of slots) {
    const p = pickLine(slot, speaker, vars, ctx, rng, { ...opts, maxRelax: 0 });
    if (p) return p;
  }
  for (const slot of slots) {
    const p = pickLine(slot, speaker, vars, ctx, rng, opts);
    if (p) return p;
  }
  return null;
}
