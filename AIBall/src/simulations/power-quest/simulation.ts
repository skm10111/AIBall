import { RigidSimulation, type Competitor } from '../../engine/core/rigidSimulation';
import { COUNTDOWN_SECONDS } from '../../engine/core/countdownIntro';
import type { Body } from '../../engine/rigid/body';
import { collide, newManifold, type Manifold } from '../../engine/rigid/collide';
import { box, circle } from '../../engine/rigid/shapes';
import { bumper, drawZone, kick, peg, spinner, wall, zone } from '../../engine/environments/obstacles';
import { PHYSICS_HZ } from '../../engine/physics/world';
import type { PowerQuestParams } from '../../types/settings';
import type { HudData, RenderAssets, SimConfig } from '../../types/simulation';
import { Rng } from '../../utils/random';
import { drawSkillIcon, withAlpha } from './icons';
import { BOOKS, drawBookIcon, type Book } from './books';
import {
  calculate,
  FIRST_FINISH_BONUS,
  FIRST_FINISH_ID,
  isFinishBonus,
  isImportant,
  mvpSkill,
  opText,
  potential,
  RARITY_COLOR,
  RARITY_LABEL,
  RARITY_RANK,
  skill,
  skillsOf,
  type CalcStep,
  type MvpResult,
  type Op,
  type Rarity,
  type Skill,
} from './skills';

import { CAST, drawCharacter, drawFlag, type Character, type CharKey, type Mood } from './characters';
import { DialogueManager, bookConversation, chatterConversation, type BookOutcome, type PlannedConversation, type ShownLine } from './dialogue';
import type { ChatterKind } from './dialogue-data';
import { PreRaceScene, SCENE_TITLE, parseScene } from './scene';

/** a race situation a character can talk about; 'overtake' is only raised when `overtakeTalk` is on */
export type RaceTalkKind = ChatterKind | 'overtake';

/** a skill that lowers power (a minus, a negative percent or a × below 1) */
function isCurse(s: Skill): boolean {
  return s.op.kind === 'sub' || (s.op.kind === 'pct' && s.op.v < 0) || (s.op.kind === 'mul' && s.op.v < 1);
}

export type Zone = 'beginner' | 'advanced' | 'legendary';
const ZONE_LABEL: Record<Zone, string> = { beginner: 'BEGINNER ZONE', advanced: 'ADVANCED ZONE', legendary: 'LEGENDARY ZONE' };
const ZONE_SUB: Record<Zone, string> = { beginner: 'plus and minus skills', advanced: 'percent and × skills', legendary: 'combos and curses' };
const ZONE_TINT: Record<Zone, string> = { beginner: '#3ddc84', advanced: '#4fa8ff', legendary: '#ffbf1f' };
/** share of the gameplay time at which the advanced / legendary zones begin (2–25 s, 25–55 s, 55–85 s of 90) */
const ZONE_AT: [number, number] = [0.27, 0.61];

const RACER_CAT = 2;
export const GO_TIME = 0.4;
/** estimated seconds per course piece (the pacing assist corrects the rest) */
const EST = { ramp: 3.3, fork: 2.8, pegs: 1.6, bumpers: 2.0, zigzag: 0.9, windmill: 2.2, funnel: 2.0 } as const;

type Piece = 'pegs' | 'bumpers' | 'zigzag' | 'windmill' | 'funnel';
/**
 * Course flavours: every seed draws one, so no two courses look alike. Each sets the ramp slopes, how often a
 * spice piece interrupts the ramps and how likely each piece is.
 */
const FLAVOURS: Array<{ name: string; angle: [number, number]; every: [number, number]; w: Record<Piece, number> }> = [
  { name: 'classic', angle: [7, 9], every: [2, 2], w: { pegs: 1, bumpers: 1, zigzag: 0.35, windmill: 0.3, funnel: 0.3 } },
  { name: 'machine', angle: [8, 11], every: [1, 2], w: { pegs: 0.4, bumpers: 0.6, zigzag: 0.5, windmill: 1.2, funnel: 1 } },
  { name: 'zigzag', angle: [6, 9], every: [1, 3], w: { pegs: 0.6, bumpers: 0.5, zigzag: 1.4, windmill: 0.4, funnel: 0.6 } },
  { name: 'pinball', angle: [7, 10], every: [1, 2], w: { pegs: 1, bumpers: 1.4, zigzag: 0.3, windmill: 0.6, funnel: 0.4 } },
  { name: 'gauntlet', angle: [6, 11], every: [1, 3], w: { pegs: 0.8, bumpers: 0.8, zigzag: 0.8, windmill: 0.8, funnel: 0.8 } },
];
/** collision categories: track geometry that Free Fall switches off, sensors and walls that always stay */
const WORLD_CAT = 1;
const SENSOR_CAT = 8;
const KEEP_CAT = 16;
/** Free Fall: seconds the track is switched off */
const FREE_FALL_SECONDS = 3;
const FALL_MAX_VY = 950;
/** the pacing assist never holds a ball below this speed (px/s): ahead of schedule it rolls steadily, never crawls */
const PACE_MIN_SPEED = 300;
/** below this speed (px/s) a ball without progress counts as stopped */
const STUCK_SPEED = 60;
/** a ball rolling down a slope at least this fast (px/s along the slope) is moving, not stuck */
const STUCK_ROLL_SPEED = 12;

/** the surface a ball rests on (see PowerQuestSimulation.support) */
export interface Support {
  contacts: number;
  /** averaged surface normal, pointing from the surface towards the ball */
  nx: number;
  ny: number;
  /** downhill direction along the surface (unit; 0 on flat ground) */
  tx: number;
  ty: number;
  slope: boolean;
  wedged: boolean;
}
const NO_SUPPORT: Support = { contacts: 0, nx: 0, ny: 0, tx: 0, ty: 0, slope: false, wedged: false };
/** a long pre-race scene may cut the course down to this many forks, each given at least COURSE_PER_FORK seconds */
const SCENE_MIN_FORKS = 4;
const COURSE_PER_FORK = 12;

/** world themes a theme orb switches to (background gradient and track colour) */
const THEMES = [
  { name: 'LAVA', top: '#2a0800', bottom: '#6b1a00', wall: '#ff7a2f' },
  { name: 'OCEAN', top: '#001a33', bottom: '#004a7a', wall: '#4fd1ff' },
  { name: 'FOREST', top: '#06200c', bottom: '#1f5226', wall: '#8be36b' },
  { name: 'CANDY', top: '#3a0c3f', bottom: '#7a2266', wall: '#ff9be0' },
  { name: 'ICE', top: '#0d2033', bottom: '#2e6a8e', wall: '#e0f7ff' },
  { name: 'DESERT', top: '#3a2408', bottom: '#8a5a1a', wall: '#ffd27a' },
  { name: 'GALAXY', top: '#05010f', bottom: '#2a0f52', wall: '#b388ff' },
] as const;

/** a Free Fall or theme orb lying on a ramp in the middle of a stretch between two forks (single use) */
interface Special {
  kind: 'freefall' | 'theme';
  x: number;
  y: number;
  orb: Body;
  /** time it was triggered, −1 while unused */
  used: number;
  by: number;
}

/** ceremony timing (s): header, simple skill, important skill, final reveal, leaderboard insert */
export const T_HEAD = 1.3;
export const T_SIMPLE = 0.9;
export const T_IMPORTANT = 1.7;
export const T_FINAL = 1.3;
export const T_INSERT = 1.0;

interface Lane {
  skill: Skill;
  cx: number;
  orb: Body;
}
interface Fork {
  index: number;
  zone: Zone;
  lanes: Lane[];
  topY: number;
  mouthY: number;
  orbY: number;
  bottomY: number;
  /** estimated time the field reaches it */
  eta: number;
}
interface Bonus {
  skill: Skill;
  zone: Zone;
  orb: Body;
  x: number;
  y: number;
}
/** a book lying at the exit of one lane of a fork; every ball that takes the lane reads it */
interface BookSpot {
  book: Book;
  fork: number;
  lane: number;
  x: number;
  y: number;
  orb: Body;
  /** single use: the ball that took it (−1 while it lies there) and when */
  takenBy: number;
  takenAt: number;
}
/** Book of Twins: a temporary copy of a ball that collects one skill for its owner at one fork */
interface Clone {
  owner: number;
  body: Body;
  fork: number;
  t0: number;
  removeAt: number;
}
/** scripted flight (Wings, guided lane entries): the body ignores collisions and glides to the target */
interface Flight {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  t0: number;
  dur: number;
  arc: number;
  mask: number;
}
/** short-lived visual effects of books */
interface BookFx {
  kind: 'read' | 'steal' | 'blocked';
  hero: number;
  book: Book;
  t: number;
  /** steal: the victim and the skill that moved */
  from?: number;
  skill?: Skill;
}
interface Hero {
  comp: Competitor;
  body: Body;
  /** books read (book spot indices) */
  books: Set<number>;
  hasteUntil: number;
  slowUntil: number;
  doomUntil: number;
  /** Valhalla: blocks the next hostile book */
  shield: boolean;
  /** collected skills in order */
  inv: Array<{ id: string; t: number }>;
  held: Set<string>;
  forks: Set<number>;
  bonuses: Set<number>;
  arrived: number;
  best: number;
  bestAt: number;
  kicks: number;
  streak: number;
  lastKick: number;
}
export interface Popup {
  hero: number;
  skill: Skill;
  t: number;
  /** activation when collected (for the colour of the card); the effect itself stays hidden until the ceremony */
  big: boolean;
  /** what it really changed (a bad mix can turn a multiplier into a loss) */
  delta: number;
}
interface Preview {
  hero: number;
  fork: number;
  skill: Skill;
  partner: Skill;
  kind: 'combo' | 'conflict';
  op: Op;
  t: number;
}
export interface CalcPlan {
  ci: number;
  steps: CalcStep[];
  final: number;
  t0: number;
  headEnd: number;
  /** start time of each skill reveal (and its end = next start / finalAt) */
  stepAt: number[];
  stepDur: number[];
  finalAt: number;
  insertAt: number;
  end: number;
}
export interface Cue {
  t: number;
  fn: () => void;
}

/**
 * Power Quest Arena: three (2–4) balls race down a procedural branching course. Every fork offers 2–3
 * lanes, each with a skill orb (100-skill library, five rarities); the physics decides which lane a ball
 * takes. Skills are collected in order, combos and conflicts depend on what is already held, and the
 * accumulated power stays hidden (Mystery Power) until the final calculation ceremony, where each
 * competitor's skills are applied one by one, the leaderboard updates after each competitor, and the
 * champion — decided only by final power — is celebrated with its MVP skill.
 */
export class PowerQuestSimulation extends RigidSimulation<'power-quest'> {
  readonly template = 'power-quest' as const;
  heroes: Hero[] = [];
  forks: Fork[] = [];
  bonuses: Bonus[] = [];
  x0 = 0;
  x1 = 0;
  trackW = 0;
  startY = 0;
  arenaY = 0;
  floorY = 0;
  r = 18;
  /** timeline (simulation seconds) */
  endSim = 0;
  celebSeconds = 5;
  gameplayEnd = 0;
  private zoneStarts: Array<{ zone: Zone; y: number }> = [];
  /** pacing map: course y → estimated time (scaled so the arena is reached on schedule) */
  private paceY: number[] = [];
  private paceT: number[] = [];
  /** y below the last fork (final-stretch announcement) */
  private lastForkY = Infinity;
  private finalStretch = false;
  private spinHit = new Map<number, number>();
  private zoneSeen = 0;
  private startGate: Body | null = null;
  protected started = false;
  private bumpers: Body[] = [];
  private boosts: Body[] = [];
  protected popups: Popup[] = [];
  private previews: Preview[] = [];
  private previewShown = new Set<string>();
  private lastPreviewEnd = -10;
  /** last headline this template wrote (previews wait for it to clear) */
  private lastSay = -10;
  private arrivedCount = 0;
  /** hero that reached the arena first (gets the first-finish bonus), −1 until then */
  firstFinish = -1;
  /** stragglers were moved into the arena by the safety fallback (preflight rejects such concepts) */
  forcedArrivals = 0;
  ceremonyStart = -1;
  calc: CalcPlan[] = [];
  champion: number[] = [];
  mvp: MvpResult | null = null;
  ceremonyEnd = -1;
  protected cues: Cue[] = [];
  protected cueIdx = 0;
  private resultCalled = false;
  /** expected reveal time vs available time (preflight check): skills per second scale used */
  revealScale = 1;
  /** fixed-segment scale used by the ceremony */
  fixedScale = 1;
  private skillRng: Rng;
  specials: Special[] = [];
  /** Free Fall: end time (−1 when none happened); bodies currently passing through the track */
  freeFallAt = -1;
  freeFallUntil = -1;
  protected ghosts = new Set<Body>();
  private scratchM = newManifold();
  /** theme: −1 = the settings' look; history for the cross-fade */
  themeIdx = -1;
  private themePrev = -1;
  private themeAt = -10;
  /** course flavour drawn for this seed (see FLAVOURS) */
  flavour = '';
  /** every ramp: geometry, its boost pad and the stretch (fork index it leads to; F = final stretch) */
  private rampMeta: Array<{ xa: number; xb: number; y: number; drop: number; pad: Body | null; stretch?: number }> = [];
  /** books: placement and runtime choices (own stream: the course layout is unchanged) */
  private bookRng: Rng;
  bookSpots: BookSpot[] = [];
  /** fork index → book placed at it (planned before the forks are built) */
  private bookPlan = new Map<number, { book: Book; lane: number }>();
  clones: Clone[] = [];
  protected flights = new Map<Body, Flight>();
  /** guided lane entry: body → fork and lane it is steered into */
  private guides = new Map<Body, { fork: number; lane: number }>();
  private bookFx: BookFx[] = [];
  /** the characters racing (competitor order) */
  cast: Character[] = [];
  /** the pre-race scene, played by the countdown wrapper before the countdown (null = none) */
  prelude: PreRaceScene | null = null;
  /** seconds the scene may take at this video length (the rest of the script is left out) */
  sceneRoom = 0;
  /** forks on the course (the skill target, fewer when a long scene needs the time) */
  forkCount = 0;
  /** what the characters say: one conversation at a time (book conversations, race chatter, the finish) */
  talk = new DialogueManager();
  private talkClosed = false;
  /** every book read and the conversation it got (null: none fitted, or it was outdated / outranked) */
  bookTalk: Array<{ t: number; book: string; actor: CharKey; target?: CharKey; outcome: BookOutcome; blockedBy: CharKey[]; conv: string | null; accepted: boolean }> = [];
  /** race chatter said so far (situation and speaker) */
  chatter: Array<{ hero: number; kind: RaceTalkKind; t: number; other?: number }> = [];
  /** Smart Power Grid: announce lead changes in the race (manual Power Quest keeps it off) */
  protected overtakeTalk = false;
  private raceLeader = -1;
  private dialogKindCount = new Map<string, number>();
  private goSaid = false;
  private dialogRng: Rng;
  private dialogBudget = 0;
  private lastDialog = -100;
  private dialogKinds = new Set<string>();
  private dialogSince = new Map<string, number>();
  private dialogRetry = new Map<string, number>();
  /** books read, in order (for tests and the preflight) */
  bookLog: Array<{ hero: number; book: string; t: number; target?: number; outcome: string }> = [];

  constructor(config: SimConfig<'power-quest'>) {
    super(config);
    this.skillRng = new Rng(((config.params.seed >>> 0) ^ 0x2c1b3c6d) >>> 0);
    this.bookRng = new Rng(((config.params.seed >>> 0) ^ 0x6b43a9b5) >>> 0);
    this.dialogRng = new Rng(((config.params.seed >>> 0) ^ 0x1f83d9ab) >>> 0);
    this.dialogBudget = [6, 7, 7, 8, 8, 9][this.dialogRng.int(0, 6)];
    this.init();
  }

  get p(): PowerQuestParams {
    return this.params;
  }

  get landscape(): boolean {
    return this.width > this.height;
  }

  /** competitors in calculation order */
  get calcOrder(): number[] {
    if (this.p.calcOrder === 'arrival') return [...this.heroes.keys()].sort((a, b) => this.heroes[a].arrived - this.heroes[b].arrived || a - b);
    return this.heroes.map((_, i) => i);
  }

  // ---- setup -------------------------------------------------------------------------------------------------
  /** seconds the final calculation needs for n competitors with k skills each (the course gets the rest) */
  protected calcBudget(n: number, k: number): number {
    // + one important reveal for the first-finish bonus, + room for skills gained from books (Twins, Theft)
    return n * (T_HEAD + T_FINAL + T_INSERT) + n * (k + 0.4) * 1.15 + T_IMPORTANT + T_SIMPLE * 2;
  }

  /** seconds the race is planned to fill (the video length) */
  /** skill stops on the course */
  protected courseForks(): number {
    return Math.max(5, Math.min(8, Math.round(this.p.skillTarget)));
  }
  /** when the first of them comes (race time) */
  protected firstForkAt(): number {
    return 8;
  }
  /** only what a viewer can use: no zone names, no skill names over the lanes, no name tag beside a pickup */
  protected plainTrack = false;
  /** …and not even names: faces drawn this much larger than the ball instead (1 = the full track) */
  /** a fixed ball size (0 = the setting) */
  protected racerRadius(): number {
    return 0;
  }
  /** the ones who race (null = everybody); the others wait outside the picture and never touch anything */
  protected racers(): readonly number[] | null {
    return null;
  }
  private races(i: number): boolean {
    return this.racers()?.includes(i) ?? true;
  }
  /** painted over the background, behind the track */
  protected drawBackdrop(_ctx: CanvasRenderingContext2D): void {}
  protected faceScale(_hero = -1): number {
    return 1;
  }
  /** the shortest course in seconds */
  protected minCourse(): number {
    return 20;
  }
  /** opening of the funnel over a gate, in ball radii */
  protected gateMouth(): number {
    return 3.2;
  }
  /** a course of exactly this many seconds, whatever the video has room for (0 = fill the video) */
  protected fixedCourse(): number {
    return 0;
  }
  /** seconds past the planned end before a ball still on the course is put in the arena */
  protected stragglerLimit(): number {
    return 6;
  }
  /** what may be said on the track besides the books' own conversations */
  protected chatAllowed(_kind: RaceTalkKind): boolean {
    return true;
  }
  /** a plain race: nothing to collect and nothing to add up, the first one home wins */
  protected plainRace(): boolean {
    return false;
  }
  /** what the screen says when the first one is home */
  protected firstHomeLabel(hi: number): string {
    return `say:${this.heroes[hi].comp.name.toUpperCase()} FINISHES FIRST!|+${this.finishBonus().value} power bonus`;
  }
  /** free falls and theme orbs on the course */
  protected hasSpecials(): boolean {
    return true;
  }
  /** seconds after the first arrival when the others are simply home, once nothing is left to collect (0 = never) */
  protected homeAfter(): number {
    return 0;
  }

  protected timelineSeconds(): number {
    return this.duration;
  }

  /** the pre-race scene from the template settings (null = none); it may take up to `sceneRoom` seconds */
  protected makePrelude(W: number, H: number): PreRaceScene | null {
    const p = this.p;
    const loc = p.sceneLocation ?? 'none';
    if (loc === 'none') return null;
    const lines = parseScene(p.sceneLines ?? '', this.cast, this.sceneRoom);
    return lines.length ? new PreRaceScene(loc, (p.sceneTitle ?? '').trim().toUpperCase() || SCENE_TITLE[loc], lines, this.cast, W, H) : null;
  }

