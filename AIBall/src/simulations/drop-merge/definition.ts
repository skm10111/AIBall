import type { DropMergeParams, EvolutionTheme } from '../../types/settings';
import type { MechanicId } from '../../engine/mechanics/registry';
import { OBJECTIVE_HOOKS } from '../../engine/mechanics/registry';
import { EVOLUTIONS, objectFamily } from '../../engine/objects/objects';
import { DIFF_SCALE, countBucket, num, pickFresh, sel, tog, type TemplateDefinition } from '../../templates/types';

const THEMES: EvolutionTheme[] = ['fruit', 'space', 'geometry', 'candy', 'gems', 'flowers', 'bubbles', 'creatures', 'orbs'];
const THEME_NAMES: Record<EvolutionTheme, string> = {
  fruit: 'Fruit',
  space: 'Cosmic',
  geometry: 'Shape',
  candy: 'Candy',
  gems: 'Gem',
  flowers: 'Flower',
  bubbles: 'Bubble',
  creatures: 'Creature',
  orbs: 'Orb',
};
const CONTAINER_NAMES: Record<DropMergeParams['containerShape'], string> = { circle: 'Bowl', square: 'Box', hexagon: 'Hex', cup: 'Cup' };

export const dropMergeDefinition: TemplateDefinition<'drop-merge'> = {
  id: 'drop-merge',
  name: 'Drop & Merge',
  short: 'Merge',
  description: 'Drop objects into a container; equal ones merge into the next evolution',
  category: 'merge',
  legacy: false,
  objectTypes: ['fruit', 'planet', 'circle', 'candy', 'diamond', 'bubble', 'emoji'],
  environments: ['circle', 'square', 'hexagon', 'cup'],
  mechanics: ['merge', 'rotating-boundary', 'particle-bursts', 'destruction'],
  objectives: ['final-evolution'],
  defaults: {
    seed: 777,
    gravity: 1500,
    bounciness: 0.2,
    airDrag: 0,
    initialBalls: 0,
    ballRadius: 22,
    ballSpeed: 0,
    maxBalls: 150,
    ballCollisions: true,
    friction: 0.45,
    objectType: 'fruit',
    difficulty: 'medium',
    evolution: 'fruit',
    containerShape: 'cup',
    rotatingContainer: false,
    rotationSpeed: 0,
    dropRate: 2,
    dropMode: 'random',
    overflowMode: 'clear-low',
    maxDropLevel: 2,
  },
  fields: [
    sel(
      'evolution',
      'Evolution chain',
      THEMES.map((t) => [t, `${THEME_NAMES[t]} (${EVOLUTIONS[t].length} levels)`]),
      { restart: true },
    ),
    sel(
      'containerShape',
      'Container',
      [
        ['cup', 'Open cup'],
        ['circle', 'Round bowl'],
        ['square', 'Square box'],
        ['hexagon', 'Hexagon'],
      ],
      { restart: true, section: 'environment' },
    ),
    tog('rotatingContainer', 'Rotating container', { restart: true, section: 'environment', showIf: (v) => v.containerShape !== 'cup' }),
    num('rotationSpeed', 'Rotation speed', -90, 90, 1, { restart: true, unit: '°/s', section: 'environment', showIf: (v) => !!v.rotatingContainer && v.containerShape !== 'cup' }),
    num('dropRate', 'Drops per second', 0.3, 5, 0.1),
    sel('dropMode', 'Drop position', [
      ['random', 'Random'],
      ['smart', 'Smart (aims at a matching object)'],
      ['sweep', 'Sweeping'],
    ]),
    sel('overflowMode', 'When full', [
      ['clear-low', 'Clear the lowest level'],
      ['none', 'Pause dropping'],
      ['end', 'End the run'],
    ]),
    num('maxDropLevel', 'Highest dropped level', 0, 4, 1, { help: '0 = only the first level drops' }),
  ],
  common: {
    initialBalls: { hidden: true },
    ballSpeed: { hidden: true },
    objectType: { hidden: true },
    ballRadius: { label: 'First level size', min: 10, max: 40 },
    maxBalls: { label: 'Max objects', min: 20, max: 180 },
  },
  durationRange: [30, 60],
  limits: { maxObjects: 180 },
  randomize(ctx) {
    const { rng, difficulty, allowedObjects, avoidEnvironments } = ctx;
    const d = DIFF_SCALE[difficulty];
    const allowed = allowedObjects.length ? THEMES.filter((t) => EVOLUTIONS[t].some((l) => allowedObjects.includes(l.kind))) : THEMES;
    const evolution = rng.pick(allowed.length ? allowed : THEMES);
    const containerShape = pickFresh(rng, ['cup', 'cup', 'circle', 'square', 'hexagon'] as const, avoidEnvironments);
    const rotating = containerShape !== 'cup' && rng.next() < 0.45;
    const n = EVOLUTIONS[evolution].length;
    return {
      ...dropMergeDefinition.defaults,
      difficulty,
      evolution,
      objectType: EVOLUTIONS[evolution][0].kind,
      containerShape,
      rotatingContainer: rotating,
      rotationSpeed: rotating ? rng.pick([-1, 1]) * rng.int(10, 40) : 0,
      ballRadius: rng.int(n >= 9 ? 16 : 19, n >= 9 ? 22 : 28),
      gravity: rng.int(1200, 1900),
      dropRate: Math.round(rng.range(1.4, 2.6) * (2 - d) * 10) / 10,
      dropMode: rng.pick(['random', 'random', 'smart', 'sweep'] as const),
      overflowMode: rng.pick(['clear-low', 'clear-low', 'none', 'end'] as const),
      maxDropLevel: Math.min(n - 2, rng.int(1, 4)),
      maxBalls: 150,
    };
  },
  describe(p) {
    const secondary: MechanicId[] = ['particle-bursts'];
    if (p.rotatingContainer) secondary.push('rotating-boundary');
    if (p.overflowMode === 'clear-low') secondary.push('destruction');
    const chain = EVOLUTIONS[p.evolution] ?? EVOLUTIONS.fruit;
    return {
      objective: 'final-evolution',
      primaryMechanic: 'merge',
      secondaryMechanics: secondary,
      objectFamily: objectFamily(chain[0].kind),
      objectType: `evolution-${p.evolution}`,
      environmentType: `${p.containerShape}-container`,
      obstacles: [`drop-${p.dropMode}`, `overflow-${p.overflowMode}`, `droplevel-${p.maxDropLevel}`].sort(),
      difficulty: p.difficulty,
      progression: 'evolution',
      countBucket: countBucket(chain.length, 6, 9),
    };
  },
  validate(p) {
    const e: string[] = [];
    const chain = EVOLUTIONS[p.evolution];
    if (!chain) e.push('unknown evolution chain');
    if (p.containerShape === 'cup' && p.rotatingContainer) e.push('an open cup cannot rotate');
    if (p.rotatingContainer && p.rotationSpeed === 0) e.push('rotation speed is 0');
    if (p.dropRate < 0.3 || p.dropRate > 5) e.push('drop rate must be 0.3–5 per second');
    if (chain && p.maxDropLevel > chain.length - 2) e.push('the highest dropped level must be below the last two levels');
    if (p.gravity < 200) e.push('gravity is too weak for dropping');
    if (p.ballRadius < 10 || p.ballRadius > 40) e.push('first level size must be 10–40');
    return e;
  },
  conceptName(p) {
    return `${THEME_NAMES[p.evolution]} ${CONTAINER_NAMES[p.containerShape]} Merge${p.rotatingContainer ? ' (Spinning)' : ''}`;
  },
  hooks(p) {
    const chain = EVOLUTIONS[p.evolution] ?? EVOLUTIONS.fruit;
    return [...OBJECTIVE_HOOKS['final-evolution'], `Can we make a ${chain[chain.length - 1].name}?`];
  },
};
