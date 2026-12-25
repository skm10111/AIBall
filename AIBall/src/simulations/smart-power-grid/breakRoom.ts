/**
 * The break in the middle of a Smart Power Grid race. The track disappears and everybody falls through empty space,
 * a wandering black hole swallows them one by one, they get a few seconds in the break room (with a countdown), and the
 * hole throws them back to exactly where they were. The race itself is frozen the whole time (see Interlude in
 * countdownIntro.ts): no obstacle, skill or book can act, and positions, power and the result do not change.
 */
import { drawCharacter } from '../power-quest/characters';
import { PreRaceScene, sceneSeconds, timeScene, type SceneLine } from '../power-quest/scene';
import type { PowerQuestSimulation } from '../power-quest/simulation';
import type { RenderAssets, SoundEvent } from '../../types/simulation';
import type { SpecLine } from '../../smart/types';
import { SFX } from '../../engine/audio/sfx';
import { BREAK_LINES_SECONDS, BREAK_OPENING, BREAK_RELEASE, BREAK_ROOM, BREAK_SUCK, SHORT_BREAK } from '../../smart/engine/breakTiming';
import { lineSounds, musicBars } from './lineSounds';

type Cast = PowerQuestSimulation['cast'];
export interface BreakBall {
  x: number;
  y: number;
  r: number;
}

/** when the hole starts to pull ball k, and how long that takes */
const pullAt = (k: number) => 0.5 + k * 0.15;
const PULL = 0.42;
/** when ball k is thrown back out (release time), and how long it flies */
const throwAt = (k: number) => 0.12 + k * 0.08;
const THROW = 0.5;

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => clamp(x) * clamp(x) * (3 - 2 * clamp(x));
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** the lines timed to fill the break: whatever is left over goes into reading time, so nobody stands in silence */
export function timeBreak(lines: readonly SpecLine[], castSize = 4, limit = BREAK_LINES_SECONDS): SceneLine[] {
  const timed = timeScene(
    lines.map((l) => ({ speaker: l.speaker < castSize ? l.speaker : -1, text: l.text, mood: l.mood, action: l.action })),
    BREAK_OPENING,
    limit,
    true,
  );
  const n = timed.length;
  if (!n) return timed;
  const extra = Math.max(0, limit - sceneSeconds(timed, true)) / n;
  return timed.map((l, i) => ({ ...l, t0: l.t0 + extra * i, typeEnd: l.typeEnd + extra * i, t1: l.t1 + extra * (i + 1) }));
}

export class BreakInterlude {
  readonly seconds: number;
  private readonly suck: number;
  private readonly room: number;
  readonly lines: SceneLine[];
  private readonly scene: PreRaceScene;
  private balls: BreakBall[] = [];

  constructor(
    private readonly cast: Cast,
    private readonly spec: readonly SpecLine[],
    private readonly W: number,
    private readonly H: number,
    private readonly hooks: {
      ready: () => boolean;
      /** where every ball is on screen at the moment the race freezes */
      begin: () => BreakBall[];
      drawRace: (ctx: CanvasRenderingContext2D, assets: RenderAssets) => void;
    },
    short = false,
  ) {
    this.suck = short ? SHORT_BREAK.suck : BREAK_SUCK;
    this.room = short ? SHORT_BREAK.room : BREAK_ROOM;
    this.seconds = this.suck + this.room + BREAK_RELEASE;
    this.lines = timeBreak(spec, cast.length, short ? SHORT_BREAK.lines : BREAK_LINES_SECONDS);
    this.scene = new PreRaceScene('waiting-room', '', this.lines, cast, W, H, { caption: false, fadeIn: false, scale: 1.15, listeners: true, fast: true });
  }

  ready(): boolean {
    return this.hooks.ready();
  }

  begin(): void {
    this.balls = this.hooks.begin();
  }

  sounds(): SoundEvent[] {
    const cue = (time: number, variant: number, intensity: number): SoundEvent => ({ type: 'cue', time, intensity, variant });
    const out: SoundEvent[] = [cue(0, 9, 0.7), cue(0.1, SFX.blackHole, 0.8)];
    this.balls.forEach((_, k) => out.push({ type: 'portal', time: ((pullAt(k) + PULL * 0.8) * this.suck) / BREAK_SUCK, intensity: 0.7, variant: 1 }));
    out.push(...lineSounds(this.lines, this.spec).map((e) => ({ ...e, time: e.time + this.suck })));
    out.push(...musicBars(0, this.suck, this.suck + this.room));
    // the last three seconds tick
    for (const left of [3, 2, 1]) out.push(cue(this.suck + this.room - left, 5 - left, 0.6));
    out.push(cue(this.suck + this.room, SFX.release, 0.9), cue(this.suck + this.room + 0.52, 5, 0.9));
    return out.sort((a, b) => a.time - b.time);
  }

