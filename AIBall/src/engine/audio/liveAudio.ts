import type { AudioSettings } from '../../types/settings';
import type { SoundEvent, SoundType } from '../../types/simulation';
import { soundBuffer } from './sounds';
import { eventGain, eventPan } from './mixer';
import { Rng } from '../../utils/random';

/** Browser-only live preview audio (Web Audio API). Events arrive already throttled from the simulation. */
export class LiveAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private musicBuffer: AudioBuffer | null = null;
  private musicSource: AudioBufferSourceNode | null = null;
  private musicId = '';
  private settings: AudioSettings | null = null;
  private voices = 0;

  private ensure(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext({ latencyHint: 'interactive' });
      // same character as the video mix: soft compressor + small room reverb
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -20;
      comp.knee.value = 10;
      comp.ratio.value = 2.5;
      comp.attack.value = 0.015;
      comp.release.value = 0.18;
      this.master = this.ctx.createGain();
      this.master.connect(comp);
      const verb = this.ctx.createConvolver();
      verb.buffer = roomImpulse(this.ctx);
      const wet = this.ctx.createGain();
      wet.gain.value = 0.14;
      this.master.connect(verb).connect(wet).connect(comp);
      comp.connect(this.ctx.destination);
      this.musicGain = this.ctx.createGain();
      this.musicGain.connect(this.master);
    }
    return this.ctx;
  }

  /** Must be called from a user gesture (play button) to unlock audio. */
  async resume(): Promise<void> {
    const ctx = this.ensure();
    if (ctx.state !== 'running') await ctx.resume();
  }

  async suspend(): Promise<void> {
    if (this.ctx && this.ctx.state === 'running') await this.ctx.suspend();
  }

  setSettings(a: AudioSettings): void {
    this.settings = a;
    if (this.musicGain) this.musicGain.gain.value = a.muted ? 0 : a.musicVolume * a.masterVolume;
    if (a.musicAsset !== this.musicId) void this.loadMusic(a.musicAsset);
  }

  private buffer(type: SoundType, variant: number, material: number): AudioBuffer {
    const ctx = this.ensure();
    const key = `${type}|${variant}|${material}`;
    let b = this.buffers.get(key);
    if (!b) {
      const data = soundBuffer(type, variant, ctx.sampleRate, material);
      b = ctx.createBuffer(1, data.length, ctx.sampleRate);
      b.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
      this.buffers.set(key, b);
    }
    return b;
  }

  play(events: SoundEvent[]): void {
    const a = this.settings;
    if (!a || a.muted || !this.ctx || this.ctx.state !== 'running' || !this.master) return;
    for (const ev of events) {
      const g = eventGain(ev, a);
      if (g <= 0 || this.voices > 24) continue;
      const src = this.ctx.createBufferSource();
      src.buffer = this.buffer(ev.type, ev.variant, ev.material ?? 0);
      const gain = this.ctx.createGain();
      gain.gain.value = g;
      const pan = this.ctx.createStereoPanner();
      pan.pan.value = eventPan(ev);
      src.connect(gain).connect(pan).connect(this.master);
      this.voices++;
      src.onended = () => {
        this.voices--;
        gain.disconnect();
        pan.disconnect();
      };
      src.start();
    }
  }

  private async loadMusic(id: string): Promise<void> {
    this.musicId = id;
    this.stopMusic();
    this.musicBuffer = null;
    if (!id) return;
    try {
      const ctx = this.ensure();
      const res = await fetch(`/api/assets/${encodeURIComponent(id)}`);
      if (!res.ok) return;
      const data = await res.arrayBuffer();
      const buf = await ctx.decodeAudioData(data);
      if (this.musicId === id) {
        this.musicBuffer = buf;
        this.restartMusic();
      }
    } catch {
      this.musicBuffer = null;
    }
  }

  restartMusic(): void {
    this.stopMusic();
    if (!this.ctx || !this.musicBuffer || !this.musicGain) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.musicBuffer;
    src.loop = true;
    src.connect(this.musicGain);
    src.start();
    this.musicSource = src;
  }

  private stopMusic(): void {
    if (this.musicSource) {
      try {
        this.musicSource.stop();
      } catch {
        /* already stopped */
      }
      this.musicSource.disconnect();
      this.musicSource = null;
    }
  }

  dispose(): void {
    this.stopMusic();
    void this.ctx?.close();
    this.ctx = null;
  }
}

/** Deterministic 1.2 s stereo room impulse (decaying, darkening noise). */
function roomImpulse(ctx: AudioContext): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * 1.2);
  const b = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const rng = new Rng(4242 + c);
    const d = b.getChannelData(c);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / ctx.sampleRate;
      lp += (rng.next() * 2 - 1 - lp) * (0.5 * Math.exp(-t * 2) + 0.05);
      d[i] = lp * Math.exp(-t * 4.5) * 0.5;
    }
  }
  return b;
}
