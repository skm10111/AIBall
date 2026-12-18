/**
 * Mechanics library: ids, descriptions and the compatibility rules that decide which mechanics may be
 * combined in one generated concept. Implementations live in the sibling modules and in the templates.
 */
export type MechanicId =
  | 'multiply'
  | 'merge'
  | 'split'
  | 'shape-transform'
  | 'color-transform'
  | 'gravity-switch'
  | 'magnet-attract'
  | 'magnet-repel'
  | 'speed-boost'
  | 'slowdown'
  | 'teleport'
  | 'growth'
  | 'shrink'
  | 'destruction'
  | 'collection'
  | 'territory'
  | 'arena-shrink'
  | 'rotating-boundary'
  | 'moving-gates'
  | 'particle-bursts'
  | 'score-multiplier'
  | 'shields'
  | 'elimination'
  | 'chain-reaction'
  | 'moving-obstacles'
  | 'bumpers'
  | 'gravity-wells'
  | 'checkpoints'
  | 'scoring';

export type MechanicCategory = 'population' | 'transform' | 'forces' | 'navigation' | 'destruction' | 'competition' | 'environment' | 'effects';

export interface MechanicDef {
  id: MechanicId;
  name: string;
  category: MechanicCategory;
  description: string;
}

export const MECHANICS: Record<MechanicId, MechanicDef> = {
  multiply: { id: 'multiply', name: 'Multiply on collision', category: 'population', description: 'Objects clone themselves on qualifying hits' },
  merge: { id: 'merge', name: 'Merge identical objects', category: 'population', description: 'Two equal objects become one of the next level' },
  split: { id: 'split', name: 'Split objects', category: 'population', description: 'Objects break into smaller pieces' },
  'shape-transform': { id: 'shape-transform', name: 'Shape transformation', category: 'transform', description: 'Objects change shape on events' },
  'color-transform': { id: 'color-transform', name: 'Colour transformation', category: 'transform', description: 'Objects change colour on events' },
  'gravity-switch': { id: 'gravity-switch', name: 'Gravity changes', category: 'forces', description: 'Gravity direction or strength changes' },
  'magnet-attract': { id: 'magnet-attract', name: 'Magnetic attraction', category: 'forces', description: 'Opposite charges attract' },
  'magnet-repel': { id: 'magnet-repel', name: 'Magnetic repulsion', category: 'forces', description: 'Like charges repel' },
  'speed-boost': { id: 'speed-boost', name: 'Speed boost', category: 'navigation', description: 'Zones accelerate objects' },
  slowdown: { id: 'slowdown', name: 'Slowdown', category: 'navigation', description: 'Zones brake objects' },
  teleport: { id: 'teleport', name: 'Teleportation', category: 'navigation', description: 'Linked portals move objects' },
  growth: { id: 'growth', name: 'Object growth', category: 'transform', description: 'Objects grow over time or on events' },
  shrink: { id: 'shrink', name: 'Object shrinking', category: 'transform', description: 'Objects shrink on events' },
  destruction: { id: 'destruction', name: 'Obstacle destruction', category: 'destruction', description: 'Obstacles take damage and break' },
  collection: { id: 'collection', name: 'Object collection', category: 'competition', description: 'Objects are collected for points' },
  territory: { id: 'territory', name: 'Territory capture', category: 'competition', description: 'Areas are painted by teams' },
  'arena-shrink': { id: 'arena-shrink', name: 'Arena shrinking', category: 'environment', description: 'The playable area gets smaller' },
  'rotating-boundary': { id: 'rotating-boundary', name: 'Rotating boundaries', category: 'environment', description: 'Walls or containers rotate' },
  'moving-gates': { id: 'moving-gates', name: 'Moving gates', category: 'environment', description: 'Gates open and close' },
  'particle-bursts': { id: 'particle-bursts', name: 'Particle bursts', category: 'effects', description: 'Bursts on major events' },
  'score-multiplier': { id: 'score-multiplier', name: 'Score multipliers', category: 'competition', description: 'Zones multiply points' },
  shields: { id: 'shields', name: 'Temporary shields', category: 'competition', description: 'Protect from one elimination' },
  elimination: { id: 'elimination', name: 'Elimination', category: 'competition', description: 'Competitors are knocked out' },
  'chain-reaction': { id: 'chain-reaction', name: 'Chain reactions', category: 'destruction', description: 'One event triggers the next' },
  'moving-obstacles': { id: 'moving-obstacles', name: 'Moving obstacles', category: 'environment', description: 'Spinners, sliders and platforms' },
  bumpers: { id: 'bumpers', name: 'Bumpers', category: 'environment', description: 'Elastic kickers' },
  'gravity-wells': { id: 'gravity-wells', name: 'Gravity wells', category: 'forces', description: 'Points that attract objects' },
  checkpoints: { id: 'checkpoints', name: 'Checkpoints', category: 'navigation', description: 'Progress gates along a course' },
  scoring: { id: 'scoring', name: 'Scoring', category: 'competition', description: 'Points from targets or zones' },
};

