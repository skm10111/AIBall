/**
 * Memory selection: turns the character universe into story candidates for the opening (promises, story arcs,
 * callbacks to older memories, relationship moments, running jokes, hand-made events). The story engine weighs them
 * against the race-history stories by tier, relevance, freshness and importance; only one is the episode's main theme,
 * and at most one related promise rides along as a supporting theme (same character, so the story stays coherent).
 */
import { personalVars } from '../engine/dialogue';
import type { Candidate, StoryInput } from '../engine/story';
import type { UniverseStats } from '../engine/stats';
import { resolve, type Vars } from '../engine/text';
import { CHAR_KEYS, EMOTIONS, type CharKey, type Cliffhanger, type Emotion, type StoryCategory } from '../types';
import { pairKey } from './defaults';
import { openPromises } from './promises';
import { rel } from './relationships';
import { memoryGroup, type CharacterMemory, type CharacterPromise, type MemorySettings, type MemoryState, type RunningJoke, type StoryArc, type StoryEvent } from './types';

/** default reference cooldown for a memory (its own cooldown wins when set) */
export function cooldownFor(mem: CharacterMemory, s: MemorySettings): number {
  if (mem.cooldown > 0) return mem.cooldown;
  const c = s.cooldowns;
  switch (mem.category) {
    case 'birthday':
    case 'family-celebration':
    case 'shared-celebration':
      return c.family;
    case 'funny-misunderstanding':
    case 'embarrassing-incident':
    case 'pet-incident':
    case 'friendly-teasing':
      return c.funny;
    case 'running-joke':
      return c.joke;
    default:
      break;
  }
  const g = memoryGroup(mem.category);
  return g === 'emotional' ? c.emotional : g === 'competition' ? c.achievement : c.other;
}

const TAG = /^\[([a-z]+)\]\s*/;
export function parseTagged(raw: string): { text: string; emotion: Emotion } {
  const m = TAG.exec(raw);
  if (m && (EMOTIONS as readonly string[]).includes(m[1])) return { text: raw.slice(m[0].length).trim(), emotion: m[1] as Emotion };
  return { text: raw.trim(), emotion: 'neutral' };
}

interface Ctx {
  inp: StoryInput;
  m: MemoryState;
  stats: UniverseStats;
  name: (k: CharKey) => string;
  base: (k: CharKey) => Vars;
}

function ctxOf(inp: StoryInput, stats: UniverseStats): Ctx | null {
  const m = inp.memory;
  if (!m) return null;
  const name = (k: CharKey) => inp.profiles[k].name;
  return { inp, m, stats, name, base: (k) => ({ focus: name(k), episode: inp.episode, wins: stats.chars[k].wins }) };
}

// ---- builders (each returns one candidate for one item) --------------------------------------------------------------

function promiseCandidate(x: Ctx, p: CharacterPromise): Candidate {
  const s = x.stats.chars[p.character];
  const close = s.lastRank === 2;
  const arc = x.m.arcs.find((a) => a.promiseId === p.id && (a.status === 'active' || a.status === 'planned'));
  return {
    category: 'promise',
    tier: 'promise',
    focus: p.character,
    slot: close ? 'mem.promise.close' : 'mem.promise.open',
    vars: { ...x.base(p.character), recipient: p.recipient, promise: p.what },
    kinds: ['support', 'tease', 'doubt'],
    facts: { promise: p.recipient },
    stakes: `my promise to ${p.recipient}`,
    hookKey: close ? 'promise-close' : 'promise',
    refs: { promiseId: p.id, arcId: arc?.id ?? '' },
    weight: 0.5 + p.importance / 100,
  };
}

