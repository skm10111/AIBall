/**
 * Episode reset: rolls the Smart Power Grid universe back so that only episodes 1…keep remain (keep = 0 resets all).
 *
 * Exact path: every commit saves a snapshot of the universe as it was just before that episode
 * (snapshots/before-<number>.json). Rolling back to `keep` restores the episode-driven state of the snapshot taken
 * before episode keep + 1: cliffhangers, dialogue usage, the character memory (memories, promises, arcs,
 * relationship scores, jokes, events) and the profile fields an episode changes (accessories, personal events).
 *
 * Kept from the current universe: the episode records that stay (their video and Drive status are newer than the
 * snapshot), profile and settings edits, the memory settings, and things added by hand since the snapshot (manual
 * memories, story events, running jokes, audience notes).
 *
 * Approximate path (an episode without a snapshot, e.g. made before snapshots existed or imported): everything an
 * episode after `keep` created is removed and its references cleared, but relationship scores and joke use counts
 * cannot be wound back. `notes` says so.
 */
import { defaultMemoryState } from '../../src/smart/memory/defaults';
import type { MemoryState } from '../../src/smart/memory/types';
import { defaultProfiles } from '../../src/smart/profiles';
import { CHAR_KEYS } from '../../src/smart/types';
import { emptyUsage, type Universe } from './store';

/** the parts of a universe a snapshot needs */
export type Snapshot = Pick<Universe, 'episodes' | 'cliffhangers' | 'usage' | 'memory' | 'profiles'>;

export interface RollbackResult {
  exact: boolean;
  removedIds: string[];
  notes: string[];
}

/** the snapshot that stands for "nothing has happened yet" */
export function emptySnapshot(u: Universe): Snapshot {
  const def = defaultProfiles();
  const profiles = structuredClone(u.profiles);
  for (const k of CHAR_KEYS) {
    profiles[k].accessories = [...def[k].accessories];
    profiles[k].personalEvents = [];
  }
  return { episodes: [], cliffhangers: [], usage: emptyUsage(), memory: defaultMemoryState(), profiles };
}

/** a snapshot can be used for `keep` only if it holds exactly the episodes that stay */
export function snapshotFits(s: Snapshot | null, u: Universe, keep: number): s is Snapshot {
  if (!s || !Array.isArray(s.episodes) || !s.memory || !s.usage) return false;
  const want = u.episodes
    .filter((e) => e.number <= keep)
    .map((e) => e.id)
    .sort();
  const have = s.episodes.map((e) => e.id).sort();
  return want.length === have.length && want.every((id, i) => id === have[i]);
}

/** rolls `u` back in place; `snap` is the snapshot taken before episode keep + 1 (or null) */
export function rollbackUniverse(u: Universe, keep: number, snap: Snapshot | null): RollbackResult {
  const removed = u.episodes.filter((e) => e.number > keep);
  const removedIds = removed.map((e) => e.id);
  const source = keep === 0 && !snapshotFits(snap, u, 0) ? emptySnapshot(u) : snap;
  if (snapshotFits(source, u, keep)) {
    restore(u, keep, source);
    return { exact: true, removedIds, notes: [] };
  }
  approximate(u, keep, new Set(removedIds));
  return {
    exact: false,
    removedIds,
    notes: [
      'No snapshot was saved before this episode, so the reset is approximate.',
      'Relationship scores, joke use counts and accessories gained in removed episodes stay as they are.',
    ],
  };
}

function restore(u: Universe, keep: number, s: Snapshot): void {
  const cur = u.memory;
  const mem: MemoryState = structuredClone(s.memory);
  mem.settings = structuredClone(cur.settings);
  // things added by hand since the snapshot stay
  const ids = <T extends { id: string }>(xs: T[]) => new Set(xs.map((x) => x.id));
  const known = { memories: ids(mem.memories), events: ids(mem.events), jokes: ids(mem.jokes), audience: ids(mem.audience) };
  for (const m of cur.memories) if (!known.memories.has(m.id) && (m.sourceEpisode ?? 0) === 0) mem.memories.push(structuredClone(m));
  for (const e of cur.events)
    if (!known.events.has(e.id)) mem.events.push({ ...structuredClone(e), ...(e.usedEpisode > keep ? { status: 'queued' as const, usedEpisode: 0 } : {}) });
  for (const j of cur.jokes) if (!known.jokes.has(j.id)) mem.jokes.push({ ...structuredClone(j), lastUsed: j.lastUsed > keep ? 0 : j.lastUsed });
  for (const a of cur.audience) if (!known.audience.has(a.id)) mem.audience.push({ ...structuredClone(a), usedIn: a.usedIn.filter((n) => n <= keep) });
  clearDanglingNext(mem);
  u.memory = mem;
  u.cliffhangers = structuredClone(s.cliffhangers);
  for (const c of u.cliffhangers)
    if (c.status === 'reserved') {
      c.status = 'pending';
      c.reservedBy = '';
    }
  u.usage = structuredClone(s.usage);
  for (const k of CHAR_KEYS)
    if (s.profiles?.[k]) {
      u.profiles[k].accessories = [...s.profiles[k].accessories];
      u.profiles[k].personalEvents = [...s.profiles[k].personalEvents];
    }
  u.episodes = u.episodes.filter((e) => e.number <= keep);
}

