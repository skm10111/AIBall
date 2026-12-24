/**
 * Power Quest Arena: the pre-race scene. A few lines typed by the user play out before the pick-one countdown,
 * in an office, a waiting room or at the starting line. Like a conversation on film, only the character who is
 * talking is on screen: they step into the shot, their line types out in a speech bubble with a typewriter
 * keystroke per letter, and the shot changes when someone else talks. A line without a known speaker types onto a
 * message note. Typing sounds exist only here, never in the race.
 *
 * The location is painted once in detail, then blurred (depth of field) and graded, with a slow camera push-in.
 *
 * Script format, one line per entry: `Rex: You are all going down.` (a name or a colour: `Red: ...`).
 */
import type { RenderAssets, SoundEvent, Surface } from '../../types/simulation';
import { drawCharacter, type Character, type Mood } from './characters';

export type SceneLocation = 'none' | 'office' | 'waiting-room' | 'starting-line';

export const SCENE_TITLE: Record<Exclude<SceneLocation, 'none'>, string> = {
  office: 'THE OFFICE',
  'waiting-room': 'WAITING ROOM',
  'starting-line': 'STARTING LINE',
};

/** longest scene (the race may allow less: see the simulation); lines that do not fit are left out */
export const SCENE_MAX_SECONDS = 60;
export const SCENE_MAX_LINES = 20;
const LINE_MAX_CHARS = 90;
/** typing speed (characters / s) */
const CPS = 30;
const OPENING = 1.0;
const CLOSING = 0.45;
/** extra pause when the speaker changes (one steps out, the next steps in) */
const CUT = 0.25;
/** fast scenes (Smart Power Grid): the reply comes at once, no dead air between lines */
const FAST_CUT = 0.1;
const FAST_CLOSING = 0.15;
/** a character steps in / out of the shot over this long */
const STEP = 0.28;

/** a small body movement while a line is said */
export type SceneAction = 'none' | 'bounce' | 'shake' | 'droop' | 'lean';

export interface SceneLine {
  /** cast index of the speaker, −1 for a message note */
  speaker: number;
  text: string;
  /** face for the line (default: guessed from the text) */
  mood?: Mood;
  action?: SceneAction;
  t0: number;
  typeEnd: number;
  t1: number;
}

/** Parses the script against the characters in the race. Lines for a character who is not racing are skipped. */
export function parseScene(script: string, cast: readonly Character[], maxSeconds = SCENE_MAX_SECONDS): SceneLine[] {
  const items: Array<{ speaker: number; text: string }> = [];
  for (const raw of (script ?? '').split(/\r?\n/)) {
    if (items.length >= SCENE_MAX_LINES) break;
    const line = raw.trim();
    if (!line) continue;
    let speaker = -1;
    let text = line;
    const m = /^([^:]{1,20}):\s*(.+)$/.exec(line);
    if (m) {
      const who = m[1].trim().toLowerCase();
      const idx = cast.findIndex((c) => c.name.toLowerCase() === who || c.colorName.toLowerCase() === who);
      if (idx >= 0) {
        speaker = idx;
        text = m[2].trim();
      } else if (['note', 'narrator', 'message', 'sign'].includes(who)) text = m[2].trim();
      else continue; // a character who is not in this race
    }
    text = text.slice(0, LINE_MAX_CHARS);
    if (!text) continue;
    items.push({ speaker, text });
  }
  return timeScene(items, OPENING, maxSeconds);
}

/** seconds a line takes on screen: typed at CPS characters / s, then held a moment to read */
export function sceneLineSeconds(text: string, fast = false): { type: number; hold: number } {
  // fast (Smart Power Grid): readable almost at once (0.2–0.45 s), then held long enough to read comfortably
  if (fast) return { type: Math.min(0.45, Math.max(0.2, text.length / 110)), hold: Math.min(2.4, 0.75 + text.length * 0.03) };
  return { type: Math.max(0.45, text.length / CPS), hold: Math.min(2.2, 0.85 + text.length * 0.022) };
}

/**
 * Times scene lines one after another (a short cut when the speaker changes). Lines that would end after
 * `maxSeconds` are left out.
 */
export function timeScene(
  items: ReadonlyArray<{ speaker: number; text: string; mood?: Mood; action?: SceneAction }>,
  opening = OPENING,
  maxSeconds = SCENE_MAX_SECONDS,
  fast = false,
): SceneLine[] {
  const out: SceneLine[] = [];
  let t = opening;
  for (const it of items) {
    if (out.length >= SCENE_MAX_LINES) break;
    const text = it.text.slice(0, LINE_MAX_CHARS);
    if (!text) continue;
    const prev = out[out.length - 1];
    const start = prev && prev.speaker !== it.speaker ? t + (fast ? FAST_CUT : CUT) : t;
    const { type, hold } = sceneLineSeconds(text, fast);
    const next: SceneLine = { speaker: it.speaker, text, t0: start, typeEnd: start + type, t1: start + type + hold };
    if (it.mood) next.mood = it.mood;
    if (it.action && it.action !== 'none') next.action = it.action;
    if (next.t1 + (fast ? FAST_CLOSING : CLOSING) > Math.min(maxSeconds, SCENE_MAX_SECONDS)) break;
    out.push(next);
    t = next.t1 + (fast ? 0.02 : 0.12);
  }
  return out;
}

/** a closing card with a question for the viewer (e.g. "Can Carlos win it for Abuela?") */
export interface SceneHook {
  text: string;
  /** the character it is about (−1: none) */
  speaker: number;
  mood?: Mood;
}

export interface SceneOptions {
  /** the location caption at the start (default true) */
  caption?: boolean;
  /** fade in from black, the first speaker steps in (default true); false: a character is on screen from frame one */
  fadeIn?: boolean;
  hook?: SceneHook | null;
  /** the lines were timed with `fast` (see timeScene) */
  fast?: boolean;
  /** character size factor (default 1) */
  scale?: number;
  /** the conversation partner stays in the shot, reacting silently (default false: the speaker alone) */
  listeners?: boolean;
  /** a small tag at the top, e.g. "POWER QUEST • EP 001" */
  badge?: string;
}

