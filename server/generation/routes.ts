import fs from 'node:fs';
import express, { type Request, type Response, type NextFunction } from 'express';
import { THEME_IDS } from '../../src/engine/themes/themes';
import { OBJECT_KINDS, TEMPLATE_IDS, type TemplateId } from '../../src/types/settings';
import { RECORD_STATUSES, type GenerationConfig, type GenerationRecord, type RecordStatus, type UniquenessWindow } from '../../src/types/generation';
import { createPlan, advancePlan, addDays, todayLocal, type PlanRequest } from './planner';
import { approve, approvePlan, cancelPlan, cancelRecord, edit, moveInQueue, regenerate, reject, retry, setFavourite, variation, type EditPatch } from './operations';
import type { GenerationStore } from './store';
import { clearHistory, deletePlan, deleteRecords } from './deletion';
import type { QueueRunner } from './queue';

const wrap =
  (fn: (req: Request, res: Response) => unknown) =>
  (req: Request, res: Response, next: NextFunction): void => {
    try {
      Promise.resolve(fn(req, res)).catch((e: unknown) => sendError(res, e));
    } catch (e) {
      sendError(res, e);
    }
    void next;
  };

function sendError(res: Response, e: unknown): void {
  if (res.headersSent) return;
  res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
}

/** Record without the heavy per-video log for list views. */
function lite(r: GenerationRecord) {
  const { log, settings, ...rest } = r;
  void log;
  return {
    ...rest,
    settings: { params: settings.params, appearance: { theme: settings.appearance.theme, background: settings.appearance.background, palette: settings.appearance.palette } },
  };
}

const CSV_COLUMNS = [
  'number',
  'id',
  'date',
  'slot',
  'status',
  'template',
  'conceptName',
  'hook',
  'theme',
  'seed',
  'novelty',
  'quality',
  'winner',
  'duration',
  'file',
  'uploadStatus',
  'driveLink',
  'exactHash',
  'structuralFingerprint',
  'createdAt',
] as const;

function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(records: GenerationRecord[]): string {
  const rows = records.map((r) =>
    [
      r.number,
      r.id,
      r.date,
      r.slot,
      r.status,
      r.template,
      r.conceptName,
      r.hook,
      r.theme,
      r.seed,
      r.novelty.score,
      r.preflight?.quality ?? '',
      r.result?.winner ?? '',
      r.export.duration,
      r.output?.video ?? '',
      r.upload.status,
      r.upload.link,
      r.exactHash,
      r.structuralFingerprint,
      r.createdAt,
    ]
      .map(csvCell)
      .join(','),
  );
  return [CSV_COLUMNS.join(','), ...rows].join('\r\n');
}

export function filterRecords(all: GenerationRecord[], q: Record<string, unknown>): GenerationRecord[] {
  let list = all;
  const status = String(q.status ?? '');
  if (status) {
    const set = new Set(status.split(','));
    list = list.filter((r) => set.has(r.status));
  }
  if (q.template) list = list.filter((r) => r.template === q.template);
  if (q.planId) list = list.filter((r) => r.planId === q.planId);
  if (q.from) list = list.filter((r) => r.date >= String(q.from));
  if (q.to) list = list.filter((r) => r.date <= String(q.to));
  if (q.favourite === '1') list = list.filter((r) => r.favourite);
  const text = String(q.q ?? '')
    .trim()
    .toLowerCase();
  if (text) list = list.filter((r) => `${r.number} ${r.conceptName} ${r.hook} ${r.template} ${r.theme} ${r.seed} ${r.result?.winner ?? ''}`.toLowerCase().includes(text));
  const sort = String(q.sort ?? 'newest');
  const by: Record<string, (a: GenerationRecord, b: GenerationRecord) => number> = {
    newest: (a, b) => b.number - a.number,
    oldest: (a, b) => a.number - b.number,
    date: (a, b) => a.date.localeCompare(b.date) || a.slot - b.slot,
    novelty: (a, b) => b.novelty.score - a.novelty.score,
    quality: (a, b) => (b.preflight?.quality ?? -1) - (a.preflight?.quality ?? -1),
    template: (a, b) => a.template.localeCompare(b.template) || b.number - a.number,
  };
  return [...list].sort(by[sort] ?? by.newest);
}

