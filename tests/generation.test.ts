import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { canonicalJson, exactHash, novelty, recencyWeight, structuralFingerprint } from '../server/generation/fingerprint';
import { FileLock, readJson, writeJsonAtomic } from '../server/generation/jsonStore';
import { GenerationStore } from '../server/generation/store';
import { PlanningContext, addDays, createPlan, advancePlan, enabledTemplates } from '../server/generation/planner';
import { approvePlan, edit, moveInQueue, regenerate, reject, retry, variation } from '../server/generation/operations';
import { QueueRunner } from '../server/generation/queue';
import { preflight } from '../server/generation/preflightCore';
import { filterRecords, toCsv } from '../server/generation/routes';
import { probe } from '../server/ffmpeg/ffmpeg';
import { defaultTemplateSettings, DEFAULT_EXPORT } from '../src/settings/defaults';
import { RESERVING_STATUSES, type GenerationRecord, type PreflightReport } from '../src/types/generation';

const dirs: string[] = [];
function tmpDir(): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ps-gen-'));
  dirs.push(d);
  return d;
}
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true, maxRetries: 5 });
});

function storeWith(cfg: Partial<ReturnType<GenerationStore['config']>> = {}): GenerationStore {
  const s = new GenerationStore(tmpDir());
  s.transact(['config'], (x) => {
    Object.assign(x.config!, cfg);
  });
  return s;
}

/** Checks every uniqueness guarantee over a set of planned records. */
function assertUnique(records: GenerationRecord[], min: number, windowDays: number | 'lifetime'): void {
  const exact = new Set<string>();
  for (const r of records) {
    expect(exact.has(r.exactHash), `exact duplicate #${r.number}`).toBe(false);
    exact.add(r.exactHash);
    expect(r.novelty.score, `novelty of #${r.number}`).toBeGreaterThanOrEqual(min);
  }
  const byFp = new Map<string, string[]>();
  for (const r of records) byFp.set(r.structuralFingerprint, [...(byFp.get(r.structuralFingerprint) ?? []), r.date]);
  for (const [fp, dates] of byFp) {
    dates.sort();
    for (let i = 1; i < dates.length; i++) {
      const gap = (Date.parse(dates[i]) - Date.parse(dates[i - 1])) / 86_400_000;
      if (windowDays === 'lifetime') expect.fail(`structural duplicate ${fp}`);
      expect(gap, `structural repeat ${fp} inside the window`).toBeGreaterThanOrEqual(windowDays);
    }
  }
}

describe('fingerprints and novelty', () => {
  it('canonical JSON ignores key order and float noise', () => {
    expect(canonicalJson({ b: 1, a: [1, { y: 2, x: 0.1 + 0.2 }] })).toBe(canonicalJson({ a: [1, { x: 0.3, y: 2 }], b: 1 }));
  });

  it('exact hash covers every setting; structural fingerprint ignores seed, colours and theme', () => {
    const s = defaultTemplateSettings('colour-takeover');
    const s2 = structuredClone(s);
    (s2.params as { seed: number }).seed++;
    expect(exactHash('colour-takeover', s, DEFAULT_EXPORT)).not.toBe(exactHash('colour-takeover', s2, DEFAULT_EXPORT));
    expect(exactHash('colour-takeover', s, DEFAULT_EXPORT)).toBe(exactHash('colour-takeover', structuredClone(s), DEFAULT_EXPORT));
    const structure = { objective: 'majority', primaryMechanic: 'color-transform', secondaryMechanics: ['b', 'a'], objectFamily: 'geometric', objectType: 'circle', environmentType: 'circle-arena', obstacles: [], difficulty: 'medium' as const, progression: 'snowball', countBucket: 'some' as const };
    expect(structuralFingerprint('colour-takeover', structure)).toBe(structuralFingerprint('colour-takeover', { ...structure, secondaryMechanics: ['a', 'b'] }));
    expect(structuralFingerprint('colour-takeover', structure)).not.toBe(structuralFingerprint('colour-takeover', { ...structure, objectType: 'square' }));
  });

  it('novelty decays with age and is 100 against nothing', () => {
    const structure = { objective: 'o', primaryMechanic: 'm', secondaryMechanics: [], objectFamily: 'f', objectType: 't', environmentType: 'e', obstacles: [], difficulty: 'easy' as const, progression: 'p', countBucket: 'few' as const };
    const a = { id: 'a', template: 'plinko' as const, structure, theme: 'neon', date: '2026-01-01' };
    expect(novelty(a, []).score).toBe(100);
    expect(novelty(a, [{ ...a, id: 'b' }]).score).toBe(0);
    expect(novelty(a, [{ ...a, id: 'b', date: '2026-01-31' }]).score).toBeGreaterThan(90);
    expect(recencyWeight(0)).toBe(1);
    expect(recencyWeight(7)).toBeLessThan(0.3);
  });
});

