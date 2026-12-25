import path from 'node:path';
import type { TemplateId } from '../../src/types/settings';
import type { GenerationConfig, GenerationPlan, GenerationRecord, QueueState, RecordStatus, TemplateStats } from '../../src/types/generation';
import { FileLock, pidAlive, readJson, writeJsonAtomic } from './jsonStore';

/**
 * Persistent generation data (plain JSON in data/, no database):
 *   generation-history.json     every generated concept / video and its status
 *   generation-plans.json       Auto Studio plans
 *   generation-config.json      generator settings and template preferences
 *   render-queue.json           ordered render queue + paused flag
 *   template-statistics.json    per-template counters
 * OAuth tokens are never written here (they live in the token store).
 */

export interface StoreState {
  history: { version: 1; nextNumber: number; records: GenerationRecord[] };
  plans: { version: 1; plans: GenerationPlan[] };
  config: GenerationConfig;
  queue: QueueState;
  stats: { version: 1; templates: Partial<Record<TemplateId, TemplateStats>> };
}

type Part = keyof StoreState;

const FILES: Record<Part, string> = {
  history: 'generation-history.json',
  plans: 'generation-plans.json',
  config: 'generation-config.json',
  queue: 'render-queue.json',
  stats: 'template-statistics.json',
};

export function defaultGenerationConfig(): GenerationConfig {
  return {
    version: 1,
    minNovelty: 75,
    window: 90,
    themes: [],
    objects: [],
    difficultyMix: { easy: 1, medium: 2, hard: 1 },
    durationMin: 30,
    durationMax: 60,
    aspect: '9:16',
    resolution: 1080,
    fps: 60,
    quality: 'high',
    includeLegacy: true,
    autoUpload: false,
    attemptsPerSlot: 40,
    maxRetries: 3,
    minEntertainmentScore: 55,
    templates: {},
  };
}

function defaults(part: Part): StoreState[Part] {
  switch (part) {
    case 'history':
      return { version: 1, nextNumber: 1, records: [] };
    case 'plans':
      return { version: 1, plans: [] };
    case 'config':
      return defaultGenerationConfig();
    case 'queue':
      return { version: 1, paused: false, items: [] };
    case 'stats':
      return { version: 1, templates: {} };
  }
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const VALIDATORS: Record<Part, (v: unknown) => boolean> = {
  history: (v) => isObj(v) && Array.isArray(v.records),
  plans: (v) => isObj(v) && Array.isArray(v.plans),
  config: (v) => isObj(v) && typeof v.minNovelty === 'number',
  queue: (v) => isObj(v) && Array.isArray(v.items),
  stats: (v) => isObj(v) && isObj(v.templates),
};

export const ACTIVE_STATUSES: readonly RecordStatus[] = ['validating', 'rendering'];

export class GenerationStore {
  readonly lock: FileLock;

  constructor(readonly dir: string) {
    this.lock = new FileLock(path.join(dir, '.generation.lock'));
  }

  file(part: Part): string {
    return path.join(this.dir, FILES[part]);
  }

  private readPart<P extends Part>(part: P): StoreState[P] {
    const v = readJson<StoreState[P]>(
      this.file(part),
      () => defaults(part) as StoreState[P],
      (x): x is StoreState[P] => VALIDATORS[part](x),
    );
    if (part === 'config') return { ...defaultGenerationConfig(), ...(v as GenerationConfig) } as StoreState[P];
    return v;
  }

  /** Read-only snapshot (no lock needed: files are replaced atomically). */
  read<P extends Part>(part: P): StoreState[P] {
    return this.readPart(part);
  }

  /**
   * Locked read-modify-write over the parts named in `parts`. Only those parts are written back.
   * Returns whatever `fn` returns.
   */
  transact<R>(parts: readonly Part[], fn: (s: Partial<StoreState>) => R): R {
    return this.lock.run(() => {
      const s: Partial<StoreState> = {};
      for (const p of parts) (s as Record<Part, unknown>)[p] = this.readPart(p);
      const r = fn(s);
      for (const p of parts) writeJsonAtomic(this.file(p), s[p]);
      return r;
    });
  }

  records(): GenerationRecord[] {
    return this.read('history').records;
  }

  record(id: string): GenerationRecord | undefined {
    return this.records().find((r) => r.id === id);
  }

  /** Patch a record (and append an optional log line). */
  updateRecord(id: string, patch: Partial<GenerationRecord>, logLine?: string): GenerationRecord | undefined {
    return this.transact(['history'], (s) => {
      const r = s.history!.records.find((x) => x.id === id);
      if (!r) return undefined;
      Object.assign(r, patch, { updatedAt: new Date().toISOString() });
      if (logLine) appendLog(r, logLine);
      return r;
    });
  }

  config(): GenerationConfig {
    return this.read('config');
  }

  /**
   * Crash recovery (run on server / CLI start): records left in validating / rendering by a process that
   * no longer exists go back to the queue, and queue entries without a record are dropped.
   */
  recover(): { requeued: string[] } {
    const requeued: string[] = [];
    this.transact(['history', 'queue'], (s) => {
      const ids = new Set(s.history!.records.map((r) => r.id));
      for (const r of s.history!.records) {
        if (ACTIVE_STATUSES.includes(r.status) && !(r.owner && r.owner !== process.pid && pidAlive(r.owner))) {
          r.status = 'queued';
          r.owner = 0;
          appendLog(r, 'Interrupted (app closed or crashed) — returned to the queue');
          requeued.push(r.id);
          if (!s.queue!.items.includes(r.id)) s.queue!.items.unshift(r.id);
        }
      }
      s.queue!.items = s.queue!.items.filter((id, i, a) => ids.has(id) && a.indexOf(id) === i);
    });
    return { requeued };
  }

  bumpStats(template: TemplateId, patch: Partial<Record<keyof TemplateStats, number | string>>): void {
    this.transact(['stats'], (s) => {
      const t = (s.stats!.templates[template] ??= { generated: 0, rendered: 0, uploaded: 0, failed: 0, rejected: 0, lastUsed: '', noveltySum: 0, renderSecSum: 0 });
      for (const [k, v] of Object.entries(patch) as Array<[keyof TemplateStats, number | string]>) {
        if (typeof v === 'number') (t[k] as number) = ((t[k] as number) ?? 0) + v;
        else (t[k] as string) = v;
      }
    });
  }
}

export function appendLog(r: GenerationRecord, message: string): void {
  r.log.push({ at: new Date().toISOString(), message });
  if (r.log.length > 60) r.log.splice(0, r.log.length - 60);
}
