import type { CutMultiplyParams } from '../../types/settings';
import type { MechanicId } from '../../engine/mechanics/registry';
import { OBJECTIVE_HOOKS } from '../../engine/mechanics/registry';
import { objectFamily } from '../../engine/objects/objects';
import { ARENA_OPTIONS, DIFF_SCALE, countBucket, num, pickFresh, pickObject, sel, tog, type TemplateDefinition } from '../../templates/types';

const OBJECTS = ['square', 'hexagon', 'triangle', 'pentagon', 'octagon', 'diamond', 'crystal', 'circle', 'fruit', 'planet', 'candy', 'bubble'] as const;
const CUTTER_NAMES: Record<CutMultiplyParams['cutterType'], string> = {
  rotating: 'Spinning Blade',
  laser: 'Laser',
  'multi-rotating': 'Multi-Blade',
  oscillating: 'Sliding Blade',
  orbit: 'Orbiting Blade',
};
const RULE_NAMES: Record<CutMultiplyParams['splitRule'], string> = {
  halves: 'Slice',
  thirds: 'Triple Split',
  smaller: 'Shrink Split',
  'shape-shift': 'Shape-Shift',
  'color-shift': 'Colour Split',
};
const SPEEDS: Record<CutMultiplyParams['cutterType'], [number, number]> = {
  rotating: [0.5, 1.6],
  laser: [0.6, 1.4],
  'multi-rotating': [0.8, 2],
  oscillating: [0.5, 1.3],
  orbit: [0.6, 1.5],
};

/** Scale factor and branch count of one split for a rule (used for the reachable-target estimate). */
export function splitFactor(rule: CutMultiplyParams['splitRule']): { k: number; branch: number } {
  if (rule === 'halves') return { k: Math.SQRT1_2, branch: 2 };
  if (rule === 'thirds') return { k: 0.62, branch: 3 };
  return { k: 0.76, branch: 2 };
}

/** Number of pieces the configuration can reach (Infinity with growth). */
export function cutCapacity(p: CutMultiplyParams): number {
  if (p.growth) return Infinity;
  const { k, branch } = splitFactor(p.splitRule);
  const levels = Math.max(0, Math.floor(Math.log(p.ballRadius / Math.max(1, p.minSize)) / Math.log(1 / k)));
  return Math.max(1, Math.floor(p.initialBalls)) * Math.pow(branch, levels);
}

