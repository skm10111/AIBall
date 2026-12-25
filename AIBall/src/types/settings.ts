import type {
  BallRaceParams,
  BlackHoleParams,
  BreakWallsParams,
  ChainReactionParams,
  ColourTakeoverParams,
  CutMultiplyParams,
  DropMergeParams,
  EscapeRaceParams,
  GravitySwitchParams,
  MagnetArenaParams,
  PinballParams,
  PlinkoParams,
  PortalMazeParams,
  PowerQuestParams,
  ShapeEvolutionParams,
  SurvivalParams,
  TournamentParams,
  TowerCollapseParams,
} from './templateParams';

export * from './templateParams';

/** V1 templates (circle engine) */
export type LegacyTemplateId = 'ball-multiplier' | 'ball-escape' | 'crush-double';
/** V2 templates (rigid-body engine) */
export type V2TemplateId =
  | 'ball-race'
  | 'escape-race'
  | 'cut-multiply'
  | 'drop-merge'
  | 'plinko'
  | 'break-walls'
  | 'colour-takeover'
  | 'chain-reaction'
  | 'gravity-switch'
  | 'black-hole'
  | 'ball-survival'
  | 'portal-maze'
  | 'shape-evolution'
  | 'tower-collapse'
  | 'magnet-arena'
  | 'pinball'
  | 'tournament'
  | 'power-quest';
export type TemplateId = LegacyTemplateId | V2TemplateId;

export const LEGACY_TEMPLATE_IDS: readonly LegacyTemplateId[] = ['ball-multiplier', 'ball-escape', 'crush-double'];
export const V2_TEMPLATE_IDS: readonly V2TemplateId[] = [
  'ball-race',
  'escape-race',
  'cut-multiply',
  'drop-merge',
  'plinko',
  'break-walls',
  'colour-takeover',
  'chain-reaction',
  'gravity-switch',
  'black-hole',
  'ball-survival',
  'portal-maze',
  'shape-evolution',
  'tower-collapse',
  'magnet-arena',
  'pinball',
  'tournament',
  'power-quest',
];
export const TEMPLATE_IDS: readonly TemplateId[] = [...LEGACY_TEMPLATE_IDS, ...V2_TEMPLATE_IDS];

export function isLegacyTemplate(t: TemplateId): t is LegacyTemplateId {
  return (LEGACY_TEMPLATE_IDS as readonly string[]).includes(t);
}

export type AspectRatio = '9:16' | '16:9' | '1:1';
/** Short side of the output, in pixels. 1080 → 1080×1920 for 9:16. */
export type ResolutionTier = 720 | 1080 | 1440 | 2160;
export type Fps = 30 | 60;
export type VideoQuality = 'standard' | 'high' | 'maximum';
export type ColorMode = 'random' | 'fixed' | 'palette';
export type TextPosition = 'top' | 'center' | 'bottom';

/** Parameters shared by every template (physics + balls). */
export interface CommonParams {
  seed: number;
  gravity: number;
  bounciness: number;
  airDrag: number;
  initialBalls: number;
  ballRadius: number;
  ballSpeed: number;
  maxBalls: number;
  ballCollisions: boolean;
}

export interface BallMultiplierParams extends CommonParams {
  boundaryShape: 'circle' | 'rectangle';
  boundarySize: number; // % of the available area
  boundaryThickness: number;
  multiplyOn: 'wall' | 'object';
  multiplyFactor: number;
  cooldown: number; // seconds
  objectRadius: number;
}

export interface BallEscapeParams extends CommonParams {
  ringCount: number;
  innerRadius: number;
  ringSpacing: number;
  ringThickness: number;
  gapSize: number; // degrees
  rotationSpeed: number; // degrees / second
  rotationDirection: 'clockwise' | 'anticlockwise' | 'alternating';
  speedIncrement: number; // extra deg/s per ring
  ringColorMode: 'rainbow' | 'fixed';
  ringColor: string;
  disappearOnEscape: boolean;
  respawnOnEscape: boolean;
  regenerateRings: boolean;
}

