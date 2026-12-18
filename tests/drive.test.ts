import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DriveClient, DriveError, UploadCancelled, parseRange } from '../server/google-drive/driveClient';
import { UploadManager, type UploadJob } from '../server/google-drive/uploads';
import { startMockDrive, type MockDrive } from './mockDrive';

let mock: MockDrive;
let base = '';
// shorthands into the mock's state (reassigned in beforeEach)
let fail: MockDrive['fail'];
let files: MockDrive['files'];
let stats: MockDrive['stats'];

beforeAll(async () => {
  mock = await startMockDrive();
  base = mock.base;
});
afterAll(async () => {
  await mock.close();
});
beforeEach(() => {
  mock.reset();
  fail = mock.fail;
  files = mock.files;
  stats = mock.stats;
});

const CHUNK = 256 * 1024;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ps-drive-'));

function makeFile(size: number, name = `video_${size}_${crypto.randomBytes(3).toString('hex')}.mp4`): { file: string; sha: string } {
  const data = crypto.randomBytes(size);
  const file = path.join(tmp, name);
  fs.writeFileSync(file, data);
  return { file, sha: crypto.createHash('sha256').update(data).digest('hex') };
}

function client(extra: Partial<ConstructorParameters<typeof DriveClient>[0]> = {}) {
  let n = 0;
  const forced: boolean[] = [];
  const c = new DriveClient({
    getToken: async (force?: boolean) => {
      if (force || n === 0) n++;
      forced.push(!!force);
      return `tok-${n}`;
    },
    apiBase: `${base}/drive/v3`,
    uploadBase: `${base}/upload/drive/v3`,
    chunkSize: CHUNK,
    backoffBaseMs: 5,
    maxRetries: 4,
    ...extra,
  });
  return { c, forced };
}

