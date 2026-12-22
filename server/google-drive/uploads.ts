import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, loadConfig } from '../config/config';
import { broadcast } from '../events';
import { DriveClient, DriveError, UploadCancelled, type DriveFile } from './driveClient';

export type UploadStatus = 'uploading' | 'done' | 'error' | 'cancelled';

export interface UploadJob {
  id: string;
  fileName: string;
  status: UploadStatus;
  bytesSent: number;
  totalBytes: number;
  link: string;
  driveFileId: string;
  folderName: string;
  error: string;
  /** true when the same file was already uploaded and no new upload happened */
  duplicate: boolean;
  startedAt: number;
}

interface RegistryEntry {
  size: number;
  mtimeMs: number;
  folderId: string;
  driveFileId?: string;
  link?: string;
  uploadedAt?: number;
  sessionUri?: string;
}

/**
 * Upload manager: one upload per file at a time, duplicate prevention (same file, size, mtime and folder →
 * returns the existing Drive link), resumable sessions remembered across restarts. Local files are never
 * deleted, whatever happens.
 */
export class UploadManager {
  private jobs = new Map<string, UploadJob>();
  private controllers = new Map<string, AbortController>();
  private registryFile: string;

  constructor(
    private makeClient: () => DriveClient,
    registryFile = path.join(DATA_DIR, 'uploads.json'),
    private emit: (job: UploadJob) => void = (j) => broadcast('upload', j),
  ) {
    this.registryFile = registryFile;
  }

  private readRegistry(): Record<string, RegistryEntry> {
    try {
      return JSON.parse(fs.readFileSync(this.registryFile, 'utf8')) as Record<string, RegistryEntry>;
    } catch {
      return {};
    }
  }

  private writeRegistry(r: Record<string, RegistryEntry>): void {
    fs.mkdirSync(path.dirname(this.registryFile), { recursive: true });
    fs.writeFileSync(`${this.registryFile}.tmp`, JSON.stringify(r, null, 2));
    fs.renameSync(`${this.registryFile}.tmp`, this.registryFile);
  }

  private update(key: string, patch: Partial<RegistryEntry> | null): void {
    const r = this.readRegistry();
    if (patch === null) delete r[key];
    else r[key] = { ...(r[key] as RegistryEntry), ...patch };
    this.writeRegistry(r);
  }

  private listeners: Array<(job: UploadJob) => void> = [];

  /** called on every upload change (after the SSE broadcast) */
  subscribe(fn: (job: UploadJob) => void): void {
    if (!this.listeners.length) {
      const base = this.emit;
      this.emit = (j) => {
        base(j);
        for (const l of this.listeners) {
          try {
            l(j);
          } catch (e) {
            console.error('upload listener failed', e);
          }
        }
      };
    }
    this.listeners.push(fn);
  }

  list(): UploadJob[] {
    return [...this.jobs.values()].sort((a, b) => b.startedAt - a.startedAt);
  }

  get(id: string): UploadJob | undefined {
    return this.jobs.get(id);
  }

  /** Previously completed upload of this exact file into this folder, if any. */
  findPrevious(filePath: string, folderId: string): RegistryEntry | null {
    const st = fs.statSync(filePath);
    const e = this.readRegistry()[path.resolve(filePath)];
    if (e && e.driveFileId && e.size === st.size && Math.abs(e.mtimeMs - st.mtimeMs) < 1 && e.folderId === folderId) return e;
    return null;
  }

