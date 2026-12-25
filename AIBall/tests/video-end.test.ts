import { describe, expect, it } from 'vitest';
import { createSimulation } from '../src/simulations/registry';
import { defaultTemplateSettings, DEFAULT_EXPORT } from '../src/settings/defaults';
import { END_HOLD, videoLength } from '../src/engine/core/videoEnd';
import { FrameSource } from '../server/rendering/frameSource';

describe('video ends after the winner', () => {
  it('cuts the video END_HOLD seconds after the result, frame-aligned', () => {
    const s = defaultTemplateSettings('ball-race');
    const dur = 40;
    const probe = createSimulation('ball-race', s, '9:16', dur);
    const len = videoLength(probe, dur, 60, true);
    const finish = probe.result!()!.finishTime;
    expect(len).toBeLessThan(dur);
    expect(len).toBeGreaterThanOrEqual(finish + END_HOLD - 1e-9);
    expect(len).toBeLessThan(finish + END_HOLD + 1 / 60 + 1e-9);
    expect(Math.abs(len * 60 - Math.round(len * 60))).toBeLessThan(1e-6);
  });

  it('keeps the full duration when switched off or when there is no result', () => {
    const s = defaultTemplateSettings('ball-race');
    expect(videoLength(createSimulation('ball-race', s, '9:16', 40), 40, 60, false)).toBe(40);
    const legacy = defaultTemplateSettings('ball-multiplier');
    expect(videoLength(createSimulation('ball-multiplier', legacy, '9:16', 8), 8, 30, true)).toBe(8);
  });

  it('the frame source writes only the cut while simulating with the full duration', () => {
    const s = defaultTemplateSettings('ball-race');
    const ex = { ...DEFAULT_EXPORT, duration: 40, fps: 30 as const, resolution: 720 as const };
    // with "end after the result" off the video is exactly the requested duration
    const full = new FrameSource({ template: 'ball-race', settings: s, export: { ...ex, endAfterResult: false } });
    const cut = new FrameSource({ template: 'ball-race', settings: s, export: { ...ex, endAfterResult: false }, cut: 31.5 });
    expect(full.totalFrames).toBe(1200);
    expect(cut.totalFrames).toBe(945);
    expect(cut.duration).toBeCloseTo(31.5);
    // same simulation (pacing uses the full duration): identical result
    full.advanceTo(945);
    cut.advanceTo(945);
    expect(cut.sim.result?.()?.finishTime).toBe(full.sim.result?.()?.finishTime);
  });
});
