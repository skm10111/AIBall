import type { BallEscapeParams, BallMultiplierParams, CrushDoubleParams, Difficulty } from '../types/settings';
import { OBJECTIVE_HOOKS, type MechanicId } from '../engine/mechanics/registry';
import { countBucket, pickFresh, type TemplateDefinition } from './types';

/**
 * Catalog entries for the three V1 templates. Their settings fields stay in settings/schema.ts and their
 * simulations keep the original circle engine, so saved V1 settings reproduce exactly.
 */

export const LEGACY_DEFAULTS = {
  'ball-multiplier': {
    seed: 1234,
    gravity: 400,
    bounciness: 1,
    airDrag: 0,
    initialBalls: 1,
    ballRadius: 14,
    ballSpeed: 650,
    maxBalls: 1500,
    ballCollisions: true,
    boundaryShape: 'circle',
    boundarySize: 92,
    boundaryThickness: 10,
    multiplyOn: 'wall',
    multiplyFactor: 2,
    cooldown: 2.5,
    objectRadius: 70,
  } satisfies BallMultiplierParams as BallMultiplierParams,
  'ball-escape': {
    seed: 4242,
    gravity: 500,
    bounciness: 1,
    airDrag: 0,
    initialBalls: 1,
    ballRadius: 16,
    ballSpeed: 500,
    maxBalls: 50,
    ballCollisions: true,
    ringCount: 12,
    innerRadius: 110,
    ringSpacing: 32,
    ringThickness: 8,
    gapSize: 40,
    rotationSpeed: 60,
    rotationDirection: 'alternating',
    speedIncrement: 6,
    ringColorMode: 'rainbow',
    ringColor: '#4cc9f0',
    disappearOnEscape: true,
    respawnOnEscape: true,
    regenerateRings: true,
  } satisfies BallEscapeParams as BallEscapeParams,
  'crush-double': {
    seed: 777,
    gravity: 1200,
    bounciness: 0.6,
    airDrag: 0.1,
    initialBalls: 6,
    ballRadius: 22,
    ballSpeed: 300,
    maxBalls: 800,
    ballCollisions: true,
    containerWidth: 92,
    containerHeight: 70,
    multiplyFactor: 2,
    pressWidth: 45,
    pressSpeed: 1100,
    pressInterval: 1.2,
    pressDistance: 85,
    triggerMode: 'squeeze',
    pressColor: '#9aa4b8',
  } satisfies CrushDoubleParams as CrushDoubleParams,
};

const speedDifficulty = (v: number, lo: number, hi: number): Difficulty => (v < lo ? 'easy' : v > hi ? 'hard' : 'medium');

export const ballMultiplierDefinition: TemplateDefinition<'ball-multiplier'> = {
  id: 'ball-multiplier',
  name: 'Ball Multiplier',
  short: 'Multiplier',
  description: 'Balls multiply on every wall or object hit',
  category: 'multiplication',
  legacy: true,
  objectTypes: ['circle'],
  environments: ['circle', 'rectangle'],
  mechanics: ['multiply', 'bumpers'],
  objectives: ['max-count'],
  defaults: LEGACY_DEFAULTS['ball-multiplier'],
  fields: [],
  appearance: { trails: true },
  durationRange: [20, 45],
  limits: { maxObjects: 5000 },
  randomize({ rng, avoidEnvironments }) {
    const multiplyOn = rng.next() < 0.5 ? 'object' : 'wall';
    return {
      ...LEGACY_DEFAULTS['ball-multiplier'],
      boundaryShape: pickFresh(rng, ['circle', 'rectangle'] as const, avoidEnvironments),
      multiplyOn,
      multiplyFactor: rng.pick([2, 2, 3]),
      cooldown: Math.round(rng.range(1.2, 3.5) * 10) / 10,
      gravity: rng.pick([0, 250, 400, 700]),
      ballRadius: rng.int(9, 16),
      ballSpeed: rng.int(450, 800),
      initialBalls: rng.int(1, 4),
      maxBalls: rng.pick([600, 1000, 1500]),
      objectRadius: rng.int(50, 110),
    };
  },
  describe(p) {
    const secondary: MechanicId[] = p.multiplyOn === 'object' ? ['bumpers'] : [];
    if (p.gravity === 0) secondary.push('gravity-switch');
    return {
      objective: 'max-count',
      primaryMechanic: 'multiply',
      secondaryMechanics: p.gravity === 0 ? secondary.filter((m) => m !== 'gravity-switch') : secondary,
      objectFamily: 'geometric',
      objectType: 'circle',
      environmentType: `${p.boundaryShape}-arena`,
      obstacles: [p.multiplyOn === 'object' ? 'multiplier-object' : 'walls', `factor-${p.multiplyFactor}`, p.gravity === 0 ? 'zero-g' : 'gravity'].sort(),
      difficulty: speedDifficulty(p.ballSpeed, 550, 720),
      progression: 'exponential',
      countBucket: countBucket(p.maxBalls, 600, 1200),
    };
  },
  validate(p) {
    const e: string[] = [];
    if (p.multiplyFactor < 1) e.push('factor must be ≥ 1');
    if (p.maxBalls > 5000) e.push('max balls above 5000');
    return e;
  },
  conceptName(p) {
    return `${p.boundaryShape === 'circle' ? 'Circle' : 'Box'} ${p.multiplyOn === 'object' ? 'Multiplier Core' : 'Bounce'} ×${p.multiplyFactor}`;
  },
  hooks: () => OBJECTIVE_HOOKS['max-count'],
};

