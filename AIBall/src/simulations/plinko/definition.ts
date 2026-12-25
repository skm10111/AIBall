import type { ObjectKind, PlinkoParams } from '../../types/settings';
import type { MechanicId, ObjectiveId } from '../../engine/mechanics/registry';
import { OBJECTIVE_HOOKS } from '../../engine/mechanics/registry';
import { objectFamily } from '../../engine/objects/objects';
import { countBucket, num, pickFresh, pickObject, sel, tog, type TemplateDefinition } from '../../templates/types';

const OBJECTS: readonly ObjectKind[] = ['circle', 'candy', 'planet', 'emoji', 'bubble', 'fruit', 'ring', 'octagon', 'hexagon'];
const LAYOUTS = ['grid', 'staggered', 'random', 'diamond'] as const;
const STYLE_NAMES: Record<PlinkoParams['slotStyle'], string> = { points: 'Points', multipliers: 'Multiplier', jackpot: 'Jackpot', elimination: 'Danger' };
const LAYOUT_NAMES: Record<PlinkoParams['pegLayout'], string> = { grid: 'Grid', staggered: 'Classic', random: 'Chaos', diamond: 'Pyramid' };

function objective(p: PlinkoParams): ObjectiveId {
  return p.eliminateLowest && p.initialBalls > 2 && p.rounds > 1 ? 'elimination-race' : 'high-score';
}

function mechanicsOf(p: PlinkoParams): MechanicId[] {
  const m: MechanicId[] = ['scoring'];
  if (p.slotStyle === 'multipliers' || p.slotStyle === 'jackpot') m.push('score-multiplier');
  if (p.movingPegs || p.spinners) m.push('moving-obstacles');
  if (objective(p) === 'elimination-race') m.push('elimination');
  return m;
}