function arcCandidate(x: Ctx, a: StoryArc): Candidate | null {
  const k = a.character;
  const s = x.stats.chars[k];
  const other = a.supporting[0];
  const vars: Vars = { ...x.base(k), other: other ? x.name(other) : null, target: a.stats.target ?? null, attempt: (a.stats.attempts ?? 0) + 1, losses: s.lossStreak || null };
  const refs = { arcId: a.id };
  switch (a.type) {
    case 'accept-defeat':
      if (s.lossStreak < 1) return null;
      return {
        category: 'story-arc',
        tier: 'arc',
        focus: k,
        slot: `mem.arc.accept-defeat.${Math.min(2, a.stage)}`,
        vars,
        kinds: ['tease', 'support'],
        facts: { losses: s.lossStreak },
        hookKey: 'accept-defeat',
        refs,
      };
    case 'perfect-strategy':
      return {
        category: 'story-arc',
        tier: 'arc',
        focus: k,
        slot: 'mem.arc.perfect-strategy',
        vars,
        kinds: ['doubt', 'joke'],
        facts: { attempt: (a.stats.attempts ?? 0) + 1 },
        hookKey: 'perfect-strategy',
        refs,
      };
    case 'defend-title':
      return {
        category: 'story-arc',
        tier: 'arc',
        focus: k,
        slot: 'mem.arc.defend-title',
        vars,
        kinds: ['rival', 'tease'],
        responder: other,
        facts: { wins: s.wins },
        hookKey: 'defend-title',
        refs,
      };
    case 'race-to':
      if (!other) return null;
      return {
        category: 'story-arc',
        tier: 'arc',
        focus: k,
        slot: 'mem.arc.race-to',
        vars,
        responder: other,
        kinds: ['rival'],
        facts: { target: a.stats.target ?? 0, [`${k}Wins`]: s.wins, [`${other}Wins`]: x.stats.chars[other].wins },
        hookKey: 'race-to',
        refs,
      };
    case 'friendship':
      // the friend who was helped now talks about returning the favour
      if (!other) return null;
      return {
        category: 'story-arc',
        tier: 'arc',
        focus: other,
        slot: 'mem.arc.friendship',
        vars: { ...x.base(other), other: x.name(k) },
        responder: k,
        kinds: ['thanks', 'support'],
        facts: {},
        hookKey: 'friendship',
        refs,
      };
    default:
      return null;
  }
}

function memoryCandidate(x: Ctx, mem: CharacterMemory): Candidate {
  const k = mem.character;
  const other = mem.related.find((r) => r !== k);
  const group = memoryGroup(mem.category);
  // a finished continuity memory (a kept promise, an ended storyline) is told like an achievement, not as unfinished
  // a sad memory (a losing run, a defeat, a broken promise) is told as a feeling, never as an achievement
  const sad = ['long-losing-streak', 'significant-defeat', 'disappointment', 'frustration', 'embarrassment', 'fear', 'promise-broken'].includes(mem.category);
  const told = sad
    ? 'emotional'
    : group === 'continuity' && (mem.status === 'resolved' || mem.category === 'promise-fulfilled' || mem.category === 'storyline')
      ? 'competition'
      : group;
  const slot = other && (group === 'relationship' || /\byou\b/i.test(mem.phrase)) ? 'mem.callback.relationship' : `mem.callback.${told}`;
  const since = x.inp.episode - Math.max(mem.lastReferenced, mem.sourceEpisode);
  const fresh = Math.min(2, Math.max(0.5, since / Math.max(1, cooldownFor(mem, x.m.settings))));
  return {
    category: 'memory',
    tier: 'memory',
    focus: k,
    slot,
    vars: { ...x.base(k), memory: mem.phrase || mem.title, ep: mem.sourceEpisode || null, other: other ? x.name(other) : null },
    responder: other,
    kinds: group === 'competition' ? ['tease', 'doubt'] : ['joke', 'support', 'tease'],
    facts: { memory: mem.title },
    hookKey: 'callback',
    refs: { memoryIds: [mem.id] },
    weight: (mem.importance / 50) * fresh * (mem.status === 'archived' ? 0.3 : 1),
  };
}

