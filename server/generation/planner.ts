import crypto from 'node:crypto';
import { templateDef } from '../../src/templates/catalog';
import { defaultTemplateSettings, DEFAULT_EXPORT } from '../../src/settings/defaults';
import { THEME_IDS, applyTheme } from '../../src/engine/themes/themes';
import { ENGINE_VERSION } from '../../src/engine/version';
import { Rng } from '../../src/utils/random';
import { LEGACY_TEMPLATE_IDS, V2_TEMPLATE_IDS, type Difficulty, type ExportSettings, type TemplateId, type TemplateSettings } from '../../src/types/settings';
import {
  RESERVING_STATUSES,
  type GenerationConfig,
  type GenerationPlan,
  type GenerationRecord,
  type NoveltyReport,
  type PlanMode,
  type PlanShortfall,
  type StructureSnapshot,
} from '../../src/types/generation';
import { cinemaPreset } from '../../src/engine/presentation/profiles';
import { capabilitiesOf } from '../../src/engine/presentation/capabilities';
import type { CinemaSettings } from '../../src/types/settings';
import { exactHash, novelty, structuralFingerprint, subjectOf, type NoveltySubject } from './fingerprint';
import { appendLog, type GenerationStore, type StoreState } from './store';

export interface Candidate {
  template: TemplateId;
  seed: number;
  settings: TemplateSettings;
  export: ExportSettings;
  structure: StructureSnapshot;
  conceptName: string;
  hook: string;
  theme: string;
  exactHash: string;
  structuralFingerprint: string;
  novelty: NoveltyReport;
}

const DAY = 86_400_000;

export function addDays(date: string, n: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
}

