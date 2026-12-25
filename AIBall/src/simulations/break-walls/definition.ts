import type { BreakWallsParams } from '../../types/settings';
import type { MechanicId } from '../../engine/mechanics/registry';
import { OBJECTIVE_HOOKS } from '../../engine/mechanics/registry';
import { objectFamily } from '../../engine/objects/objects';
import { ARENA_OPTIONS, DIFF_SCALE, countBucket, num, pickFresh, pickObject, sel, tog, type TemplateDefinition } from '../../templates/types';

const OBJECTS = ['circle', 'circle', 'planet', 'candy', 'emoji', 'ring', 'bubble', 'fruit', 'hexagon', 'octagon'] as const;
const LAYOUT_NAMES: Record<BreakWallsParams['layout'], string> = { rings: 'Ring', bricks: 'Brick', blocks: 'Block', mixed: 'Mixed' };

export const breakWallsDefinition: TemplateDefinition<'break-walls'> = {
  id: 'break-walls',
  name: 'Break the Walls',
  short: 'Break',
  description: 'Bouncing balls smash rings, bricks and blocks stage after stage',
  category: 'destruction',
  legacy: false,
  objectTypes: [...new Set(OBJECTS)],
  environments: ['circle', 'square', 'hexagon', 'octagon'],
  mechanics: ['destruction', 'multiply', 'particle-bursts', 'chain-reaction', 'checkpoints'],
  objectives: ['destroy-all'],
  defaults: {
    seed: 1313,
    gravity: 0,
    bounciness: 1,
    airDrag: 0,
    initialBalls: 2,
    ballRadius: 16,
    ballSpeed: 560,
    maxBalls: 40,
    ballCollisions: false,
    friction: 0.05,
    objectType: 'circle',
    difficulty: 'medium',
    layout: 'mixed',
    arenaShape: 'circle',
    wallHealth: 3,
    ballDamage: 1,
    powerUps: true,
    multiplyOnPowerUp: true,
    stages: 3,
  },
  fields: [
    sel(
      'layout',
      'Layout',
      [
        ['mixed', 'Mixed (a different layout each stage)'],
        ['rings', 'Rings of segments'],
        ['bricks', 'Brick wall'],
        ['blocks', 'Scattered blocks'],
      ],
      { restart: true },
    ),
    sel('arenaShape', 'Arena', ARENA_OPTIONS, { restart: true, section: 'environment' }),
    num('stages', 'Stages', 1, 5, 1, { restart: true }),
    num('wallHealth', 'Wall health', 1, 12, 1, { restart: true, help: 'later stages are tougher' }),
    num('ballDamage', 'Damage per hit', 0.5, 5, 0.5, { help: 'scaled automatically so the last wall falls near the end' }),
    tog('powerUps', 'Power-ups', { restart: true }),
    tog('multiplyOnPowerUp', 'Power-ups multiply balls (else double damage)', { restart: true, showIf: (v) => !!v.powerUps }),
  ],
  common: {
    initialBalls: { label: 'Balls', min: 1, max: 8 },
    maxBalls: { label: 'Max balls', min: 1, max: 60 },
    ballRadius: { label: 'Ball size', min: 8, max: 40 },
    gravity: { label: 'Gravity (0 = top-down)' },
  },
  durationRange: [25, 60],
  limits: { maxObjects: 60 },
  randomize(ctx) {
    const { rng, difficulty, avoidMechanics, avoidEnvironments } = ctx;
    const d = DIFF_SCALE[difficulty];
    const powerUps = rng.next() < 0.7;
    return {
      ...breakWallsDefinition.defaults,
      difficulty,
      layout: rng.pick(['mixed', 'mixed', 'rings', 'bricks', 'blocks'] as const),
      arenaShape: pickFresh(rng, ['circle', 'square', 'hexagon', 'octagon'] as const, avoidEnvironments),
      initialBalls: rng.int(1, 5),
      ballRadius: rng.int(11, 22),
      ballSpeed: Math.round(rng.range(480, 680) * d),
      maxBalls: rng.pick([24, 32, 40, 48]),
      objectType: pickObject(ctx, OBJECTS),
      ballCollisions: rng.next() < 0.35,
      stages: rng.int(2, 5),
      wallHealth: Math.max(1, Math.round(rng.int(2, 6) * d)),
      ballDamage: 1,
      powerUps,
      multiplyOnPowerUp: powerUps && rng.next() < (avoidMechanics.has('multiply') ? 0.35 : 0.65),
    };
  },
  describe(p) {
    const secondary: MechanicId[] = ['particle-bursts', 'chain-reaction'];
    if (p.powerUps && p.multiplyOnPowerUp) secondary.push('multiply');
    if (p.stages > 1) secondary.push('checkpoints');
    return {
      objective: 'destroy-all',
      primaryMechanic: 'destruction',
      secondaryMechanics: secondary,
      objectFamily: objectFamily(p.objectType),
      objectType: p.objectType,
      environmentType: `${p.arenaShape}-${p.layout}`,
      obstacles: [`layout-${p.layout}`, `stages-${p.stages}`, p.powerUps ? (p.multiplyOnPowerUp ? 'power-multiply' : 'power-damage') : ''].filter(Boolean).sort(),
      difficulty: p.difficulty,
      progression: p.stages > 1 ? 'stages' : 'steady',
      countBucket: countBucket(p.initialBalls, 1, 4),
    };
  },
  validate(p) {
    const e: string[] = [];
    if (p.stages < 1 || p.stages > 5) e.push('stages must be 1–5');
    if (p.wallHealth < 1 || p.wallHealth > 12) e.push('wall health must be 1–12');
    if (p.ballDamage <= 0) e.push('damage must be positive');
    if (p.initialBalls < 1 || p.initialBalls > 8) e.push('balls must be 1–8');
    if (p.ballRadius < 8 || p.ballRadius > 40) e.push('ball size must be 8–40');
    if (p.multiplyOnPowerUp && !p.powerUps) e.push('multiplying power-ups need power-ups enabled');
    if (p.ballSpeed < 150) e.push('balls are too slow to break walls');
    if (p.maxBalls < p.initialBalls) e.push('max balls is below the starting balls');
    return e;
  },
  conceptName(p) {
    return `${p.stages}-Stage ${LAYOUT_NAMES[p.layout]} Breaker${p.powerUps && p.multiplyOnPowerUp ? ' (Multiball)' : ''}`;
  },
  hooks() {
    return OBJECTIVE_HOOKS['destroy-all'];
  },
};
