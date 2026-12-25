import type { BlackHoleParams } from '../../types/settings';
import type { MechanicId } from '../../engine/mechanics/registry';
import { OBJECTIVE_HOOKS } from '../../engine/mechanics/registry';
import { objectFamily } from '../../engine/objects/objects';
import { DIFF_SCALE, countBucket, num, pickFresh, pickObject, sel, tog, type TemplateDefinition } from '../../templates/types';

const OBJECTS = ['circle', 'planet', 'star', 'crystal', 'diamond', 'bubble', 'candy', 'fruit', 'square', 'triangle', 'hexagon', 'emoji'] as const;
const STREAM_NAMES: Record<BlackHoleParams['stream'], string> = { ring: 'Orbit', edges: 'Inflow', burst: 'Big Bang', rain: 'Meteor Rain' };

export const blackHoleDefinition: TemplateDefinition<'black-hole'> = {
  id: 'black-hole',
  name: 'Black Hole Collector',
  short: 'Black Hole',
  description: 'Black holes pull in a stream of objects; the biggest collector wins',
  category: 'forces',
  legacy: false,
  objectTypes: [...OBJECTS],
  environments: ['space-field'],
  mechanics: ['gravity-wells', 'collection', 'growth', 'elimination', 'particle-bursts'],
  objectives: ['largest', 'collect-most'],
  appearance: { background: '#05010f', gradientEnabled: true, gradientColor: '#1b0838' },
  defaults: {
    seed: 6060,
    gravity: 0,
    bounciness: 0.6,
    airDrag: 0,
    initialBalls: 160,
    ballRadius: 12,
    ballSpeed: 260,
    maxBalls: 400,
    ballCollisions: true,
    friction: 0.1,
    objectType: 'planet',
    difficulty: 'medium',
    collectors: 3,
    attraction: 1,
    collectorMotion: 'orbit',
    growth: true,
    mutualGravity: false,
    stream: 'ring',
  },
  fields: [
    num('collectors', 'Black holes', 1, 4, 1, { restart: true }),
    num('attraction', 'Pull strength', 0.3, 3, 0.1),
    sel(
      'collectorMotion',
      'Black hole motion',
      [
        ['static', 'Static'],
        ['orbit', 'Orbit the centre'],
        ['wander', 'Wander'],
      ],
      { restart: true },
    ),
    sel(
      'stream',
      'Object stream',
      [
        ['ring', 'Orbiting ring'],
        ['edges', 'From the edges'],
        ['burst', 'All at once'],
        ['rain', 'Rain from the top'],
      ],
      { restart: true },
    ),
    tog('growth', 'Holes grow when they feed'),
    tog('mutualGravity', 'Holes attract (and swallow) each other', { restart: true }),
  ],
  common: {
    initialBalls: { label: 'Objects in the stream', min: 10, max: 400 },
    gravity: { label: 'Gravity (rain stream only)' },
  },
  durationRange: [45, 58],
  limits: { maxObjects: 400 },
  randomize(ctx) {
    const { rng, difficulty, avoidMechanics, avoidEnvironments } = ctx;
    const d = DIFF_SCALE[difficulty];
    const collectors = rng.pick([1, 2, 2, 3, 3, 4]);
    const stream = pickFresh(rng, ['ring', 'edges', 'burst', 'rain'] as const, avoidEnvironments);
    const count = rng.int(80, collectors === 1 ? 220 : 300);
    return {
      ...blackHoleDefinition.defaults,
      difficulty,
      collectors,
      stream,
      initialBalls: count,
      ballRadius: count > 200 ? rng.int(8, 11) : rng.int(10, 15),
      ballSpeed: Math.round(rng.range(180, 340) * d),
      gravity: stream === 'rain' ? rng.int(200, 500) : 0,
      attraction: Math.round(rng.range(0.7, 1.6) * d * 10) / 10,
      collectorMotion: rng.pick(['static', 'orbit', 'orbit', 'wander'] as const),
      growth: rng.next() < (avoidMechanics.has('growth') ? 0.5 : 0.85),
      mutualGravity: collectors > 1 && rng.next() < (avoidMechanics.has('elimination') ? 0.2 : 0.4),
      objectType: pickObject(ctx, OBJECTS),
      maxBalls: 400,
    };
  },
  describe(p) {
    const secondary: MechanicId[] = ['collection'];
    if (p.growth) secondary.push('growth');
    if (p.mutualGravity && p.collectors > 1) secondary.push('elimination');
    return {
      objective: p.collectors > 1 ? 'largest' : 'collect-most',
      primaryMechanic: 'gravity-wells',
      secondaryMechanics: secondary,
      objectFamily: objectFamily(p.objectType),
      objectType: p.objectType,
      environmentType: `stream-${p.stream}`,
      obstacles: [`holes-${p.collectors}`, `motion-${p.collectorMotion}`, p.mutualGravity ? 'mutual-gravity' : ''].filter(Boolean).sort(),
      difficulty: p.difficulty,
      progression: p.stream === 'burst' ? 'decaying' : 'steady',
      countBucket: countBucket(p.initialBalls, 100, 220),
    };
  },
  validate(p) {
    const e: string[] = [];
    if (p.collectors < 1 || p.collectors > 4) e.push('1–4 black holes');
    if (p.initialBalls < 10 || p.initialBalls > 400) e.push('10–400 objects');
    if (p.initialBalls > p.maxBalls) e.push('more objects than the object limit');
    if (p.attraction <= 0) e.push('pull strength must be positive');
    if (p.ballRadius < 4 || p.ballRadius > 30) e.push('object size must be 4–30');
    return e;
  },
  conceptName(p) {
    return p.collectors === 1 ? `${STREAM_NAMES[p.stream]} Black Hole Feast` : `${p.collectors} Black Holes ${p.mutualGravity ? 'Showdown' : STREAM_NAMES[p.stream]}`;
  },
  hooks(p) {
    return p.collectors > 1 ? OBJECTIVE_HOOKS.largest : ['Can it swallow everything?', 'Watch it feed'];
  },
};
