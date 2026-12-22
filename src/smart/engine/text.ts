/** Small helpers for the story engine: a seeded random stream, text normalisation, similarity and variables. */

/** mulberry32: small, deterministic */
export class StoryRng {
  private s: number;
  constructor(seed: number) {
    this.s = seed >>> 0 || 0x9e3779b9;
  }
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  int(lo: number, hi: number): number {
    return lo + Math.floor(this.next() * (hi - lo));
  }
  pick<T>(arr: readonly T[]): T {
    return arr[this.int(0, arr.length)];
  }
  /** weighted pick (weights > 0) */
  weighted<T>(items: readonly T[], weight: (x: T) => number): T {
    const ws = items.map((x) => Math.max(1e-6, weight(x)));
    let r = this.next() * ws.reduce((a, b) => a + b, 0);
    for (let i = 0; i < items.length; i++) {
      r -= ws[i];
      if (r <= 0) return items[i];
    }
    return items[items.length - 1];
  }
}

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** lower case, letters and digits only (accents removed), single spaces */
export function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const STOP = new Set(['the', 'a', 'an', 'i', 'is', 'to', 'it', 'my', 'me', 'you', 'and', 'of', 'that', 's', 'this', 'in', 'on', 'for', 'be', 'm', 'll', 't', 'at']);

function words(text: string): Set<string> {
  return new Set(
    normalize(text)
      .split(' ')
      .filter((w) => w && !STOP.has(w)),
  );
}

/** word overlap (Jaccard) of two lines, 0–1 */
export function similarity(a: string, b: string): number {
  const A = words(a);
  const B = words(b);
  if (!A.size || !B.size) return normalize(a) === normalize(b) ? 1 : 0;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return inter / (A.size + B.size - inter);
}

export const SIMILAR = 0.6;

const STOP3 = new Set(['a', 'an', 'the', 'i', 'you', 'is', 'it', 'to', 'of', 'and', 'in', 'on', 'for', 'my', 'me', 'this', 'that', 'be', 'are', 'was', 'at', 'so', 'we']);

/**
 * The two lines repeat a phrase: three words in a row (not just "is it the") appear in both, or the shorter
 * line is contained in the longer one ("Hypothesis: I win." / "Hypothesis: I win. Testing now.").
 */
export function sharesPhrase(a: string, b: string): boolean {
  const ta = normalize(a).split(' ').filter(Boolean);
  const tb = normalize(b).split(' ').filter(Boolean);
  if (!ta.length || !tb.length) return false;
  const [s, l] = ta.length <= tb.length ? [ta.join(' '), tb.join(' ')] : [tb.join(' '), ta.join(' ')];
  if (s.split(' ').length >= 2 && ` ${l} `.includes(` ${s} `)) return true;
  const grams = (t: string[]) => {
    const out = new Set<string>();
    for (let i = 0; i + 3 <= t.length; i++) {
      const g = t.slice(i, i + 3);
      if (g.some((w) => !STOP3.has(w))) out.add(g.join(' '));
    }
    return out;
  };
  const ga = grams(ta);
  for (const g of grams(tb)) if (ga.has(g)) return true;
  return false;
}

/** the shape of an opening sentence: its first three words, names and numbers masked */
export function openingShape(text: string, names: readonly string[]): string {
  let t = normalize(text);
  for (const n of names) if (n) t = t.replace(new RegExp(`\\b${normalize(n)}\\b`, 'g'), '#');
  return t
    .replace(/\b\d+\b/g, '0')
    .split(' ')
    .slice(0, 3)
    .join(' ');
}

export type Vars = Record<string, string | number | null | undefined>;

/** fills {name} variables; null when one cannot be filled (the line is then not usable) */
export function resolve(text: string, vars: Vars): string | null {
  let ok = true;
  const out = text.replace(/\{([a-z0-9]+)\}/g, (_, k: string) => {
    const v = vars[k];
    if (v === null || v === undefined || v === '') {
      ok = false;
      return '';
    }
    return String(v);
  });
  return ok && !hasPlaceholder(out) ? out : null;
}

export function hasPlaceholder(text: string): boolean {
  return /\{[^}]*\}/.test(text);
}

/** "{pet}" → "Rocky", "{stakes}" etc.: first letter upper case at a sentence start */
export function capitalize(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}
