import fs from 'node:fs';

/**
 * Minimal Google Drive v3 client (REST + fetch, no SDK) with a robust resumable upload:
 * chunked PUTs, resume after network errors by querying the session, token refresh on 401,
 * exponential backoff on 429/5xx, session restart on 404/410, clear quota errors, cancellation.
 */
export interface DriveClientOptions {
  getToken: (force?: boolean) => Promise<string>;
  apiBase?: string;
  uploadBase?: string;
  chunkSize?: number; // multiple of 256 KiB
  maxRetries?: number;
  backoffBaseMs?: number;
  fetchImpl?: typeof fetch;
}

export interface DriveFile {
  id: string;
  name: string;
  webViewLink?: string;
}

export interface UploadOptions {
  name: string;
  parentId?: string;
  mimeType?: string;
  signal?: AbortSignal;
  onProgress?: (sent: number, total: number) => void;
  /** resume an existing session (e.g. after an app restart) */
  sessionUri?: string;
  onSession?: (uri: string) => void;
  /** appProperties stored on the file (used to detect duplicates) */
  appProperties?: Record<string, string>;
}

export class DriveError extends Error {
  constructor(
    message: string,
    readonly status = 0,
    readonly reason = '',
    readonly retryable = false,
  ) {
    super(message);
  }
}

export class UploadCancelled extends Error {
  constructor() {
    super('Upload cancelled');
  }
}

const CHUNK = 8 * 1024 * 1024;

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new UploadCancelled());
    const t = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(new UploadCancelled());
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function errorReason(res: Response): Promise<{ message: string; reason: string }> {
  try {
    const j = (await res.json()) as { error?: { message?: string; errors?: Array<{ reason?: string }> } };
    return { message: j.error?.message ?? res.statusText, reason: j.error?.errors?.[0]?.reason ?? '' };
  } catch {
    return { message: res.statusText, reason: '' };
  }
}

function friendly(status: number, reason: string, message: string): DriveError {
  if (reason === 'storageQuotaExceeded' || /storage quota/i.test(message)) {
    return new DriveError('Not enough Google Drive storage for this video. Free up space or upgrade your storage.', status, 'storageQuotaExceeded');
  }
  if (status === 404 && reason === 'notFound') return new DriveError('Destination folder not found. Select or create the Drive folder again.', status, reason);
  if (status === 403 && /insufficient/i.test(message)) return new DriveError('Missing Google Drive permission. Reconnect Google Drive.', status, reason);
  return new DriveError(`Google Drive error ${status}: ${message}`, status, reason, status === 429 || status >= 500);
}

export class DriveClient {
  private api: string;
  private upload: string;
  private chunk: number;
  private maxRetries: number;
  private backoff: number;
  private fetch: typeof fetch;

  constructor(private opts: DriveClientOptions) {
    this.api = opts.apiBase ?? process.env.DRIVE_API_BASE ?? 'https://www.googleapis.com/drive/v3';
    this.upload = opts.uploadBase ?? process.env.DRIVE_UPLOAD_BASE ?? 'https://www.googleapis.com/upload/drive/v3';
    this.chunk = opts.chunkSize ?? CHUNK;
    if (this.chunk % (256 * 1024) !== 0) throw new Error('chunkSize must be a multiple of 256 KiB');
    this.maxRetries = opts.maxRetries ?? 8;
    this.backoff = opts.backoffBaseMs ?? 1000;
    this.fetch = opts.fetchImpl ?? fetch;
  }

  /** Authorised request with one automatic token refresh on 401. */
  private async authed(url: string, init: RequestInit = {}, signal?: AbortSignal): Promise<Response> {
    let token = await this.opts.getToken();
    for (let attempt = 0; attempt < 2; attempt++) {
      const headers = new Headers(init.headers);
      headers.set('Authorization', `Bearer ${token}`);
      const res = await this.fetch(url, { ...init, headers, signal });
      if (res.status !== 401 || attempt === 1) return res;
      token = await this.opts.getToken(true);
    }
    throw new DriveError('unreachable');
  }

  async about(): Promise<{ email: string; name: string; limit: number; usage: number }> {
    const res = await this.authed(`${this.api}/about?fields=${encodeURIComponent('user(emailAddress,displayName),storageQuota(limit,usage)')}`);
    if (!res.ok) {
      const e = await errorReason(res);
      throw friendly(res.status, e.reason, e.message);
    }
    const j = (await res.json()) as {
      user?: { emailAddress?: string; displayName?: string };
      storageQuota?: { limit?: string; usage?: string };
    };
    return {
      email: j.user?.emailAddress ?? '',
      name: j.user?.displayName ?? '',
      limit: j.storageQuota?.limit ? Number(j.storageQuota.limit) : Infinity,
      usage: Number(j.storageQuota?.usage ?? 0),
    };
  }

  /** Folders visible to this app (with drive.file: only folders created by the app). */
  async listFolders(): Promise<DriveFile[]> {
    const q = encodeURIComponent("mimeType='application/vnd.google-apps.folder' and trashed=false");
    const res = await this.authed(`${this.api}/files?q=${q}&fields=files(id,name,webViewLink)&pageSize=100&orderBy=modifiedTime desc`);
    if (!res.ok) {
      const e = await errorReason(res);
      throw friendly(res.status, e.reason, e.message);
    }
    return ((await res.json()) as { files: DriveFile[] }).files ?? [];
  }

