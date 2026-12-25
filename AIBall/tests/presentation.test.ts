import { describe, expect, it } from 'vitest';
import { TimeMap, slowExtra } from '../src/engine/presentation/timeMap';
import { detectClose, directPlan } from '../src/engine/presentation/director';
import { REC_DT, type Recording } from '../src/engine/presentation/recorder';
import { planPresentation, Presenter, frameCount, summarizePlan } from '../src/engine/presentation/plan';
import { presentSounds, CUE } from '../src/engine/presentation/audio';
import { cinemaPreset, resolveCinema } from '../src/engine/presentation/profiles';
import { capabilitiesOf } from '../src/engine/presentation/capabilities';
import { scoreEntertainment } from '../src/engine/presentation/score';
import { defaultTemplateSettings } from '../src/settings/defaults';
import { PHYSICS_HZ } from '../src/engine/physics/world';
import { templateDef } from '../src/templates/catalog';
import type { RecFrame, SlowWindow } from '../src/types/presentation';
import type { TemplateId, TemplateSettings } from '../src/types/settings';

// ---- helpers -----------------------------------------------------------------------------------------------

function raceSettings(seed: number, patch: (s: TemplateSettings) => void = () => {}): TemplateSettings {
  const s = defaultTemplateSettings('ball-race') as TemplateSettings;
  s.params = { ...s.params, seed } as TemplateSettings['params'];
  patch(s);
  return s;
}

/**
 * A synthetic two-racer recording: racer 0 crosses at `tw`, racer 1 at `tw + gap` (or never, moving at
 * `paceAfter` progress/s). Progress is linear in time, so pace estimates are exact.
 */
function syntheticRace(tw: number, gap: number | null, paceAfter = 0.02): Recording {
  const frames: RecFrame[] = [];
  const end = tw + 4;
  for (let k = 0; k * REC_DT <= end + 1e-9; k++) {
    const t = k * REC_DT;
    const p0 = Math.min(1, t / tw);
    const p1 = gap === null ? Math.min(0.999, Math.min(t, tw) / tw - 0.05 + Math.max(0, t - tw) * paceAfter) : Math.min(1, t / (tw + gap));
    const f0 = (p0 >= 1 ? 1 : 0) | 4;
    const f1 = (p1 >= 1 ? 1 : 0) | 4;
    frames.push({ t, c: [100, 1000 * p0, p0, f0, 200, 1000 * p1, p1, f1], order: p0 >= p1 ? [0, 1] : [1, 0], counter: 0, started: true, finish: [0, 1000, 1080, 1000] });
  }
  return {
    seconds: end,
    duration: end + 2,
    frames,
    events: [{ t: tw, type: 'winner', comps: [0], intensity: 1, importance: 10 }],
    happenings: [],
    result: { winner: 'A', finishTime: tw, summary: '' } as Recording['result'],
    competitors: [
      { name: 'A', color: '#ff0000' },
      { name: 'B', color: '#00ff00' },
    ],
    counterLabel: '',
    racerR: 16,
    width: 1080,
    height: 1920,
    startTime: 0,
  };
}

// ---- time map ----------------------------------------------------------------------------------------------

describe('TimeMap (presentation time ↔ simulation steps)', () => {
  it('is the exact identity without slow-motion windows', () => {
    const tm = new TimeMap([], 70);
    for (const p of [0, 0.5, 1 / 60, 12.345, 59.999]) {
      expect(tm.stepAt(p)).toBe(Math.floor(p * PHYSICS_HZ + 1e-6));
      expect(tm.presAt(p)).toBeCloseTo(p, 9);
    }
  });

  it('slows time inside a window, adds exactly the predicted extra time and stays monotonic', () => {
    const ws: SlowWindow[] = [{ s0: 20, s1: 21, rate: 0.33, rampIn: 0.8, rampOut: 0.4, reason: 'close-finish' }];
    const tm = new TimeMap(ws, 40);
    const extra = tm.presAt(40) - 40;
    expect(extra).toBeGreaterThan(1.5);
    expect(extra).toBeCloseTo(slowExtra(ws), 1);
    let prev = -1;
    for (let p = 0; p < 40; p += 0.05) {
      const st = tm.stepAt(p);
      expect(st).toBeGreaterThanOrEqual(prev);
      prev = st;
    }
    // inside the window one video second covers about a third of a simulation second
    expect(tm.simAt(tm.presAt(20.5) + 1) - 20.5).toBeLessThan(0.45);
    // before the window: identity
    expect(tm.presAt(10)).toBeCloseTo(10, 6);
  });
});

