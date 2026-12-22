/**
 * Parameters of the V2 templates (rigid-body engine). Every interface extends V2CommonParams, which keeps
 * the field names of the V1 CommonParams so the shared settings UI works for every template.
 */
import type { SmartEpisodeSpec } from '../smart/types';

export type ObjectKind =
  'circle' | 'square' | 'triangle' | 'pentagon' | 'hexagon' | 'octagon' | 'star' | 'diamond' | 'crystal' | 'capsule' | 'ring' | 'fruit' | 'planet' | 'bubble' | 'candy' | 'emoji';

export const OBJECT_KINDS: readonly ObjectKind[] = [
  'circle',
  'square',
  'triangle',
  'pentagon',
  'hexagon',
  'octagon',
  'star',
  'diamond',
  'crystal',
  'capsule',
  'ring',
  'fruit',
  'planet',
  'bubble',
  'candy',
  'emoji',
];

export type Difficulty = 'easy' | 'medium' | 'hard';
export type ArenaShape = 'circle' | 'square' | 'hexagon' | 'octagon';

export interface V2CommonParams {
  seed: number;
  gravity: number;
  bounciness: number;
  airDrag: number;
  /** number of objects / competitors at the start */
  initialBalls: number;
  /** object size (radius, px) */
  ballRadius: number;
  ballSpeed: number;
  maxBalls: number;
  ballCollisions: boolean;
  friction: number;
  objectType: ObjectKind;
  difficulty: Difficulty;
}

export interface BallRaceParams extends V2CommonParams {
  trackType: 'zigzag' | 'shaft' | 'serpentine' | 'spiral' | 'circular' | 'gauntlet';
  /** share of the available time at which the field is paced to finish (absent in older settings = 0.86) */
  finishPace?: number;
  trackLength: number;
  laps: number;
  movingPlatforms: boolean;
  spinners: boolean;
  bumpers: boolean;
  gates: boolean;
  funnels: boolean;
  boosters: boolean;
  slowZones: boolean;
  portals: boolean;
  teamMode: boolean;
  elimination: boolean;
  asymmetric: boolean;
}

export interface EscapeRaceParams extends V2CommonParams {
  ringShape: 'circle' | 'hexagon' | 'square';
  ringCount: number;
  ringSpacing: number;
  gapSize: number;
  rotationSpeed: number;
  rotationMode: 'alternating' | 'same' | 'random';
  movingGaps: boolean;
  breakableRings: boolean;
  lockedRings: boolean;
  temporaryOpenings: boolean;
  boosters: boolean;
  mode: 'first-escape' | 'last-elimination';
  /** each ring gets its own challenge (fast spin, triple exit, breathing gap, reversing); absent in older concepts */
  ringChallenges?: boolean;
}

export interface CutMultiplyParams extends V2CommonParams {
  arenaShape: ArenaShape;
  cutterType: 'rotating' | 'laser' | 'multi-rotating' | 'oscillating' | 'orbit';
  cutterCount: number;
  cutterSpeed: number;
  splitRule: 'halves' | 'thirds' | 'smaller' | 'shape-shift' | 'color-shift';
  splitCondition: 'always' | 'fast' | 'grown';
  growth: boolean;
  minSize: number;
  cooldown: number;
}

export type EvolutionTheme = 'fruit' | 'space' | 'geometry' | 'candy' | 'gems' | 'flowers' | 'bubbles' | 'creatures' | 'orbs';

export interface DropMergeParams extends V2CommonParams {
  evolution: EvolutionTheme;
  containerShape: 'circle' | 'square' | 'hexagon' | 'cup';
  rotatingContainer: boolean;
  rotationSpeed: number;
  dropRate: number;
  dropMode: 'random' | 'smart' | 'sweep';
  overflowMode: 'none' | 'end' | 'clear-low';
  maxDropLevel: number;
}

export interface PlinkoParams extends V2CommonParams {
  pegLayout: 'grid' | 'staggered' | 'random' | 'diamond';
  pegShape: 'circle' | 'diamond' | 'square' | 'hexagon';
  pegRows: number;
  movingPegs: boolean;
  spinners: boolean;
  slotStyle: 'points' | 'multipliers' | 'jackpot' | 'elimination';
  ballsPerRound: number;
  rounds: number;
  eliminateLowest: boolean;
}

export interface BreakWallsParams extends V2CommonParams {
  layout: 'rings' | 'bricks' | 'blocks' | 'mixed';
  arenaShape: ArenaShape;
  wallHealth: number;
  ballDamage: number;
  powerUps: boolean;
  multiplyOnPowerUp: boolean;
  stages: number;
}

export interface ColourTakeoverParams extends V2CommonParams {
  teams: number;
  arenaShape: ArenaShape;
  conversionRule: 'touch' | 'momentum' | 'rps' | 'size';
  territory: boolean;
  immunity: number;
  neutrals: number;
  abilities: boolean;
  winCondition: 'last-standing' | 'majority-territory';
  /** degrees / second, 0 = static arena */
  arenaRotation: number;
  /** bumpers inside the arena */
  obstacles: number;
}

