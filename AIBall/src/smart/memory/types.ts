/**
 * Character Memory Engine: the persistent "personal universe" of Rex, Carlos, Robin and Joye, kept next to (not
 * inside) the race history. Race history = facts about races (results, rankings, streaks: computed from the episode
 * records). Character memory = what the characters lived through: promises, family moments, friendships, rivalries,
 * running jokes and multi-episode story arcs. Both feed the story engine.
 *
 * Nothing here can change a race: memories only choose and colour dialogue. Transformations / new forms are out of
 * scope and have no memory, promise, arc or cliffhanger type.
 */
import type { CharKey, Emotion } from '../types';

// ---- memories -------------------------------------------------------------------------------------------------------

export type MemoryGroup = 'personal' | 'emotional' | 'relationship' | 'competition' | 'continuity';

export const MEMORY_CATEGORIES = {
  personal: [
    'birthday',
    'family-celebration',
    'pet-incident',
    'personal-appointment',
    'favourite-activity',
    'funny-misunderstanding',
    'personal-achievement',
    'embarrassing-incident',
    'personal-challenge',
    'new-habit',
  ],
  emotional: ['happiness', 'disappointment', 'frustration', 'pride', 'gratitude', 'kindness', 'fear', 'confidence', 'embarrassment', 'encouragement'],
  relationship: ['friendship-moment', 'friendly-teasing', 'rivalry', 'argument', 'apology', 'forgiveness', 'mutual-respect', 'helping', 'shared-celebration', 'shared-experience'],
  competition: [
    'first-victory',
    'significant-defeat',
    'unexpected-comeback',
    'championship-milestone',
    'power-record',
    'long-win-streak',
    'long-losing-streak',
    'historic-rivalry',
    'memorable-race',
  ],
  continuity: [
    'promise-made',
    'promise-fulfilled',
    'promise-broken',
    'unresolved-challenge',
    'running-joke',
    'previous-cliffhanger',
    'famous-dialogue',
    'storyline',
    'audience-inspired',
  ],
} as const;

export type MemoryCategory = (typeof MEMORY_CATEGORIES)[MemoryGroup][number];

export const ALL_MEMORY_CATEGORIES: readonly MemoryCategory[] = Object.values(MEMORY_CATEGORIES).flat() as MemoryCategory[];

export function memoryGroup(c: MemoryCategory): MemoryGroup {
  for (const g of Object.keys(MEMORY_CATEGORIES) as MemoryGroup[]) if ((MEMORY_CATEGORIES[g] as readonly string[]).includes(c)) return g;
  return 'personal';
}

export const memoryLabel = (c: MemoryCategory) => c.replace(/-/g, ' ').replace(/^./, (x) => x.toUpperCase());

export type MemoryStatus = 'active' | 'unresolved' | 'resolved' | 'archived' | 'disabled';
export const MEMORY_STATUSES: readonly MemoryStatus[] = ['active', 'unresolved', 'resolved', 'archived', 'disabled'];

export interface CharacterMemory {
  id: string;
  /** episode that created it ('' / 0 = added by hand outside an episode) */
  sourceEpisodeId: string;
  sourceEpisode: number;
  /** the character it belongs to */
  character: CharKey;
  related: CharKey[];
  /** relatives / pets involved (names as in the profiles) */
  people: string[];
  category: MemoryCategory;
  /** short title for the timeline ("Carlos's first victory") */
  title: string;
  /** how a character says it inside a sentence ("my first victory", "the day Rocky stole my cap") */
  phrase: string;
  description: string;
  /** the line that was said, if any */
  dialogue: string;
  emotion: Emotion;
  /** 0–100: how much it matters for future stories */
  importance: number;
  createdAt: number;
  /** story date (YYYY-MM-DD) */
  storyDate: string;
  /** last episode that referred to it (0 = never) */
  lastReferenced: number;
  references: number;
  /** episodes before it may be referenced again (0 = category default) */
  cooldown: number;
  status: MemoryStatus;
  arcId: string;
  promiseId: string;
  /** the story engine may bring it back on its own */
  autoReference: boolean;
  /** never archived automatically */
  permanent: boolean;
  /** waits for a later episode to resolve it */
  needsResolution: boolean;
  origin: 'auto' | 'manual' | 'audience';
}

// ---- promises -------------------------------------------------------------------------------------------------------

export type PromiseStatus = 'pending' | 'in-progress' | 'fulfilled' | 'broken' | 'cancelled';
export const PROMISE_STATUSES: readonly PromiseStatus[] = ['pending', 'in-progress', 'fulfilled', 'broken', 'cancelled'];

