/** Story mode off: a pure race, and nothing written to the story. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { FrameSource } from '../server/rendering/frameSource';
import type { RenderJob } from '../server/rendering/jobs';
import { RACE_FILE_RE, RaceService, raceScore } from '../server/smart/raceService';
import { SmartService, type SmartDeps } from '../server/smart/service';
import { simulateEpisode, type SimulatedEpisode } from '../server/smart/simulate';
import { SmartStore } from '../server/smart/store';
import { SFX } from '../src/engine/audio/sfx';
import type { SmartPowerGridSimulation } from '../src/simulations/smart-power-grid/simulation';
import { episodeExport, episodeSettings, PURE_RACE_SECONDS } from '../src/smart/engine/render';
import { buildPureSpec } from '../src/smart/engine/spec';
import { DEFAULT_FORMAT, DEFAULT_SMART_SETTINGS } from '../src/smart/types';

const spec = buildPureSpec([], DEFAULT_FORMAT);

describe('the pure race', () => {
  it('has the promised lengths, all four balls, a hook, and nobody gets stuck', () => {
    for (const seed of [7919, 31676, 87109, 174218]) {
      const e = simulateEpisode(spec, seed, '9:16', PURE_RACE_SECONDS);
      expect(e.forcedArrivals).toBe(0);
      expect(e.outcome.finishOrder).toHaveLength(4);
      expect(e.outcome.powerRanking).toHaveLength(4);
      expect(e.hook).toBeTruthy();
      expect(e.timing!.race).toBeGreaterThan(34);
      expect(e.timing!.race).toBeLessThan(47);
      expect(e.timing!.calc).toBeGreaterThan(5);
      expect(e.timing!.calc).toBeLessThan(8.6);
    }
  });

  it('is silent apart from the race: no line, no laugh, no animal; the camera moves in and out; it ends 2 s after the winner', () => {
    const f = new FrameSource({ template: 'power-quest', settings: episodeSettings(spec, 7919), export: episodeExport('9:16', PURE_RACE_SECONDS) });
    expect(f.plan.hook!.seconds).toBe(3);
    const sounds = f.finishEvents();
    const w = f.sim as unknown as { inner: SmartPowerGridSimulation; outer(t: number): number };
    expect(w.inner.talk.lines).toEqual([]);
    const cues = new Set(sounds.filter((e) => e.type === 'cue').map((e) => e.variant));
    for (const x of [SFX.laugh, SFX.bigLaugh, SFX.dog, SFX.cat, SFX.hello, SFX.wail, SFX.awfulSong]) expect(cues.has(x)).toBe(false);
    expect(f.plan.finalDuration - f.presenter.presAt(w.outer(w.inner.ceremonyEnd))).toBeCloseTo(2, 1);
    const shots = w.inner.director!.log.map((s) => s.kind);
    expect(shots.filter((k) => k === 'wide').length).toBeGreaterThan(4);
    expect(shots.filter((k) => k !== 'wide').length).toBeGreaterThan(6);
    expect(shots.some((k) => k.startsWith('talk'))).toBe(false);
  });

  it('prefers the wanted lengths over drama', () => {
    const r = (race: number, calc: number, drama: number) => ({ drama, timing: { race, calc } }) as SimulatedEpisode;
    expect(raceScore(r(40, 7, 60))).toBeGreaterThan(raceScore(r(50, 7, 150)));
    expect(raceScore(r(40, 7, 60))).toBeGreaterThan(raceScore(r(40, 9, 100)));
  });
});

describe('the race service', () => {
  const setup = () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pq-race-'));
    const store = new SmartStore(path.join(dir, 'data'));
    const recents: string[][] = [];
    const ends: Array<(status: RenderJob['status']) => void> = [];
    let n = 0;
    const deps = {
      store,
      outputDir: () => path.join(dir, 'out'),
      raceChoices: 3,
      simulate: async (s: typeof spec, seed: number) => {
        recents.push(s.recentHooks ?? []);
        return {
          drama: seed % 7,
          videoSeconds: 53,
          timing: { race: 40, calc: 7 },
          hook: { type: `hook-${n}`, caption: '' },
          outcome: { winners: ['rex'] },
        } as unknown as SimulatedEpisode;
      },
      startRender: (_r: unknown, o: { filePath: string; onEnd: (j: RenderJob) => void }) => {
        const job = { id: `job${++n}`, status: 'rendering', error: '' } as RenderJob;
        ends.push((status) => {
          if (status === 'done') fs.writeFileSync(o.filePath, 'x');
          o.onEnd({ ...job, status });
        });
        return job;
      },
      cancelRender: () => (ends[ends.length - 1]('cancelled'), true),
      probe: () => ({ videoCodec: 'h264', audioCodec: 'aac', width: 1080, height: 1920, duration: 53 }),
      uploads: { start: () => null, get: () => undefined },
      driveConnected: () => false,
      now: () => new Date(2026, 11, 25, 12, 0, n),
    } as unknown as SmartDeps;
    return { deps, store, ends, recents, svc: new RaceService(deps) };
  };

  it('makes a video in one go, avoids the last hook, and leaves the story alone', async () => {
    const { deps, store, ends, recents, svc } = setup();
    const story = new SmartService(deps);
    story.generateScript({ mode: 'smart' });
    const before = [store.universeFile, store.draftFile].map((f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : ''));
    const { done } = svc.start();
    expect(svc.state().current!.stage).toBe('simulating');
    expect(() => svc.start()).toThrow(/already/);
    await done;
    expect(svc.state().current!.stage).toBe('rendering');
    ends[0]('done');
    const s = svc.state();
    expect(s.current).toBeNull();
    expect(s.videos).toHaveLength(1);
    expect(s.videos[0]).toMatchObject({ exists: true, winners: ['rex'], seconds: 53 });
    expect(s.videos[0].file).toMatch(RACE_FILE_RE);
    await svc.start().done;
    expect(recents[0]).toEqual([]);
    expect(recents[recents.length - 1]).toEqual([s.videos[0].hookType]);
    expect([store.universeFile, store.draftFile].map((f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : ''))).toEqual(before);
    expect(story.overview().episodeCount).toBe(0);
  });

  it('can be cancelled and retried with the same race; a restart is noticed', async () => {
    const { deps, ends, svc } = setup();
    await svc.start().done;
    svc.cancel();
    expect(svc.state().current).toMatchObject({ stage: 'failed', error: 'Cancelled.', canRetry: true });
    svc.retry();
    expect(new RaceService(deps).state().current).toMatchObject({ stage: 'failed', canRetry: true });
    ends[1]('done');
    expect(svc.state().videos).toHaveLength(1);
  });

  it('story mode is off by default, also for settings saved before it existed, and can be switched on', () => {
    const { deps, store } = setup();
    expect(DEFAULT_SMART_SETTINGS.storyMode).toBe(false);
    const svc = new SmartService(deps);
    svc.updateSettings({ retention: 5 });
    const raw = JSON.parse(fs.readFileSync(store.universeFile, 'utf8'));
    delete raw.settings.storyMode;
    fs.writeFileSync(store.universeFile, JSON.stringify(raw));
    expect(store.read().settings.storyMode).toBe(false);
    expect(svc.updateSettings({ storyMode: true }).storyMode).toBe(true);
    expect(store.read().settings.storyMode).toBe(true);
  });
});