function sanitizeConfig(body: Partial<GenerationConfig>, cur: GenerationConfig): GenerationConfig {
  const next = { ...cur };
  const num = (v: unknown, lo: number, hi: number, fb: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : fb);
  next.minNovelty = num(body.minNovelty, 0, 100, cur.minNovelty);
  if (body.window !== undefined) {
    const w = body.window as UniquenessWindow;
    if (![30, 90, 180, 365, 'lifetime'].includes(w)) throw new Error('Uniqueness window must be 30, 90, 180, 365 days or lifetime');
    next.window = w;
  }
  if (Array.isArray(body.themes)) next.themes = body.themes.filter((t) => THEME_IDS.includes(t));
  if (Array.isArray(body.objects)) next.objects = body.objects.filter((o) => OBJECT_KINDS.includes(o));
  if (body.difficultyMix)
    next.difficultyMix = { easy: num(body.difficultyMix.easy, 0, 10, 1), medium: num(body.difficultyMix.medium, 0, 10, 2), hard: num(body.difficultyMix.hard, 0, 10, 1) };
  next.durationMin = num(body.durationMin, 10, 180, cur.durationMin);
  next.durationMax = num(body.durationMax, next.durationMin, 600, Math.max(next.durationMin, cur.durationMax));
  if (body.aspect && ['9:16', '1:1', '16:9'].includes(body.aspect)) next.aspect = body.aspect;
  if (body.resolution && [720, 1080, 1440, 2160].includes(body.resolution)) next.resolution = body.resolution;
  if (body.fps && [30, 60].includes(body.fps)) next.fps = body.fps;
  if (body.quality && ['standard', 'high', 'maximum'].includes(body.quality)) next.quality = body.quality;
  if (typeof body.includeLegacy === 'boolean') next.includeLegacy = body.includeLegacy;
  if (typeof body.autoUpload === 'boolean') next.autoUpload = body.autoUpload;
  next.attemptsPerSlot = Math.round(num(body.attemptsPerSlot, 5, 400, cur.attemptsPerSlot));
  next.maxRetries = Math.round(num(body.maxRetries, 0, 10, cur.maxRetries));
  next.minEntertainmentScore = Math.round(num(body.minEntertainmentScore, 0, 95, cur.minEntertainmentScore ?? 55));
  if (body.templates && typeof body.templates === 'object') {
    for (const [id, p] of Object.entries(body.templates)) {
      if (!TEMPLATE_IDS.includes(id as TemplateId) || !p) continue;
      next.templates[id as TemplateId] = { enabled: p.enabled !== false, favourite: !!p.favourite, weight: num(p.weight, 0, 3, 1) };
    }
  }
  return next;
}

function planDates(when: string): { start: string; days: number } {
  const today = todayLocal();
  switch (when) {
    case 'tomorrow':
      return { start: addDays(today, 1), days: 1 };
    case 'week':
      return { start: today, days: 7 };
    default:
      return { start: today, days: 1 };
  }
}