/** a running joke told with one of its variations (the least recently used one that fits the profiles) */
function jokeCandidate(x: Ctx, j: RunningJoke): Candidate | null {
  const owner = j.owner;
  const vars: Vars = { ...personalVars(x.inp.profiles[owner]), focus: x.name(owner) };
  const usable = j.variations.map((v, i) => ({ i, lines: v.map((l) => ({ by: l.by, raw: resolve(l.text, vars) })) })).filter((v) => v.lines.length && v.lines.every((l) => l.raw));
  if (!usable.length) return null;
  usable.sort((a, b) => (j.variationUse[a.i] ?? -1) - (j.variationUse[b.i] ?? -1) || ((a.i - x.inp.episode) % 97) - ((b.i - x.inp.episode) % 97));
  const v = usable[0];
  // the friend who teases the owner most delivers the punchline
  const others = CHAR_KEYS.filter((k) => k !== owner).sort((a, b) => rel(x.m, owner, b).scores.teasing - rel(x.m, owner, a).scores.teasing);
  const other = others[x.inp.episode % 2 === 0 ? 0 : Math.min(1, others.length - 1)];
  const scripted = v.lines.map((l, n) => {
    const t = parseTagged(l.raw!);
    return { speaker: l.by === 'owner' ? owner : other, text: t.text, emotion: t.emotion, id: `joke:${j.id}:${v.i}:${n}` };
  });
  const hook = resolve(j.hook, vars) ?? '';
  const since = x.inp.episode - j.lastUsed;
  return {
    category: 'running-joke',
    tier: 'joke',
    focus: owner,
    slot: '',
    vars: { ...x.base(owner) },
    responder: other,
    kinds: ['joke'],
    facts: { joke: j.title },
    scripted,
    hook,
    refs: { jokeId: j.id, jokeVariation: v.i },
    weight: j.lastUsed ? Math.min(2, since / Math.max(1, j.cooldown)) : 1.2,
  };
}

/** relationship moments for every ordered pair that has not been featured recently */
function relationshipCandidates(x: Ctx): Candidate[] {
  const out: Candidate[] = [];
  const prev = x.stats.previous;
  for (const a of CHAR_KEYS)
    for (const b of CHAR_KEYS) {
      if (a === b) continue;
      const r = rel(x.m, a, b);
      if (x.inp.episode - r.lastFeatured < x.m.settings.relationshipCooldown) continue;
      const s = r.scores;
      const sb = x.stats.chars[b];
      const pair = pairKey(a, b);
      const vars: Vars = { ...x.base(b), other: x.name(b), losses: sb.lossStreak || null };
      if (sb.lossStreak >= 3)
        out.push({
          category: 'relationship',
          tier: 'relationship',
          focus: b,
          opener: a,
          slot: 'mem.rel.encourage',
          vars,
          kinds: ['thanks'],
          facts: { losses: sb.lossStreak },
          hookKey: 'encourage',
          refs: { pair, pairKind: 'encourage', pairFrom: a },
          // friends encourage often; a rival doing it now and then is the surprise
          weight: s.friendship >= 55 ? s.friendship / 60 : 0.5,
        });
      if (prev && sb.lastRank >= 3 && s.friendship >= 55)
        out.push({
          category: 'relationship',
          tier: 'relationship',
          focus: b,
          opener: a,
          slot: 'mem.rel.help',
          vars,
          kinds: ['thanks'],
          facts: { lastRank: sb.lastRank },
          hookKey: 'help',
          refs: { pair, pairKind: 'help', pairFrom: a },
          weight: s.friendship / 70,
        });
      if (prev && prev.outcome.winners.includes(b) && x.stats.chars[a].lastRank === 2 && s.rivalry >= 45)
        out.push({
          category: 'relationship',
          tier: 'relationship',
          focus: a,
          slot: 'mem.rel.respect',
          vars: { ...x.base(a), other: x.name(b) },
          responder: b,
          kinds: ['rival', 'tease'],
          facts: { lastRank: 2 },
          hookKey: 'respect',
          refs: { pair, pairKind: 'respect', pairFrom: a },
          weight: (s.rivalry + s.respect) / 100,
        });
      if (s.teasing >= 55 && a < b)
        out.push({
          category: 'relationship',
          tier: 'relationship',
          focus: a,
          slot: 'mem.rel.bet',
          vars: { ...x.base(a), other: x.name(b) },
          responder: b,
          kinds: ['tease', 'rival'],
          facts: {},
          stakes: 'the bet',
          hookKey: 'bet',
          refs: { pair, pairKind: 'bet', pairFrom: a },
          weight: s.teasing / 80,
        });
    }
  return out;
}