export function todayLocal(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Templates the generator may choose (enabled in preferences; legacy optional). */
export function enabledTemplates(cfg: GenerationConfig): TemplateId[] {
  const ids: TemplateId[] = [...V2_TEMPLATE_IDS, ...(cfg.includeLegacy ? LEGACY_TEMPLATE_IDS : [])];
  return ids.filter((t) => cfg.templates[t]?.enabled !== false);
}

/** In-memory view of everything that reserves uniqueness, updated as a batch is planned. */
export class PlanningContext {
  subjects: NoveltySubject[] = [];
  exact = new Map<string, string>();
  structural = new Map<string, string>();
  /** template → planning dates in use */
  templateDates = new Map<TemplateId, string[]>();
  recent: Array<{ date: string; mechanics: string[]; environment: string; theme: string; template: TemplateId }> = [];

  constructor(
    records: readonly GenerationRecord[],
    readonly cfg: GenerationConfig,
    exclude: ReadonlySet<string> = new Set(),
  ) {
    for (const r of records) if (RESERVING_STATUSES.includes(r.status) && !exclude.has(r.id)) this.add(r);
  }

  add(r: Pick<GenerationRecord, 'id' | 'template' | 'structure' | 'theme' | 'date' | 'exactHash' | 'structuralFingerprint'>): void {
    this.subjects.push(subjectOf(r));
    this.exact.set(r.exactHash, r.id);
    // the structural fingerprint is date-bound (uniqueness window), so remember the latest date per fp
    const prev = this.structural.get(r.structuralFingerprint);
    if (!prev || prev < `${r.date}|${r.id}`) this.structural.set(r.structuralFingerprint, `${r.date}|${r.id}`);
    const list = this.templateDates.get(r.template) ?? [];
    list.push(r.date);
    this.templateDates.set(r.template, list);
    this.recent.push({
      date: r.date,
      mechanics: [r.structure.primaryMechanic, ...r.structure.secondaryMechanics],
      environment: r.structure.environmentType,
      theme: r.theme,
      template: r.template,
    });
  }

  inWindow(date: string, other: string): boolean {
    const w = this.cfg.window;
    if (w === 'lifetime') return true;
    return Math.abs(Date.parse(`${date}T00:00:00Z`) - Date.parse(`${other}T00:00:00Z`)) / DAY < w;
  }

  windowSubjects(date: string): NoveltySubject[] {
    return this.subjects.filter((s) => this.inWindow(date, s.date));
  }

  structuralConflict(fp: string, date: string): string | null {
    const v = this.structural.get(fp);
    if (!v) return null;
    const [d, id] = v.split('|');
    return this.inWindow(date, d) ? id : null;
  }

  /** mechanics / environments / themes of the closest records (to vary the next ones) */
  near(date: string, n = 8): PlanningContext['recent'] {
    return [...this.recent].sort((a, b) => Math.abs(Date.parse(a.date) - Date.parse(date)) - Math.abs(Date.parse(b.date) - Date.parse(date))).slice(0, n);
  }

  daysSinceTemplate(t: TemplateId, date: string): number {
    const list = this.templateDates.get(t);
    if (!list?.length) return Infinity;
    let best = Infinity;
    const x = Date.parse(`${date}T00:00:00Z`);
    for (const d of list) best = Math.min(best, Math.abs(x - Date.parse(`${d}T00:00:00Z`)) / DAY);
    return best;
  }
}

function pickWeighted<T>(rng: Rng, items: readonly T[], weight: (t: T) => number): T {
  const ws = items.map(weight);
  const total = ws.reduce((a, b) => a + b, 0);
  if (total <= 0) return rng.pick(items);
  let x = rng.next() * total;
  for (let i = 0; i < items.length; i++) {
    x -= ws[i];
    if (x <= 0) return items[i];
  }
  return items[items.length - 1];
}

function pickDifficulty(rng: Rng, mix: Record<Difficulty, number>): Difficulty {
  return pickWeighted(rng, ['easy', 'medium', 'hard'] as const, (d) => Math.max(0, mix[d] ?? 0));
}

/**
 * Video length: the generator's duration range, but a template's own minimum always wins (a race needs
 * about a minute, a three-round tournament about two) — such templates may go up to 15 s past it.
 */
export function chooseDuration(rng: Rng, template: TemplateId, cfg: GenerationConfig, params?: unknown): number {
  const def = templateDef(template);
  const [a, b] = (params && def.durationFor ? (def.durationFor as (p: unknown) => [number, number])(params) : null) ?? def.durationRange;
  const lo = Math.max(a, cfg.durationMin);
  const hi = Math.min(b, Math.max(cfg.durationMax, a + 15));
  if (lo <= hi) return rng.int(Math.round(lo), Math.round(hi) + 1);
  return Math.round(Math.min(Math.max((a + b) / 2, cfg.durationMin), cfg.durationMax));
}

/** Builds complete settings for a concept (params, theme, overlay with hook, audio). */
export function buildCandidate(template: TemplateId, rng: Rng, date: string, ctx: PlanningContext, opts: { difficulty?: Difficulty; theme?: string } = {}): Candidate {
  const cfg = ctx.cfg;
  const def = templateDef(template);
  const near = ctx.near(date);
  const difficulty = opts.difficulty ?? pickDifficulty(rng, cfg.difficultyMix);
  const params = def.randomize({
    rng,
    difficulty,
    allowedObjects: cfg.objects,
    avoidMechanics: new Set(near.flatMap((n) => n.mechanics)),
    avoidEnvironments: new Set(near.map((n) => n.environment.replace(/-arena$/, ''))),
  }) as TemplateSettings['params'];
  const seed = rng.int(1, 2_147_483_646);
  (params as { seed: number }).seed = seed;
  const base = defaultTemplateSettings(template);
  const allowedThemes = cfg.themes.length ? THEME_IDS.filter((t) => cfg.themes.includes(t)) : THEME_IDS;
  const recentThemes = new Set(near.slice(0, 5).map((n) => n.theme));
  const freshThemes = allowedThemes.filter((t) => !recentThemes.has(t));
  const theme = opts.theme ?? rng.pick(freshThemes.length ? freshThemes : allowedThemes);
  const themed = applyTheme(theme, base.appearance, base.overlay);
  const conceptName = def.conceptName(params as never);
  const hooks = def.hooks(params as never);
  const hook = hooks.length ? rng.pick(hooks) : conceptName;
  const settings: TemplateSettings = {
    params,
    appearance: themed.appearance,
    // no title text burned into generated videos (the concept name goes to the metadata sidecar / Drive only)
    overlay: { ...themed.overlay, title: '', subtitle: '', introText: hook, countdown: true },
    audio: base.audio,
    cinema: chooseCinema(template, seed),
  };
  const ex: ExportSettings = {
    ...DEFAULT_EXPORT,
    aspect: cfg.aspect,
    resolution: cfg.resolution,
    fps: cfg.fps,
    quality: cfg.quality,
    duration: chooseDuration(rng, template, cfg, params),
  };
  const structure = def.describe(params as never) as StructureSnapshot;
  return finishCandidate(template, seed, settings, ex, structure, conceptName, hook, theme, date, ctx);
}

/**
 * Presentation for a new concept: cinematic by default, with some High-energy and Satisfying videos, and
 * small deterministic variations (camera, leaderboard, racer size, intro and celebration length) so the
 * channel does not look the same every day. Drawn from a stream of its own (derived from the seed), so it
 * never shifts the planner's main random stream. Legacy templates keep the classic presentation.
 */
export function chooseCinema(template: TemplateId, seed: number): CinemaSettings {
  if (LEGACY_TEMPLATE_IDS.includes(template as never)) return cinemaPreset('classic');
  const r = new Rng(((seed >>> 0) ^ 0x2c1b3c6d) >>> 0);
  const caps = capabilitiesOf(template);
  const roll = r.next();
  const profile = caps.kind === 'objective' ? (roll < 0.6 ? 'satisfying' : 'cinematic') : roll < 0.62 ? 'cinematic' : roll < 0.87 ? 'energy' : 'satisfying';
  const c = cinemaPreset(profile);
  const round = (v: number, s: number) => Math.round(v / s) * s;
  c.introSeconds = round(r.range(1.5, 2.2), 0.1);
  c.celebrationSeconds = round(r.range(2.2, 2.9), 0.1);
  if (caps.camera && c.dynamicCamera) c.cameraTracking = r.next() < 0.7 ? 'group' : 'leader';
  if (caps.leaderboard && c.leaderboard !== 'hidden') c.leaderboard = r.next() < 0.7 ? 'top3' : 'leader';
  c.ballScale = round(Math.max(c.ballScale, r.range(1.15, 1.35)), 0.05);
  return c;
}

export function finishCandidate(
  template: TemplateId,
  seed: number,
  settings: TemplateSettings,
  ex: ExportSettings,
  structure: StructureSnapshot,
  conceptName: string,
  hook: string,
  theme: string,
  date: string,
  ctx: PlanningContext,
): Candidate {
  const eh = exactHash(template, settings, ex);
  const sf = structuralFingerprint(template, structure);
  const nv = novelty({ id: '', template, structure, theme, date }, ctx.windowSubjects(date));
  return { template, seed, settings, export: ex, structure, conceptName, hook, theme, exactHash: eh, structuralFingerprint: sf, novelty: nv };
}

export interface SlotResult {
  candidate: Candidate | null;
  shortfall: PlanShortfall | null;
}

/**
 * Finds the best concept for one slot. Exact and structural duplicates inside the window are never
 * accepted; the novelty threshold is never lowered — when no candidate reaches it the slot is
 * reported as a shortfall (with the best score found).
 */
export function pickForSlot(date: string, slot: number, rng: Rng, ctx: PlanningContext, opts: { template?: TemplateId; minNovelty: number }): SlotResult {
  const cfg = ctx.cfg;
  const pool = opts.template ? [opts.template] : enabledTemplates(cfg);
  if (!pool.length) return { candidate: null, shortfall: { date, slot, reason: 'No templates are enabled', bestScore: 0 } };
  const sameDay = new Set(ctx.recent.filter((r) => r.date === date).map((r) => r.template));
  let best: Candidate | null = null;
  let passing: Candidate[] = [];
  let dupes = 0;
  for (let attempt = 0; attempt < cfg.attemptsPerSlot; attempt++) {
    const t = pickWeighted(rng, pool, (id) => {
      const pref = cfg.templates[id];
      const since = ctx.daysSinceTemplate(id, date);
      const fresh = since === Infinity ? 4 : Math.min(4, 0.2 + since / 2);
      return (pref?.weight ?? 1) * (pref?.favourite ? 1.5 : 1) * fresh * (sameDay.has(id) && pool.length > 1 ? 0.05 : 1);
    });
    const c = buildCandidate(t, rng, date, ctx);
    if (ctx.exact.has(c.exactHash) || ctx.structuralConflict(c.structuralFingerprint, date)) {
      dupes++;
      continue;
    }
    const v = templateDef(t).validate(c.settings.params as never);
    if (v.length) continue;
    if (!best || c.novelty.score > best.novelty.score) best = c;
    if (c.novelty.score >= opts.minNovelty) {
      passing.push(c);
      if (passing.length >= 4) break;
    }
  }
  if (passing.length) {
    passing = passing.sort((a, b) => b.novelty.score - a.novelty.score);
    return { candidate: passing[0], shortfall: null };
  }
  const reason = best
    ? `Best concept scored ${best.novelty.score} (minimum ${opts.minNovelty}); closest earlier video ${best.novelty.closestId || '—'}`
    : dupes
      ? 'Every candidate duplicated an existing concept inside the uniqueness window'
      : 'No valid candidate could be generated';
  return { candidate: null, shortfall: { date, slot, reason, bestScore: best?.novelty.score ?? 0 } };
}

export function newId(): string {
  return crypto.randomBytes(6).toString('hex');
}

export function recordFromCandidate(c: Candidate, number: number, date: string, slot: number, planId: string, status: GenerationRecord['status']): GenerationRecord {
  const now = new Date().toISOString();
  const r: GenerationRecord = {
    id: newId(),
    number,
    createdAt: now,
    updatedAt: now,
    status,
    planId,
    date,
    slot,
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
    engineVersion: ENGINE_VERSION,
    preflight: null,
    output: null,
    upload: { status: 'none', jobId: '', driveFileId: '', link: '', error: '' },
    result: null,
    attempts: 0,
    error: '',
    owner: 0,
    parentId: '',
    favourite: false,
    log: [],
  };
  appendLog(r, `Planned: ${c.conceptName} (novelty ${c.novelty.score})`);
  return r;
}

export interface PlanRequest {
  name?: string;
  startDate: string;
  days: number;
  perDay: number;
  mode: PlanMode;
  template?: TemplateId;
  minNovelty?: number;
  /** queue immediately (skip the approval step) */
  approve?: boolean;
  seed?: number;
}

export interface PlanOutcome {
  plan: GenerationPlan;
  records: GenerationRecord[];
  shortfalls: PlanShortfall[];
}

/** Plans `days × perDay` concepts (adaptive: only the first day now; later days on demand). */
export function createPlan(store: GenerationStore, req: PlanRequest): PlanOutcome {
  const days = Math.max(1, Math.min(3660, Math.floor(req.days)));
  const perDay = Math.max(1, Math.min(50, Math.floor(req.perDay)));
  return store.transact(['history', 'plans', 'queue', 'config', 'stats'], (s) => {
    const cfg = s.config!;
    const minNovelty = req.minNovelty ?? cfg.minNovelty;
    const seed = req.seed ?? crypto.randomBytes(4).readUInt32LE(0);
    const now = new Date().toISOString();
    const plan: GenerationPlan = {
      id: newId(),
      name: req.name?.trim() || `${days} day${days === 1 ? '' : 's'} × ${perDay}/day from ${req.startDate}`,
      createdAt: now,
      updatedAt: now,
      mode: req.mode,
      startDate: req.startDate,
      days,
      perDay,
      status: req.approve ? 'approved' : 'draft',
      recordIds: [],
      shortfalls: [],
      generatedThrough: '',
      seed,
      minNovelty,
    };
    const daysNow = req.mode === 'adaptive' ? 1 : days;
    const out = fillDays(s, plan, req.startDate, daysNow, { template: req.template, approve: !!req.approve });
    s.plans!.plans.unshift(plan);
    return { plan, records: out.records, shortfalls: out.shortfalls };
  });
}

/** Generates `count` days of a plan starting at `from` inside an open transaction. */
export function fillDays(
  s: Partial<StoreState>,
  plan: GenerationPlan,
  from: string,
  count: number,
  opts: { template?: TemplateId; approve: boolean },
): { records: GenerationRecord[]; shortfalls: PlanShortfall[] } {
  const cfg = s.config!;
  const ctx = new PlanningContext(s.history!.records, cfg);
  const rng = new Rng((plan.seed ^ hashDate(from)) >>> 0 || 1);
  const records: GenerationRecord[] = [];
  const shortfalls: PlanShortfall[] = [];
  for (let d = 0; d < count; d++) {
    const date = addDays(from, d);
    for (let slot = 1; slot <= plan.perDay; slot++) {
      const res = pickForSlot(date, slot, rng, ctx, { template: opts.template, minNovelty: plan.minNovelty });
      if (!res.candidate) {
        shortfalls.push(res.shortfall!);
        continue;
      }
      const r = recordFromCandidate(res.candidate, s.history!.nextNumber++, date, slot, plan.id, opts.approve ? 'queued' : 'planned');
      ctx.add(r);
      s.history!.records.push(r);
      records.push(r);
      plan.recordIds.push(r.id);
      if (opts.approve) s.queue!.items.push(r.id);
      const st = (s.stats!.templates[r.template] ??= { generated: 0, rendered: 0, uploaded: 0, failed: 0, rejected: 0, lastUsed: '', noveltySum: 0, renderSecSum: 0 });
      st.generated++;
      st.noveltySum += r.novelty.score;
      if (r.date > st.lastUsed) st.lastUsed = r.date;
    }
    plan.generatedThrough = date;
  }
  plan.shortfalls.push(...shortfalls);
  plan.updatedAt = new Date().toISOString();
  return { records, shortfalls };
}

function hashDate(d: string): number {
  let h = 2166136261;
  for (let i = 0; i < d.length; i++) h = Math.imul(h ^ d.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Adaptive plans: generate the next `count` days, using everything rendered / rejected so far. */
export function advancePlan(store: GenerationStore, planId: string, count = 1): PlanOutcome {
  return store.transact(['history', 'plans', 'queue', 'config', 'stats'], (s) => {
    const plan = s.plans!.plans.find((p) => p.id === planId);
    if (!plan) throw new Error('Plan not found');
    if (plan.status === 'cancelled') throw new Error('Plan is cancelled');
    const end = addDays(plan.startDate, plan.days - 1);
    const from = plan.generatedThrough ? addDays(plan.generatedThrough, 1) : plan.startDate;
    if (from > end) return { plan, records: [], shortfalls: [] };
    const n = Math.min(count, Math.round((Date.parse(end) - Date.parse(from)) / DAY) + 1);
    const out = fillDays(s, plan, from, n, { approve: plan.status === 'approved' });
    return { plan, ...out };
  });
}