  draw(ctx: CanvasRenderingContext2D, t: number, assets: RenderAssets): void {
    const room = t - this.suck;
    ctx.save();
    if (room < 0) this.drawSuck(ctx, (t * BREAK_SUCK) / this.suck, assets);
    else if (room < this.room) this.drawRoom(ctx, room, assets);
    else this.drawRelease(ctx, room - this.room, assets);
    ctx.restore();
  }

  // ---- in: free fall, then the hole --------------------------------------------------------------------------

  private drawSuck(ctx: CanvasRenderingContext2D, t: number, assets: RenderAssets): void {
    const { W, H } = this;
    this.hooks.drawRace(ctx, assets);
    this.drawSpace(ctx, t, smooth(t / 0.4));
    const hole = this.holeAt(t);
    this.drawHole(ctx, hole.x, hole.y, hole.r, t);
    const small = Math.min(W, H);
    this.balls.forEach((b, k) => {
      // free fall: everybody drifts into view, tumbling
      const f = smooth((t - 0.05) / 0.7);
      const n = this.balls.length;
      const fx = W * ((k + 0.5) / n) + Math.sin(t * 2.1 + k * 2) * small * 0.03;
      const fy = H * (0.56 + 0.13 * Math.sin(k * 2.4 + 1)) + Math.sin(t * 2.9 + k * 1.3) * small * 0.05;
      let x = lerp(b.x, fx, f);
      let y = lerp(b.y, fy, f);
      let r = lerp(b.r, small * 0.075, f);
      let spin = Math.sin(t * 3 + k * 1.9) * 0.6 * f;
      const u = clamp((t - pullAt(k)) / PULL);
      if (u >= 1) return;
      if (u > 0) {
        // a tightening spiral into the hole
        const e = u * u;
        const dx = x - hole.x;
        const dy = y - hole.y;
        const a = Math.atan2(dy, dx) + e * 4.2;
        const d = Math.hypot(dx, dy) * (1 - e);
        x = hole.x + Math.cos(a) * d;
        y = hole.y + Math.sin(a) * d;
        r *= 1 - 0.92 * e;
        spin += e * 9;
      }
      this.drawBall(ctx, k, x, y, r, spin, t);
    });
    // the hole swallows the picture
    const end = smooth((t - (BREAK_SUCK - 0.3)) / 0.28);
    if (end > 0) {
      ctx.fillStyle = '#05020c';
      ctx.beginPath();
      ctx.arc(hole.x, hole.y, hole.r * 0.6 + end * Math.hypot(W, H), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** the hole wanders in from the top corner, sweeps across and settles near the middle */
  private holeAt(t: number): { x: number; y: number; r: number } {
    const { W, H } = this;
    const u = smooth((t - 0.1) / 1.1);
    const small = Math.min(W, H);
    return { x: lerp(W * 1.2, W * 0.5, u) + Math.sin(u * Math.PI * 2) * W * 0.24, y: lerp(H * 0.12, H * 0.4, u), r: small * lerp(0.1, 0.22, u) };
  }

  // ---- the break room -----------------------------------------------------------------------------------------

  private drawRoom(ctx: CanvasRenderingContext2D, t: number, assets: RenderAssets): void {
    const { W, H } = this;
    this.scene.draw(ctx, t, assets);
    this.drawCountdown(ctx, t);
    // out of the dark, and back into it
    const dark = Math.max(1 - t / 0.12, (t - (this.room - 0.12)) / 0.12);
    if (dark > 0) {
      ctx.fillStyle = `rgba(5,2,12,${clamp(dark)})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  /** the title at the top and the seconds left on the floor, in a small black hole that waits for them (never over a bubble) */
  private drawCountdown(ctx: CanvasRenderingContext2D, t: number): void {
    const { W, H } = this;
    const land = W > H;
    const left = Math.max(1, Math.ceil(this.room - t));
    const beat = (this.room - t) % 1;
    const small = Math.min(W, H);
    const r = small * (land ? 0.075 : 0.085);
    const x = W / 2;
    const y = land ? H * 0.87 : H * 0.79;
    const urgent = left <= 3;
    this.drawHole(ctx, x, y, r * 1.05, t);
    ctx.lineCap = 'round';
    ctx.lineWidth = r * 0.14;
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath();
    ctx.arc(x, y, r * 1.2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = urgent ? '#ff5a6e' : '#ffd84d';
    ctx.beginPath();
    ctx.arc(x, y, r * 1.2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp((this.room - t) / this.room));
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.font = `900 ${Math.round(r * 1.15 * (1 + (urgent ? 0.3 : 0.12) * Math.max(0, beat - 0.75) * 4))}px Arial, sans-serif`;
    ctx.lineWidth = r * 0.16;
    ctx.strokeStyle = 'rgba(0,0,0,0.8)';
    ctx.strokeText(String(left), x, y + r * 0.04);
    ctx.fillStyle = urgent ? '#ff8b99' : '#ffffff';
    ctx.fillText(String(left), x, y + r * 0.04);
    ctx.font = `900 ${Math.round(small * 0.055)}px Arial, sans-serif`;
    ctx.lineWidth = small * 0.011;
    const ly = H * (land ? 0.05 : 0.065);
    ctx.strokeText('BREAK ROOM', x, ly);
    ctx.fillStyle = '#ffffff';
    ctx.fillText('BREAK ROOM', x, ly);
  }

  // ---- out: thrown back into the race -------------------------------------------------------------------------

  private drawRelease(ctx: CanvasRenderingContext2D, t: number, assets: RenderAssets): void {
    const { W, H } = this;
    const small = Math.min(W, H);
    // by 0.95 s only the race is left, with every ball exactly where it was
    const space = 1 - smooth((t - 0.5) / 0.45);
    this.hooks.drawRace(ctx, assets);
    if (space > 0) {
      this.drawSpace(ctx, BREAK_SUCK + t, space);
      const shrink = 1 - smooth((t - 0.4) / 0.4);
      if (shrink > 0.02) this.drawHole(ctx, W / 2, H * 0.4, small * 0.22 * shrink, t + 5);
      this.balls.forEach((b, k) => {
        const u = clamp((t - throwAt(k)) / THROW);
        if (u <= 0) return;
        const e = 1 - (1 - u) ** 3;
        // landed: the ball of the race itself is there as soon as space has gone
        this.drawBall(ctx, k, lerp(W / 2, b.x, e), lerp(H * 0.4, b.y, e), lerp(small * 0.02, b.r, e), (1 - e) * 9, t, u >= 1 ? space : 1);
      });
    }
    const go = t - 0.5;
    if (go >= 0) {
      const u = clamp(go / 0.16);
      ctx.save();
      ctx.globalAlpha = 1 - smooth((go - 0.3) / 0.2);
      ctx.translate(W / 2, H * 0.27);
      ctx.scale(1.5 - 0.5 * u, 1.5 - 0.5 * u);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.font = `900 ${Math.round(small * 0.1)}px Arial, sans-serif`;
      ctx.lineWidth = small * 0.018;
      ctx.strokeStyle = 'rgba(0,0,0,0.85)';
      ctx.strokeText('GO AGAIN!', 0, 0);
      ctx.fillStyle = '#ffd84d';
      ctx.fillText('GO AGAIN!', 0, 0);
      ctx.restore();
    }
  }

  // ---- pieces -------------------------------------------------------------------------------------------------

  private drawBall(ctx: CanvasRenderingContext2D, k: number, x: number, y: number, r: number, spin: number, t: number, alpha = 1): void {
    if (r < 1) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.rotate(spin);
    drawCharacter(ctx, this.cast[k], 0, 0, r, { body: true, t, mood: 'shock', talk: 0.6, props: true });
    ctx.restore();
  }

  /** empty space rushing upwards: the balls look like they fall */
  private drawSpace(ctx: CanvasRenderingContext2D, t: number, alpha: number): void {
    if (alpha <= 0) return;
    const { W, H } = this;
    ctx.save();
    ctx.globalAlpha = alpha;
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0b0524');
    g.addColorStop(0.5, '#1a0c45');
    g.addColorStop(1, '#06030f');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    const small = Math.min(W, H);
    for (let i = 0; i < 90; i++) {
      const near = hash(i + 0.5);
      const speed = H * (0.35 + 1.5 * near * near);
      const span = H * 1.2;
      const y = span - ((hash(i * 3.1) * span + t * speed) % span) - H * 0.1;
      const len = small * (0.006 + 0.1 * near * near);
      ctx.fillStyle = `rgba(${near > 0.6 ? '190,170,255' : '255,255,255'},${0.2 + 0.5 * near})`;
      ctx.fillRect(hash(i * 7.7) * W, y, small * (0.002 + 0.0025 * near), len);
    }
    ctx.restore();
  }

  /** a black hole: a glowing disc of light turning around nothing */
  private drawHole(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, t: number): void {
    ctx.save();
    ctx.translate(x, y);
    const glow = ctx.createRadialGradient(0, 0, r * 0.4, 0, 0, r * 2.1);
    glow.addColorStop(0, 'rgba(150,80,255,0.75)');
    glow.addColorStop(0.45, 'rgba(110,60,255,0.28)');
    glow.addColorStop(1, 'rgba(110,60,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, r * 2.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineCap = 'round';
    for (let arm = 0; arm < 7; arm++) {
      ctx.strokeStyle = ['rgba(255,196,110,0.8)', 'rgba(255,120,190,0.6)', 'rgba(150,130,255,0.7)'][arm % 3];
      ctx.lineWidth = r * (0.05 + 0.035 * (arm % 3));
      ctx.beginPath();
      for (let s = 0; s <= 16; s++) {
        const u = s / 16;
        const a = (arm / 7) * Math.PI * 2 + t * 3.4 + u * 2.3;
        const d = r * lerp(1.5, 0.72, u);
        if (s) ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d);
        else ctx.moveTo(Math.cos(a) * d, Math.sin(a) * d);
      }
      ctx.stroke();
    }
    ctx.fillStyle = '#05020c';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.76, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}