const EVENT_CATEGORY: Partial<Record<StoryEvent['memoryCategory'], StoryCategory>> = {
  birthday: 'birthday',
  'family-celebration': 'family',
  'pet-incident': 'pet',
  'personal-appointment': 'commitment',
  'funny-misunderstanding': 'misunderstanding',
  'promise-made': 'commitment',
};

function eventCandidate(x: Ctx, e: StoryEvent, forced = false): Candidate {
  const t = parseTagged(e.line);
  return {
    category: EVENT_CATEGORY[e.memoryCategory] ?? 'manual',
    tier: 'special',
    focus: e.character,
    slot: '',
    vars: { ...x.base(e.character) },
    responder: e.responder || undefined,
    kinds: ['support', 'joke', 'tease'],
    facts: { event: e.stakes || e.line },
    scripted: [{ speaker: e.character, text: t.text, emotion: e.emotion || t.emotion, id: `event:${e.id}` }],
    hook: e.hook || `Can ${x.name(e.character)} win today?`,
    stakes: e.stakes || (e.promise ? `my promise to ${e.promise.recipient}` : ''),
    refs: { eventId: e.id },
    forced,
  };
}

// ---- public -------------------------------------------------------------------------------------------------------

/** every memory-based story that fits this episode */
export function memoryCandidates(inp: StoryInput, stats: UniverseStats): Candidate[] {
  const x = ctxOf(inp, stats);
  if (!x) return [];
  const { m } = x;
  const out: Candidate[] = [];
  // chosen by hand for this episode: used first
  const n = m.next;
  const forced = (c: Candidate | null) => c && out.push({ ...c, forced: true });
  if (n.eventId) {
    const e = m.events.find((v) => v.id === n.eventId && v.status === 'queued');
    if (e) out.push(eventCandidate(x, e, true));
  }
  if (n.memoryId) {
    const mem = m.memories.find((v) => v.id === n.memoryId && v.status !== 'disabled');
    if (mem) forced(memoryCandidate(x, mem));
  }
  if (n.promiseId) {
    const p = openPromises(m).find((v) => v.id === n.promiseId);
    if (p) forced(promiseCandidate(x, p));
  }
  if (n.arcId) {
    const a = m.arcs.find((v) => v.id === n.arcId && (v.status === 'active' || v.status === 'planned'));
    if (a) forced(arcCandidate(x, a));
  }
  if (n.jokeId) {
    const j = m.jokes.find((v) => v.id === n.jokeId && v.active);
    if (j) forced(jokeCandidate(x, j));
  }
  // promises: when a while has passed, or right after a near miss (meaningful progress)
  const seen = new Set<CharKey>();
  for (const p of openPromises(m)) {
    if (seen.has(p.character)) continue;
    const since = inp.episode - Math.max(p.lastReferenced, p.sourceEpisode);
    const close = stats.chars[p.character].lastRank === 2;
    if (since < 1 || (since < m.settings.promiseCooldown && !close)) continue;
    seen.add(p.character);
    out.push(promiseCandidate(x, p));
  }
  // story arcs (not every arc every episode)
  for (const a of m.arcs) {
    if (a.status !== 'active' || a.type === 'promise' || a.type === 'custom') continue;
    if (inp.episode - a.lastReferenced < m.settings.arcCooldown) continue;
    const c = arcCandidate(x, a);
    if (c) out.push(c);
  }
  // callbacks to older memories (never from the last two episodes; disabled never; archived rarely)
  for (const mem of m.memories) {
    // running jokes come back through their own variations, not as a generic callback
    if (mem.status === 'disabled' || !mem.autoReference || mem.category === 'running-joke') continue;
    if (mem.sourceEpisode && mem.sourceEpisode > inp.episode - 3) continue;
    if (mem.promiseId && openPromises(m).some((p) => p.id === mem.promiseId)) continue;
    if (inp.episode - Math.max(mem.lastReferenced, mem.sourceEpisode) < cooldownFor(mem, m.settings)) continue;
    if (mem.importance < 30) continue;
    out.push(memoryCandidate(x, mem));
  }
  out.push(...relationshipCandidates(x));
  for (const j of m.jokes) {
    if (!j.active || (j.lastUsed && inp.episode - j.lastUsed < j.cooldown)) continue;
    const c = jokeCandidate(x, j);
    if (c) out.push(c);
  }
  // hand-made events: scheduled ones on their episode or date, the others as soon as possible
  for (const e of m.events) {
    if (e.status !== 'queued' || e.id === n.eventId) continue;
    const sch = e.scheduled;
    const due = sch.episode || sch.date ? sch.episode === inp.episode || (!!sch.date && sch.date === inp.date) : true;
    if (due) out.push({ ...eventCandidate(x, e), weight: sch.episode || sch.date ? 3 : 1 });
  }
  return out;
}

