import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { HOST, PORT, ROOT_DIR, loadConfig, outputDir, saveConfig } from './config/config';
import { addClient, broadcast } from './events';
import { ffmpegStatus } from './ffmpeg/ffmpeg';
import { cancelRender, currentJob, onRenderComplete, startRender } from './rendering/jobs';
import { isSafeVideoName } from './rendering/filenames';
import { assetPath, saveAsset } from './assets';
import { AuthError, buildAuthUrl, disconnect, getAccessToken, handleCallback, isConnected, oauthConfigured } from './google-drive/oauth';
import { DriveClient } from './google-drive/driveClient';
import { ensureCallbackListener, servedByApp } from './google-drive/callbackListener';
import { UploadManager } from './google-drive/uploads';
import type { RenderRequest } from '../src/types/settings';
import { generationStore, queueRunner } from './generation/service';
import { generationRouter } from './generation/routes';
import { setRenderGate } from './rendering/jobs';
import { probe } from './ffmpeg/ffmpeg';
import { SmartService, SMART_FOLDER, type SmartDeps } from './smart/service';
import { RaceService, RACE_FOLDER } from './smart/raceService';
import { SmartStore } from './smart/store';
import { smartRouter } from './smart/routes';
import { CharacterUniverseService } from './smart/memoryService';
import { runEpisodeSimulation } from './smart/worker';

const isProd = process.env.NODE_ENV === 'production';
const app = express();
const server = http.createServer(app);

const drive = () => new DriveClient({ getToken: getAccessToken });
const uploads = new UploadManager(drive);

// ---------- generation (Auto Studio): store, crash recovery, button-driven queue ----------
const genStore = generationStore();
const genQueue = queueRunner({
  renderBusy: () => {
    const j = currentJob();
    return !!j && ['rendering', 'audio', 'muxing'].includes(j.status);
  },
  startUpload: (file) => (isConnected() ? uploads.start(file) : null),
  uploadStatus: (id) => uploads.get(id),
  onChange: (event, data) => broadcast(event === 'queue' ? 'gen-queue' : 'gen-record', data),
});
setRenderGate(() => (genQueue.isRunning ? 'The Auto Studio queue is rendering. Pause it (or wait) before rendering from the Studio.' : ''));

// ---------- Smart Power Grid: episodes, history and the background render (button-driven) ----------
const smartDeps: SmartDeps = {
  raceChoices: 10,
  store: new SmartStore(),
  outputDir,
  simulate: runEpisodeSimulation,
  startRender: (req, opts) => startRender(req, opts),
  cancelRender,
  probe: (file) => probe(file),
  uploads: { start: (file, opts) => uploads.start(file, opts), get: (id) => uploads.get(id) },
  driveConnected: isConnected,
  notify: (event, data) => broadcast(event, data),
};
const smart = new SmartService(smartDeps);
uploads.subscribe((job) => smart.onUpload(job));
// story mode off: pure races, apart from the episodes and their memory
const races = new RaceService(smartDeps);
uploads.subscribe((job) => races.onUpload(job));
// the character universe (memories, promises, arcs, relationships, jokes): same store, same change events
const universe = new CharacterUniverseService(smart.store, () => broadcast('smart', { at: Date.now() }));

// auto-upload after a successful render (never Smart Power Grid episodes or races: those upload on request only)
onRenderComplete((job) => {
  const cfg = loadConfig();
  if (!cfg.autoUpload) return;
  if ([SMART_FOLDER, RACE_FOLDER].includes(path.basename(path.dirname(job.filePath)))) return;
  if (!isConnected()) {
    broadcast('notice', { level: 'warn', message: 'Auto-upload skipped: Google Drive is not connected.' });
    return;
  }
  try {
    uploads.start(job.filePath);
  } catch (e) {
    broadcast('notice', { level: 'error', message: `Auto-upload failed to start: ${(e as Error).message}` });
  }
});

// only accept requests addressed to the local app (protects against DNS-rebinding from web pages)
app.use((req, res, next) => {
  const host = (req.headers.host ?? '').split(':')[0];
  if (host !== 'localhost' && host !== '127.0.0.1') {
    res.status(403).send('Forbidden');
    return;
  }
  next();
});

const api = express.Router();
// a character-universe import (whole race history + memories) may be large; everything else stays small
api.use('/smart/universe/import', express.json({ limit: '100mb' }));
api.use(express.json({ limit: '2mb' }));

const wrap =
  (fn: (req: Request, res: Response) => unknown) =>
  (req: Request, res: Response, next: NextFunction): void => {
    Promise.resolve(fn(req, res)).catch(next);
  };

