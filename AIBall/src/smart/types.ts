/**
 * Smart Power Grid: shared types for the episodic storytelling layer on top of Power Quest. Used by the server
 * (episode workflow, persistence), the simulation (the episode's script and ending) and the dashboard.
 */
import type { CharKey, Mood } from '../simulations/power-quest/characters';
import type { SceneAction } from '../simulations/power-quest/scene';
import type { Act } from './library/acts';
import type { BetCard } from './library/betCards';
import type { ScriptMemoryRefs } from './memory/types';

export type { CharKey, Mood, SceneAction };

export const CHAR_KEYS: readonly CharKey[] = ['rex', 'carlos', 'robin', 'joye'];

export type Emotion =
  'neutral' | 'happy' | 'excited' | 'proud' | 'confident' | 'angry' | 'frustrated' | 'sad' | 'nervous' | 'surprised' | 'smug' | 'determined' | 'confused' | 'caring';

export const EMOTIONS: readonly Emotion[] = [
  'neutral',
  'happy',
  'excited',
  'proud',
  'confident',
  'angry',
  'frustrated',
  'sad',
  'nervous',
  'surprised',
  'smug',
  'determined',
  'confused',
  'caring',
];

/** the face drawn for an emotion */
export const EMOTION_MOOD: Record<Emotion, Mood> = {
  neutral: 'normal',
  happy: 'happy',
  excited: 'happy',
  proud: 'smug',
  confident: 'smug',
  angry: 'angry',
  frustrated: 'angry',
  sad: 'normal',
  nervous: 'shock',
  surprised: 'shock',
  smug: 'smug',
  determined: 'angry',
  confused: 'shock',
  caring: 'happy',
};

/** the body movement for an emotion */
export const EMOTION_ACTION: Record<Emotion, SceneAction> = {
  neutral: 'none',
  happy: 'bounce',
  excited: 'bounce',
  proud: 'lean',
  confident: 'lean',
  angry: 'shake',
  frustrated: 'shake',
  sad: 'droop',
  nervous: 'shake',
  surprised: 'bounce',
  smug: 'lean',
  determined: 'lean',
  confused: 'droop',
  caring: 'none',
};

export const ACTIONS: readonly SceneAction[] = ['none', 'bounce', 'shake', 'droop', 'lean'];

/** optional sound under a line (mapped to the synthesized sound set) */
export type LineSound = '' | 'cheer' | 'sting' | 'boing' | 'chime' | 'laugh' | 'big laugh' | 'dog' | 'cat';
export const LINE_SOUNDS: readonly LineSound[] = ['', 'laugh', 'big laugh', 'dog', 'cat', 'cheer', 'sting', 'boing', 'chime'];

/** where the story is told and what opens the video (settings: the default; draft: this episode) */
export interface EpisodeFormat {
  /** the conversation before the race */
  startStory: boolean;
  /** the black hole and the break room in the middle of the race */
  midStory: boolean;
  /** the title over the first two seconds */
  title: boolean;
  titleText: string;
  /** quiet stretches play faster, the rules are shown at the start and the calculation is shorter (absent = yes) */
  quickPace?: boolean;
}

export const DEFAULT_TITLE = '4 Players. Random Powers. Only ONE Can Win!';
export const TITLE_MAX = 80;
export const DEFAULT_FORMAT: EpisodeFormat = { startStory: false, midStory: false, title: true, titleText: DEFAULT_TITLE };
/** episodes made before the options existed */
export const CLASSIC_FORMAT: EpisodeFormat = { startStory: true, midStory: false, title: false, titleText: DEFAULT_TITLE, quickPace: false };

export type StoryCategory =
  | 'previous-winner'
  | 'revenge'
  | 'second-place'
  | 'third-place'
  | 'last-place'
  | 'win-streak'
  | 'loss-streak'
  | 'milestone'
  | 'underdog'
  | 'rivalry'
  | 'friendly'
  | 'birthday'
  | 'family'
  | 'pet'
  | 'commitment'
  | 'misunderstanding'
  | 'food'
  | 'experiment'
  | 'lucky-charm'
  | 'accessory'
  | 'new-form'
  | 'transformation'
  | 'power-discovery'
  | 'mystery'
  | 'cliffhanger'
  | 'season-opener'
  | 'promise'
  | 'memory'
  | 'relationship'
  | 'running-joke'
  | 'story-arc'
  | 'manual';