/** seconds the hook card stays up */
export const HOOK_SECONDS = 1.9;

/** Length of the scene in seconds (0 = no scene). */
export function sceneSeconds(lines: readonly SceneLine[], fast = false): number {
  return lines.length ? lines[lines.length - 1].t1 + (fast ? FAST_CLOSING : CLOSING) : 0;
}

/**
 * The scene, drawn in design pixels over the whole frame. Implements the countdown wrapper's prelude: it plays
 * before the pick-one countdown and the wrapped race stays frozen until it ends.
 */
export class PreRaceScene {
  readonly seconds: number;
  /** painted location (sharp) and its blurred, graded version; built on first draw */
  private plate: Surface | null = null;

  constructor(
    private readonly location: Exclude<SceneLocation, 'none'>,
    private readonly title: string,
    readonly lines: readonly SceneLine[],
    private readonly cast: readonly Character[],
    private readonly W: number,
    private readonly H: number,
    private readonly opts: SceneOptions = {},
  ) {
    this.cut = opts.fast ? FAST_CUT : CUT;
    this.linesEnd = sceneSeconds(lines, opts.fast);
    this.seconds = this.linesEnd + (opts.hook?.text ? HOOK_SECONDS : 0);
  }

  /** when the last line is over (the hook card follows, if any) */
  readonly linesEnd: number;
  /** pause when the speaker changes */
  private readonly cut: number;

  sounds(): SoundEvent[] {
    const out: SoundEvent[] = [];
    for (const l of this.lines) {
      const n = l.text.length;
      // one keystroke per character (none for spaces), slightly uneven like real typing
      for (let i = 0; i < n; i++) {
        if (l.text[i] === ' ') continue;
        out.push({ type: 'type', time: l.t0 + ((l.typeEnd - l.t0) * i) / n, intensity: 0.8 + 0.08 * ((i * 7) % 3), variant: (i * 5 + l.speaker + 4) % 4 });
      }
    }
    if (this.opts.hook?.text) out.push({ type: 'cue', time: this.linesEnd + 0.05, intensity: 0.8, variant: 5 });
    return out;
  }

  /** the line on screen at t (including the short gap after it), and its index */
  private lineAt(t: number): { l: SceneLine | null; k: number } {
    for (let k = 0; k < this.lines.length; k++) {
      const l = this.lines[k];
      const next = this.lines[k + 1];
      const until = next ? next.t0 : this.linesEnd;
      // with fadeIn off the first speaker is on screen from the very first frame
      const from = k === 0 ? (this.opts.fadeIn === false ? -1 : l.t0) : l.t0 - this.cut;
      if (t >= from && t < until) return { l, k };
    }
    return { l: null, k: -1 };
  }