export const ballEscapeDefinition: TemplateDefinition<'ball-escape'> = {
  id: 'ball-escape',
  name: 'Ball Escape',
  short: 'Escape',
  description: 'Escape through gaps in rotating rings',
  category: 'escape',
  legacy: true,
  objectTypes: ['circle'],
  environments: ['concentric-rings'],
  mechanics: ['rotating-boundary', 'destruction'],
  objectives: ['escape-all'],
  defaults: LEGACY_DEFAULTS['ball-escape'],
  fields: [],
  durationRange: [30, 60],
  limits: { maxObjects: 50 },
  randomize({ rng }) {
    return {
      ...LEGACY_DEFAULTS['ball-escape'],
      ringCount: rng.int(7, 16),
      ringSpacing: rng.int(28, 40),
      gapSize: rng.int(32, 55),
      rotationSpeed: rng.int(35, 90),
      rotationDirection: rng.pick(['clockwise', 'anticlockwise', 'alternating'] as const),
      speedIncrement: rng.int(-6, 10),
      initialBalls: rng.int(1, 3),
      ballRadius: rng.int(12, 18),
      disappearOnEscape: rng.next() < 0.7,
    };
  },
  describe(p) {
    return {
      objective: 'escape-all',
      primaryMechanic: 'rotating-boundary',
      secondaryMechanics: p.disappearOnEscape ? ['destruction'] : [],
      objectFamily: 'geometric',
      objectType: 'circle',
      environmentType: 'concentric-rings',
      obstacles: [`rot-${p.rotationDirection}`, p.ringCount > 11 ? 'many-rings' : 'few-rings'].sort(),
      difficulty: speedDifficulty(p.rotationSpeed - p.gapSize / 2, 25, 50),
      progression: 'layers',
      countBucket: countBucket(p.initialBalls, 1, 3),
    };
  },
  validate(p) {
    const e: string[] = [];
    if (p.gapSize < 10) e.push('gap too small');
    return e;
  },
  conceptName(p) {
    return `${p.ringCount}-Ring ${p.rotationDirection === 'alternating' ? 'Counter-Spin' : 'Spinning'} Escape`;
  },
  hooks: () => OBJECTIVE_HOOKS['first-escape'],
};

export const crushDoubleDefinition: TemplateDefinition<'crush-double'> = {
  id: 'crush-double',
  name: 'Crush & Double',
  short: 'Crush',
  description: 'A press squeezes balls into two',
  category: 'multiplication',
  legacy: true,
  objectTypes: ['circle'],
  environments: ['press-container'],
  mechanics: ['multiply', 'moving-obstacles'],
  objectives: ['max-count'],
  defaults: LEGACY_DEFAULTS['crush-double'],
  fields: [],
  appearance: { boundaryColor: '#c7d2fe' },
  durationRange: [20, 45],
  limits: { maxObjects: 800 },
  randomize({ rng }) {
    return {
      ...LEGACY_DEFAULTS['crush-double'],
      multiplyFactor: rng.pick([2, 2, 3]),
      pressWidth: rng.int(30, 70),
      pressInterval: Math.round(rng.range(0.8, 1.8) * 10) / 10,
      initialBalls: rng.int(3, 9),
      ballRadius: rng.int(16, 26),
      triggerMode: rng.pick(['squeeze', 'contact'] as const),
    };
  },
  describe(p) {
    return {
      objective: 'max-count',
      primaryMechanic: 'multiply',
      secondaryMechanics: ['moving-obstacles'],
      objectFamily: 'geometric',
      objectType: 'circle',
      environmentType: 'press-container',
      obstacles: ['press', `trigger-${p.triggerMode}`, `factor-${p.multiplyFactor}`].sort(),
      difficulty: speedDifficulty(1 / p.pressInterval, 0.7, 1.1),
      progression: 'cycles',
      countBucket: countBucket(p.initialBalls, 4, 8),
    };
  },
  validate(p) {
    const e: string[] = [];
    if (p.pressInterval < 0.1) e.push('press interval too short');
    return e;
  },
  conceptName(p) {
    return `Hydraulic Press ×${p.multiplyFactor} (${p.triggerMode})`;
  },
  hooks: () => OBJECTIVE_HOOKS['max-count'],
};