export const STORY_CATEGORY_LABEL: Record<StoryCategory, string> = {
  'previous-winner': 'Previous winner celebration',
  revenge: 'Revenge after losing',
  'second-place': 'Second-place frustration',
  'third-place': 'Third-place improvement',
  'last-place': 'Last-place disappointment',
  'win-streak': 'Consecutive wins',
  'loss-streak': 'Consecutive losses',
  milestone: 'Championship milestone',
  underdog: 'Underdog comeback',
  rivalry: 'Character rivalry',
  friendly: 'Friendly competition',
  birthday: 'Birthday celebration',
  family: 'Family celebration',
  pet: 'Pet situation',
  commitment: 'Personal commitment',
  misunderstanding: 'Funny misunderstanding',
  food: 'Food comedy',
  experiment: 'Scientific experiment',
  'lucky-charm': 'Lucky charm',
  accessory: 'New accessory',
  'new-form': 'New character form (retired)',
  transformation: 'Character transformation (retired)',
  'power-discovery': 'Special power discovery',
  mystery: 'Mystery event',
  cliffhanger: 'Cliffhanger continuation',
  'season-opener': 'Season opener',
  promise: 'Character promise',
  memory: 'Memory callback',
  relationship: 'Character relationship',
  'running-joke': 'Running joke',
  'story-arc': 'Story arc',
  manual: 'Manual custom story',
};

// ---- characters ---------------------------------------------------------------------------------------------------

export interface Relative {
  /** stable id used by dialogue requirements, e.g. "sister", "grandmother" */
  role: string;
  name: string;
  /** dialogue may mention this person */
  enabled: boolean;
}

export interface Pet {
  kind: string;
  name: string;
  enabled: boolean;
}

export interface CharacterProfile {
  id: CharKey;
  name: string;
  color: string;
  /** the established look (drawn by the race engine; not editable here) */
  appearance: string;
  traits: string[];
  speakingStyle: string;
  expressions: string[];
  strengths: string[];
  weaknesses: string[];
  interests: string[];
  hobbies: string[];
  /** fictional birthday, MM-DD ('' = not set: no birthday stories) */
  birthday: string;
  background: string;
  family: Relative[];
  friends: Relative[];
  pets: Pet[];
  favouriteFood: string;
  goals: string[];
  fears: string[];
  habits: string[];
  /** how the character shows feelings */
  emotionalBehaviour: string;
  mood: Emotion;
  /** other character id → how this one sees them */
  relationships: Partial<Record<CharKey, string>>;
  rivals: CharKey[];
  accessories: string[];
  /** legacy (kept so older saved files load): character forms are out of scope and never used by stories */
  forms: string[];
  /** legacy, never written */
  transformations: Array<{ episode: number; form: string }>;
  personalEvents: string[];
  /** extra dialogue categories this character may use (e.g. "signature") */
  dialogueCategories: string[];
}

// ---- script ---------------------------------------------------------------------------------------------------------

export interface ScriptLine {
  id: string;
  seq: number;
  speaker: CharKey;
  text: string;
  emotion: Emotion;
  expression: Mood;
  action: SceneAction;
  /** estimated seconds on screen */
  duration: number;
  sound: LineSound;
  /** library dialogue it came from ('' = written by hand) */
  dialogueId: string;
}

export interface EpisodeScript {
  mode: 'smart' | 'manual';
  category: StoryCategory;
  /** the character the story is about */
  focus: CharKey;
  lines: ScriptLine[];
  /** on-screen question that leads into the race */
  hook: string;
  /** pending cliffhanger this story continues ('' = none) */
  cliffhangerId: string;
  /** personal event used ('' = none) */
  eventId: string;
  /** seconds, estimated with the scene's own timing (lines + hook card) */
  seconds: number;
  /** generator seed (regenerate = next seed) */
  seed: number;
  /** what the story is about, for the reaction after the race ("Abuela's dinner"; '' = the trophy) */
  stakes: string;
  /** the character answering the focus character ('' = none) */
  responder: CharKey | '';
  /** how the responder reacted (doubt, tease, …): a doubter proven wrong gets a line in the reaction */
  responseKind: string;
  /** numbers and names the story relied on (shown in the editor, re-checked before render) */
  facts: Record<string, string | number>;
  /** memories, promises, arcs, jokes and relationships the story used (character memory engine) */
  memory?: ScriptMemoryRefs;
  /** the bet that ties the opening, the race and the ending together (engine/thread.ts) */
  thread?: StoryThread | null;
}