export const plinkoDefinition: TemplateDefinition<'plinko'> = {
  id: 'plinko',
  name: 'Plinko Competition',
  short: 'Plinko',
  description: 'Competitors drop balls through a peg board into scoring slots, round after round',
  category: 'competition',
  legacy: false,
  objectTypes: OBJECTS,
  environments: [...LAYOUTS],
  mechanics: ['scoring', 'score-multiplier', 'moving-obstacles', 'elimination'],
  objectives: ['high-score', 'elimination-race'],
  defaults: {
    seed: 2303,
    gravity: 900,
    bounciness: 0.5,
    airDrag: 0,
    initialBalls: 4,
    ballRadius: 14,
    ballSpeed: 0,
    maxBalls: 60,
    ballCollisions: true,
    friction: 0.1,
    objectType: 'circle',
    difficulty: 'medium',
    pegLayout: 'staggered',
    pegShape: 'circle',
    pegRows: 11,
    movingPegs: false,
    spinners: false,
    slotStyle: 'points',
    ballsPerRound: 3,
    rounds: 3,
    eliminateLowest: false,
  },
  fields: [
    sel(
      'pegLayout',
      'Peg layout',
      [
        ['staggered', 'Staggered (classic)'],
        ['grid', 'Grid'],
        ['random', 'Random'],
        ['diamond', 'Diamond / pyramid'],
      ],
      { restart: true, section: 'environment' },
    ),
    sel(
      'pegShape',
      'Peg shape',
      [
        ['circle', 'Round'],
        ['diamond', 'Diamond'],
        ['square', 'Square'],
        ['hexagon', 'Hexagon'],
      ],
      { restart: true, section: 'environment' },
    ),
    num('pegRows', 'Peg rows', 4, 16, 1, { restart: true, section: 'environment' }),
    tog('movingPegs', 'Moving peg rows', { restart: true, section: 'environment' }),
    tog('spinners', 'Spinners', { restart: true, section: 'environment' }),
    sel(
      'slotStyle',
      'Slots',
      [
        ['points', 'Points'],
        ['multipliers', 'Multipliers'],
        ['jackpot', 'One jackpot slot'],
        ['elimination', 'Penalty slots'],
      ],
      { restart: true },
    ),
    num('ballsPerRound', 'Balls per player per round', 1, 5, 1, { restart: true }),
    num('rounds', 'Rounds', 1, 5, 1, { restart: true, help: 'Fewer rounds are played if the video is too short' }),
    tog('eliminateLowest', 'Knock out the lowest score after each round', { restart: true }),
  ],
  common: {
    initialBalls: { label: 'Players', min: 2, max: 8 },
    ballRadius: { label: 'Ball size', min: 7, max: 24 },
    ballSpeed: { hidden: true },
    maxBalls: { hidden: true },
  },
  durationRange: [45, 62],
  limits: { maxObjects: 60 },
  randomize(ctx) {
    const { rng, difficulty, avoidMechanics, avoidEnvironments } = ctx;
    const pegLayout = pickFresh(rng, LAYOUTS, new Set([...avoidEnvironments].map((e) => e.replace(/-board$/, ''))));
    const initialBalls = rng.int(2, 7);
    const styles: PlinkoParams['slotStyle'][] = avoidMechanics.has('score-multiplier')
      ? ['points', 'points', 'elimination', 'multipliers']
      : ['points', 'multipliers', 'jackpot', 'elimination'];
    const rounds = rng.int(2, 5);
    return {
      ...plinkoDefinition.defaults,
      difficulty,
      initialBalls,
      pegLayout,
      pegShape: rng.pick(['circle', 'circle', 'diamond', 'square', 'hexagon'] as const),
      pegRows: rng.int(difficulty === 'easy' ? 7 : 9, difficulty === 'hard' ? 16 : 13),
      movingPegs: rng.next() < (avoidMechanics.has('moving-obstacles') ? 0.15 : difficulty === 'hard' ? 0.5 : 0.3),
      spinners: rng.next() < (avoidMechanics.has('moving-obstacles') ? 0.15 : 0.35),
      slotStyle: rng.pick(styles),
      ballsPerRound: rng.int(1, initialBalls > 4 ? 3 : 5),
      rounds,
      eliminateLowest: initialBalls >= 3 && rounds > 1 && rng.next() < (avoidMechanics.has('elimination') ? 0.15 : 0.4),
      ballRadius: rng.int(10, 19),
      gravity: Math.round(rng.range(750, 1050)),
      bounciness: Math.round(rng.range(0.35, 0.65) * 100) / 100,
      objectType: pickObject(ctx, OBJECTS),
    };
  },
  describe(p) {
    const m = mechanicsOf(p);
    const obstacles = [`pegs-${p.pegShape}`, `slots-${p.slotStyle}`];
    if (p.movingPegs) obstacles.push('moving-pegs');
    if (p.spinners) obstacles.push('spinners');
    return {
      objective: objective(p),
      primaryMechanic: m[1] === 'score-multiplier' ? 'score-multiplier' : 'scoring',
      secondaryMechanics: m.filter((x) => x !== (m[1] === 'score-multiplier' ? 'score-multiplier' : 'scoring')),
      objectFamily: objectFamily(p.objectType),
      objectType: p.objectType,
      environmentType: `${p.pegLayout}-board`,
      obstacles: obstacles.sort(),
      difficulty: p.difficulty,
      progression: objective(p) === 'elimination-race' ? 'eliminations' : 'rounds',
      countBucket: countBucket(p.initialBalls * p.ballsPerRound * p.rounds, 12, 40),
    };
  },
  validate(p) {
    const e: string[] = [];
    if (!LAYOUTS.includes(p.pegLayout)) e.push('unknown peg layout');
    if (p.initialBalls < 2 || p.initialBalls > 8) e.push('players must be 2–8');
    if (p.ballsPerRound < 1 || p.ballsPerRound > 5) e.push('balls per round must be 1–5');
    if (p.rounds < 1 || p.rounds > 5) e.push('rounds must be 1–5');
    if (p.pegRows < 4 || p.pegRows > 16) e.push('peg rows must be 4–16');
    if (p.ballRadius < 7 || p.ballRadius > 24) e.push('ball size must be 7–24');
    if (p.initialBalls * p.ballsPerRound > 40) e.push('too many balls per round');
    if (p.gravity < 300) e.push('gravity is too weak');
    return e;
  },
  conceptName(p) {
    return `${LAYOUT_NAMES[p.pegLayout]} ${STYLE_NAMES[p.slotStyle]} Plinko${objective(p) === 'elimination-race' ? ' Knockout' : ''}`;
  },
  hooks(p) {
    return OBJECTIVE_HOOKS[objective(p)];
  },
};
