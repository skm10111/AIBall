import type { ColourTakeoverParams } from '../../types/settings';
import type { MechanicId } from '../../engine/mechanics/registry';
import { OBJECTIVE_HOOKS } from '../../engine/mechanics/registry';
import { objectFamily } from '../../engine/objects/objects';
import { ARENA_OPTIONS, DIFF_SCALE, countBucket, num, pickFresh, pickObject, sel, tog, type TemplateDefinition } from '../../templates/types';

const OBJECTS = ['circle', 'hexagon', 'square', 'emoji', 'bubble', 'planet', 'candy', 'star'] as const;
const RULE_NAMES: Record<ColourTakeoverParams['conversionRule'], string> = { touch: 'Tag', momentum: 'Momentum', rps: 'Rock-Paper-Scissors', size: 'Size' };

export const colourTakeoverDefinition: TemplateDefinition<'colour-takeover'> = {
  id: 'colour-takeover',
  name: 'Colour Takeover',
  short: 'Takeover',
  description: 'Teams convert each other on contact until one colour rules',
  category: 'competition',
  legacy: false,
  objectTypes: [...OBJECTS],
  environments: ['circle', 'square', 'hexagon', 'octagon'],
  mechanics: ['color-transform', 'territory', 'bumpers', 'rotating-boundary', 'elimination'],
  objectives: ['majority', 'territory'],
  defaults: {
    seed: 2024,
    gravity: 0,
    bounciness: 1,
    airDrag: 0,
    initialBalls: 12,
    ballRadius: 20,
    ballSpeed: 420,
    maxBalls: 200,
    ballCollisions: true,
    friction: 0.05,
    objectType: 'circle',
    difficulty: 'medium',
    teams: 3,
    arenaShape: 'circle',
    conversionRule: 'rps',
    territory: false,
    immunity: 0.6,
    neutrals: 10,
    abilities: false,
    winCondition: 'last-standing',
    arenaRotation: 0,
    obstacles: 0,
  },
  fields: [
    num('teams', 'Teams', 2, 5, 1, { restart: true }),
    sel('arenaShape', 'Arena', ARENA_OPTIONS, { restart: true, section: 'environment' }),
    num('arenaRotation', 'Arena rotation', -90, 90, 1, { restart: true, unit: '°/s', section: 'environment' }),
    num('obstacles', 'Bumpers', 0, 8, 1, { restart: true, section: 'environment' }),
    sel('conversionRule', 'Conversion rule', [
      ['touch', 'Tag (the hitter converts)'],
      ['momentum', 'Momentum (more energy wins)'],
      ['rps', 'Rock-paper-scissors (3+ teams)'],
      ['size', 'Bigger converts smaller'],
    ]),
    num('immunity', 'Immunity after conversion', 0, 5, 0.1, { unit: 's' }),
    num('neutrals', 'Neutral balls', 0, 60, 1, { restart: true }),
    tog('abilities', 'Team abilities (speed / size)', { restart: true }),
    tog('territory', 'Territory painting', { restart: true }),
    sel(
      'winCondition',
      'Win condition',
      [
        ['last-standing', 'Last colour standing'],
        ['majority-territory', 'Most territory at the end'],
      ],
      { restart: true },
    ),
  ],
  common: { initialBalls: { label: 'Balls per team', min: 1, max: 60 }, gravity: { label: 'Gravity (0 = top-down)' } },
  durationRange: [45, 62],
  limits: { maxObjects: 300 },
  randomize({ rng, difficulty, allowedObjects, avoidMechanics, avoidEnvironments }) {
    const d = DIFF_SCALE[difficulty];
    const teams = rng.pick([2, 3, 3, 4, 5]);
    const territory = rng.next() < (avoidMechanics.has('territory') ? 0.25 : 0.55);
    const rules: ColourTakeoverParams['conversionRule'][] = teams >= 3 ? ['touch', 'momentum', 'rps', 'size'] : ['touch', 'momentum', 'size'];
    const perTeam = rng.int(6, teams >= 4 ? 14 : 20);
    return {
      ...colourTakeoverDefinition.defaults,
      difficulty,
      teams,
      initialBalls: perTeam,
      ballRadius: rng.int(teams * perTeam > 50 ? 13 : 16, teams * perTeam > 50 ? 19 : 26),
      ballSpeed: Math.round(rng.range(320, 520) * d),
      objectType: pickObject({ rng, difficulty, allowedObjects, avoidMechanics, avoidEnvironments }, OBJECTS),
      arenaShape: pickFresh(rng, ['circle', 'square', 'hexagon', 'octagon'] as const, avoidEnvironments),
      conversionRule: rng.pick(rules),
      territory,
      winCondition: territory && rng.next() < 0.7 ? 'majority-territory' : 'last-standing',
      immunity: Math.round(rng.range(0.2, 1.5) * 10) / 10,
      neutrals: rng.next() < 0.45 ? rng.int(5, 24) : 0,
      abilities: rng.next() < 0.4,
      arenaRotation: rng.next() < (avoidMechanics.has('rotating-boundary') ? 0.15 : 0.35) ? rng.pick([-1, 1]) * rng.int(15, 45) : 0,
      obstacles: rng.next() < 0.45 ? rng.int(1, 6) : 0,
      maxBalls: 300,
    };
  },
  describe(p) {
    const secondary: MechanicId[] = [];
    if (p.territory) secondary.push('territory');
    if (p.obstacles > 0) secondary.push('bumpers');
    if (p.arenaRotation !== 0) secondary.push('rotating-boundary');
    secondary.push('elimination');
    return {
      objective: p.winCondition === 'majority-territory' ? 'territory' : 'majority',
      primaryMechanic: 'color-transform',
      secondaryMechanics: secondary,
      objectFamily: objectFamily(p.objectType),
      objectType: p.objectType,
      environmentType: `${p.arenaShape}-arena`,
      obstacles: [p.obstacles > 0 ? 'bumpers' : '', `rule-${p.conversionRule}`, p.neutrals > 0 ? 'neutrals' : '', p.abilities ? 'abilities' : '', `teams-${p.teams}`]
        .filter(Boolean)
        .sort(),
      difficulty: p.difficulty,
      progression: 'snowball',
      countBucket: countBucket(p.teams * p.initialBalls + p.neutrals, 18, 60),
    };
  },
  validate(p) {
    const e: string[] = [];
    if (p.teams < 2 || p.teams > 5) e.push('teams must be 2–5');
    if (p.conversionRule === 'rps' && p.teams < 3) e.push('rock-paper-scissors needs at least 3 teams');
    const total = p.teams * p.initialBalls + p.neutrals;
    if (total > 300) e.push('too many balls');
    const arenaArea = Math.PI * 470 * 470;
    if (total * Math.PI * p.ballRadius * p.ballRadius > arenaArea * 0.4) e.push('balls fill more than 40% of the arena');
    if (p.ballSpeed < 50) e.push('balls are too slow');
    return e;
  },
  conceptName(p) {
    return `${p.teams}-Colour ${RULE_NAMES[p.conversionRule]} ${p.territory ? 'Paint Battle' : 'Takeover'}`;
  },
  hooks(p) {
    return OBJECTIVE_HOOKS[p.winCondition === 'majority-territory' ? 'territory' : 'majority'];
  },
};
