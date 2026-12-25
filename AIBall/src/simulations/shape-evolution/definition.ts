import type { ShapeEvolutionParams } from '../../types/settings';
import type { MechanicId, ObjectiveId } from '../../engine/mechanics/registry';
import { OBJECTIVE_HOOKS } from '../../engine/mechanics/registry';
import { OBJECTS, SHAPE_SEQUENCES, objectFamily } from '../../engine/objects/objects';
import { ARENA_OPTIONS, DIFF_SCALE, countBucket, num, pickFresh, sel, type TemplateDefinition } from '../../templates/types';

const TRIGGERS: ShapeEvolutionParams['trigger'][] = ['wall', 'collision', 'gate', 'zone', 'collect', 'rotation', 'speed'];
const TRIGGER_NAMES: Record<ShapeEvolutionParams['trigger'], string> = {
  wall: 'Bounce',
  collision: 'Crash',
  gate: 'Gate',
  zone: 'Zone',
  collect: 'Collector',
  rotation: 'Spin',
  speed: 'Speed',
};
const HITS: Record<ShapeEvolutionParams['trigger'], [number, number]> = {
  wall: [2, 5],
  collision: [2, 4],
  gate: [2, 5],
  zone: [2, 5],
  collect: [1, 4],
  rotation: [2, 5],
  speed: [1, 4],
};
const SEQ_NAMES: Record<ShapeEvolutionParams['sequence'], string> = { polygon: 'Polygon', gems: 'Gem', stars: 'Star', organic: 'Organic' };
const OBJECTIVES: Record<ShapeEvolutionParams['objective'], ObjectiveId> = { 'first-final': 'final-evolution', 'all-evolve': 'all-evolve', 'most-evolved': 'most-evolved' };
const TRIGGER_MECHANIC: Record<ShapeEvolutionParams['trigger'], MechanicId> = {
  wall: 'particle-bursts',
  collision: 'particle-bursts',
  gate: 'checkpoints',
  zone: 'scoring',
  collect: 'collection',
  rotation: 'particle-bursts',
  speed: 'speed-boost',
};

