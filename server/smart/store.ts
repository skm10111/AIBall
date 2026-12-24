/**
 * Smart Power Grid persistence: the "universe" (character profiles, race history, cliffhangers, dialogue usage,
 * settings and the character memory: memories, promises, story arcs, relationships, running jokes, hand-made events,
 * audience notes) and the episode in progress (the draft). JSON files written atomically (temp file + fsync + backup +
 * rename) under a file lock. Nothing here is ever deleted with a video.
 *
 * Schema versions: 1 = race history only; 2 = + character memory. An older file is copied to
 * universe.backup-v<N>.json before it is upgraded (the upgrade itself only adds data). Import replaces the universe
 * after copying the current one to universe.before-import-<time>.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from '../config/config';
import { FileLock, readJson, writeJsonAtomic } from '../generation/jsonStore';
import { defaultProfiles, OLD_DEFAULT_BIRTHDAYS } from '../../src/smart/profiles';
import { completeMemoryState, defaultMemoryState } from '../../src/smart/memory/defaults';
import type { MemoryProposals, MemoryState } from '../../src/smart/memory/types';
import {
  CHAR_KEYS,
  DEFAULT_SMART_SETTINGS,
  CLASSIC_FORMAT,
  type CharacterProfile,
  type CharKey,
  type Cliffhanger,
  type DialogueUsage,
  type EpisodeEnding,
  type EpisodeFormat,
  type EpisodeRecord,
  type EpisodeScript,
  type RaceOutcome,
  type SmartSettings,
} from '../../src/smart/types';

export const UNIVERSE_VERSION = 2;

export interface Universe {
  version: number;
  profiles: Record<CharKey, CharacterProfile>;
  episodes: EpisodeRecord[];
  cliffhangers: Cliffhanger[];
  usage: DialogueUsage;
  settings: SmartSettings;
  /** the character memory engine's data */
  memory: MemoryState;
}

export type DraftStage = 'script' | 'ending' | 'rendering' | 'failed' | 'completed';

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
  stage: DraftStage;
  script: EpisodeScript | null;
  scriptApproved: boolean;
  /** race seed (frozen with the result) */
  seed: number;
  aspect: SmartSettings['aspect'];
  /** where this episode tells its story, and its opening title (absent in older drafts: before the race, no title) */
  format?: EpisodeFormat;
  outcome: RaceOutcome | null;
  /** simulation facts used to validate the rendered video */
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
  /** regeneration counter (each regenerate uses the next seed) */
  nonce: number;
  /** memory changes suggested by this episode (reviewed with the ending; applied at commit) */
  proposals?: MemoryProposals | null;
}

export const formatOf = (d: Pick<Draft, 'format'>): EpisodeFormat => d.format ?? CLASSIC_FORMAT;

export function emptyUsage(): DialogueUsage {
  return { lines: {}, episodes: [] };
}

export function emptyUniverse(): Universe {
  return {
    version: UNIVERSE_VERSION,
    profiles: defaultProfiles(),
    episodes: [],
    cliffhangers: [],
    usage: emptyUsage(),
    settings: structuredClone(DEFAULT_SMART_SETTINGS),
    memory: defaultMemoryState(),
  };
}

export function isUniverse(v: unknown): v is Universe {
  const u = v as Universe;
  return !!u && typeof u === 'object' && Array.isArray(u.episodes) && !!u.profiles && Array.isArray(u.cliffhangers);
}

/** fills fields added after the file was written (older files keep working) */
export function complete(u: Universe): Universe {
  const def = defaultProfiles();
  const old = !u.version || u.version < 2;
  for (const k of CHAR_KEYS) {
    u.profiles[k] = { ...def[k], ...(u.profiles[k] ?? {}) };
    // version 1 filled birthdays in without approval: an untouched one is cleared
    if (old && u.profiles[k].birthday === OLD_DEFAULT_BIRTHDAYS[k]) u.profiles[k].birthday = '';
  }
  u.memory = completeMemoryState(u.memory);
  u.version = UNIVERSE_VERSION;
  u.usage = { ...emptyUsage(), ...(u.usage ?? {}) };
  u.settings = {
    ...DEFAULT_SMART_SETTINGS,
    ...(u.settings ?? {}),
    weights: { ...DEFAULT_SMART_SETTINGS.weights, ...(u.settings?.weights ?? {}) },
    format: { ...DEFAULT_SMART_SETTINGS.format, ...(u.settings?.format ?? {}) },
  };
  return u;
}

export class SmartStore {
  readonly universeFile: string;
  readonly draftFile: string;
  private lock: FileLock;