export interface CrushDoubleParams extends CommonParams {
  containerWidth: number; // % of world width
  containerHeight: number; // % of world height
  multiplyFactor: number;
  pressWidth: number; // % of container width
  pressSpeed: number; // units / second
  pressInterval: number; // seconds between strokes
  pressDistance: number; // % of container height
  triggerMode: 'squeeze' | 'contact';
  pressColor: string;
}

export interface TemplateParamsMap {
  'ball-multiplier': BallMultiplierParams;
  'ball-escape': BallEscapeParams;
  'crush-double': CrushDoubleParams;
  'ball-race': BallRaceParams;
  'escape-race': EscapeRaceParams;
  'cut-multiply': CutMultiplyParams;
  'drop-merge': DropMergeParams;
  plinko: PlinkoParams;
  'break-walls': BreakWallsParams;
  'colour-takeover': ColourTakeoverParams;
  'chain-reaction': ChainReactionParams;
  'gravity-switch': GravitySwitchParams;
  'black-hole': BlackHoleParams;
  'ball-survival': SurvivalParams;
  'portal-maze': PortalMazeParams;
  'shape-evolution': ShapeEvolutionParams;
  'tower-collapse': TowerCollapseParams;
  'magnet-arena': MagnetArenaParams;
  pinball: PinballParams;
  tournament: TournamentParams;
  'power-quest': PowerQuestParams;
}
export type AnyTemplateParams = TemplateParamsMap[TemplateId];

export interface AppearanceSettings {
  background: string;
  gradientEnabled: boolean;
  gradientColor: string;
  colorMode: ColorMode;
  ballColor: string;
  palette: string;
  boundaryColor: string;
  glow: boolean;
  glowStrength: number;
  trails: boolean;
  trailLength: number;
  particles: boolean;
  /** V2: visual theme id ('custom' = values edited by hand) */
  theme: string;
  objectStyle: 'flat' | 'gradient' | 'glossy' | 'outline';
  arenaStyle: 'neon' | 'solid' | 'glass' | 'metal';
  celebration: 'confetti' | 'fireworks' | 'sparkles' | 'none';
  hudStyle: 'pill' | 'bar' | 'minimal';
}

export interface OverlaySettings {
  title: string;
  subtitle: string;
  fontFamily: string;
  fontSize: number; // px at 1080 short side
  textColor: string;
  textPosition: TextPosition;
  showCounter: boolean;
  showTimer: boolean;
  showStats: boolean;
  watermarkText: string;
  watermarkImage: string; // asset id, '' = none
  watermarkOpacity: number;
  /** V2: large hook text shown in the first seconds ('' = none) */
  introText: string;
  showScoreboard: boolean;
  showResult: boolean;
  /** keep text inside the Shorts / Reels safe area */
  safeMargins: boolean;
  /** V2 competition templates: show every competitor ("pick one") and count down 5 → 1 before the start */
  countdown?: boolean;
}

export interface AudioSettings {
  muted: boolean;
  masterVolume: number;
  collisionVolume: number;
  effectsVolume: number;
  musicVolume: number;
  collisionSounds: boolean;
  multiplySounds: boolean;
  escapeSounds: boolean;
  pressSounds: boolean;
  musicAsset: string; // asset id, '' = none
  musicName: string;
  /** V2: score, checkpoint, portal, elimination, chain sounds */
  gameSounds: boolean;
  celebrationSounds: boolean;
  /** normalise the effects mix to a consistent loudness */
  autoBalance: boolean;
}

export interface ExportSettings {
  aspect: AspectRatio;
  resolution: ResolutionTier;
  fps: Fps;
  duration: number; // seconds
  quality: VideoQuality;
  /** end the video a few seconds after the winner / result instead of running to the full duration (default on) */
  endAfterResult?: boolean;
}

