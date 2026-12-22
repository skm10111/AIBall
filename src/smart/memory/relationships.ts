/**
 * Relationships between the four characters: five internal scores per pair that move a little after each episode
 * (never more than a few points), drift back toward their baseline, and are only ever shown as plain-language
 * summaries. A run of wins never turns a pair permanently hostile: rivalry is capped and respect rises with it.
 */
import type { RaceOutcome, CharKey, EpisodeScript } from '../types';
import { baseline, pairKey, pairs } from './defaults';
import { REL_DIMS, type MemoryProposals, type MemoryState, type RelDim, type Relationship } from './types';

export const REL_MIN = 5;
export const REL_MAX = 95;
/** rivalry never goes above this (no permanent hostility) */
export const RIVALRY_CAP = 85;
/** largest change of one score in one episode */
export const REL_STEP = 4;

export function rel(m: MemoryState, a: CharKey, b: CharKey): Relationship {
  const k = pairKey(a, b);
  const r = m.relationships[k];
  if (r) return r;
  const [x, y] = k.split('+') as [CharKey, CharKey];
  return { pair: k, a: x, b: y, scores: baseline(k), disagreements: [], shared: [], recent: [], lastFeatured: 0 };
}

/** a plain-language summary ("Strong competitive rivalry with mutual respect") */
export function summarize(r: Relationship): string {
  const s = r.scores;
  const parts: string[] = [];
  if (s.rivalry >= 60) parts.push(s.respect >= 50 ? 'Strong competitive rivalry with mutual respect' : 'Strong competitive rivalry');
  else if (s.rivalry >= 40) parts.push('Friendly rivalry');
  if (s.friendship >= 65) parts.push(s.trust >= 60 ? 'close, supportive friends' : 'good friends');
  else if (s.friendship >= 45) parts.push('friendly');
  else parts.push('still warming up to each other');
  if (s.teasing >= 55) parts.push('lots of friendly teasing');
  if (r.disagreements.length) parts.push(`unresolved: ${r.disagreements[r.disagreements.length - 1]}`);
  const text = parts.join('; ');
  return text.charAt(0).toUpperCase() + text.slice(1) + '.';
}

const clamp = (v: number, dim: RelDim) => Math.max(REL_MIN, Math.min(dim === 'rivalry' ? RIVALRY_CAP : REL_MAX, Math.round(v)));

/** applies one accepted change (each score moves at most REL_STEP) */
export function applyRelationshipChange(m: MemoryState, pair: string, changes: Partial<Record<RelDim, number>>, episode: number, kind: string, note: string): void {
  const [a, b] = pair.split('+') as [CharKey, CharKey];
  const r = rel(m, a, b);
  for (const d of REL_DIMS) {
    const delta = changes[d];
    if (!delta) continue;
    const step = Math.max(-REL_STEP, Math.min(REL_STEP, delta));
    r.scores[d] = clamp(r.scores[d] + step, d);
  }
  // rivalry pulls respect along: rivals who keep meeting at the top learn to respect each other
  if (r.scores.rivalry >= 60 && r.scores.respect < r.scores.rivalry - 25) r.scores.respect = clamp(r.scores.respect + 1, 'respect');
  if (kind !== 'drift') {
    r.recent.push({ episode, kind, note });
    if (r.recent.length > 12) r.recent = r.recent.slice(-12);
  }
  m.relationships[pair] = r;
}