/** what has to happen in a real race result (the race is never changed to make it happen) */
export interface PromiseCondition {
  kind: 'win' | 'podium' | 'beat' | 'wins' | 'manual';
  /** beat: the character to finish ahead of */
  target?: CharKey;
  /** wins: lifetime wins to reach */
  count?: number;
}

export interface CharacterPromise {
  id: string;
  character: CharKey;
  /** who it was promised to, as said in dialogue ("Abuela Rosa", "Rocky", "the neighbourhood") */
  recipient: string;
  /** what was promised, said after "I owe {recipient} …" ("a trophy") */
  what: string;
  description: string;
  sourceEpisode: number;
  sourceEpisodeId: string;
  condition: PromiseCondition;
  status: PromiseStatus;
  lastReferenced: number;
  fulfilledEpisode: number;
  memoryIds: string[];
  importance: number;
  /** episode after which an unkept promise counts as broken (0 = never) */
  expiresEpisode: number;
  createdAt: number;
  /** notable steps ("Episode 9: second, almost") */
  progress: Array<{ episode: number; note: string }>;
}

// ---- story arcs -----------------------------------------------------------------------------------------------------

export type ArcType = 'promise' | 'accept-defeat' | 'perfect-strategy' | 'defend-title' | 'race-to' | 'friendship' | 'custom';
export type ArcStatus = 'planned' | 'active' | 'paused' | 'resolved' | 'cancelled';
export const ARC_STATUSES: readonly ArcStatus[] = ['planned', 'active', 'paused', 'resolved', 'cancelled'];

export interface StoryArc {
  id: string;
  type: ArcType;
  title: string;
  character: CharKey;
  supporting: CharKey[];
  startEpisode: number;
  /** index into stages */
  stage: number;
  stages: string[];
  objective: string;
  memoryIds: string[];
  promiseId: string;
  /** numbers the arc follows (target wins, …) */
  stats: Record<string, number>;
  /** possible next developments (shown in the dashboard) */
  developments: string[];
  /** when it ends, in words */
  completion: string;
  lastReferenced: number;
  status: ArcStatus;
  resolvedEpisode: number;
  /** how it ended */
  outcome: string;
  /** counts toward the active-arc limit */
  major: boolean;
  createdAt: number;
  /** episode notes ("Episode 12: Rex admits Joye was better") */
  log: Array<{ episode: number; note: string }>;
}

// ---- relationships --------------------------------------------------------------------------------------------------

export const REL_DIMS = ['friendship', 'rivalry', 'respect', 'trust', 'teasing'] as const;
export type RelDim = (typeof REL_DIMS)[number];

export interface Relationship {
  /** "carlos+rex" (sorted) */
  pair: string;
  a: CharKey;
  b: CharKey;
  /** 0–100 internal scores (never shown in a video) */
  scores: Record<RelDim, number>;
  disagreements: string[];
  /** memory ids of things they achieved / lived through together */
  shared: string[];
  recent: Array<{ episode: number; kind: string; note: string }>;
  lastFeatured: number;
}

// ---- running jokes --------------------------------------------------------------------------------------------------

/** one telling of a running joke: lines by the joke's owner or by another character ("[emotion] text") */
export interface JokeLine {
  by: 'owner' | 'other';
  text: string;
}

export interface RunningJoke {
  id: string;
  owner: CharKey;
  chars: CharKey[];
  title: string;
  /** the story category an episode using it counts as */
  category: 'pet' | 'lucky-charm' | 'experiment' | 'accessory' | 'friendly' | 'food' | 'misunderstanding';
  /** first episode that used it (0 = not used yet) */
  originalEpisode: number;
  originalDialogue: string;
  context: string;
  variations: JokeLine[][];
  hook: string;
  /** next-episode question when the owner loses after the joke ('' = none) */
  cliff: string;
  lastUsed: number;
  uses: number;
  /** variation index → last episode it was used */
  variationUse: Record<string, number>;
  cooldown: number;
  active: boolean;
}

// ---- hand-made story events and audience notes ----------------------------------------------------------------------

export type EventKind = 'one-time' | 'memory' | 'promise' | 'arc' | 'joke';

