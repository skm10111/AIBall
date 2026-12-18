import type { BallRaceParams, ObjectKind } from '../../types/settings';
import type { MechanicId, ObjectiveId } from '../../engine/mechanics/registry';
import { OBJECTIVE_HOOKS } from '../../engine/mechanics/registry';
import { objectFamily } from '../../engine/objects/objects';
import { countBucket, DIFF_SCALE, num, pickFresh, pickObject, sel, tog, type TemplateDefinition } from '../../templates/types';
import { Rng } from '../../utils/random';

/**
 * Extra obstacle kinds of the downhill tracks. They are derived from the concept (seed, difficulty and
 * track), so every generated race gets its own mix and novelty scoring sees it through describe():
 *   hammers   — pendulum hammers swinging across the course
 *   kickers   — spring pads that launch racers into the air
 *   trapdoors — timed hatches that drop a racer back to the start of the ramp
 *   conveyors — belts that switch between pushing forward and braking
 */
export const RACE_EXTRAS = ['hammers', 'kickers', 'trapdoors', 'conveyors'] as const;
export type RaceExtra = (typeof RACE_EXTRAS)[number];
const EXTRA_TRACKS: Record<RaceExtra, readonly BallRaceParams['trackType'][]> = {
  hammers: ['zigzag', 'serpentine', 'shaft', 'gauntlet'],
  kickers: ['zigzag', 'serpentine', 'gauntlet'],
  trapdoors: ['zigzag', 'serpentine', 'gauntlet'],
  conveyors: ['zigzag', 'serpentine', 'shaft', 'gauntlet'],
};
const EXTRA_COUNT: Record<string, number> = { easy: 1, medium: 2, hard: 3 };

export function raceExtras(p: BallRaceParams): RaceExtra[] {
  const avail = RACE_EXTRAS.filter((k) => EXTRA_TRACKS[k].includes(p.trackType));
  if (!avail.length) return [];
  const rng = new Rng(((Math.floor(p.seed) * 2654435761) >>> 0) ^ 0x5bd1e995);
  const pool = [...avail];
  const out: RaceExtra[] = [];
  const n = Math.min(pool.length, EXTRA_COUNT[p.difficulty] ?? 2);
  while (out.length < n) out.push(pool.splice(rng.int(0, pool.length), 1)[0]);
  return out.sort();
}

/**
 * Gauntlet course sections (top to bottom; every course ends with a final sprint):
 *   ramps      — two zigzag ramps (with this concept's extra obstacles)
 *   pegs       — a Plinko zone: staggered peg rows that reshuffle the field
 *   spinners   — a pair of counter-rotating spinner arms
 *   split      — two lanes divided by a wall: a booster lane and a bumper lane, reconnecting below
 *   bumpers    — a pinball-style bumper field
 *   bottleneck — a funnel squeezing the field into a narrow gap
 *   gates      — sliding gates opening and closing on a timer
 *   wind       — a side wind band that flips direction (a localised force challenge)
 *   drum       — a revolving drum with one opening
 *   hammer     — a pendulum hammer swinging across the drop
 *   slow       — a slow zone over a peg row
 */
export const GAUNTLET_SECTIONS = ['ramps', 'pegs', 'spinners', 'split', 'bumpers', 'bottleneck', 'gates', 'wind', 'drum', 'hammer', 'slow'] as const;
export type GauntletSection = (typeof GAUNTLET_SECTIONS)[number];
const SECTION_POOL: Record<string, readonly GauntletSection[]> = {
  easy: ['ramps', 'pegs', 'spinners', 'split', 'bumpers', 'bottleneck', 'wind', 'drum'],
  medium: GAUNTLET_SECTIONS,
  hard: GAUNTLET_SECTIONS,
};

/**
 * The deterministic section sequence of a gauntlet concept (derived from seed + difficulty, so novelty
 * scoring sees it through describe()). Never the same kind twice in a row; the first section gets the
 * field moving quickly. The simulation takes as many as fit the course length.
 */
