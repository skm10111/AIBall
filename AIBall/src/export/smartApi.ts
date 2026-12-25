/** Client for /api/smart/* (Smart Power Grid dashboard). */
import type { CharacterProfile, CharKey, Cliffhanger, EpisodeEnding, EpisodeFormat, EpisodeRecord, EpisodeScript, RaceOutcome, SmartSettings, StoryCategory } from '../smart/types';
import type { UniverseStats } from '../smart/engine/stats';
import type {
  AudienceNote,
  CharacterMemory,
  CharacterPromise,
  MemoryProposals,
  MemorySettings,
  MemoryState,
  Relationship,
  RunningJoke,
  StoryArc,
  StoryEvent,
} from '../smart/memory/types';

export interface DraftRender {
  jobId: string;
  status: string;
  progress: number;
  etaSec: number;
  elapsedSec: number;
  error: string;
  filePath: string;
  fileName: string;
  attempts: number;
  startedAt: number;
}

export interface Draft {
  id: string;
  episode: number;
  createdAt: number;
  stage: 'script' | 'ending' | 'rendering' | 'failed' | 'completed';
  script: EpisodeScript | null;
  scriptApproved: boolean;
  seed: number;
  aspect: SmartSettings['aspect'];
  format?: EpisodeFormat;
  outcome: RaceOutcome | null;
  race: {
    resultTime: number;
    videoSeconds: number;
    duration: number;
    sceneLines: number;
    /** the opening hook clip and the hook types it avoided (frozen at simulation, so the render picks the same) */
    hook?: { type: string; caption: string } | null;
    recentHooks?: string[];
  } | null;
  ending: EpisodeEnding | null;
  endingApproved: boolean;
  render: DraftRender | null;
  completedEpisodeId: string;
  nonce: number;
  proposals?: MemoryProposals | null;
}

export interface EpisodeSummary {
  id: string;
  number: number;
  createdAt: number;
  title: string;
  category: StoryCategory;
  focus: CharKey;
  winners: CharKey[];
  firstFinisher: CharKey | null;
  finishOrder: CharKey[];
  powerRanking: RaceOutcome['powerRanking'];
  mvp: RaceOutcome['mvp'];
  cliffhanger: string;
  videoFile: string;
  videoSeconds: number;
  videoBytes: number;
  videoDeleted: boolean;
  drive: EpisodeRecord['drive'];
}

export interface SmartOverview {
  episodeCount: number;
  nextEpisode: number;
  previous: EpisodeSummary | null;
  stats: UniverseStats;
  wins: Record<CharKey, number>;
  episodes: EpisodeSummary[];
  pendingCliffhanger: Cliffhanger | null;
  profiles: Record<CharKey, CharacterProfile>;
  settings: SmartSettings;
  memory: MemoryState;
  relationshipSummaries: Array<{ pair: string; a: CharKey; b: CharKey; text: string }>;
  draft: Draft | null;
  retention: { keep: number; kept: number; nextToDelete: { number: number; file: string; uploaded: boolean } | null };
  driveConnected: boolean;
  busy: string;
}

/** pure races (story mode off) */
export interface RaceState {
  current: { id: string; stage: 'simulating' | 'rendering' | 'failed'; jobId: string; error: string; file: string; canRetry: boolean } | null;
  videos: Array<{ id: string; createdAt: number; file: string; seconds: number; bytes: number; winners: CharKey[]; exists: boolean; drive: EpisodeRecord['drive'] }>;
  driveConnected: boolean;
}

/** what an episode reset would remove */
export interface ResetPreview {
  keep: number;
  remove: Array<{ number: number; title: string; videoFile: string; videoKept: boolean; uploaded: boolean; link: string }>;
  exact: boolean;
  draftEpisode: number | null;
  rendering: boolean;
  nextEpisode: number;
}

export interface ResetResult {
  keep: number;
  removed: number;
  exact: boolean;
  notes: string[];
  backup: string;
  movedVideos: string[];
  nextEpisode: number;
}

async function req<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const text = await res.text();
  const data = text ? (JSON.parse(text) as T & { error?: string }) : ({} as T & { error?: string });
  if (!res.ok) throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  return data;
}

const body = (method: string, b: unknown = {}): RequestInit => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });

