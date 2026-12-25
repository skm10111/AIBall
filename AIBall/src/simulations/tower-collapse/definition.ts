import type { TowerCollapseParams } from '../../types/settings';
import type { MechanicId } from '../../engine/mechanics/registry';
import { OBJECTIVE_HOOKS } from '../../engine/mechanics/registry';
import { objectFamily } from '../../engine/objects/objects';
import { DIFF_SCALE, countBucket, num, pickFresh, pickObject, sel, tog, type TemplateDefinition } from '../../templates/types';

const OBJECTS = ['circle', 'planet', 'fruit', 'candy', 'emoji', 'ring'] as const;
const PROJECTILE_NAMES: Record<TowerCollapseParams['projectile'], string> = { cannon: 'Cannon', meteor: 'Meteor', roller: 'Wrecking Wheel', quake: 'Earthquake' };
const MATERIAL_NAMES: Record<TowerCollapseParams['material'], string> = { wood: 'Wooden', stone: 'Stone', glass: 'Glass', ice: 'Ice', mixed: 'Mixed' };
const STRUCTURE_NAMES: Record<TowerCollapseParams['structure'], string> = { pyramid: 'Pyramids', column: 'Columns', castle: 'Castles', wall: 'Walls', mixed: 'Towers' };

export const towerCollapseDefinition: TemplateDefinition<'tower-collapse'> = {
  id: 'tower-collapse',
  name: 'Tower Collapse',
  short: 'Towers',
  description: 'Towers of wood, stone, glass or ice face waves of projectiles — which one stands last?',
  category: 'destruction',
  legacy: false,
  objectTypes: [...OBJECTS],
  environments: ['ground'],
  mechanics: ['destruction', 'split', 'elimination', 'particle-bursts', 'chain-reaction'],
  objectives: ['topple-all', 'last-standing'],
  defaults: {
    seed: 1337,
    gravity: 1000,
    bounciness: 0.2,
    airDrag: 0,
    initialBalls: 1,
    ballRadius: 20,
    ballSpeed: 600,
    maxBalls: 240,
    ballCollisions: true,
    friction: 0.6,
    objectType: 'circle',
    difficulty: 'medium',
    structure: 'pyramid',
    towerCount: 3,
    material: 'wood',
    projectile: 'cannon',
    waves: 4,
    slowMotion: true,
  },
  fields: [
    sel(
      'structure',
      'Structure',
      [
        ['pyramid', 'Pyramid'],
        ['column', 'Column'],
        ['castle', 'Castle (pillars + planks)'],
        ['wall', 'Brick wall'],
        ['mixed', 'Mixed'],
      ],
      { restart: true, section: 'environment' },
    ),
    num('towerCount', 'Towers', 1, 4, 1, { restart: true, section: 'environment' }),
    sel(
      'material',
      'Material',
      [
        ['wood', 'Wood'],
        ['stone', 'Stone'],
        ['glass', 'Glass (shatters)'],
        ['ice', 'Ice (slippery, shatters)'],
        ['mixed', 'Mixed'],
      ],
      { restart: true },
    ),
    sel(
      'projectile',
      'Attack',
      [
        ['cannon', 'Cannon balls'],
        ['meteor', 'Meteor shower'],
        ['roller', 'Wrecking wheel'],
        ['quake', 'Earthquake'],
      ],
      { restart: true },
    ),
    num('waves', 'Waves', 1, 6, 1, { restart: true }),
    tog('slowMotion', 'Slow motion on big impacts'),
  ],
  common: { initialBalls: { hidden: true }, ballRadius: { hidden: true }, ballSpeed: { hidden: true }, ballCollisions: { hidden: true } },
  durationRange: [40, 52],
  limits: { maxObjects: 240 },
  randomize(ctx) {
    const { rng, difficulty, avoidMechanics, avoidEnvironments } = ctx;
    const d = DIFF_SCALE[difficulty];
    const projectile = rng.pick(['cannon', 'cannon', 'meteor', 'roller', 'quake'] as const);
    const towerCount = rng.pick([1, 2, 2, 3, 3, 4]);
    const material = rng.pick(avoidMechanics.has('split') ? (['wood', 'stone', 'mixed'] as const) : (['wood', 'stone', 'glass', 'ice', 'mixed'] as const));
    return {
      ...towerCollapseDefinition.defaults,
      difficulty,
      structure: pickFresh(rng, ['pyramid', 'column', 'castle', 'wall', 'mixed'] as const, new Set([...avoidEnvironments].map((e) => e.replace('towers-', '')))),
      towerCount,
      material,
      projectile,
      waves: Math.max(2, Math.min(6, Math.round(rng.int(2, 5) * d))),
      slowMotion: rng.next() < 0.6,
      gravity: Math.round(rng.range(850, 1150)),
      objectType: pickObject(ctx, OBJECTS),
      maxBalls: 240,
    };
  },
  describe(p) {
    const secondary: MechanicId[] = ['particle-bursts'];
    if (p.material === 'glass' || p.material === 'ice' || p.material === 'mixed') secondary.push('split');
    if (p.towerCount > 1) secondary.push('elimination');
    return {
      objective: p.towerCount > 1 ? 'last-standing' : 'topple-all',
      primaryMechanic: 'destruction',
      secondaryMechanics: secondary,
      objectFamily: objectFamily(p.objectType),
      objectType: p.objectType,
      environmentType: `towers-${p.structure}`,
      obstacles: [`material-${p.material}`, `attack-${p.projectile}`, p.slowMotion ? 'slow-motion' : ''].filter(Boolean).sort(),
      difficulty: p.difficulty,
      progression: 'waves',
      countBucket: countBucket(p.towerCount, 1, 3),
    };
  },
  validate(p) {
    const e: string[] = [];
    if (p.towerCount < 1 || p.towerCount > 4) e.push('1–4 towers');
    if (p.waves < 1 || p.waves > 6) e.push('1–6 waves');
    if (p.gravity < 300) e.push('towers need gravity (≥ 300)');
    if (p.maxBalls < 200) e.push('allow at least 200 objects (blocks + shards)');
    return e;
  },
  conceptName(p) {
    return `${MATERIAL_NAMES[p.material]} ${STRUCTURE_NAMES[p.structure]} vs ${PROJECTILE_NAMES[p.projectile]}`;
  },
  hooks(p) {
    return p.towerCount > 1 ? ['Which tower survives?', ...OBJECTIVE_HOOKS['last-standing']] : OBJECTIVE_HOOKS['topple-all'];
  },
};