describe('JSON store', () => {
  it('writes atomically and recovers from a corrupted file using the backup', () => {
    const d = tmpDir();
    const f = path.join(d, 'x.json');
    writeJsonAtomic(f, { v: 1 });
    writeJsonAtomic(f, { v: 2 });
    fs.writeFileSync(f, '{"v": 3, broken');
    expect(readJson(f, () => ({ v: 0 }))).toEqual({ v: 1 });
    expect(fs.existsSync(`${f}.tmp`)).toBe(false);
  });

  it('breaks stale locks left by dead processes and is re-entrant', () => {
    const d = tmpDir();
    const lockFile = path.join(d, '.lock');
    fs.writeFileSync(lockFile, JSON.stringify({ pid: 999999, at: Date.now() }));
    const lock = new FileLock(lockFile, 2000);
    lock.run(() => lock.run(() => expect(fs.existsSync(lockFile)).toBe(true)));
    expect(fs.existsSync(lockFile)).toBe(false);
  });

  it('returns interrupted renders to the queue on start-up (crash recovery)', () => {
    const store = storeWith();
    const { records } = createPlan(store, { startDate: '2027-01-01', days: 2, perDay: 1, mode: 'preplanned', approve: true, seed: 1 });
    store.updateRecord(records[0].id, { status: 'rendering', owner: 999999 });
    store.transact(['queue'], (s) => {
      s.queue!.items = s.queue!.items.filter((x) => x !== records[0].id);
    });
    const { requeued } = store.recover();
    expect(requeued).toEqual([records[0].id]);
    expect(store.record(records[0].id)!.status).toBe('queued');
    expect(store.read('queue').items[0]).toBe(records[0].id);
  });

  it('never stores OAuth tokens in generation files', () => {
    const store = storeWith();
    createPlan(store, { startDate: '2027-01-01', days: 3, perDay: 1, mode: 'preplanned', seed: 2 });
    for (const f of fs.readdirSync(store.dir).filter((x) => x.endsWith('.json'))) {
      expect(fs.readFileSync(path.join(store.dir, f), 'utf8')).not.toMatch(/refresh_token|access_token|client_secret/i);
    }
  });
});

describe('planning', () => {
  it.each([
    [90, 1],
    [90, 3],
    [365, 1],
  ])('plans %i days × %i/day without duplicates at novelty ≥ 75', (days, perDay) => {
    const store = storeWith({ window: 90 });
    const t0 = performance.now();
    const out = createPlan(store, { startDate: '2027-01-01', days, perDay, mode: 'preplanned', seed: 42 });
    const ms = performance.now() - t0;
    expect(out.shortfalls, JSON.stringify(out.shortfalls.slice(0, 3))).toEqual([]);
    expect(out.records.length).toBe(days * perDay);
    assertUnique(out.records, 75, 90);
    // varied: every enabled template is used
    const used = new Set(out.records.map((r) => r.template));
    expect(used.size).toBe(enabledTemplates(store.config()).length);
    expect(ms).toBeLessThan(120_000);
  }, 180_000);

  it('reports shortfalls instead of lowering the threshold', () => {
    const store = storeWith({ attemptsPerSlot: 10 });
    const out = createPlan(store, { startDate: '2027-01-01', days: 3, perDay: 6, mode: 'preplanned', minNovelty: 99, seed: 3 });
    expect(out.shortfalls.length).toBeGreaterThan(0);
    for (const r of out.records) expect(r.novelty.score).toBeGreaterThanOrEqual(99);
    expect(out.shortfalls[0].reason).toMatch(/minimum 99|duplicated/);
    expect(store.read('plans').plans[0].shortfalls.length).toBe(out.shortfalls.length);
  });

  it('is deterministic for the same plan seed and history', () => {
    const a = createPlan(storeWith(), { startDate: '2027-03-01', days: 5, perDay: 2, mode: 'preplanned', seed: 9 });
    const b = createPlan(storeWith(), { startDate: '2027-03-01', days: 5, perDay: 2, mode: 'preplanned', seed: 9 });
    expect(a.records.map((r) => r.exactHash)).toEqual(b.records.map((r) => r.exactHash));
  });

  it('respects history: a second plan avoids everything already reserved', () => {
    const store = storeWith();
    createPlan(store, { startDate: '2027-01-01', days: 20, perDay: 2, mode: 'preplanned', seed: 5 });
    createPlan(store, { startDate: '2027-01-21', days: 20, perDay: 2, mode: 'preplanned', seed: 5 });
    const all = store.records().filter((r) => RESERVING_STATUSES.includes(r.status));
    expect(all.length).toBe(80);
    assertUnique(all, 75, 90);
  });

  it('adaptive plans generate day by day', () => {
    const store = storeWith();
    const out = createPlan(store, { startDate: '2027-05-01', days: 4, perDay: 2, mode: 'adaptive', seed: 6 });
    expect(out.records.length).toBe(2);
    advancePlan(store, out.plan.id, 2);
    const plan = store.read('plans').plans[0];
    expect(plan.recordIds.length).toBe(6);
    expect(plan.generatedThrough).toBe(addDays('2027-05-01', 2));
  });

  it('honours disabled templates and the single-template option', () => {
    const store = storeWith({ templates: { 'ball-multiplier': { enabled: false, favourite: false, weight: 1 } } });
    const out = createPlan(store, { startDate: '2027-01-01', days: 10, perDay: 1, mode: 'preplanned', seed: 7 });
    expect(out.records.some((r) => r.template === 'ball-multiplier')).toBe(false);
    const single = createPlan(storeWith(), { startDate: '2027-01-01', days: 3, perDay: 1, mode: 'preplanned', template: 'colour-takeover', seed: 8 });
    expect(single.records.every((r) => r.template === 'colour-takeover')).toBe(true);
  });
});