export const cutMultiplyDefinition: TemplateDefinition<'cut-multiply'> = {
  id: 'cut-multiply',
  name: 'Cut & Multiply',
  short: 'Cut',
  description: 'Moving blades and lasers slice objects into ever more pieces',
  category: 'multiplication',
  legacy: false,
  objectTypes: [...OBJECTS],
  environments: ['circle', 'square', 'hexagon', 'octagon'],
  mechanics: ['split', 'moving-obstacles', 'growth', 'particle-bursts'],
  objectives: ['max-count'],
  defaults: {
    seed: 4242,
    gravity: 0,
    bounciness: 1,
    airDrag: 0,
    initialBalls: 2,
    ballRadius: 60,
    ballSpeed: 320,
    maxBalls: 360,
    ballCollisions: true,
    friction: 0.1,
    objectType: 'square',
    difficulty: 'medium',
    arenaShape: 'circle',
    cutterType: 'rotating',
    cutterCount: 1,
    cutterSpeed: 1,
    splitRule: 'halves',
    splitCondition: 'always',
    growth: false,
    minSize: 7,
    cooldown: 0.5,
  },
  fields: [
    sel('arenaShape', 'Arena', ARENA_OPTIONS, { restart: true, section: 'environment' }),
    sel('cutterType', 'Cutter', [
      ['rotating', 'Rotating blade(s) through the centre'],
      ['multi-rotating', 'Several spinning blades'],
      ['laser', 'Sweeping lasers'],
      ['oscillating', 'Sliding blades'],
      ['orbit', 'Orbiting blades'],
    ]),
    num('cutterCount', 'Cutters', 1, 4, 1),
    num('cutterSpeed', 'Cutter speed', 0.1, 4, 0.05, { unit: 'rad/s' }),
    sel('splitRule', 'Split rule', [
      ['halves', 'Slice in halves (polygons split geometrically)'],
      ['thirds', 'Three smaller pieces'],
      ['smaller', 'Two smaller copies'],
      ['shape-shift', 'Pieces change shape'],
      ['color-shift', 'Pieces change colour'],
    ]),
    sel('splitCondition', 'Split when', [
      ['always', 'Always'],
      ['fast', 'Only fast objects'],
      ['grown', 'Only grown objects (needs growth)'],
    ]),
    tog('growth', 'Pieces grow back over time', { restart: true }),
    num('minSize', 'Minimum piece size', 3, 30, 1, { unit: 'px' }),
    num('cooldown', 'Split cooldown', 0, 3, 0.05, { unit: 's' }),
  ],
  common: {
    initialBalls: { label: 'Starting objects', min: 1, max: 12 },
    ballRadius: { label: 'Starting size', min: 15, max: 110 },
    maxBalls: { label: 'Piece target / cap', min: 20, max: 400 },
    gravity: { label: 'Gravity (0 = top-down)' },
  },
  durationRange: [25, 55],
  limits: { maxObjects: 400 },
  randomize(ctx) {
    const { rng, difficulty, avoidMechanics, avoidEnvironments } = ctx;
    const d = DIFF_SCALE[difficulty];
    const cutterType = rng.pick(['rotating', 'rotating', 'multi-rotating', 'laser', 'oscillating', 'orbit'] as const);
    const growth = rng.next() < (avoidMechanics.has('growth') ? 0.15 : 0.35);
    const [s0, s1] = SPEEDS[cutterType];
    const splitRule = rng.pick(['halves', 'halves', 'thirds', 'smaller', 'shape-shift', 'color-shift'] as const);
    const cond = growth && rng.next() < 0.4 ? 'grown' : rng.next() < 0.2 ? 'fast' : 'always';
    return {
      ...cutMultiplyDefinition.defaults,
      difficulty,
      initialBalls: rng.int(1, 5),
      ballRadius: rng.int(42, 76),
      ballSpeed: Math.round(rng.range(260, 420) * d),
      maxBalls: rng.pick([200, 256, 300, 360, 400]),
      objectType: pickObject(ctx, splitRule === 'halves' ? OBJECTS.slice(0, 7) : OBJECTS),
      arenaShape: pickFresh(rng, ['circle', 'square', 'hexagon', 'octagon'] as const, avoidEnvironments),
      cutterType,
      cutterCount: cutterType === 'rotating' ? rng.int(1, 3) : rng.int(1, 5),
      cutterSpeed: Math.round(rng.range(s0, s1) * d * 100) / 100,
      splitRule,
      splitCondition: cond,
      growth,
      minSize: rng.int(4, 8),
      cooldown: Math.round(rng.range(0.3, 0.9) * 100) / 100,
      ballCollisions: rng.next() < 0.75,
    };
  },
  describe(p) {
    const secondary: MechanicId[] = ['moving-obstacles', 'particle-bursts'];
    if (p.growth) secondary.push('growth');
    return {
      objective: 'max-count',
      primaryMechanic: 'split',
      secondaryMechanics: secondary,
      objectFamily: objectFamily(p.objectType),
      objectType: p.objectType,
      environmentType: `${p.arenaShape}-arena`,
      obstacles: [`cutter-${p.cutterType}`, `cutters-${p.cutterCount}`, `rule-${p.splitRule}`, `when-${p.splitCondition}`].sort(),
      difficulty: p.difficulty,
      progression: 'accelerating',
      countBucket: countBucket(Math.min(p.maxBalls, cutCapacity(p)), 60, 250),
    };
  },
  validate(p) {
    const e: string[] = [];
    if (p.cutterCount < 1 || p.cutterCount > 4) e.push('cutters must be 1–4');
    if (p.cutterSpeed <= 0) e.push('cutters must move');
    if (p.splitCondition === 'grown' && !p.growth) e.push('"only grown objects" needs growth enabled');
    if (p.minSize >= p.ballRadius * 0.7) e.push('objects are too small to split even once');
    if (p.initialBalls < 1 || p.initialBalls > 12) e.push('starting objects must be 1–12');
    if (p.initialBalls * Math.PI * p.ballRadius * p.ballRadius > Math.PI * 470 * 470 * 0.35) e.push('starting objects fill more than 35% of the arena');
    if (p.ballSpeed < 60) e.push('objects are too slow');
    if (p.maxBalls < 20) e.push('piece target is too low');
    return e;
  },
  conceptName(p) {
    return `${p.cutterCount > 1 ? `${p.cutterCount}× ` : ''}${CUTTER_NAMES[p.cutterType]} ${RULE_NAMES[p.splitRule]}`;
  },
  hooks() {
    return [...OBJECTIVE_HOOKS['max-count'], 'How many pieces will there be?'];
  },
};