// ---------- system ----------
api.get('/system', (_req, res) => {
  const s = ffmpegStatus();
  res.json({ ffmpeg: s, config: loadConfig(), drive: { configured: oauthConfigured(), connected: isConnected() } });
});
api.post('/system/ffmpeg/recheck', (_req, res) => {
  res.json(ffmpegStatus(true));
});
api.get('/events', (_req, res) => {
  addClient(res);
  const job = currentJob();
  if (job) res.write(`event: render\ndata: ${JSON.stringify(job)}\n\n`);
  for (const u of uploads.list().slice(0, 5)) res.write(`event: upload\ndata: ${JSON.stringify(u)}\n\n`);
});

// ---------- config ----------
api.get('/config', (_req, res) => {
  res.json(loadConfig());
});
api.put(
  '/config',
  wrap((req, res) => {
    const body = req.body as { outputDir?: string; autoUpload?: boolean };
    try {
      res.json(saveConfig({ outputDir: body.outputDir, autoUpload: body.autoUpload }));
    } catch (e) {
      res.status(400).json({ error: `Cannot use that folder: ${(e as Error).message}` });
    }
  }),
);

// ---------- assets (watermark image, music) ----------
api.post(
  '/assets',
  express.raw({ type: () => true, limit: '300mb' }),
  wrap((req, res) => {
    const name = String(req.query.name ?? '');
    try {
      const id = saveAsset(name, req.body as Buffer);
      res.json({ id, name });
    } catch (e) {
      res.status(400).json({ error: (e as Error).message });
    }
  }),
);
api.get('/assets/:id', (req, res) => {
  const p = assetPath(req.params.id);
  if (!p) {
    res.status(404).end();
    return;
  }
  res.sendFile(p);
});

// ---------- render ----------
api.post(
  '/render',
  wrap((req, res) => {
    try {
      res.json(startRender(req.body as RenderRequest));
    } catch (e) {
      res.status(409).json({ error: (e as Error).message });
    }
  }),
);
api.get('/render/current', (_req, res) => {
  res.json(currentJob());
});
api.post('/render/:id/cancel', (req, res) => {
  res.json({ cancelled: cancelRender(req.params.id) });
});

// ---------- videos ----------
api.get('/videos', (_req, res) => {
  const dir = outputDir();
  const files = fs
    .readdirSync(dir)
    .filter(isSafeVideoName)
    .map((name) => {
      const st = fs.statSync(path.join(dir, name));
      return { name, size: st.size, mtime: st.mtimeMs };
    })
    .sort((a, b) => b.mtime - a.mtime)
    .slice(0, 50);
  res.json({ dir, files });
});
api.get('/videos/:name', (req, res) => {
  const name = req.params.name;
  const full = path.join(outputDir(), name);
  if (!isSafeVideoName(name) || !fs.existsSync(full)) {
    res.status(404).end();
    return;
  }
  if (req.query.download) res.download(full, name);
  else res.sendFile(full);
});

// ---------- Google Drive ----------
api.get(
  '/drive/status',
  wrap(async (_req, res) => {
    const cfg = loadConfig();
    const base = { configured: oauthConfigured(), connected: isConnected(), folderId: cfg.driveFolderId, folderName: cfg.driveFolderName, email: '', error: '' };
    if (!base.connected) {
      res.json(base);
      return;
    }
    try {
      const a = await drive().about();
      res.json({ ...base, email: a.email || a.name });
    } catch (e) {
      res.json({ ...base, connected: isConnected(), error: (e as Error).message });
    }
  }),
);
/** Finishes an authorization (shared by the app's own callback route and the temporary loopback listener). */
async function finishOAuth(q: Record<string, string>): Promise<{ status: number; html: string }> {
  if (q.error) return { status: 400, html: page('Authorization cancelled', `Google returned: ${escapeHtml(q.error)}`) };
  try {
    await handleCallback(q.code, q.state);
    broadcast('drive', { connected: true });
    const back = `http://localhost:${PORT}/`;
    return { status: 200, html: page('Google Drive connected', `You can close this window and return to <a href="${back}">Physics Studio</a>.`, true) };
  } catch (e) {
    return { status: 400, html: page('Connection failed', escapeHtml((e as Error).message)) };
  }
}
api.get(
  '/drive/oauth/start',
  wrap(async (req, res) => {
    try {
      // GOOGLE_REDIRECT_URI reuses a callback already registered on the OAuth client (e.g. another local project's);
      // when it is on another port, a temporary listener receives it there.
      const fixed = process.env.GOOGLE_REDIRECT_URI?.trim();
      const redirect = fixed || `http://${req.headers.host}/api/drive/oauth/callback`;
      if (fixed && !servedByApp(fixed, PORT)) await ensureCallbackListener(fixed, finishOAuth);
      res.redirect(buildAuthUrl(redirect));
    } catch (e) {
      res.status(400).send(page('Google Drive not connected', escapeHtml((e as Error).message) + '<br/>See README → Google Drive setup.'));
    }
  }),
);
api.get(
  '/drive/oauth/callback',
  wrap(async (req, res) => {
    const r = await finishOAuth(req.query as Record<string, string>);
    res.status(r.status).send(r.html);
  }),
);
api.post(
  '/drive/disconnect',
  wrap(async (_req, res) => {
    await disconnect();
    broadcast('drive', { connected: false });
    res.json({ connected: false });
  }),
);
api.get(
  '/drive/folders',
  wrap(async (_req, res) => {
    res.json({ folders: await drive().listFolders() });
  }),
);
api.post(
  '/drive/folders',
  wrap(async (req, res) => {
    const name = String((req.body as { name?: string }).name ?? '').trim() || 'Physics Studio Videos';
    const f = await drive().createFolder(name);
    res.json(saveConfig({ driveFolderId: f.id, driveFolderName: f.name }));
  }),
);
api.put('/drive/folder', (req, res) => {
  const { id, name } = req.body as { id?: string; name?: string };
  res.json(saveConfig({ driveFolderId: String(id ?? ''), driveFolderName: String(name ?? '') }));
});
api.post('/drive/upload', (req, res) => {
  const { fileName, force } = req.body as { fileName?: string; force?: boolean };
  if (!fileName || !isSafeVideoName(fileName)) {
    res.status(400).json({ error: 'Invalid file name' });
    return;
  }
  if (!isConnected()) {
    res.status(401).json({ error: 'Google Drive is not connected' });
    return;
  }
  try {
    res.json(uploads.start(path.join(outputDir(), fileName), { force: !!force }));
  } catch (e) {
    res.status(400).json({ error: (e as Error).message });
  }
});
api.get('/drive/uploads', (_req, res) => {
  res.json(uploads.list());
});
api.post('/drive/upload/:id/cancel', (req, res) => {
  res.json({ cancelled: uploads.cancel(req.params.id) });
});