  protected setup(): void {
    const p = this.p;
    const W = this.width;
    const H = this.height;
    const n = Math.max(2, Math.min(4, Math.floor(p.initialBalls)));
    this.r = this.racerRadius() || Math.max(12, Math.min(26, p.ballRadius));
    // timeline: the wrapped simulation runs (export − 3 s); the opening takes the profile's intro length
    const lead = Math.round(this.cinema.introSeconds * PHYSICS_HZ) / PHYSICS_HZ;
    const total = this.timelineSeconds() + COUNTDOWN_SECONDS;
    this.cast = CAST.slice(0, n);
    // the champion is announced (result) the moment the ceremony ends, and the video ends one celebration later:
    // no dead time between the winner reveal and the result banner / engagement line
    this.celebSeconds = Math.max(1.5, this.cinema.celebrationSeconds);
    // calculation time for k skills each
    const budgetFor = (k: number) => this.calcBudget(n, k);
    const avail = total - lead - 0.05 - this.celebSeconds;
    // the pre-race scene plays before the countdown and comes out of the video length. It may take the course down
    // to SCENE_MIN_FORKS forks of COURSE_PER_FORK seconds each: a 150 s video fits a full 20-line script
    this.sceneRoom = Math.max(0, avail - budgetFor(SCENE_MIN_FORKS) - SCENE_MIN_FORKS * COURSE_PER_FORK);
    this.prelude = this.makePrelude(W, H);
    const scene = this.prelude ? Math.round(this.prelude.seconds * PHYSICS_HZ) / PHYSICS_HZ : 0;
    this.endSim = Math.max(30, total - lead - scene - 0.05);
    // skills per ball (= forks): as set, unless a long scene leaves too little course for them
    let target = this.courseForks();
    while (target > SCENE_MIN_FORKS && avail - scene - budgetFor(target) < target * COURSE_PER_FORK) target--;
    this.forkCount = target;
    this.gameplayEnd = this.fixedCourse() || Math.max(this.minCourse(), this.endSim - this.celebSeconds - budgetFor(target));

    this.world.gravityY = Math.max(400, p.gravity);
    this.trackW = Math.min(W * 0.88, H * 0.72);
    this.x0 = (W - this.trackW) / 2;
    this.x1 = this.x0 + this.trackW;
    this.startY = 260;
    const end = this.buildCourse(target);
    this.arenaY = end + 40;
    this.floorY = this.buildArena(this.arenaY);
    // side walls absorb impacts: a ball flying off a ramp end drops instead of bouncing back onto the ramp
    for (const sw of [wall(this, this.x0 - 8, -400, this.x0 - 8, this.floorY + 8, 16), wall(this, this.x1 + 8, -400, this.x1 + 8, this.floorY + 8, 16)]) {
      sw.restitution = 0.02;
      sw.friction = 0.6;
      // the side walls stay during a Free Fall
      sw.category = KEEP_CAT;
    }
    if (this.hasSpecials()) this.placeSpecials(target);

    // competitors: the cast (Rex, Carlos, Robin, Joye) in start slots drawn per seed
    const comps = this.makeCompetitors(n);
    comps.forEach((c, i) => {
      c.name = this.cast[i].name;
      c.color = this.cast[i].color;
    });
    const slots = Array.from({ length: n }, (_, i) => i);
    const srng = new Rng(((p.seed >>> 0) ^ 0x5f3759df) >>> 0);
    for (let i = n - 1; i > 0; i--) {
      const j = srng.int(0, i + 1);
      [slots[i], slots[j]] = [slots[j], slots[i]];
    }
    const shelfY = this.startY;
    this.startGate = this.addFixed(box(this.trackW, 12), (this.x0 + this.x1) / 2, shelfY + this.r + 8, { kind: 'start-gate' });
    // (two of them start side by side in the middle, left or right by the same draw)
    const few = this.racers();
    const place = few ? [...few].sort((a, b) => slots[a] - slots[b]) : [];
    for (let i = 0; i < n; i++) {
      const comp = comps[i];
      const x = !few
        ? this.x0 + this.trackW * ((slots[i] + 0.5) / n) * 0.7 + this.trackW * 0.15
        : few.includes(i)
          ? this.x0 + this.trackW * (0.5 + (place.indexOf(i) - (few.length - 1) / 2) * 0.26)
          : this.x0 - 3000 - i * 200;
      const b = this.spawnObject(p.objectType, this.r, x, shelfY, {
        color: comp.color,
        team: comp.index,
        force: true,
        restitution: Math.min(0.75, p.bounciness),
        friction: Math.max(0.05, p.friction),
      });
      if (!b) continue;
      b.category = RACER_CAT;
      if (!p.ballCollisions) b.mask = 0xffff & ~RACER_CAT;
      if (!this.races(i)) b.mask = 0;
      comp.bodies.push(b);
      this.heroes.push({
        comp,
        body: b,
        books: new Set(),
        hasteUntil: -1,
        slowUntil: -1,
        doomUntil: -1,
        shield: false,
        inv: [],
        held: new Set(),
        forks: new Set(),
        bonuses: new Set(),
        arrived: -1,
        best: shelfY,
        bestAt: 0,
        kicks: 0,
        streak: 0,
        lastKick: -10,
      });
    }
    this.camX = this.camTargetX = W / 2;
    this.camY = this.camTargetY = shelfY + H * 0.3;
  }

  /** Builds the course from the top; returns the y where the arena begins. */
  private buildCourse(target: number): number {
    const p = this.p;
    const rng = this.rng;
    const F = target;
    const play = this.gameplayEnd - 3;
    // forks at even intervals from ~8 s to ~7 s before the arena
    const first = this.firstForkAt();
    const etas = Array.from({ length: F }, (_, k) => first + ((play - 7 - first) * k) / Math.max(1, F - 1));
    const zones: Zone[] = etas.map((t) => (t < play * ZONE_AT[0] ? 'beginner' : t < play * ZONE_AT[1] ? 'advanced' : 'legendary'));
    if (!zones.includes('beginner')) zones[0] = 'beginner';
    if (!zones.includes('legendary')) zones[F - 1] = 'legendary';
    if (!zones.includes('advanced')) zones[Math.floor(F / 2)] = 'advanced';
    const lanesN = Math.max(2, Math.min(3, Math.round(p.lanes)));
    const plan = this.planSkills(zones, lanesN);
    this.planBooks(F, lanesN);
    // bonus orbs: one in the advanced zone (two on longer courses)
    const bonusAt = new Set<number>();
    const adv = zones.map((z, i) => (z === 'advanced' ? i : -1)).filter((i) => i >= 0);
    if (adv.length) bonusAt.add(adv[adv.length - 1]);
    if (F >= 7) bonusAt.add(zones.indexOf('legendary'));

    let y = this.startY + this.r * 2 + 120;
    let tau = GO_TIME + 0.8;
    this.paceY = [this.startY, y];
    this.paceT = [GO_TIME, tau];
    const mark = () => {
      this.paceY.push(y);
      this.paceT.push(tau);
    };
    let dir = rng.next() < 0.5 ? 1 : -1;
    let spice = 0;
    const style = p.courseStyle;
    const fl = FLAVOURS[rng.int(0, FLAVOURS.length)];
    this.flavour = fl.name;
    const weights: Record<Piece, number> = { ...fl.w };
    if (style === 'ramps') weights.pegs = 0;
    let lastPiece: Piece | null = null;
    const pickPiece = (): Piece => {
      if (style === 'pegs' && spice % 2 === 0) return 'pegs';
      // never the same piece twice in a row
      const opts = (Object.keys(weights) as Piece[]).filter((k) => weights[k] > 0 && k !== lastPiece);
      const sum = opts.reduce((a, k) => a + weights[k], 0);
      let u = rng.next() * sum;
      for (const k of opts) {
        u -= weights[k];
        if (u <= 0) return k;
      }
      return opts[opts.length - 1];
    };
    // something happens every few seconds: ramps carry boost pads, and spice pieces sit between them
    const spicePiece = () => {
      const kind = pickPiece();
      lastPiece = kind;
      if (kind === 'pegs') {
        y = this.buildPegs(y);
        tau += EST.pegs;
      } else if (kind === 'bumpers') {
        y = this.buildBumpers(y);
        tau += EST.bumpers;
      } else if (kind === 'zigzag') {
        const shelves = rng.int(3, 5);
        y = this.buildZigzag(y, shelves);
        tau += EST.zigzag * shelves;
      } else if (kind === 'windmill') {
        y = this.buildWindmill(y);
        tau += EST.windmill;
      } else {
        y = this.buildFunnelDrop(y);
        tau += EST.funnel;
      }
      mark();
      spice++;
    };
    const ramp = (boost: boolean) => {
      const ang = fl.angle[0] + rng.next() * (fl.angle[1] - fl.angle[0]);
      y = this.buildRamp(y, dir, boost, ang);
      this.rampMeta[this.rampMeta.length - 1].stretch = stretch;
      dir = -dir;
      tau += EST.ramp * Math.sqrt(8 / ang);
      mark();
    };
    let stretch = 0;
    let spiceEvery = style === 'ramps' ? 3 : rng.int(fl.every[0], fl.every[1] + 1);
    for (let k = 0; k < F; k++) {
      stretch = k;
      if (k === 0 || zones[k] !== zones[k - 1]) this.zoneStarts.push({ zone: zones[k], y: k === 0 ? this.startY + this.r * 2 + 60 : y - 30 });
      const extra = bonusAt.has(k) ? EST.pegs : 0;
      let lastWasRamp = false;
      let sinceSpice = 0;
      while (tau + extra < etas[k] - 0.3) {
        const room = etas[k] - (tau + extra);
        if (lastWasRamp && sinceSpice >= spiceEvery && room > EST.bumpers * 0.6) {
          spicePiece();
          lastWasRamp = false;
          sinceSpice = 0;
          if (style !== 'ramps') spiceEvery = rng.int(fl.every[0], fl.every[1] + 1);
        } else {
          ramp(true);
          sinceSpice++;
          lastWasRamp = true;
        }
      }
      if (bonusAt.has(k) && plan.bonus) {
        y = this.plainRace() ? this.buildPegs(y) : this.buildPegs(y, plan.bonus, zones[k]);
        tau += EST.pegs;
        mark();
      }
      y = this.buildFork(y, k, zones[k], plan.lanes[k], tau);
      tau += EST.fork;
      mark();
    }
    // the final stretch into the arena: bumpers, then ramps
    this.lastForkY = y;
    stretch = F;
    // (a plain race runs from the gate straight to the finish)
    if (!this.plainRace()) {
      spicePiece();
      while (tau < play - 0.6) ramp(true);
    }
    // the schedule reaches the arena 3 s before the planned end of the course
    const k = (this.gameplayEnd - 3 - GO_TIME) / Math.max(1, tau - GO_TIME);
    this.paceT = this.paceT.map((q) => GO_TIME + (q - GO_TIME) * k);
    return y;
  }

  /**
   * Skills for every lane: distinct across the course; legendary / mythical lanes whose combo partners (and
   * some conflict partners) appear in earlier lanes, so combos and curses are genuinely possible.
   */
  private planSkills(zones: Zone[], lanesN: number): { lanes: Skill[][]; bonus: Skill | null } {
    const rng = this.skillRng;
    const used = new Set<string>();
    const lanes: Skill[][] = zones.map(() => []);
    const legForks = zones.map((z, i) => (z === 'legendary' ? i : -1)).filter((i) => i >= 0);
    const take = (pool: Skill[]): Skill | null => {
      const free = pool.filter((s) => !used.has(s.id));
      if (!free.length) return null;
      const s = free[rng.int(0, free.length)];
      used.add(s.id);
      return s;
    };
    // 1) legendary zone: legendary skills, one mythical lane with mythicChance (later fork)
    const myth = rng.next() < this.p.mythicChance;
    legForks.forEach((fi, j) => {
      for (let l = 0; l < lanesN; l++) {
        const wantMyth = myth && j === legForks.length - 1 && l === 0;
        const s = take(skillsOf(wantMyth ? 'mythical' : 'legendary')) ?? take(skillsOf('legendary'));
        if (s) lanes[fi].push(s);
      }
    });
    // 2) partners: combo partners first, then conflict partners, placed in the earliest zone matching their rarity
    const zoneFor = (r: Rarity): Zone => (r === 'common' ? 'beginner' : r === 'rare' || r === 'epic' ? 'advanced' : 'legendary');
    const partners: Array<{ id: string; before: number }> = [];
    for (const fi of legForks)
      for (const s of lanes[fi]) {
        if (s.combo) partners.push({ id: s.combo.with, before: fi });
      }
    for (const fi of legForks)
      for (const s of lanes[fi]) {
        if (s.conflict && rng.next() < 0.6) partners.push({ id: s.conflict.with, before: fi });
      }
    for (const pt of partners) {
      if (used.has(pt.id)) continue;
      const ps = skill(pt.id);
      const z = zoneFor(ps.rarity);
      const cand = zones.map((zz, i) => (zz === z && i < pt.before && lanes[i].length < lanesN ? i : -1)).filter((i) => i >= 0);
      if (!cand.length) continue;
      const fi = cand[rng.int(0, cand.length)];
      lanes[fi].push(ps);
      used.add(ps.id);
    }
    // 3) fill the rest from the zone's pool (advanced forks always offer at least one multiplier)
    zones.forEach((z, fi) => {
      if (z === 'advanced' && !lanes[fi].some((s) => s.rarity === 'epic')) {
        const e = take(skillsOf('epic'));
        if (e && lanes[fi].length < lanesN) lanes[fi].push(e);
      }
      while (lanes[fi].length < lanesN) {
        const pool = z === 'beginner' ? skillsOf('common') : z === 'advanced' ? [...skillsOf('rare'), ...skillsOf('epic')] : skillsOf('legendary');
        const s = take(pool) ?? take([...skillsOf('rare'), ...skillsOf('common')]);
        if (!s) break;
        lanes[fi].push(s);
      }
      // lane order is shuffled so rarity is not tied to a side
      for (let i = lanes[fi].length - 1; i > 0; i--) {
        const j = rng.int(0, i + 1);
        [lanes[fi][i], lanes[fi][j]] = [lanes[fi][j], lanes[fi][i]];
      }
    });
    const bonus = take([...skillsOf('rare'), ...skillsOf('epic')]);
    return { lanes, bonus };
  }

  /**
   * Books: one per chosen fork, on one lane (never at the last fork: some books act on the next one). All
   * books of a course are different; 3–5 per course depending on its length.
   */
  private planBooks(F: number, lanesN: number): void {
    const rng = this.bookRng;
    const forks = Array.from({ length: Math.max(0, F - 1) }, (_, i) => i);
    for (let i = forks.length - 1; i > 0; i--) {
      const j = rng.int(0, i + 1);
      [forks[i], forks[j]] = [forks[j], forks[i]];
    }
    const types = [...BOOKS];
    for (let i = types.length - 1; i > 0; i--) {
      const j = rng.int(0, i + 1);
      [types[i], types[j]] = [types[j], types[i]];
    }
    const count = Math.min(forks.length, Math.max(3, Math.round(F * 0.6)));
    for (let k = 0; k < count; k++) this.bookPlan.set(forks[k], { book: types[k], lane: rng.int(0, lanesN) });
  }

  /**
   * Free Fall (80 % of courses) and 1–2 theme orbs: on ramps in the middle of a stretch between two forks
   * (never the ramp straight after or before a fork), each on a different stretch where possible.
   */
  private placeSpecials(F: number): void {
    const rng = this.bookRng;
    const byStretch = new Map<number, number[]>();
    this.rampMeta.forEach((m, i) => {
      if (m.stretch === undefined || m.stretch < 1 || m.stretch >= F) return;
      byStretch.set(m.stretch, [...(byStretch.get(m.stretch) ?? []), i]);
    });
    const mid: number[] = [];
    const edge: number[] = [];
    for (const list of byStretch.values()) list.forEach((ri, j) => (j > 0 && j < list.length - 1 ? mid : edge).push(ri));
    const pool = mid.length >= 3 ? mid : [...mid, ...edge.filter((ri) => byStretch.get(this.rampMeta[ri].stretch!)!.length >= 2)];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = rng.int(0, i + 1);
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const wants: Array<'freefall' | 'theme'> = [];
    if (rng.next() < 0.8) wants.push('freefall');
    for (let k = rng.int(1, 3); k > 0; k--) wants.push('theme');
    const usedStretch = new Set<number>();
    for (const kind of wants) {
      // a free fall early enough that there is course left to fall through
      const ok = (ri: number) => kind !== 'freefall' || this.rampMeta[ri].stretch! <= Math.max(1, Math.floor(F * 0.7));
      let at = pool.findIndex((ri) => ok(ri) && !usedStretch.has(this.rampMeta[ri].stretch!));
      if (at < 0) at = pool.findIndex(ok);
      if (at < 0) continue;
      const ri = pool.splice(at, 1)[0];
      const m = this.rampMeta[ri];
      usedStretch.add(m.stretch!);
      const u = 0.55;
      const x = m.xa + (m.xb - m.xa) * u;
      const y = m.y + m.drop * u - 7 - this.r;
      const orb = this.addSensor(circle(this.r * 1.5), x, y, kind);
      orb.category = SENSOR_CAT;
      orb.tag = this.specials.length;
      this.specials.push({ kind, x, y, orb, used: -1, by: -1 });
      // the orb replaces this ramp's boost pad
      if (m.pad) {
        this.world.remove(m.pad);
        this.boosts = this.boosts.filter((b) => b !== m.pad);
        m.pad = null;
      }
    }
  }

  private buildRamp(y: number, dir: number, boostPad: boolean, angle = 8): number {
    const gap = this.r * 2 + 84;
    const drop = Math.tan((angle * Math.PI) / 180) * (this.trackW - gap);
    const xa = dir > 0 ? this.x0 : this.x1;
    const xb = dir > 0 ? this.x1 - gap : this.x0 + gap;
    wall(this, xa, y, xb, y + drop, 14, 'ramp');
    if (boostPad) {
      const u = 0.45;
      const bx = xa + (xb - xa) * u;
      const by = y + drop * u - this.r - 2;
      const pad = zone(this, 'boost', bx, by, 150, this.r * 2.4, Math.atan2(drop, xb - xa));
      pad.data = { dir };
      this.boosts.push(pad);
      this.rampMeta.push({ xa, xb, y, drop, pad });
    } else this.rampMeta.push({ xa, xb, y, drop, pad: null });
    return y + drop + this.r * 2 + 92;
  }

