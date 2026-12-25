import type { ChainReactionParams } from '../../types/settings';
import type { MechanicId } from '../../engine/mechanics/registry';
import { OBJECTIVE_HOOKS } from '../../engine/mechanics/registry';
import { objectFamily } from '../../engine/objects/objects';
import { countBucket, num, pickObject, sel, tog, type TemplateDefinition } from '../../templates/types';

const OBJECTS = ['circle', 'planet', 'fruit', 'candy', 'emoji', 'bubble', 'ring'] as const;
const FINALE_NAMES: Record<ChainReactionParams['finale'], string> = { tower: 'Tower Smash', burst: 'Piñata Burst', flood: 'Flood' };

export const chainReactionDefinition: TemplateDefinition<'chain-reaction'> = {
  id: 'chain-reaction',
  name: 'Chain Reaction',
  short: 'Chain',
  description: 'A multi-stage contraption: dominoes, ramps, multiplier gates and a colour wave lead to a big finale',
  category: 'chain',
  legacy: false,
  objectTypes: [...OBJECTS],
  environments: ['contraption'],
  mechanics: ['chain-reaction', 'destruction', 'multiply', 'color-transform', 'moving-gates', 'particle-bursts'],
  objectives: ['final-event'],
  defaults: {
    seed: 31337,
    gravity: 1000,
    bounciness: 0.3,
    airDrag: 0,
    initialBalls: 1,
    ballRadius: 18,
    ballSpeed: 300,
    maxBalls: 160,
    ballCollisions: true,
    friction: 0.4,
    objectType: 'circle',
    difficulty: 'medium',
    stageCount: 4,
    dominoes: true,
    switches: true,
    multiplier: true,
    platforms: true,
    colorWave: true,
    finale: 'burst',
    escalate: true,
  },
  fields: [
    num('stageCount', 'Stages (incl. finale)', 3, 6, 1, { restart: true }),
    tog('dominoes', 'Domino runs', { restart: true }),
    tog('switches', 'Switches & wires', { restart: true }),
    tog('multiplier', 'Multiplier gates', { restart: true }),
    tog('platforms', 'Sliding gates on ramps', { restart: true }),
    tog('colorWave', 'Colour wave tray', { restart: true }),
    tog('escalate', 'Escalate (1 → 2 → 4 → 8 balls, bigger finale)', { restart: true }),
    sel(
      'finale',
      'Finale',
      [
        ['tower', 'Tower smash'],
        ['burst', 'Piñata burst'],
        ['flood', 'Flood gate'],
      ],
      { restart: true },
    ),
  ],
  common: { initialBalls: { hidden: true }, ballRadius: { hidden: true }, ballSpeed: { hidden: true }, airDrag: { hidden: true } },
  durationRange: [40, 58],
  limits: { maxObjects: 160 },
  randomize(ctx) {
    const { rng, difficulty, avoidMechanics } = ctx;
    let dominoes = rng.next() < 0.75;
    let multiplier = rng.next() < (avoidMechanics.has('multiply') ? 0.3 : 0.65);
    let colorWave = rng.next() < (avoidMechanics.has('color-transform') ? 0.3 : 0.6);
    // no repetitive chains: at least two stage kinds besides the marble run
    while ([dominoes, multiplier, colorWave].filter(Boolean).length < 2) {
      const k = rng.int(0, 3);
      if (k === 0) dominoes = true;
      else if (k === 1) multiplier = true;
      else colorWave = true;
    }
    return {
      ...chainReactionDefinition.defaults,
      difficulty,
      // escalation needs room to grow: at least 4 stages (3 left quiet gaps)
      stageCount: rng.pick([4, 4, 5, 5, 6, 6]),
      dominoes,
      multiplier,
      colorWave,
      switches: rng.next() < 0.7,
      platforms: rng.next() < (avoidMechanics.has('moving-gates') ? 0.25 : 0.55),
      finale: rng.pick(['tower', 'burst', 'flood'] as const),
      gravity: Math.round(rng.range(850, 1150)),
      objectType: pickObject(ctx, OBJECTS),
      maxBalls: 160,
      escalate: true,
    };
  },
  describe(p) {
    const secondary: MechanicId[] = [];
    if (p.dominoes || p.finale === 'tower') secondary.push('destruction');
    if (p.multiplier) secondary.push('multiply');
    if (p.colorWave) secondary.push('color-transform');
    if (p.platforms) secondary.push('moving-gates');
    if (p.finale === 'burst') secondary.push('particle-bursts');
    if (!secondary.some((m) => m === 'destruction' || m === 'multiply' || m === 'color-transform')) secondary.push('destruction');
    return {
      objective: 'final-event',
      primaryMechanic: 'chain-reaction',
      secondaryMechanics: secondary,
      objectFamily: objectFamily(p.objectType),
      objectType: p.objectType,
      environmentType: `contraption-${p.finale}`,
      obstacles: [
        p.dominoes ? 'dominoes' : '',
        p.switches ? 'switches' : '',
        p.multiplier ? 'multiplier-gates' : '',
        p.platforms ? 'gates' : '',
        p.colorWave ? 'wave-tray' : '',
        'ramps',
      ]
        .filter(Boolean)
        .sort(),
      difficulty: p.difficulty,
      progression: p.escalate ? 'escalating-stages' : 'stages',
      countBucket: countBucket(p.stageCount, 3, 5),
    };
  },
  validate(p) {
    const e: string[] = [];
    if (p.stageCount < 3 || p.stageCount > 6) e.push('3–6 stages');
    if (p.gravity < 400) e.push('a contraption needs gravity (≥ 400)');
    if (p.maxBalls < 120) e.push('allow at least 120 objects');
    return e;
  },
  conceptName(p) {
    const parts = [p.dominoes ? 'Domino' : '', p.multiplier ? 'Multiplier' : '', p.colorWave ? 'Colour-Wave' : ''].filter(Boolean);
    return `${p.stageCount}-Stage ${parts.length ? parts.join(' ') + ' ' : ''}Chain → ${FINALE_NAMES[p.finale]}`;
  },
  hooks(p) {
    const end = p.finale === 'burst' ? 'Wait for the burst…' : p.finale === 'flood' ? 'Wait for the flood…' : 'Wait for the tower…';
    if (!p.escalate) return [...OBJECTIVE_HOOKS['final-event'], end];
    return ['ONE BALL STARTS EVERYTHING!', 'WATCH THE CHAIN REACTION!', `${p.stageCount} STAGES. ONE CHAIN.`, 'IT ONLY GETS BIGGER…', end];
  },
};
