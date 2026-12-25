import type { AppearanceSettings, CinemaSettings, TemplateId, TemplateParamsMap } from './settings';
import type { EntEvent, PresentState } from './presentation';

export type SoundType =
  'collision' | 'multiply' | 'escape' | 'press' | 'merge' | 'split' | 'evolve' | 'score' | 'checkpoint' | 'eliminate' | 'portal' | 'chain' | 'break' | 'win' | 'cue' | 'type';
export const SOUND_TYPES: readonly SoundType[] = [
  'collision',
  'multiply',
  'escape',
  'press',
  'merge',
  'split',
  'evolve',
  'score',
  'checkpoint',
  'eliminate',
  'portal',
  'chain',
  'break',
  'win',
  'cue',
  'type',
];

/** Collision timbre of an object material. */
export type SoundMaterial = 0 | 1 | 2 | 3 | 4;
export const MATERIAL = { rubber: 0, glass: 1, metal: 2, wood: 3, crystal: 4 } as const;

/** A sound triggered by the simulation at an exact simulation time (seconds). */
export interface SoundEvent {
  type: SoundType;
  time: number;
  /** 0..1 loudness factor */
  intensity: number;
  /** selects pitch / note variant */
  variant: number;
  /** collision material (V2); 0 = default */
  material?: number;
}

/** One row of the on-screen scoreboard. */
export interface HudRow {
  label: string;
  color: string;
  value: string;
  /** 'out' greys the row (eliminated); 'win' highlights it */
  state?: 'normal' | 'out' | 'win' | 'done';
}

/** Heads-up display provided by V2 simulations; drawn in output pixels inside the safe area. */
export interface HudData {
  rows?: HudRow[];
  rowsTitle?: string;
  /** proportional bar (population / territory shares) */
  bar?: Array<{ color: string; fraction: number }>;
  /** big centred announcement (winner, stage); alpha 0..1 */
  banner?: { text: string; sub?: string; color: string; alpha: number };
  /** small status line (round 2/4, stage 3) */
  status?: string;
  /** multi-round templates: animated round announcement / round result card (t = seconds since it appeared) */
  roundCard?:
    | { kind: 'intro'; round: number; total: number; name: string; sub: string; final: boolean; t: number; dur: number; slamAt: number }
    | {
        kind: 'result';
        round: number;
        total: number;
        name: string;
        winner: { label: string; color: string } | null;
        gained: number;
        standings: Array<{ label: string; color: string; points: number; before: number; out: boolean }>;
        eliminated: { label: string; color: string } | null;
        t: number;
        dur: number;
      };
  /** pre-start "pick one" strip: all competitors + countdown (count 3..1), or "GO!" (count 0); phase 0..1 within the current second */
  pick?: { title: string; options: Array<{ label: string; color: string }>; count: number; phase: number; alpha: number; t: number; cta?: string };
  /** compact leaderboard (top 3 / leader): competitors with an animated rank position (0 = first) */
  board?: { mode: 'top3' | 'leader'; entries: Array<{ label: string; color: string; pos: number; state: HudRow['state'] }> };
  /** live race tracker at the bottom: one lane per competitor, progress 0..1 */
  track?: Array<{ label: string; color: string; progress: number; done: boolean; out: boolean }>;
}

export interface SimResult {
  /** winner name, or a final result such as "Watermelon reached" */
  winner: string | null;
  winnerColor?: string;
  summary: string;
  finishTime: number;
}

/** Quality metrics collected while simulating (used by the preflight validator). */
export interface SimMetrics {
  /** counted events by type (not throttled) */
  events: Record<string, number>;
  /** sampled every 0.5 s of video time */
  samples: Array<{ t: number; count: number; meanSpeed: number; moving: number }>;
  firstEventTime: number;
  finishTime: number;
  invalid: boolean;
  maxCount: number;
  /** largest overlap depth seen, relative to object radius */
  maxOverlap: number;
  /** sum over samples of the share of objects stuck for > 2 s */
  stuckShare: number;
  /** milliseconds spent stepping */
  stepMs: number;
  steps: number;
  /** video time at which the competition starts (after a pre-start countdown); default 0 */
  startTime?: number;
}

export interface SimStats {
  balls: number;
  /** headline counter shown in the video ("Balls: 128", "Escaped: 3") */
  counterLabel: string;
  counterValue: number;
  /** extra statistics shown when "show statistics" is enabled */
  extra: Array<[string, string | number]>;
}

export interface SimConfig<T extends TemplateId = TemplateId> {
  params: TemplateParamsMap[T];
  appearance: AppearanceSettings;
  world: { width: number; height: number };
  /** video duration in seconds (V2 templates time their ending with it) */
  duration?: number;
  /** resolved presentation settings (drawing / announcements only — never physics) */
  cinema?: CinemaSettings;
}

/** Common interface implemented by all three simulation templates. */
export interface Simulation {
  readonly template: TemplateId;
  /** Simulation time in seconds (stepIndex / PHYSICS_HZ). */
  readonly time: number;
  readonly stepIndex: number;
  /** Advance exactly one fixed physics step (1 / PHYSICS_HZ). */
  step(): void;
  /** Advance by whole fixed steps until `stepIndex >= targetStep`. */
  advanceToStep(targetStep: number): void;
  /** Apply settings that do not require a restart. */
  updateLive(config: SimConfig): void;
  drainSoundEvents(): SoundEvent[];
  stats(): SimStats;
  /** Draw world-space content (environment + balls + effects). */
  drawWorld(ctx: CanvasRenderingContext2D, assets: RenderAssets): void;
  /** V2: scoreboard / banners */
  hud?(): HudData | null;
  /** V2: final result once finished */
  result?(): SimResult | null;
  /** V2: quality metrics */
  metrics?(): SimMetrics;
  /** competitors, ranking and finish line for the presentation layer (draw space) */
  presentState?(): PresentState | null;
  /** entertainment events since the last call (lead changes, comebacks, final stretch, slow-motion requests…) */
  drainEntEvents?(): EntEvent[];
}

/** Abstraction over canvases so the same renderer runs in a worker (OffscreenCanvas) and in Node (Skia). */
export interface Surface {
  canvas: CanvasImageSource;
  ctx: CanvasRenderingContext2D;
}
export type SurfaceFactory = (width: number, height: number) => Surface;

export interface RenderAssets {
  createSurface: SurfaceFactory;
  /** cache shared between frames (glow sprites etc.) */
  cache: Map<string, Surface>;
  watermark?: CanvasImageSource & { width: number; height: number };
  /** output pixels per world unit (sprites are rasterised at this scale) */
  pixelRatio?: number;
}
