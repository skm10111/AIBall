import type { EntertainmentReport } from '../engine/presentation/score';
import type { PresentationStats } from './presentation';
import type { AspectRatio, Difficulty, ExportSettings, ObjectKind, TemplateId, TemplateSettings } from './settings';

/** Lifecycle of a generated video. Planned and queued records reserve their fingerprints. */
export type RecordStatus = 'planned' | 'queued' | 'validating' | 'rendering' | 'rendered' | 'uploaded' | 'failed' | 'cancelled' | 'rejected';
export const RECORD_STATUSES: readonly RecordStatus[] = ['planned', 'queued', 'validating', 'rendering', 'rendered', 'uploaded', 'failed', 'cancelled', 'rejected'];
/** statuses whose fingerprints count against uniqueness */
export const RESERVING_STATUSES: readonly RecordStatus[] = ['planned', 'queued', 'validating', 'rendering', 'rendered', 'uploaded'];

export type UniquenessWindow = 30 | 90 | 180 | 365 | 'lifetime';

export interface StructureSnapshot {
  objective: string;
  primaryMechanic: string;
  secondaryMechanics: string[];
  objectFamily: string;
  objectType: string;
  environmentType: string;
  obstacles: string[];
  difficulty: Difficulty;
  progression: string;
  countBucket: 'few' | 'some' | 'many';
}

export interface NoveltyReport {
  /** 0–100, higher = more different from everything in the window */
  score: number;
  /** most similar earlier record (id) and its similarity 0..1 */
  closestId: string;
  closestSimilarity: number;
  /** per-feature similarity to the closest record */
  features: Record<string, number>;
  compared: number;
}

export interface PreflightReport {
  ok: boolean;
  reasons: string[];
  /** quality score 0–100 */
  quality: number;
  finishTime: number;
  firstEventTime: number;
  events: Record<string, number>;
  maxCount: number;
  stuckShare: number;
  movingShare: number;
  stepMsAvg: number;
  winner: string | null;
  summary: string;
  /** normalised behaviour vector (for behaviour comparison) */
  behaviour: number[];
  ranAt: string;
  /** entertainment score with its breakdown (absent in reports made before it existed) */
  entertainment?: EntertainmentReport;
  /** what the presentation director planned (absent in older reports) */
  presentation?: PresentationSummary;
}

/** Compact summary of a presentation plan (preflight report, sidecar metadata). */
export interface PresentationSummary {
  planVersion: number;
  profile: string;
  finalDuration: number;
  requestedDuration: number;
  resultTime: number;
  introSeconds: number;
  slowMotionSeconds: number;
  celebrationSeconds: number;
  closeFinish: boolean;
  finishGap: number | null;
  winner: string | null;
  stats: PresentationStats;
}

export interface UploadInfo {
  status: 'none' | 'uploading' | 'done' | 'error' | 'cancelled';
  jobId: string;
  driveFileId: string;
  link: string;
  error: string;
}

export interface OutputInfo {
  /** absolute paths */
  video: string;
  metadata: string;
  thumbnail: string;
  size: number;
  duration: number;
  width: number;
  height: number;
  renderSec: number;
}

export interface GenerationRecord {
  id: string;
  /** short human number, e.g. 42 */
  number: number;
  createdAt: string;
  updatedAt: string;
  status: RecordStatus;
  planId: string;
  /** planning label (YYYY-MM-DD) and slot within the day — not a schedule; videos render when you press a button */
  date: string;
  slot: number;
  template: TemplateId;
  conceptName: string;
  hook: string;
  theme: string;
  seed: number;
  settings: TemplateSettings;
  export: ExportSettings;
  structure: StructureSnapshot;
  exactHash: string;
  structuralFingerprint: string;
  novelty: NoveltyReport;
  engineVersion: string;
  preflight: PreflightReport | null;
  output: OutputInfo | null;
  upload: UploadInfo;
  /** simulation result (winner / summary) */
  result: { winner: string | null; summary: string } | null;
  attempts: number;
  error: string;
  /** process that currently works on the record (crash recovery) */
  owner: number;
  /** derived from (variation of / reproduction of) */
  parentId: string;
  favourite: boolean;
  log: Array<{ at: string; message: string }>;
}

export interface PlanShortfall {
  date: string;
  slot: number;
  reason: string;
  bestScore: number;
}

export type PlanMode = 'preplanned' | 'adaptive';
export type PlanStatus = 'draft' | 'approved' | 'completed' | 'cancelled';

export interface GenerationPlan {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  mode: PlanMode;
  startDate: string;
  days: number;
  perDay: number;
  status: PlanStatus;
  recordIds: string[];
  shortfalls: PlanShortfall[];
  /** adaptive plans generate each day's concepts only when that day is generated */
  generatedThrough: string;
  seed: number;
  minNovelty: number;
}

export interface TemplatePreference {
  enabled: boolean;
  favourite: boolean;
  /** relative weight 0–3 (1 = normal) */
  weight: number;
}

export interface GenerationConfig {
  version: 1;
  minNovelty: number;
  window: UniquenessWindow;
  /** themes the generator may pick (empty = all) */
  themes: string[];
  /** object kinds the generator may use (empty = all) */
  objects: ObjectKind[];
  difficultyMix: Record<Difficulty, number>;
  durationMin: number;
  durationMax: number;
  aspect: AspectRatio;
  resolution: ExportSettings['resolution'];
  fps: ExportSettings['fps'];
  quality: ExportSettings['quality'];
  includeLegacy: boolean;
  autoUpload: boolean;
  /** candidates tried per slot before reporting a shortfall */
  attemptsPerSlot: number;
  /** preflight + regeneration attempts before a record fails */
  maxRetries: number;
  /** concepts whose entertainment score is below this are regenerated (0 = off) */
  minEntertainmentScore: number;
  templates: Partial<Record<TemplateId, TemplatePreference>>;
}

export interface QueueState {
  version: 1;
  paused: boolean;
  /** record ids in render order */
  items: string[];
}

export interface TemplateStats {
  generated: number;
  rendered: number;
  uploaded: number;
  failed: number;
  rejected: number;
  lastUsed: string;
  noveltySum: number;
  renderSecSum: number;
}

export interface QueueProgress {
  running: boolean;
  paused: boolean;
  currentId: string;
  phase: string;
  progress: number;
  etaSec: number;
  /** estimated time for the whole queue */
  queueEtaSec: number;
  remaining: number;
}
