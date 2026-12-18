import crypto from 'node:crypto';
import type { ExportSettings, TemplateId, TemplateSettings } from '../../src/types/settings';
import type { GenerationRecord, NoveltyReport, StructureSnapshot } from '../../src/types/generation';
import { ENGINE_VERSION } from '../../src/engine/version';

/**
 * Duplicate detection, four layers:
 *  1. exact hash      — SHA-256 of the canonical (engine version, template, every setting, export) → identical video
 *  2. structural fp   — SHA-256 of the concept structure (objective, mechanics, objects, environment, …);
 *                       seed, colours, theme and audio are excluded, so a re-seed / re-colour is caught
 *  3. novelty score   — weighted feature similarity to every reserved record in the uniqueness window,
 *                       with recency decay (recent videos weigh fully, older ones progressively less)
 *  4. behaviour       — after the preflight run, the behaviour vector (event mix, pacing, object-count
 *                       curve) is compared with earlier videos of the same template
 */

/** JSON with sorted keys and rounded numbers, so equal settings always hash equally. */
export function canonicalJson(v: unknown): string {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'number') return Number.isFinite(v) ? String(Math.round(v * 1e6) / 1e6) : 'null';
  if (typeof v === 'string' || typeof v === 'boolean') return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(',')}]`;
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`)
      .join(',')}}`;
  }
  return 'null';
}

export function sha256(s: string): string {
  return crypto.createHash('sha256').update(s).digest('hex');
}

export function exactHash(template: TemplateId, settings: TemplateSettings, ex: ExportSettings, engine = ENGINE_VERSION): string {
  return sha256(canonicalJson({ engine, template, settings, export: ex }));
}

export function structuralFingerprint(template: TemplateId, s: StructureSnapshot): string {
  return sha256(
    canonicalJson({
      template,
      objective: s.objective,
      primary: s.primaryMechanic,
      secondary: [...s.secondaryMechanics].sort(),
      family: s.objectFamily,
      object: s.objectType,
      environment: s.environmentType,
      obstacles: [...s.obstacles].sort(),
      difficulty: s.difficulty,
      progression: s.progression,
      count: s.countBucket,
    }),
  ).slice(0, 32);
}

// ---- novelty --------------------------------------------------------------------------------------------
export const FEATURE_WEIGHTS = {
  template: 0.2,
  objective: 0.1,
  primaryMechanic: 0.13,
  secondaryMechanics: 0.12,
  objectFamily: 0.05,
  objectType: 0.06,
  environment: 0.1,
  obstacles: 0.08,
  difficulty: 0.04,
  progression: 0.05,
  countBucket: 0.03,
  theme: 0.04,
} as const;
export type Feature = keyof typeof FEATURE_WEIGHTS;

export interface NoveltySubject {
  id: string;
  template: TemplateId;
  structure: StructureSnapshot;
  theme: string;
  /** ISO date of the planning label (or creation) used for recency */
  date: string;
}

function jaccard(a: readonly string[], b: readonly string[]): number {
  if (!a.length && !b.length) return 1;
  const sa = new Set(a);
  let inter = 0;
  for (const x of new Set(b)) if (sa.has(x)) inter++;
  return inter / (sa.size + new Set(b).size - inter);
}

export function featureSimilarity(a: NoveltySubject, b: NoveltySubject): Record<Feature, number> {
  const s = a.structure;
  const t = b.structure;
  const eq = (x: unknown, y: unknown) => (x === y ? 1 : 0);
  return {
    template: eq(a.template, b.template),
    objective: eq(s.objective, t.objective),
    primaryMechanic: eq(s.primaryMechanic, t.primaryMechanic),
    secondaryMechanics: jaccard(s.secondaryMechanics, t.secondaryMechanics),
    objectFamily: eq(s.objectFamily, t.objectFamily),
    objectType: eq(s.objectType, t.objectType),
    environment: eq(s.environmentType, t.environmentType),
    obstacles: jaccard(s.obstacles, t.obstacles),
    difficulty: eq(s.difficulty, t.difficulty),
    progression: eq(s.progression, t.progression),
    countBucket: eq(s.countBucket, t.countBucket),
    theme: eq(a.theme, b.theme),
  };
}

export function weightedSimilarity(f: Record<Feature, number>): number {
  let s = 0;
  for (const k of Object.keys(FEATURE_WEIGHTS) as Feature[]) s += FEATURE_WEIGHTS[k] * f[k];
  return s;
}

const DAY = 86_400_000;
export function dayDiff(a: string, b: string): number {
  return Math.abs(Date.parse(`${a.slice(0, 10)}T00:00:00Z`) - Date.parse(`${b.slice(0, 10)}T00:00:00Z`)) / DAY;
}

/**
 * Recency weight of an earlier video: full weight on the same and the next day, then a smooth decay
 * (0.33 after 5 days, 0.25 after a week, ≈0.07 after a month). Old videos still count, so a template
 * returns only with a clearly different set-up, and exact structural repeats are blocked separately for
 * the whole uniqueness window.
 */
export function recencyWeight(ageDays: number): number {
  if (ageDays <= 1) return 1;
  return 1 / (1 + (ageDays - 1) / 2);
}

export function novelty(subject: NoveltySubject, others: readonly NoveltySubject[]): NoveltyReport {
  let worst = 0;
  let closest: NoveltySubject | null = null;
  let closestF: Record<Feature, number> | null = null;
  for (const o of others) {
    if (o.id === subject.id) continue;
    const w = recencyWeight(dayDiff(subject.date, o.date));
    if (w <= worst) continue; // cannot beat the current closest match
    const f = featureSimilarity(subject, o);
    const sim = weightedSimilarity(f) * w;
    if (sim > worst) {
      worst = sim;
      closest = o;
      closestF = f;
    }
  }
  return {
    score: Math.max(0, Math.round((1 - Math.min(1, worst)) * 1000) / 10) + 0,
    closestId: closest?.id ?? '',
    closestSimilarity: Math.round(worst * 1000) / 1000,
    features: closestF ?? {},
    compared: others.length,
  };
}

export function subjectOf(r: Pick<GenerationRecord, 'id' | 'template' | 'structure' | 'theme' | 'date'>): NoveltySubject {
  return { id: r.id, template: r.template, structure: r.structure, theme: r.theme, date: r.date };
}

// ---- behaviour -------------------------------------------------------------------------------------------
export function cosine(a: readonly number[], b: readonly number[]): number {
  const n = Math.min(a.length, b.length);
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < n; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

/** behaviour vectors this similar (same template) are treated as the same video */
export const BEHAVIOUR_DUPLICATE = 0.9985;