export interface ChainReactionParams extends V2CommonParams {
  stageCount: number;
  dominoes: boolean;
  switches: boolean;
  multiplier: boolean;
  platforms: boolean;
  colorWave: boolean;
  finale: 'tower' | 'burst' | 'flood';
  /** escalating volleys (1, 2, 4, 8 starter balls), larger parts and a bigger finale; absent in older concepts (= off) */
  escalate?: boolean;
}

export interface GravitySwitchParams extends V2CommonParams {
  arenaShape: ArenaShape;
  gravityMode: 'rotate' | 'random' | 'flip' | 'zero-phases';
  switchInterval: number;
  wells: number;
  directionalZones: boolean;
  movingObstacles: boolean;
  objective: 'collect' | 'escape' | 'compete';
  teams: number;
}

export interface BlackHoleParams extends V2CommonParams {
  collectors: number;
  attraction: number;
  collectorMotion: 'static' | 'orbit' | 'wander';
  growth: boolean;
  mutualGravity: boolean;
  stream: 'ring' | 'edges' | 'burst' | 'rain';
}

export interface SurvivalParams extends V2CommonParams {
  arenaMode: 'shrinking-circle' | 'shrinking-polygon' | 'platforms' | 'hazard-field';
  shrinkRate: number;
  movingObstacles: number;
  shields: boolean;
  safeZones: boolean;
  difficultyRamp: boolean;
}

export interface PortalMazeParams extends V2CommonParams {
  cols: number;
  rows: number;
  portalPairs: number;
  movingWalls: boolean;
  rotatingGates: boolean;
  collectibles: boolean;
  checkpoints: boolean;
  steering: 'flow' | 'tilt';
  /** portals only work one way (entry → exit hole); absent in older concepts (= two-way) */
  oneWayPortals?: boolean;
  /** number of maze exits (1–2); absent = 1 */
  exits?: number;
}

export interface ShapeEvolutionParams extends V2CommonParams {
  arenaShape: ArenaShape;
  sequence: 'polygon' | 'gems' | 'stars' | 'organic';
  trigger: 'wall' | 'collision' | 'gate' | 'zone' | 'collect' | 'rotation' | 'speed';
  objective: 'first-final' | 'all-evolve' | 'most-evolved';
  hitsPerStage: number;
}

export interface TowerCollapseParams extends V2CommonParams {
  structure: 'pyramid' | 'column' | 'castle' | 'wall' | 'mixed';
  towerCount: number;
  material: 'wood' | 'stone' | 'glass' | 'ice' | 'mixed';
  projectile: 'cannon' | 'meteor' | 'roller' | 'quake';
  waves: number;
  slowMotion: boolean;
}

export interface MagnetArenaParams extends V2CommonParams {
  arenaShape: ArenaShape;
  magnets: number;
  magnetMotion: 'static' | 'orbit' | 'patrol';
  strength: number;
  polarityFlip: number;
  zones: boolean;
  objective: 'collect' | 'cluster' | 'teams';
}

export interface PinballParams extends V2CommonParams {
  layout: 'classic' | 'symmetric' | 'chaos' | 'tower';
  bumperCount: number;
  paddles: 'flippers' | 'spinners';
  multiplierZones: number;
  multiballZones: number;
  portals: boolean;
  bonusTargets: number;
  launchInterval: number;
}

export type TournamentRound = 'race' | 'escape' | 'plinko' | 'survival' | 'maze' | 'collect' | 'gravity';
export const TOURNAMENT_ROUNDS: readonly TournamentRound[] = ['race', 'escape', 'plinko', 'survival', 'maze', 'collect', 'gravity'];

export interface TournamentParams extends V2CommonParams {
  /** comma-separated TournamentRound list */
  roundSequence: string;
  eliminate: boolean;
  pointsScheme: 'podium' | 'linear' | 'winner';
  roundTime: number;
  /**
   * points: champion on points (the original format); knockout: only the top of each round goes through
   * (e.g. 6 → 4 → 2 → 1, up to 6 players), the last round decides; final: points rounds, then the top two
   * meet in a head-to-head final. Absent in older concepts (= points).
   */
  format?: 'points' | 'knockout' | 'final';
}

export interface PowerQuestParams extends V2CommonParams {
  /** skills each competitor is expected to collect (one per fork, 5–8) */
  skillTarget: number;
  /** lanes per fork (2–3) */
  lanes: number;
  /** hide the accumulated power until the final calculation (default on) */
  mysteryPower: boolean;
  /** chance that the legendary zone offers one mythical skill */
  mythicChance: number;
  /** power every competitor starts with */
  startPower: number;
  /** filler pieces between forks */
  courseStyle: 'mixed' | 'ramps' | 'pegs';
  /** order of the final calculation: by colour (Red, Blue, Green) or by arrival */
  calcOrder: 'colour' | 'arrival';
  /** pre-race scene before the countdown: where it plays ('none' = no scene) */
  sceneLocation: 'none' | 'office' | 'waiting-room' | 'starting-line';
  /** optional sign shown in the scene (empty = the location's own name) */
  sceneTitle: string;
  /** the scene script, one line per entry: `Rex: You are all going down.` (a line without a name is a message note) */
  sceneLines: string;
  /** Smart Power Grid episode (story, ending): set only by the Smart dashboard; drawing only, never the physics */
  smart?: SmartEpisodeSpec;
}