/** Entertainment profile: a coordinated set of presentation values ('custom' = edited by hand). */
export type CinemaProfile = 'classic' | 'cinematic' | 'energy' | 'satisfying' | 'minimal' | 'custom';
export const CINEMA_PROFILES: readonly CinemaProfile[] = ['classic', 'cinematic', 'energy', 'satisfying', 'minimal', 'custom'];

/**
 * Presentation ("cinema") settings: how a simulation is shown — opening, camera, slow motion,
 * announcements, leaderboard, ball look and ending. None of them changes the physics or the result.
 * Settings saved before these existed have none: they resolve to the 'classic' profile.
 */
export interface CinemaSettings {
  profile: CinemaProfile;
  /** pick-one countdown length (s) before competitions */
  introSeconds: number;
  /** follow the action with a smooth zooming camera */
  dynamicCamera: boolean;
  /** 'group' frames the leading pack, 'leader' the leader */
  cameraTracking: 'group' | 'leader';
  zoomMin: number;
  zoomMax: number;
  /** camera smoothing time constant (s) */
  cameraSmoothing: number;
  /** extra framing of the finish region in the final stretch */
  finalStretchZoom: number;
  /** zoom of a close finish */
  closeFinishZoom: number;
  slowMotion: boolean;
  /** only slow down for genuinely close finishes (ignore the templates' own slow-motion moments) */
  slowCloseOnly: boolean;
  /** slowest playback speed (0.2–0.8) */
  slowSpeed: number;
  /** most extra seconds slow motion may add to the video */
  slowMaxSeconds: number;
  /** close-finish sensitivity (1 = default thresholds, 2 = twice as wide) */
  closeSensitivity: number;
  /** on-screen announcements from real events (new leader, comeback, final stretch…) */
  announcements: boolean;
  /** minimum seconds between two announcements (high-priority ones may cut in) */
  announceGap: number;
  leaderboard: 'full' | 'top3' | 'leader' | 'hidden';
  leaderHighlight: boolean;
  /** visual size of the competitors (1 = physical size; collisions never change) */
  ballScale: number;
  /** glossy marble shading with a soft shadow for competitors */
  marble: boolean;
  /** speed-dependent motion trails for competitors */
  speedTrails: boolean;
  /** seconds of winner celebration before the video ends */
  celebrationSeconds: number;
  /** a short "Did you pick …?" line under the winner */
  engagementMessage: boolean;
  /** dip back towards the opening look in the last frames (loops smoothly) */
  loopTransition: boolean;
}

export interface TemplateSettings<T extends TemplateId = TemplateId> {
  params: TemplateParamsMap[T];
  appearance: AppearanceSettings;
  overlay: OverlaySettings;
  audio: AudioSettings;
  /** presentation profile; absent in settings saved before V3 (= classic) */
  cinema?: CinemaSettings;
}

/** Everything the renderer (preview or server) needs to reproduce a video. */
export interface RenderRequest {
  template: TemplateId;
  settings: TemplateSettings;
  export: ExportSettings;
  /** seconds of video actually written (≤ export.duration; the simulation still runs with export.duration) — set by the renderer */
  cut?: number;
  /** presentation plan (computed once by the renderer and shared with every render worker) */
  plan?: import('./presentation').PresentationPlan;
}

export function worldSize(aspect: AspectRatio): { width: number; height: number } {
  switch (aspect) {
    case '16:9':
      return { width: 1920, height: 1080 };
    case '1:1':
      return { width: 1080, height: 1080 };
    default:
      return { width: 1080, height: 1920 };
  }
}

export function outputSize(aspect: AspectRatio, tier: ResolutionTier): { width: number; height: number } {
  const long = Math.round((tier * 16) / 9 / 2) * 2; // even
  switch (aspect) {
    case '16:9':
      return { width: long, height: tier };
    case '1:1':
      return { width: tier, height: tier };
    default:
      return { width: tier, height: long };
  }
}