export interface StoryThread {
  /** bet id (library/bets.ts), or '' when the thread is a topic */
  id: string;
  /** what the opening argued about (voices/index.ts): the race and the ending stay on it */
  topic?: string;
  focus: CharKey;
  other: CharKey;
  /** the focus's display name (the race lines address them) */
  name: string;
}

// ---- race outcome (frozen after the simulation) ---------------------------------------------------------------------

export interface SkillRef {
  id: string;
  name: string;
  rarity: string;
}

export interface RaceOutcome {
  seed: number;
  participants: CharKey[];
  /** physical finishing order (arrival in the arena) */
  finishOrder: CharKey[];
  firstFinisher: CharKey | null;
  /** official result: final power, highest first; equal power shares a rank */
  powerRanking: Array<{ who: CharKey; power: number; rank: number }>;
  /** the official winner(s): highest final power (more than one on a tie) */
  winners: CharKey[];
  finalPower: Partial<Record<CharKey, number>>;
  skills: Partial<Record<CharKey, SkillRef[]>>;
  combos: Array<{ who: CharKey; skill: string; partner: string }>;
  conflicts: Array<{ who: CharKey; skill: string; partner: string }>;
  bonuses: Array<{ who: CharKey; name: string }>;
  mvp: { who: CharKey; skill: string; rarity: string } | null;
  legendary: Partial<Record<CharKey, number>>;
  /** notable race moments (books, first finish, legendary pickups) */
  events: Array<{ t: number; text: string }>;
  /** the race when the black hole came (track order, leader first, and the power so far); absent without a break */
  breakRoom?: { t: number; order: CharKey[]; power: Partial<Record<CharKey, number>>; theft?: { by: CharKey; from: CharKey } };
  /** who read the Book of Twins: two of them come to collect */
  twins?: CharKey[];
  /** video length the presentation produces, s */
  videoSeconds: number;
  /** short fingerprint of the result, to verify a re-render reproduces the same race */
  fingerprint: string;
}

// ---- ending ---------------------------------------------------------------------------------------------------------

export interface Cliffhanger {
  id: string;
  /** episode that created it */
  sourceEpisodeId: string;
  text: string;
  chars: CharKey[];
  category: StoryCategory;
  /** template key (for the repeat cooldown) */
  key: string;
  /** numbers the question relies on, verified against history */
  stats: Record<string, number>;
  createdAt: number;
  status: 'pending' | 'reserved' | 'consumed' | 'cancelled';
  /** draft holding it while an episode is being made ('' = none) */
  reservedBy: string;
  consumedEpisodeId: string;
}

export interface EpisodeEnding {
  /** the conversation in the break room (written after the simulation, when the standings are known) */
  breakRoom?: ScriptLine[];
  victory: ScriptLine[];
  reaction: ScriptLine[];
  cliffhanger: { text: string; speaker: CharKey; emotion: Emotion; key: string; category: StoryCategory; chars: CharKey[]; stats: Record<string, number> };
  titles: string[];
  title: string;
  description: string;
  hashtags: string[];
}

// ---- episode record (persistent history) ----------------------------------------------------------------------------

export interface EpisodeRecord {
  id: string;
  number: number;
  createdAt: number;
  title: string;
  script: EpisodeScript;
  category: StoryCategory;
  participants: CharKey[];
  /** forms / accessories shown (by character) */
  appearances: Partial<Record<CharKey, string>>;
  seed: number;
  outcome: RaceOutcome;
  ending: EpisodeEnding;
  /** cliffhanger this episode created / continued */
  cliffhangerId: string;
  previousCliffhangerId: string;
  videoFile: string;
  videoPath: string;
  videoSeconds: number;
  videoBytes: number;
  /** local file removed by the retention rule (history is kept) */
  videoDeleted: boolean;
  /** where the story was told (absent: before the race) */
  format?: EpisodeFormat;
  /** type of the opening hook clip (free-fall, book-theft, …; '' = none) */
  hookType?: string;
  renderStatus: 'done';
  /** draft that produced it (a commit is applied once) */
  draftId: string;
  drive: { status: '' | 'uploading' | 'done' | 'error'; jobId: string; fileId: string; link: string; error: string };
}

