import type { EscapeRaceParams, ObjectKind } from '../../types/settings';
import type { MechanicId, ObjectiveId } from '../../engine/mechanics/registry';
import { OBJECTIVE_HOOKS } from '../../engine/mechanics/registry';
import { objectFamily } from '../../engine/objects/objects';
import { countBucket, DIFF_SCALE, num, pickFresh, pickObject, sel, tog, type TemplateDefinition } from '../../templates/types';

const OBJECTS: readonly ObjectKind[] = ['circle', 'emoji', 'planet', 'candy', 'fruit', 'bubble', 'ring'];
const SHAPES = ['circle', 'hexagon', 'square'] as const;
const SHAPE_NAMES: Record<EscapeRaceParams['ringShape'], string> = { circle: 'Ring', hexagon: 'Hex', square: 'Box' };

function objective(p: EscapeRaceParams): ObjectiveId {
  return p.mode === 'last-elimination' ? 'elimination-race' : 'first-escape';
}

function mechanicsOf(p: EscapeRaceParams): MechanicId[] {
  const m: MechanicId[] = ['rotating-boundary'];
  if (p.breakableRings) m.push('destruction');
  if (p.lockedRings || p.temporaryOpenings || p.movingGaps) m.push('moving-gates');
  if (p.boosters) m.push('speed-boost');
  if (p.ringChallenges && !m.includes('moving-gates')) m.push('moving-gates');
  if (p.mode === 'last-elimination') m.push('elimination');
  m.push('checkpoints');
  return m;
}