  draw(ctx: CanvasRenderingContext2D, t: number, assets?: RenderAssets): void {
    const { W, H } = this;
    const land = W > H;
    const { l: cur, k } = this.lineAt(t);
    ctx.save();
    // ---- the location: a blurred plate with a slow push-in; the framing shifts with the speaker (shot / reverse shot)
    const side = cur && cur.speaker >= 0 ? (cur.speaker % 2 ? 1 : -1) : 0;
    const shotStart = cur ? cur.t0 - this.cut : 0;
    const shotAge = Math.max(0, t - shotStart);
    const prevSide = k > 0 && this.lines[k - 1].speaker >= 0 ? (this.lines[k - 1].speaker % 2 ? 1 : -1) : 0;
    const blend = easeInOut(Math.min(1, shotAge / 0.45));
    const panX = (prevSide + (side - prevSide) * blend) * W * 0.035;
    const zoom = 1.1 + Math.min(0.06, t * 0.004);
    const plate = this.getPlate(assets);
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.scale(zoom, zoom);
    ctx.translate(-W / 2 - panX, -H / 2);
    if (plate) ctx.drawImage(plate.canvas, 0, 0, W, H);
    else this.paint(ctx);
    ctx.restore();
    this.drawAmbient(ctx, t);
    this.grade(ctx);

    // ---- the listener: the other side of the conversation, reacting silently on the same floor
    if (this.opts.listeners && cur && cur.speaker >= 0) {
      const partner = this.partnerOf(k);
      if (partner >= 0) {
        const pr = (land ? H * 0.2 : W * 0.23) * 0.62;
        const px = W / 2 - side * (land ? W * 0.3 : W * 0.29);
        const baseY = H * (land ? 0.74 : 0.7);
        const enterU = Math.min(1, Math.max(0, t + 1) / 0.3);
        const nod = Math.sin(t * 3.2) * pr * 0.02;
        const mood: Mood = reactTo(cur.mood ?? moodOf(cur.text, this.cast[cur.speaker].mood));
        ctx.save();
        ctx.globalAlpha = 0.9 * enterU;
        const sg = ctx.createRadialGradient(px, baseY, 0, px, baseY, pr);
        sg.addColorStop(0, 'rgba(0,0,0,0.45)');
        sg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = sg;
        ctx.save();
        ctx.translate(px, baseY);
        ctx.scale(1, 0.2);
        ctx.beginPath();
        ctx.arc(0, 0, pr, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        drawCharacter(ctx, this.cast[partner], px, baseY - pr + nod, pr, { body: true, t, mood, lookX: side * 0.8, props: true });
        ctx.restore();
      }
    }

    // ---- the speaker, alone in the shot
    if (cur && cur.speaker >= 0) {
      const ch = this.cast[cur.speaker];
      const prev = this.lines[k - 1];
      const next = this.lines[k + 1];
      const enters = !prev || prev.speaker !== cur.speaker;
      const leaves = !next || next.speaker !== cur.speaker;
      const instant = k === 0 && this.opts.fadeIn === false;
      const inU = enters && !instant ? Math.min(1, (t - (cur.t0 - this.cut)) / STEP) : 1;
      const outStart = next ? next.t0 - this.cut : this.linesEnd - 0.2;
      const outU = leaves ? Math.max(0, Math.min(1, (t - outStart) / STEP)) : 0;
      const vis = easeOut(Math.max(0, inU)) * (1 - easeIn(outU));
      const r = (land ? H * 0.2 : W * 0.23) * (this.opts.scale ?? 1);
      const cx = W / 2 + side * (land ? W * 0.14 : this.opts.listeners ? W * 0.17 : W * 0.05);
      const baseY = H * (land ? 0.74 : 0.7);
      const breathe = Math.sin(t * 2.4) * r * 0.015;
      const typing = t >= cur.t0 && t < cur.typeEnd;
      const act = cur.action ?? 'none';
      const lineAge = t - cur.t0;
      let hop = typing ? -Math.abs(Math.sin(t * 9)) * r * 0.025 : 0;
      let shakeX = 0;
      if (act === 'bounce') hop -= Math.abs(Math.sin(lineAge * 7)) * r * 0.09 * Math.max(0, 1 - lineAge / 2.2);
      else if (act === 'shake') shakeX = Math.sin(lineAge * 38) * r * 0.035 * Math.max(0, 1 - lineAge / 1.2);
      else if (act === 'droop') hop += Math.min(1, lineAge / 0.6) * r * 0.06;
      else if (act === 'lean') shakeX = side * -Math.min(1, lineAge / 0.5) * r * 0.08;
      const cy = baseY - r + breathe + hop + (1 - vis) * r * 2.6;
      // contact shadow on the floor
      ctx.globalAlpha = vis;
      const sg = ctx.createRadialGradient(cx, baseY + r * 0.06, 0, cx, baseY + r * 0.06, r * 1.1);
      sg.addColorStop(0, 'rgba(0,0,0,0.5)');
      sg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = sg;
      ctx.save();
      ctx.translate(cx, baseY + r * 0.06);
      ctx.scale(1, 0.2);
      ctx.translate(-cx, -(baseY + r * 0.06));
      ctx.beginPath();
      ctx.arc(cx, baseY + r * 0.06, r * 1.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.globalAlpha = 1;
      if (vis > 0.01) {
        const talk = typing ? 0.3 + 0.45 * Math.abs(Math.sin(t * 21)) : 0;
        const mood: Mood = cur.mood ?? moodOf(cur.text, ch.mood);
        ctx.save();
        ctx.globalAlpha = Math.min(1, vis * 1.4);
        drawCharacter(ctx, ch, cx + shakeX, cy, r, { body: true, t, talk, mood, lookX: -side * 0.5, props: true });
        // soft key light from above
        const kl = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.6, r * 0.1, cx, cy, r * 1.05);
        kl.addColorStop(0, 'rgba(255,248,230,0.16)');
        kl.addColorStop(1, 'rgba(255,248,230,0)');
        ctx.fillStyle = kl;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      // the line, typed into a bubble once the character is in place
      if (t >= cur.t0 && vis > 0.6) {
        const shown = typed(cur, t);
        const caret = t < cur.typeEnd || Math.floor(t * 2.5) % 2 === 0;
        const fade = leaves ? 1 - Math.max(0, Math.min(1, (t - outStart) / 0.15)) : 1;
        // portrait: above the head; landscape (no room above): beside the face, on the open side of the frame
        if (land) this.drawBubble(ctx, cur, shown, caret, cx - side * r * 1.05, cy - r * 0.25, t - cur.t0, fade, side, true);
        else this.drawBubble(ctx, cur, shown, caret, cx, cy - r * 1.75, t - cur.t0, fade, side);
      }
    } else if (cur) {
      const shown = typed(cur, t);
      const caret = t < cur.typeEnd || Math.floor(t * 2.5) % 2 === 0;
      const next = this.lines[k + 1];
      const end = next ? next.t0 - this.cut : this.linesEnd - 0.2;
      const fade = Math.max(0, Math.min(1, (end - t) / 0.18)) * Math.min(1, Math.max(0, (t - cur.t0 + 0.2) / 0.2));
      this.drawNote(ctx, cur.text, shown, caret, t - cur.t0, fade);
    }

    // ---- the closing question
    if (this.opts.hook?.text && t >= this.linesEnd - 0.05) this.drawHook(ctx, this.opts.hook, t - this.linesEnd);

    // ---- establishing caption, only at the start
    const ca = this.opts.caption === false ? 0 : Math.min(1, t / 0.3) * Math.max(0, Math.min(1, (2.6 - t) / 0.4));
    if (ca > 0) {
      ctx.globalAlpha = ca;
      const fs = Math.round(Math.min(W, H) * 0.032);
      ctx.font = `800 ${fs}px Arial, sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const x = land ? W * 0.06 : W * 0.08;
      const y = land ? H * 0.1 : H * 0.12;
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.fillRect(x, y - fs * 0.75, fs * 0.16, fs * 1.5);
      ctx.shadowColor = 'rgba(0,0,0,0.6)';
      ctx.shadowBlur = fs * 0.4;
      ctx.fillText(this.title, x + fs * 0.6, y + 1);
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 1;
    }
    // ---- the episode tag (stays during the whole opening, inside the safe area)
    if (this.opts.badge) {
      const fs = Math.round(Math.min(W, H) * 0.03);
      ctx.font = `800 ${fs}px Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const bw = ctx.measureText(this.opts.badge).width + fs * 1.6;
      const by = land ? H * 0.07 : H * 0.065;
      ctx.fillStyle = 'rgba(10,6,24,0.72)';
      ctx.beginPath();
      ctx.roundRect(W / 2 - bw / 2, by - fs * 0.85, bw, fs * 1.7, fs * 0.85);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,216,77,0.85)';
      ctx.lineWidth = Math.max(2, fs * 0.08);
      ctx.stroke();
      ctx.fillStyle = '#ffd84d';
      ctx.fillText(this.opts.badge, W / 2, by + 1);
    }
    // ---- fade from black at the start and to black into the race
    const fadeIn = this.opts.fadeIn === false ? 0 : 1 - Math.min(1, t / 0.35);
    const fadeOut = Math.max(0, Math.min(1, (t - (this.seconds - 0.35)) / 0.35));
    const f = Math.max(fadeIn, fadeOut);
    if (f > 0) {
      ctx.globalAlpha = f;
      ctx.fillStyle = '#05030c';
      ctx.fillRect(0, 0, W, H);
    }
    ctx.restore();
  }

  /** who the speaker of line k talks with: the nearest other speaker before it, else after it (−1: nobody) */
  private partnerOf(k: number): number {
    const me = this.lines[k].speaker;
    for (let d = 1; d < this.lines.length; d++) {
      const a = this.lines[k - d];
      if (a && a.speaker >= 0 && a.speaker !== me) return a.speaker;
      const b = this.lines[k + d];
      if (b && b.speaker >= 0 && b.speaker !== me) return b.speaker;
    }
    return -1;
  }

  /** the hook card: the character it is about, and the question in large type */
  private drawHook(ctx: CanvasRenderingContext2D, hook: SceneHook, age: number): void {
    const { W, H } = this;
    const land = W > H;
    const k = easeOutBack(Math.min(1, Math.max(0, age) / 0.35));
    const a = Math.min(1, Math.max(0, age + 0.05) / 0.2);
    ctx.save();
    ctx.globalAlpha = a * 0.55;
    ctx.fillStyle = '#05030c';
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = a;
    const ch = hook.speaker >= 0 ? this.cast[hook.speaker] : null;
    const r = land ? H * 0.13 : W * 0.14;
    const cy = land ? H * 0.3 : H * 0.34;
    if (ch) {
      ctx.save();
      ctx.translate(W / 2, cy);
      ctx.scale(k, k);
      drawCharacter(ctx, ch, 0, 0, r, { body: true, t: age, mood: hook.mood ?? 'normal', props: true });
      ctx.restore();
    }
    const fs = Math.round(Math.min(W, H) * (land ? 0.07 : 0.068));
    ctx.font = `900 ${fs}px Arial, sans-serif`;
    const lines = this.wrap(ctx, hook.text.toUpperCase(), W * (land ? 0.7 : 0.86));
    const y0 = (ch ? cy + r + fs * 1.1 : H * 0.42) - 4;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    lines.forEach((ln, i) => {
      const y = y0 + i * fs * 1.15;
      ctx.lineWidth = fs * 0.16;
      ctx.strokeStyle = 'rgba(0,0,0,0.85)';
      ctx.strokeText(ln, W / 2, y);
      ctx.fillStyle = i === lines.length - 1 && ch ? ch.color : '#ffffff';
      ctx.fillText(ln, W / 2, y);
    });
    ctx.restore();
  }

  // ---- text ------------------------------------------------------------------------------------------------------
  private wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
    const words = text.split(' ');
    const out: string[] = [];
    let cur = '';
    for (const w of words) {
      const next = cur ? `${cur} ${w}` : w;
      if (ctx.measureText(next).width > maxW && cur) {
        out.push(cur);
        cur = w;
      } else cur = next;
    }
    if (cur) out.push(cur);
    return out;
  }