  async createFolder(name: string): Promise<DriveFile> {
    const res = await this.authed(`${this.api}/files?fields=id,name,webViewLink`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, mimeType: 'application/vnd.google-apps.folder' }),
    });
    if (!res.ok) {
      const e = await errorReason(res);
      throw friendly(res.status, e.reason, e.message);
    }
    return (await res.json()) as DriveFile;
  }

  async getFile(id: string): Promise<DriveFile | null> {
    const res = await this.authed(`${this.api}/files/${encodeURIComponent(id)}?fields=id,name,webViewLink,trashed`);
    if (res.status === 404) return null;
    if (!res.ok) {
      const e = await errorReason(res);
      throw friendly(res.status, e.reason, e.message);
    }
    const f = (await res.json()) as DriveFile & { trashed?: boolean };
    return f.trashed ? null : f;
  }

  private async startSession(size: number, o: UploadOptions): Promise<string> {
    const meta: Record<string, unknown> = { name: o.name, mimeType: o.mimeType ?? 'video/mp4' };
    if (o.parentId) meta.parents = [o.parentId];
    if (o.appProperties) meta.appProperties = o.appProperties;
    const res = await this.authed(
      `${this.upload}/files?uploadType=resumable&fields=id,name,webViewLink`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json; charset=UTF-8',
          'X-Upload-Content-Type': o.mimeType ?? 'video/mp4',
          'X-Upload-Content-Length': String(size),
        },
        body: JSON.stringify(meta),
      },
      o.signal,
    );
    if (!res.ok) {
      const e = await errorReason(res);
      throw friendly(res.status, e.reason, e.message);
    }
    const loc = res.headers.get('location');
    if (!loc) throw new DriveError('Drive did not return an upload session URL', res.status, '', true);
    o.onSession?.(loc);
    return loc;
  }

  /** Ask the session how many bytes it has. Returns the next offset, or the finished file. */
  private async queryStatus(session: string, size: number, signal?: AbortSignal): Promise<{ offset: number } | { file: DriveFile } | { expired: true }> {
    const res = await this.authed(session, { method: 'PUT', headers: { 'Content-Range': `bytes */${size}` } }, signal);
    if (res.status === 200 || res.status === 201) return { file: (await res.json()) as DriveFile };
    if (res.status === 308) return { offset: parseRange(res.headers.get('range')) };
    if (res.status === 404 || res.status === 410) return { expired: true };
    const e = await errorReason(res);
    throw friendly(res.status, e.reason, e.message);
  }

  async uploadResumable(filePath: string, o: UploadOptions): Promise<DriveFile> {
    const size = fs.statSync(filePath).size;
    const fh = await fs.promises.open(filePath, 'r');
    const buf = Buffer.allocUnsafe(Math.min(this.chunk, Math.max(1, size)));
    let session = o.sessionUri ?? '';
    let offset = 0;
    let failures = 0;
    let restarts = 0;
    let needStatus = !!session;
    try {
      if (!session) session = await this.startSession(size, o);
      for (;;) {
        if (o.signal?.aborted) throw new UploadCancelled();
        try {
          if (needStatus) {
            const st = await this.queryStatus(session, size, o.signal);
            needStatus = false;
            if ('file' in st) {
              o.onProgress?.(size, size);
              return st.file;
            }
            if ('expired' in st) {
              if (++restarts > 3) throw new DriveError('Upload session expired repeatedly', 410);
              session = await this.startSession(size, o);
              offset = 0;
            } else offset = st.offset;
            o.onProgress?.(offset, size);
          }
          const end = Math.min(size, offset + this.chunk);
          const len = end - offset;
          if (len > 0) await fh.read(buf, 0, len, offset);
          const res = await this.authed(
            session,
            {
              method: 'PUT',
              // Content-Length is set by fetch from the body
              headers: {
                'Content-Range': len > 0 ? `bytes ${offset}-${end - 1}/${size}` : `bytes */${size}`,
              },
              body: len > 0 ? new Uint8Array(buf.buffer, buf.byteOffset, len) : undefined,
            },
            o.signal,
          );
          if (res.status === 200 || res.status === 201) {
            o.onProgress?.(size, size);
            return (await res.json()) as DriveFile;
          }
          if (res.status === 308) {
            offset = parseRange(res.headers.get('range'));
            failures = 0;
            o.onProgress?.(offset, size);
            continue;
          }
          if (res.status === 404 || res.status === 410) {
            if (++restarts > 3) throw new DriveError('Upload session expired repeatedly', res.status);
            session = await this.startSession(size, o);
            offset = 0;
            continue;
          }
          const e = await errorReason(res);
          throw friendly(res.status, e.reason, e.message);
        } catch (e) {
          if (o.signal?.aborted || e instanceof UploadCancelled || (e as Error).name === 'AbortError') throw new UploadCancelled();
          const retryable = e instanceof DriveError ? e.retryable : true; // network errors are retryable
          if (!retryable) throw e;
          if (++failures > this.maxRetries) {
            throw new DriveError(`Upload failed after ${this.maxRetries} retries: ${(e as Error).message}`, e instanceof DriveError ? e.status : 0, '', false);
          }
          const delay = Math.min(30_000, this.backoff * 2 ** (failures - 1));
          await sleep(delay, o.signal);
          needStatus = true; // find out what the server actually received before continuing
        }
      }
    } finally {
      await fh.close();
    }
  }
}

/** "bytes=0-12345" → 12346 (next byte to send). No header → nothing received yet. */
export function parseRange(h: string | null): number {
  if (!h) return 0;
  const m = /bytes=\d+-(\d+)/.exec(h);
  return m ? Number(m[1]) + 1 : 0;
}
