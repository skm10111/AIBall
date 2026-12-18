import crypto from 'node:crypto';
import { templateDef } from '../../src/templates/catalog';
import { fieldsFor } from '../../src/settings/schema';
import { Rng } from '../../src/utils/random';
import type { ExportSettings, TemplateId, TemplateSettings } from '../../src/types/settings';
import type { GenerationRecord, StructureSnapshot } from '../../src/types/generation';
import { PlanningContext, buildCandidate, finishCandidate, newId, pickForSlot, recordFromCandidate, todayLocal, type Candidate } from './planner';
import { appendLog, type GenerationStore, type StoreState } from './store';

const EDITABLE: readonly GenerationRecord['status'][] = ['planned', 'queued', 'failed', 'cancelled', 'rejected'];

function rec(s: Partial<StoreState>, id: string): GenerationRecord {
  const r = s.history!.records.find((x) => x.id === id);
  if (!r) throw new Error('Video record not found');
  return r;
}

function dequeue(s: Partial<StoreState>, id: string): void {
  s.queue!.items = s.queue!.items.filter((x) => x !== id);
}

function enqueue(s: Partial<StoreState>, id: string): void {
  if (!s.queue!.items.includes(id)) s.queue!.items.push(id);
}

function applyCandidate(r: GenerationRecord, c: Candidate): void {
  Object.assign(r, {
    template: c.template,
    conceptName: c.conceptName,
    hook: c.hook,
    theme: c.theme,
    seed: c.seed,
    settings: c.settings,
    export: c.export,
    structure: c.structure,
    exactHash: c.exactHash,
    structuralFingerprint: c.structuralFingerprint,
    novelty: c.novelty,
    preflight: null,
    result: null,
    error: '',
    attempts: 0,
  });
}

/** Range / option checks from the settings schema (the same limits the Studio sliders use). */
export function fieldProblems(template: TemplateId, params: Record<string, unknown>): string[] {
  const out: string[] = [];
  for (const f of fieldsFor(template)) {
    if (f.group !== 'params' || !(f.key in params)) continue;
    const v = params[f.key];
    if (f.type === 'number') {
      if (typeof v !== 'number' || !Number.isFinite(v)) out.push(`${f.label} must be a number`);
      else if (v < f.min || v > f.max) out.push(`${f.label} must be between ${f.min} and ${f.max}`);
    } else if (f.type === 'select' && !f.options.some((o) => o.value === v)) out.push(`${f.label}: invalid choice`);
    else if (f.type === 'toggle' && typeof v !== 'boolean') out.push(`${f.label} must be on or off`);
  }
  return out;
}

/** planned → queued (approval). */
export function approve(store: GenerationStore, ids: string[]): number {
  return store.transact(['history', 'queue'], (s) => {
    let n = 0;
    for (const id of ids) {
      const r = rec(s, id);
      if (r.status !== 'planned') continue;
      r.status = 'queued';
      r.updatedAt = new Date().toISOString();
      appendLog(r, 'Approved and queued');
      enqueue(s, id);
      n++;
    }
    return n;
  });
}

export function approvePlan(store: GenerationStore, planId: string): number {
  const ids = store.transact(['plans'], (s) => {
    const p = s.plans!.plans.find((x) => x.id === planId);
    if (!p) throw new Error('Plan not found');
    p.status = 'approved';
    p.updatedAt = new Date().toISOString();
    return p.recordIds;
  });
  return approve(store, ids);
}

export function cancelPlan(store: GenerationStore, planId: string): number {
  return store.transact(['plans', 'history', 'queue'], (s) => {
    const p = s.plans!.plans.find((x) => x.id === planId);
    if (!p) throw new Error('Plan not found');
    p.status = 'cancelled';
    p.updatedAt = new Date().toISOString();
    let n = 0;
    for (const id of p.recordIds) {
      const r = s.history!.records.find((x) => x.id === id);
      if (r && (r.status === 'planned' || r.status === 'queued')) {
        r.status = 'cancelled';
        appendLog(r, 'Plan cancelled');
        dequeue(s, id);
        n++;
      }
    }
    return n;
  });
}

