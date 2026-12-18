import fs from 'node:fs';
import path from 'node:path';
import type { TemplateId } from '../../src/types/settings';
import type { GenerationRecord, TemplateStats } from '../../src/types/generation';
import type { GenerationStore, StoreState } from './store';

/**
 * Deleting history (records, whole plans, everything). Deleted records leave every file in data/:
 * they stop reserving their fingerprints, leave the queue and their plan, and the template statistics
 * are recounted from what remains. Records being validated, rendered or uploaded are skipped.
 * Local files (MP4 + JSON sidecar + thumbnail) are deleted only when asked.
 */
export interface DeleteOptions {
  /** also delete the rendered MP4, metadata JSON and thumbnail */
  files?: boolean;
  /** record the queue is working on right now (never deleted) */
  currentId?: string;
}

export interface DeleteResult {
  deleted: number;
  /** local files removed */
  files: number;
  /** plans removed because they no longer had any video */
  plans: number;
  /** records that were not deleted, with the reason */
  skipped: Array<{ id: string; number: number; reason: string }>;
}

const OUTPUT_EXT = new Set(['.mp4', '.json', '.jpg']);

export function busyReason(r: GenerationRecord, currentId = ''): string {
  if (r.id === currentId || r.status === 'validating' || r.status === 'rendering') return 'it is being rendered — cancel it first';
  if (r.upload?.status === 'uploading') return 'it is uploading to Google Drive';
  return '';
}

function emptyStats(): TemplateStats {
  return { generated: 0, rendered: 0, uploaded: 0, failed: 0, rejected: 0, lastUsed: '', noveltySum: 0, renderSecSum: 0 };
}

/** Template statistics rebuilt from the records that exist. */
export function recountStats(records: GenerationRecord[]): Partial<Record<TemplateId, TemplateStats>> {
  const out: Partial<Record<TemplateId, TemplateStats>> = {};
  for (const r of records) {
    const st = (out[r.template] ??= emptyStats());
    st.generated++;
    st.noveltySum += r.novelty?.score ?? 0;
    if (r.date > st.lastUsed) st.lastUsed = r.date;
    if (r.output) {
      st.rendered++;
      st.renderSecSum += r.output.renderSec || 0;
    }
    if (r.status === 'uploaded') st.uploaded++;
    if (r.status === 'failed') st.failed++;
    if (r.status === 'rejected') st.rejected++;
  }
  return out;
}

function removeFiles(r: GenerationRecord): number {
  if (!r.output) return 0;
  let n = 0;
  for (const f of [r.output.video, r.output.metadata, r.output.thumbnail]) {
    if (!f || !OUTPUT_EXT.has(path.extname(f).toLowerCase())) continue;
    try {
      if (fs.existsSync(f)) {
        fs.unlinkSync(f);
        n++;
      }
    } catch {
      /* file in use or already gone — the record is deleted anyway */
    }
  }
  return n;
}

function applyDelete(s: Partial<StoreState>, ids: Set<string>): { removed: GenerationRecord[]; plans: number } {
  const removed = s.history!.records.filter((r) => ids.has(r.id));
  s.history!.records = s.history!.records.filter((r) => !ids.has(r.id));
  if (!s.history!.records.length) s.history!.nextNumber = 1;
  s.queue!.items = s.queue!.items.filter((x) => !ids.has(x));
  let plans = 0;
  s.plans!.plans = s.plans!.plans.filter((p) => {
    p.recordIds = p.recordIds.filter((x) => !ids.has(x));
    if (p.recordIds.length) return true;
    plans++;
    return false;
  });
  s.stats!.templates = recountStats(s.history!.records);
  return { removed, plans };
}

function run(store: GenerationStore, pick: (s: Partial<StoreState>) => GenerationRecord[], opts: DeleteOptions): DeleteResult {
  const { removed, skipped, plans } = store.transact(['history', 'queue', 'plans', 'stats'], (s) => {
    const skipped: DeleteResult['skipped'] = [];
    const ids = new Set<string>();
    for (const r of pick(s)) {
      const why = busyReason(r, opts.currentId);
      if (why) skipped.push({ id: r.id, number: r.number, reason: why });
      else ids.add(r.id);
    }
    return { ...applyDelete(s, ids), skipped };
  });
  let files = 0;
  if (opts.files) for (const r of removed) files += removeFiles(r);
  return { deleted: removed.length, files, plans, skipped };
}

/** Deletes the given records (unknown ids are ignored). */
export function deleteRecords(store: GenerationStore, ids: string[], opts: DeleteOptions = {}): DeleteResult {
  const want = new Set(ids);
  return run(store, (s) => s.history!.records.filter((r) => want.has(r.id)), opts);
}

/** Deletes a plan with all its videos (the plan stays if some of them are busy). */
export function deletePlan(store: GenerationStore, planId: string, opts: DeleteOptions = {}): DeleteResult {
  if (!store.read('plans').plans.some((p) => p.id === planId)) throw new Error('Plan not found');
  return run(
    store,
    (s) => {
      const plan = s.plans!.plans.find((p) => p.id === planId);
      const want = new Set(plan?.recordIds ?? []);
      return s.history!.records.filter((r) => want.has(r.id) || r.planId === planId);
    },
    opts,
  );
}

/** Deletes the whole generation history, every plan and the queue (generator settings are kept). */
export function clearHistory(store: GenerationStore, opts: DeleteOptions = {}): DeleteResult {
  return run(store, (s) => [...s.history!.records], opts);
}
