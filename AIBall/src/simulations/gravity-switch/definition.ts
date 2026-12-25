import type { GravitySwitchParams } from '../../types/settings';
import type { MechanicId, ObjectiveId } from '../../engine/mechanics/registry';
import { OBJECTIVE_HOOKS } from '../../engine/mechanics/registry';
import { objectFamily } from '../../engine/objects/objects';
import { ARENA_OPTIONS, DIFF_SCALE, countBucket, num, pickFresh, pickObject, sel, tog, type TemplateDefinition } from '../../templates/types';

const OBJECTS = ['circle', 'square', 'hexagon', 'pentagon', 'octagon', 'candy', 'planet', 'bubble', 'emoji', 'fruit'] as const;
const MODE_NAMES: Record<GravitySwitchParams['gravityMode'], string> = { rotate: 'Rotating', random: 'Chaos', flip: 'Flip', 'zero-phases': 'Zero-G' };
const OBJECTIVE: Record<GravitySwitchParams['objective'], ObjectiveId> = { collect: 'collect-most', escape: 'first-escape', compete: 'high-score' };

export const gravitySwitchDefinition: TemplateDefinition<'gravity-switch'> = {
  id: 'gravity-switch',
  name: 'Gravity Switch',
  short: 'Gravity',
  description: 'Gravity keeps changing direction while teams collect, escape or score',
  category: 'forces',
  legacy: false,
  objectTypes: [...OBJECTS],
  environments: ['circle', 'square', 'hexagon', 'octagon'],
  mechanics: ['gravity-switch', 'collection', 'scoring', 'speed-boost', 'moving-obstacles'],
  objectives: ['collect-most', 'first-escape', 'high-score'],
  defaults: {
    seed: 4242,
    gravity: 1100,
    bounciness: 0.55,
    airDrag: 0,
    initialBalls: 5,
    ballRadius: 22,
    ballSpeed: 380,
    maxBalls: 60,
    ballCollisions: true,
    friction: 0.2,
    objectType: 'circle',
    difficulty: 'medium',
    arenaShape: 'square',
    gravityMode: 'rotate',
    switchInterval: 3,
    wells: 0,
    directionalZones: false,
    movingObstacles: true,
    objective: 'collect',
    teams: 3,
  },
  fields: [
    num('teams', 'Teams', 1, 4, 1, { restart: true }),
    sel(
      'objective',
      'Objective',
      [
        ['collect', 'Collect the stars'],
        ['escape', 'Escape through the exit'],
        ['compete', 'Score in team goals'],
      ],
      { restart: true },
    ),
    sel(
      'gravityMode',
      'Gravity changes',
      [
        ['rotate', 'Rotate 90° each time'],
        ['flip', 'Flip upside down'],
        ['random', 'Random direction'],
        ['zero-phases', 'Zero-gravity phases'],
      ],
      { restart: true },
    ),
    num('switchInterval', 'Switch every', 1, 10, 0.5, { restart: true, unit: 's' }),
    sel('arenaShape', 'Arena', ARENA_OPTIONS, { restart: true, section: 'environment', help: 'Escape always uses a circle with an exit gap' }),
    num('wells', 'Gravity wells', 0, 3, 1, { restart: true, section: 'environment' }),
    tog('directionalZones', 'Directional push zones', { restart: true, section: 'environment' }),
    tog('movingObstacles', 'Spinning bars', { restart: true, section: 'environment' }),
  ],
  common: { initialBalls: { label: 'Balls per team', min: 1, max: 12 }, gravity: { label: 'Gravity strength', min: 300, max: 2500 } },
  durationRange: [45, 60],
  limits: { maxObjects: 60 },
  randomize(ctx) {
    const { rng, difficulty, avoidMechanics, avoidEnvironments } = ctx;
    const d = DIFF_SCALE[difficulty];
    const objective = rng.pick(['collect', 'collect', 'escape', 'compete'] as const);
    const teams = rng.int(2, 4);
    return {
      ...gravitySwitchDefinition.defaults,
      difficulty,
      objective,
      teams,
      initialBalls: rng.int(objective === 'escape' ? 3 : 2, teams >= 4 ? 5 : 7),
      ballRadius: rng.int(16, 26),
      ballSpeed: Math.round(rng.range(300, 460) * d),
      gravity: Math.round(rng.range(800, 1500) * d),
      bounciness: Math.round(rng.range(0.35, 0.8) * 100) / 100,
      objectType: pickObject(ctx, OBJECTS),
      arenaShape: objective === 'escape' ? 'circle' : pickFresh(rng, ['circle', 'square', 'hexagon', 'octagon'] as const, avoidEnvironments),
      gravityMode: objective === 'escape' ? rng.pick(['rotate', 'flip', 'random'] as const) : rng.pick(['rotate', 'rotate', 'flip', 'random', 'zero-phases'] as const),
      switchInterval: Math.round((rng.range(2, 4.5) / d) * 2) / 2,
      wells: rng.next() < 0.3 ? rng.int(1, 2) : 0,
      directionalZones: rng.next() < (avoidMechanics.has('speed-boost') ? 0.15 : 0.4),
      movingObstacles: rng.next() < (avoidMechanics.has('moving-obstacles') ? 0.25 : 0.55),
      maxBalls: 60,
    };
  },
  describe(p) {
    const secondary: MechanicId[] = [p.objective === 'compete' ? 'scoring' : 'collection'];
    if (p.directionalZones) secondary.push('speed-boost');
    if (p.movingObstacles) secondary.push('moving-obstacles');
    return {
      objective: OBJECTIVE[p.objective],
      primaryMechanic: 'gravity-switch',
      secondaryMechanics: secondary,
      objectFamily: objectFamily(p.objectType),
      objectType: p.objectType,
      environmentType: `${p.objective === 'escape' ? 'circle' : p.arenaShape}-arena`,
      // wells are listed as an obstacle: the 'gravity-wells' mechanic conflicts with 'gravity-switch' by rule
      obstacles: [`gravity-${p.gravityMode}`, p.wells > 0 ? 'wells' : '', p.directionalZones ? 'push-zones' : '', p.movingObstacles ? 'spinners' : '', `teams-${p.teams}`]
        .filter(Boolean)
        .sort(),
      difficulty: p.difficulty,
      progression: p.gravityMode === 'zero-phases' ? 'phases' : 'cyclic',
      countBucket: countBucket(p.teams * p.initialBalls, 8, 24),
    };
  },
  validate(p) {
    const e: string[] = [];
    if (p.teams < 1 || p.teams > 4) e.push('teams must be 1–4');
    if (p.initialBalls < 1 || p.teams * p.initialBalls > 48) e.push('1–48 balls in total');
    if (p.gravity < 300) e.push('gravity must be at least 300');
    if (p.switchInterval < 1) e.push('switch interval must be at least 1 s');
    if (p.objective === 'escape' && p.arenaShape !== 'circle') e.push('escape needs a circle arena (exit gap)');
    if (p.objective === 'escape' && p.gravityMode === 'zero-phases') e.push('escape needs gravity that points at the exit (not zero-g phases)');
    if (p.ballRadius < 8 || p.ballRadius > 40) e.push('ball size must be 8–40');
    return e;
  },
  conceptName(p) {
    const o = p.objective === 'escape' ? 'Escape' : p.objective === 'compete' ? 'Goal Battle' : 'Star Hunt';
    return `${MODE_NAMES[p.gravityMode]} Gravity ${o}`;
  },
  hooks(p) {
    return [...OBJECTIVE_HOOKS[OBJECTIVE[p.objective]], 'Gravity keeps changing!'];
  },
};