export const escapeRaceDefinition: TemplateDefinition<'escape-race'> = {
  id: 'escape-race',
  name: 'Escape Race',
  short: 'Escape Race',
  description: 'Racers fight their way out of rotating rings — first one out wins',
  category: 'escape',
  legacy: false,
  objectTypes: OBJECTS,
  environments: [...SHAPES],
  mechanics: ['rotating-boundary', 'destruction', 'moving-gates', 'speed-boost', 'elimination', 'checkpoints'],
  objectives: ['first-escape', 'elimination-race'],
  defaults: {
    seed: 2202,
    gravity: 500,
    bounciness: 0.95,
    airDrag: 0,
    initialBalls: 5,
    ballRadius: 16,
    ballSpeed: 380,
    maxBalls: 8,
    ballCollisions: true,
    friction: 0.05,
    objectType: 'circle',
    difficulty: 'medium',
    ringShape: 'circle',
    ringCount: 4,
    ringSpacing: 90,
    gapSize: 42,
    rotationSpeed: 45,
    rotationMode: 'alternating',
    movingGaps: false,
    breakableRings: false,
    lockedRings: false,
    temporaryOpenings: false,
    boosters: false,
    mode: 'first-escape',
    ringChallenges: true,
  },
  fields: [
    sel(
      'ringShape',
      'Ring shape',
      [
        ['circle', 'Circle'],
        ['hexagon', 'Hexagon'],
        ['square', 'Square'],
      ],
      { restart: true, section: 'environment' },
    ),
    num('ringCount', 'Rings', 1, 6, 1, { restart: true, section: 'environment' }),
    num('ringSpacing', 'Ring spacing', 50, 200, 5, { restart: true, unit: 'px', section: 'environment' }),
    num('gapSize', 'Gap size', 15, 90, 1, { restart: true, unit: '°', showIf: (v) => v.ringShape === 'circle', help: 'Openings widen automatically late in the video' }),
    num('rotationSpeed', 'Rotation speed', 0, 150, 1, { restart: true, unit: '°/s' }),
    sel(
      'rotationMode',
      'Rotation',
      [
        ['alternating', 'Alternating directions'],
        ['same', 'All the same way'],
        ['random', 'Random speeds'],
      ],
      { restart: true },
    ),
    tog('movingGaps', 'Moving gaps', { restart: true }),
    tog('temporaryOpenings', 'Temporary openings', { restart: true }),
    tog('lockedRings', 'Locked rings (unlock in sequence)', { restart: true }),
    tog('breakableRings', 'Breakable rings', { restart: true }),
    tog('boosters', 'Boosters', { restart: true }),
    tog('ringChallenges', 'Ring challenges (fast, 3 exits, breathing, reversing)', { restart: true }),
    sel(
      'mode',
      'Mode',
      [
        ['first-escape', 'First to escape wins'],
        ['last-elimination', 'Innermost runner is eliminated'],
      ],
      { restart: true },
    ),
  ],
  common: {
    initialBalls: { label: 'Racers', min: 2, max: 8 },
    ballRadius: { label: 'Racer size', min: 8, max: 26 },
    maxBalls: { hidden: true },
    ballCollisions: { hidden: true },
  },
  durationRange: [62, 70],
  limits: { maxObjects: 8 },
  randomize(ctx) {
    const { rng, difficulty, avoidMechanics, avoidEnvironments } = ctx;
    const d = DIFF_SCALE[difficulty];
    const ringShape = pickFresh(rng, SHAPES, new Set([...avoidEnvironments].map((e) => e.replace(/-rings$/, ''))));
    const chance = (m: MechanicId, base: number) => rng.next() < (avoidMechanics.has(m) ? base * 0.4 : base);
    // at least 3 rings: fewer leave long stretches with nothing to escape from
    // polygon corners reach past the inradius (×1.41 square, ×1.15 hexagon): fewer, wider-spaced rings so
    // neighbouring rings never cross while they rotate against each other
    const ringCount = ringShape === 'square' ? 3 : ringShape === 'hexagon' ? rng.int(3, 5) : rng.int(3, difficulty === 'hard' ? 7 : 6);
    const ringChallenges = rng.next() < 0.7;
    const initialBalls = rng.int(4, 9);
    return {
      ...escapeRaceDefinition.defaults,
      difficulty,
      ringShape,
      ringCount,
      ringSpacing: ringShape === 'square' ? 200 : ringShape === 'hexagon' ? rng.int(125, 160) : rng.int(60, 130),
      gapSize: Math.round(rng.range(30, 60) / d),
      rotationSpeed: Math.round(rng.range(25, 80) * d),
      rotationMode: rng.pick(['alternating', 'alternating', 'same', 'random'] as const),
      initialBalls,
      ballRadius: rng.int(12, 21),
      ballSpeed: Math.round(rng.range(300, 480) * d),
      gravity: rng.next() < 0.3 ? 0 : Math.round(rng.range(250, 700)),
      bounciness: Math.round(rng.range(0.85, 1) * 100) / 100,
      objectType: pickObject(ctx, OBJECTS),
      movingGaps: chance('moving-gates', 0.3),
      temporaryOpenings: chance('moving-gates', 0.35),
      lockedRings: chance('moving-gates', difficulty === 'hard' ? 0.4 : 0.2),
      breakableRings: chance('destruction', 0.3),
      boosters: chance('speed-boost', 0.3),
      mode: initialBalls >= 4 && chance('elimination', 0.3) ? 'last-elimination' : 'first-escape',
      ringChallenges,
    };
  },
  describe(p) {
    const m = mechanicsOf(p);
    const obstacles = [`rings-${Math.round(p.ringCount)}`, `rotation-${p.rotationMode}`];
    if (p.movingGaps) obstacles.push('moving-gaps');
    if (p.temporaryOpenings) obstacles.push('temporary-openings');
    if (p.lockedRings) obstacles.push('locked-rings');
    if (p.breakableRings) obstacles.push('breakable');
    if (p.boosters) obstacles.push('boosters');
    if (p.ringChallenges) obstacles.push('ring-challenges');
    return {
      objective: objective(p),
      primaryMechanic: p.breakableRings ? 'destruction' : 'rotating-boundary',
      secondaryMechanics: m.filter((x) => x !== (p.breakableRings ? 'destruction' : 'rotating-boundary')),
      objectFamily: objectFamily(p.objectType),
      objectType: p.objectType,
      environmentType: `${p.ringShape}-rings`,
      obstacles: obstacles.sort(),
      difficulty: p.difficulty,
      progression: p.lockedRings ? 'stages' : p.mode === 'last-elimination' ? 'eliminations' : 'breakout',
      countBucket: countBucket(p.initialBalls, 3, 6),
    };
  },
  validate(p) {
    const e: string[] = [];
    if (!SHAPES.includes(p.ringShape)) e.push('unknown ring shape');
    if (p.ringCount < 1 || p.ringCount > 6) e.push('rings must be 1–6');
    if (p.initialBalls < 2 || p.initialBalls > 8) e.push('racers must be 2–8');
    if (p.ballRadius < 8 || p.ballRadius > 26) e.push('racer size must be 8–26');
    if (p.gapSize < 15 || p.gapSize > 90) e.push('gap size must be 15–90°');
    if (p.ringSpacing < 50) e.push('rings are too close together');
    if (p.ballSpeed < 120) e.push('racers are too slow');
    if (p.mode === 'last-elimination' && p.initialBalls < 3) e.push('elimination needs at least 3 racers');
    return e;
  },
  conceptName(p) {
    const adj =
      p.ringChallenges && !p.breakableRings
        ? 'Gauntlet'
        : p.breakableRings
          ? 'Shattering'
          : p.lockedRings
            ? 'Locked'
            : p.movingGaps
              ? 'Shifting'
              : p.temporaryOpenings
                ? 'Flicker'
                : 'Spinning';
    return `${adj} ${Math.round(p.ringCount)}-${SHAPE_NAMES[p.ringShape]} ${p.mode === 'last-elimination' ? 'Survival Escape' : 'Escape Race'}`;
  },
  hooks(p) {
    return OBJECTIVE_HOOKS[objective(p)];
  },
};
