import type { GenerationConfig, GenerationPlan, GenerationRecord, PlanShortfall, QueueProgress, RecordStatus, TemplateStats } from '../types/generation';
import type { ExportSettings, TemplateId, TemplateSettings } from '../types/settings';

async function req<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const text = await res.text();
  const data = text ? (JSON.parse(text) as T & { error?: string }) : ({} as T & { error?: string });
  if (!res.ok) throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  return data;
}

const json = (method: string, body: unknown): RequestInit => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) });
const post = <T>(url: string, body?: unknown) => req<T>(url, json('POST', body));

/** Record as list endpoints return it (no log, slim settings). */
export type RecordLite = Omit<GenerationRecord, 'log' | 'settings'> & {
  settings: { params: Record<string, unknown>; appearance: { theme: string; background: string; palette: string } };
};

export interface Overview {
  counts: Record<RecordStatus, number>;
  total: number;
  today: RecordLite[];
  recent: RecordLite[];
  failed: RecordLite[];
  queue: QueueProgress;
  stats: Partial<Record<TemplateId, TemplateStats>>;
  config: GenerationConfig;
  plans: GenerationPlan[];
  shortfalls: Array<PlanShortfall & { planId: string; plan: string }>;
}

export interface PlanResult {
  plan: GenerationPlan;
  created: number;
  shortfalls: PlanShortfall[];
  started?: boolean;
}

export type RecordQuery = Partial<Record<'status' | 'template' | 'planId' | 'q' | 'sort' | 'from' | 'to' | 'favourite' | 'limit' | 'offset', string>>;
const qs = (q: RecordQuery) => new URLSearchParams(Object.entries(q).filter(([, v]) => v !== undefined && v !== '') as [string, string][]).toString();

export interface DeleteResult {
  deleted: number;
  files: number;
  plans: number;
  skipped: Array<{ id: string; number: number; reason: string }>;
}

export const genApi = {
  deleteRecords: (ids: string[], files: boolean) => post<DeleteResult>('/api/gen/records/delete', { ids, files }),
  deleteMatching: (filter: RecordQuery, files: boolean) => post<DeleteResult>('/api/gen/records/delete', { filter, files }),
  deletePlan: (id: string, files: boolean) => post<DeleteResult>(`/api/gen/plans/${id}/delete`, { files }),
  clearHistory: (files: boolean) => post<DeleteResult>('/api/gen/history/clear', { confirm: 'DELETE', files }),
  overview: () => req<Overview>('/api/gen/overview'),
  config: () => req<GenerationConfig>('/api/gen/config'),
  saveConfig: (c: Partial<GenerationConfig>) => req<GenerationConfig>('/api/gen/config', json('PUT', c)),
  records: (q: RecordQuery = {}) => req<{ total: number; records: RecordLite[] }>(`/api/gen/records?${qs(q)}`),
  record: (id: string) => req<GenerationRecord>(`/api/gen/records/${id}`),
  exportUrl: (fmt: 'json' | 'csv', q: RecordQuery = {}) => `/api/gen/records/export.${fmt}?${qs(q)}`,
  action: <T = GenerationRecord>(id: string, action: 'approve' | 'reject' | 'regenerate' | 'retry' | 'cancel' | 'favourite' | 'variation' | 'upload', body?: unknown) =>
    post<T>(`/api/gen/records/${id}/${action}`, body),
  edit: (
    id: string,
    patch: { params?: Record<string, unknown>; hook?: string; conceptName?: string; date?: string; export?: Partial<ExportSettings>; settings?: Partial<TemplateSettings> },
  ) => req<{ record: GenerationRecord; warning: string }>(`/api/gen/records/${id}`, json('PATCH', patch)),
  videoUrl: (id: string, download = false) => `/api/gen/records/${id}/video${download ? '?download=1' : ''}`,
  thumbUrl: (id: string, v = '') => `/api/gen/records/${id}/thumbnail${v ? `?v=${encodeURIComponent(v)}` : ''}`,
  metadataUrl: (id: string) => `/api/gen/records/${id}/metadata?download=1`,
  plans: () => req<GenerationPlan[]>('/api/gen/plans'),
  createPlan: (p: { name?: string; startDate: string; days: number; perDay: number; mode: 'preplanned' | 'adaptive'; template?: string; minNovelty?: number; approve?: boolean }) =>
    post<PlanResult>('/api/gen/plans', p),
  planAction: <T = unknown>(id: string, action: 'approve' | 'cancel' | 'advance', body?: unknown) => post<T>(`/api/gen/plans/${id}/${action}`, body),
  generate: (b: { when: 'now' | 'today' | 'tomorrow' | 'week'; perDay: number; template?: string; render?: boolean }) => post<PlanResult>('/api/gen/generate', b),
  queue: () => req<{ paused: boolean; progress: QueueProgress; current: RecordLite | null; items: RecordLite[] }>('/api/gen/queue'),
  queueAction: (action: 'start' | 'pause' | 'cancel-current' | 'move', body?: unknown) => post<{ progress: QueueProgress; paused: boolean }>(`/api/gen/queue/${action}`, body),
  calendar: (from: string, to: string) =>
    req<{
      from: string;
      to: string;
      days: Record<string, Array<{ id: string; number: number; slot: number; status: RecordStatus; template: TemplateId; conceptName: string; novelty: number }>>;
    }>(`/api/gen/calendar?from=${from}&to=${to}`),
};
