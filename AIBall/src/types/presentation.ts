/**
 * Shared entertainment / presentation types.
 *
 * Data flow: simulation (physics, outcome) → entertainment events + per-step presentation state →
 * pre-pass recording → director → PresentationPlan (time map, camera, announcements, close finish,
 * final length) → renderer / preview / audio / preflight. Presentation never feeds back into physics.
 */

export type EntEventType =
  'race-start' | 'lead-change' | 'overtake' | 'comeback' | 'boost' | 'setback' | 'big-hit' | 'shortcut' | 'eliminated' | 'final-stretch' | 'winner' | 'milestone' | 'slowmo';

/** A meaningful moment detected by the simulation (sim time, seconds). */
export interface EntEvent {
  t: number;
  type: EntEventType;
  /** competitor indices involved (first = main subject) */
  comps?: number[];
  prevRank?: number;
  rank?: number;
  /** world draw-space position (after the template's own camera) */
  x?: number;
  y?: number;
  /** 0..1 */
  intensity: number;
  /** 0..10, used to pick what is announced */
  importance: number;
  /** slow-motion request: duration (s of video) and playback speed */
  dur?: number;
  scale?: number;
  /** milestone text etc. */
  label?: string;
}

/** Live state of one competitor in draw space (the coordinates drawWorld draws in). */
export interface PresentCompetitor {
  index: number;
  name: string;
  color: string;
  x: number;
  y: number;
  r: number;
  /** 0..1 towards the finish (races); score share otherwise */
  progress: number;
  done: boolean;
  out: boolean;
  /** has a visible body */
  visible: boolean;
}

/** What a simulation reports to the presentation layer every step it is asked. */
export interface PresentState {
  /** draw-space size (the world the template draws into) */
  width: number;
  height: number;
  competitors: PresentCompetitor[];
  /** competitor indices in presentation order (stable ranking with hysteresis) */
  order: number[];
  /** finish line in draw space (races) */
  finish?: { x0: number; y0: number; x1: number; y1: number };
  /** the competition has started (after a countdown / start gate) */
  started: boolean;
}

/** One recorded sample of the pre-pass. */
export interface RecFrame {
  t: number;
  /** x, y, progress, flags (1 = done, 2 = out, 4 = visible) per competitor */
  c: number[];
  order: number[];
  finish?: [number, number, number, number];
  counter: number;
  started: boolean;
}

/** A window of changed speed in simulation time; `rate` = simulation seconds per video second (below 1 slow, above 1 fast). */
export interface SlowWindow {
  s0: number;
  s1: number;
  rate: number;
  /** ramp in / out lengths (sim seconds) */
  rampIn: number;
  rampOut: number;
  reason: 'close-finish' | 'template' | 'winner' | 'quiet';
}

export interface CamKey {
  x: number;
  y: number;
  z: number;
}

export interface Announcement {
  /** sim time at which it appears */
  s: number;
  /** video seconds it stays */
  dur: number;
  text: string;
  sub?: string;
  color: string;
  kind: 'info' | 'hype' | 'suspense' | 'finish' | 'milestone';
}

export interface CloseFinish {
  detected: boolean;
  /** competitors framed (winner first) */
  leaders: number[];
  /** progress gap between first and second when the winner crossed */
  progressGap: number;
  /** estimated time gap (s) */
  timeGap: number;
  /** sim time the winner crossed */
  t: number;
  /** two or three way */
  way: number;
}

export interface PresentationStats {
  introSeconds: number;
  events: number;
  leadChanges: number;
  overtakes: number;
  comebacks: number;
  announcements: number;
  slowMotionSeconds: number;
  /** longest gap (video seconds) without a meaningful event after the start */
  longestQuiet: number;
  /** meaningful events per 10 s of action */
  eventRate: number;
  /** distinct entertainment event types that happened (variety) */
  eventTypes: string[];
  /** video seconds from the start of the action to the first meaningful moment (-1 = none) */
  firstMoment: number;
  /** video seconds from the start to the result (-1 = unresolved) */
  actionSeconds: number;
  /** share of 5-second blocks of the action with at least one meaningful moment */
  coverage: number;
  /** apparent competitor radius on screen during the action (px at 1080 wide: radius × visual scale × average zoom); 0 = no competitors */
  racerPx?: number;
  /** average camera travel during the action, in screen widths per second (0 without a camera) */
  camMotion?: number;
  /** close finish: every leader inside the camera view at the crossing (undefined without a close finish + camera) */
  closeFramed?: boolean;
  /** most times one headline text is shown */
  repeatedHeadline?: number;
}

/** Everything needed to present a video; deterministic, serialisable and shared with render workers. */
/** a moment a simulation offers as the video's opening hook (times in simulation seconds of the timeline) */
export interface HookCandidate {
  t: number;
  /** the clip starts this long before the moment and lasts `seconds` */
  lead: number;
  seconds: number;
  kind: string;
  type: string;
  /** the character the clip follows */
  hero: number;
  caption: string;
  sub: string;
  color: string;
}

/** what a simulation asks of the pace of its video (read after the race, times in simulation seconds of the timeline) */
export interface PaceRequest {
  /** stretches to play faster (rate above 1) */
  fast: SlowWindow[];
  /** headlines outside these moments are left out (something else is on screen) */
  headlinesFrom: number;
  headlinesTo: number;
  /** false: no headlines about the track position (the race is not won by being in front) */
  trackHeadlines: boolean;
  /** no headline during these stretches (somebody talks: one thing to read at a time) */
  mute?: Array<readonly [from: number, to: number]>;
}

/** the opening hook: a clip of video time [from, from + seconds) of the main video, played before it */
export interface HookPlan {
  from: number;
  seconds: number;
  kind: string;
  /** the kind of moment (free-fall, book-theft, …), remembered per episode so hooks don't repeat */
  type: string;
  /** the character the clip follows */
  hero: number;
  caption: string;
  sub: string;
  color: string;
}

export interface PresentationPlan {
  version: number;
  profile: string;
  windows: SlowWindow[];
  /** sim seconds per camera key */
  camDt: number;
  camera: CamKey[] | null;
  announcements: Announcement[];
  closeFinish: CloseFinish | null;
  /** sim time of the result (−1 = none) */
  resultTime: number;
  winner: { index: number; name: string; color: string } | null;
  /** video length (s), frame alignment done by the renderer */
  finalDuration: number;
  /** last sim time the video shows */
  simEnd: number;
  /** video time at which the engagement line appears (−1 = none) and its text */
  engagement: { at: number; text: string } | null;
  /** the audio director adds its cues (whoosh, heartbeat, victory) */
  cues: boolean;
  /** dip-to-start loop transition length (s, 0 = none) */
  loopFade: number;
  /** a good thumbnail moment (video seconds) that does not reveal the winner */
  thumbnailTime: number;
  stats: PresentationStats;
  /** an opening hook clip played before the video (only templates that offer one; the video gets longer by its seconds) */
  hook?: HookPlan;
}