function approximate(u: Universe, keep: number, removed: Set<string>): void {
  const kept = u.episodes.filter((e) => e.number <= keep).sort((a, b) => a.number - b.number);
  u.episodes = kept;
  const last = kept[kept.length - 1];
  // cliffhangers: those created by removed episodes go; the last kept episode's question is open again
  u.cliffhangers = u.cliffhangers.filter((c) => !removed.has(c.sourceEpisodeId));
  for (const c of u.cliffhangers) {
    if (removed.has(c.consumedEpisodeId)) c.consumedEpisodeId = '';
    if (last && c.id === last.cliffhangerId) {
      c.status = 'pending';
      c.consumedEpisodeId = '';
    } else if (c.status === 'pending' || c.status === 'reserved') c.status = 'cancelled';
    c.reservedBy = '';
  }
  // dialogue usage, rebuilt from the episodes that stay
  u.usage.episodes = u.usage.episodes.filter((x) => x.episode <= keep);
  u.usage.lines = {};
  for (const e of kept)
    for (const l of [...e.script.lines, ...e.ending.victory, ...e.ending.reaction])
      if (l.dialogueId) u.usage.lines[l.dialogueId] = { count: (u.usage.lines[l.dialogueId]?.count ?? 0) + 1, last: e.number };
  // memory: remove what later episodes created, clear their references
  const m = u.memory;
  const back = (n: number) => (n > keep ? 0 : n);
  m.memories = m.memories.filter((x) => !removed.has(x.sourceEpisodeId) && x.sourceEpisode <= keep);
  for (const x of m.memories) x.lastReferenced = back(x.lastReferenced);
  m.promises = m.promises.filter((p) => !removed.has(p.sourceEpisodeId) && p.sourceEpisode <= keep);
  for (const p of m.promises) {
    p.lastReferenced = back(p.lastReferenced);
    p.progress = p.progress.filter((x) => x.episode <= keep);
    if (p.fulfilledEpisode > keep) {
      p.fulfilledEpisode = 0;
      p.status = 'in-progress';
    }
    if (p.status === 'broken' && p.expiresEpisode > keep) p.status = 'in-progress';
  }
  m.arcs = m.arcs.filter((a) => a.startEpisode <= keep);
  for (const a of m.arcs) {
    a.lastReferenced = back(a.lastReferenced);
    a.log = a.log.filter((x) => x.episode <= keep);
    if (a.resolvedEpisode > keep) {
      a.resolvedEpisode = 0;
      a.outcome = '';
      a.status = 'active';
    }
  }
  for (const r of Object.values(m.relationships)) {
    r.recent = r.recent.filter((x) => x.episode <= keep);
    r.lastFeatured = back(r.lastFeatured);
  }
  for (const j of m.jokes) j.lastUsed = back(j.lastUsed);
  for (const e of m.events)
    if (e.usedEpisode > keep) {
      e.status = 'queued';
      e.usedEpisode = 0;
    }
  for (const a of m.audience) a.usedIn = a.usedIn.filter((n) => n <= keep);
  clearDanglingNext(m);
  for (const k of CHAR_KEYS) u.profiles[k].personalEvents = u.profiles[k].personalEvents.filter((p) => Number(p.split(':')[0]) <= keep);
}

/** a hand-picked "use next" that points at something no longer there is cleared */
function clearDanglingNext(m: MemoryState): void {
  const has = (xs: Array<{ id: string }>, id: string) => !id || xs.some((x) => x.id === id);
  if (!has(m.memories, m.next.memoryId)) m.next.memoryId = '';
  if (!has(m.events, m.next.eventId)) m.next.eventId = '';
  if (!has(m.jokes, m.next.jokeId)) m.next.jokeId = '';
  if (!has(m.arcs, m.next.arcId)) m.next.arcId = '';
  if (!has(m.promises, m.next.promiseId)) m.next.promiseId = '';
}