  start(filePath: string, opts: { folderId?: string; folderName?: string; force?: boolean } = {}): UploadJob {
    const abs = path.resolve(filePath);
    if (!fs.existsSync(abs)) throw new Error(`File not found: ${path.basename(abs)}`);
    const folderId = opts.folderId ?? loadConfig().driveFolderId;
    const folderName = opts.folderName ?? loadConfig().driveFolderName;
    const fileName = path.basename(abs);

    // duplicate prevention 1: already uploading this file
    for (const j of this.jobs.values()) {
      if (j.fileName === fileName && j.status === 'uploading') return j;
    }
    const st = fs.statSync(abs);
    const job: UploadJob = {
      id: crypto.randomBytes(6).toString('hex'),
      fileName,
      status: 'uploading',
      bytesSent: 0,
      totalBytes: st.size,
      link: '',
      driveFileId: '',
      folderName: folderName || 'My Drive',
      error: '',
      duplicate: false,
      startedAt: Date.now(),
    };
    this.jobs.set(job.id, job);

    // duplicate prevention 2: this exact file was already uploaded to this folder
    const prev = opts.force ? null : this.findPrevious(abs, folderId);
    if (prev) {
      void this.verifyDuplicate(job, abs, prev);
      return job;
    }

    const ctrl = new AbortController();
    this.controllers.set(job.id, ctrl);
    void this.run(job, abs, folderId, ctrl.signal);
    return job;
  }

  private async verifyDuplicate(job: UploadJob, abs: string, prev: RegistryEntry): Promise<void> {
    try {
      const still = prev.driveFileId ? await this.makeClient().getFile(prev.driveFileId) : null;
      if (still) {
        Object.assign(job, { status: 'done', duplicate: true, bytesSent: job.totalBytes, link: prev.link ?? still.webViewLink ?? '', driveFileId: still.id });
        this.emit(job);
        return;
      }
    } catch {
      /* fall through: upload again */
    }
    // the previous Drive file is gone (deleted/trashed) → upload again
    this.update(abs, { driveFileId: undefined, link: undefined });
    const ctrl = new AbortController();
    this.controllers.set(job.id, ctrl);
    await this.run(job, abs, prev.folderId, ctrl.signal);
  }

  private async run(job: UploadJob, abs: string, folderId: string, signal: AbortSignal): Promise<void> {
    const st = fs.statSync(abs);
    const reg = this.readRegistry()[abs];
    const resumable = reg && reg.sessionUri && reg.size === st.size && Math.abs(reg.mtimeMs - st.mtimeMs) < 1 && reg.folderId === folderId ? reg.sessionUri : undefined;
    let lastEmit = 0;
    this.emit(job);
    try {
      const client = this.makeClient();
      // insufficient storage check before sending anything
      try {
        const about = await client.about();
        if (Number.isFinite(about.limit) && about.limit - about.usage < st.size) {
          throw new DriveError('Not enough Google Drive storage for this video. Free up space or upgrade your storage.', 403, 'storageQuotaExceeded');
        }
      } catch (e) {
        if (e instanceof DriveError && e.reason === 'storageQuotaExceeded') throw e;
        // about() is informational; real quota errors are also caught during upload
      }
      const file: DriveFile = await client.uploadResumable(abs, {
        name: job.fileName,
        parentId: folderId || undefined,
        mimeType: 'video/mp4',
        signal,
        sessionUri: resumable,
        appProperties: { physicsStudio: '1' },
        onSession: (uri) => this.update(abs, { size: st.size, mtimeMs: st.mtimeMs, folderId, sessionUri: uri }),
        onProgress: (sent, total) => {
          job.bytesSent = sent;
          job.totalBytes = total;
          const now = Date.now();
          if (now - lastEmit > 250 || sent === total) {
            lastEmit = now;
            this.emit(job);
          }
        },
      });
      job.status = 'done';
      job.driveFileId = file.id;
      job.link = file.webViewLink || `https://drive.google.com/file/d/${file.id}/view`;
      job.bytesSent = job.totalBytes;
      this.update(abs, { size: st.size, mtimeMs: st.mtimeMs, folderId, driveFileId: file.id, link: job.link, uploadedAt: Date.now(), sessionUri: undefined });
    } catch (e) {
      if (e instanceof UploadCancelled || signal.aborted) {
        job.status = 'cancelled';
        this.update(abs, { sessionUri: undefined, size: st.size, mtimeMs: st.mtimeMs, folderId });
      } else {
        job.status = 'error';
        job.error = e instanceof Error ? e.message : String(e);
      }
    } finally {
      this.controllers.delete(job.id);
      this.emit(job);
    }
  }

  cancel(id: string): boolean {
    const c = this.controllers.get(id);
    if (!c) return false;
    c.abort();
    return true;
  }
}