/** how the episode's opening and result move the six relationships (small steps; proposals the user can untick) */
export function relationshipChanges(
  m: MemoryState,
  script: EpisodeScript,
  outcome: RaceOutcome,
  ending: { reaction: Array<{ speaker: CharKey; dialogueId: string }> },
): MemoryProposals['relationships'] {
  const out = new Map<string, MemoryProposals['relationships'][number]>();
  const add = (a: CharKey, b: CharKey, changes: Partial<Record<RelDim, number>>, kind: string, note: string) => {
    if (a === b) return;
    const k = pairKey(a, b);
    const cur = out.get(k) ?? { accept: true, pair: k, changes: {}, note: '', kind };
    for (const [d, v] of Object.entries(changes) as Array<[RelDim, number]>) cur.changes[d] = (cur.changes[d] ?? 0) + v;
    cur.note = cur.note ? `${cur.note}; ${note}` : note;
    if (cur.kind === 'race') cur.kind = kind;
    out.set(k, cur);
  };
  const rank = (k: CharKey) => outcome.powerRanking.find((r) => r.who === k);
  // the result: the top two compete, a close finish earns respect
  const [r1, r2] = [...outcome.powerRanking].sort((a, b) => a.rank - b.rank);
  if (r1 && r2 && r1.who !== r2.who) {
    const close = r1.power > 0 && (r1.power - r2.power) / r1.power <= 0.05;
    add(r1.who, r2.who, close ? { rivalry: 2, respect: 2 } : { rivalry: 1 }, 'race', close ? 'close finish at the top' : 'first and second');
  }
  // the opening
  const f = script.focus;
  const resp = script.responder || null;
  const refs = script.memory;
  if (resp) {
    const kind = script.responseKind;
    if (kind === 'tease') add(f, resp, { teasing: 2 }, 'teasing', 'teased before the race');
    else if (kind === 'support') add(f, resp, { friendship: 2, trust: 2 }, 'support', 'support before the race');
    else if (kind === 'doubt') add(f, resp, { trust: -1, rivalry: 1 }, 'doubt', 'doubted before the race');
    else if (kind === 'rival') add(f, resp, { rivalry: 2 }, 'rivalry', 'rivals before the race');
  }
  if (refs?.pair) {
    const [a, b] = refs.pair.split('+') as [CharKey, CharKey];
    if (refs.pairKind === 'encourage' || refs.pairKind === 'help')
      add(a, b, { friendship: 3, trust: 3 }, refs.pairKind, refs.pairKind === 'help' ? 'helped before the race' : 'encouraged before the race');
    else if (refs.pairKind === 'respect') add(a, b, { respect: 3 }, 'respect', 'showed respect');
    else if (refs.pairKind === 'bet') add(a, b, { teasing: 2, friendship: 1 }, 'bet', 'made a friendly bet');
  }
  // the reaction: a doubter admits it, a rival concedes, a winner praises the runner-up
  for (const l of ending.reaction) {
    const id = l.dialogueId;
    if (id.startsWith('react.doubter-wrong') && resp) add(l.speaker, f, { respect: 3, trust: 1 }, 'respect', 'admitted being wrong');
    if (id.startsWith('mem.react.concede') && outcome.winners[0]) add(l.speaker, outcome.winners[0], { respect: 3 }, 'respect', 'conceded the race');
    if (id.startsWith('mem.react.respect')) {
      const other = ending.reaction.find((x) => x.speaker !== l.speaker);
      if (other) add(l.speaker, other.speaker, { respect: 2, friendship: 1 }, 'respect', 'praised a close race');
    }
  }
  // drift: a pair not fighting for the top cools down a little (no permanent hostility)
  for (const [a, b] of pairs()) {
    const k = pairKey(a, b);
    if (out.has(k)) continue;
    const r = rel(m, a, b);
    const base = baseline(k);
    const ra = rank(a)?.rank ?? 9;
    const rb = rank(b)?.rank ?? 9;
    if (r.scores.rivalry > base.rivalry + 5 && Math.min(ra, rb) > 1) out.set(k, { accept: true, pair: k, changes: { rivalry: -1 }, note: 'rivalry cools down', kind: 'drift' });
  }
  return [...out.values()];
}

/** the other character a teasing / supporting line most likely comes from */
export function relationshipWeight(m: MemoryState | undefined, a: CharKey, b: CharKey, mood: 'tease' | 'support' | 'rival'): number {
  if (!m) return 1;
  const s = rel(m, a, b).scores;
  const v = mood === 'tease' ? s.teasing : mood === 'support' ? (s.friendship + s.trust) / 2 : s.rivalry;
  return 0.5 + v / 50;
}

export function allSummaries(m: MemoryState): Array<{ pair: string; a: CharKey; b: CharKey; text: string }> {
  return pairs().map(([a, b]) => ({ pair: pairKey(a, b), a, b, text: summarize(rel(m, a, b)) }));
}