describe('record operations', () => {
  it('approve → queue, reject frees the slot, regenerate / edit / variation keep uniqueness', () => {
    const store = storeWith();
    const { plan, records } = createPlan(store, { startDate: '2027-02-01', days: 3, perDay: 1, mode: 'preplanned', seed: 11 });
    expect(records.every((r) => r.status === 'planned')).toBe(true);
    expect(approvePlan(store, plan.id)).toBe(3);
    expect(store.read('queue').items).toEqual(records.map((r) => r.id));
    moveInQueue(store, records[2].id, 0);
    expect(store.read('queue').items[0]).toBe(records[2].id);
    reject(store, records[1].id);
    expect(store.read('queue').items).not.toContain(records[1].id);
    const before = store.record(records[0].id)!.exactHash;
    const rg = regenerate(store, records[0].id, { seed: 123 });
    expect(rg.record.exactHash).not.toBe(before);
    const ed = edit(store, records[2].id, { hook: 'Who wins?', export: { duration: 40 } });
    expect(ed.record.hook).toBe('Who wins?');
    expect(ed.record.export.duration).toBe(40);
    expect(() => edit(store, records[2].id, { params: { initialBalls: -5 } })).toThrow();
    const v = variation(store, records[2].id);
    expect(v.record.parentId).toBe(records[2].id);
    expect(v.record.template).toBe(records[2].template);
    const all = store.records().filter((r) => RESERVING_STATUSES.includes(r.status));
    expect(new Set(all.map((r) => r.exactHash)).size).toBe(all.length);
  });

  it('filters, sorts and exports history', () => {
    const store = storeWith();
    createPlan(store, { startDate: '2027-02-01', days: 4, perDay: 1, mode: 'preplanned', seed: 12 });
    const all = store.records();
    expect(filterRecords(all, { sort: 'oldest' })[0].number).toBe(1);
    expect(filterRecords(all, { q: all[0].conceptName.slice(0, 6) }).length).toBeGreaterThan(0);
    expect(filterRecords(all, { status: 'rendered' })).toEqual([]);
    const csv = toCsv(all);
    expect(csv.split('\r\n').length).toBe(all.length + 1);
    expect(csv.split('\r\n')[0]).toMatch(/^number,id,date/);
  });
});