export const MECHANIC_IDS = Object.keys(MECHANICS) as MechanicId[];

/** Pairs that must never be combined (they cancel out or make the goal ambiguous). */
export const CONFLICTS: ReadonlyArray<[MechanicId, MechanicId]> = [
  ['merge', 'split'],
  ['merge', 'multiply'],
  ['arena-shrink', 'rotating-boundary'],
  ['elimination', 'multiply'],
  ['growth', 'shrink'],
  ['gravity-switch', 'gravity-wells'],
];

/** A mechanic that needs at least one of the listed mechanics in the same concept. */
export const REQUIRES: Partial<Record<MechanicId, MechanicId[]>> = {
  shields: ['elimination'],
  'score-multiplier': ['scoring', 'collection'],
  'chain-reaction': ['destruction', 'multiply', 'split', 'color-transform'],
  'magnet-repel': ['magnet-attract'],
};

export interface CompatibilityResult {
  ok: boolean;
  problems: string[];
}

export function checkCompatibility(mechanics: readonly MechanicId[]): CompatibilityResult {
  const set = new Set(mechanics);
  const problems: string[] = [];
  for (const m of set) if (!MECHANICS[m]) problems.push(`unknown mechanic ${m}`);
  for (const [a, b] of CONFLICTS) if (set.has(a) && set.has(b)) problems.push(`${a} conflicts with ${b}`);
  for (const [m, req] of Object.entries(REQUIRES) as Array<[MechanicId, MechanicId[]]>) {
    if (set.has(m) && !req.some((r) => set.has(r))) problems.push(`${m} requires one of ${req.join(', ')}`);
  }
  return { ok: problems.length === 0, problems };
}

/** True if `candidate` can be added to `current` without breaking the rules (requirements checked later). */
export function canAdd(current: readonly MechanicId[], candidate: MechanicId): boolean {
  if (current.includes(candidate)) return false;
  for (const [a, b] of CONFLICTS) {
    if ((a === candidate && current.includes(b)) || (b === candidate && current.includes(a))) return false;
  }
  return true;
}

export type ObjectiveId =
  | 'first-to-finish'
  | 'team-race'
  | 'elimination-race'
  | 'first-escape'
  | 'last-standing'
  | 'max-count'
  | 'final-evolution'
  | 'high-score'
  | 'destroy-all'
  | 'majority'
  | 'territory'
  | 'final-event'
  | 'collect-most'
  | 'escape-all'
  | 'largest'
  | 'reach-exit'
  | 'all-evolve'
  | 'most-evolved'
  | 'topple-all'
  | 'cluster'
  | 'champion'
  | 'strongest';

export const OBJECTIVE_HOOKS: Record<ObjectiveId, string[]> = {
  'first-to-finish': ['Which ball will win?', 'Who crosses the line first?', 'Pick your racer!'],
  'team-race': ['Which team wins?', 'Team race: pick a side!'],
  'elimination-race': ['Last place is out!', 'Who survives every round?'],
  'first-escape': ['Who escapes first?', 'Can they escape?'],
  'last-standing': ['Who survives?', 'Last one standing wins'],
  'max-count': ['How many will there be?', 'Watch them multiply'],
  'final-evolution': ['Can we reach the final evolution?', 'Wait for the final merge'],
  'high-score': ['Guess the final score!', 'How high can it go?'],
  'destroy-all': ['Can they break every wall?', 'Watch it all break'],
  majority: ['Which colour will take over?', 'Pick a colour!'],
  territory: ['Who paints the most?', 'Which colour owns the arena?'],
  'final-event': ['Wait for the ending…', 'Watch till the end'],
  'collect-most': ['Who collects the most?', 'Pick a collector!'],
  'escape-all': ['Can they all escape?', 'How many get out?'],
  largest: ['Which black hole grows biggest?', 'Biggest one wins'],
  'reach-exit': ['Who finds the exit first?', 'Who solves the maze?'],
  'all-evolve': ['Can every shape evolve?', 'Watch them transform'],
  'most-evolved': ['Who evolves the furthest?', 'Pick a shape!'],
  'topple-all': ['Can they topple every tower?', 'Watch the collapse'],
  cluster: ['Which magnet wins?', 'Watch the clusters form'],
  champion: ['Who becomes champion?', 'Every round counts!'],
  strongest: ['Who ends up the strongest?', 'Pick your hero!'],
};