export const smartApi = {
  races: () => req<RaceState>('/api/smart/races'),
  makeRace: () => req<RaceState>('/api/smart/races', body('POST')),
  cancelRace: () => req<RaceState>('/api/smart/races/cancel', body('POST')),
  retryRace: () => req<RaceState>('/api/smart/races/retry', body('POST')),
  uploadRace: (id: string) => req<unknown>(`/api/smart/races/${encodeURIComponent(id)}/upload`, body('POST')),
  openRaceFolder: () => req<{ ok: boolean; dir: string }>('/api/smart/races/open-folder', body('POST')),
  overview: () => req<SmartOverview>('/api/smart/overview'),
  episode: (id: string) => req<EpisodeRecord>(`/api/smart/episodes/${encodeURIComponent(id)}`),
  generateScript: (mode: 'smart' | 'manual', category?: StoryCategory) => req<Draft>('/api/smart/script/generate', body('POST', { mode, category })),
  updateScript: (patch: Partial<EpisodeScript>) => req<Draft>('/api/smart/script', body('PUT', patch)),
  updateFormat: (patch: Partial<EpisodeFormat>) => req<Draft>('/api/smart/draft/format', body('PUT', patch)),
  regenerateLine: (i: number) => req<Draft>(`/api/smart/script/lines/${i}/regenerate`, body('POST')),
  approveScript: () => req<Draft>('/api/smart/script/approve', body('POST')),
  discardDraft: () => req<{ ok: boolean }>('/api/smart/draft', { method: 'DELETE' }),
  resetPreview: (keep: number) => req<ResetPreview>(`/api/smart/reset/preview?keep=${keep}`),
  reset: (keep: number) => req<ResetResult>('/api/smart/reset', body('POST', { keep, confirm: true })),
  simulate: () => req<Draft>('/api/smart/race/simulate', body('POST')),
  regenerateRace: () => req<Draft>('/api/smart/race/regenerate', body('POST', { confirm: true })),
  regenerateEnding: () => req<Draft>('/api/smart/ending/regenerate', body('POST')),
  regenerateCliffhanger: () => req<Draft>('/api/smart/ending/cliffhanger/regenerate', body('POST')),
  updateEnding: (patch: Partial<EpisodeEnding>) => req<Draft>('/api/smart/ending', body('PUT', patch)),
  approveEnding: () => req<Draft>('/api/smart/ending/approve', body('POST')),
  render: () => req<Draft>('/api/smart/render', body('POST')),
  cancelRender: () => req<Draft>('/api/smart/render/cancel', body('POST')),
  retry: () => req<Draft>('/api/smart/render/retry', body('POST')),
  backToEnding: () => req<Draft>('/api/smart/render/back', body('POST')),
  editCliffhanger: (id: string, text: string) => req<Cliffhanger>(`/api/smart/cliffhangers/${encodeURIComponent(id)}`, body('PUT', { text })),
  upload: (id: string, force = false) => req<EpisodeRecord>(`/api/smart/episodes/${encodeURIComponent(id)}/upload`, body('POST', { force })),
  openFolder: () => req<{ ok: boolean; dir: string }>('/api/smart/open-folder', body('POST')),
  updateProfile: (id: CharKey, patch: Partial<CharacterProfile>) => req<CharacterProfile>(`/api/smart/profiles/${id}`, body('PUT', patch)),
  resetProfile: (id: CharKey) => req<CharacterProfile>(`/api/smart/profiles/${id}/reset`, body('POST')),
  updateSettings: (patch: Partial<SmartSettings>) => req<SmartSettings>('/api/smart/settings', body('PUT', patch)),
  // character universe
  updateProposals: (patch: Partial<MemoryProposals>) => req<Draft>('/api/smart/ending/memory', body('PUT', patch)),
  addMemory: (m: Partial<CharacterMemory>) => req<CharacterMemory>('/api/smart/memory/memories', body('POST', m)),
  updateMemory: (id: string, patch: Partial<CharacterMemory> & { important?: boolean }) =>
    req<CharacterMemory>(`/api/smart/memory/memories/${encodeURIComponent(id)}`, body('PUT', patch)),
  addPromise: (p: Partial<CharacterPromise>) => req<CharacterPromise>('/api/smart/memory/promises', body('POST', p)),
  updatePromise: (id: string, patch: Partial<CharacterPromise>) => req<CharacterPromise>(`/api/smart/memory/promises/${encodeURIComponent(id)}`, body('PUT', patch)),
  addArc: (a: Partial<StoryArc>) => req<StoryArc>('/api/smart/memory/arcs', body('POST', a)),
  setArcStatus: (id: string, status: StoryArc['status'], note = '') => req<StoryArc>(`/api/smart/memory/arcs/${encodeURIComponent(id)}/status`, body('PUT', { status, note })),
  updateRelationship: (pair: string, patch: { disagreements?: string[]; reset?: boolean }) =>
    req<Relationship>(`/api/smart/memory/relationships/${encodeURIComponent(pair)}`, body('PUT', patch)),
  addJoke: (j: Partial<RunningJoke>) => req<RunningJoke>('/api/smart/memory/jokes', body('POST', j)),
  updateJoke: (id: string, patch: Partial<RunningJoke>) => req<RunningJoke>(`/api/smart/memory/jokes/${encodeURIComponent(id)}`, body('PUT', patch)),
  addEvent: (e: Partial<StoryEvent>) => req<StoryEvent>('/api/smart/memory/events', body('POST', e)),
  cancelEvent: (id: string) => req<StoryEvent>(`/api/smart/memory/events/${encodeURIComponent(id)}/cancel`, body('POST')),
  addAudience: (a: Partial<AudienceNote>) => req<AudienceNote>('/api/smart/memory/audience', body('POST', a)),
  setAudienceStatus: (id: string, status: AudienceNote['status']) => req<AudienceNote>(`/api/smart/memory/audience/${encodeURIComponent(id)}`, body('PUT', { status })),
  setNext: (kind: 'memory' | 'event' | 'joke' | 'arc' | 'promise' | '', id: string) => req<MemoryState['next']>('/api/smart/memory/next', body('PUT', { kind, id })),
  updateMemorySettings: (patch: Partial<MemorySettings>) => req<MemorySettings>('/api/smart/memory/settings', body('PUT', patch)),
  importUniverse: (data: unknown) => req<{ backup: string }>('/api/smart/universe/import', body('POST', { data, confirm: true })),
};

export const universeExportUrl = '/api/smart/universe/export';

export const raceVideoUrl = (id: string, download = false) => `/api/smart/races/${encodeURIComponent(id)}/video${download ? '?download=1' : ''}`;

export const smartVideoUrl = (id: string, download = false) => `/api/smart/video/${encodeURIComponent(id)}${download ? '?download=1' : ''}`;