export function generationRouter(store: GenerationStore, runner: QueueRunner): express.Router {
  const r = express.Router();
  r.use(express.json({ limit: '4mb' }));

  r.get('/overview', (_req, res) => {
    const records = store.records();
    const counts = Object.fromEntries(RECORD_STATUSES.map((s) => [s, 0])) as Record<RecordStatus, number>;
    for (const x of records) counts[x.status]++;
    const today = todayLocal();
    const plans = store.read('plans').plans;
    res.json({
      counts,
      total: records.length,
      today: records.filter((x) => x.date === today).map(lite),
      recent: filterRecords(records, { status: 'rendered,uploaded' }).slice(0, 8).map(lite),
      failed: filterRecords(records, { status: 'failed' }).slice(0, 5).map(lite),
      queue: runner.progress,
      stats: store.read('stats').templates,
      config: store.config(),
      plans: plans.slice(0, 5),
      shortfalls: plans
        .filter((p) => p.status !== 'cancelled')
        .flatMap((p) => p.shortfalls.map((s) => ({ ...s, planId: p.id, plan: p.name })))
        .slice(0, 20),
    });
  });

  // ---- config / template preferences ----------------------------------------------------------------------
  r.get('/config', (_req, res) => {
    res.json(store.config());
  });
  r.put(
    '/config',
    wrap((req, res) => {
      const next = store.transact(['config'], (s) => {
        s.config = sanitizeConfig(req.body as Partial<GenerationConfig>, s.config!);
        return s.config;
      });
      res.json(next);
    }),
  );
  r.get('/stats', (_req, res) => {
    res.json(store.read('stats').templates);
  });

  // ---- records ----------------------------------------------------------------------------------------------
  r.get('/records', (req, res) => {
    const list = filterRecords(store.records(), req.query as Record<string, unknown>);
    const limit = Math.max(1, Math.min(1000, Number(req.query.limit) || 200));
    const offset = Math.max(0, Number(req.query.offset) || 0);
    res.json({ total: list.length, records: list.slice(offset, offset + limit).map(lite) });
  });
  r.get('/records/export.:fmt', (req, res) => {
    const list = filterRecords(store.records(), req.query as Record<string, unknown>);
    const stamp = todayLocal();
    if (req.params.fmt === 'csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="physics-studio-history-${stamp}.csv"`);
      res.send('﻿' + toCsv(list));
    } else {
      res.setHeader('Content-Disposition', `attachment; filename="physics-studio-history-${stamp}.json"`);
      res.json(list);
    }
  });
  r.get('/records/:id', (req, res) => {
    const x = store.record(String(req.params.id));
    if (!x) res.status(404).json({ error: 'Not found' });
    else res.json(x);
  });
  r.patch(
    '/records/:id',
    wrap((req, res) => {
      res.json(edit(store, String(req.params.id), req.body as EditPatch));
    }),
  );
  // ---- deleting ----------------------------------------------------------------------------------------------
  r.post(
    '/records/delete',
    wrap((req, res) => {
      const b = (req.body ?? {}) as { ids?: unknown; filter?: unknown; files?: unknown };
      // either explicit ids, or every record matching the History filters
      const ids =
        b.filter && typeof b.filter === 'object'
          ? filterRecords(store.records(), b.filter as Record<string, unknown>).map((x) => x.id)
          : Array.isArray(b.ids)
            ? b.ids.map(String).slice(0, 100000)
            : [];
      if (!ids.length) throw new Error('Nothing to delete');
      res.json(deleteRecords(store, ids, { files: b.files === true, currentId: runner.progress.currentId }));
    }),
  );
  r.post(
    '/history/clear',
    wrap((req, res) => {
      const b = (req.body ?? {}) as { confirm?: unknown; files?: unknown };
      if (b.confirm !== 'DELETE') throw new Error('Confirmation missing');
      res.json(clearHistory(store, { files: b.files === true, currentId: runner.progress.currentId }));
    }),
  );
  r.post(
    '/records/:id/:action',
    wrap((req, res) => {
      const id = String(req.params.id);
      const body = (req.body ?? {}) as Record<string, unknown>;
      switch (req.params.action) {
        case 'approve':
          res.json({ approved: approve(store, [id]) });
          return;
        case 'reject':
          res.json(reject(store, id, typeof body.reason === 'string' && body.reason ? body.reason : undefined));
          return;
        case 'regenerate':
          res.json(regenerate(store, id, { template: TEMPLATE_IDS.includes(body.template as TemplateId) ? (body.template as TemplateId) : undefined }));
          return;
        case 'retry':
          res.json(retry(store, id));
          return;
        case 'cancel':
          if (runner.progress.currentId === id) {
            res.json({ cancelled: runner.cancelCurrent() });
            return;
          }
          res.json(cancelRecord(store, id));
          return;
        case 'favourite':
          res.json(setFavourite(store, id, !!body.favourite));
          return;
        case 'variation':
          res.json(variation(store, id));
          return;
        case 'upload': {
          const rec = store.record(id);
          if (!rec?.output || !fs.existsSync(rec.output.video)) throw new Error('This video has not been rendered (or the file was moved)');
          runner.upload(rec);
          res.json(store.record(id));
          return;
        }
        default:
          res.status(404).json({ error: 'Unknown action' });
      }
    }),
  );
  const sendOutput = (kind: 'video' | 'thumbnail' | 'metadata') => (req: Request, res: Response) => {
    const x = store.record(String(req.params.id));
    const file = x?.output?.[kind];
    if (!file || !fs.existsSync(file)) {
      res.status(404).end();
      return;
    }
    if (req.query.download) res.download(file);
    else res.sendFile(file);
  };
  r.get('/records/:id/video', sendOutput('video'));
  r.get('/records/:id/thumbnail', sendOutput('thumbnail'));
  r.get('/records/:id/metadata', sendOutput('metadata'));

  // ---- plans ------------------------------------------------------------------------------------------------
  r.get('/plans', (_req, res) => {
    res.json(store.read('plans').plans);
  });
  r.post(
    '/plans',
    wrap((req, res) => {
      const b = req.body as Partial<PlanRequest>;
      if (!b.startDate || !/^\d{4}-\d{2}-\d{2}$/.test(b.startDate)) throw new Error('Start date must be YYYY-MM-DD');
      const out = createPlan(store, {
        name: b.name,
        startDate: b.startDate,
        days: Number(b.days) || 7,
        perDay: Number(b.perDay) || 1,
        mode: b.mode === 'adaptive' ? 'adaptive' : 'preplanned',
        template: TEMPLATE_IDS.includes(b.template as TemplateId) ? b.template : undefined,
        minNovelty: typeof b.minNovelty === 'number' ? b.minNovelty : undefined,
        approve: !!b.approve,
      });
      res.json({ plan: out.plan, created: out.records.length, shortfalls: out.shortfalls });
    }),
  );
  r.post(
    '/plans/:id/:action',
    wrap((req, res) => {
      const id = String(req.params.id);
      switch (req.params.action) {
        case 'approve':
          res.json({ queued: approvePlan(store, id) });
          return;
        case 'cancel':
          res.json({ cancelled: cancelPlan(store, id) });
          return;
        case 'delete':
          res.json(deletePlan(store, id, { files: (req.body as { files?: unknown })?.files === true, currentId: runner.progress.currentId }));
          return;
        case 'advance': {
          const out = advancePlan(store, id, Number((req.body as { days?: number })?.days) || 1);
          res.json({ plan: out.plan, created: out.records.length, shortfalls: out.shortfalls });
          return;
        }
        default:
          res.status(404).json({ error: 'Unknown action' });
      }
    }),
  );

  /** "Generate now / today / tomorrow / next 7 days" buttons: plan, queue and (optionally) start rendering. */
  r.post(
    '/generate',
    wrap((req, res) => {
      const b = req.body as { when?: string; perDay?: number; template?: string; render?: boolean };
      const { start, days } = planDates(String(b.when ?? 'now'));
      const out = createPlan(store, {
        name: b.when === 'week' ? 'Next 7 days' : b.when === 'tomorrow' ? 'Tomorrow' : b.when === 'today' ? 'Today' : 'Generate now',
        startDate: start,
        days,
        perDay: Math.max(1, Math.min(20, Number(b.perDay) || 1)),
        mode: 'preplanned',
        template: TEMPLATE_IDS.includes(b.template as TemplateId) ? (b.template as TemplateId) : undefined,
        approve: true,
      });
      if (b.render !== false && out.records.length) runner.start();
      res.json({ plan: out.plan, created: out.records.length, shortfalls: out.shortfalls, started: runner.isRunning });
    }),
  );

  // ---- queue ------------------------------------------------------------------------------------------------
  r.get('/queue', (_req, res) => {
    const q = store.read('queue');
    const recs = store.records();
    const items = q.items.map((id) => recs.find((x) => x.id === id)).filter((x): x is GenerationRecord => !!x);
    const current = runner.progress.currentId ? recs.find((x) => x.id === runner.progress.currentId) : undefined;
    res.json({ paused: q.paused, progress: runner.progress, current: current ? lite(current) : null, items: items.map(lite) });
  });
  r.post(
    '/queue/:action',
    wrap((req, res) => {
      switch (req.params.action) {
        case 'start':
          runner.start();
          break;
        case 'pause':
          runner.pause();
          break;
        case 'cancel-current':
          runner.cancelCurrent();
          break;
        case 'move': {
          const b = req.body as { id?: string; index?: number };
          moveInQueue(store, String(b.id), Number(b.index) || 0);
          break;
        }
        default:
          res.status(404).json({ error: 'Unknown action' });
          return;
      }
      res.json({ progress: runner.progress, paused: store.read('queue').paused });
    }),
  );

  // ---- calendar ---------------------------------------------------------------------------------------------
  r.get('/calendar', (req, res) => {
    const from = String(req.query.from ?? addDays(todayLocal(), -7));
    const to = String(req.query.to ?? addDays(todayLocal(), 35));
    const days: Record<string, Array<Pick<GenerationRecord, 'id' | 'number' | 'slot' | 'status' | 'template' | 'conceptName'> & { novelty: number }>> = {};
    for (const x of store.records()) {
      if (x.date < from || x.date > to) continue;
      (days[x.date] ??= []).push({ id: x.id, number: x.number, slot: x.slot, status: x.status, template: x.template, conceptName: x.conceptName, novelty: x.novelty.score });
    }
    for (const d of Object.values(days)) d.sort((a, b) => a.slot - b.slot);
    res.json({ from, to, days });
  });

  return r;
}
