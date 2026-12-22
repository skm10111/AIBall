import type { FieldDef, SectionId } from '../settings/schema';
import type { MechanicId, ObjectiveId } from '../engine/mechanics/registry';
import type { AppearanceSettings, Difficulty, ObjectKind, TemplateId, TemplateParamsMap } from '../types/settings';
import type { Rng } from '../utils/random';

export type TemplateCategory = 'multiplication' | 'race' | 'escape' | 'merge' | 'competition' | 'destruction' | 'forces' | 'survival' | 'puzzle' | 'transformation' | 'chain';

export const CATEGORY_NAMES: Record<TemplateCategory, string> = {
  multiplication: 'Multiplication',
  race: 'Races',
  escape: 'Escape',
  merge: 'Merge & evolve',
  competition: 'Competition',
  destruction: 'Destruction',
  forces: 'Forces & gravity',
  survival: 'Survival',
  puzzle: 'Mazes',
  transformation: 'Transformation',
  chain: 'Chain reactions',
};

/** Structural description of a concept; seed, colours, theme and audio are deliberately excluded. */
export interface StructureDescriptor {
  objective: ObjectiveId;
  primaryMechanic: MechanicId;
  secondaryMechanics: MechanicId[];
  /** object family (geometric, organic, space …) */
  objectFamily: string;
  objectType: string;
  environmentType: string;
  /** obstacle kinds present (sorted) */
  obstacles: string[];
  difficulty: Difficulty;
  /** how the video develops (e.g. 'stages', 'accelerating', 'rounds', 'steady') */
  progression: string;
  countBucket: 'few' | 'some' | 'many';
}

export interface RandomizeContext {
  rng: Rng;
  difficulty: Difficulty;
  /** object kinds the user allows (empty = all supported) */
  allowedObjects: readonly ObjectKind[];
  /** mechanics used recently — avoid when there is a choice */
  avoidMechanics: ReadonlySet<string>;
  /** environments used recently — avoid when there is a choice */
  avoidEnvironments: ReadonlySet<string>;
}

export interface TemplateDefinition<T extends TemplateId = TemplateId> {
  id: T;
  name: string;
  short: string;
  description: string;
  category: TemplateCategory;
  /** V1 templates use the circle engine and the original settings */
  legacy: boolean;
  objectTypes: readonly ObjectKind[];
  environments: readonly string[];
  mechanics: readonly MechanicId[];
  objectives: readonly ObjectiveId[];
  defaults: TemplateParamsMap[T];
  /** template-specific settings fields */
  fields: FieldDef[];
  /** label / range overrides for the common fields */
  common?: Partial<Record<string, { label?: string; min?: number; max?: number; hidden?: boolean; section?: SectionId }>>;
  appearance?: Partial<AppearanceSettings>;
  /** recommended duration range for generated videos (seconds) */
  durationRange: [number, number];
  /** optional: duration range for a specific parameter set (e.g. depends on the number of rounds) */
  durationFor?(p: TemplateParamsMap[T]): [number, number];
  limits: { maxObjects: number };
  /** produces a complete, valid parameter set (seed is set by the caller) */
  randomize(ctx: RandomizeContext): TemplateParamsMap[T];
  describe(p: TemplateParamsMap[T]): StructureDescriptor;
  /** human readable problems; empty = valid */
  validate(p: TemplateParamsMap[T]): string[];
  /** short concept name, e.g. "Zigzag Booster Race" */
  conceptName(p: TemplateParamsMap[T]): string;
  /** objective-appropriate hook texts */
  hooks(p: TemplateParamsMap[T]): string[];
}

// ---- helpers used by the definitions ----------------------------------------------------------------------
export function countBucket(n: number, few: number, many: number): 'few' | 'some' | 'many' {
  return n <= few ? 'few' : n >= many ? 'many' : 'some';
}

/** Picks an item, preferring ones not in `avoid` (falls back to any). */
export function pickFresh<V extends string>(rng: Rng, items: readonly V[], avoid: ReadonlySet<string>): V {
  const fresh = items.filter((i) => !avoid.has(i));
  return rng.pick(fresh.length ? fresh : items);
}

export function pickObject(ctx: RandomizeContext, supported: readonly ObjectKind[]): ObjectKind {
  const allowed = ctx.allowedObjects.length ? supported.filter((k) => ctx.allowedObjects.includes(k)) : supported;
  return ctx.rng.pick(allowed.length ? allowed : supported);
}

export const DIFF_SCALE: Record<Difficulty, number> = { easy: 0.8, medium: 1, hard: 1.25 };

export function clampN(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

type FieldOpts = { restart?: boolean; help?: string; showIf?: (v: Record<string, unknown>) => boolean; unit?: string; section?: SectionId };

export function num(key: string, label: string, min: number, max: number, step: number, o: FieldOpts = {}): FieldDef {
  return { key, label, group: 'params', section: o.section ?? 'template', type: 'number', min, max, step, unit: o.unit, restart: o.restart, help: o.help, showIf: o.showIf };
}

export function sel(key: string, label: string, options: Array<[string | number, string]>, o: FieldOpts = {}): FieldDef {
  return {
    key,
    label,
    group: 'params',
    section: o.section ?? 'template',
    type: 'select',
    options: options.map(([value, l]) => ({ value, label: l })),
    restart: o.restart,
    help: o.help,
    showIf: o.showIf,
  };
}

export function tog(key: string, label: string, o: FieldOpts = {}): FieldDef {
  return { key, label, group: 'params', section: o.section ?? 'template', type: 'toggle', restart: o.restart, help: o.help, showIf: o.showIf };
}

/** a free text field (multiline: a text area, one entry per line) */
export function txt(key: string, label: string, o: FieldOpts & { placeholder?: string; multiline?: boolean } = {}): FieldDef {
  return {
    key,
    label,
    group: 'params',
    section: o.section ?? 'template',
    type: 'text',
    placeholder: o.placeholder,
    multiline: o.multiline,
    restart: o.restart,
    help: o.help,
    showIf: o.showIf,
  };
}

export const ARENA_OPTIONS: Array<[string, string]> = [
  ['circle', 'Circle'],
  ['square', 'Square'],
  ['hexagon', 'Hexagon'],
  ['octagon', 'Octagon'],
];
