import type { TemplateId } from '../types/settings';
import { TEMPLATE_IDS } from '../types/settings';
import type { TemplateCategory, TemplateDefinition } from './types';
import { ballEscapeDefinition, ballMultiplierDefinition, crushDoubleDefinition } from './legacy';
import { colourTakeoverDefinition } from '../simulations/colour-takeover/definition';
import { magnetArenaDefinition } from '../simulations/magnet-arena/definition';
import { pinballDefinition } from '../simulations/pinball/definition';
import { towerCollapseDefinition } from '../simulations/tower-collapse/definition';
import { chainReactionDefinition } from '../simulations/chain-reaction/definition';
import { breakWallsDefinition } from '../simulations/break-walls/definition';
import { shapeEvolutionDefinition } from '../simulations/shape-evolution/definition';
import { dropMergeDefinition } from '../simulations/drop-merge/definition';
import { cutMultiplyDefinition } from '../simulations/cut-multiply/definition';
import { tournamentDefinition } from '../simulations/tournament/definition';
import { portalMazeDefinition } from '../simulations/portal-maze/definition';
import { plinkoDefinition } from '../simulations/plinko/definition';
import { escapeRaceDefinition } from '../simulations/escape-race/definition';
import { ballRaceDefinition } from '../simulations/ball-race/definition';
import { ballSurvivalDefinition } from '../simulations/ball-survival/definition';
import { blackHoleDefinition } from '../simulations/black-hole/definition';
import { gravitySwitchDefinition } from '../simulations/gravity-switch/definition';
import { powerQuestDefinition } from '../simulations/power-quest/definition';

/**
 * Template catalog: every template's metadata, defaults, settings fields, generation rules and limits.
 * Adding a template = one definition here + one factory line in simulations/registry.ts.
 */
export const TEMPLATES: { [K in TemplateId]: TemplateDefinition<K> } = {
  'ball-multiplier': ballMultiplierDefinition,
  'ball-escape': ballEscapeDefinition,
  'crush-double': crushDoubleDefinition,
  'colour-takeover': colourTakeoverDefinition,
  'magnet-arena': magnetArenaDefinition,
  pinball: pinballDefinition,
  'tower-collapse': towerCollapseDefinition,
  'chain-reaction': chainReactionDefinition,
  'break-walls': breakWallsDefinition,
  'shape-evolution': shapeEvolutionDefinition,
  'drop-merge': dropMergeDefinition,
  'cut-multiply': cutMultiplyDefinition,
  tournament: tournamentDefinition,
  'portal-maze': portalMazeDefinition,
  plinko: plinkoDefinition,
  'escape-race': escapeRaceDefinition,
  'ball-race': ballRaceDefinition,
  'ball-survival': ballSurvivalDefinition,
  'black-hole': blackHoleDefinition,
  'gravity-switch': gravitySwitchDefinition,
  'power-quest': powerQuestDefinition,
};

export function templateDef(id: TemplateId): TemplateDefinition {
  return TEMPLATES[id] as unknown as TemplateDefinition;
}

export function allTemplates(): TemplateDefinition[] {
  return TEMPLATE_IDS.map(templateDef);
}

export function templatesByCategory(): Array<{ category: TemplateCategory; templates: TemplateDefinition[] }> {
  const map = new Map<TemplateCategory, TemplateDefinition[]>();
  for (const t of allTemplates()) {
    const l = map.get(t.category) ?? [];
    l.push(t);
    map.set(t.category, l);
  }
  return [...map.entries()].map(([category, templates]) => ({ category, templates }));
}