describe('preflight', () => {
  it('passes a healthy concept and fails one that cannot resolve', () => {
    const s = defaultTemplateSettings('colour-takeover');
    const ok = preflight('colour-takeover', s, { ...DEFAULT_EXPORT, duration: 40 });
    expect(ok.reasons).toEqual([]);
    expect(ok.ok).toBe(true);
    expect(ok.behaviour.length).toBeGreaterThan(10);
    const tooShort = preflight('colour-takeover', s, { ...DEFAULT_EXPORT, duration: 3 });
    expect(tooShort.ok).toBe(false);
  }, 60_000);

  it('checks V1 templates for activity', () => {
    const r = preflight('ball-multiplier', defaultTemplateSettings('ball-multiplier'), { ...DEFAULT_EXPORT, duration: 8 });
    expect(r.ok).toBe(true);
    expect(Object.values(r.events).reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
  });
});

describe('render queue', () => {
  let pfCalls = 0;
  const okPreflight = async (): Promise<PreflightReport> => fakeReport(pfCalls++ % 12);
  const fakeReport = (k: number): PreflightReport => ({ ok: true, reasons: [], quality: 90, finishTime: 1.5, firstEventTime: 0.2, events: { score: 3 }, maxCount: 10, stuckShare: 0, movingShare: 1, stepMsAvg: 0.1, winner: 'Red', summary: 'test', behaviour: Array.from({ length: 12 }, (_, i) => (i === k ? 1 : 0)), ranAt: '' });

  it('renders queued videos with metadata + thumbnail into output/<date>/, persists state, retries', async () => {
    const store = storeWith({ resolution: 720, fps: 30, durationMin: 2, durationMax: 2, quality: 'standard', includeLegacy: false });
    const out = tmpDir();
    const { records } = createPlan(store, { startDate: '2027-04-01', days: 2, perDay: 1, mode: 'preplanned', approve: true, seed: 13, minNovelty: 0 });
    for (const r of records) store.updateRecord(r.id, { export: { ...r.export, duration: 2 } });
    const changes: string[] = [];
    const q = new QueueRunner(store, { outputRoot: () => out, preflight: okPreflight, workers: 1, onChange: (e) => changes.push(e) });
    q.start();
    await q.idle();
    for (const r of records) {
      const done = store.record(r.id)!;
      expect(done.status, done.error).toBe('rendered');
      expect(path.dirname(done.output!.video)).toBe(path.join(out, r.date));
      expect(fs.existsSync(done.output!.thumbnail)).toBe(true);
      const meta = JSON.parse(fs.readFileSync(done.output!.metadata, 'utf8')) as { title: string; hashtags: string[]; seed: number };
      expect(meta.title).toBe(done.conceptName);
      expect(meta.seed).toBe(done.seed);
      expect(JSON.stringify(meta)).not.toMatch(/token|secret/i);
      const p = probe(done.output!.video, true);
      expect(p.videoCodec).toBe('h264');
      expect(p.audioCodec).toBe('aac');
    }
    expect(store.read('queue').items).toEqual([]);
    expect(Object.values(store.read('stats').templates).reduce((a, t) => a + (t?.rendered ?? 0), 0)).toBe(2);
    expect(changes).toContain('record');
    // re-render through retry
    retry(store, records[0].id);
    expect(store.read('queue').items).toEqual([records[0].id]);
  }, 120_000);

  it('pauses after the current video and cancels the running one', async () => {
    const store = storeWith({ resolution: 720, fps: 30, quality: 'standard', includeLegacy: false });
    const out = tmpDir();
    const { records } = createPlan(store, { startDate: '2027-04-01', days: 3, perDay: 1, mode: 'preplanned', approve: true, seed: 14, minNovelty: 0 });
    for (const r of records) store.updateRecord(r.id, { export: { ...r.export, duration: 30 } });
    const q = new QueueRunner(store, { outputRoot: () => out, preflight: okPreflight, workers: 1 });
    q.start();
    q.pause();
    await new Promise((r) => setTimeout(r, 1500));
    expect(q.cancelCurrent()).toBe(true);
    await q.idle();
    expect(store.record(records[0].id)!.status).toBe('cancelled');
    expect(store.record(records[1].id)!.status).toBe('queued');
    expect(store.read('queue').paused).toBe(true);
    expect(fs.readdirSync(path.join(out, records[0].date)).filter((f) => f.endsWith('.mp4'))).toEqual([]);
  }, 60_000);

  it('fails a record after bounded regeneration when preflight keeps failing', async () => {
    const store = storeWith({ maxRetries: 2, includeLegacy: false });
    const { records } = createPlan(store, { startDate: '2027-04-01', days: 1, perDay: 1, mode: 'preplanned', approve: true, seed: 15 });
    let calls = 0;
    const q = new QueueRunner(store, {
      outputRoot: () => tmpDir(),
      preflight: async () => {
        calls++;
        return { ...(await okPreflight()), ok: false, reasons: ['too static'] };
      },
    });
    q.start();
    await q.idle();
    const r = store.record(records[0].id)!;
    expect(r.status).toBe('failed');
    expect(calls).toBe(3);
    expect(r.error).toMatch(/too static/);
    expect(r.log.some((l) => l.message.startsWith('Regenerated'))).toBe(true);
    expect(new PlanningContext(store.records(), store.config()).subjects.length).toBe(0);
  });
});
