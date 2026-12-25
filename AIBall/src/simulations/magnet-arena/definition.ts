import type { MagnetArenaParams } from '../../types/settings';
import type { MechanicId } from '../../engine/mechanics/registry';
import { OBJECTIVE_HOOKS } from '../../engine/mechanics/registry';
import { objectFamily } from '../../engine/objects/objects';
import { ARENA_OPTIONS, DIFF_SCALE, countBucket, num, pickFresh, pickObject, sel, tog, type TemplateDefinition } from '../../templates/types';

const OBJECTS = ['circle', 'hexagon', 'square', 'octagon', 'ring', 'diamond', 'planet', 'crystal'] as const;
const OBJECTIVE_NAMES: Record<MagnetArenaParams['objective'], string> = { collect: 'Collector', cluster: 'Cluster', teams: 'Team Pull' };
const MOTION_NAMES: Record<MagnetArenaParams['magnetMotion'], string> = { static: 'Fixed', orbit: 'Orbiting', patrol: 'Roaming' };

export const magnetArenaDefinition: TemplateDefinition<'magnet-arena'> = {
  id: 'magnet-arena',
  name: 'Magnet Arena',
  short: 'Magnets',
  description: 'Magnets with flipping polarity fight over metal objects',
  category: 'forces',
  legacy: false,
  objectTypes: [...OBJECTS],
  environments: ['circle', 'square', 'hexagon', 'octagon'],
  mechanics: ['magnet-attract', 'magnet-repel', 'collection', 'moving-obstacles', 'color-transform', 'scoring'],
  objectives: ['collect-most', 'cluster'],
  defaults: {
    seed: 4242,
    gravity: 0,
    bounciness: 0.7,
    airDrag: 0.2,
    initialBalls: 70,
    ballRadius: 13,
    ballSpeed: 220,
    maxBalls: 250,
    ballCollisions: true,
    friction: 0.2,
    objectType: 'hexagon',
    difficulty: 'medium',
    arenaShape: 'circle',
    magnets: 3,
    magnetMotion: 'orbit',
    strength: 900,
    polarityFlip: 6,
    zones: false,
    objective: 'collect',
  },
  fields: [
    num('magnets', 'Magnets', 2, 6, 1, { restart: true }),
    sel(
      'magnetMotion',
      'Magnet motion',
      [
        ['static', 'Fixed'],
        ['orbit', 'Orbit the centre'],
        ['patrol', 'Roam the arena'],
      ],
      { restart: true },
    ),
    num('strength', 'Magnet strength', 100, 3000, 50),
    num('polarityFlip', 'Polarity flip every', 0, 20, 0.5, { unit: 's', help: '0 = never flip' }),
    tog('zones', 'Swirl zones', { restart: true, section: 'environment' }),
    sel('arenaShape', 'Arena', ARENA_OPTIONS, { restart: true, section: 'environment' }),
    sel(
      'objective',
      'Objective',
      [
        ['collect', 'Collect the most'],
        ['cluster', 'Biggest cluster'],
        ['teams', 'Pull in your team'],
      ],
      { restart: true },
    ),
  ],
  common: { initialBalls: { label: 'Metal objects', min: 4, max: 200 }, gravity: { label: 'Gravity (0 = top-down)' } },
  durationRange: [45, 60],
  limits: { maxObjects: 250 },
  randomize(ctx) {
    const { rng, difficulty, avoidMechanics, avoidEnvironments } = ctx;
    const d = DIFF_SCALE[difficulty];
    const magnets = rng.pick([2, 3, 3, 4, 4, 5, 6]);
    const objective = rng.pick(['collect', 'collect', 'cluster', 'teams'] as const);
    const flipChance = avoidMechanics.has('magnet-repel') ? 0.35 : 0.75;
    return {
      ...magnetArenaDefinition.defaults,
      difficulty,
      magnets,
      objective,
      initialBalls: objective === 'teams' ? magnets * rng.int(6, 14) : rng.int(40, 120),
      ballRadius: rng.int(10, 16),
      ballSpeed: Math.round(rng.range(150, 320) * d),
      objectType: pickObject(ctx, OBJECTS),
      arenaShape: pickFresh(rng, ['circle', 'square', 'hexagon', 'octagon'] as const, avoidEnvironments),
      magnetMotion: pickFresh(rng, ['static', 'orbit', 'orbit', 'patrol'] as const, avoidMechanics.has('moving-obstacles') ? new Set(['orbit', 'patrol']) : new Set()),
      strength: Math.round(rng.range(600, 1500) / 50) * 50,
      polarityFlip: rng.next() < flipChance ? Math.round(rng.range(3, 9) * 2) / 2 : 0,
      zones: rng.next() < 0.4,
      airDrag: Math.round(rng.range(0.1, 0.35) * 100) / 100,
      maxBalls: 250,
    };
  },
  describe(p) {
    const secondary: MechanicId[] = [];
    if (p.polarityFlip > 0) secondary.push('magnet-repel');
    if (p.magnetMotion !== 'static') secondary.push('moving-obstacles');
    if (p.objective === 'cluster') secondary.push('color-transform');
    else secondary.push('collection');
    return {
      objective: p.objective === 'cluster' ? 'cluster' : 'collect-most',
      primaryMechanic: 'magnet-attract',
      secondaryMechanics: secondary,
      objectFamily: objectFamily(p.objectType),
      objectType: p.objectType,
      environmentType: `${p.arenaShape}-arena`,
      obstacles: [`magnets-${p.magnetMotion}`, p.zones ? 'swirl-zones' : '', `objective-${p.objective}`].filter(Boolean).sort(),
      difficulty: p.difficulty,
      progression: p.polarityFlip > 0 ? 'phases' : 'steady',
      countBucket: countBucket(p.initialBalls, 40, 100),
    };
  },
  validate(p) {
    const e: string[] = [];
    if (p.magnets < 2 || p.magnets > 6) e.push('magnets must be 2–6');
    if (p.initialBalls < 4) e.push('need at least 4 objects');
    if (p.initialBalls > p.maxBalls) e.push('more objects than the maximum');
    if (p.strength <= 0) e.push('magnet strength must be positive');
    if (p.polarityFlip !== 0 && p.polarityFlip < 1) e.push('polarity flips faster than 1 s are unreadable');
    const area = Math.PI * 420 * 420;
    if (p.initialBalls * Math.PI * p.ballRadius * p.ballRadius > area * 0.35) e.push('objects fill more than 35% of the arena');
    if (p.objective === 'teams' && p.initialBalls < p.magnets * 2) e.push('each team needs at least 2 objects');
    return e;
  },
  conceptName(p) {
    return `${MOTION_NAMES[p.magnetMotion]} ${p.magnets}-Magnet ${OBJECTIVE_NAMES[p.objective]}${p.polarityFlip > 0 ? ' Flip' : ''}`;
  },
  hooks(p) {
    return OBJECTIVE_HOOKS[p.objective === 'cluster' ? 'cluster' : 'collect-most'];
  },
};
