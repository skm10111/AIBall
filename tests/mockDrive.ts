import crypto from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';

/**
 * Local fake of the Google OAuth token endpoint and the Drive v3 API (files, folders, about,
 * resumable uploads) with injectable failures. Real Google accounts can't be used in automated tests.
 */
export interface Fail {
  initiate403Quota?: boolean;
  chunk503Once?: number;
  dropConnectionOnce?: number;
  unauthorizedOnce?: boolean;
  sessionGoneOnce?: number;
  always500?: boolean;
  slow?: number;
}

export interface MockDrive {
  base: string;
  fail: Fail;
  files: Map<string, { id: string; name: string; size: number; sha: string; parents?: string[]; folder?: boolean }>;
  stats: { initiated: number; chunks: number; tokensSeen: Set<string>; tokenRequests: number };
  reset(): void;
  close(): Promise<void>;
}

function body(req: http.IncomingMessage): Promise<Buffer> {
  return new Promise((res) => {
    const parts: Buffer[] = [];
    req.on('data', (d: Buffer) => parts.push(d));
    req.on('end', () => res(Buffer.concat(parts)));
  });
}

export async function startMockDrive(): Promise<MockDrive> {
  let sessions = new Map<string, { size: number; data: Buffer[]; received: number; name: string; parents?: string[] }>();
  const m: MockDrive = {
    base: '',
    fail: {},
    files: new Map(),
    stats: { initiated: 0, chunks: 0, tokensSeen: new Set(), tokenRequests: 0 },
    reset() {
      m.fail = {};
      sessions = new Map();
      m.files.clear();
      m.stats = { initiated: 0, chunks: 0, tokensSeen: new Set(), tokenRequests: 0 };
    },
    close: () => new Promise((r) => server.close(() => r())),
  };

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url!, m.base);
    const auth = req.headers.authorization ?? '';
    m.stats.tokensSeen.add(auth);
    const fail = m.fail;
    const json = (code: number, obj: unknown, headers: Record<string, string> = {}) => {
      res.writeHead(code, { 'Content-Type': 'application/json', ...headers });
      res.end(JSON.stringify(obj));
    };
    if (url.pathname === '/token') {
      await body(req);
      m.stats.tokenRequests++;
      return json(200, { access_token: `tok-refreshed-${m.stats.tokenRequests}`, expires_in: 3600 });
    }
    if (url.pathname === '/drive/v3/about') return json(200, { user: { emailAddress: 'test@example.com' }, storageQuota: { limit: String(10 ** 12), usage: '0' } });
    if (url.pathname === '/drive/v3/files' && req.method === 'POST') {
      const meta = JSON.parse((await body(req)).toString()) as { name: string };
      const id = `folder_${crypto.randomBytes(3).toString('hex')}`;
      m.files.set(id, { id, name: meta.name, size: 0, sha: '', folder: true });
      return json(200, { id, name: meta.name, webViewLink: `https://drive/${id}` });
    }
    if (url.pathname === '/drive/v3/files' && req.method === 'GET') {
      return json(200, { files: [...m.files.values()].filter((f) => f.folder).map((f) => ({ id: f.id, name: f.name })) });
    }
    if (url.pathname.startsWith('/drive/v3/files/')) {
      const f = m.files.get(url.pathname.split('/').pop()!);
      return f ? json(200, { id: f.id, name: f.name, webViewLink: `https://drive/${f.id}` }) : json(404, { error: { message: 'not found', errors: [{ reason: 'notFound' }] } });
    }
    if (url.pathname === '/upload/drive/v3/files' && req.method === 'POST') {
      const meta = JSON.parse((await body(req)).toString()) as { name: string; parents?: string[] };
      if (fail.initiate403Quota) return json(403, { error: { message: 'The user has exceeded their Drive storage quota', errors: [{ reason: 'storageQuotaExceeded' }] } });
      m.stats.initiated++;
      const id = crypto.randomBytes(4).toString('hex');
      sessions.set(id, { size: Number(req.headers['x-upload-content-length']), data: [], received: 0, name: meta.name, parents: meta.parents });
      res.writeHead(200, { Location: `${m.base}/session/${id}` });
      return res.end();
    }
    if (url.pathname.startsWith('/session/') && req.method === 'PUT') {
      const sid = url.pathname.split('/').pop()!;
      const s = sessions.get(sid);
      const data = await body(req);
      if (!s) return json(404, { error: { message: 'session gone' } });
      const range = String(req.headers['content-range'] ?? '');
      const finish = () => {
        const all = Buffer.concat(s.data);
        const id = crypto.randomBytes(5).toString('hex');
        m.files.set(id, { id, name: s.name, size: all.length, sha: crypto.createHash('sha256').update(all).digest('hex'), parents: s.parents });
        return json(200, { id, name: s.name, webViewLink: `https://drive/${id}` });
      };
      if (/^bytes \*\/(\d+)$/.test(range)) {
        if (s.received === s.size) return finish();
        return s.received ? json(308, {}, { Range: `bytes=0-${s.received - 1}` }) : json(308, {});
      }
      m.stats.chunks++;
      const n = m.stats.chunks;
      if (fail.always500) return json(500, { error: { message: 'backend error' } });
      if (fail.unauthorizedOnce && auth === 'Bearer tok-1') return json(401, { error: { message: 'expired' } });
      if (fail.chunk503Once === n) {
        fail.chunk503Once = undefined;
        return json(503, { error: { message: 'unavailable' } });
      }
      if (fail.dropConnectionOnce === n) {
        fail.dropConnectionOnce = undefined;
        const r = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(range)!;
        if (Number(r[1]) === s.received) {
          const half = data.subarray(0, 256 * 1024);
          s.data.push(half);
          s.received += half.length;
        }
        req.socket.destroy();
        return;
      }
      if (fail.sessionGoneOnce === n) {
        fail.sessionGoneOnce = undefined;
        sessions.delete(sid);
        return json(404, { error: { message: 'session expired' } });
      }
      if (fail.slow) await new Promise((r) => setTimeout(r, fail.slow));
      const r = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(range);
      if (!r) return json(400, { error: { message: 'bad range' } });
      if (Number(r[1]) !== s.received) return json(308, {}, s.received ? { Range: `bytes=0-${s.received - 1}` } : {});
      s.data.push(data);
      s.received += data.length;
      if (s.received >= s.size) return finish();
      return json(308, {}, { Range: `bytes=0-${s.received - 1}` });
    }
    json(404, { error: { message: `unknown endpoint ${url.pathname}` } });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  m.base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return m;
}