  private buildPegs(y: number, bonus?: Skill, z?: Zone): number {
    // layout variants (the bonus field keeps the standard grid: its orb sits in a gap of the second row)
    const rows = bonus ? 4 : this.plainRace() ? 2 : this.rng.int(3, 6);
    // (bigger balls need more room between the rows)
    const row = 74 * Math.max(1, this.r / 38);
    const sp = this.r * (bonus ? 4.4 : (this.plainRace() ? 4.8 : 4.1) + this.rng.next() * 0.9);
    const shape = !bonus && this.rng.next() < 0.35 ? 'diamond' : 'circle';
    // the outermost pegs stay far enough from the side walls that no ball can wedge between them
    const margin = this.r * 2 + 40;
    const cols = Math.floor((this.trackW - 2 * margin) / sp) + 1;
    const off = (this.trackW - (cols - 1) * sp) / 2;
    for (let rI = 0; rI < rows; rI++) {
      const shift = rI % 2 ? sp / 2 : 0;
      for (let c = 0; c < cols - (rI % 2); c++) {
        const x = this.x0 + off + c * sp + shift;
        peg(this, x, y + 40 + rI * row, 7, shape);
      }
    }
    if (bonus && z) {
      // a bonus orb in a gap of the second row, off centre: only some balls pass through it
      const side = this.rng.next() < 0.5 ? -1 : 1;
      const x = this.x0 + this.trackW / 2 + side * this.trackW * 0.18;
      const yy = y + 40 + 74 * 1.5;
      const orb = this.addSensor(circle(this.r * 1.6), x, yy, 'bonus');
      orb.category = SENSOR_CAT;
      orb.tag = this.bonuses.length;
      this.bonuses.push({ skill: bonus, zone: z, orb, x, y: yy });
    }
    return y + 40 + rows * row + 40;
  }

  private buildBumpers(y: number): number {
    const cx = (this.x0 + this.x1) / 2;
    const w = this.trackW;
    const br = Math.max(22, this.r * 1.5);
    const layout = this.rng.int(0, 3);
    const pts: Array<[number, number]> =
      layout === 0
        ? [
            [cx - w * 0.25, y + 90],
            [cx + w * 0.25, y + 90],
            [cx, y + 230],
          ]
        : layout === 1
          ? [
              [cx, y + 80],
              [cx - w * 0.27, y + 200],
              [cx + w * 0.27, y + 200],
              [cx, y + 320],
            ]
          : [
              [cx - w * 0.3, y + 90],
              [cx, y + 150],
              [cx + w * 0.3, y + 90],
              [cx - w * 0.15, y + 290],
              [cx + w * 0.15, y + 290],
            ];
    const col = ['#ff8fd8', '#7cf5ff', '#ffd84d'][layout];
    for (const [x, yy] of pts) this.bumpers.push(bumper(this, x, yy, br, col));
    return y + (layout === 0 ? 330 : 420);
  }

  /** zigzag shelves: short steep shelves from alternating walls, the ball rattles down from side to side */
  private buildZigzag(y: number, shelves: number): number {
    const tan = Math.tan((16 * Math.PI) / 180);
    const L = this.trackW * 0.66;
    const rest = this.trackW - L;
    let side = this.rng.next() < 0.5 ? 1 : -1;
    let yy = y + 20;
    for (let i = 0; i < shelves; i++) {
      const xa = side > 0 ? this.x0 : this.x1;
      const xb = side > 0 ? this.x0 + L : this.x1 - L;
      wall(this, xa, yy, xb, yy + L * tan, 14, 'ramp', '#9ff5d8');
      // the next shelf starts high enough that its surface stays 2r + 50 below this one everywhere
      yy += L * tan - rest * tan + this.r * 2 + 50;
      side = -side;
    }
    return yy - (this.r * 2 + 50) + rest * tan + this.r * 2 + 92;
  }

  /** windmill: a funnel drops the field onto one big rotating paddle that flings the balls apart */
  private buildWindmill(y: number): number {
    const cx = (this.x0 + this.x1) / 2;
    const gapW = this.r * 3.4;
    const fh = (this.trackW / 2) * Math.tan((24 * Math.PI) / 180);
    wall(this, this.x0, y, cx - gapW / 2, y + fh, 14, 'funnel');
    wall(this, this.x1, y, cx + gapW / 2, y + fh, 14, 'funnel');
    const half = this.trackW * 0.2;
    const spY = y + fh + half + this.r * 2 + 24;
    const sp = spinner(this, cx, spY, half * 2, 16, (this.rng.next() < 0.5 ? -1 : 1) * (2 + this.rng.next() * 1.4), '#b388ff');
    sp.kind = 'spinner';
    return spY + half + this.r * 2 + 80;
  }

  /** funnel drop: a funnel to the centre onto a bumper that splits the field left and right */
  private buildFunnelDrop(y: number): number {
    const cx = (this.x0 + this.x1) / 2;
    const gapW = this.r * 3.6;
    const fh = (this.trackW / 2) * Math.tan((26 * Math.PI) / 180);
    wall(this, this.x0, y, cx - gapW / 2, y + fh, 14, 'funnel', '#ffb347');
    wall(this, this.x1, y, cx + gapW / 2, y + fh, 14, 'funnel', '#ffb347');
    const br = Math.max(22, this.r * 1.3);
    this.bumpers.push(bumper(this, cx, y + fh + br + this.r * 2 + 40, br, '#ffb347'));
    return y + fh + br * 2 + this.r * 2 + 150;
  }

  private buildFork(y: number, index: number, z: Zone, skills: Skill[], eta: number): number {
    const L = skills.length;
    // a funnel drops the field onto a rotating paddle: balls arriving at different moments are flung into
    // different lanes (the physics decides the route)
    const cx = (this.x0 + this.x1) / 2;
    const gapW = this.r * this.gateMouth();
    const fh = (this.trackW / 2) * Math.tan((22 * Math.PI) / 180);
    wall(this, this.x0, y, cx - gapW / 2, y + fh, 14, 'funnel');
    wall(this, this.x1, y, cx + gapW / 2, y + fh, 14, 'funnel');
    // the paddle sweeps a circle clear of the funnel and of the lane peaks (no pinching)
    const half = this.trackW * 0.15;
    const spY = y + fh + half + this.r * 2 + 24;
    const spin = spinner(this, cx, spY, half * 2, 14, (this.rng.next() < 0.5 ? -1 : 1) * (2.2 + this.rng.next() * 1.2), '#ffd84d');
    spin.kind = 'spinner';
    const mouthY = spY + half + this.r * 2 + 30;
    if (this.plainRace()) {
      // nothing to collect: no gates to squeeze through, but three bumpers that can still turn the race around
      const w = this.trackW;
      const br = this.r * 0.95;
      for (const [x, yy] of [
        [cx - w * 0.27, mouthY + 40],
        [cx + w * 0.27, mouthY + 40],
        [cx, mouthY + 250],
      ])
        this.bumpers.push(bumper(this, x, yy, br, '#ff8fd8'));
      this.forks.push({ index, zone: z, lanes: [], topY: y, mouthY, orbY: mouthY + 150, bottomY: mouthY + 300, eta });
      return mouthY + 330;
    }
    const laneW = this.trackW / L;
    const cw = this.r * 2.7;
    const slope = Math.tan((38 * Math.PI) / 180);
    const mh = (laneW / 2 - cw / 2) * slope;
    const chuteTop = mouthY + mh;
    const chuteH = 170;
    const lanes: Lane[] = [];
    for (let l = 0; l < L; l++) {
      const a = this.x0 + l * laneW;
      const b = a + laneW;
      const c = (a + b) / 2;
      wall(this, a, mouthY, c - cw / 2, chuteTop, 12, 'lane');
      wall(this, b, mouthY, c + cw / 2, chuteTop, 12, 'lane');
      wall(this, c - cw / 2, chuteTop, c - cw / 2, chuteTop + chuteH, 12, 'lane');
      wall(this, c + cw / 2, chuteTop, c + cw / 2, chuteTop + chuteH, 12, 'lane');
      const orb = this.addSensor(circle(cw / 2 + 6), c, chuteTop + chuteH / 2, 'skill');
      orb.category = SENSOR_CAT;
      orb.tag = index;
      orb.data = { lane: l };
      lanes.push({ skill: skills[l], cx: c, orb });
    }
    this.forks.push({ index, zone: z, lanes, topY: y, mouthY, orbY: chuteTop + chuteH / 2, bottomY: chuteTop + chuteH, eta });
    // a book just below the exit of one lane: every ball leaving that chute reads it
    const bp = this.bookPlan.get(index);
    if (bp && bp.lane < lanes.length) {
      const bx = lanes[bp.lane].cx;
      const by = chuteTop + chuteH + 30;
      const orb = this.addSensor(circle(this.r * 1.5), bx, by, 'book');
      orb.category = SENSOR_CAT;
      orb.tag = this.bookSpots.length;
      this.bookSpots.push({ book: bp.book, fork: index, lane: bp.lane, x: bx, y: by, orb, takenBy: -1, takenAt: -1 });
    }
    return chuteTop + chuteH + 70;
  }

  private buildArena(y: number): number {
    const cx = (this.x0 + this.x1) / 2;
    const floor = y + 420;
    // funnel walls into a wide basin with a gentle V floor; an arrival line at the top
    // the arena (and its arrival line) stays during a Free Fall
    for (const w of [
      wall(this, this.x0, y + 60, this.x0 + this.trackW * 0.12, y + 200, 16, 'arena'),
      wall(this, this.x1, y + 60, this.x1 - this.trackW * 0.12, y + 200, 16, 'arena'),
      wall(this, this.x0, floor - 50, cx, floor, 16, 'arena'),
      wall(this, this.x1, floor - 50, cx, floor, 16, 'arena'),
    ])
      w.category = KEEP_CAT;
    zone(this, 'arrive', cx, y + 120, this.trackW, 30).category = SENSOR_CAT;
    return floor;
  }

  // ---- simulation --------------------------------------------------------------------------------------------
  protected raceStarted(): boolean {
    // the leader marker appears once the field has spread out (all balls start level: no default leader);
    // during the calculation the leaderboard is driven by the ceremony
    return this.started && this.ceremonyStart < 0 && this.time >= GO_TIME + 1.2;
  }

  /** race standing: arrived balls first (earliest first), then the rest by distance down the course (×1000) */
  private raceMetric(ci: number): number {
    const h = this.heroes[ci];
    if (!h) return 0;
    if (h.arrived >= 0) return 2000 - h.arrived;
    return (1000 * Math.max(0, h.body.y - this.startY)) / Math.max(1, this.arenaY - this.startY);
  }

  protected rankMetric(c: Competitor): number {
    if (this.ceremonyStart >= 0 && this.time >= this.ceremonyStart) return super.rankMetric(c);
    return this.raceMetric(c.index);
  }

  /** during the course: race position (the crown follows the real leader); in the ceremony: power */
  ranking(): Competitor[] {
    if (this.ceremonyStart >= 0 && this.time >= this.ceremonyStart) {
      const done = new Set(this.calc.filter((c) => this.time >= c.insertAt).map((c) => c.ci));
      return [...this.competitors].sort((a, b) => {
        const da = done.has(a.index);
        const db = done.has(b.index);
        if (da !== db) return da ? -1 : 1;
        return b.score - a.score || this.calcOrder.indexOf(a.index) - this.calcOrder.indexOf(b.index);
      });
    }
    return [...this.competitors].sort((a, b) => this.raceMetric(b.index) - this.raceMetric(a.index) || a.index - b.index);
  }

  /** what the first one home gets */
  protected finishBonus(): { id: string; value: number } {
    return { id: FIRST_FINISH_ID, value: FIRST_FINISH_BONUS };
  }

  /** skill ids that make up a hero's power: its collection, then the first-finish bonus if it arrived first */
  powerIds(hi: number): string[] {
    const ids = this.heroes[hi].inv.map((q) => q.id);
    if (hi === this.firstFinish) ids.push(this.finishBonus().id);
    return ids;
  }

  protected beforeStep(): void {
    const t = this.time;
    if (this.racers())
      this.heroes.forEach((h, i) => {
        if (this.races(i)) return;
        h.body.gravityScale = 0;
        h.body.vx = h.body.vy = 0;
        h.best = h.body.y;
        h.bestAt = t;
      });
    if (!this.started && t >= GO_TIME) {
      this.started = true;
      if (this.startGate) this.world.remove(this.startGate);
      this.startGate = null;
      this.emit('press', 0.7);
      this.entEvent({ type: 'race-start', intensity: 0.6, importance: 2 });
    }
    if (!this.started || this.ceremonyStart >= 0) return;
    this.settleLandings();
    const yStar = this.scheduleY(t);
    for (const [hi, h] of this.heroes.entries()) {
      if (!this.races(hi)) continue;
      const b = h.body;
      if (h.arrived >= 0) {
        b.gravityScale = 1;
        b.linearDamping = 1.2;
        continue;
      }
      if (this.flights.has(b)) {
        h.best = Math.max(h.best, b.y);
        h.bestAt = t;
        continue;
      }
      if (this.ghosts.has(b)) {
        // Free Fall: plain gravity through the switched-off track, with a speed cap
        b.gravityScale = 1;
        b.linearDamping = 0;
        if (b.vy > FALL_MAX_VY) b.vy = FALL_MAX_VY;
        h.best = Math.max(h.best, b.y);
        h.bestAt = t;
        continue;
      }
      // pacing assist: a ball well behind the schedule gets a little more gravity; one well ahead a little less
      // and a speed limit that never goes below a steady roll (no drag, so it never looks stopped); inside
      // ±220 px nothing changes, so the physics decides the order and the lanes
      const d = yStar - b.y;
      const dd = Math.abs(d) < 220 ? 0 : d - Math.sign(d) * 220;
      b.gravityScale = Math.max(0.55, Math.min(2.4, 1 + dd / 240));
      b.linearDamping = this.p.airDrag;
      let vmax = dd < 0 ? Math.max(PACE_MIN_SPEED, 600 + dd * 3) : Infinity;
      // (a short race has no schedule to keep: nobody is ever held back)
      if (this.plainRace()) {
        b.gravityScale = Math.max(1, b.gravityScale);
        vmax = Infinity;
      }
      // book effects (race only)
      if (h.doomUntil > t) {
        b.gravityScale = Math.min(b.gravityScale, 0.55);
        b.linearDamping = Math.max(b.linearDamping, 2);
      } else if (h.slowUntil > t) {
        b.gravityScale = Math.min(b.gravityScale, 0.75);
        b.linearDamping = Math.max(b.linearDamping, 1.1);
      }
      if (h.hasteUntil > t) {
        b.gravityScale = Math.max(b.gravityScale, 1.7);
        b.linearDamping = 0;
        vmax = Infinity;
      }
      // catch-up: from 4 s before the course should be done, a ball still on it falls a little faster each second
      // (a book like Doom or Chaos can cost a ball several seconds late in the race)
      const late = t - (this.gameplayEnd - 4);
      if (late > 0 && h.doomUntil <= t && h.slowUntil <= t) {
        b.gravityScale = Math.max(b.gravityScale, Math.min(2.6, 1.5 + late * 0.15));
        b.linearDamping = 0;
        vmax = Infinity;
      }
      const sp = Math.hypot(b.vx, b.vy);
      if (sp > vmax) {
        b.vx *= vmax / sp;
        b.vy *= vmax / sp;
      }
      // anti-stuck: no progress for a while (sooner when the ball has really stopped). A ball rolling down a
      // slope is progressing even when its height changes slowly, so it is never treated as stuck.
      const sup = this.support(b);
      if (b.y > h.best + 6 || (sup.slope && b.vx * sup.tx + b.vy * sup.ty > STUCK_ROLL_SPEED)) {
        h.best = Math.max(h.best, b.y);
        h.bestAt = t;
      } else if (t - h.bestAt > (sp < STUCK_SPEED ? 1.3 : 2.4)) {
        h.streak = t - h.lastKick < 3.5 ? h.streak + 1 : 0;
        h.lastKick = t;
        h.bestAt = t;
        h.kicks++;
        const k = Math.min(4, h.streak);
        const rival = sup.slope && !sup.wedged ? this.archedWith(b, sup) : null;
        if (rival && b.id > rival.id) {
          // two balls holding each other up over a gap: pushing both down only wedges them harder, so one of them
          // hops back out of the way and the other one drops through
          b.vx -= sup.tx * (200 + 60 * k);
          b.vy -= 260 + 60 * k;
        } else if (sup.slope && !sup.wedged) {
          // resting on a slope: help it the way gravity would, down the slope (never uphill, never upward)
          const push = 160 + 100 * k;
          b.vx += sup.tx * push;
          b.vy += sup.ty * push;
        } else {
          // wedged (between pegs, in a corner) or on flat ground: a hop towards the middle of the track
          const toMid = b.x < (this.x0 + this.x1) / 2 ? 1 : -1;
          b.vx += toMid * (240 + 140 * k);
          b.vy -= 180 + 140 * k;
        }
        this.onKick?.(this.heroes.indexOf(h), sup);
      }
    }
    this.updateGuides();
    this.updateClones(t);
    this.updateGhosts(t);
    this.updateFlights(t);
  }

  /**
   * The surface a ball rests on, from the last physics contacts with track geometry: the downhill direction
   * along it (gravity projected on the surface), whether it is a real slope, and whether the ball is wedged
   * between surfaces that push from different sides.
   */
  support(b: Body): Support {
    let nx = 0;
    let ny = 0;
    let n = 0;
    let minDot = 1;
    let fx = 0;
    let fy = 0;
    for (const m of this.world.contacts) {
      const other = m.a === b ? m.b : m.b === b ? m.a : null;
      if (!other || other.type === 'dynamic' || other.sensor || m.count === 0) continue;
      // normal from the surface towards the ball
      const sx = m.a === b ? -m.nx : m.nx;
      const sy = m.a === b ? -m.ny : m.ny;
      if (n > 0) minDot = Math.min(minDot, sx * fx + sy * fy);
      else {
        fx = sx;
        fy = sy;
      }
      nx += sx;
      ny += sy;
      n++;
    }
    if (!n) return NO_SUPPORT;
    const l = Math.hypot(nx, ny) || 1;
    nx /= l;
    ny /= l;
    // gravity (0, 1) minus its component along the normal
    let tx = -ny * nx;
    let ty = 1 - ny * ny;
    const tl = Math.hypot(tx, ty);
    // supported from below by a surface tilted at least ~2.5°
    const slope = ny < -0.3 && tl > 0.045;
    if (tl > 1e-9) {
      tx /= tl;
      ty /= tl;
    } else tx = ty = 0;
    return { contacts: n, nx, ny, tx, ty, slope, wedged: n > 1 && minDot < 0.6 };
  }

  /** the ball straight in the way of one that rests on a slope (each stops the other from rolling on) */
  private archedWith(b: Body, sup: Support): Body | null {
    for (const m of this.world.contacts) {
      const other = m.a === b ? m.b : m.b === b ? m.a : null;
      if (!other || other.type !== 'dynamic' || other.sensor || m.count === 0) continue;
      if ((other.x - b.x) * sup.tx + (other.y - b.y) * sup.ty > this.r) return other;
    }
    return null;
  }

  /** development hook: called when the anti-stuck rule helps a ball (never set in production) */
  onKick: ((hero: number, sup: Support) => void) | null = null;
  /** development only: draw velocities, gravity, contact normals and collision outlines (never in production) */
  debugPhysics = false;

  isFlying(b: Body): boolean {
    return this.flights.has(b);
  }
  isGhost(b: Body): boolean {
    return this.ghosts.has(b);
  }
  cloneBodies(): Body[] {
    return this.clones.map((c) => c.body);
  }
  /** a book was used within `w` seconds of `t` (Chaos, Swap … move balls) */
  bookEventNear(t: number, w: number): boolean {
    return this.bookLog.some((e) => Math.abs(e.t - t) < w);
  }

