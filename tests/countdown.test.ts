import { describe, expect, it } from 'vitest';
import { createSimulation } from '../src/simulations/registry';
import { defaultTemplateSettings } from '../src/settings/defaults';
import { CountdownIntro, COUNTDOWN_SECONDS } from '../src/engine/core/countdownIntro';
import { PHYSICS_HZ } from '../src/engine/physics/world';
import { cinemaPreset } from '../src/engine/presentation/profiles';
import type { TemplateSettings } from '../src/types/settings';

/** the original (classic) presentation: 3 s countdown, full HUD rows, banners drawn by the template */
function classic(t: 'ball-race'): TemplateSettings {
  return { ...(defaultTemplateSettings(t) as TemplateSettings), cinema: cinemaPreset('classic') };
}

describe('pick-one countdown before competitions', () => {
  it('wraps competition templates only when enabled and long enough', () => {
    const s = defaultTemplateSettings('ball-race');
    expect(s.overlay.countdown).toBe(true);
    expect(createSimulation('ball-race', s, '9:16', 40)).toBeInstanceOf(CountdownIntro);
    expect(createSimulation('ball-race', { ...s, overlay: { ...s.overlay, countdown: false } }, '9:16', 40)).not.toBeInstanceOf(CountdownIntro);
    expect(createSimulation('ball-race', { ...s, overlay: { ...s.overlay, countdown: undefined } }, '9:16', 40)).not.toBeInstanceOf(CountdownIntro);
    expect(createSimulation('ball-race', s, '9:16', 12)).not.toBeInstanceOf(CountdownIntro);
    // no competitors → no countdown
    expect(createSimulation('drop-merge', defaultTemplateSettings('drop-merge'), '9:16', 40)).not.toBeInstanceOf(CountdownIntro);
    expect(createSimulation('ball-multiplier', defaultTemplateSettings('ball-multiplier'), '9:16', 40)).not.toBeInstanceOf(CountdownIntro);
  });

  it('shows every competitor and counts 3 → 1, frozen, then GO and the race (classic)', () => {
    const s = classic('ball-race');
    const sim = createSimulation('ball-race', s, '9:16', 40) as CountdownIntro;
    const seen: number[] = [];
    const sounds: number[] = [];
    const variants: number[] = [];
    for (let i = 0; i < COUNTDOWN_SECONDS * PHYSICS_HZ; i++) {
      const h = sim.hud()!;
      expect(h.pick).toBeTruthy();
      expect(h.rows).toBeUndefined();
      expect(h.pick!.options.length).toBeGreaterThanOrEqual(2);
      if (!seen.includes(h.pick!.count)) seen.push(h.pick!.count);
      sim.step();
      for (const e of sim.drainSoundEvents()) {
        sounds.push(e.time);
        variants.push(e.variant ?? -1);
      }
    }
    expect(COUNTDOWN_SECONDS).toBe(3); // short: viewers decide within the first seconds
    expect(seen).toEqual([3, 2, 1]);
    expect(sim.inner.stepIndex).toBe(0); // frozen during the countdown
    expect(sounds.length).toBe(4); // a beep per number + GO
    expect(variants).toEqual([2, 3, 4, 5]); // rising ticks, then the GO cue
    expect(sim.hud()!.pick!.count).toBe(0); // GO!
    sim.step();
    expect(sim.inner.stepIndex).toBe(1);
    expect(sim.time).toBeCloseTo(COUNTDOWN_SECONDS + 1 / PHYSICS_HZ);
  });

  it('reports video times: the competition still finishes before the end of the video (classic)', () => {
    const s = classic('ball-race');
    const dur = 40;
    const sim = createSimulation('ball-race', s, '9:16', dur) as CountdownIntro;
    sim.advanceToStep(dur * PHYSICS_HZ);
    const r = sim.result()!;
    expect(r).toBeTruthy();
    expect(r.finishTime).toBeGreaterThan(COUNTDOWN_SECONDS);
    expect(r.finishTime).toBeLessThanOrEqual(dur - 3.5 + 0.6);
    expect(sim.metrics().startTime).toBe(COUNTDOWN_SECONDS);
  });

  it('races carry a live progress tracker once they run', () => {
    const s = defaultTemplateSettings('ball-race');
    const sim = createSimulation('ball-race', s, '9:16', 40) as CountdownIntro;
    sim.advanceToStep((COUNTDOWN_SECONDS + 4) * PHYSICS_HZ);
    const track = sim.hud()!.track!;
    expect(track.length).toBe(sim.hud()!.rows!.length);
    expect(track.some((t) => t.progress > 0)).toBe(true);
    for (const t of track) expect(t.progress).toBeGreaterThanOrEqual(0);
    // templates that are not races don't get one
    const plinko = createSimulation('plinko', defaultTemplateSettings('plinko'), '9:16', 40);
    plinko.advanceToStep(10 * PHYSICS_HZ);
    expect(plinko.hud?.()?.track).toBeUndefined();
  });

  it('announces the final stretch of a linear race once (classic: a template banner)', () => {
    const s = classic('ball-race');
    const sim = createSimulation('ball-race', { ...s, params: { ...s.params, trackType: 'zigzag' } as TemplateSettings['params'] }, '9:16', 60) as CountdownIntro;
    let shown = 0;
    let was = false;
    for (let i = 0; i < 60 * PHYSICS_HZ && !sim.finished; i += 12) {
      sim.advanceToStep(i);
      const on = sim.hud()?.banner?.text === 'FINAL STRETCH!';
      if (on && !was) shown++;
      was = on;
    }
    expect(shown).toBe(1);
  });

  it('cinematic: a shorter intro (3 → 1 over introSeconds), then the race', () => {
    const s = defaultTemplateSettings('ball-race') as TemplateSettings;
    expect(s.cinema?.profile).toBe('cinematic');
    const intro = s.cinema!.introSeconds;
    expect(intro).toBeLessThan(COUNTDOWN_SECONDS);
    const sim = createSimulation('ball-race', s, '9:16', 66) as CountdownIntro;
    const seen: number[] = [];
    const steps = Math.round(intro * PHYSICS_HZ);
    for (let i = 0; i < steps; i++) {
      const c = sim.hud()!.pick!.count;
      if (!seen.includes(c)) seen.push(c);
      sim.step();
    }
    expect(seen).toEqual([3, 2, 1]);
    expect(sim.inner.stepIndex).toBe(0);
    sim.advanceToStep(steps + 10 * PHYSICS_HZ);
    expect(sim.inner.stepIndex).toBeGreaterThan(0);
    expect(sim.metrics().startTime).toBeCloseTo(intro, 6);
  });

  it('cinematic: the final stretch is an entertainment event (shown by the director), reported once', () => {
    const s = defaultTemplateSettings('ball-race') as TemplateSettings;
    const sim = createSimulation('ball-race', { ...s, params: { ...s.params, trackType: 'zigzag' } as TemplateSettings['params'] }, '9:16', 66) as CountdownIntro;
    let stretch = 0;
    let banner = 0;
    for (let i = 0; i < 66 * PHYSICS_HZ && !sim.finished; i += 12) {
      sim.advanceToStep(i);
      for (const e of sim.drainEntEvents()) if (e.type === 'final-stretch') stretch++;
      if (sim.hud()?.banner?.text === 'FINAL STRETCH!') banner++;
    }
    expect(stretch).toBe(1);
    expect(banner).toBe(0); // announcements replace the template banner
  });
});
