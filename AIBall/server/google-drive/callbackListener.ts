import http from 'node:http';

/**
 * Temporary loopback listener for an OAuth redirect URI that lives on another port than the app
 * (e.g. reusing another local project's registered `http://localhost:3000/...` callback, so nothing
 * has to change in Google Cloud Console). It serves only that one path, only while an authorization
 * is pending, and closes after the callback or after `ttlMs`.
 */
export interface CallbackResult {
  status: number;
  html: string;
}
export type CallbackHandler = (query: Record<string, string>) => Promise<CallbackResult>;

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

interface Active {
  key: string;
  servers: http.Server[];
  timer: NodeJS.Timeout;
  handler: CallbackHandler;
}
let active: Active | null = null;

/** True if the redirect URI is served by the app itself (same port), so no extra listener is needed. */
export function servedByApp(redirectUri: string, appPort: number): boolean {
  const u = new URL(redirectUri);
  return Number(u.port || 80) === appPort;
}

export function validateRedirectUri(redirectUri: string): URL {
  let u: URL;
  try {
    u = new URL(redirectUri);
  } catch {
    throw new Error(`GOOGLE_REDIRECT_URI is not a valid URL: ${redirectUri}`);
  }
  if (u.protocol !== 'http:' || !LOOPBACK.has(u.hostname)) throw new Error('GOOGLE_REDIRECT_URI must be an http://localhost (loopback) address.');
  return u;
}

function listen(server: http.Server, port: number, host: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const onError = (e: Error) => {
      server.off('listening', onListening);
      reject(e);
    };
    const onListening = () => {
      server.off('error', onError);
      resolve();
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, host);
  });
}

export function stopCallbackListener(): void {
  if (!active) return;
  clearTimeout(active.timer);
  for (const s of active.servers) {
    s.closeAllConnections?.();
    s.close();
  }
  active = null;
}

export function callbackListenerActive(): boolean {
  return !!active;
}

/** Starts (or keeps / retargets) the listener for `redirectUri`. Rejects with a clear message if the port is busy. */
export async function ensureCallbackListener(redirectUri: string, handler: CallbackHandler, ttlMs = 10 * 60 * 1000): Promise<void> {
  const u = validateRedirectUri(redirectUri);
  const key = u.href;
  if (active && active.key === key) {
    active.handler = handler;
    active.timer.refresh();
    return;
  }
  stopCallbackListener();
  const port = Number(u.port || 80);
  const make = () =>
    http.createServer((req, res) => {
      const url = new URL(req.url ?? '/', u.origin);
      if (req.method !== 'GET' || url.pathname !== u.pathname || !active) {
        res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
        return;
      }
      const h = active.handler;
      h(Object.fromEntries(url.searchParams))
        .then((r) => res.writeHead(r.status, { 'Content-Type': 'text/html; charset=utf-8' }).end(r.html))
        .catch((e: Error) => res.writeHead(500, { 'Content-Type': 'text/plain' }).end(e.message))
        .finally(() => setTimeout(stopCallbackListener, 250));
    });
  // "localhost" can resolve to IPv4 or IPv6 in the browser: listen on both loopbacks
  const v4 = make();
  try {
    await listen(v4, port, '127.0.0.1');
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (code === 'EADDRINUSE') throw new Error(`Port ${port} is in use by another program (is the other project's dev server running?). Stop it, then click Connect again.`);
    throw e;
  }
  const servers = [v4];
  const v6 = make();
  try {
    await listen(v6, port, '::1');
    servers.push(v6);
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (code === 'EADDRINUSE') {
      v4.close();
      throw new Error(`Port ${port} is in use by another program (is the other project's dev server running?). Stop it, then click Connect again.`);
    }
    // no IPv6 loopback on this machine — IPv4 is enough
  }
  const timer = setTimeout(stopCallbackListener, ttlMs);
  timer.unref();
  active = { key, servers, timer, handler };
}