  /** development overlay (see debugPhysics) */
  private drawPhysicsDebug(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(0,255,255,0.5)';
    for (const o of this.world.bodies) {
      if (!o.alive || o.type === 'dynamic' || o.sensor || o.shape.kind !== 'poly' || !o.wv.length) continue;
      ctx.beginPath();
      for (let i = 0; i < o.wv.length; i += 2) (i ? ctx.lineTo : ctx.moveTo).call(ctx, o.wv[i], o.wv[i + 1]);
      ctx.closePath();
      ctx.stroke();
    }
    const arrow = (x: number, y: number, dx: number, dy: number, col: string) => {
      ctx.strokeStyle = col;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + dx, y + dy);
      ctx.stroke();
    };
    for (const h of this.heroes) {
      const b = h.body;
      if (!b.alive) continue;
      arrow(b.x, b.y, b.vx * 0.15, b.vy * 0.15, '#00ff66'); // velocity
      arrow(b.x, b.y, 0, 40 * b.gravityScale, '#ffffff'); // gravity (scaled by the pacing assist)
      const sup = this.support(b);
      if (sup.contacts) {
        arrow(b.x, b.y, sup.nx * 50, sup.ny * 50, '#ff3366'); // surface normal
        arrow(b.x, b.y, sup.tx * 50, sup.ty * 50, '#ffcc00'); // downhill tangent
      }
    }
    ctx.fillStyle = '#ff3366';
    for (const m of this.world.contacts) for (let k = 0; k < m.count; k++) ctx.fillRect(m.p[k].x - 3, m.p[k].y - 3, 6, 6);
    ctx.restore();
  }

  // ---- Free Fall, themes ---------------------------------------------------------------------------------------
  /** the collision mask a racer (or Twins copy) has normally */
  private normalMask(b: Body): number {
    const clone = this.clones.some((c) => c.body === b);
    return clone || !this.p.ballCollisions ? 0xffff & ~RACER_CAT : 0xffff;
  }

  private ghost(b: Body): void {
    this.ghosts.add(b);
    if (!this.flights.has(b)) b.mask = this.normalMask(b) & ~WORLD_CAT;
  }

  /** true when `b` overlaps any piece of track geometry (so it cannot be made solid there) */
  private overlapsTrack(b: Body): boolean {
    const m = this.scratchM;
    for (const o of this.world.bodies) {
      if (!o.alive || o.sensor || o.type === 'dynamic' || (o.category & WORLD_CAT) === 0) continue;
      if (o.maxX < b.minX - 2 || b.maxX < o.minX - 2 || o.maxY < b.minY - 2 || b.maxY < o.minY - 2) continue;
      if (collide(b, o, m) && m.count > 0) return true;
    }
    return false;
  }

  private startFreeFall(hi: number, sp: Special): void {
    const t = this.time;
    sp.used = t;
    sp.by = hi;
    this.freeFallAt = t;
    this.freeFallUntil = t + FREE_FALL_SECONDS;
    for (const h of this.heroes) if (h.arrived < 0) this.ghost(h.body);
    for (const c of this.clones) if (c.body.alive) this.ghost(c.body);
    this.emit('break', 0.9, 4);
    this.emit('cue', 0.8, 2);
    this.burst(sp.x, sp.y, '#ffffff', 40, 700, 6);
    const name = this.heroes[hi].comp.name;
    this.entEvent({
      type: 'milestone',
      comps: [hi],
      intensity: 1,
      importance: 8,
      x: sp.x,
      y: sp.y,
      label: `say:FREE FALL!|${name} switched off the track for ${FREE_FALL_SECONDS} s`,
    });
    // another ball comments
    const other = this.pickSpeaker((i) => i !== hi);
    if (other >= 0) this.trySay(other, 'freefall', 0.85);
  }

  /** after the free fall each ball becomes solid again as soon as it is clear of all track geometry */
  private updateGhosts(t: number): void {
    if (!this.ghosts.size || t < this.freeFallUntil) return;
    for (const b of [...this.ghosts]) {
      if (!b.alive) {
        this.ghosts.delete(b);
        continue;
      }
      if (this.flights.has(b)) {
        // the landing restores the normal mask
        this.ghosts.delete(b);
        continue;
      }
      if (b.vy > FALL_MAX_VY) b.vy = FALL_MAX_VY;
      if (!this.overlapsTrack(b)) {
        b.mask = this.normalMask(b);
        this.ghosts.delete(b);
      }
    }
  }

  private changeTheme(hi: number, sp: Special): void {
    const t = this.time;
    sp.used = t;
    sp.by = hi;
    let next = this.bookRng.int(0, THEMES.length);
    if (next === this.themeIdx) next = (next + 1) % THEMES.length;
    this.themePrev = this.themeIdx;
    this.themeIdx = next;
    this.themeAt = t;
    this.emit('evolve', 0.9, 6);
    for (const h of this.heroes) this.burst(h.body.x, h.body.y, THEMES[next].wall, 16, 420, 5);
    this.burst(sp.x, sp.y, THEMES[next].wall, 40, 700, 6);
    const name = this.heroes[hi].comp.name;
    this.entEvent({ type: 'milestone', comps: [hi], intensity: 0.9, importance: 7, x: sp.x, y: sp.y, label: `say:NEW WORLD: ${THEMES[next].name}!|${name} changed the theme` });
    // the one who changed it likes it; the others are not so sure
    const k = this.dialogRng.int(0, 3);
    if (k === 0) this.trySay(hi, 'theme-own', 0.8);
    else {
      const other = this.pickSpeaker((i) => i !== hi);
      if (other >= 0) this.trySay(other, 'theme-other', 0.8);
    }
  }

  // ---- dialogs -----------------------------------------------------------------------------------------------
  /**
   * Race chatter: one line from one character about a race situation. Rare by design: a budget of 6–9 per video,
   * at least 3.5 s apart, each situation at most twice and once per character, a dice roll every time, and only
   * when no conversation is playing (chatter has the lowest priority). Finishing first outranks everything.
   */
  /**
   * Smart Power Grid turns some race moments into a short exchange between two characters (actor, then the
   * rival who reacts). Return null to keep the single line; manual Power Quest always does.
   */
  protected raceExchange(_kind: RaceTalkKind, _hero: number, _other: number, _pick: (n: number) => number): PlannedConversation | null {
    return null;
  }

  /** the rival nearest to a ball on the track (any, including those already home), −1 if alone */
  private nearestRival(hero: number): number {
    const me = this.heroes[hero]?.body;
    let best = -1;
    let bd = Infinity;
    for (const [i, h] of this.heroes.entries()) {
      if (i === hero || !me) continue;
      const d = Math.abs(h.body.y - me.y);
      if (d < bd) [best, bd] = [i, d];
    }
    return best;
  }

  private trySay(hero: number, kind: RaceTalkKind, chance: number, other = -1): boolean {
    const t = this.time;
    const h = this.heroes[hero];
    const final = kind === 'first';
    if (!this.chatAllowed(kind)) return false;
    // the first finisher may still celebrate in the arena; nobody else talks once the ball is home or the calculation starts
    if (!h || (!final && (h.arrived >= 0 || this.ceremonyStart >= 0))) return false;
    const key = `${kind}|${hero}`;
    if (!final && (this.dialogBudget <= 0 || t - this.lastDialog < 3.5 || this.dialogKinds.has(key) || (this.dialogKindCount.get(kind) ?? 0) >= 2 || this.talk.busy(t)))
      return false;
    if (this.dialogRng.next() > chance) return false;
    const pick = (n: number) => this.dialogRng.int(0, n);
    const rival = other >= 0 ? other : this.nearestRival(hero);
    const conv = (rival >= 0 ? this.raceExchange(kind, hero, rival, pick) : null) ?? (kind === 'overtake' ? null : chatterConversation(this.cast[hero].key, kind, pick));
    if (!(this.talkClosed ? this.talk.submitFinal(conv, t) : this.talk.submit(conv, t, 0))) return false;
    if (!final) this.dialogBudget--;
    this.lastDialog = t;
    this.dialogKinds.add(key);
    this.dialogKindCount.set(kind, (this.dialogKindCount.get(kind) ?? 0) + 1);
    this.chatter.push({ hero, kind, t, ...(conv && conv.lines.length > 1 ? { other: rival } : {}) });
    this.emit('cue', 0.35, 6 + hero);
    return true;
  }

  /**
   * A book was read: hand the event (book, reader, target, result, shields) to the dialogue system. Called after
   * the effect is applied, so talking never changes or delays it.
   */
  private sayBook(hi: number, book: string, target: number | undefined, outcome: BookOutcome, blockedBy: number[]): void {
    const key = (i: number) => this.cast[i].key;
    const ev = { book: book as Book['id'], actor: key(hi), target: target === undefined ? undefined : key(target), outcome, blockedBy: blockedBy.map(key) };
    const conv = this.ceremonyStart >= 0 ? null : bookConversation(ev, new Set(this.cast.map((c) => c.key)), this.talk.recent, (n) => this.dialogRng.int(0, n));
    const accepted = this.talk.submit(conv, this.time, this.talk.cfg.bookMaxDelay);
    this.bookTalk.push({ t: this.time, ...ev, conv: conv?.id ?? null, accepted });
    if (accepted) {
      this.lastDialog = this.time;
      this.emit('cue', 0.35, 6 + hi);
    }
  }

  /** a racing ball that is on screen and matches `ok` (random among them), −1 if none */
  private pickSpeaker(ok: (i: number) => boolean): number {
    const top = this.camY - this.height / 2;
    const cand = this.heroes
      .map((h, i) => ({ h, i }))
      .filter(({ h, i }) => ok(i) && h.arrived < 0 && h.body.y > top + 120 && h.body.y < top + this.height - 120)
      .map(({ i }) => i);
    return cand.length ? cand[this.dialogRng.int(0, cand.length)] : -1;
  }

  /** situations: a ball far behind, one far ahead, balls bunched up (checked four times a second) */
  private updateDialogs(t: number): void {
    if (this.stepIndex % 60 !== 0 || this.dialogBudget <= 0 || t < GO_TIME + 4 || this.ghosts.size) return;
    const racing = this.heroes.map((h, i) => ({ h, i })).filter(({ h }) => h.arrived < 0 && !this.flights.has(h.body));
    if (racing.length < 2) return;
    racing.sort((a, b) => b.h.body.y - a.h.body.y);
    const H = this.height;
    const lead = racing[0];
    const last = racing[racing.length - 1];
    const cond = (key: string, on: boolean, hold: number, act: () => void) => {
      if (!on) {
        this.dialogSince.delete(key);
        return;
      }
      const since = this.dialogSince.get(key) ?? t;
      this.dialogSince.set(key, since);
      if (t - since >= hold && t >= (this.dialogRetry.get(key) ?? 0)) {
        act();
        // whatever the dice said, this situation is not asked again for a while
        this.dialogRetry.set(key, t + 15);
      }
    };
    // a lead change between two balls that are both on screen (Smart Power Grid only)
    if (this.overtakeTalk) {
      const old = this.raceLeader;
      this.raceLeader = lead.i;
      const prev = racing.find((r) => r.i === old);
      if (old >= 0 && old !== lead.i && prev && lead.h.body.y - prev.h.body.y < H * 0.3 && this.pickSpeaker((i) => i === lead.i) >= 0) this.trySay(lead.i, 'overtake', 0.5, old);
    }
    cond('behind', lead.h.body.y - last.h.body.y > H * 0.5, 1.2, () => {
      if (this.pickSpeaker((i) => i === last.i) >= 0) this.trySay(last.i, 'behind', 0.6);
    });
    cond('ahead', lead.h.body.y - racing[1].h.body.y > H * 0.42, 1.2, () => {
      if (this.pickSpeaker((i) => i === lead.i) >= 0) this.trySay(lead.i, 'ahead', 0.6);
    });
    let pair: [number, number] | null = null;
    for (let a = 0; a < racing.length && !pair; a++)
      for (let b = a + 1; b < racing.length; b++) {
        const A = racing[a].h.body;
        const B = racing[b].h.body;
        if (Math.hypot(A.x - B.x, A.y - B.y) < this.r * 3) {
          pair = [racing[a].i, racing[b].i];
          break;
        }
      }
    cond('close', !!pair, 2, () => {
      const sp = this.pickSpeaker((i) => !!pair && pair.includes(i));
      if (sp >= 0) this.trySay(sp, 'close', 0.4);
    });
  }

  // ---- books ---------------------------------------------------------------------------------------------------
  /** starts a scripted flight: no collisions (and no sensors) until it lands at (x1, y1) */
  private fly(b: Body, x1: number, y1: number, dur: number, arc: number): void {
    const prev = this.flights.get(b);
    this.flights.set(b, { x0: b.x, y0: b.y, x1, y1, t0: this.time, dur, arc, mask: prev ? prev.mask : this.normalMask(b) });
    b.mask = 0;
  }

  private updateFlights(t: number): void {
    const dt = 1 / PHYSICS_HZ;
    for (const [b, f] of this.flights) {
      if (!b.alive) {
        this.flights.delete(b);
        continue;
      }
      const u = Math.min(1, (t + dt - f.t0) / f.dur);
      const e = u * u * (3 - 2 * u);
      const px = f.x0 + (f.x1 - f.x0) * e;
      const py = f.y0 + (f.y1 - f.y0) * e - f.arc * Math.sin(Math.PI * u);
      b.gravityScale = 0;
      b.linearDamping = 0;
      b.vx = (px - b.x) / dt;
      b.vy = (py - b.y) / dt;
      if (u >= 1) {
        // landed: next step it falls normally
        this.flights.delete(b);
        b.mask = this.ghosts.has(b) ? f.mask & ~WORLD_CAT : f.mask;
        this.pendingLand.push(b);
      }
    }
  }

  /** bodies that landed this step get their normal motion back on the next one */
  private pendingLand: Body[] = [];

  private settleLandings(): void {
    for (const b of this.pendingLand) {
      if (!b.alive) continue;
      b.vx = 0;
      b.vy = 60;
      b.gravityScale = 1;
    }
    this.pendingLand = [];
  }

  /** guided lane entries (Fortune, Twins): just before the fork the ball glides over the paddle into its lane */
  private updateGuides(): void {
    for (const [b, g] of this.guides) {
      const f = this.forks[g.fork];
      if (!b.alive || !f || b.y > f.bottomY) {
        this.guides.delete(b);
        continue;
      }
      if (this.flights.has(b)) continue;
      const clone = this.clones.find((c) => c.body === b);
      const ownerNear = clone ? this.heroes[clone.owner].body.y >= f.topY - 30 : false;
      if (b.y >= f.topY - 30 || ownerNear) {
        const lane = f.lanes[g.lane];
        this.fly(b, lane.cx, f.mouthY - this.r - 8, 0.8, 60);
        this.guides.delete(b);
      }
    }
  }

  private updateClones(t: number): void {
    for (const c of this.clones) {
      if (!c.body.alive) continue;
      const owner = this.heroes[c.owner];
      if (c.removeAt < 0) {
        const f = this.forks[c.fork];
        if (!this.flights.has(c.body)) {
          // the copy keeps pace with its owner
          c.body.gravityScale = owner.body.gravityScale;
          c.body.linearDamping = owner.body.linearDamping;
          if (this.ghosts.has(c.body) && c.body.vy > FALL_MAX_VY) c.body.vy = FALL_MAX_VY;
        }
        if (!f || c.body.y > f.bottomY + 60 || t - c.t0 > 20 || owner.arrived >= 0) c.removeAt = t;
      }
      if (c.removeAt >= 0 && t >= c.removeAt) {
        this.burst(c.body.x, c.body.y, owner.comp.color, 18, 360, 5);
        this.flights.delete(c.body);
        this.guides.delete(c.body);
        this.removeObject(c.body);
      }
    }
    this.clones = this.clones.filter((c) => c.body.alive);
  }

  private readBook(hi: number, spot: BookSpot): void {
    const h = this.heroes[hi];
    const b = h.body;
    const t = this.time;
    const bk = spot.book;
    const name = h.comp.name.toUpperCase();
    const next = this.forks[spot.fork + 1];
    const racing = this.heroes.map((_, i) => i).filter((i) => i !== hi && this.heroes[i].arrived < 0 && !this.flights.has(this.heroes[i].body));
    this.bookFx.push({ kind: 'read', hero: hi, book: bk, t });
    this.emit('evolve', 0.6, 4 + hi);
    this.burst(b.x, b.y, bk.color, 24, 420, 5);
    let say = `${name} READS THE ${bk.name.toUpperCase()}!`;
    let sub = bk.effect;
    let outcome = 'done';
    let target: number | undefined;
    const vname = (i: number) => this.heroes[i].comp.name.toUpperCase();
    const blockedBy: number[] = [];
    // a book with no next fork to act on (Twins, Wings, Fortune near the end) has no effect to talk about
    let idle = false;
    // hostile books: a Valhalla shield on the target blocks the book and is used up
    const blocked = (vi: number): boolean => {
      const v = this.heroes[vi];
      if (!v.shield) return false;
      v.shield = false;
      this.bookFx.push({ kind: 'blocked', hero: vi, book: bk, t });
      this.burst(v.body.x, v.body.y, '#ffd166', 30, 520, 6);
      this.emit('break', 0.7, 3);
      blockedBy.push(vi);
      return true;
    };
    switch (bk.id) {
      case 'twins': {
        if (!next) {
          idle = true;
          break;
        }
        const L = next.lanes.length;
        const own = this.bookRng.int(0, L);
        const cl = (own + 1 + this.bookRng.int(0, L - 1)) % L;
        const side = b.x < (this.x0 + this.x1) / 2 ? 1 : -1;
        const x = Math.max(this.x0 + this.r + 12, Math.min(this.x1 - this.r - 12, b.x + side * this.r * 2.4));
        const cb = this.spawnObject(this.p.objectType, this.r, x, b.y, {
          color: h.comp.color,
          team: h.comp.index,
          force: true,
          restitution: b.restitution,
          friction: b.friction,
          vx: b.vx,
          vy: b.vy,
        });
        if (!cb) {
          outcome = 'nothing';
          break;
        }
        // the copy never collides with racers (and so never with its owner)
        cb.category = RACER_CAT;
        cb.mask = 0xffff & ~RACER_CAT;
        this.clones.push({ owner: hi, body: cb, fork: next.index, t0: t, removeAt: -1 });
        if (this.ghosts.has(b)) this.ghost(cb);
        this.guides.set(b, { fork: next.index, lane: own });
        this.guides.set(cb, { fork: next.index, lane: cl });
        say = `${name} SPLITS IN TWO!`;
        sub = 'two balls, two skills at the next fork';
        break;
      }
      case 'theft': {
        // the closest rival that holds a skill the thief does not have yet
        let best = -1;
        let bd = Infinity;
        for (const [i, v] of this.heroes.entries()) {
          if (i === hi || !v.inv.some((q) => !h.held.has(q.id))) continue;
          const d = Math.hypot(v.body.x - b.x, v.body.y - b.y);
          if (d < bd) {
            bd = d;
            best = i;
          }
        }
        if (best < 0) {
          outcome = 'nothing';
          sub = 'nobody has a skill to steal';
          break;
        }
        target = best;
        say = `${name} TRIES TO STEAL FROM ${vname(best)}!`;
        if (blocked(best)) {
          outcome = 'blocked';
          sub = `Valhalla's shield protects ${this.heroes[best].comp.name}`;
          break;
        }
        const v = this.heroes[best];
        let k = v.inv.length - 1;
        while (k >= 0 && h.held.has(v.inv[k].id)) k--;
        const q = v.inv.splice(k, 1)[0];
        v.held = new Set(v.inv.map((x) => x.id));
        v.comp.progress = v.inv.length / 10;
        h.inv.push({ id: q.id, t });
        h.held.add(q.id);
        h.comp.progress = h.inv.length / 10;
        const sk = skill(q.id);
        this.bookFx.push({ kind: 'steal', hero: hi, book: bk, t, from: best, skill: sk });
        this.emit('chain', 0.7, 2);
        say = `${name} STEALS FROM ${vname(best)}!`;
        sub = `${sk.name} changes hands`;
        break;
      }
      case 'wings': {
        if (!next) {
          idle = true;
          break;
        }
        this.fly(b, (this.x0 + this.x1) / 2, next.topY - this.r - 30, 1.3, 160);
        say = `${name} TAKES FLIGHT!`;
        sub = 'straight to the next fork';
        break;
      }
      case 'doom': {
        const lead = racing.sort((x, y) => this.raceMetric(y) - this.raceMetric(x))[0];
        if (lead === undefined) {
          outcome = 'nothing';
          break;
        }
        target = lead;
        say = `DOOM FALLS ON ${vname(lead)}!`;
        if (blocked(lead)) {
          outcome = 'blocked';
          sub = `Valhalla's shield protects ${this.heroes[lead].comp.name}`;
          break;
        }
        this.heroes[lead].doomUntil = t + 3;
        this.emit('break', 0.8, 1);
        sub = `${this.heroes[lead].comp.name} is cursed: heavy for 3 s`;
        break;
      }
      case 'valhalla': {
        h.shield = true;
        h.hasteUntil = Math.max(h.hasteUntil, t + 2);
        say = `VALHALLA BLESSES ${name}!`;
        sub = 'shielded from the next curse';
        break;
      }
      case 'fortune': {
        if (!next) {
          idle = true;
          break;
        }
        let lane = 0;
        next.lanes.forEach((ln, i) => {
          if (RARITY_RANK[ln.skill.rarity] > RARITY_RANK[next.lanes[lane].skill.rarity]) lane = i;
        });
        this.guides.set(b, { fork: next.index, lane });
        say = `FORTUNE SMILES ON ${name}!`;
        sub = `guided to ${next.lanes[lane].skill.name}`;
        break;
      }
      case 'haste': {
        h.hasteUntil = Math.max(h.hasteUntil, t + 4);
        say = `${name} GETS HASTE!`;
        sub = 'speed surge for 4 s';
        break;
      }
      case 'time': {
        let hit = 0;
        for (const i of racing) {
          if (blocked(i)) continue;
          this.heroes[i].slowUntil = Math.max(this.heroes[i].slowUntil, t + 2.5);
          hit++;
        }
        if (!hit) outcome = racing.length ? 'blocked' : 'nothing';
        say = `${name} SLOWS TIME!`;
        sub = hit ? 'every rival slowed for 2.5 s' : 'no rival is affected';
        break;
      }
      case 'swap': {
        const mine = this.raceMetric(hi);
        const ahead = racing.filter((i) => this.raceMetric(i) > mine).sort((x, y) => this.raceMetric(x) - this.raceMetric(y))[0];
        if (ahead === undefined) {
          // already in front: the book turns into a burst of speed
          h.hasteUntil = Math.max(h.hasteUntil, t + 3);
          outcome = 'haste';
          sub = 'nobody ahead: a burst of speed instead';
          break;
        }
        target = ahead;
        say = `${name} SWAPS WITH ${vname(ahead)}!`;
        if (blocked(ahead)) {
          outcome = 'blocked';
          sub = `Valhalla's shield protects ${this.heroes[ahead].comp.name}`;
          break;
        }
        const o = this.heroes[ahead];
        const a = o.body;
        this.burst(b.x, b.y, bk.color, 20, 420, 5);
        this.burst(a.x, a.y, bk.color, 20, 420, 5);
        [b.x, a.x] = [a.x, b.x];
        [b.y, a.y] = [a.y, b.y];
        [b.vx, a.vx] = [a.vx, b.vx];
        [b.vy, a.vy] = [a.vy, b.vy];
        h.best = b.y;
        o.best = a.y;
        h.bestAt = o.bestAt = t;
        sub = `${h.comp.name} and ${o.comp.name} trade places`;
        break;
      }
      case 'chaos': {
        let hit = 0;
        for (const i of racing) {
          if (blocked(i)) continue;
          const v = this.heroes[i].body;
          v.vx += (this.bookRng.next() < 0.5 ? -1 : 1) * (350 + 250 * this.bookRng.next());
          v.vy -= 350;
          this.burst(v.x, v.y, bk.color, 16, 380, 5);
          hit++;
        }
        if (!hit) outcome = racing.length ? 'blocked' : 'nothing';
        say = `CHAOS FROM ${name}!`;
        sub = hit ? 'every rival is blasted' : 'no rival is affected';
        break;
      }
    }
    this.bookLog.push({ hero: hi, book: bk.id, t, target, outcome });
    const talkOutcome: BookOutcome = idle || outcome === 'nothing' ? 'nothing' : outcome === 'haste' ? 'boost' : outcome === 'blocked' ? 'blocked' : 'done';
    this.sayBook(hi, bk.id, target, talkOutcome, blockedBy);
    this.entEvent({ type: 'milestone', comps: [hi], intensity: 0.8, importance: 6, x: b.x, y: b.y, label: `say:${say}|${sub}` });
  }

  /** when somebody comments on the start */
  protected goTalkAt = GO_TIME + 1.3;

  protected afterStep(): void {
    const t = this.time;
    // dialogue: the next queued conversation; everything but finish-line talk stops when the results start
    if (!this.talkClosed && this.ceremonyStart >= 0 && t >= this.ceremonyStart) {
      this.talkClosed = true;
      this.talk.close(t);
    }
    this.talk.update(t);
    if (!this.goSaid && t >= this.goTalkAt) {
      this.goSaid = true;
      this.trySay(this.dialogRng.int(0, this.heroes.length), 'go', 0.9);
    }
    // zone entries (the leading ball)
    if (this.started && this.ceremonyStart < 0) {
      const lead = Math.max(...this.heroes.map((h) => h.body.y));
      while (this.zoneSeen < this.zoneStarts.length && lead >= this.zoneStarts[this.zoneSeen].y) {
        const z = this.zoneStarts[this.zoneSeen];
        this.zoneSeen++;
        this.emit('checkpoint', 0.7, this.zoneSeen);
        this.entEvent({ type: 'milestone', intensity: 0.6, importance: 6, label: `say:${ZONE_LABEL[z.zone]}|${ZONE_SUB[z.zone]}` });
      }
      if (!this.finalStretch && lead >= this.lastForkY) {
        this.finalStretch = true;
        this.emit('checkpoint', 0.8, 6);
        if (!this.plainRace()) this.entEvent({ type: 'milestone', intensity: 0.7, importance: 6, label: 'say:FINAL STRETCH!|next stop: the arena' });
      }
      this.updatePreviews(t);
      this.updateDialogs(t);
      this.updateCamera();
      // stragglers: the safety fallback (counted and rejected by the preflight)
      if (this.arrivedCount < this.heroes.length && t > this.gameplayEnd + this.stragglerLimit()) {
        for (const [i, h] of this.heroes.entries()) {
          if (h.arrived >= 0 || !this.races(i)) continue;
          this.forcedArrivals++;
          h.body.x = (this.x0 + this.x1) / 2;
          h.body.y = this.arenaY + 200;
          h.body.vx = h.body.vy = 0;
          this.arrive(h);
        }
      }
      const wait = this.homeAfter();
      if (
        wait > 0 &&
        this.firstFinish >= 0 &&
        t - this.heroes[this.firstFinish].arrived > wait &&
        this.heroes.every((h, i) => h.arrived >= 0 || !this.races(i) || h.body.y > this.lastForkY)
      )
        for (const [i, h] of this.heroes.entries()) if (h.arrived < 0 && this.races(i)) this.arrive(h);
      // whoever only watched comes last, quietly
      if (this.racers() && this.heroes.every((h, i) => h.arrived >= 0 || !this.races(i)))
        for (const h of this.heroes)
          if (h.arrived < 0) {
            h.arrived = t + 0.01;
            this.arrivedCount++;
          }
      if (this.arrivedCount === this.heroes.length && this.ceremonyStart < 0)
        this.beginCeremony(wait > 0 ? Math.max(t + 0.3, this.heroes[this.firstFinish].arrived + 0.8) : t + 0.9);
    } else if (this.ceremonyStart >= 0) {
      this.camTargetY = this.arenaY + 260 - this.height * 0.08;
    }
    // book visuals older than 2 s are dropped (simulation side, so drawing stays a pure read)
    if (this.stepIndex % 60 === 0 && this.bookFx.length) this.bookFx = this.bookFx.filter((fx) => t - fx.t < 2);
    // ceremony cues
    while (this.cueIdx < this.cues.length && this.cues[this.cueIdx].t <= t) this.cues[this.cueIdx++].fn();
    // the result is declared the moment the champion is revealed (the result banner / engagement line follow at once)
    if (this.ceremonyEnd >= 0 && !this.resultCalled && t >= this.ceremonyEnd) {
      this.resultCalled = true;
      const champs = this.champion.map((i) => this.heroes[i].comp);
      const top = this.calc.find((c) => c.ci === this.champion[0])!;
      const summary = `${top.final.toLocaleString('en-US')} power${this.mvp ? ` · MVP ${this.mvp.skill.name}` : ''}`;
      if (champs.length === 1) this.finish(champs[0], summary);
      else this.finish(champs.map((c) => c.name).join(' & '), `tie at ${summary}`, champs[0].color);
    }
    // celebration particles
    if (this.ceremonyEnd >= 0 && t >= this.ceremonyEnd && t < this.ceremonyEnd + this.celebSeconds && this.stepIndex % 30 === 0) {
      const c = this.heroes[this.champion[0]].comp.color;
      const x = this.camX + (this.fxRng.next() - 0.5) * this.width * 0.8;
      const y = this.camY + (this.fxRng.next() - 0.6) * this.height * 0.6;
      this.burst(x, y, this.fxRng.next() < 0.5 ? c : '#ffd84d', 22, 560, 6);
    }
  }

  /** where the schedule wants the field at time t (course y) */
  scheduleY(t: number): number {
    const T = this.paceT;
    const Y = this.paceY;
    if (t <= T[0]) return Y[0];
    for (let i = 1; i < T.length; i++) {
      if (t <= T[i]) return Y[i - 1] + ((Y[i] - Y[i - 1]) * (t - T[i - 1])) / Math.max(1e-6, T[i] - T[i - 1]);
    }
    return this.arenaY + 150;
  }

  private updateCamera(): void {
    const act = this.heroes.filter((h) => h.arrived < 0);
    const ys = (act.length ? act : this.heroes).map((h) => h.body.y);
    const lo = Math.min(...ys);
    const hi = Math.max(...ys);
    const H = this.height;
    // frame the field; when it is spread out, keep the leader in view
    let y = (lo + hi) / 2 + H * 0.05;
    y = Math.min(y, lo + H * 0.33);
    y = Math.max(y, hi - H * 0.36);
    if (this.plainRace()) {
      // two balls and one question: whoever leads is never at the edge, however fast it falls
      const lead = this.heroes.reduce((a, h) => (h.arrived < 0 && h.body.y > a.body.y ? h : a), this.heroes.find((h) => h.body.y === hi) ?? this.heroes[0]);
      y = Math.max((lo + hi) / 2, hi - H * 0.16) + Math.max(0, lead.body.vy) * 0.22;
    }
    this.camTargetY = Math.min(Math.max(y, this.startY + H * 0.3), this.floorY - H * 0.42);
    this.camTargetX = this.width / 2;
  }

  protected onContact(m: Manifold): void {
    const a = m.a;
    const b = m.b;
    const ball = a.team >= 0 ? a : b.team >= 0 ? b : null;
    const other = ball === a ? b : a;
    if (!ball) return;
    if (other.kind === 'spinner') {
      // the paddle decides the route: a whack per ball and fork
      const last = this.spinHit.get(ball.id) ?? -10;
      if (this.time - last > 1.5) {
        this.spinHit.set(ball.id, this.time);
        this.emit('press', 0.55, 2);
        this.entEvent({ type: 'milestone', comps: [ball.team], intensity: 0.4, importance: 2, x: ball.x, y: ball.y, label: 'route' });
      }
      return;
    }
    if (other.kind === 'peg') {
      // soft chimes through the peg fields
      const key = ball.id + 0.5;
      const last = this.spinHit.get(key) ?? -10;
      if (this.time - last > 0.5) {
        this.spinHit.set(key, this.time);
        this.emit('score', 0.22, 10 + (this.noteCounter++ % 5));
      }
      return;
    }
    if (other.kind !== 'bumper') return;
    kick(ball, other, 520);
    this.emit('score', 0.45, 3);
    this.burst(ball.x, ball.y, '#ff8fd8', 8, 260, 4);
  }

  protected onSensorEnter(s: Body, o: Body): void {
    if (o.team < 0) return;
    const clone = this.clones.find((c) => c.body === o);
    if (clone) {
      // a Twins copy collects one skill for its owner at its fork, then vanishes
      if (s.kind === 'skill' && clone.removeAt < 0 && s.tag === clone.fork && this.ceremonyStart < 0) {
        const lane = this.forks[s.tag].lanes[Number(s.data?.lane ?? 0)];
        this.collect(clone.owner, lane.skill, s.x, s.y);
        clone.removeAt = this.time + 0.15;
      }
      return;
    }
    const hi = this.heroes.findIndex((h) => h.body === o);
    if (hi < 0) return;
    const h = this.heroes[hi];
    if ((s.kind === 'freefall' || s.kind === 'theme') && this.ceremonyStart < 0 && h.arrived < 0) {
      const sp = this.specials[s.tag];
      if (!sp || sp.used >= 0) return;
      // one free fall at a time
      if (sp.kind === 'freefall') {
        if (this.ghosts.size || this.time < this.freeFallUntil) return;
        this.startFreeFall(hi, sp);
      } else this.changeTheme(hi, sp);
      return;
    }
    if (s.kind === 'book' && this.ceremonyStart < 0 && h.arrived < 0) {
      // a book is taken once: the first ball reads it and it disappears for everyone after
      const spot = this.bookSpots[s.tag];
      if (spot.takenBy >= 0 || h.books.has(s.tag)) return;
      spot.takenBy = hi;
      spot.takenAt = this.time;
      h.books.add(s.tag);
      this.readBook(hi, spot);
      return;
    }
    if ((s.kind === 'skill' || s.kind === 'bonus') && this.plainRace()) return;
    if (s.kind === 'skill' && this.ceremonyStart < 0) {
      if (h.forks.has(s.tag)) return;
      const f = this.forks[s.tag];
      const lane = f.lanes[Number(s.data?.lane ?? 0)];
      h.forks.add(s.tag);
      this.collect(hi, lane.skill, s.x, s.y);
    } else if (s.kind === 'bonus' && this.ceremonyStart < 0) {
      if (h.bonuses.has(s.tag)) return;
      h.bonuses.add(s.tag);
      this.collect(hi, this.bonuses[s.tag].skill, s.x, s.y, true);
    } else if (s.kind === 'arrive' && h.arrived < 0) this.arrive(h);
  }

  protected onSensorStay(s: Body, o: Body): void {
    if (s.kind !== 'boost' || o.team < 0) return;
    const dir = Number(s.data?.dir ?? 1);
    if (o.vx * dir < 520) o.vx += dir * 40;
    if (this.stepIndex % 24 === 0) this.emit('checkpoint', 0.35, 7);
  }

  private collect(hi: number, s: Skill, x: number, y: number, bonus = false): void {
    const h = this.heroes[hi];
    const before = calculate(this.powerIds(hi), this.p.startPower).final;
    h.inv.push({ id: s.id, t: this.time });
    h.held.add(s.id);
    const delta = calculate(this.powerIds(hi), this.p.startPower).final - before;
    h.comp.progress = h.inv.length / 10;
    const rank = RARITY_RANK[s.rarity];
    const big = rank >= 3;
    this.popups.push({ hero: hi, skill: s, t: this.time, big, delta });
    // rarity-specific sound and effect (normal pickups never stop the action)
    const snd = (['score', 'checkpoint', 'multiply', 'evolve', 'evolve'] as const)[rank];
    this.emit(snd, 0.5 + rank * 0.12, rank * 2 + hi);
    this.burst(x, y, RARITY_COLOR[s.rarity], 10 + rank * 8, 260 + rank * 90, 4 + rank);
    if (s.rarity === 'legendary') this.trySay(hi, 'legendary', 0.45);
    else if (isCurse(s)) this.trySay(hi, 'curse', 0.5);
    if (big) {
      this.burst(x, y, '#ffffff', 16, 520, 4);
      if (s.rarity === 'mythical') {
        this.emit('win', 0.6, 2);
        this.trySay(hi, 'mythical', 0.8);
      }
      this.entEvent({
        type: 'milestone',
        comps: [hi],
        intensity: 0.9,
        importance: s.rarity === 'mythical' ? 8 : 7,
        x,
        y,
        label: `say:${h.comp.name.toUpperCase()} GETS ${s.name.toUpperCase()}!|${RARITY_LABEL[s.rarity].toLowerCase()} ${opText(s.op)}`,
      });
    } else this.entEvent({ type: 'milestone', comps: [hi], intensity: 0.4 + rank * 0.15, importance: 2 + rank, x, y, label: bonus ? 'bonus-skill' : `skill-${s.rarity}` });
  }

  private arrive(h: Hero): void {
    h.arrived = this.time;
    this.arrivedCount++;
    this.emit('checkpoint', 0.6, 9);
    this.burst(h.body.x, h.body.y, h.comp.color, 18, 380, 5);
    if (this.arrivedCount === 1) {
      this.firstFinish = this.heroes.indexOf(h);
      this.emit('win', 0.6, 3);
      this.burst(h.body.x, h.body.y, '#ffd84d', 30, 560, 6);
      this.entEvent({
        type: 'milestone',
        comps: [this.firstFinish],
        intensity: 0.9,
        importance: 7,
        x: h.body.x,
        y: h.body.y,
        label: this.firstHomeLabel(this.firstFinish),
      });
      this.trySay(this.firstFinish, 'first', 0.85);
    }
    if (this.arrivedCount === this.heroes.length && !this.plainRace()) {
      this.entEvent({ type: 'milestone', intensity: 0.8, importance: 7, label: 'say:CALCULATION TIME!|who has the most power?' });
    }
  }

  /** potential combo / conflict previews for balls approaching a fork with a legendary or mythical lane */
  private updatePreviews(t: number): void {
    for (const [hi, h] of this.heroes.entries()) {
      if (h.arrived >= 0) continue;
      const f = this.forks.find((ff) => !h.forks.has(ff.index) && h.body.y < ff.topY && h.body.y > ff.topY - this.height * 0.4);
      if (!f) continue;
      for (const lane of f.lanes) {
        if (RARITY_RANK[lane.skill.rarity] < 3) continue;
        const pot = potential(lane.skill, h.held);
        if (!pot) continue;
        const key = `${hi}|${f.index}|${lane.skill.id}`;
        if (this.previewShown.has(key) || this.lastPreviewEnd - t > 1) continue;
        this.previewShown.add(key);
        const at = Math.max(t, this.lastPreviewEnd, this.lastSay + 1.7);
        this.previews.push({ hero: hi, fork: f.index, skill: lane.skill, partner: pot.partner, kind: pot.kind, op: pot.op, t: at });
        this.lastPreviewEnd = at + 2.6;
        this.emit('cue', 0.5, pot.kind === 'combo' ? 3 : 1);
        this.entEvent({ type: 'milestone', comps: [hi], intensity: 0.6, importance: 4, label: `preview-${pot.kind}` });
      }
    }
  }

  entEvent(e: Parameters<RigidSimulation<'power-quest'>['entEvent']>[0]): void {
    if (e.label?.startsWith('say:')) this.lastSay = this.time;
    super.entEvent(e);
  }

  // ---- ceremony ----------------------------------------------------------------------------------------------
  private beginCeremony(at: number): void {
    this.ceremonyStart = at;
    for (const c of this.competitors) c.progress = 0;
    for (const c of this.clones) if (c.body.alive) this.removeObject(c.body);
    this.clones = [];
    for (const b of this.ghosts) if (b.alive && !this.flights.has(b)) b.mask = this.normalMask(b);
    this.ghosts.clear();
    const order = this.calcOrder;
    const results = order.map((ci) => ({ ci, ...calculate(this.powerIds(ci), this.p.startPower) }));
    this.ceremonyEnd = this.planCeremony(results, at);
    // champion (authoritative final power; ties are shared) and its MVP skill
    const best = Math.max(...this.calc.map((c) => c.final));
    this.champion = this.calc.filter((c) => c.final === best).map((c) => c.ci);
    this.mvp = mvpSkill(this.powerIds(this.champion[0]), this.p.startPower);
    this.scheduleCues();
  }

  /**
   * Lays out the calculation from `at` (sets `calc`) and returns when it ends (the champion reveal). The scores are
   * the `calculate` results passed in; only their timing is decided here: one competitor after another.
   */
  protected planCeremony(results: Array<{ ci: number; steps: CalcStep[]; final: number }>, at: number): number {
    // timing adapted to the actual skills: simple 0.8–1 s, important 1.5–2 s
    const fixed = results.length * (T_HEAD + T_FINAL + T_INSERT);
    const skillT = results.reduce((a, r) => a + r.steps.reduce((x, st) => x + (isImportant(st) ? T_IMPORTANT : T_SIMPLE), 0), 0);
    const avail = this.endSim - this.celebSeconds - at;
    let f = skillT > 0 ? (avail - fixed) / skillT : 1;
    f = Math.max(0.89, Math.min(1.25, f));
    let g = (avail - skillT * f) / fixed;
    g = Math.max(0.8, Math.min(1.9, g));
    this.revealScale = f;
    this.fixedScale = g;
    let t = at;
    this.calc = results.map((r) => {
      const t0 = t;
      const headEnd = t0 + T_HEAD * g;
      t = headEnd;
      const stepAt: number[] = [];
      const stepDur: number[] = [];
      for (const st of r.steps) {
        const d = (isImportant(st) ? T_IMPORTANT : T_SIMPLE) * f;
        stepAt.push(t);
        stepDur.push(d);
        t += d;
      }
      const finalAt = t;
      t += T_FINAL * g;
      const insertAt = t;
      t += T_INSERT * g;
      return { ci: r.ci, steps: r.steps, final: r.final, t0, headEnd, stepAt, stepDur, finalAt, insertAt, end: t };
    });
    return t;
  }

  protected scheduleCues(): void {
    const cues: Cue[] = [];
    cues.push({ t: this.ceremonyStart, fn: () => this.emit('cue', 0.7, 5) });
    let leader: number[] = [];
    let leaderPower = -1;
    for (const c of this.calc) {
      const h = this.heroes[c.ci];
      cues.push({
        t: c.t0,
        fn: () => {
          this.emit('press', 0.6, c.ci);
          this.entEvent({ type: 'milestone', comps: [c.ci], intensity: 0.5, importance: 3, label: 'calc-start' });
        },
      });
      c.steps.forEach((st, k) => {
        cues.push({
          t: c.stepAt[k] + 0.35 * Math.min(1, c.stepDur[k]),
          fn: () => {
            const rank = RARITY_RANK[st.skill.rarity];
            if (st.activation === 'combo') this.emit('chain', 0.9, 4);
            else if (st.activation === 'conflict') this.emit('break', 0.8, 2);
            else this.emit((['score', 'score', 'checkpoint', 'evolve', 'evolve'] as const)[rank], 0.5 + rank * 0.1, k + rank * 3);
            // combos / conflicts are highlighted on the card row itself (an announcement would cover the card)
            this.entEvent({
              type: 'milestone',
              comps: [c.ci],
              intensity: st.activation === 'normal' ? 0.4 : 0.9,
              importance: st.activation === 'normal' ? 2 : 5,
              label: `calc-${st.activation}`,
            });
            if (st.activation !== 'normal') this.burst(this.camX, this.camY, st.activation === 'combo' ? '#ffd84d' : '#c77dff', 30, 600, 6);
          },
        });
      });
      cues.push({
        t: c.finalAt,
        fn: () => {
          this.emit('checkpoint', 0.9, 8);
          h.comp.score = c.final;
        },
      });
      cues.push({
        t: c.insertAt,
        fn: () => {
          const prev = leader;
          if (c.final > leaderPower) {
            leader = [c.ci];
            leaderPower = c.final;
          } else if (c.final === leaderPower) leader = [...leader, c.ci];
          this.emit('multiply', 0.7, c.ci);
          if (prev.length && !prev.includes(leader[0]) && leader.length === 1) {
            this.emit('cue', 0.9, 5);
            this.entEvent({
              type: 'milestone',
              comps: [c.ci],
              intensity: 1,
              importance: 8,
              label: `say:NEW LEADER: ${h.comp.name.toUpperCase()}!|${c.final.toLocaleString('en-US')} power`,
            });
          } else if (prev.length && leader.length > 1 && leader.includes(c.ci)) {
            this.entEvent({ type: 'milestone', comps: [c.ci], intensity: 1, importance: 8, label: `say:TIED FOR THE LEAD!|${c.final.toLocaleString('en-US')} power each` });
          } else this.entEvent({ type: 'milestone', comps: [c.ci], intensity: 0.5, importance: 3, label: 'calc-insert' });
        },
      });
    }
    cues.push({
      t: this.ceremonyEnd,
      fn: () => {
        this.emit('win', 1, 1);
        if (this.mvp) this.emit('evolve', 0.8, 9);
      },
    });
    cues.sort((a, b) => a.t - b.t);
    this.cues = cues;
    this.cueIdx = 0;
  }

  /** leaderboard at time t: inserted competitors by power (ties share a rank), then the rest */
  private boardAt(t: number): Array<{ ci: number; rank: number; power: number | null }> {
    const done = this.calc.filter((c) => t >= c.insertAt).sort((a, b) => b.final - a.final || this.calcOrder.indexOf(a.ci) - this.calcOrder.indexOf(b.ci));
    const out: Array<{ ci: number; rank: number; power: number | null }> = [];
    done.forEach((c, i) => {
      const rank = i > 0 && c.final === done[i - 1].final ? out[i - 1].rank : i + 1;
      out.push({ ci: c.ci, rank, power: c.final });
    });
    for (const ci of this.calcOrder) if (!done.some((c) => c.ci === ci)) out.push({ ci, rank: 0, power: null });
    return out;
  }

  // ---- reporting ---------------------------------------------------------------------------------------------
  protected counter() {
    return { label: 'Skills', value: this.heroes.reduce((a, h) => a + h.inv.length, 0) };
  }

  protected competitorValue(c: Competitor): string {
    const h = this.heroes[c.index];
    return h ? `${h.inv.length} skills` : '';
  }

  hud(): HudData | null {
    // the pick-one opening reads the competitors from here; afterwards the template draws its own panels
    if (this.time < 0.01) return super.hud();
    return { board: { mode: 'leader', entries: [] } };
  }

  /** per-competitor collections (for tests and the preflight) */
  collections(): Array<{ name: string; skills: string[] }> {
    return this.heroes.map((h) => ({ name: h.comp.name, skills: h.inv.map((q) => q.id) }));
  }

  // ---- drawing -----------------------------------------------------------------------------------------------
  protected drawEnvironment(ctx: CanvasRenderingContext2D, assets: RenderAssets): void {
    const t = this.time;
    this.drawThemeBackground(ctx, t);
    this.drawBackdrop(ctx);
    // zone backdrops
    const zs = this.zoneStarts;
    for (let i = 0; i < zs.length; i++) {
      const y0 = zs[i].y;
      const y1 = i + 1 < zs.length ? zs[i + 1].y : this.arenaY;
      ctx.fillStyle = withAlpha(ZONE_TINT[zs[i].zone], 0.05);
      ctx.fillRect(this.x0 - 30, y0, this.trackW + 60, y1 - y0);
      ctx.fillStyle = withAlpha(ZONE_TINT[zs[i].zone], 0.85);
      ctx.font = 'bold 30px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (this.plainTrack) continue;
      ctx.fillText(ZONE_LABEL[zs[i].zone], (this.x0 + this.x1) / 2, y0 + 4);
      ctx.fillRect(this.x0, y0 + 26, this.trackW, 3);
    }
    // the arrows point the way the pad pushes (down the ramp): the pad's angle already follows the slope,
    // so it is only flipped when it faces against the push direction
    for (const b of this.boosts) {
      const dir = Number(b.data?.dir ?? 1);
      drawZone(ctx, b, '#7cf5ff', 'boost', t, Math.cos(b.angle) * dir >= 0 ? b.angle : b.angle + Math.PI);
    }
    // arena
    const cx = (this.x0 + this.x1) / 2;
    const ay = this.arenaY;
    ctx.fillStyle = 'rgba(255,216,77,0.07)';
    ctx.fillRect(this.x0, ay + 60, this.trackW, this.floorY - ay - 60);
    ctx.fillStyle = '#ffd84d';
    ctx.font = 'bold 40px Arial, sans-serif';
    ctx.textAlign = 'center';
    if (this.plainRace()) {
      // a finish line nobody has to be told about
      const q = this.trackW / 16;
      for (let row = 0; row < 3; row++)
        for (let i = 0; i < 16; i++) {
          ctx.fillStyle = (i + row) % 2 ? '#ffffff' : '#14101f';
          ctx.fillRect(this.x0 + i * q, ay + 62 + row * 34, q, 34);
        }
      ctx.fillStyle = '#ffd84d';
      ctx.font = '900 84px Arial, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText('FINISH', cx, ay + 8);
    } else ctx.fillText('ARENA', cx, ay + 20);
    this.drawTrack(ctx, t);
    // skill orbs with names
    const glow = 0.5 + 0.5 * Math.sin(t * 4);
    for (const f of this.plainRace() ? [] : this.forks) {
      for (const lane of f.lanes) {
        const s = lane.skill;
        const big = RARITY_RANK[s.rarity] >= 3;
        drawSkillIcon(ctx, s, lane.cx, f.orbY, this.r * 2.7 + 26, big ? glow : 0.3);
        const laneW = this.trackW / f.lanes.length;
        const fs = this.plainTrack ? 52 : Math.min(30, Math.max(20, laneW / 9));
        ctx.font = `bold ${fs}px Arial, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const ly = f.mouthY - 2;
        const nm = s.name;
        const op = opText(s.op);
        ctx.lineWidth = 5;
        ctx.strokeStyle = 'rgba(0,0,0,0.75)';
        if (!this.plainTrack) {
          ctx.strokeText(nm, lane.cx, ly - fs * 1.05);
          ctx.fillStyle = RARITY_COLOR[s.rarity];
          ctx.fillText(nm, lane.cx, ly - fs * 1.05);
        }
        ctx.strokeText(op, lane.cx, ly - fs * 0.05);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(op, lane.cx, ly - fs * 0.05);
      }
    }
    // books at the lane exits
    for (const sp of this.bookSpots) {
      const sz = this.r * 2.4;
      // taken: a quick pop, then the spot is empty
      if (sp.takenBy >= 0) {
        const age = t - sp.takenAt;
        if (age >= 0 && age < 0.35) {
          const u = age / 0.35;
          ctx.save();
          ctx.globalAlpha = 1 - u;
          drawBookIcon(ctx, sp.book, sp.x, sp.y - u * 30, sz * (1 + u * 0.6), 1);
          ctx.restore();
        }
        continue;
      }
      drawBookIcon(ctx, sp.book, sp.x, sp.y + 4 * Math.sin(t * 3 + sp.fork), sz, glow);
      if (this.faceScale() > 1) continue;
      const laneW = this.trackW / this.forks[sp.fork].lanes.length;
      ctx.font = `bold ${Math.round(Math.min(22, Math.max(16, laneW / 13)))}px Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(0,0,0,0.8)';
      const ly = sp.y - sz * 0.5 - 16;
      ctx.strokeText(sp.book.name.toUpperCase(), sp.x, ly);
      ctx.fillStyle = sp.book.color;
      ctx.fillText(sp.book.name.toUpperCase(), sp.x, ly);
    }
    // Free Fall and theme orbs
    for (const sp of this.specials) {
      if (sp.used >= 0 && t - sp.used > 0.5) continue;
      const a = sp.used >= 0 ? 1 - (t - sp.used) / 0.5 : 1;
      this.drawSpecial(ctx, sp, t, a);
    }
    for (const bo of this.bonuses) {
      if (!bo.orb.alive || this.plainRace()) continue;
      drawSkillIcon(ctx, bo.skill, bo.x, bo.y, this.r * 3.2 + 10, glow);
      ctx.font = 'bold 22px Arial, sans-serif';
      ctx.fillStyle = '#ffd84d';
      ctx.textAlign = 'center';
      if (this.faceScale() === 1) ctx.fillText('BONUS', bo.x, bo.y - this.r * 1.9 - 14);
    }
    void assets;
  }

  /** theme background over the settings' one (cross-fades in 0.6 s) */
  private drawThemeBackground(ctx: CanvasRenderingContext2D, t: number): void {
    if (this.themeIdx < 0 || t < this.themeAt) return;
    const W = this.width;
    const H = this.height;
    // generous rect: the presentation camera may zoom out a little
    const x = this.camX - W;
    const y = this.camY - H;
    const paint = (idx: number, alpha: number) => {
      const th = THEMES[idx];
      const g = ctx.createLinearGradient(0, this.camY - H / 2, 0, this.camY + H / 2);
      g.addColorStop(0, th.top);
      g.addColorStop(1, th.bottom);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = g;
      ctx.fillRect(x, y, W * 2, H * 2);
      ctx.restore();
    };
    const u = Math.min(1, (t - this.themeAt) / 0.6);
    if (u < 1 && this.themePrev >= 0) paint(this.themePrev, 1);
    paint(this.themeIdx, u);
  }

  /** track colour of a body under the current theme (accent pieces keep their own colour) */
  private trackColor(b: Body, t: number): string {
    if (this.themeIdx < 0 || t < this.themeAt || b.color !== this.appearance.boundaryColor) return b.color;
    const u = (t - this.themeAt) / 0.6;
    if (u >= 0.5) return THEMES[this.themeIdx].wall;
    return this.themePrev >= 0 ? THEMES[this.themePrev].wall : b.color;
  }

  /** the track; during a Free Fall the switched-off geometry fades to a ghost of itself */
  private drawTrack(ctx: CanvasRenderingContext2D, t: number): void {
    const a = this.appearance;
    const glow = a.glow ? a.glowStrength : 0;
    let fall = 1;
    if (this.freeFallAt >= 0 && t >= this.freeFallAt) {
      if (t < this.freeFallUntil) {
        // fades out in 0.25 s; the last half second it flickers back
        fall = this.freeFallUntil - t < 0.5 ? (Math.sin(t * 40) > 0 ? 0.5 : 0.15) : 1 - 0.88 * Math.min(1, (t - this.freeFallAt) / 0.25);
      } else fall = Math.min(1, 0.12 + (t - this.freeFallUntil) / 0.4);
    }
    for (const b of this.world.bodies) {
      if (b.type === 'dynamic' || b.sensor || !b.alive) continue;
      if (b.kind === 'start-gate' && this.started) continue;
      const switched = (b.category & WORLD_CAT) !== 0;
      if (switched && fall < 0.999) {
        ctx.save();
        ctx.globalAlpha = fall;
        this.drawFixed(ctx, b, glow, this.trackColor(b, t));
        ctx.restore();
      } else this.drawFixed(ctx, b, glow, this.trackColor(b, t));
    }
  }

  private drawSpecial(ctx: CanvasRenderingContext2D, sp: Special, t: number, alpha: number): void {
    const R = this.r * 1.5;
    const pulse = 1 + 0.08 * Math.sin(t * 6 + sp.x);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(sp.x, sp.y);
    if (sp.kind === 'freefall') {
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.beginPath();
      ctx.arc(0, 0, R * 1.5 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#10142a';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, R * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // down arrows
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      const o = ((t * 30) % 12) - 6;
      for (const dy of [-R * 0.35, R * 0.15]) {
        ctx.beginPath();
        ctx.moveTo(-R * 0.45, dy + o - R * 0.2);
        ctx.lineTo(0, dy + o + R * 0.2);
        ctx.lineTo(R * 0.45, dy + o - R * 0.2);
        ctx.stroke();
      }
    } else {
      // a rainbow orb
      const g = ctx.createConicGradient ? ctx.createConicGradient(t * 2, 0, 0) : null;
      if (g) {
        ['#ff4d5e', '#ffd23f', '#3ddc84', '#3d8bff', '#c18cff', '#ff4d5e'].forEach((c, i) => g.addColorStop(i / 5, c));
        ctx.fillStyle = g;
      } else ctx.fillStyle = THEMES[Math.floor(t * 2) % THEMES.length].wall;
      ctx.beginPath();
      ctx.arc(0, 0, R * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.arc(-R * 0.3, -R * 0.3, R * 0.22, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.font = 'bold 22px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(0,0,0,0.8)';
    const label = sp.kind === 'freefall' ? 'FREE FALL' : 'NEW THEME';
    ctx.strokeText(label, 0, -R * 1.5 - 16);
    ctx.fillStyle = sp.kind === 'freefall' ? '#ffffff' : '#ffd84d';
    ctx.fillText(label, 0, -R * 1.5 - 16);
    ctx.restore();
  }

  /**
   * The speech bubble of the line being said (one at a time): above the speaker (below it when that would hide
   * under the top panel). A speaker off screen gets the bubble pinned to the screen edge with a small portrait.
   */
  protected drawDialogs(ctx: CanvasRenderingContext2D, t: number, view?: { z: number; left: number; top: number; font: number }): void {
    const d = this.talk.current(t);
    if (!d) return;
    const hi = this.cast.findIndex((c) => c.key === d.who);
    const h = this.heroes[hi];
    if (!h || !h.body.alive) return;
    // with a zoomed view the bubble is laid out in screen pixels around the ball's zoomed position: it keeps its
    // size and is never cut off by the edge of a close-up
    const b = view
      ? { x: (h.body.x + this.width / 2 - this.camX - view.left) * view.z, y: (h.body.y + this.height / 2 - this.camY - view.top) * view.z }
      : { x: h.body.x, y: h.body.y };
    const R = this.r * (view?.z ?? 1);
    const x0 = view ? 16 : this.x0;
    const x1 = view ? this.width - 16 : this.x1;
    const age = t - d.start;
    const left = d.end - t;
    ctx.save();
    const top = view ? 0 : this.camY - this.height / 2;
    const panel = this.cleanView ? 60 : this.landscape ? 110 : 140 + this.heroes.length * 70 + 40;
    const screenY = b.y - top;
    const off = screenY < panel - R || screenY > this.height - 40 || (!!view && (b.x < -R || b.x > this.width + R));
    // the hook's clean shot shows only who is in the picture
    if (off && this.cleanView) {
      ctx.restore();
      return;
    }
    const face = off ? 30 : 0;
    let fs = view?.font ?? 30;
    ctx.font = `bold ${fs}px Arial, sans-serif`;
    let tw = ctx.measureText(d.text).width;
    const maxW = x1 - x0 - 24 - face * 2;
    if (tw + 40 > maxW) {
      fs = Math.max(16, Math.floor((fs * (maxW - 40)) / tw));
      ctx.font = `bold ${fs}px Arial, sans-serif`;
      tw = ctx.measureText(d.text).width;
    }
    const bw = tw + 40 + face * 2;
    const bh = Math.max(fs + 26, face * 2 + 8);
    let cx: number;
    let cy: number;
    let above = true;
    if (off) {
      // pinned: under the top panel when the speaker is above the view, near the bottom when below it
      cy = screenY < panel ? top + panel + bh / 2 + 12 : top + this.height - bh / 2 - 60;
      cx = (x0 + x1) / 2;
    } else {
      above = screenY - (R * 1.8 + 44 + bh) > panel;
      cy = above ? b.y - R * 1.8 - 44 - bh / 2 : b.y + R + 30 + bh / 2;
      cx = Math.max(x0 + bw / 2 + 4, Math.min(x1 - bw / 2 - 4, b.x));
    }
    const k = easeOutBack(Math.min(1, age / 0.22));
    ctx.globalAlpha = Math.max(0, Math.min(1, left / 0.25));
    ctx.translate(cx, cy);
    ctx.scale(k, k);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = h.comp.color;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.roundRect(-bw / 2, -bh / 2, bw, bh, bh / 2);
    ctx.fill();
    ctx.stroke();
    if (!off) {
      // tail pointing at the speaker
      const tx = Math.max(-bw / 2 + 22, Math.min(bw / 2 - 22, b.x - cx));
      ctx.beginPath();
      if (above) {
        ctx.moveTo(tx - 12, bh / 2 - 3);
        ctx.lineTo(tx, bh / 2 + 18);
        ctx.lineTo(tx + 12, bh / 2 - 3);
      } else {
        ctx.moveTo(tx - 12, -bh / 2 + 3);
        ctx.lineTo(tx, -bh / 2 - 18);
        ctx.lineTo(tx + 12, -bh / 2 + 3);
      }
      ctx.fill();
      ctx.stroke();
      ctx.fillRect(tx - 10, above ? bh / 2 - 6 : -bh / 2, 20, 6);
    } else {
      // who is talking: a small portrait at the bubble's start
      drawCharacter(ctx, this.cast[hi], -bw / 2 + face + 4, 0, face - 4, { body: true, t, mood: d.mood, talk: 0.4 });
    }
    ctx.fillStyle = '#1a1033';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(d.text, off ? face : 0, 2);
    ctx.restore();
  }

  /** the face a hero shows right now: its line's mood, or how its race is going */
  protected moodNow(i: number, t: number): { mood?: Mood; talk: number } {
    const h = this.heroes[i];
    const d: ShownLine | null = this.talk.current(t);
    if (d && d.who === this.cast[i].key) return { mood: d.mood, talk: t - d.start < Math.min(1.4, d.end - d.start - 0.3) ? 0.3 + 0.35 * Math.abs(Math.sin(t * 20)) : 0 };
    if (h.doomUntil > t || h.slowUntil > t) return { mood: 'angry', talk: 0 };
    if (this.ghosts.has(h.body) || this.flights.has(h.body)) return { mood: 'shock', talk: 0 };
    if (h.hasteUntil > t) return { mood: 'happy', talk: 0 };
    return { talk: 0 };
  }

  protected drawForeground(ctx: CanvasRenderingContext2D): void {
    const t = this.time;
    // every ball is a character: face and costume, always upright
    for (const [i, h] of this.heroes.entries()) {
      const b = h.body;
      if (!b.alive) continue;
      const m = this.moodNow(i, t);
      drawCharacter(ctx, this.cast[i], b.x, b.y, this.r * this.faceScale(i), { t, mood: m.mood, talk: m.talk, lookX: Math.max(-1, Math.min(1, b.vx / 300)) });
    }
    for (const c of this.clones)
      if (c.body.alive)
        drawCharacter(ctx, this.cast[c.owner], c.body.x, c.body.y, this.r * this.faceScale(), { t, mood: 'happy', lookX: Math.max(-1, Math.min(1, c.body.vx / 300)) });
    // name tags (with the country flag) on the balls during the course
    if (this.ceremonyStart < 0 || t < this.ceremonyStart) {
      this.drawBookStatus(ctx, t);
      if (!this.cleanView)
        for (const [i, h] of this.heroes.entries()) {
          if (this.faceScale() > 1) continue;
          if (this.plainTrack && this.popups.some((p) => p.hero === i && t >= p.t && t - p.t < 1.4)) continue;
          const b = h.body;
          ctx.font = 'bold 24px Arial, sans-serif';
          const tw = ctx.measureText(h.comp.name).width;
          const ty = b.y - this.r * 1.8 - 8;
          const fx = b.x - tw / 2 - 4 - 13;
          drawFlag(ctx, this.cast[i].country, fx, ty - 11, 24);
          ctx.textAlign = 'left';
          ctx.textBaseline = 'bottom';
          ctx.lineWidth = 5;
          ctx.strokeStyle = 'rgba(0,0,0,0.7)';
          ctx.strokeText(h.comp.name, b.x - tw / 2 + 4, ty);
          ctx.fillStyle = h.comp.color;
          ctx.fillText(h.comp.name, b.x - tw / 2 + 4, ty);
        }
      // collection pop-ups next to the ball
      if (!this.cleanView)
        for (const pu of this.popups) {
          const age = t - pu.t;
          const dur = pu.big ? 2.2 : 1.4;
          if (age < 0 || age > dur) continue;
          const style = this.popupStyle(pu, t);
          if (style === 'none') continue;
          if (style === 'chip') this.drawPopupChip(ctx, pu, age, dur);
          else this.drawPopup(ctx, pu, age, dur);
        }
      if (!this.deferPanels) this.drawDialogs(ctx, t);
    }
    if (this.debugPhysics) this.drawPhysicsDebug(ctx);
    if (this.deferPanels) return;
    // screen-space panels (the template camera has no zoom: one world unit = one design pixel)
    ctx.save();
    ctx.translate(this.camX - this.width / 2, this.camY - this.height / 2);
    this.drawScreenPanels(ctx, t);
    ctx.restore();
  }

  /** a pickup as a full card, or as a small chip when something else is being read (a subclass decides) */
  protected popupStyle(_pu: Popup, _t: number): 'card' | 'chip' | 'none' {
    return 'card';
  }
  /** the part of the world a pickup card has to stay in (left, right) */
  protected popupSpan(): [number, number] {
    return [this.x0 - 20, this.x1 + 20];
  }
  /** the "possible combo" box before a fork */
  protected showPreviews = true;

  /** a subclass that zooms the world draws the screen panels itself, after the zoom (see drawScreenPanels) */
  protected deferPanels = false;
  /** a clean shot: no name tags, skill cards or panels (only the characters, the track and what they say) */
  protected cleanView = false;

  /** the screen-space panels in design pixels: race board and preview, the arena, the ending */
  protected drawScreenPanels(ctx: CanvasRenderingContext2D, t: number): void {
    if (this.ceremonyStart < 0 || t < this.ceremonyStart) {
      if (t > 0.05) {
        this.drawInventory(ctx, t);
        if (!(this.showPreviews && this.drawPreview(ctx, t)) && this.landscape) this.drawUpcoming(ctx);
      }
    } else if (this.ceremonyEnd < 0 || t < this.ceremonyEnd) this.drawCeremony(ctx, t);
    else this.drawCelebration(ctx, t);
  }

  /** book effects on the course: status rings, Twins copies, book reads, steals and Valhalla blocks */
  private drawBookStatus(ctx: CanvasRenderingContext2D, t: number): void {
    const ring = (x: number, y: number, r: number, color: string, width: number, dash: number[] = []) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    };
    for (const h of this.heroes) {
      if (h.arrived >= 0) continue;
      const b = h.body;
      const R = this.r;
      if (h.shield) ring(b.x, b.y, R * 1.6 + 2 * Math.sin(t * 5), 'rgba(255,209,102,0.95)', 5);
      if (h.doomUntil > t) {
        ring(b.x, b.y, R * 1.5 + 4 * Math.sin(t * 9), 'rgba(123,44,191,0.95)', 7);
        ctx.fillStyle = 'rgba(40,0,60,0.35)';
        ctx.beginPath();
        ctx.arc(b.x, b.y, R * 1.4, 0, Math.PI * 2);
        ctx.fill();
      } else if (h.slowUntil > t) ring(b.x, b.y, R * 1.45, 'rgba(144,224,239,0.9)', 5, [8, 8]);
      if (h.hasteUntil > t) {
        // speed streaks behind the ball
        const sp = Math.hypot(b.vx, b.vy) || 1;
        ctx.strokeStyle = 'rgba(76,201,240,0.8)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        for (let k = -1; k <= 1; k++) {
          const ox = (-b.vy / sp) * k * R * 0.6;
          const oy = (b.vx / sp) * k * R * 0.6;
          ctx.moveTo(b.x + ox - (b.vx / sp) * R * 1.2, b.y + oy - (b.vy / sp) * R * 1.2);
          ctx.lineTo(b.x + ox - (b.vx / sp) * R * 3, b.y + oy - (b.vy / sp) * R * 3);
        }
        ctx.stroke();
      }
      if (this.flights.has(b)) {
        // wings
        const flap = Math.sin(t * 18) * 0.4;
        ctx.fillStyle = 'rgba(240,248,255,0.95)';
        for (const sd of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(b.x + sd * R * 0.6, b.y);
          ctx.quadraticCurveTo(b.x + sd * R * 2.2, b.y - R * (1.6 + flap), b.x + sd * R * 2.6, b.y - R * 0.2);
          ctx.quadraticCurveTo(b.x + sd * R * 1.6, b.y + R * 0.2, b.x + sd * R * 0.6, b.y);
          ctx.fill();
        }
      }
    }
    // Twins copies
    for (const c of this.clones) {
      const b = c.body;
      if (!b.alive) continue;
      const col = this.heroes[c.owner].comp.color;
      ring(b.x, b.y, this.r * 1.35, withAlpha(col, 0.8), 4, [6, 6]);
      ctx.font = 'bold 24px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(0,0,0,0.7)';
      const label = `${this.heroes[c.owner].comp.name} 2×`;
      ctx.strokeText(label, b.x, b.y - this.r * 1.8 - 8);
      ctx.fillStyle = col;
      ctx.fillText(label, b.x, b.y - this.r * 1.8 - 8);
    }
    // one-off effects
    for (const fx of this.bookFx) {
      const age = t - fx.t;
      const h = this.heroes[fx.hero];
      if (fx.kind === 'read' && age >= 0 && age < 1.4) {
        const a = Math.min(1, (1.4 - age) / 0.3);
        ctx.save();
        ctx.globalAlpha = a;
        drawBookIcon(ctx, fx.book, h.body.x, h.body.y - this.r * 2.6 - age * 40, this.r * 2.2 * (1 + 0.3 * Math.max(0, 1 - age / 0.2)), 1);
        ctx.restore();
      } else if (fx.kind === 'steal' && fx.skill && fx.from !== undefined && age >= 0 && age < 0.9) {
        const v = this.heroes[fx.from].body;
        const u = easeOut(age / 0.9);
        const x = v.x + (h.body.x - v.x) * u;
        const y = v.y + (h.body.y - v.y) * u - Math.sin(Math.PI * u) * 120;
        drawSkillIcon(ctx, fx.skill, x, y, this.r * 2.4, 1);
      } else if (fx.kind === 'blocked' && age >= 0 && age < 0.9) {
        ring(h.body.x, h.body.y, this.r * (1.6 + age * 2.5), `rgba(255,209,102,${(1 - age / 0.9).toFixed(3)})`, 8);
      }
    }
  }

  private drawPopup(ctx: CanvasRenderingContext2D, pu: Popup, age: number, dur: number): void {
    const h = this.heroes[pu.hero];
    const b = h.body;
    const k = Math.min(1, age / 0.18);
    const a = Math.min(1, (dur - age) / 0.3);
    const scale = pu.big ? 1.35 : 1;
    const w = 300 * scale;
    const hh = 84 * scale;
    let x = b.x + (b.x < (this.x0 + this.x1) / 2 ? 1 : -1) * (w / 2 + this.r + 16);
    const [left, right] = this.popupSpan();
    x = Math.max(left + w / 2, Math.min(right - w / 2, x));
    const y = b.y - 60 - age * 26 - pu.hero * 6;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(x, y);
    ctx.scale(0.6 + 0.4 * k, 0.6 + 0.4 * k);
    const rc = RARITY_COLOR[pu.skill.rarity];
    ctx.fillStyle = 'rgba(10,8,24,0.88)';
    ctx.strokeStyle = h.comp.color;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.roundRect(-w / 2, -hh / 2, w, hh, 18);
    ctx.fill();
    ctx.stroke();
    drawSkillIcon(ctx, pu.skill, -w / 2 + hh / 2 + 4, 0, hh - 16, pu.big ? 1 : 0);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const tx = -w / 2 + hh + 6;
    ctx.font = `bold ${Math.round(26 * scale)}px Arial, sans-serif`;
    ctx.fillStyle = rc;
    fitText(ctx, pu.skill.name, tx, -hh * 0.18, w - hh - 16);
    ctx.font = `bold ${Math.round(26 * scale)}px Arial, sans-serif`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`${opText(pu.skill.op)} · ${RARITY_LABEL[pu.skill.rarity]}`, tx, hh * 0.22);
    ctx.restore();
  }

  /** a pickup in one glance: the icon and what it does, beside the ball */
  private drawPopupChip(ctx: CanvasRenderingContext2D, pu: Popup, age: number, dur: number): void {
    const h = this.heroes[pu.hero];
    const b = h.body;
    const k = 0.6 + 0.4 * Math.min(1, age / 0.18);
    const w = 132;
    const [left, right] = this.popupSpan();
    const side = b.x + this.r + 14 + w < right ? 1 : -1;
    ctx.save();
    ctx.globalAlpha = Math.min(1, (dur - age) / 0.3);
    ctx.translate(Math.max(left + w / 2, b.x + side * (w / 2 + this.r + 14)), b.y);
    ctx.scale(k, k);
    ctx.fillStyle = 'rgba(10,8,24,0.88)';
    ctx.strokeStyle = h.comp.color;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(-w / 2, -26, w, 52, 26);
    ctx.fill();
    ctx.stroke();
    drawSkillIcon(ctx, pu.skill, -w / 2 + 27, 0, 42);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 28px Arial, sans-serif';
    ctx.fillStyle = '#ffffff';
    // the number the board moves by, so the two always agree
    const text = this.plainTrack ? `${pu.delta < 0 ? '−' : '+'}${Math.abs(pu.delta)}` : opText(pu.skill.op);
    if (this.plainTrack) ctx.fillStyle = pu.delta < 0 ? '#ff8a8a' : '#8dffb0';
    fitText(ctx, text, -w / 2 + 54, 1, w - 64);
    ctx.restore();
  }

  /** collected-skill inventory: top strip (portrait) or left panel (landscape); power stays hidden (Mystery Power) */
  protected drawInventory(ctx: CanvasRenderingContext2D, t: number): void {
    const n = this.heroes.length;
    const land = this.landscape;
    const icon = land ? 46 : 52;
    const gap = icon + 8;
    const rowH = land ? 66 : 70;
    const w = land ? 540 : 1000;
    const x0 = land ? 30 : (this.width - w) / 2;
    const y0 = land ? 150 : 140;
    ctx.fillStyle = 'rgba(8,6,20,0.62)';
    ctx.beginPath();
    ctx.roundRect(x0, y0 - 12, w, n * rowH + 24, 20);
    ctx.fill();
    for (const [i, h] of this.heroes.entries()) {
      const y = y0 + i * rowH + rowH / 2;
      drawCharacter(ctx, this.cast[i], x0 + 34, y + 4, 17, { body: true, t });
      ctx.fillStyle = h.comp.color;
      ctx.font = `bold ${land ? 25 : 28}px Arial, sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(h.comp.name, x0 + 62, y);
      const ix = x0 + (land ? 150 : 170);
      h.inv.forEach((q, k) => {
        const age = t - q.t;
        const pop = age < 0.3 ? 1 + 0.4 * Math.sin((age / 0.3) * Math.PI) : 1;
        drawSkillIcon(ctx, skill(q.id), ix + k * gap + icon / 2, y, icon * pop);
      });
      ctx.textAlign = 'right';
      ctx.font = 'bold 26px Arial, sans-serif';
      ctx.fillStyle = '#ffd84d';
      if (this.p.mysteryPower) ctx.fillText('???', x0 + w - 18, y);
      else ctx.fillText(String(calculate(this.powerIds(i), this.p.startPower).final), x0 + w - 18, y);
    }
  }

  /** landscape: the skills of the next fork, so viewers can predict the routes and combos */
  private drawUpcoming(ctx: CanvasRenderingContext2D): void {
    const lead = this.heroes.filter((h) => h.arrived < 0).sort((a, b) => b.body.y - a.body.y)[0];
    if (!lead) return;
    const f = this.forks.find((ff) => !lead.forks.has(ff.index) && ff.bottomY > lead.body.y);
    if (!f) return;
    const w = 520;
    const x = this.width - 30 - w;
    const y = 300;
    const rowH = 96;
    ctx.fillStyle = 'rgba(8,6,20,0.7)';
    ctx.beginPath();
    ctx.roundRect(x, y, w, 70 + f.lanes.length * rowH, 20);
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 28px Arial, sans-serif';
    ctx.fillStyle = ZONE_TINT[f.zone];
    ctx.fillText(`NEXT FORK · ${ZONE_LABEL[f.zone]}`, x + 20, y + 36);
    f.lanes.forEach((lane, i) => {
      const yy = y + 70 + i * rowH + rowH / 2;
      drawSkillIcon(ctx, lane.skill, x + 60, yy, 72, RARITY_RANK[lane.skill.rarity] >= 3 ? 0.6 : 0);
      ctx.textAlign = 'left';
      ctx.font = 'bold 32px Arial, sans-serif';
      ctx.fillStyle = RARITY_COLOR[lane.skill.rarity];
      fitText(ctx, lane.skill.name, x + 112, yy - 16, 270);
      ctx.font = '600 22px Arial, sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.fillText(RARITY_LABEL[lane.skill.rarity], x + 112, yy + 20);
      ctx.textAlign = 'right';
      ctx.font = 'bold 40px Arial, sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(opText(lane.skill.op), x + w - 22, yy);
    });
  }

  private drawPreview(ctx: CanvasRenderingContext2D, t: number): boolean {
    // a preview whose fork the ball has already passed is never shown (it would no longer be a possibility)
    const pv = this.previews.find((q) => t >= q.t && t < q.t + 2.6 && !this.heroes[q.hero].forks.has(q.fork));
    if (!pv) return false;
    const age = t - pv.t;
    const a = Math.min(1, age / 0.2, (2.6 - age) / 0.3);
    const h = this.heroes[pv.hero];
    const land = this.landscape;
    const w = land ? 540 : 940;
    const hh = 260;
    const cx = land ? this.width - 30 - w / 2 : this.width / 2;
    const cy = land ? 300 + hh / 2 : 140 + this.heroes.length * 70 + 60 + hh / 2;
    const combo = pv.kind === 'combo';
    const col = combo ? '#ffd84d' : '#c77dff';
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(cx, cy);
    const k = 0.85 + 0.15 * Math.min(1, age / 0.25);
    ctx.scale(k, k);
    ctx.fillStyle = 'rgba(10,6,24,0.9)';
    ctx.strokeStyle = col;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(-w / 2, -hh / 2, w, hh, 24);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 34px Arial, sans-serif';
    ctx.fillStyle = col;
    ctx.fillText(combo ? 'POSSIBLE COMBO!' : 'CONFLICT WARNING!', 0, -hh / 2 + 34);
    // partner + upcoming
    const iy = -10;
    const isz = 78;
    drawSkillIcon(ctx, pv.partner, -w * 0.32, iy, isz, 0.5);
    ctx.font = 'bold 54px Arial, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(combo ? '+' : 'vs', -w * 0.16, iy);
    drawSkillIcon(ctx, pv.skill, 0, iy, isz, 1);
    ctx.fillText('=', w * 0.14, iy);
    ctx.font = 'bold 56px Arial, sans-serif';
    ctx.fillStyle = col;
    ctx.fillText(opText(pv.op), w * 0.32, iy);
    ctx.font = 'bold 30px Arial, sans-serif';
    ctx.fillStyle = '#ffffff';
    const line = `${pv.partner.name} + ${pv.skill.name} = ${opText(pv.op)} instead of ${opText(pv.skill.op)}`;
    fitText(ctx, line, 0, hh / 2 - 74, w - 30);
    ctx.fillStyle = h.comp.color;
    ctx.font = 'bold 32px Arial, sans-serif';
    fitText(ctx, `if ${h.comp.name} takes ${pv.skill.name}`, 0, hh / 2 - 32, w - 30);
    ctx.restore();
    return true;
  }

  protected drawCeremony(ctx: CanvasRenderingContext2D, t: number): void {
    const W = this.width;
    const H = this.height;
    const land = this.landscape;
    const fade = Math.min(1, (t - this.ceremonyStart) / 0.5);
    ctx.fillStyle = `rgba(6,4,16,${0.84 * fade})`;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = fade;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 50px Arial, sans-serif';
    ctx.fillStyle = '#ffd84d';
    ctx.fillText('FINAL POWER CALCULATION', W / 2, land ? 70 : 170);
    const cur = this.calc.find((c) => t < c.end) ?? this.calc[this.calc.length - 1];
    // calculation card
    const cardX = land ? 60 : 50;
    const cardW = land ? 1000 : W - 100;
    const cardY = land ? 120 : 230;
    const maxSteps = Math.max(5, ...this.calc.map((c) => c.steps.length));
    const head = land ? 150 : 180;
    // rows fill the screen: landscape down to the bottom, portrait leaving room for the leaderboard
    const rowH = Math.min(land ? 112 : 118, Math.floor(((land ? H - 40 : H - 600) - cardY - head - 30) / maxSteps));
    const fz = rowH / 92;
    const cardH = head + maxSteps * rowH + 30;
    const h = this.heroes[cur.ci];
    const ca = Math.min(1, (t - cur.t0) / 0.25, (cur.end - t) / 0.25 + 0.4);
    ctx.globalAlpha = fade * Math.max(0, Math.min(1, ca));
    ctx.fillStyle = 'rgba(16,12,34,0.94)';
    ctx.strokeStyle = h.comp.color;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, cardH, 26);
    ctx.fill();
    ctx.stroke();
    // header: ball, name, count, start → running power
    drawCharacter(ctx, this.cast[cur.ci], cardX + 70, cardY + head / 2 + 10, 40, { body: true, t });
    ctx.textAlign = 'left';
    ctx.font = 'bold 56px Arial, sans-serif';
    ctx.fillStyle = h.comp.color;
    ctx.fillText(h.comp.name.toUpperCase(), cardX + 132, cardY + head / 2 - 24);
    ctx.font = '600 28px Arial, sans-serif';
    ctx.fillStyle = '#ffffff';
    const skillCount = cur.steps.filter((st) => !isFinishBonus(st.skill.id)).length;
    ctx.fillText(`${skillCount} skills · start power ${this.p.startPower}`, cardX + 134, cardY + head / 2 + 28);
    // running power
    let power = this.p.startPower;
    let pulse = 0;
    cur.steps.forEach((st, k) => {
      const s0 = cur.stepAt[k] + 0.35 * Math.min(1, cur.stepDur[k]);
      if (t >= s0 + 0.35) power = st.after;
      else if (t >= s0) {
        const u = (t - s0) / 0.35;
        power = Math.round(st.before + (st.after - st.before) * u);
        pulse = 1 - u;
      }
    });
    const final = t >= cur.finalAt;
    ctx.textAlign = 'right';
    ctx.font = '600 24px Arial, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.fillText(final ? 'FINAL POWER' : 'POWER', cardX + cardW - 34, cardY + 40);
    const ps = (final ? 88 : 72) * (1 + 0.12 * pulse);
    ctx.font = `bold ${Math.round(ps)}px Arial, sans-serif`;
    ctx.fillStyle = final ? '#ffd84d' : '#ffffff';
    ctx.fillText(power.toLocaleString('en-US'), cardX + cardW - 34, cardY + head / 2 + 18);
    // skill rows
    cur.steps.forEach((st, k) => {
      const at = cur.stepAt[k];
      if (t < at) return;
      const age = t - at;
      const y = cardY + head + k * rowH + rowH / 2;
      const slide = Math.max(0, 1 - age / 0.25);
      ctx.save();
      ctx.translate(slide * 60, 0);
      ctx.globalAlpha = ctx.globalAlpha * (1 - slide);
      const special = st.activation !== 'normal';
      const active = t < at + cur.stepDur[k];
      if (special || active) {
        ctx.fillStyle =
          st.activation === 'combo'
            ? 'rgba(255,216,77,0.16)'
            : st.activation === 'conflict'
              ? 'rgba(199,125,255,0.18)'
              : st.activation === 'warded'
                ? 'rgba(61,220,132,0.16)'
                : 'rgba(255,255,255,0.07)';
        ctx.beginPath();
        ctx.roundRect(cardX + 16, y - rowH / 2 + 4, cardW - 32, rowH - 8, 14);
        ctx.fill();
      }
      drawSkillIcon(ctx, st.skill, cardX + 24 + (rowH - 20) / 2, y, rowH - 20, isImportant(st) && active ? 1 : 0);
      ctx.textAlign = 'left';
      ctx.font = `bold ${Math.round(36 * fz)}px Arial, sans-serif`;
      ctx.fillStyle = RARITY_COLOR[st.skill.rarity];
      const nameY = special ? y - rowH * 0.18 : y - rowH * 0.12;
      fitText(ctx, st.skill.name, cardX + 40 + rowH, nameY, cardW * 0.5);
      ctx.font = `600 ${Math.round(22 * fz)}px Arial, sans-serif`;
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      let sub = RARITY_LABEL[st.skill.rarity];
      if (isFinishBonus(st.skill.id)) sub = 'Bonus for finishing the race first';
      else if (st.activation === 'combo') sub = `COMBO with ${st.partner!.name}: ${opText(st.op)} instead of ${opText(st.skill.op)}`;
      else if (st.activation === 'conflict') sub = `CONFLICT with ${st.partner!.name}: ${opText(st.op)} instead of ${opText(st.skill.op)}`;
      else if (st.activation === 'warded') sub = `conflict with ${st.partner!.name} blocked by Harmony Charm`;
      if (special) {
        ctx.font = `bold ${Math.round(23 * fz)}px Arial, sans-serif`;
        ctx.fillStyle = st.activation === 'combo' ? '#ffd84d' : st.activation === 'conflict' ? '#d9a6ff' : '#7dffb0';
      }
      fitText(ctx, sub, cardX + 40 + rowH, y + rowH * 0.22, special ? cardW - 80 - rowH : cardW - 300 - rowH);
      // operation and result
      ctx.textAlign = 'right';
      ctx.font = `bold ${Math.round(40 * fz)}px Arial, sans-serif`;
      ctx.fillStyle = st.activation === 'conflict' || st.after < st.before ? '#ff8080' : '#ffffff';
      ctx.fillText(opText(st.op), cardX + cardW - 200 * fz, special ? nameY : y);
      ctx.font = `600 ${Math.round(28 * fz)}px Arial, sans-serif`;
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      if (t >= at + 0.35 * Math.min(1, cur.stepDur[k]) + 0.35) ctx.fillText(`= ${st.after.toLocaleString('en-US')}`, cardX + cardW - 34, special ? nameY : y);
      ctx.restore();
    });
    if (final) {
      const age = t - cur.finalAt;
      const k = Math.min(1, age / 0.25);
      ctx.save();
      ctx.globalAlpha = Math.min(1, age / 0.2);
      ctx.translate(cardX + cardW / 2, cardY + cardH + (land ? -10 : 10));
      ctx.scale(0.8 + 0.2 * k, 0.8 + 0.2 * k);
      ctx.textAlign = 'center';
      ctx.font = 'bold 44px Arial, sans-serif';
      ctx.fillStyle = h.comp.color;
      if (!land) ctx.fillText(`${h.comp.name.toUpperCase()}: ${cur.final.toLocaleString('en-US')} POWER`, 0, 34);
      ctx.restore();
    }
    ctx.globalAlpha = fade;
    this.drawBoard(ctx, t, land ? 1100 : 90, land ? 140 : cardY + cardH + 115, land ? 760 : W - 180, false);
    ctx.globalAlpha = 1;
  }

  /** live leaderboard: only calculated competitors show a power; positions glide after each insertion */
  private drawBoard(ctx: CanvasRenderingContext2D, t: number, x: number, y: number, w: number, final: boolean): void {
    const n = this.heroes.length;
    const rowH = final ? 70 : 84;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 30px Arial, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText(final ? 'FINAL RANKING' : 'LEADERBOARD', x, y);
    const now = this.boardAt(t);
    const lastIns = [...this.calc].reverse().find((c) => t >= c.insertAt);
    const before = lastIns ? this.boardAt(lastIns.insertAt - 1e-6) : now;
    const u = lastIns ? easeOut(Math.min(1, (t - lastIns.insertAt) / 0.6)) : 1;
    for (const e of now) {
      const h = this.heroes[e.ci];
      const iNow = now.findIndex((q) => q.ci === e.ci);
      const iWas = before.findIndex((q) => q.ci === e.ci);
      const pos = iWas + (iNow - iWas) * u;
      const yy = y + 50 + pos * rowH;
      const fresh = lastIns?.ci === e.ci && t - lastIns.insertAt < 1;
      ctx.fillStyle = fresh ? withAlpha(h.comp.color, 0.3) : 'rgba(255,255,255,0.07)';
      ctx.beginPath();
      ctx.roundRect(x, yy - rowH / 2 + 5, w, rowH - 10, 16);
      ctx.fill();
      ctx.font = 'bold 34px Arial, sans-serif';
      ctx.fillStyle = e.rank === 1 ? '#ffd84d' : '#ffffff';
      ctx.textAlign = 'left';
      ctx.fillText(e.power === null ? '–' : `#${e.rank}`, x + 18, yy);
      drawCharacter(ctx, this.cast[e.ci], x + 112, yy + 4, 19, { body: true, t, mood: e.rank === 1 && e.power !== null ? 'happy' : undefined });
      ctx.fillStyle = h.comp.color;
      ctx.font = 'bold 32px Arial, sans-serif';
      ctx.fillText(h.comp.name, x + 144, yy);
      ctx.textAlign = 'right';
      ctx.fillStyle = e.power === null ? 'rgba(255,255,255,0.5)' : '#ffffff';
      ctx.font = e.power === null ? '600 26px Arial, sans-serif' : 'bold 34px Arial, sans-serif';
      ctx.fillText(e.power === null ? 'waiting…' : `${e.power.toLocaleString('en-US')}`, x + w - 20, yy);
    }
    void n;
  }

  protected drawCelebration(ctx: CanvasRenderingContext2D, t: number): void {
    const W = this.width;
    const H = this.height;
    const land = this.landscape;
    const age = t - this.ceremonyEnd;
    ctx.fillStyle = 'rgba(6,4,16,0.86)';
    ctx.fillRect(0, 0, W, H);
    const champ = this.heroes[this.champion[0]];
    const top = this.calc.find((c) => c.ci === this.champion[0])!;
    const tie = this.champion.length > 1;
    const k = easeOutBack(Math.min(1, age / 0.5));
    const cx = land ? 480 : W / 2;
    // trophy + champion ball
    ctx.save();
    ctx.translate(cx, land ? 250 : 380);
    ctx.scale(k, k);
    const glowR = 150 + 14 * Math.sin(age * 5);
    const g = ctx.createRadialGradient(0, 0, 10, 0, 0, glowR);
    g.addColorStop(0, withAlpha(champ.comp.color, 0.6));
    g.addColorStop(1, withAlpha(champ.comp.color, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, glowR, 0, Math.PI * 2);
    ctx.fill();
    drawTrophy(ctx, 0, -40, 1.25);
    drawCharacter(ctx, this.cast[this.champion[0]], 0, 74, 48, { body: true, t, mood: 'happy', props: true });
    ctx.restore();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 34px Arial, sans-serif';
    ctx.fillStyle = '#ffd84d';
    ctx.fillText(tie ? 'CO-CHAMPIONS' : 'CHAMPION', cx, land ? 70 : 170);
    ctx.font = 'bold 88px Arial, sans-serif';
    ctx.fillStyle = champ.comp.color;
    const title = tie ? this.champion.map((i) => this.heroes[i].comp.name.toUpperCase()).join(' & ') : `${champ.comp.name.toUpperCase()} WINS!`;
    fitText(ctx, title, cx, land ? 420 : 560, land ? 880 : W - 80);
    ctx.font = 'bold 50px Arial, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`${top.final.toLocaleString('en-US')} POWER`, cx, land ? 500 : 650);
    // MVP card
    const mx = land ? 1000 : 60;
    const mw = land ? 860 : W - 120;
    const my = land ? 80 : 1040;
    const mh = 290;
    ctx.fillStyle = 'rgba(20,14,40,0.95)';
    ctx.strokeStyle = this.mvp ? RARITY_COLOR[this.mvp.skill.rarity] : '#888';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(mx, my, mw, mh, 24);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.font = 'bold 30px Arial, sans-serif';
    ctx.fillStyle = '#ffd84d';
    ctx.fillText(tie ? `MVP SKILL (${champ.comp.name})` : 'MVP SKILL', mx + 30, my + 40);
    if (this.mvp) {
      const m = this.mvp;
      drawSkillIcon(ctx, m.skill, mx + 100, my + 150, 120, 0.8 + 0.2 * Math.sin(age * 6));
      ctx.font = 'bold 46px Arial, sans-serif';
      ctx.fillStyle = RARITY_COLOR[m.skill.rarity];
      fitText(ctx, m.skill.name, mx + 190, my + 100, mw - 220);
      ctx.font = '600 26px Arial, sans-serif';
      ctx.fillStyle = '#ffffff';
      let eff = `${RARITY_LABEL[m.skill.rarity]} · applied ${opText(m.op)}`;
      if (m.activation === 'combo') eff += ` (combo with ${m.partner!.name})`;
      else if (m.enables.length) eff += ` · unlocked the ${m.enables[0].name} combo`;
      else if (m.prevents.length) eff += ` · blocked the ${m.prevents[0].name} conflict`;
      fitText(ctx, eff, mx + 190, my + 148, mw - 220);
      ctx.font = 'bold 28px Arial, sans-serif';
      ctx.fillStyle = '#7dffb0';
      fitText(ctx, `+${m.immediate.toLocaleString('en-US')} power when applied`, mx + 190, my + 196, mw - 220);
      ctx.fillStyle = '#ffd84d';
      fitText(
        ctx,
        `+${m.contribution.toLocaleString('en-US')} of the final score (without it: ${(top.final - m.contribution).toLocaleString('en-US')})`,
        mx + 190,
        my + 240,
        mw - 220,
      );
    } else {
      ctx.font = '600 30px Arial, sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText('No single skill added power — no MVP this time', mx + 30, my + 150);
    }
    // final ranking
    this.drawBoard(ctx, t, land ? 1000 : 90, land ? 650 : 1390, land ? 860 : W - 180, true);
    // engagement line (the presentation layer draws one under the result when enabled)
    if (!this.cinema.engagementMessage) {
      ctx.textAlign = 'center';
      ctx.font = 'bold 36px Arial, sans-serif';
      ctx.fillStyle = '#ffd84d';
      ctx.fillText(`Did you pick ${champ.comp.name}? Which skill would you take?`, cx, land ? 600 : 960);
    }
  }
}

export function fitText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number): void {
  const w = ctx.measureText(text).width;
  if (w <= maxW || w <= 0) {
    ctx.fillText(text, x, y);
    return;
  }
  const m = /(\d+(?:\.\d+)?)px/.exec(ctx.font);
  const size = m ? parseFloat(m[1]) : 30;
  const font = ctx.font;
  ctx.font = font.replace(/(\d+(?:\.\d+)?)px/, `${Math.max(10, Math.floor((size * maxW) / w))}px`);
  ctx.fillText(text, x, y);
  ctx.font = font;
}

export function drawTrophy(ctx: CanvasRenderingContext2D, x: number, y: number, k: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k, k);
  ctx.fillStyle = '#ffcf33';
  ctx.strokeStyle = '#ffcf33';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(-46, -70);
  ctx.lineTo(46, -70);
  ctx.quadraticCurveTo(44, -10, 0, 4);
  ctx.quadraticCurveTo(-44, -10, -46, -70);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(-50, -48, 18, Math.PI * 0.5, Math.PI * 1.5);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(50, -48, 18, -Math.PI * 0.5, Math.PI * 0.5);
  ctx.stroke();
  ctx.fillRect(-8, 2, 16, 18);
  ctx.fillRect(-30, 18, 60, 10);
  ctx.restore();
}

function easeOut(u: number): number {
  return 1 - (1 - u) * (1 - u);
}

function easeOutBack(u: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2);
}
