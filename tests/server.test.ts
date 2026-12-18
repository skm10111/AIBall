import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { saveTokens, clearTokens } from '../server/google-drive/tokenStore';
import { defaultTemplateSettings, DEFAULT_EXPORT } from '../src/settings/defaults';
import { startMockDrive, type MockDrive } from './mockDrive';

/**
 * Integration test of the real local server process: HTTP API, rendering job, auto-upload after rendering,
 * Drive folder creation, duplicate prevention, video serving (range requests) and the Host-header guard.
 * Google is replaced by a local mock (token endpoint + Drive API).
 */
const PORT = 5199;
const API = `http://localhost:${PORT}/api`;
const root = path.join(os.tmpdir(), 'physics-studio-tests', 'server');
let mock: MockDrive;
let proc: ChildProcess;
let log = '';

async function json<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, init);
  const t = await r.text();
  if (!r.ok) throw new Error(`${r.status} ${t}`);
  return JSON.parse(t) as T;
}
const put = (body: unknown): RequestInit => ({ method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const post = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

async function until<T>(fn: () => Promise<T | undefined | null | false>, ms = 120_000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn().catch(() => undefined);
    if (v) return v;
    if (Date.now() > end) throw new Error(`timeout\n${log}`);
    await new Promise((r) => setTimeout(r, 250));
  }
}

beforeAll(async () => {
  fs.rmSync(root, { recursive: true, force: true });
  mock = await startMockDrive();
  // a stored (expired) Google token → the server must refresh it through the token endpoint
  saveTokens({ refresh_token: 'refresh-test', access_token: 'old', expiry: Date.now() - 1000 });
  proc = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PORT: String(PORT),
      PHYSICS_STUDIO_API_ONLY: '1',
      PHYSICS_STUDIO_DATA_DIR: path.join(root, 'data'),
      OUTPUT_DIR: path.join(root, 'output'),
      GOOGLE_CLIENT_ID: 'test-client',
      GOOGLE_CLIENT_SECRET: 'test-secret',
      GOOGLE_TOKEN_URL: `${mock.base}/token`,
      DRIVE_API_BASE: `${mock.base}/drive/v3`,
      DRIVE_UPLOAD_BASE: `${mock.base}/upload/drive/v3`,
      RENDER_THREADS: '2',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  proc.stdout!.on('data', (d: Buffer) => (log += d.toString()));
  proc.stderr!.on('data', (d: Buffer) => (log += d.toString()));
  await until(() => fetch(`${API}/system`).then((r) => r.ok), 60_000);
});

afterAll(async () => {
  proc?.kill();
  await mock?.close();
  clearTokens();
});

describe('local server (integration)', () => {
  it('reports FFmpeg and Drive status', async () => {
    const s = await json<{ ffmpeg: { ok: boolean }; drive: { configured: boolean; connected: boolean } }>(`${API}/system`);
    expect(s.ffmpeg.ok).toBe(true);
    expect(s.drive).toEqual({ configured: true, connected: true });
    const d = await json<{ email: string }>(`${API}/drive/status`);
    expect(d.email).toBe('test@example.com');
    expect(mock.stats.tokenRequests).toBeGreaterThan(0); // expired token was refreshed
  });

  it('rejects requests for other hosts (DNS-rebinding guard)', async () => {
    const http = await import('node:http');
    const status = await new Promise<number>((resolve, reject) => {
      const req = http.get(
        { host: '127.0.0.1', port: PORT, path: '/api/system', agent: false, headers: { Host: 'evil.example.com', Connection: 'close' } },
        (r) => {
          r.resume();
          r.on('end', () => resolve(r.statusCode ?? 0));
        },
      );
      req.on('error', reject);
    });
    expect(status).toBe(403);
  });

  it('creates and remembers a Drive folder, renders, and auto-uploads the MP4', async () => {
    const cfg = await json<{ driveFolderId: string; driveFolderName: string }>(`${API}/drive/folders`, post({ name: 'Shorts Test' }));
    expect(cfg.driveFolderName).toBe('Shorts Test');
    const folders = await json<{ folders: { id: string }[] }>(`${API}/drive/folders`);
    expect(folders.folders.map((f) => f.id)).toContain(cfg.driveFolderId);
    await json(`${API}/config`, put({ autoUpload: true }));

    const settings = defaultTemplateSettings('ball-escape');
    const job = await json<{ id: string; fileName: string }>(
      `${API}/render`,
      post({ template: 'ball-escape', settings, export: { ...DEFAULT_EXPORT, resolution: 720, fps: 30, duration: 1, quality: 'standard' } }),
    );
    expect(job.fileName).toMatch(/^ball-escape_\d{4}-\d{2}-\d{2}_\d{3}\.mp4$/);
    // a second render while one is running is refused
    const second = await fetch(`${API}/render`, post({ template: 'ball-escape', settings, export: DEFAULT_EXPORT }));
    expect(second.status).toBe(409);

    const done = await until(async () => {
      const j = await json<{ status: string; fileSize: number; error: string } | null>(`${API}/render/current`);
      if (j?.status === 'error') throw new Error(j.error);
      return j?.status === 'done' ? j : null;
    });
    expect(done.fileSize).toBeGreaterThan(1000);
    const local = path.join(root, 'output', job.fileName);
    expect(fs.existsSync(local)).toBe(true);

    // auto upload
    const up = await until(async () => {
      const list = await json<{ fileName: string; status: string; link: string; error: string }[]>(`${API}/drive/uploads`);
      const u = list.find((x) => x.fileName === job.fileName);
      if (u?.status === 'error') throw new Error(u.error);
      return u?.status === 'done' ? u : null;
    });
    expect(up.link).toContain('https://drive/');
    const uploaded = [...mock.files.values()].find((f) => f.name === job.fileName)!;
    expect(uploaded.size).toBe(fs.statSync(local).size);
    expect(uploaded.sha).toBe(crypto.createHash('sha256').update(fs.readFileSync(local)).digest('hex'));
    expect(uploaded.parents).toEqual([cfg.driveFolderId]);
    expect(fs.existsSync(local)).toBe(true); // local copy kept

    // manual upload of the same file → duplicate prevented
    const again = await json<{ id: string }>(`${API}/drive/upload`, post({ fileName: job.fileName }));
    const dup = await until(async () => {
      const list = await json<{ id: string; status: string; duplicate: boolean }[]>(`${API}/drive/uploads`);
      const u = list.find((x) => x.id === again.id);
      return u && u.status !== 'uploading' ? u : null;
    });
    expect(dup.duplicate).toBe(true);
    expect(mock.stats.initiated).toBe(1);

    // the video is listed and served with range support (for the in-app player)
    const vids = await json<{ files: { name: string }[] }>(`${API}/videos`);
    expect(vids.files.map((f) => f.name)).toContain(job.fileName);
    const part = await fetch(`${API}/videos/${job.fileName}`, { headers: { Range: 'bytes=0-99' } });
    expect(part.status).toBe(206);
    expect((await part.arrayBuffer()).byteLength).toBe(100);
    const dl = await fetch(`${API}/videos/${job.fileName}?download=1`);
    expect(dl.headers.get('content-disposition')).toContain('attachment');
    await json(`${API}/config`, put({ autoUpload: false }));
  });

  it('refuses unsafe file names', async () => {
    expect((await fetch(`${API}/videos/..%2F..%2Fpackage.json`)).status).toBe(404);
    expect((await fetch(`${API}/drive/upload`, post({ fileName: '../secret.mp4' }))).status).toBe(400);
  });

  it('cancels a running render via the API and leaves no output file', async () => {
    const job = await json<{ id: string; fileName: string }>(
      `${API}/render`,
      post({ template: 'ball-multiplier', settings: defaultTemplateSettings('ball-multiplier'), export: { ...DEFAULT_EXPORT, duration: 60 } }),
    );
    await until(async () => (await json<{ frame: number }>(`${API}/render/current`)).frame > 5);
    expect((await json<{ cancelled: boolean }>(`${API}/render/${job.id}/cancel`, { method: 'POST' })).cancelled).toBe(true);
    const j = await until(async () => {
      const c = await json<{ status: string }>(`${API}/render/current`);
      return c.status === 'cancelled' ? c : null;
    });
    expect(j.status).toBe('cancelled');
    expect(fs.existsSync(path.join(root, 'output', job.fileName))).toBe(false);
  });
});