/** continues a cliffhanger that is about a promise, an arc or a running joke (null = a race-history cliffhanger) */
export function cliffCandidate(inp: StoryInput, stats: UniverseStats, cl: Cliffhanger): Candidate | null {
  const x = ctxOf(inp, stats);
  if (!x) return null;
  const [kind, id] = cl.key.split(':');
  let c: Candidate | null = null;
  if (kind === 'promise') {
    const p = openPromises(x.m).find((v) => v.id === id);
    if (p) c = promiseCandidate(x, p);
  } else if (kind === 'arc') {
    const a = x.m.arcs.find((v) => v.id === id && (v.status === 'active' || v.status === 'planned'));
    if (a)
      c =
        a.type === 'promise'
          ? openPromises(x.m).find((p) => p.id === a.promiseId)
            ? promiseCandidate(
                x,
                openPromises(x.m).find((p) => p.id === a.promiseId)!,
              )
            : null
          : arcCandidate(x, a);
  } else if (kind === 'joke') {
    const j = x.m.jokes.find((v) => v.id === id && v.active);
    if (j) c = jokeCandidate(x, j);
  }
  return c ? { ...c, tier: 'cliffhanger', cliff: cl, weight: 1 } : null;
}

/** audience notes about a character (or a requested pair) make their stories a little more likely */
export function audienceBoost(cands: Candidate[], m: MemoryState | undefined): void {
  if (!m) return;
  const open = m.audience.filter((a) => a.status === 'open' && a.chars.length);
  if (!open.length) return;
  for (const c of cands) {
    const hits = open.filter((a) =>
      a.kind === 'rivalry' && a.chars.length >= 2 ? a.chars.includes(c.focus) && !!c.responder && a.chars.includes(c.responder) : a.chars.includes(c.focus),
    );
    if (!hits.length) continue;
    c.weight = (c.weight ?? 1) * 1.5;
    c.refs = { ...(c.refs ?? {}), audienceIds: hits.map((h) => h.id) };
  }
}

/** stories where an open promise of the same character fits as a supporting theme */
const SUPPORTS_PROMISE: ReadonlySet<StoryCategory> = new Set(['loss-streak', 'last-place', 'second-place', 'third-place', 'revenge', 'underdog', 'relationship']);

/** adds one coherent supporting theme: an open promise of the story's own character */
export function addSupportingTheme(c: Candidate, m: MemoryState | undefined): Candidate {
  if (!m || c.refs?.promiseId || !SUPPORTS_PROMISE.has(c.category)) return c;
  const p = openPromises(m, c.focus)[0];
  if (!p) return c;
  return {
    ...c,
    vars: { ...c.vars, recipient: p.recipient, promise: p.what },
    stakes: c.stakes || `my promise to ${p.recipient}`,
    refs: { ...(c.refs ?? {}), supportPromiseId: p.id },
  };
}
