import type { TemplateId } from '../../types/settings';

/**
 * What the shared entertainment system may do with each template. Race features (close-finish slow
 * motion, finish framing, progress tracker) are only used where the template reports real progress to
 * a finish; competitions get leaderboards and lead-change announcements; objective templates get
 * milestone announcements instead of an invented winner.
 */
export interface TemplateCapabilities {
  /** 'race' = progress 0..1 to a finish line, 'score' = competitors ranked by score / share,
   *  'survival' = last competitors standing, 'objective' = no competitors (a goal or a count) */
  kind: 'race' | 'score' | 'survival' | 'objective';
  /** competitors progress along a single direction (vertical position is a fair progress measure) */
  linearProgress: boolean;
  /** cinematic close-finish detection (slow motion + finish framing) */
  closeFinish: boolean;
  /** the shared camera may zoom / follow (the template's own camera still runs underneath) */
  camera: boolean;
  /** leaderboard modes (top 3 / leader) apply */
  leaderboard: boolean;
  /** milestone announcements from the headline counter (balls, merges…) */
  milestones: boolean;
  /** objective-style hooks instead of "pick your winner" */
  objectiveHook: boolean;
  /** has a generated obstacle course (obstacle variety is scored) */
  obstacles: boolean;
}

const RACE: TemplateCapabilities = {
  kind: 'race',
  linearProgress: true,
  closeFinish: true,
  camera: true,
  leaderboard: true,
  milestones: false,
  objectiveHook: false,
  obstacles: true,
};
const SCORE: TemplateCapabilities = {
  kind: 'score',
  linearProgress: false,
  closeFinish: false,
  camera: false,
  leaderboard: true,
  milestones: false,
  objectiveHook: false,
  obstacles: false,
};
const OBJECTIVE: TemplateCapabilities = {
  kind: 'objective',
  linearProgress: false,
  closeFinish: false,
  camera: false,
  leaderboard: false,
  milestones: true,
  objectiveHook: true,
  obstacles: false,
};

export const CAPABILITIES: Record<TemplateId, TemplateCapabilities> = {
  'ball-race': RACE,
  // portals move racers between distant points: progress is not a position, framing follows the leaders
  'portal-maze': { ...RACE, linearProgress: false },
  'escape-race': { ...RACE, linearProgress: false },
  plinko: { ...SCORE, closeFinish: false },
  tournament: { ...SCORE },
  'colour-takeover': { ...SCORE },
  'magnet-arena': { ...SCORE },
  'ball-survival': { ...SCORE, kind: 'survival' },
  'ball-multiplier': OBJECTIVE,
  'ball-escape': { ...OBJECTIVE, milestones: true },
  'crush-double': OBJECTIVE,
  'cut-multiply': OBJECTIVE,
  pinball: { ...SCORE, milestones: true },
  'drop-merge': OBJECTIVE,
  'break-walls': OBJECTIVE,
  // these five have competitors (colours / teams) scored by the template
  'tower-collapse': { ...SCORE },
  'gravity-switch': { ...SCORE },
  'black-hole': { ...SCORE },
  'shape-evolution': { ...SCORE },
  'chain-reaction': OBJECTIVE,
  // the template frames its own course and ceremony; the winner is decided by final power, not position
  'power-quest': { ...SCORE, leaderboard: false },
};

export function capabilitiesOf(t: TemplateId): TemplateCapabilities {
  return CAPABILITIES[t];
}