// ---- close finish -----------------------------------------------------------------------------------------

describe('close-finish detection', () => {
  it('detects a measured 0.3 s finish and rejects a 1.5 s one', () => {
    expect(detectClose(syntheticRace(30, 0.3), 0, 30, 1).detected).toBe(true);
    const far = detectClose(syntheticRace(30, 1.5), 0, 30, 1);
    expect(far.detected).toBe(false);
    expect(far.timeGap).toBeCloseTo(1.5, 1);
  });

  it('never calls a close finish from progress alone when progress is not linear (mazes, portals)', () => {
    // runner-up 5% behind but never crosses in the recording
    const rec = syntheticRace(30, null, 0.04);
    expect(detectClose(rec, 0, 30, 1, false).detected).toBe(false);
  });

  it('no photo-finish announcement, heartbeat or long slow motion for a decisive finish', () => {
    const cin = cinemaPreset('cinematic');
    const plan = directPlan(syntheticRace(30, 2.5), cin, capabilitiesOf('ball-race'), { endAfterResult: true, seed: 1 });
    expect(plan.closeFinish?.detected).toBe(false);
    expect(plan.announcements.some((a) => a.kind === 'finish')).toBe(false);
    expect(plan.stats.slowMotionSeconds).toBeLessThan(0.6);
    const sounds = presentSounds([], new Presenter(plan, 36));
    expect(sounds.some((e) => e.variant === CUE.heartbeat)).toBe(false);
    expect(sounds.filter((e) => e.variant === CUE.victory)).toHaveLength(1);
  });

  it('a close finish gets bounded slow motion, suspense and a victory sting synced to the crossing', () => {
    const cin = cinemaPreset('cinematic');
    const plan = directPlan(syntheticRace(30, 0.25), cin, capabilitiesOf('ball-race'), { endAfterResult: true, seed: 1 });
    expect(plan.closeFinish?.detected).toBe(true);
    expect(plan.stats.slowMotionSeconds).toBeGreaterThan(1);
    expect(plan.stats.slowMotionSeconds).toBeLessThanOrEqual(cin.slowMaxSeconds + 0.01);
    expect(plan.announcements.some((a) => a.kind === 'finish')).toBe(true);
    const pr = new Presenter(plan, 36);
    const sounds = presentSounds([], pr);
    const victory = sounds.find((e) => e.variant === CUE.victory)!;
    expect(victory.time).toBeCloseTo(pr.presAt(30) + 0.05, 3);
    expect(sounds.some((e) => e.variant === CUE.heartbeat)).toBe(true);
    // the video ends the celebration after the (slowed) result, never padded to the requested duration
    expect(plan.finalDuration).toBeCloseTo(pr.presAt(30) + cin.celebrationSeconds, 3);
  });
});

// ---- real simulations ---------------------------------------------------------------------------------------