  /** speech bubble above the speaker: sized by the full line, the text types into it */
  private drawBubble(
    ctx: CanvasRenderingContext2D,
    l: SceneLine,
    shown: string,
    caret: boolean,
    sx: number,
    tipY: number,
    age: number,
    fade: number,
    side: number,
    beside = false,
  ): void {
    const { W, H } = this;
    const ch = this.cast[l.speaker];
    const fs = Math.round(Math.min(W, H) * 0.048);
    ctx.font = `bold ${fs}px Arial, sans-serif`;
    const maxW = Math.min(W * 0.8, fs * 16);
    const full = this.wrap(ctx, l.text, maxW);
    const lines = this.wrap(ctx, shown, maxW);
    const lh = fs * 1.28;
    const bw = Math.max(fs * 4, ...full.map((s) => ctx.measureText(s).width)) + fs * 1.8;
    const bh = full.length * lh + fs * 1.3;
    // the bubble leans to the open side of the frame
    const cx = beside
      ? Math.max(bw / 2 + W * 0.03, Math.min(W - bw / 2 - W * 0.03, sx - side * (bw / 2 + fs * 1.2)))
      : Math.max(bw / 2 + W * 0.04, Math.min(W - bw / 2 - W * 0.04, sx - side * bw * 0.18));
    const by = beside ? Math.max(H * 0.04, tipY - fs * 1.4 - bh) : Math.max(H * 0.04, tipY - fs * 0.9 - bh);
    const k = easeOutBack(Math.min(1, age / 0.22));
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.translate(sx, tipY);
    ctx.scale(k, k);
    ctx.translate(-sx, -tipY);
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = fs * 0.6;
    ctx.shadowOffsetY = fs * 0.15;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(cx - bw / 2, by, bw, bh, Math.min(bh / 2, fs * 1.1));
    ctx.fill();
    const tx = Math.max(cx - bw / 2 + fs * 1.2, Math.min(cx + bw / 2 - fs * 1.2, sx));
    ctx.beginPath();
    ctx.moveTo(tx - fs * 0.55, by + bh - 2);
    ctx.quadraticCurveTo(tx, by + bh + fs * 0.4, sx + (sx - tx) * 0.2, tipY);
    ctx.quadraticCurveTo(tx + fs * 0.1, by + bh + fs * 0.2, tx + fs * 0.55, by + bh - 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    // a thin line in the speaker's colour along the bottom edge ties the bubble to them
    ctx.strokeStyle = ch.color;
    ctx.lineWidth = Math.max(3, fs * 0.09);
    ctx.beginPath();
    ctx.roundRect(cx - bw / 2, by, bw, bh, Math.min(bh / 2, fs * 1.1));
    ctx.stroke();
    ctx.fillStyle = '#1a1033';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const x0 = cx - bw / 2 + fs * 0.9;
    lines.forEach((s, i) => ctx.fillText(s, x0, by + fs * 0.65 + lh * (i + 0.5)));
    if (caret) {
      const last = lines[lines.length - 1] ?? '';
      ctx.fillRect(x0 + ctx.measureText(last).width + 3, by + fs * 0.65 + lh * (Math.max(1, lines.length) - 0.5) - fs * 0.45, Math.max(2, fs * 0.08), fs * 0.9);
    }
    ctx.restore();
  }

  /** a message note (a pinned paper card) for a line without a speaker */
  private drawNote(ctx: CanvasRenderingContext2D, full: string, shown: string, caret: boolean, age: number, fade: number): void {
    const { W, H } = this;
    const fs = Math.round(Math.min(W, H) * 0.05);
    ctx.font = `600 ${fs}px "Courier New", monospace`;
    const maxW = Math.min(W * 0.72, fs * 15);
    const allLines = this.wrap(ctx, full, maxW);
    const lines = this.wrap(ctx, shown, maxW);
    const lh = fs * 1.35;
    const bw = Math.max(...allLines.map((s) => ctx.measureText(s).width)) + fs * 2.2;
    const bh = allLines.length * lh + fs * 2.4;
    const k = easeOutBack(Math.min(1, Math.max(0, age + 0.2) / 0.3));
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.translate(W / 2, H * 0.47);
    ctx.rotate(-0.03);
    ctx.scale(k, k);
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = fs * 0.8;
    ctx.shadowOffsetY = fs * 0.25;
    const pg = ctx.createLinearGradient(0, -bh / 2, 0, bh / 2);
    pg.addColorStop(0, '#fff7c9');
    pg.addColorStop(1, '#f6e8a2');
    ctx.fillStyle = pg;
    ctx.fillRect(-bw / 2, -bh / 2, bw, bh);
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    // tape at the top
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.save();
    ctx.rotate(0.05);
    ctx.fillRect(-fs * 1.6, -bh / 2 - fs * 0.35, fs * 3.2, fs * 0.8);
    ctx.restore();
    ctx.fillStyle = '#2b2118';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const x0 = -bw / 2 + fs * 1.1;
    lines.forEach((s, i) => ctx.fillText(s, x0, -bh / 2 + fs * 1.2 + lh * (i + 0.5)));
    if (caret) {
      const last = lines[lines.length - 1] ?? '';
      ctx.fillRect(x0 + ctx.measureText(last).width + 3, -bh / 2 + fs * 1.2 + lh * (Math.max(1, lines.length) - 0.5) - fs * 0.45, Math.max(2, fs * 0.5), fs * 0.9);
    }
    ctx.restore();
  }

  // ---- the location ------------------------------------------------------------------------------------------
  /** paints the location once in detail, then keeps a blurred copy (depth of field) */
  private getPlate(assets?: RenderAssets): Surface | null {
    if (this.plate) return this.plate;
    if (!assets) return null;
    const key = `pq-scene|${this.location}|${this.W}x${this.H}`;
    const hit = assets.cache.get(key);
    if (hit) return (this.plate = hit);
    const sharp = assets.createSurface(this.W, this.H);
    this.paint(sharp.ctx);
    const soft = assets.createSurface(this.W, this.H);
    soft.ctx.filter = `blur(${Math.round(Math.min(this.W, this.H) * 0.007)}px)`;
    soft.ctx.drawImage(sharp.canvas, 0, 0);
    soft.ctx.filter = 'none';
    assets.cache.set(key, soft);
    return (this.plate = soft);
  }

  private paint(ctx: CanvasRenderingContext2D): void {
    if (this.location === 'office') paintOffice(ctx, this.W, this.H);
    else if (this.location === 'waiting-room') paintWaitingRoom(ctx, this.W, this.H);
    else paintStartingLine(ctx, this.W, this.H);
  }

  /** a little life over the plate: dust in the light (inside), drifting bokeh and flashes (stadium) */
  private drawAmbient(ctx: CanvasRenderingContext2D, t: number): void {
    const { W, H } = this;
    const n = 26;
    for (let i = 0; i < n; i++) {
      const sx = hash(i * 3.1);
      const sy = hash(i * 7.7);
      const sp = 0.012 + hash(i * 1.9) * 0.02;
      const x = ((sx + t * sp * (hash(i) > 0.5 ? 1 : -1) + 1) % 1) * W;
      const y = ((sy - t * sp * 0.6 + 1) % 1) * H * 0.8;
      const rr = (this.location === 'starting-line' ? 10 : 3) + hash(i * 5.3) * (this.location === 'starting-line' ? 26 : 6);
      const a = (this.location === 'starting-line' ? 0.1 : 0.22) * (0.5 + 0.5 * Math.sin(t * 1.3 + i));
      const g = ctx.createRadialGradient(x, y, 0, x, y, rr);
      g.addColorStop(0, `rgba(255,244,220,${a.toFixed(3)})`);
      g.addColorStop(1, 'rgba(255,244,220,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, rr, 0, Math.PI * 2);
      ctx.fill();
    }
    if (this.location === 'starting-line') {
      // camera flashes in the stands
      for (let i = 0; i < 4; i++) {
        const ph = (t * 0.9 + hash(i * 9.1) * 3) % 3;
        if (ph > 0.12) continue;
        const x = hash(i * 4.4 + Math.floor(t * 0.9 + hash(i * 9.1) * 3)) * W;
        const y = H * (0.3 + hash(i * 2.2) * 0.12);
        const g = ctx.createRadialGradient(x, y, 0, x, y, 40);
        g.addColorStop(0, `rgba(255,255,255,${(0.9 * (1 - ph / 0.12)).toFixed(3)})`);
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, 40, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  /** colour grade and vignette so the speaker stands out */
  private grade(ctx: CanvasRenderingContext2D): void {
    const { W, H } = this;
    const v = ctx.createRadialGradient(W / 2, H * 0.55, Math.min(W, H) * 0.25, W / 2, H * 0.55, Math.max(W, H) * 0.75);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, W, H);
    const tint = this.location === 'starting-line' ? 'rgba(255,190,120,0.06)' : this.location === 'office' ? 'rgba(255,200,140,0.07)' : 'rgba(150,220,255,0.05)';
    ctx.fillStyle = tint;
    ctx.fillRect(0, 0, W, H);
  }
}

// ---- painted locations (drawn once per video, then blurred) ---------------------------------------------------------

function paintOffice(ctx: CanvasRenderingContext2D, W: number, H: number): void {
  const land = W > H;
  const floorY = H * (land ? 0.72 : 0.68);
  // warm wall with wainscoting
  const wall = ctx.createLinearGradient(0, 0, 0, floorY);
  wall.addColorStop(0, '#d8c7a8');
  wall.addColorStop(1, '#b49f7d');
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, W, floorY);
  ctx.fillStyle = '#8c6e4f';
  ctx.fillRect(0, floorY - H * 0.16, W, H * 0.16);
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  for (let x = 30; x < W; x += W * 0.12) ctx.fillRect(x, floorY - H * 0.15, 4, H * 0.14);
  ctx.fillStyle = '#6d5238';
  ctx.fillRect(0, floorY - H * 0.165, W, 10);
  // big window with a daytime city
  const wx = W * (land ? 0.42 : 0.3);
  const ww = W * (land ? 0.5 : 0.62);
  const wy = H * 0.1;
  const wh = floorY - H * 0.16 - wy - H * 0.04;
  const sky = ctx.createLinearGradient(0, wy, 0, wy + wh);
  sky.addColorStop(0, '#6fa8e0');
  sky.addColorStop(1, '#dcecf7');
  ctx.fillStyle = sky;
  ctx.fillRect(wx, wy, ww, wh);
  for (let layer = 0; layer < 2; layer++) {
    let x = wx - 10;
    let k = layer * 13;
    while (x < wx + ww) {
      const bw = ww * (0.07 + hash(k * 1.7) * 0.07);
      const bh = wh * (layer ? 0.35 + hash(k * 2.3) * 0.35 : 0.5 + hash(k * 3.1) * 0.4);
      ctx.fillStyle = layer ? '#5b7591' : '#8ea7c0';
      ctx.fillRect(x, wy + wh - bh, Math.min(bw, wx + ww - x), bh);
      ctx.fillStyle = layer ? 'rgba(220,235,250,0.5)' : 'rgba(240,248,255,0.35)';
      for (let yy = wy + wh - bh + 10; yy < wy + wh - 8; yy += 18) for (let xx = x + 6; xx < Math.min(x + bw, wx + ww) - 6; xx += 14) ctx.fillRect(xx, yy, 7, 9);
      x += bw + 6;
      k++;
    }
  }
  ctx.strokeStyle = '#efe6d6';
  ctx.lineWidth = 18;
  ctx.strokeRect(wx, wy, ww, wh);
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(wx + ww / 2, wy);
  ctx.lineTo(wx + ww / 2, wy + wh);
  ctx.moveTo(wx, wy + wh * 0.55);
  ctx.lineTo(wx + ww, wy + wh * 0.55);
  ctx.stroke();
  // sun beams across the room
  ctx.fillStyle = 'rgba(255,240,200,0.16)';
  ctx.beginPath();
  ctx.moveTo(wx, wy);
  ctx.lineTo(wx + ww, wy);
  ctx.lineTo(wx + ww - W * 0.35, H);
  ctx.lineTo(wx - W * 0.45, H);
  ctx.closePath();
  ctx.fill();
  // bookshelf on the left
  const bx = W * 0.03;
  const bwid = W * (land ? 0.3 : 0.22);
  const btop = H * 0.12;
  ctx.fillStyle = '#4a3322';
  ctx.fillRect(bx, btop, bwid, floorY - btop);
  const spines = ['#9b2226', '#005f73', '#ee9b00', '#3a5a40', '#6a4c93', '#bb3e03', '#0a9396', '#e9d8a6'];
  const shelves = 5;
  for (let s = 0; s < shelves; s++) {
    const sy = btop + 20 + ((floorY - btop - 40) * s) / shelves;
    const sh = (floorY - btop - 40) / shelves;
    let x = bx + 14;
    let k = s * 11;
    while (x < bx + bwid - 24) {
      const w = 10 + hash(k * 2.9) * 16;
      const h = sh * (0.6 + hash(k * 1.3) * 0.3);
      ctx.fillStyle = spines[k % spines.length];
      ctx.fillRect(x, sy + sh - h - 8, w, h);
      x += w + 2;
      k++;
    }
    ctx.fillStyle = '#2f2016';
    ctx.fillRect(bx, sy + sh - 8, bwid, 10);
  }
  // ceiling lights
  for (const lx of [0.25, 0.75]) {
    const g = ctx.createRadialGradient(W * lx, 0, 0, W * lx, 0, H * 0.25);
    g.addColorStop(0, 'rgba(255,250,235,0.7)');
    g.addColorStop(1, 'rgba(255,250,235,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H * 0.3);
  }
  // floor: carpet with a soft reflection
  const fl = ctx.createLinearGradient(0, floorY, 0, H);
  fl.addColorStop(0, '#6b5a4e');
  fl.addColorStop(1, '#3f342d');
  ctx.fillStyle = fl;
  ctx.fillRect(0, floorY, W, H - floorY);
  // a desk with a monitor and a lamp, mid-ground
  const dx = W * (land ? 0.6 : 0.52);
  const dw = W * (land ? 0.34 : 0.46);
  const dy = floorY - H * 0.07;
  ctx.fillStyle = '#5c3f2a';
  ctx.fillRect(dx, dy, dw, H * 0.022);
  ctx.fillStyle = '#4a3322';
  ctx.fillRect(dx + 12, dy + H * 0.022, dw - 24, H * 0.07);
  ctx.fillStyle = '#1d1f26';
  ctx.fillRect(dx + dw * 0.18, dy - H * 0.11, dw * 0.42, H * 0.1);
  ctx.fillStyle = '#3c6e9e';
  ctx.fillRect(dx + dw * 0.18 + 8, dy - H * 0.11 + 8, dw * 0.42 - 16, H * 0.1 - 16);
  ctx.fillStyle = '#1d1f26';
  ctx.fillRect(dx + dw * 0.37, dy - H * 0.012, dw * 0.04, H * 0.012);
  const lg = ctx.createRadialGradient(dx + dw * 0.82, dy - H * 0.09, 0, dx + dw * 0.82, dy - H * 0.09, H * 0.12);
  lg.addColorStop(0, 'rgba(255,214,140,0.8)');
  lg.addColorStop(1, 'rgba(255,214,140,0)');
  ctx.fillStyle = lg;
  ctx.beginPath();
  ctx.arc(dx + dw * 0.82, dy - H * 0.09, H * 0.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2b2b2b';
  ctx.fillRect(dx + dw * 0.81, dy - H * 0.08, 6, H * 0.08);
  ctx.fillStyle = '#e8c07a';
  ctx.beginPath();
  ctx.moveTo(dx + dw * 0.76, dy - H * 0.08);
  ctx.lineTo(dx + dw * 0.88, dy - H * 0.08);
  ctx.lineTo(dx + dw * 0.85, dy - H * 0.115);
  ctx.lineTo(dx + dw * 0.79, dy - H * 0.115);
  ctx.closePath();
  ctx.fill();
  // a tall plant by the window
  paintPlant(ctx, wx - W * 0.03, floorY, Math.min(W, H) * 0.26);
}

function paintWaitingRoom(ctx: CanvasRenderingContext2D, W: number, H: number): void {
  const land = W > H;
  const floorY = H * (land ? 0.72 : 0.68);
  const wall = ctx.createLinearGradient(0, 0, 0, floorY);
  wall.addColorStop(0, '#cfe0de');
  wall.addColorStop(1, '#9fbcbb');
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, W, floorY);
  // window with blinds, light falling through
  const wx = W * (land ? 0.06 : 0.06);
  const ww = W * (land ? 0.28 : 0.36);
  const wy = H * 0.12;
  const wh = H * (land ? 0.42 : 0.3);
  const sky = ctx.createLinearGradient(0, wy, 0, wy + wh);
  sky.addColorStop(0, '#bfe3ff');
  sky.addColorStop(1, '#fdf6e3');
  ctx.fillStyle = sky;
  ctx.fillRect(wx, wy, ww, wh);
  ctx.fillStyle = 'rgba(240,240,232,0.85)';
  for (let y = wy; y < wy + wh; y += 22) ctx.fillRect(wx, y, ww, 11);
  ctx.strokeStyle = '#f4f4f0';
  ctx.lineWidth = 12;
  ctx.strokeRect(wx, wy, ww, wh);
  ctx.fillStyle = 'rgba(255,246,220,0.14)';
  for (let i = 0; i < 6; i++) {
    const y0 = wy + (wh * i) / 6;
    ctx.beginPath();
    ctx.moveTo(wx + ww, y0);
    ctx.lineTo(wx + ww, y0 + wh / 12);
    ctx.lineTo(wx + ww + W * 0.5, y0 + wh / 12 + H * 0.4);
    ctx.lineTo(wx + ww + W * 0.5, y0 + H * 0.4);
    ctx.closePath();
    ctx.fill();
  }
  // TV on the wall
  const tw = W * (land ? 0.26 : 0.4);
  const th = tw * 0.56;
  const tx = W * (land ? 0.6 : 0.52);
  const ty = H * 0.13;
  ctx.fillStyle = '#121218';
  ctx.fillRect(tx, ty, tw, th);
  const sg = ctx.createLinearGradient(tx, ty, tx + tw, ty + th);
  sg.addColorStop(0, '#2c5ea8');
  sg.addColorStop(1, '#8a3ab9');
  ctx.fillStyle = sg;
  ctx.fillRect(tx + 8, ty + 8, tw - 16, th - 16);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(tx + tw * 0.12, ty + th * 0.35, tw * 0.6, th * 0.1);
  ctx.fillRect(tx + tw * 0.12, ty + th * 0.55, tw * 0.4, th * 0.07);
  const glow = ctx.createRadialGradient(tx + tw / 2, ty + th / 2, 0, tx + tw / 2, ty + th / 2, tw * 0.8);
  glow.addColorStop(0, 'rgba(120,120,255,0.18)');
  glow.addColorStop(1, 'rgba(120,120,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(tx - tw * 0.4, ty - th * 0.4, tw * 1.8, th * 1.8);
  // wall clock
  const cr = Math.min(W, H) * 0.05;
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#333';
  ctx.lineWidth = cr * 0.12;
  ctx.beginPath();
  ctx.arc(W * (land ? 0.92 : 0.88), ty + th + cr * 2, cr, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // rail
  ctx.fillStyle = '#7a9c9a';
  ctx.fillRect(0, floorY - H * 0.2, W, 12);
  // row of upholstered chairs
  const cw = Math.min(W, H) * 0.17;
  const n = Math.ceil(W / (cw + 18)) + 1;
  for (let i = 0; i < n; i++) {
    const x = i * (cw + 18) - cw * 0.3;
    const back = ctx.createLinearGradient(0, floorY - cw * 1.2, 0, floorY - cw * 0.5);
    back.addColorStop(0, '#3a6ea5');
    back.addColorStop(1, '#2b5583');
    ctx.fillStyle = back;
    ctx.beginPath();
    ctx.roundRect(x, floorY - cw * 1.2, cw, cw * 0.7, 18);
    ctx.fill();
    ctx.fillStyle = '#244a72';
    ctx.beginPath();
    ctx.roundRect(x - 4, floorY - cw * 0.55, cw + 8, cw * 0.2, 12);
    ctx.fill();
    ctx.fillStyle = '#9aa3ab';
    ctx.fillRect(x + cw * 0.1, floorY - cw * 0.36, 7, cw * 0.36);
    ctx.fillRect(x + cw * 0.9 - 7, floorY - cw * 0.36, 7, cw * 0.36);
  }
  paintPlant(ctx, W * (land ? 0.4 : 0.92), floorY, Math.min(W, H) * 0.22);
  // glossy floor
  const fl = ctx.createLinearGradient(0, floorY, 0, H);
  fl.addColorStop(0, '#d8dcdf');
  fl.addColorStop(1, '#a9b0b6');
  ctx.fillStyle = fl;
  ctx.fillRect(0, floorY, W, H - floorY);
  ctx.strokeStyle = 'rgba(0,0,0,0.08)';
  ctx.lineWidth = 2;
  for (let i = -12; i <= 12; i++) {
    ctx.beginPath();
    ctx.moveTo(W / 2 + i * W * 0.08, floorY);
    ctx.lineTo(W / 2 + i * W * 0.2, H);
    ctx.stroke();
  }
  for (let y = floorY + 30, d = 30; y < H; d *= 1.3, y += d) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
}

function paintStartingLine(ctx: CanvasRenderingContext2D, W: number, H: number): void {
  const land = W > H;
  const horizon = H * (land ? 0.5 : 0.48);
  // evening sky
  const sky = ctx.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, '#1b2a5c');
  sky.addColorStop(0.6, '#5a4f8f');
  sky.addColorStop(1, '#f2a65a');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, horizon);
  // stadium stands with a crowd
  const standTop = horizon - H * 0.2;
  ctx.fillStyle = '#20233a';
  ctx.beginPath();
  ctx.moveTo(0, standTop + H * 0.04);
  ctx.quadraticCurveTo(W / 2, standTop - H * 0.03, W, standTop + H * 0.04);
  ctx.lineTo(W, horizon);
  ctx.lineTo(0, horizon);
  ctx.closePath();
  ctx.fill();
  const cols = ['#ff4d5e', '#3d8bff', '#3ddc84', '#ffd23f', '#f1f1f1', '#c77dff', '#ff9f1c', '#2a2d44'];
  for (let i = 0; i < 2600; i++) {
    const x = hash(i * 1.13) * W;
    const yy = standTop + H * 0.03 + hash(i * 2.71) * (horizon - standTop - H * 0.04);
    ctx.fillStyle = cols[Math.floor(hash(i * 3.3) * cols.length)];
    ctx.fillRect(x, yy, 5, 6);
  }
  // light towers with flares
  for (const lx of [0.12, 0.88]) {
    const x = W * lx;
    ctx.fillStyle = '#3a3d52';
    ctx.fillRect(x - 6, H * 0.06, 12, standTop - H * 0.04);
    ctx.fillStyle = '#e8ecff';
    ctx.fillRect(x - 46, H * 0.05, 92, 26);
    const g = ctx.createRadialGradient(x, H * 0.06, 0, x, H * 0.06, H * 0.22);
    g.addColorStop(0, 'rgba(255,255,240,0.9)');
    g.addColorStop(0.2, 'rgba(255,250,220,0.35)');
    g.addColorStop(1, 'rgba(255,250,220,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - H * 0.22, 0, H * 0.44, H * 0.3);
  }
  // track in perspective
  const tr = ctx.createLinearGradient(0, horizon, 0, H);
  tr.addColorStop(0, '#a2412c');
  tr.addColorStop(1, '#c4553a');
  ctx.fillStyle = tr;
  ctx.fillRect(0, horizon, W, H - horizon);
  ctx.fillStyle = '#2f7a3a';
  ctx.fillRect(0, horizon, W, H * 0.02);
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = 4;
  const vx = W / 2;
  for (let i = -6; i <= 6; i++) {
    ctx.beginPath();
    ctx.moveTo(vx + i * W * 0.05, horizon + H * 0.02);
    ctx.lineTo(vx + i * W * 0.32, H);
    ctx.stroke();
  }
  // checkered start line across the lanes
  const ly = H * (land ? 0.8 : 0.76);
  const rows = 2;
  const sq = Math.max(16, W / 48);
  for (let r = 0; r < rows; r++)
    for (let i = 0; i * sq < W; i++) {
      ctx.fillStyle = (i + r) % 2 ? '#111' : '#f5f5f5';
      ctx.fillRect(i * sq, ly + r * sq * 0.6, sq, sq * 0.6);
    }
  // START gantry
  const gy = horizon - H * 0.17;
  ctx.fillStyle = '#c9ccd8';
  ctx.fillRect(W * 0.16, gy, 14, horizon - gy + H * 0.05);
  ctx.fillRect(W * 0.84 - 14, gy, 14, horizon - gy + H * 0.05);
  ctx.fillStyle = '#d62839';
  ctx.fillRect(W * 0.16, gy, W * 0.68, H * 0.06);
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${Math.round(H * 0.04)}px Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('START', W / 2, gy + H * 0.031);
}

function paintPlant(ctx: CanvasRenderingContext2D, x: number, floorY: number, s: number): void {
  ctx.fillStyle = '#c96f3b';
  ctx.beginPath();
  ctx.moveTo(x - s * 0.22, floorY - s * 0.34);
  ctx.lineTo(x + s * 0.22, floorY - s * 0.34);
  ctx.lineTo(x + s * 0.16, floorY);
  ctx.lineTo(x - s * 0.16, floorY);
  ctx.closePath();
  ctx.fill();
  const greens = ['#2d6a4f', '#40916c', '#52b788'];
  for (let i = 0; i < 14; i++) {
    const a = -Math.PI / 2 + (hash(i * 4.1) - 0.5) * 2.2;
    const len = s * (0.5 + hash(i * 2.3) * 0.5);
    ctx.save();
    ctx.translate(x, floorY - s * 0.34);
    ctx.rotate(a + Math.PI / 2);
    ctx.fillStyle = greens[i % 3];
    ctx.beginPath();
    ctx.ellipse(0, -len / 2, s * 0.06, len / 2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function typed(l: SceneLine, t: number): string {
  return l.text.slice(0, Math.ceil(l.text.length * Math.max(0, Math.min(1, (t - l.t0) / Math.max(0.01, l.typeEnd - l.t0)))));
}

/** a deterministic pseudo-random number in [0, 1) */
function hash(x: number): number {
  const s = Math.sin(x * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** a speaking face from the line itself: shouting, questions and laughs change the mood */
function moodOf(text: string, base: Mood): Mood {
  if (/\?!|!\?|^(what|whoa|wow|ay|oh)\b/i.test(text)) return 'shock';
  if (/\b(ha(ha)+|lol|tacos?|fiesta|woo+|yes|let'?s go+)\b/i.test(text)) return 'happy';
  if (/!$/.test(text) && base === 'angry') return 'angry';
  return base;
}

const easeOut = (x: number) => 1 - Math.pow(1 - x, 3);
const easeIn = (x: number) => x * x * x;
const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
function easeOutBack(x: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

/** a listener's face while the other speaks */
function reactTo(m: Mood): Mood {
  if (m === 'angry') return 'smug';
  if (m === 'smug') return 'angry';
  if (m === 'shock') return 'shock';
  if (m === 'happy') return 'happy';
  return 'normal';
}
