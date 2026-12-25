import type { PinballParams } from '../../types/settings';
import type { MechanicId } from '../../engine/mechanics/registry';
import { OBJECTIVE_HOOKS } from '../../engine/mechanics/registry';
import { objectFamily } from '../../engine/objects/objects';
import { DIFF_SCALE, countBucket, num, pickFresh, pickObject, sel, tog, type TemplateDefinition } from '../../templates/types';

const OBJECTS = ['circle', 'planet', 'ring', 'emoji', 'candy', 'bubble', 'fruit'] as const;
const LAYOUT_NAMES: Record<PinballParams['layout'], string> = { classic: 'Classic', symmetric: 'Mirror', chaos: 'Chaos', tower: 'Tower' };

export const pinballDefinition: TemplateDefinition<'pinball'> = {
  id: 'pinball',
  name: 'Pinball Multiplier',
  short: 'Pinball',
  description: 'Colours battle for points on an auto-flipping pinball table',
  category: 'multiplication',
  legacy: false,
  objectTypes: [...OBJECTS],
  environments: ['classic', 'symmetric', 'chaos', 'tower'],
  mechanics: ['bumpers', 'scoring', 'score-multiplier', 'multiply', 'teleport', 'moving-obstacles'],
  objectives: ['high-score'],
  defaults: {
    seed: 777,
    gravity: 900,
    bounciness: 0.6,
    airDrag: 0,
    initialBalls: 4,
    ballRadius: 14,
    ballSpeed: 400,
    maxBalls: 60,
    ballCollisions: true,
    friction: 0.2,
    objectType: 'circle',
    difficulty: 'medium',
    layout: 'classic',
    bumperCount: 5,
    paddles: 'flippers',
    multiplierZones: 2,
    multiballZones: 1,
    portals: false,
    bonusTargets: 4,
    launchInterval: 2,
  },
  fields: [
    sel(
      'layout',
      'Table layout',
      [
        ['classic', 'Classic'],
        ['symmetric', 'Symmetric'],
        ['chaos', 'Chaos'],
        ['tower', 'Tower'],
      ],
      { restart: true, section: 'environment' },
    ),
    num('bumperCount', 'Bumpers', 0, 12, 1, { restart: true, section: 'environment' }),
    sel(
      'paddles',
      'Paddles',
      [
        ['flippers', 'Auto flippers'],
        ['spinners', 'Spinners'],
      ],
      { restart: true },
    ),
    num('multiplierZones', 'Multiplier zones', 0, 4, 1, { restart: true }),
    num('multiballZones', 'Multiball zones', 0, 3, 1, { restart: true }),
    tog('portals', 'Portals', { restart: true }),
    num('bonusTargets', 'Bonus targets', 0, 8, 1, { restart: true }),
    num('launchInterval', 'Launch every', 0.3, 6, 0.1, { unit: 's' }),
  ],
  common: { initialBalls: { label: 'Colours (players)', min: 2, max: 6 }, gravity: { label: 'Table tilt (gravity)' }, ballSpeed: { hidden: true } },
  durationRange: [45, 62],
  limits: { maxObjects: 60 },
  randomize(ctx) {
    const { rng, difficulty, avoidMechanics, avoidEnvironments } = ctx;
    const d = DIFF_SCALE[difficulty];
    const layout = pickFresh(rng, ['classic', 'symmetric', 'chaos', 'tower'] as const, avoidEnvironments);
    return {
      ...pinballDefinition.defaults,
      difficulty,
      layout,
      initialBalls: rng.pick([2, 3, 3, 4, 4, 5, 6]),
      ballRadius: rng.int(12, 16),
      gravity: Math.round(rng.range(700, 1100) * d),
      bumperCount: layout === 'tower' ? rng.int(4, 8) : rng.int(3, 8),
      paddles: rng.next() < 0.75 ? 'flippers' : 'spinners',
      multiplierZones: rng.int(avoidMechanics.has('score-multiplier') ? 0 : 1, 3),
      multiballZones: rng.int(avoidMechanics.has('multiply') ? 0 : 1, 2),
      portals: rng.next() < (avoidMechanics.has('teleport') ? 0.15 : 0.4),
      bonusTargets: rng.int(0, 6),
      launchInterval: Math.round(rng.range(1, 2.8) * 10) / 10,
      objectType: pickObject(ctx, OBJECTS),
      maxBalls: 60,
    };
  },
  describe(p) {
    const secondary: MechanicId[] = ['scoring'];
    if (p.multiplierZones > 0) secondary.push('score-multiplier');
    if (p.multiballZones > 0) secondary.push('multiply');
    if (p.portals) secondary.push('teleport');
    if (p.paddles === 'spinners' || p.layout === 'tower') secondary.push('moving-obstacles');
    return {
      objective: 'high-score',
      primaryMechanic: 'bumpers',
      secondaryMechanics: secondary,
      objectFamily: objectFamily(p.objectType),
      objectType: p.objectType,
      environmentType: `pinball-${p.layout}`,
      obstacles: [p.paddles, p.bonusTargets > 0 ? 'targets' : '', p.layout === 'chaos' ? 'pegs' : '', `bumpers-${Math.min(3, Math.floor(p.bumperCount / 3))}`]
        .filter(Boolean)
        .sort(),
      difficulty: p.difficulty,
      progression: p.multiballZones > 0 ? 'accelerating' : 'steady',
      countBucket: countBucket(p.initialBalls, 2, 5),
    };
  },
  validate(p) {
    const e: string[] = [];
    if (p.initialBalls < 2 || p.initialBalls > 6) e.push('2–6 colours');
    if (p.launchInterval < 0.3) e.push('launch interval below 0.3 s');
    if (p.gravity < 200) e.push('the table needs tilt (gravity ≥ 200)');
    if (p.ballRadius < 8 || p.ballRadius > 22) e.push('ball radius must be 8–22');
    if (p.maxBalls < 5) e.push('allow at least 5 balls');
    return e;
  },
  conceptName(p) {
    const extra = p.multiballZones > 0 ? ' Multiball' : p.portals ? ' Portal' : '';
    return `${LAYOUT_NAMES[p.layout]} ${p.paddles === 'flippers' ? 'Flipper' : 'Spinner'} Pinball${extra}`;
  },
  hooks() {
    return [...OBJECTIVE_HOOKS['high-score'], 'Which colour scores most?'];
  },
};