describe('presentation plan on the real Ball Race', () => {
  it('is deterministic: same seed → same winner, events, camera, announcements', () => {
    const a = planPresentation({ template: 'ball-race', settings: raceSettings(12), aspect: '9:16', duration: 66 });
    const b = planPresentation({ template: 'ball-race', settings: raceSettings(12), aspect: '9:16', duration: 66 });
    expect(JSON.stringify(b.plan)).toBe(JSON.stringify(a.plan));
    expect(b.recording.events).toEqual(a.recording.events);
  });

  it('presentation settings never change the outcome (camera, slow motion, particles, announcements, profile)', () => {
    const base = planPresentation({ template: 'ball-race', settings: raceSettings(7), aspect: '9:16', duration: 66 }).plan;
    // race time = result − start of the action: the intro length (a presentation choice) only shifts the timeline
    const raceTime = (p: typeof base) => p.resultTime - p.stats.introSeconds;
    const variants: Array<(s: TemplateSettings) => void> = [
      (s) => (s.cinema = { ...resolveCinema(s), dynamicCamera: false }),
      (s) => (s.cinema = { ...resolveCinema(s), slowMotion: false }),
      (s) => (s.cinema = { ...resolveCinema(s), announcements: false, speedTrails: false, marble: false }),
      (s) => (s.appearance = { ...s.appearance, particles: !s.appearance.particles }),
      (s) => (s.cinema = cinemaPreset('energy')),
      (s) => (s.cinema = { ...resolveCinema(s), introSeconds: 2.6 }),
    ];
    for (const v of variants) {
      const p = planPresentation({ template: 'ball-race', settings: raceSettings(7, v), aspect: '9:16', duration: 66 }).plan;
      expect(p.winner).toEqual(base.winner);
      expect(raceTime(p)).toBeCloseTo(raceTime(base), 6);
    }
  });

  it('is independent of frame rate and resolution (one plan, frames sample the same steps)', () => {
    const { plan } = planPresentation({ template: 'ball-race', settings: raceSettings(12), aspect: '9:16', duration: 66 });
    const pr = new Presenter(plan, 66);
    // the 30 fps frames are every other 60 fps frame: same video time → same simulation step
    for (let f = 0; f < frameCount(plan, 30); f += 37) expect(pr.stepAt(f / 30)).toBe(pr.stepAt((2 * f) / 60));
    expect(frameCount(plan, 60)).toBe(Math.ceil(plan.finalDuration * 60 - 1e-6));
  });

  it('announcements come only from real events', () => {
    const { plan, recording } = planPresentation({ template: 'ball-race', settings: raceSettings(12), aspect: '9:16', duration: 66 });
    for (const a of plan.announcements) {
      if (a.text === 'NEW LEADER!') expect(recording.events.some((e) => e.type === 'lead-change' && Math.abs(e.t - a.s) < 1e-6)).toBe(true);
      if (a.kind === 'finish') expect(plan.closeFinish?.detected).toBe(true);
      // nothing announced after the result
      expect(a.s).toBeLessThanOrEqual(plan.resultTime + 0.1);
    }
    // the same headline is never flooded
    const counts = new Map<string, number>();
    for (const a of plan.announcements) counts.set(a.text, (counts.get(a.text) ?? 0) + 1);
    for (const n of counts.values()) expect(n).toBeLessThanOrEqual(3);
  });

  it('cinematic Ball Race videos land around a minute and resolve, over several seeds', () => {
    const [lo, hi] = templateDef('ball-race').durationRange;
    const dur = Math.round((lo + hi) / 2);
    const finals: number[] = [];
    for (const seed of [21, 22, 23, 24]) {
      const { plan } = planPresentation({ template: 'ball-race', settings: raceSettings(seed), aspect: '9:16', duration: dur });
      expect(plan.resultTime).toBeGreaterThan(0);
      finals.push(plan.finalDuration);
      const sum = summarizePlan(plan, dur);
      expect(sum.celebrationSeconds).toBeGreaterThan(1.4);
      expect(sum.celebrationSeconds).toBeLessThan(3.6);
    }
    for (const f of finals) {
      expect(f).toBeGreaterThan(48);
      expect(f).toBeLessThan(dur + 4);
    }
  });

  it('with end-after-result off the video is exactly the requested duration (slow motion included)', () => {
    const s = raceSettings(5, (x) => (x.cinema = { ...resolveCinema(x), slowMaxSeconds: 2 }));
    const { plan } = planPresentation({ template: 'ball-race', settings: s, aspect: '9:16', duration: 40, endAfterResult: false });
    expect(plan.finalDuration).toBeCloseTo(40, 9);
  });
});