/** Rejects a concept: it no longer reserves its fingerprint. */
export function reject(store: GenerationStore, id: string, reason = 'Rejected by you'): GenerationRecord {
  const r = store.transact(['history', 'queue'], (s) => {
    const r = rec(s, id);
    if (r.status === 'validating' || r.status === 'rendering') throw new Error('Cancel the render first');
    r.status = 'rejected';
    r.error = reason;
    r.updatedAt = new Date().toISOString();
    appendLog(r, reason);
    dequeue(s, id);
    return r;
  });
  store.bumpStats(r.template, { rejected: 1 });
  return r;
}

/** Replaces a concept with a fresh one for the same planning slot. */
export function regenerate(store: GenerationStore, id: string, opts: { template?: TemplateId; seed?: number } = {}): { record: GenerationRecord; shortfall: string } {
  return store.transact(['history', 'config', 'queue'], (s) => {
    const r = rec(s, id);
    if (!EDITABLE.includes(r.status)) throw new Error(`A ${r.status} video cannot be regenerated`);
    const ctx = new PlanningContext(s.history!.records, s.config!, new Set([id]));
    const rng = new Rng(opts.seed ?? crypto.randomBytes(4).readUInt32LE(0));
    const res = pickForSlot(r.date, r.slot, rng, ctx, { template: opts.template, minNovelty: s.config!.minNovelty });
    if (!res.candidate) return { record: r, shortfall: res.shortfall!.reason };
    applyCandidate(r, res.candidate);
    if (r.status !== 'queued') r.status = 'planned';
    r.updatedAt = new Date().toISOString();
    appendLog(r, `Regenerated: ${r.conceptName} (novelty ${r.novelty.score})`);
    return { record: r, shortfall: '' };
  });
}

export interface EditPatch {
  params?: Record<string, unknown>;
  settings?: Partial<TemplateSettings>;
  export?: Partial<ExportSettings>;
  conceptName?: string;
  hook?: string;
  date?: string;
}

/**
 * Edits a planned / queued concept. Structure, fingerprints and novelty are recomputed; invalid
 * parameters and duplicates are refused. Returns a warning when novelty drops below the minimum.
 */
export function edit(store: GenerationStore, id: string, patch: EditPatch): { record: GenerationRecord; warning: string } {
  return store.transact(['history', 'config'], (s) => {
    const r = rec(s, id);
    if (!EDITABLE.includes(r.status)) throw new Error(`A ${r.status} video cannot be edited`);
    const def = templateDef(r.template);
    const settings: TemplateSettings = {
      ...r.settings,
      ...(patch.settings ?? {}),
      params: { ...r.settings.params, ...(patch.settings?.params ?? {}), ...(patch.params ?? {}) } as TemplateSettings['params'],
    };
    if (patch.hook !== undefined) settings.overlay = { ...settings.overlay, introText: patch.hook };
    const problems = [...fieldProblems(r.template, settings.params as unknown as Record<string, unknown>), ...def.validate(settings.params as never)];
    if (problems.length) throw new Error(`Invalid settings: ${problems.join('; ')}`);
    const ex = { ...r.export, ...(patch.export ?? {}) };
    if (ex.duration < 5 || ex.duration > 600) throw new Error('Duration must be 5–600 s');
    const date = patch.date && /^\d{4}-\d{2}-\d{2}$/.test(patch.date) ? patch.date : r.date;
    const ctx = new PlanningContext(s.history!.records, s.config!, new Set([id]));
    const structure = def.describe(settings.params as never) as StructureSnapshot;
    const c = finishCandidate(
      r.template,
      Number((settings.params as { seed: number }).seed),
      settings,
      ex,
      structure,
      patch.conceptName ?? r.conceptName,
      patch.hook ?? r.hook,
      settings.appearance.theme,
      date,
      ctx,
    );
    const exactDup = ctx.exact.get(c.exactHash);
    if (exactDup) throw new Error(`Identical to video ${exactDup}`);
    const structDup = ctx.structuralConflict(c.structuralFingerprint, date);
    if (structDup) throw new Error(`Same concept structure as video ${structDup} inside the uniqueness window`);
    applyCandidate(r, c);
    r.date = date;
    r.updatedAt = new Date().toISOString();
    appendLog(r, `Edited (novelty ${c.novelty.score})`);
    const min = s.config!.minNovelty;
    return { record: r, warning: c.novelty.score < min ? `Novelty ${c.novelty.score} is below your minimum ${min}` : '' };
  });
}