describe('Google Drive resumable upload (mock Drive server)', () => {
  it('parses Range headers', () => {
    expect(parseRange('bytes=0-262143')).toBe(262144);
    expect(parseRange(null)).toBe(0);
  });

  it('uploads a multi-chunk file intact with progress', async () => {
    const { file, sha } = makeFile(CHUNK * 4 + 1234);
    const { c } = client();
    const progress: number[] = [];
    const res = await c.uploadResumable(file, { name: 'a.mp4', parentId: 'folder1', onProgress: (s) => progress.push(s) });
    const stored = files.get(res.id)!;
    expect(stored.sha).toBe(sha);
    expect(stored.size).toBe(CHUNK * 4 + 1234);
    expect(stats.chunks).toBe(5);
    expect(progress.at(-1)).toBe(CHUNK * 4 + 1234);
    expect(res.webViewLink).toContain(res.id);
  });

  it('retries after a 503 and resumes after a dropped connection without corrupting data', async () => {
    const { file, sha } = makeFile(CHUNK * 5 + 77);
    fail.chunk503Once = 2;
    fail.dropConnectionOnce = 4;
    const { c } = client();
    const res = await c.uploadResumable(file, { name: 'b.mp4' });
    expect(files.get(res.id)!.sha).toBe(sha);
    expect(stats.initiated).toBe(1); // same session resumed
  });

  it('refreshes an expired access token (401) and continues', async () => {
    const { file, sha } = makeFile(CHUNK * 2);
    fail.unauthorizedOnce = true;
    const { c, forced } = client();
    const res = await c.uploadResumable(file, { name: 'c.mp4' });
    expect(files.get(res.id)!.sha).toBe(sha);
    expect(forced).toContain(true);
    expect(stats.tokensSeen.has('Bearer tok-2')).toBe(true);
  });

  it('restarts the session when it expired (404)', async () => {
    const { file, sha } = makeFile(CHUNK * 3);
    fail.sessionGoneOnce = 2;
    const { c } = client();
    const res = await c.uploadResumable(file, { name: 'd.mp4' });
    expect(files.get(res.id)!.sha).toBe(sha);
    expect(stats.initiated).toBe(2);
  });

  it('reports insufficient storage clearly and does not retry', async () => {
    const { file } = makeFile(CHUNK);
    fail.initiate403Quota = true;
    const { c } = client();
    const err = await c.uploadResumable(file, { name: 'e.mp4' }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(DriveError);
    expect((err as DriveError).reason).toBe('storageQuotaExceeded');
    expect((err as DriveError).message).toMatch(/storage/i);
    expect(stats.chunks).toBe(0);
  });

  it('gives up after the maximum number of retries', async () => {
    const { file } = makeFile(CHUNK * 2);
    fail.always500 = true;
    const { c } = client({ maxRetries: 3 });
    await expect(c.uploadResumable(file, { name: 'f.mp4' })).rejects.toThrow(/after 3 retries/);
    expect(fs.existsSync(file)).toBe(true); // local file untouched
  });

  it('can be cancelled', async () => {
    const { file } = makeFile(CHUNK * 8);
    fail.slow = 80;
    const { c } = client();
    const ctrl = new AbortController();
    setTimeout(() => ctrl.abort(), 150);
    await expect(c.uploadResumable(file, { name: 'g.mp4', signal: ctrl.signal })).rejects.toBeInstanceOf(UploadCancelled);
    expect(files.size).toBe(0);
    expect(fs.existsSync(file)).toBe(true);
  });
});

describe('UploadManager (duplicates, failures, local files kept)', () => {
  const wait = (m: UploadManager, id: string) =>
    new Promise<UploadJob>((resolve) => {
      const t = setInterval(() => {
        const j = m.get(id)!;
        if (j.status !== 'uploading') {
          clearInterval(t);
          resolve(j);
        }
      }, 10);
    });

  function manager() {
    const reg = path.join(tmp, `registry_${crypto.randomBytes(3).toString('hex')}.json`);
    const events: UploadJob[] = [];
    const m = new UploadManager(() => client().c, reg, (j) => events.push({ ...j }));
    return { m, events };
  }

  it('prevents duplicate uploads of the same file and allows forcing a new copy', async () => {
    const { file } = makeFile(CHUNK * 2 + 5);
    const { m } = manager();
    const j1 = m.start(file, { folderId: 'F', folderName: 'Videos' });
    const same = m.start(file, { folderId: 'F', folderName: 'Videos' }); // concurrent click
    expect(same.id).toBe(j1.id);
    const done1 = await wait(m, j1.id);
    expect(done1.status).toBe('done');
    expect(done1.link).toContain('https://drive/');

    const j2 = m.start(file, { folderId: 'F', folderName: 'Videos' });
    const done2 = await wait(m, j2.id);
    expect(done2.duplicate).toBe(true);
    expect(done2.link).toBe(done1.link);
    expect(stats.initiated).toBe(1);

    const j3 = m.start(file, { folderId: 'F', folderName: 'Videos', force: true });
    const done3 = await wait(m, j3.id);
    expect(done3.duplicate).toBe(false);
    expect(stats.initiated).toBe(2);
  });

  it('re-uploads when the previous Drive file was deleted', async () => {
    const { file } = makeFile(CHUNK);
    const { m } = manager();
    const d1 = await wait(m, m.start(file, { folderId: 'F' }).id);
    files.delete(d1.driveFileId);
    const d2 = await wait(m, m.start(file, { folderId: 'F' }).id);
    expect(d2.duplicate).toBe(false);
    expect(d2.status).toBe('done');
    expect(stats.initiated).toBe(2);
  });

  it('marks failed uploads as error and never deletes the local file', async () => {
    const { file } = makeFile(CHUNK);
    fail.initiate403Quota = true;
    const { m, events } = manager();
    const j = await wait(m, m.start(file, { folderId: 'F' }).id);
    expect(j.status).toBe('error');
    expect(j.error).toMatch(/storage/i);
    expect(fs.existsSync(file)).toBe(true);
    expect(events.some((e) => e.status === 'uploading')).toBe(true);
  });

  it('cancels an upload', async () => {
    const { file } = makeFile(CHUNK * 10);
    fail.slow = 60;
    const { m } = manager();
    const j = m.start(file, { folderId: 'F' });
    await new Promise((r) => setTimeout(r, 120));
    expect(m.cancel(j.id)).toBe(true);
    const done = await wait(m, j.id);
    expect(done.status).toBe('cancelled');
    expect(fs.existsSync(file)).toBe(true);
  });
});
