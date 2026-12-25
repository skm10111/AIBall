/** /api/smart/*: the Smart Power Grid dashboard's endpoints (all button-driven; nothing runs on a schedule). */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { Router, type NextFunction, type Request, type Response } from 'express';
import type { CharKey } from '../../src/smart/types';
import { SmartError, SMART_FILE_RE, type SmartService } from './service';
import type { CharacterUniverseService } from './memoryService';
import type { RaceService } from './raceService';

type Handler = (req: Request, res: Response) => unknown;

function wrap(fn: Handler) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve()
      .then(() => fn(req, res))
      .catch((e: unknown) => {
        if (e instanceof SmartError) res.status(e.status).json({ error: e.message });
        else next(e);
      });
  };
}

function openFolder(dir: string): { ok: boolean; dir: string } {
  fs.mkdirSync(dir, { recursive: true });
  const cmd = process.platform === 'win32' ? 'explorer' : process.platform === 'darwin' ? 'open' : 'xdg-open';
  spawn(cmd, [dir], { detached: true, stdio: 'ignore' }).unref();
  return { ok: true, dir };
}

export function smartRouter(svc: SmartService, mem: CharacterUniverseService, races: RaceService): Router {
  const r = Router();
  const body = (req: Request) => (req.body ?? {}) as Record<string, unknown>;

  r.get(
    '/overview',
    wrap((_q, res) => res.json(svc.overview())),
  );
  r.get(
    '/episodes/:id',
    wrap((q, res) => res.json(svc.episode(String(q.params.id)))),
  );

  // script
  r.post(
    '/script/generate',
    wrap((q, res) => res.json(svc.generateScript({ mode: body(q).mode as 'smart' | 'manual' | undefined, category: body(q).category as never }))),
  );
  r.put(
    '/script',
    wrap((q, res) => res.json(svc.updateScript(body(q) as never))),
  );
  r.put(
    '/draft/format',
    wrap((q, res) => res.json(svc.updateFormat(body(q) as never))),
  );
  r.post(
    '/script/lines/:i/regenerate',
    wrap((q, res) => res.json(svc.regenerateLine(Number(String(q.params.i))))),
  );
  r.post(
    '/script/approve',
    wrap((_q, res) => res.json(svc.approveScript())),
  );
  // pure races (story mode off)
  r.get(
    '/races',
    wrap((_q, res) => res.json(races.state())),
  );
  r.post(
    '/races',
    wrap((_q, res) => {
      races.start();
      res.json(races.state());
    }),
  );
  r.post(
    '/races/cancel',
    wrap((_q, res) => res.json((races.cancel(), races.state()))),
  );
  r.post(
    '/races/retry',
    wrap((_q, res) => res.json((races.retry(), races.state()))),
  );
  r.post(
    '/races/open-folder',
    wrap((_q, res) => res.json(openFolder(races.dir()))),
  );
  r.post(
    '/races/:id/upload',
    wrap((q, res) => res.json(races.upload(String(q.params.id)))),
  );
  r.get(
    '/races/:id/video',
    wrap((q, res) => {
      const file = races.videoFile(String(q.params.id));
      if (!file) res.status(404).end();
      else if (q.query.download) res.download(file, path.basename(file));
      else res.sendFile(file);
    }),
  );
  // episode reset: keep episodes 1…keep (0 = all); preview first, then confirm
  r.get(
    '/reset/preview',
    wrap((q, res) => res.json(svc.resetPreview(q.query.keep))),
  );
  r.post(
    '/reset',
    wrap((q, res) => res.json(svc.resetEpisodes(body(q).keep, body(q).confirm === true))),
  );
  r.delete(
    '/draft',
    wrap((_q, res) => res.json({ ok: (svc.discardDraft(), true) })),
  );

  // race (frozen once simulated)
  r.post(
    '/race/simulate',
    wrap(async (_q, res) => res.json(await svc.simulate())),
  );
  r.post(
    '/race/regenerate',
    wrap((q, res) => res.json(svc.regenerateRace(body(q).confirm === true))),
  );

  // ending
  r.post(
    '/ending/regenerate',
    wrap((_q, res) => res.json(svc.regenerateEnding())),
  );
  r.post(
    '/ending/cliffhanger/regenerate',
    wrap((_q, res) => res.json(svc.regenerateCliffhanger())),
  );
  r.put(
    '/ending',
    wrap((q, res) => res.json(svc.updateEnding(body(q) as never))),
  );
  r.post(
    '/ending/approve',
    wrap((_q, res) => res.json(svc.approveEnding())),
  );

  // render
  r.post(
    '/render',
    wrap((_q, res) => res.json(svc.render())),
  );
  r.post(
    '/render/cancel',
    wrap((_q, res) => res.json(svc.cancelRender())),
  );
  r.post(
    '/render/retry',
    wrap((_q, res) => res.json(svc.retry())),
  );
  r.post(
    '/render/back',
    wrap((_q, res) => res.json(svc.backToEnding())),
  );

  // cliffhanger waiting for the next episode
  r.put(
    '/cliffhangers/:id',
    wrap((q, res) => res.json(svc.editPendingCliffhanger(String(q.params.id), String(body(q).text ?? '')))),
  );

  // completed episodes: video, Drive, folder
  r.get(
    '/video/:id',
    wrap((q, res) => {
      const e = svc.episode(String(q.params.id));
      const file = path.resolve(e.videoPath);
      if (e.videoDeleted || path.dirname(file) !== path.resolve(svc.smartDir()) || !SMART_FILE_RE.test(path.basename(file)) || !fs.existsSync(file)) {
        res.status(404).end();
        return;
      }
      if (q.query.download) res.download(file, path.basename(file));
      else res.sendFile(file);
    }),
  );
  r.post(
    '/episodes/:id/upload',
    wrap((q, res) => res.json(svc.upload(String(q.params.id), body(q).force === true))),
  );
  r.post(
    '/open-folder',
    wrap((_q, res) => res.json(openFolder(svc.smartDir()))),
  );

  // profiles and settings
  r.put(
    '/profiles/:id',
    wrap((q, res) => res.json(svc.updateProfile(String(q.params.id) as CharKey, body(q) as never))),
  );
  r.post(
    '/profiles/:id/reset',
    wrap((q, res) => res.json(svc.resetProfile(String(q.params.id) as CharKey))),
  );
  r.put(
    '/settings',
    wrap((q, res) => res.json(svc.updateSettings(body(q) as never))),
  );

  // memory changes proposed by the episode in progress (reviewed with the ending)
  r.put(
    '/ending/memory',
    wrap((q, res) => res.json(svc.updateProposals(body(q) as never))),
  );

  // the character universe
  const P = (q: Request) => String(q.params.id);
  const routes: Array<['post' | 'put', string, (q: Request) => unknown]> = [
    ['post', '/memory/memories', (q) => mem.addMemory(body(q))],
    ['put', '/memory/memories/:id', (q) => mem.updateMemory(P(q), body(q))],
    ['post', '/memory/promises', (q) => mem.addPromise(body(q))],
    ['put', '/memory/promises/:id', (q) => mem.updatePromise(P(q), body(q))],
    ['post', '/memory/arcs', (q) => mem.addArc(body(q))],
    ['put', '/memory/arcs/:id/status', (q) => mem.setArcStatus(P(q), String(body(q).status ?? ''), String(body(q).note ?? ''))],
    ['put', '/memory/relationships/:id', (q) => mem.updateRelationship(P(q), body(q))],
    ['post', '/memory/jokes', (q) => mem.addJoke(body(q))],
    ['put', '/memory/jokes/:id', (q) => mem.updateJoke(P(q), body(q))],
    ['post', '/memory/events', (q) => mem.addEvent(body(q))],
    ['post', '/memory/events/:id/cancel', (q) => mem.cancelEvent(P(q))],
    ['post', '/memory/audience', (q) => mem.addAudience(body(q))],
    ['put', '/memory/audience/:id', (q) => mem.setAudienceStatus(P(q), String(body(q).status ?? ''))],
    ['put', '/memory/next', (q) => mem.setNext(body(q))],
    ['put', '/memory/settings', (q) => mem.updateSettings(body(q))],
  ];
  for (const [method, url, fn] of routes)
    r[method](
      url,
      wrap((q, res) => res.json(fn(q))),
    );
  r.get(
    '/memory',
    wrap((_q, res) => res.json(mem.state())),
  );
  r.get(
    '/universe/export',
    wrap((_q, res) => {
      const data = mem.exportData();
      res.setHeader('Content-Disposition', `attachment; filename="power-quest-universe-${data.exportedAt.slice(0, 10)}.json"`);
      res.json(data);
    }),
  );
  r.post(
    '/universe/import',
    wrap((q, res) => {
      const d = svc.store.readDraft();
      res.json(mem.importData(body(q).data, body(q).confirm === true, !!d && d.stage !== 'completed'));
    }),
  );
  return r;
}