/** dialogue usage across episodes (anti-repetition) */
export interface DialogueUsage {
  lines: Record<string, { count: number; last: number }>;
  /** per episode: opening sentence shape, category, personal event, character pairing, cliffhanger key, normalised texts */
  episodes: Array<{ episode: number; opening: string; category: StoryCategory; event: string; pair: string; cliff: string; texts: string[] }>;
}

export interface SmartSettings {
  /** completed Smart Power Grid videos kept locally */
  retention: number;
  /** story selection weights by tier */
  weights: Record<'cliffhanger' | 'promise' | 'arc' | 'milestone' | 'special' | 'rivalry' | 'recent' | 'memory' | 'relationship' | 'personal' | 'joke' | 'comedy', number>;
  /** episodes before the same exact dialogue may return */
  dialogueCooldown: number;
  /** episodes before the same personal event may return */
  eventCooldown: number;
  /** episodes before the same cliffhanger question may return */
  cliffCooldown: number;
  aspect: '9:16' | '16:9' | '1:1';
  /** on: episodes with story, dialogue, memory and history. Off: pure races (no dialogue, nothing remembered) */
  storyMode: boolean;
  /** story placement and opening title of a new episode */
  format: EpisodeFormat;
  /** scheduled story events: on an episode number or a date (YYYY-MM-DD), use this personal event */
  scheduled: Array<{ id: string; episode?: number; date?: string; eventId: string }>;
}

export const DEFAULT_SMART_SETTINGS: SmartSettings = {
  retention: 5,
  weights: { cliffhanger: 100, promise: 85, arc: 70, milestone: 60, special: 50, rivalry: 35, recent: 25, memory: 20, relationship: 16, personal: 12, joke: 12, comedy: 8 },
  dialogueCooldown: 20,
  eventCooldown: 18,
  cliffCooldown: 10,
  aspect: '9:16',
  storyMode: false,
  format: DEFAULT_FORMAT,
  scheduled: [],
};

// ---- the episode as the simulation sees it --------------------------------------------------------------------------

/** a line as the renderer needs it (cast index, face, movement) */
export interface SpecLine {
  speaker: number;
  text: string;
  mood: Mood;
  action: SceneAction;
  sound?: LineSound;
}

/** passed to the race inside the template params; only drawing uses the ending texts, never the physics */
export interface SmartEpisodeSpec {
  episode: number;
  opening: SpecLine[];
  hook: { text: string; speaker: number; mood: Mood };
  victory: SpecLine[];
  reaction: SpecLine[];
  cliffhanger: { text: string; speaker: number; mood: Mood };
  /** the opening title ('' = none) */
  title?: string;
  /** the break in the middle of the race (absent = no break); its length is fixed, whatever is said */
  breakRoom?: SpecLine[];
  /** quiet stretches play faster, the rules are shown at the start, the calculation is shorter */
  quickPace?: boolean;
  /** who won the previous episode, and how many in a row (shown with the rules) */
  champion?: { who: number; streak: number };
  /** hook types of the latest episodes, newest first (the opening hook avoids them) */
  recentHooks?: string[];
  /** the bet as pictures: the opening card, the pile at the end, the viewer's own bet */
  bet?: SpecBet;
  /** the episode's bet on the track: said when the focus is in front / behind (drawing only) */
  thread?: { focus: number; other: number; ahead: ThreadSay[]; behind: ThreadSay[] };
  /** skill stops on the course (absent: the usual five) */
  forks?: number;
  /** the short format: the bet, a sprint with big faces, the payoff (no break, no labels nobody can read in time) */
  sprint?: boolean;
  /** story mode off: the hook clip, a race of about 40 s, the calculation and a 2 s celebration; nobody says a word */
  pure?: boolean;
}

export interface SpecBet extends BetCard {
  /** what the focus says about the punishment in the opening clip */
  plea?: string;
  /** what both of them say in the opening clip (sprint: either of them may have to pay) */
  open?: ThreadSay[];
  /** their fight on the track (sprint) */
  roast?: ThreadSay[];
  /** the short format: what whoever is behind says on the last stretch */
  panic?: string;
  /** how it is paid on stage */
  acts: { won: Act; lost: Act };
  focus: number;
  other: number;
  /** the prize is something the other one has to do */
  otherPays: boolean;
  /** shown on the opening card, so the race and the break room can talk about it at once */
  card: boolean;
}

export interface ThreadSay {
  speaker: number;
  text: string;
  mood: Mood;
}