export function gauntletSections(p: BallRaceParams, count = 24): GauntletSection[] {
  const rng = new Rng(((Math.floor(p.seed) * 2246822519) >>> 0) ^ 0x27d4eb2f);
  const pool = [...(SECTION_POOL[p.difficulty] ?? GAUNTLET_SECTIONS)];
  const out: GauntletSection[] = [rng.next() < 0.5 ? 'pegs' : 'ramps'];
  const used = new Map<GauntletSection, number>([[out[0], 1]]);
  while (out.length < count) {
    // prefer kinds used least so far (variety), random among them
    const prev = out[out.length - 1];
    const cands = pool.filter((k) => k !== prev);
    const min = Math.min(...cands.map((k) => used.get(k) ?? 0));
    const fresh = cands.filter((k) => (used.get(k) ?? 0) <= min);
    const k = fresh[rng.int(0, fresh.length)];
    out.push(k);
    used.set(k, (used.get(k) ?? 0) + 1);
  }
  return out;
}

const OBJECTS: readonly ObjectKind[] = ['circle', 'emoji', 'planet', 'candy', 'fruit', 'bubble', 'ring', 'octagon'];
const TRACKS = ['zigzag', 'shaft', 'serpentine', 'spiral', 'circular', 'gauntlet'] as const;
const TRACK_NAMES: Record<BallRaceParams['trackType'], string> = {
  zigzag: 'Zigzag',
  shaft: 'Peg Shaft',
  serpentine: 'Serpentine',
  spiral: 'Spinning Rings',
  circular: 'Circuit',
  gauntlet: 'Gauntlet',
};
const notCircular = (v: Record<string, unknown>) => v.trackType !== 'circular';

function objective(p: BallRaceParams): ObjectiveId {
  if (p.teamMode && p.initialBalls >= 4) return 'team-race';
  if (p.elimination) return 'elimination-race';
  return 'first-to-finish';
}

function featureMechanics(p: BallRaceParams): MechanicId[] {
  const m: MechanicId[] = [];
  if (p.trackType === 'spiral') m.push('rotating-boundary');
  if (p.portals) m.push('teleport');
  if (p.boosters) m.push('speed-boost');
  if (p.slowZones) m.push('slowdown');
  if (p.gates) m.push('moving-gates');
  if (p.spinners || p.movingPlatforms) m.push('moving-obstacles');
  if (p.bumpers) m.push('bumpers');
  const extras = raceExtras(p);
  if (extras.includes('hammers') && !m.includes('moving-obstacles')) m.push('moving-obstacles');
  if (extras.includes('kickers') && !m.includes('bumpers')) m.push('bumpers');
  if (extras.includes('trapdoors') && !m.includes('teleport')) m.push('teleport');
  if (extras.includes('conveyors') && !m.includes('slowdown')) m.push('slowdown');
  if (p.elimination && !p.teamMode) m.push('elimination');
  return m;
}