/**
 * A variation of an existing video: same template, re-rolled set-up. Tries to reach the minimum
 * novelty; if it cannot, the closest attempt is returned with a warning (never silently).
 */
export function variation(store: GenerationStore, id: string): { record: GenerationRecord; warning: string } {
  return store.transact(['history', 'config', 'stats'], (s) => {
    const parent = rec(s, id);
    const ctx = new PlanningContext(s.history!.records, s.config!);
    const rng = new Rng(crypto.randomBytes(4).readUInt32LE(0));
    const date = todayLocal();
    let best: Candidate | null = null;
    for (let i = 0; i < 30; i++) {
      const c = buildCandidate(parent.template, rng, date, ctx, { difficulty: parent.structure.difficulty });
      if (ctx.exact.has(c.exactHash) || ctx.structuralConflict(c.structuralFingerprint, date)) continue;
      if (templateDef(parent.template).validate(c.settings.params as never).length) continue;
      if (!best || c.novelty.score > best.novelty.score) best = c;
      if (c.novelty.score >= s.config!.minNovelty) break;
    }
    if (!best) throw new Error('Could not find a variation that is not a duplicate inside the uniqueness window');
    const day = s.history!.records.filter((r) => r.date === date);
    const r = recordFromCandidate(best, s.history!.nextNumber++, date, day.length + 1, '', 'planned');
    r.parentId = parent.id;
    appendLog(r, `Variation of #${parent.number}`);
    s.history!.records.push(r);
    const st = (s.stats!.templates[r.template] ??= { generated: 0, rendered: 0, uploaded: 0, failed: 0, rejected: 0, lastUsed: '', noveltySum: 0, renderSecSum: 0 });
    st.generated++;
    st.noveltySum += r.novelty.score;
    const min = s.config!.minNovelty;
    return { record: r, warning: best.novelty.score < min ? `Best variation scored ${best.novelty.score}, below your minimum ${min}` : '' };
  });
}

/** failed / cancelled / rendered (re-render) → queued */
export function retry(store: GenerationStore, id: string): GenerationRecord {
  return store.transact(['history', 'queue'], (s) => {
    const r = rec(s, id);
    if (!['failed', 'cancelled', 'rendered', 'uploaded', 'planned'].includes(r.status)) throw new Error(`A ${r.status} video cannot be retried`);
    r.status = 'queued';
    r.error = '';
    r.attempts = 0;
    r.updatedAt = new Date().toISOString();
    appendLog(r, 'Queued again');
    enqueue(s, id);
    return r;
  });
}

export function cancelRecord(store: GenerationStore, id: string): GenerationRecord {
  return store.transact(['history', 'queue'], (s) => {
    const r = rec(s, id);
    if (r.status !== 'planned' && r.status !== 'queued') throw new Error(`A ${r.status} video cannot be cancelled here`);
    r.status = 'cancelled';
    r.updatedAt = new Date().toISOString();
    appendLog(r, 'Cancelled');
    dequeue(s, id);
    return r;
  });
}

export function setFavourite(store: GenerationStore, id: string, favourite: boolean): GenerationRecord {
  return store.transact(['history'], (s) => {
    const r = rec(s, id);
    r.favourite = favourite;
    return r;
  });
}

/** Moves a queue entry to `index` (0 = next). */
export function moveInQueue(store: GenerationStore, id: string, index: number): string[] {
  return store.transact(['queue'], (s) => {
    const items = s.queue!.items.filter((x) => x !== id);
    if (items.length === s.queue!.items.length) throw new Error('Not in the queue');
    items.splice(Math.max(0, Math.min(items.length, Math.floor(index))), 0, id);
    s.queue!.items = items;
    return items;
  });
}

export function setPaused(store: GenerationStore, paused: boolean): void {
  store.transact(['queue'], (s) => {
    s.queue!.paused = paused;
  });
}

/** For "Use in Studio": a fresh id-free copy of the exact configuration. */
export function reproduction(r: GenerationRecord): { template: TemplateId; settings: TemplateSettings; export: ExportSettings } {
  return { template: r.template, settings: structuredClone(r.settings), export: { ...r.export } };
}

export { newId };
