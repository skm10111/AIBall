import type { ObjectKind, PortalMazeParams } from '../../types/settings';
import type { MechanicId } from '../../engine/mechanics/registry';
import { OBJECTIVE_HOOKS } from '../../engine/mechanics/registry';
import { objectFamily } from '../../engine/objects/objects';
import { countBucket, num, pickObject, sel, tog, type TemplateDefinition } from '../../templates/types';

const OBJECTS: readonly ObjectKind[] = ['circle', 'emoji', 'planet', 'candy', 'fruit', 'bubble', 'ring'];

function mechanicsOf(p: PortalMazeParams): MechanicId[] {
  const m: MechanicId[] = [];
  if (p.portalPairs > 0) m.push('teleport');
  if (p.movingWalls) m.push('moving-gates');
  if (p.rotatingGates) m.push('moving-obstacles');
  if (p.collectibles) m.push('collection');
  if (p.checkpoints) m.push('checkpoints');
  return m;
}

function sizeName(p: PortalMazeParams): string {
  const n = p.cols * p.rows;
  return n <= 40 ? 'Mini' : n <= 90 ? '' : 'Mega';
}

export const portalMazeDefinition: TemplateDefinition<'portal-maze'> = {
  id: 'portal-maze',
  name: 'Portal Maze',
  short: 'Maze',
  description: 'Racers navigate a generated maze with portals and moving walls — first to the exit wins',
  category: 'puzzle',
  legacy: false,
  objectTypes: OBJECTS,
  environments: ['small-maze', 'medium-maze', 'large-maze'],
  mechanics: ['teleport', 'moving-gates', 'moving-obstacles', 'collection', 'checkpoints'],
  objectives: ['reach-exit'],
  defaults: {
    seed: 2404,
    gravity: 0,
    bounciness: 0.4,
    airDrag: 0,
    initialBalls: 4,
    ballRadius: 14,
    ballSpeed: 300,
    maxBalls: 6,
    ballCollisions: true,
    friction: 0.05,
    objectType: 'circle',
    difficulty: 'medium',
    cols: 7,
    rows: 10,
    portalPairs: 2,
    movingWalls: false,
    rotatingGates: false,
    collectibles: true,
    checkpoints: true,
    steering: 'flow',
    oneWayPortals: false,
    exits: 1,
  },
  fields: [
    num('cols', 'Columns', 3, 14, 1, { restart: true, section: 'environment' }),
    num('rows', 'Rows', 3, 18, 1, { restart: true, section: 'environment' }),
    num('portalPairs', 'Portal pairs', 0, 3, 1, { restart: true }),
    tog('movingWalls', 'Sliding doors', { restart: true, section: 'environment' }),
    tog('rotatingGates', 'Rotating turnstiles', { restart: true, section: 'environment' }),
    tog('collectibles', 'Collectible stars', { restart: true }),
    tog('checkpoints', 'Checkpoints', { restart: true }),
    tog('oneWayPortals', 'One-way portals', { restart: true }),
    num('exits', 'Exits', 1, 2, 1, { restart: true }),
    sel(
      'steering',
      'Movement',
      [
        ['flow', 'Precise (follows the corridors)'],
        ['tilt', 'Marble tilt (slides and bounces)'],
      ],
      { restart: true },
    ),
  ],
  common: {
    initialBalls: { label: 'Racers', min: 2, max: 6 },
    ballRadius: { label: 'Racer size', min: 5, max: 24 },
    ballSpeed: { label: 'Speed', min: 100, max: 600 },
    gravity: { hidden: true },
    maxBalls: { hidden: true },
  },
  durationRange: [62, 70],
  limits: { maxObjects: 6 },
  randomize(ctx) {
    const { rng, difficulty, avoidMechanics, avoidEnvironments } = ctx;
    const sizes = (['small', 'medium', 'large'] as const).filter((s) => !avoidEnvironments.has(`${s}-maze`));
    const size = rng.pick(sizes.length ? sizes : (['small', 'medium', 'large'] as const));
    // mobile-first: fewer, wider corridors (bigger racers on a phone); 'large' tops out at 9 columns
    const base = size === 'small' ? [4, 5] : size === 'medium' ? [5, 7] : [7, 9];
    const cols = rng.int(base[0], base[1] + (difficulty === 'hard' ? 2 : 1));
    const rows = Math.min(18, Math.round(cols * rng.range(1.2, 1.6)));
    const chance = (m: MechanicId, b: number) => rng.next() < (avoidMechanics.has(m) ? b * 0.4 : b);
    return {
      ...portalMazeDefinition.defaults,
      difficulty,
      cols,
      rows,
      portalPairs: chance('teleport', 0.75) ? rng.int(1, 4) : 0,
      movingWalls: chance('moving-gates', difficulty === 'easy' ? 0.2 : 0.4),
      rotatingGates: chance('moving-obstacles', 0.35),
      collectibles: chance('collection', 0.55),
      checkpoints: chance('checkpoints', 0.5),
      steering: rng.next() < 0.35 ? 'tilt' : 'flow',
      initialBalls: rng.int(3, 7),
      ballRadius: rng.int(14, 22),
      oneWayPortals: rng.next() < 0.4,
      exits: rng.next() < 0.4 ? 2 : 1,
      ballSpeed: Math.round(rng.range(240, 380)),
      objectType: pickObject(ctx, OBJECTS),
    };
  },
  describe(p) {
    const m = mechanicsOf(p);
    const n = p.cols * p.rows;
    const obstacles: string[] = [`portals-${Math.round(p.portalPairs)}`, `steer-${p.steering}`];
    if (p.movingWalls) obstacles.push('doors');
    if (p.rotatingGates) obstacles.push('turnstiles');
    if (p.collectibles) obstacles.push('stars');
    if (p.checkpoints) obstacles.push('checkpoints');
    if (p.oneWayPortals && p.portalPairs > 0) obstacles.push('one-way-portals');
    if ((p.exits ?? 1) >= 2) obstacles.push('two-exits');
    return {
      objective: 'reach-exit',
      primaryMechanic: m[0] ?? 'checkpoints',
      secondaryMechanics: m.slice(1),
      objectFamily: objectFamily(p.objectType),
      objectType: p.objectType,
      environmentType: `${n <= 40 ? 'small' : n <= 90 ? 'medium' : 'large'}-maze`,
      obstacles: obstacles.sort(),
      difficulty: p.difficulty,
      progression: p.portalPairs > 0 ? 'shortcuts' : 'navigation',
      countBucket: countBucket(p.initialBalls, 2, 5),
    };
  },
  validate(p) {
    const e: string[] = [];
    if (p.cols < 3 || p.cols > 14) e.push('columns must be 3–14');
    if (p.rows < 3 || p.rows > 18) e.push('rows must be 3–18');
    if (p.initialBalls < 2 || p.initialBalls > 6) e.push('racers must be 2–6');
    if (p.portalPairs < 0 || p.portalPairs > 3) e.push('portal pairs must be 0–3');
    if (p.portalPairs * 2 + 3 > p.cols * p.rows) e.push('maze too small for the portals');
    if (p.ballSpeed < 60) e.push('racers are too slow');
    return e;
  },
  conceptName(p) {
    const adj =
      p.portalPairs > 0 && p.oneWayPortals
        ? 'One-Way Portal'
        : (p.exits ?? 1) >= 2 && !p.portalPairs
          ? 'Two-Exit'
          : p.portalPairs > 0
            ? 'Portal'
            : p.movingWalls
              ? 'Sliding-Door'
              : p.rotatingGates
                ? 'Turnstile'
                : p.collectibles
                  ? 'Treasure'
                  : 'Classic';
    return `${adj} ${sizeName(p)} Maze ${p.steering === 'tilt' ? 'Marble Run' : 'Race'}`.replace(/\s+/g, ' ');
  },
  hooks() {
    return OBJECTIVE_HOOKS['reach-exit'];
  },
};
