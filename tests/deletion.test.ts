import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { GenerationStore } from '../server/generation/store';
import { createPlan, PlanningContext } from '../server/generation/planner';
import { clearHistory, deletePlan, deleteRecords } from '../server/generation/deletion';
import { filterRecords } from '../server/generation/routes';

const dirs: string[] = [];
function store(): GenerationStore {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ps-del-'));
  dirs.push(d);
  return new GenerationStore(d);
}
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

describe('deleting history', () => {
  it('deletes records from history, queue and plans, recounts statistics and frees fingerprints', () => {
    const s = store();
    const { plan, records } = createPlan(s, { startDate: '2027-01-01', days: 3, perDay: 1, mode: 'preplanned', approve: true, seed: 5 });
    expect(s.read('queue').items.length).toBe(3);
    const gone = records[0];
    const res = deleteRecords(s, [gone.id, 'unknown-id']);
    expect(res).toMatchObject({ deleted: 1, files: 0, plans: 0, skipped: [] });
    expect(s.record(gone.id)).toBeUndefined();
    expect(s.read('queue').items).not.toContain(gone.id);
    expect(s.read('plans').plans.find((p) => p.id === plan.id)!.recordIds).toEqual(records.slice(1).map((r) => r.id));
    const total = Object.values(s.read('stats').templates).reduce((a, t) => a + (t?.generated ?? 0), 0);
    expect(total).toBe(2);
    // the deleted concept no longer reserves its fingerprint
    const ctx = new PlanningContext(s.records(), s.config());
    expect(ctx.exact.has(gone.exactHash)).toBe(false);
  });

  it('skips videos that are rendering or uploading', () => {
    const s = store();
    const { records } = createPlan(s, { startDate: '2027-01-01', days: 3, perDay: 1, mode: 'preplanned', seed: 6 });
    s.updateRecord(records[0].id, { status: 'rendering' });
    s.updateRecord(records[1].id, { upload: { status: 'uploading', jobId: 'j', driveFileId: '', link: '', error: '' } });
    const res = deleteRecords(
      s,
      records.map((r) => r.id),
    );
    expect(res.deleted).toBe(1);
    expect(res.skipped.map((x) => x.id).sort()).toEqual([records[0].id, records[1].id].sort());
    expect(s.records().length).toBe(2);
    // the record the queue is working on is never deleted
    const res2 = deleteRecords(s, [records[1].id], { currentId: records[1].id });
    expect(res2.deleted).toBe(0);
  });

  it('deletes local files only when asked', () => {
    const s = store();
    const { records } = createPlan(s, { startDate: '2027-01-01', days: 2, perDay: 1, mode: 'preplanned', seed: 7 });
    const out = path.join(s.dir, 'out');
    fs.mkdirSync(out);
    const mk = (r: (typeof records)[number], name: string) => {
      const files = { video: path.join(out, `${name}.mp4`), metadata: path.join(out, `${name}.json`), thumbnail: path.join(out, `${name}.jpg`) };
      for (const f of Object.values(files)) fs.writeFileSync(f, 'x');
      s.updateRecord(r.id, { status: 'rendered', output: { ...files, size: 1, duration: 30, width: 1080, height: 1920, renderSec: 12 } });
      return files;
    };
    const keep = mk(records[0], 'a');
    const drop = mk(records[1], 'b');
    expect(Object.values(s.read('stats').templates).length).toBeGreaterThan(0);
    deleteRecords(s, [records[0].id]);
    expect(Object.values(keep).every((f) => fs.existsSync(f))).toBe(true);
    const res = deleteRecords(s, [records[1].id], { files: true });
    expect(res.files).toBe(3);
    expect(Object.values(drop).some((f) => fs.existsSync(f))).toBe(false);
  });

  it('deletes a whole plan, or everything matching a filter', () => {
    const s = store();
    const a = createPlan(s, { startDate: '2027-01-01', days: 2, perDay: 1, mode: 'preplanned', seed: 8 });
    const b = createPlan(s, { startDate: '2027-02-01', days: 2, perDay: 1, mode: 'preplanned', seed: 9 });
    const res = deletePlan(s, a.plan.id);
    expect(res).toMatchObject({ deleted: 2, plans: 1 });
    expect(s.read('plans').plans.map((p) => p.id)).toEqual([b.plan.id]);
    expect(() => deletePlan(s, a.plan.id)).toThrow(/not found/);
    const matching = filterRecords(s.records(), { from: '2027-02-02' }).map((r) => r.id);
    expect(matching.length).toBe(1);
    expect(deleteRecords(s, matching).deleted).toBe(1);
  });

  it('clears everything and restarts numbering, keeping the generator settings', () => {
    const s = store();
    s.transact(['config'], (x) => {
      x.config!.minNovelty = 80;
    });
    createPlan(s, { startDate: '2027-01-01', days: 3, perDay: 2, mode: 'preplanned', approve: true, seed: 10 });
    const res = clearHistory(s);
    expect(res.deleted).toBe(6);
    expect(s.records()).toEqual([]);
    expect(s.read('plans').plans).toEqual([]);
    expect(s.read('queue').items).toEqual([]);
    expect(s.read('stats').templates).toEqual({});
    expect(s.config().minNovelty).toBe(80);
    const again = createPlan(s, { startDate: '2027-01-01', days: 1, perDay: 1, mode: 'preplanned', seed: 11 });
    expect(again.records[0].number).toBe(1);
  });
});