api.use('/gen', generationRouter(genStore, genQueue));
api.use('/smart', smartRouter(smart, universe, races));

api.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  void _next;
  const status = err instanceof AuthError ? 401 : 500;
  res.status(status).json({ error: err instanceof Error ? err.message : String(err) });
});

// a GOOGLE_REDIRECT_URI on the app's own port but with another path is served by the app directly
{
  const fixed = process.env.GOOGLE_REDIRECT_URI?.trim();
  if (fixed && servedByApp(fixed, PORT)) {
    const p = new URL(fixed).pathname;
    if (p !== '/api/drive/oauth/callback')
      app.get(
        p,
        wrap(async (req, res) => {
          const r = await finishOAuth(req.query as Record<string, string>);
          res.status(r.status).send(r.html);
        }),
      );
  }
}
app.use('/api', api);

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function page(title: string, body: string, autoClose = false): string {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title>
<style>body{background:#0d0f16;color:#e5e7eb;font-family:Segoe UI,Arial,sans-serif;display:grid;place-items:center;height:100vh;margin:0}
.card{background:#161a24;border:1px solid #2a3040;border-radius:12px;padding:32px 40px;max-width:520px}h1{font-size:20px;margin:0 0 12px}</style></head>
<body><div class="card"><h1>${title}</h1><p>${body}</p></div>${autoClose ? '<script>setTimeout(()=>window.close(),1500)</script>' : ''}</body></html>`;
}

async function main(): Promise<void> {
  if (process.env.PHYSICS_STUDIO_API_ONLY === '1') {
    // API only (used by the integration tests)
  } else if (isProd) {
    const dist = path.join(ROOT_DIR, 'dist');
    if (!fs.existsSync(path.join(dist, 'index.html'))) {
      console.error('No production build found. Run "npm run build" first (or use "npm run dev").');
      process.exit(1);
    }
    app.use(express.static(dist));
    app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  } else {
    const { createServer } = await import('vite');
    const vite = await createServer({
      root: ROOT_DIR,
      server: { middlewareMode: true, hmr: { server } },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.on('error', (e: NodeJS.ErrnoException) => {
    if (e.code === 'EADDRINUSE') {
      console.error(
        `\n  Port ${PORT} is already in use — Physics Studio is probably already running (open http://localhost:${PORT}).\n  Close the other instance or set PORT=<number> in .env.\n`,
      );
      process.exit(1);
    }
    throw e;
  });
  server.listen(PORT, HOST, () => {
    const s = ffmpegStatus();
    console.log(`\n  Physics Studio running at  http://localhost:${PORT}\n`);
    console.log(s.ok ? `  FFmpeg: ${s.ffmpeg} (${s.source})` : `  WARNING: FFmpeg not available.\n${s.installHelp}`);
    console.log(`  Output folder: ${loadConfig().outputDir}`);
    console.log(`  Google Drive: ${oauthConfigured() ? (isConnected() ? 'connected' : 'configured, not connected') : 'not configured (.env)'}\n`);
  });
}

void main();