export const shapeEvolutionDefinition: TemplateDefinition<'shape-evolution'> = {
  id: 'shape-evolution',
  name: 'Shape Evolution',
  short: 'Evolve',
  description: 'Shapes evolve through a sequence of forms; who reaches the final form first?',
  category: 'transformation',
  legacy: false,
  objectTypes: ['circle', 'triangle', 'square', 'pentagon', 'hexagon', 'star', 'crystal', 'diamond', 'octagon', 'bubble', 'fruit', 'planet', 'emoji'],
  environments: ['circle', 'square', 'hexagon', 'octagon'],
  mechanics: ['shape-transform', 'checkpoints', 'collection', 'speed-boost', 'scoring', 'particle-bursts'],
  objectives: ['final-evolution', 'all-evolve', 'most-evolved'],
  defaults: {
    seed: 909,
    gravity: 0,
    bounciness: 1,
    airDrag: 0,
    initialBalls: 4,
    ballRadius: 32,
    ballSpeed: 380,
    maxBalls: 6,
    ballCollisions: true,
    friction: 0.3,
    objectType: 'circle',
    difficulty: 'medium',
    arenaShape: 'circle',
    sequence: 'polygon',
    trigger: 'wall',
    objective: 'first-final',
    hitsPerStage: 3,
  },
  fields: [
    sel('arenaShape', 'Arena', ARENA_OPTIONS, { restart: true, section: 'environment' }),
    sel(
      'sequence',
      'Shape sequence',
      (Object.keys(SHAPE_SEQUENCES) as ShapeEvolutionParams['sequence'][]).map((k) => [k, `${SEQ_NAMES[k]}: ${SHAPE_SEQUENCES[k].map((o) => OBJECTS[o].name).join(' → ')}`]),
      { restart: true },
    ),
    sel(
      'trigger',
      'Evolves on',
      [
        ['wall', 'Wall hits'],
        ['collision', 'Collisions with other shapes'],
        ['gate', 'Passing gates'],
        ['zone', 'Time inside zones'],
        ['collect', 'Collecting orbs'],
        ['rotation', 'Full spins'],
        ['speed', 'Speed boosts'],
      ],
      { restart: true },
    ),
    sel(
      'objective',
      'Objective',
      [
        ['first-final', 'First to the final form wins'],
        ['all-evolve', 'Everyone must evolve'],
        ['most-evolved', 'Most evolved at the end'],
      ],
      { restart: true },
    ),
    num('hitsPerStage', 'Triggers per stage', 1, 10, 1, { help: 'progress per trigger adapts to the video length' }),
  ],
  common: {
    initialBalls: { label: 'Shapes', min: 2, max: 6 },
    maxBalls: { hidden: true },
    objectType: { hidden: true },
    ballRadius: { label: 'Shape size', min: 12, max: 60 },
    gravity: { label: 'Gravity (0 = top-down)' },
  },
  durationRange: [45, 62],
  limits: { maxObjects: 6 },
  randomize(ctx) {
    const { rng, difficulty, avoidMechanics, avoidEnvironments } = ctx;
    const d = DIFF_SCALE[difficulty];
    const fresh = TRIGGERS.filter((t) => !avoidMechanics.has(TRIGGER_MECHANIC[t]));
    const trigger = rng.pick(fresh.length ? fresh : TRIGGERS);
    const [h0, h1] = HITS[trigger];
    const n = trigger === 'collision' ? rng.int(3, 7) : rng.int(2, 7);
    const sequence = rng.pick(Object.keys(SHAPE_SEQUENCES) as ShapeEvolutionParams['sequence'][]);
    return {
      ...shapeEvolutionDefinition.defaults,
      difficulty,
      initialBalls: n,
      ballRadius: rng.int(n > 4 ? 24 : 28, n > 4 ? 34 : 42),
      ballSpeed: Math.round(rng.range(300, 450) * d),
      objectType: SHAPE_SEQUENCES[sequence][0],
      maxBalls: 6,
      arenaShape: pickFresh(rng, ['circle', 'square', 'hexagon', 'octagon'] as const, avoidEnvironments),
      sequence,
      trigger,
      objective: rng.pick(['first-final', 'first-final', 'all-evolve', 'most-evolved'] as const),
      hitsPerStage: rng.int(h0, h1 + 1),
    };
  },
  describe(p) {
    const secondary: MechanicId[] = [TRIGGER_MECHANIC[p.trigger]];
    if (!secondary.includes('particle-bursts')) secondary.push('particle-bursts');
    return {
      objective: OBJECTIVES[p.objective],
      primaryMechanic: 'shape-transform',
      secondaryMechanics: secondary,
      objectFamily: objectFamily(SHAPE_SEQUENCES[p.sequence]?.[1] ?? 'circle'),
      objectType: `sequence-${p.sequence}`,
      environmentType: `${p.arenaShape}-arena`,
      obstacles: [`trigger-${p.trigger}`, `hits-${p.hitsPerStage}`].sort(),
      difficulty: p.difficulty,
      progression: 'stages',
      countBucket: countBucket(p.initialBalls, 2, 5),
    };
  },
  validate(p) {
    const e: string[] = [];
    if (!SHAPE_SEQUENCES[p.sequence]) e.push('unknown shape sequence');
    if (p.initialBalls < 2 || p.initialBalls > 6) e.push('shapes must be 2–6');
    if (p.trigger === 'collision' && p.initialBalls < 3) e.push('collision evolution needs at least 3 shapes');
    if (p.hitsPerStage < 1 || p.hitsPerStage > 10) e.push('triggers per stage must be 1–10');
    if (p.ballRadius < 12 || p.ballRadius > 60) e.push('shape size must be 12–60');
    if (p.ballSpeed < 80) e.push('shapes are too slow');
    return e;
  },
  conceptName(p) {
    return `${TRIGGER_NAMES[p.trigger]} ${SEQ_NAMES[p.sequence]} Evolution${p.objective === 'all-evolve' ? ' (Everyone)' : ''}`;
  },
  hooks(p) {
    return OBJECTIVE_HOOKS[OBJECTIVES[p.objective]];
  },
};
