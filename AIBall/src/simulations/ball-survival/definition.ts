import type { SurvivalParams } from '../../types/settings';
import type { MechanicId } from '../../engine/mechanics/registry';
import { OBJECTIVE_HOOKS } from '../../engine/mechanics/registry';
import { objectFamily } from '../../engine/objects/objects';
import { DIFF_SCALE, countBucket, num, pickFresh, pickObject, sel, tog, type TemplateDefinition } from '../../templates/types';

const OBJECTS = ['circle', 'emoji', 'planet', 'bubble', 'candy', 'fruit', 'hexagon', 'octagon', 'square', 'star'] as const;
const MODE_NAMES: Record<SurvivalParams['arenaMode'], string> = {
  'shrinking-circle': 'Shrinking Ring',
  'shrinking-polygon': 'Closing Walls',
  platforms: 'Crumbling Platforms',
  'hazard-field': 'Minefield',
};

export const ballSurvivalDefinition: TemplateDefinition<'ball-survival'> = {
  id: 'ball-survival',
  name: 'Ball Survival',
  short: 'Survival',
  description: 'Every ball for itself in a shrinking, deadly arena; last one alive wins',
  category: 'survival',
  legacy: false,
  objectTypes: [...OBJECTS],
  environments: ['shrinking-circle', 'shrinking-polygon', 'platforms', 'hazard-field'],
  mechanics: ['elimination', 'arena-shrink', 'moving-obstacles', 'shields', 'destruction'],
  objectives: ['last-standing'],
  defaults: {
    seed: 7171,
    gravity: 0,
    bounciness: 1,
    airDrag: 0,
    initialBalls: 8,
    ballRadius: 22,
    ballSpeed: 380,
    maxBalls: 12,
    ballCollisions: true,
    friction: 0.05,
    objectType: 'circle',
    difficulty: 'medium',
    arenaMode: 'shrinking-circle',
    shrinkRate: 10,
    movingObstacles: 2,
    shields: true,
    safeZones: false,
    difficultyRamp: true,
  },
  fields: [
    sel(
      'arenaMode',
      'Arena',
      [
        ['shrinking-circle', 'Shrinking deadly ring'],
        ['shrinking-polygon', 'Closing deadly walls'],
        ['platforms', 'Crumbling platforms'],
        ['hazard-field', 'Spawning minefield'],
      ],
      { restart: true, section: 'environment' },
    ),
    num('shrinkRate', 'Minimum shrink speed', 0, 40, 1, { restart: true, unit: 'px/s', section: 'environment', help: 'Raised automatically so the arena always closes in time' }),
    num('movingObstacles', 'Moving saws', 0, 6, 1, { restart: true, section: 'environment' }),
    tog('shields', 'Shield pick-ups'),
    tog('safeZones', 'Moving safe zone'),
    tog('difficultyRamp', 'Speed up over time'),
  ],
  common: {
    initialBalls: { label: 'Competitors', min: 2, max: 12 },
    gravity: { label: 'Gravity (platforms mode)' },
    maxBalls: { hidden: true },
  },
  durationRange: [45, 60],
  limits: { maxObjects: 12 },
  randomize(ctx) {
    const { rng, difficulty, avoidMechanics, avoidEnvironments } = ctx;
    const d = DIFF_SCALE[difficulty];
    const arenaMode = pickFresh(rng, ['shrinking-circle', 'shrinking-polygon', 'platforms', 'hazard-field'] as const, avoidEnvironments);
    const n = rng.int(3, 12);
    return {
      ...ballSurvivalDefinition.defaults,
      difficulty,
      arenaMode,
      initialBalls: n,
      ballRadius: n > 8 ? rng.int(16, 22) : rng.int(18, 28),
      ballSpeed: Math.round(rng.range(300, 460) * d),
      gravity: arenaMode === 'platforms' ? rng.int(1000, 1600) : 0,
      shrinkRate: rng.int(4, 18),
      movingObstacles: rng.next() < (avoidMechanics.has('moving-obstacles') ? 0.3 : 0.7) ? rng.int(1, difficulty === 'hard' ? 5 : 3) : 0,
      shields: rng.next() < (avoidMechanics.has('shields') ? 0.25 : 0.55),
      safeZones: arenaMode !== 'platforms' && rng.next() < 0.3,
      difficultyRamp: rng.next() < 0.7,
      objectType: pickObject(ctx, OBJECTS),
      maxBalls: 12,
    };
  },
  describe(p) {
    const secondary: MechanicId[] = [];
    if (p.arenaMode === 'shrinking-circle' || p.arenaMode === 'shrinking-polygon') secondary.push('arena-shrink');
    if (p.arenaMode === 'platforms') secondary.push('destruction');
    if (p.movingObstacles > 0) secondary.push('moving-obstacles');
    if (p.shields) secondary.push('shields');
    return {
      objective: 'last-standing',
      primaryMechanic: 'elimination',
      secondaryMechanics: secondary,
      objectFamily: objectFamily(p.objectType),
      objectType: p.objectType,
      environmentType: p.arenaMode,
      obstacles: [p.movingObstacles > 0 ? 'saws' : '', p.arenaMode === 'hazard-field' ? 'mines' : '', p.safeZones ? 'safe-zone' : '', p.difficultyRamp ? 'ramp' : '']
        .filter(Boolean)
        .sort(),
      difficulty: p.difficulty,
      progression: 'elimination',
      countBucket: countBucket(p.initialBalls, 4, 9),
    };
  },
  validate(p) {
    const e: string[] = [];
    if (p.initialBalls < 2 || p.initialBalls > 12) e.push('2–12 competitors');
    if (p.ballRadius < 8 || p.ballRadius > 36) e.push('ball size must be 8–36');
    if (p.arenaMode !== 'platforms' && p.ballSpeed < 80) e.push('balls are too slow');
    if (p.movingObstacles < 0 || p.movingObstacles > 6) e.push('0–6 saws');
    if (p.shrinkRate < 0) e.push('shrink speed must not be negative');
    return e;
  },
  conceptName(p) {
    return `${p.initialBalls}-Ball ${MODE_NAMES[p.arenaMode]} Survival`;
  },
  hooks() {
    return OBJECTIVE_HOOKS['last-standing'];
  },
};