export const ballRaceDefinition: TemplateDefinition<'ball-race'> = {
  id: 'ball-race',
  name: 'Ball Race',
  short: 'Race',
  description: 'Racers battle down a long obstacle track — hammers, trapdoors, spring pads and belts — first across the line wins',
  category: 'race',
  legacy: false,
  objectTypes: OBJECTS,
  environments: [...TRACKS],
  mechanics: ['speed-boost', 'slowdown', 'teleport', 'moving-gates', 'moving-obstacles', 'bumpers', 'elimination', 'rotating-boundary', 'checkpoints'],
  objectives: ['first-to-finish', 'team-race', 'elimination-race'],
  defaults: {
    seed: 2101,
    gravity: 950,
    bounciness: 0.5,
    airDrag: 0,
    initialBalls: 6,
    ballRadius: 20,
    ballSpeed: 420,
    maxBalls: 16,
    ballCollisions: true,
    friction: 0.2,
    objectType: 'circle',
    difficulty: 'medium',
    trackType: 'gauntlet',
    finishPace: 0.9,
    trackLength: 6000,
    laps: 3,
    movingPlatforms: false,
    spinners: true,
    bumpers: true,
    gates: false,
    funnels: false,
    boosters: true,
    slowZones: false,
    portals: false,
    teamMode: false,
    elimination: false,
    asymmetric: false,
  },
  fields: [
    sel(
      'trackType',
      'Track',
      [
        ['zigzag', 'Zigzag ramps'],
        ['shaft', 'Peg shaft'],
        ['serpentine', 'Serpentine bumps'],
        ['spiral', 'Spinning rings'],
        ['circular', 'Circular laps (top-down)'],
        ['gauntlet', 'Gauntlet (mixed obstacle sections)'],
      ],
      { restart: true, section: 'environment' },
    ),
    num('trackLength', 'Track length', 2000, 12000, 100, {
      restart: true,
      unit: 'px',
      section: 'environment',
      showIf: notCircular,
      help: 'Scales the course ±20 %; the course is always sized to the video length',
    }),
    num('laps', 'Laps', 1, 6, 1, { restart: true, showIf: (v) => v.trackType === 'circular' }),
    num('finishPace', 'Finish pacing', 0.7, 0.96, 0.01, {
      restart: true,
      help: 'Share of the video at which the field is paced to reach the line (higher = longer race, less waiting at the end)',
    }),
    tog('asymmetric', 'Irregular layout', { restart: true, section: 'environment' }),
    tog('spinners', 'Spinners', { restart: true, section: 'environment' }),
    tog('bumpers', 'Bumpers', { restart: true, section: 'environment' }),
    tog('gates', 'Timed gates', { restart: true, section: 'environment' }),
    tog('movingPlatforms', 'Moving platforms', { restart: true, section: 'environment' }),
    tog('funnels', 'Funnels', { restart: true, section: 'environment', showIf: (v) => v.trackType === 'shaft' }),
    tog('boosters', 'Booster zones', { restart: true }),
    tog('slowZones', 'Slow zones', { restart: true }),
    tog('portals', 'Shortcut portal', { restart: true }),
    tog('teamMode', 'Team race (2 teams, points by place)', { restart: true }),
    tog('elimination', 'Eliminate last place periodically', { restart: true, showIf: (v) => !v.teamMode }),
  ],
  common: {
    initialBalls: { label: 'Racers', min: 2, max: 8 },
    ballRadius: { label: 'Racer size', min: 8, max: 28 },
    ballSpeed: { label: 'Base speed (circular)', min: 150, max: 900 },
    maxBalls: { hidden: true },
  },
  durationRange: [66, 72],
  limits: { maxObjects: 16 },
  randomize(ctx) {
    const { rng, difficulty, avoidMechanics, avoidEnvironments } = ctx;
    const d = DIFF_SCALE[difficulty];
    const avoidTracks = new Set([...avoidEnvironments].map((e) => e.replace(/-track$/, '')));
    // the gauntlet (mixed sections) is the main course; the classic tracks keep appearing for variety
    const trackType = rng.next() < 0.55 && !avoidTracks.has('gauntlet') ? 'gauntlet' : pickFresh(rng, TRACKS, avoidTracks);
    const chance = (m: MechanicId, base: number) => rng.next() < (avoidMechanics.has(m) ? base * 0.4 : base);
    let initialBalls = rng.int(3, 9);
    const teamMode = initialBalls >= 4 && rng.next() < 0.2;
    if (teamMode && initialBalls % 2) initialBalls = Math.min(8, initialBalls + 1);
    const hard = difficulty === 'hard';
    return {
      ...ballRaceDefinition.defaults,
      difficulty,
      trackType,
      initialBalls,
      teamMode,
      elimination: !teamMode && initialBalls >= 4 && chance('elimination', 0.3),
      trackLength: Math.round(rng.range(3000, 9500) / 100) * 100,
      laps: rng.int(2, 6),
      gravity: Math.round(rng.range(820, 1100)),
      ballRadius: rng.int(14, 25),
      ballSpeed: Math.round(rng.range(320, 520) * d),
      bounciness: Math.round(rng.range(0.35, 0.65) * 100) / 100,
      friction: Math.round(rng.range(0.1, 0.35) * 100) / 100,
      objectType: pickObject(ctx, OBJECTS),
      spinners: chance('moving-obstacles', hard ? 0.7 : 0.5),
      bumpers: chance('bumpers', 0.55),
      gates: chance('moving-gates', hard ? 0.55 : 0.25),
      movingPlatforms: chance('moving-obstacles', 0.3),
      funnels: trackType === 'shaft' && rng.next() < 0.7,
      boosters: chance('speed-boost', difficulty === 'easy' ? 0.7 : 0.5),
      slowZones: chance('slowdown', hard ? 0.5 : 0.25),
      portals: chance('teleport', 0.3),
      asymmetric: rng.next() < 0.5,
      ballCollisions: rng.next() < 0.85,
      maxBalls: 16,
      finishPace: 0.9,
    };
  },
  describe(p) {
    const mechs = featureMechanics(p);
    const primary: MechanicId = mechs[0] ?? 'checkpoints';
    const obstacles = [`track-${p.trackType}`];
    if (p.spinners) obstacles.push('spinners');
    if (p.bumpers) obstacles.push('bumpers');
    if (p.gates) obstacles.push('gates');
    if (p.movingPlatforms) obstacles.push('platforms');
    if (p.funnels && p.trackType === 'shaft') obstacles.push('funnels');
    if (p.boosters) obstacles.push('boosters');
    if (p.slowZones) obstacles.push('slow-zones');
    if (p.portals) obstacles.push('portals');
    if (p.asymmetric) obstacles.push('irregular');
    obstacles.push(...raceExtras(p));
    // the gauntlet's section order is its structure: first sections + the set of kinds
    if (p.trackType === 'gauntlet') {
      const sec = gauntletSections(p, 8);
      obstacles.push(...new Set(sec.map((k) => `section-${k}`)));
      obstacles.push(`order-${sec.slice(0, 4).join('-')}`);
    }
    return {
      objective: objective(p),
      primaryMechanic: primary,
      secondaryMechanics: mechs.slice(1),
      objectFamily: objectFamily(p.objectType),
      objectType: p.objectType,
      environmentType: `${p.trackType}-track`,
      obstacles: obstacles.sort(),
      difficulty: p.difficulty,
      progression: p.elimination && !p.teamMode ? 'eliminations' : p.trackType === 'circular' ? 'laps' : 'descent',
      countBucket: countBucket(p.initialBalls, 3, 7),
    };
  },
  validate(p) {
    const e: string[] = [];
    if (!TRACKS.includes(p.trackType)) e.push('unknown track type');
    if (p.initialBalls < 2 || p.initialBalls > 8) e.push('racers must be 2–8');
    if (p.ballRadius < 8 || p.ballRadius > 28) e.push('racer size must be 8–28');
    if (p.trackType !== 'circular' && p.trackLength < 1500) e.push('track is too short');
    if (p.trackType === 'circular' && (p.laps < 1 || p.laps > 6)) e.push('laps must be 1–6');
    if (p.teamMode && p.initialBalls < 4) e.push('team races need at least 4 racers');
    if (p.teamMode && p.elimination) e.push('elimination is not used in team races');
    if (p.trackType !== 'circular' && p.gravity < 300) e.push('gravity is too weak for a downhill track');
    return e;
  },
  conceptName(p) {
    const ex = raceExtras(p);
    const adj = p.portals
      ? 'Portal'
      : ex.includes('hammers')
        ? 'Hammer'
        : ex.includes('trapdoors')
          ? 'Trapdoor'
          : ex.includes('kickers')
            ? 'Spring'
            : ex.includes('conveyors')
              ? 'Conveyor'
              : p.boosters
                ? 'Booster'
                : p.gates
                  ? 'Gatekeeper'
                  : p.spinners
                    ? 'Spinner'
                    : p.bumpers
                      ? 'Bumper'
                      : 'Classic';
    const kind = p.teamMode && p.initialBalls >= 4 ? 'Team Race' : p.elimination ? 'Elimination Race' : 'Race';
    return `${adj} ${TRACK_NAMES[p.trackType]} ${kind}`;
  },
  hooks(p) {
    const n = Math.max(2, Math.min(8, Math.floor(p.initialBalls)));
    const words = ['', '', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight'];
    const race =
      p.teamMode && p.initialBalls >= 4
        ? ['TWO TEAMS. ONE WINNER.', 'PICK YOUR TEAM!']
        : [
            `${words[n].toUpperCase()} BALLS. ONE WINNER.`,
            'PICK YOUR WINNER!',
            'WHICH COLOR WILL WIN?',
            'CHOOSE YOUR CHAMPION!',
            'CAN YOUR COLOR WIN?',
            'WHO WILL REACH THE FINISH FIRST?',
          ];
    return [...race, ...OBJECTIVE_HOOKS[objective(p)]];
  },
};
