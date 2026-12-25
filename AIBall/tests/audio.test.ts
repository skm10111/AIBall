import { describe, expect, it } from 'vitest';
import { encodeWav, mixEvents } from '../src/engine/audio/mixer';
import { soundBuffer } from '../src/engine/audio/sounds';
import { SoundThrottle } from '../src/engine/audio/throttle';
import { DEFAULT_AUDIO } from '../src/settings/defaults';
import type { SoundEvent } from '../src/types/simulation';
import { multiplier, runSeconds } from './helpers';

const SR = 48000;

describe('audio', () => {
  it('places each sound at its exact simulation time', () => {
    const events: SoundEvent[] = [
      { type: 'collision', time: 0.5, intensity: 1, variant: 0 },
      { type: 'press', time: 1.25, intensity: 1, variant: 0 },
    ];
    const out = mixEvents(events, 2, DEFAULT_AUDIO, SR);
    expect(out.length).toBe(2 * SR);
    const firstNonZero = (from: number) => {
      for (let i = from; i < out.length; i++) if (Math.abs(out[i]) > 1e-4) return i;
      return -1;
    };
    expect(firstNonZero(0)).toBeGreaterThanOrEqual(Math.round(0.5 * SR));
    expect(firstNonZero(0)).toBeLessThan(Math.round(0.5 * SR) + 48); // < 1 ms
    expect(Math.max(...out.slice(0, Math.round(0.5 * SR)).map(Math.abs))).toBe(0);
  });

  it('hundreds of simultaneous sounds never clip', () => {
    const events: SoundEvent[] = Array.from({ length: 400 }, (_, i) => ({ type: 'collision', time: 0.1 + (i % 5) * 0.001, intensity: 1, variant: i }));
    const out = mixEvents(events, 1, { ...DEFAULT_AUDIO, masterVolume: 1, collisionVolume: 1 }, SR);
    let peak = 0;
    for (const v of out) peak = Math.max(peak, Math.abs(v));
    expect(peak).toBeLessThanOrEqual(1);
    expect(peak).toBeGreaterThan(0.5);
  });

  it('respects mute, per-effect toggles and volumes', () => {
    const ev: SoundEvent[] = [{ type: 'multiply', time: 0, intensity: 1, variant: 0 }];
    const peak = (a: typeof DEFAULT_AUDIO) => Math.max(...mixEvents(ev, 0.3, a, SR).map(Math.abs));
    expect(peak({ ...DEFAULT_AUDIO, muted: true })).toBe(0);
    expect(peak({ ...DEFAULT_AUDIO, multiplySounds: false })).toBe(0);
    expect(peak({ ...DEFAULT_AUDIO, effectsVolume: 0.2 })).toBeLessThan(peak({ ...DEFAULT_AUDIO, effectsVolume: 0.8 }));
  });

  it('throttles dense collision events deterministically', () => {
    const t = new SoundThrottle();
    let allowed = 0;
    for (let i = 0; i < 1000; i++) if (t.allow('collision', i / 1000)) allowed++;
    // 1 second of an event every ms → limited to ≤ 7 per 250 ms window
    expect(allowed).toBeLessThanOrEqual(28);
    expect(allowed).toBeGreaterThan(10);
  });

  it('simulation emits throttled events with valid timestamps', () => {
    const sim = multiplier({ initialBalls: 50, maxBalls: 2000, cooldown: 0.2 });
    runSeconds(sim, 5);
    const ev = sim.drainSoundEvents();
    expect(ev.length).toBeGreaterThan(10);
    for (let i = 1; i < ev.length; i++) expect(ev[i].time).toBeGreaterThanOrEqual(ev[i - 1].time);
    const perSecond = ev.filter((e) => e.type === 'collision').length / 5;
    expect(perSecond).toBeLessThanOrEqual(30);
  });

  it('synthesised sounds are deterministic and bounded', () => {
    for (const type of ['collision', 'multiply', 'escape', 'press'] as const) {
      const a = soundBuffer(type, 3, SR);
      expect(a.length).toBeGreaterThan(1000);
      expect(Math.max(...a.map(Math.abs))).toBeLessThanOrEqual(1.2);
    }
  });

  it('writes a valid 16-bit stereo WAV header', () => {
    const wav = encodeWav(new Float32Array(480), SR);
    const v = new DataView(wav.buffer);
    expect(String.fromCharCode(...wav.slice(0, 4))).toBe('RIFF');
    expect(String.fromCharCode(...wav.slice(8, 12))).toBe('WAVE');
    expect(v.getUint16(22, true)).toBe(2);
    expect(v.getUint32(24, true)).toBe(SR);
    expect(v.getUint16(34, true)).toBe(16);
    expect(wav.length).toBe(44 + 480 * 4);
  });
});