export interface StoryEvent {
  id: string;
  character: CharKey;
  /** what the character says to open the episode */
  line: string;
  emotion: Emotion;
  /** who answers ('' = chosen by the story engine) */
  responder: CharKey | '';
  hook: string;
  /** what the story is about, for the reaction ("Abuela's birthday") */
  stakes: string;
  /** what it becomes once an episode using it is completed */
  kinds: EventKind[];
  memoryCategory: MemoryCategory;
  /** for kind "promise" */
  promise: { recipient: string; what: string; condition: PromiseCondition } | null;
  /** run on this episode number or date (none = the next suitable episode) */
  scheduled: { episode?: number; date?: string };
  status: 'queued' | 'used' | 'cancelled';
  usedEpisode: number;
  createdAt: number;
}

export type AudienceKind = 'comment' | 'favourite' | 'rivalry' | 'family' | 'idea' | 'dialogue' | 'event' | 'nickname' | 'prediction';
export const AUDIENCE_KINDS: readonly AudienceKind[] = ['comment', 'favourite', 'rivalry', 'family', 'idea', 'dialogue', 'event', 'nickname', 'prediction'];

export interface AudienceNote {
  id: string;
  kind: AudienceKind;
  text: string;
  chars: CharKey[];
  createdAt: number;
  status: 'open' | 'dismissed';
  /** episodes whose story it influenced */
  usedIn: number[];
}

// ---- settings and the whole memory state ----------------------------------------------------------------------------

export interface MemorySettings {
  /** active major story arcs at once */
  maxActiveArcs: number;
  /** default reference cooldowns (episodes) */
  cooldowns: { funny: number; family: number; emotional: number; joke: number; achievement: number; other: number };
  /** episodes between two stories about the same promise (a near miss may bring it back sooner) */
  promiseCooldown: number;
  /** episodes between two stories about the same arc */
  arcCooldown: number;
  /** episodes between two featured interactions of the same pair */
  relationshipCooldown: number;
  /** suggest new memories after each episode */
  autoPropose: boolean;
}

export const DEFAULT_MEMORY_SETTINGS: MemorySettings = {
  maxActiveArcs: 3,
  cooldowns: { funny: 20, family: 25, emotional: 15, joke: 10, achievement: 12, other: 18 },
  promiseCooldown: 3,
  arcCooldown: 3,
  relationshipCooldown: 4,
  autoPropose: true,
};

export interface MemoryState {
  memories: CharacterMemory[];
  promises: CharacterPromise[];
  arcs: StoryArc[];
  relationships: Record<string, Relationship>;
  jokes: RunningJoke[];
  events: StoryEvent[];
  audience: AudienceNote[];
  settings: MemorySettings;
  /** chosen by hand for the next episode ('' = let the engine choose) */
  next: { memoryId: string; eventId: string; jokeId: string; arcId: string; promiseId: string };
}

// ---- what an episode's script used, and what it proposes ------------------------------------------------------------

export interface ScriptMemoryRefs {
  memoryIds: string[];
  promiseId: string;
  /** a promise carried as the supporting theme (same character as the story) */
  supportPromiseId: string;
  arcId: string;
  jokeId: string;
  jokeVariation: number;
  eventId: string;
  /** relationship featured ("carlos+robin") and how ("encourage", "help", …) */
  pair: string;
  pairKind: string;
  /** who did it (the encourager / helper) */
  pairFrom: CharKey | '';
  audienceIds: string[];
}

export const emptyRefs = (): ScriptMemoryRefs => ({
  memoryIds: [],
  promiseId: '',
  supportPromiseId: '',
  arcId: '',
  jokeId: '',
  jokeVariation: -1,
  eventId: '',
  pair: '',
  pairKind: '',
  pairFrom: '',
  audienceIds: [],
});

/** memory changes an episode suggests; reviewed with the ending and applied only when the episode is committed */
export interface MemoryProposals {
  memories: Array<{ accept: boolean; reason: string; memory: CharacterMemory }>;
  memoryUpdates: Array<{ accept: boolean; id: string; status: MemoryStatus; note: string }>;
  newPromises: Array<{ accept: boolean; reason: string; promise: CharacterPromise }>;
  promiseUpdates: Array<{ accept: boolean; id: string; status: PromiseStatus; note: string }>;
  newArcs: Array<{ accept: boolean; reason: string; arc: StoryArc }>;
  arcUpdates: Array<{ accept: boolean; id: string; stage: number; status: ArcStatus; note: string }>;
  relationships: Array<{ accept: boolean; pair: string; changes: Partial<Record<RelDim, number>>; note: string; kind: string }>;
  newJokes: Array<{ accept: boolean; reason: string; joke: RunningJoke }>;
}