  constructor(readonly dir = path.join(DATA_DIR, 'smart')) {
    this.universeFile = path.join(dir, 'universe.json');
    this.draftFile = path.join(dir, 'draft.json');
    this.lock = new FileLock(path.join(dir, 'smart.lock'));
  }

  read(): Universe {
    const raw = readJson(this.universeFile, emptyUniverse, isUniverse);
    if ((raw.version ?? 1) < UNIVERSE_VERSION && fs.existsSync(this.universeFile)) this.backupOnce(`universe.backup-v${raw.version ?? 1}.json`);
    return complete(raw);
  }

  /** copies the current universe file once (before an upgrade) */
  private backupOnce(name: string): void {
    const dest = path.join(this.dir, name);
    try {
      if (!fs.existsSync(dest)) fs.copyFileSync(this.universeFile, dest);
    } catch (e) {
      console.warn('[smart] backup failed', e);
    }
  }

  /** the whole universe, versioned, for export */
  exportData(): { format: 'power-quest-universe'; schema: number; exportedAt: string; universe: Universe } {
    return { format: 'power-quest-universe', schema: UNIVERSE_VERSION, exportedAt: new Date().toISOString(), universe: this.read() };
  }

  /** replaces the universe with an exported one (the current file is backed up first); returns the backup name */
  importData(data: unknown): string {
    const d = data as { format?: string; schema?: number; universe?: unknown };
    if (!d || d.format !== 'power-quest-universe' || !isUniverse(d.universe)) throw new Error('This is not a Power Quest universe export.');
    if ((d.schema ?? 1) > UNIVERSE_VERSION) throw new Error(`The export is from a newer version (schema ${d.schema}).`);
    const u = complete(structuredClone(d.universe));
    return this.lock.run(() => {
      let backup = '';
      if (fs.existsSync(this.universeFile)) {
        backup = `universe.before-import-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
        fs.copyFileSync(this.universeFile, path.join(this.dir, backup));
      }
      writeJsonAtomic(this.universeFile, u);
      return backup;
    });
  }

  /** read-modify-write under the lock; the change is saved only if fn returns without throwing */
  update<R>(fn: (u: Universe) => R): R {
    return this.lock.run(() => {
      const u = this.read();
      const r = fn(u);
      writeJsonAtomic(this.universeFile, u);
      return r;
    });
  }

  /** snapshots of the universe taken just before each episode was committed (used by the episode reset) */
  get snapshotDir(): string {
    return path.join(this.dir, 'snapshots');
  }

  snapshotFile(number: number): string {
    return path.join(this.snapshotDir, `before-${String(number).padStart(6, '0')}.json`);
  }

  /** called inside update(): the state as it was before episode `number` */
  saveSnapshot(number: number, u: Universe): void {
    writeJsonAtomic(this.snapshotFile(number), { episodes: u.episodes, cliffhangers: u.cliffhangers, usage: u.usage, memory: u.memory, profiles: u.profiles });
  }

  readSnapshot(number: number): Pick<Universe, 'episodes' | 'cliffhangers' | 'usage' | 'memory' | 'profiles'> | null {
    const file = this.snapshotFile(number);
    if (!fs.existsSync(file)) return null;
    try {
      const v = JSON.parse(fs.readFileSync(file, 'utf8'));
      return v && Array.isArray(v.episodes) ? { ...v, memory: completeMemoryState(v.memory) } : null;
    } catch {
      return null;
    }
  }

  /** episode numbers that have a snapshot */
  snapshotNumbers(): number[] {
    if (!fs.existsSync(this.snapshotDir)) return [];
    return fs
      .readdirSync(this.snapshotDir)
      .map((n) => /^before-(\d{6})\.json$/.exec(n))
      .filter((m): m is RegExpExecArray => !!m)
      .map((m) => Number(m[1]))
      .sort((a, b) => a - b);
  }

  /** runs fn under the store lock (for multi-file operations such as the episode reset) */
  locked<R>(fn: () => R): R {
    return this.lock.run(fn);
  }

  /** writes the universe as given (inside locked()) */
  writeUniverse(u: Universe): void {
    writeJsonAtomic(this.universeFile, u);
  }

  readDraft(): Draft | null {
    return readJson<Draft | null>(
      this.draftFile,
      () => null,
      (v): v is Draft | null => v === null || (typeof v === 'object' && !!(v as Draft).id),
    );
  }

  writeDraft(d: Draft | null): void {
    this.lock.run(() => writeJsonAtomic(this.draftFile, d));
  }
}