// ---- backward compatibility ---------------------------------------------------------------------------------

describe('backward compatibility', () => {
  it('settings without a cinema block resolve to the classic presentation', () => {
    const s = defaultTemplateSettings('ball-race') as TemplateSettings;
    delete s.cinema;
    const c = resolveCinema(s);
    expect(c.profile).toBe('classic');
    expect(c.dynamicCamera).toBe(false);
    expect(c.announcements).toBe(false);
    expect(c.ballScale).toBe(1);
    expect(c.introSeconds).toBe(3);
  });

  it('a historical Ball Race (no cinema, no gauntlet, no finishPace) keeps its classic course and fixed camera', () => {
    const s = defaultTemplateSettings('ball-race') as TemplateSettings;
    delete s.cinema;
    const p = s.params as unknown as Record<string, unknown>;
    p.trackType = 'ramps';
    delete p.finishPace;
    p.seed = 99;
    const { plan } = planPresentation({ template: 'ball-race', settings: s, aspect: '9:16', duration: 60 });
    expect(plan.profile).toBe('classic');
    expect(plan.camera).toBeNull();
    expect(plan.announcements).toHaveLength(0);
    expect(plan.resultTime).toBeGreaterThan(0);
  });

  it('new defaults are cinematic for V2 templates and classic for legacy ones', () => {
    expect((defaultTemplateSettings('ball-race') as TemplateSettings).cinema?.profile).toBe('cinematic');
    expect((defaultTemplateSettings('ball-multiplier') as TemplateSettings).cinema?.profile).toBe('classic');
  });
});

// ---- entertainment score ----------------------------------------------------------------------------------

describe('entertainment score', () => {
  it('is explainable: every dimension has a value and a reason', () => {
    const { plan, recording } = planPresentation({ template: 'ball-race', settings: raceSettings(12), aspect: '9:16', duration: 66 });
    const rep = scoreEntertainment({ plan, caps: capabilitiesOf('ball-race'), cinema: resolveCinema(raceSettings(12)), duration: 66, competitors: recording.competitors.length });
    expect(rep.score).toBeGreaterThan(0);
    expect(rep.score).toBeLessThanOrEqual(100);
    for (const d of Object.keys(rep.breakdown)) expect(rep.explain[d as keyof typeof rep.explain]).toBeTruthy();
    expect(rep.hard).toHaveLength(0);
  });

  it('an unresolved video is a hard failure whatever else it scores', () => {
    const rec = syntheticRace(30, 0.3);
    rec.result = null;
    rec.events = [];
    const cin = cinemaPreset('cinematic');
    const plan = directPlan(rec, cin, capabilitiesOf('ball-race'), { endAfterResult: true, seed: 1 });
    const rep = scoreEntertainment({ plan, caps: capabilitiesOf('ball-race'), cinema: cin, duration: 36, competitors: 2 });
    expect(rep.hard.some((h) => /not resolved/.test(h))).toBe(true);
    expect(rep.breakdown.finish).toBe(0);
  });

  it('objective templates are not scored on competition', () => {
    const t: TemplateId = 'chain-reaction';
    const s = defaultTemplateSettings(t) as TemplateSettings;
    const { plan, recording } = planPresentation({ template: t, settings: s, aspect: '9:16', duration: 40 });
    const rep = scoreEntertainment({ plan, caps: capabilitiesOf(t), cinema: resolveCinema(s), duration: 40, competitors: recording.competitors.length });
    expect(rep.skipped).toContain('competition');
  });
});
