import net from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { callbackListenerActive, ensureCallbackListener, servedByApp, stopCallbackListener, validateRedirectUri } from '../server/google-drive/callbackListener';

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const port = (s.address() as net.AddressInfo).port;
      s.close(() => resolve(port));
    });
  });
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('OAuth callback listener (reused redirect URI on another port)', () => {
  afterEach(() => stopCallbackListener());

  it('validates redirect URIs and detects the app port', () => {
    expect(() => validateRedirectUri('https://example.com/cb')).toThrow(/loopback/);
    expect(() => validateRedirectUri('not a url')).toThrow(/valid URL/);
    expect(validateRedirectUri('http://localhost:3000/api/accounts/drive/callback').port).toBe('3000');
    expect(servedByApp('http://localhost:5180/x', 5180)).toBe(true);
    expect(servedByApp('http://localhost:3000/x', 5180)).toBe(false);
  });

  it('serves only the callback path, passes the query on and closes afterwards', async () => {
    const port = await freePort();
    const seen: Record<string, string>[] = [];
    await ensureCallbackListener(`http://localhost:${port}/api/accounts/drive/callback`, async (q) => {
      seen.push(q);
      return { status: 200, html: '<p>connected</p>' };
    });
    expect(callbackListenerActive()).toBe(true);
    const miss = await fetch(`http://127.0.0.1:${port}/other`);
    expect(miss.status).toBe(404);
    const r = await fetch(`http://127.0.0.1:${port}/api/accounts/drive/callback?code=abc&state=xyz`);
    expect(r.status).toBe(200);
    expect(await r.text()).toContain('connected');
    expect(seen).toEqual([{ code: 'abc', state: 'xyz' }]);
    await wait(400);
    expect(callbackListenerActive()).toBe(false);
    await expect(fetch(`http://127.0.0.1:${port}/api/accounts/drive/callback`)).rejects.toThrow();
  });

  it('reports a busy port clearly instead of sending Google to another program', async () => {
    const port = await freePort();
    const blocker = net.createServer().listen(port, '127.0.0.1');
    await new Promise((r) => blocker.once('listening', r));
    try {
      await expect(ensureCallbackListener(`http://localhost:${port}/cb`, async () => ({ status: 200, html: '' }))).rejects.toThrow(/in use/);
      expect(callbackListenerActive()).toBe(false);
    } finally {
      blocker.close();
    }
  });

  it('closes by itself when no callback arrives', async () => {
    const port = await freePort();
    await ensureCallbackListener(`http://localhost:${port}/cb`, async () => ({ status: 200, html: '' }), 150);
    expect(callbackListenerActive()).toBe(true);
    await wait(300);
    expect(callbackListenerActive()).toBe(false);
  });
});
