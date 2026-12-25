import type { OverlaySettings } from '../../types/settings';
import type { Announcement, PresentState } from '../../types/presentation';
import type { Presenter } from '../presentation/plan';
import { safeArea } from './hud';
import { rgba } from '../../utils/color';

type Ctx = CanvasRenderingContext2D;
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const easeOutBack = (x: number) => {
  const t = clamp01(x);
  return 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2);
};

/** What renderFrame needs to present one frame of a planned video. */
export interface PresentationView {
  presenter: Presenter;
  /** video time of this frame (s) */
  p: number;
  /** leader highlight ring */
  leaderHighlight: boolean;
  /** only the world: no banners, rings, captions or other overlays (the opening hook clip) */
  clean?: boolean;
}

/** Applies the director's camera (draw-space focus + zoom) on top of the template's own view. */
export function applyCamera(ctx: Ctx, view: PresentationView | undefined, simTime: number, worldW: number, worldH: number): void {
  const cam = view?.presenter.cameraAt(simTime);
  if (!cam || (cam.z === 1 && Math.abs(cam.x - worldW / 2) < 0.5 && Math.abs(cam.y - worldH / 2) < 0.5)) return;
  ctx.translate(worldW / 2, worldH / 2);
  ctx.scale(cam.z, cam.z);
  ctx.translate(-cam.x, -cam.y);
}

/**
 * World-space highlights drawn over the arena: the finish line glows in the final stretch / close finish,
 * the leader gets a soft ring, close-finish leaders get name tags.
 */
export function drawWorldHighlights(ctx: Ctx, st: PresentState | null, view: PresentationView | undefined, simTime: number): void {
  if (!st || !view) return;
  const pr = view.presenter;
  const close = pr.closeFinishActive(simTime);
  const lead = st.order[0];
  const leader = st.competitors[lead];
  const stretch = !!st.finish && !!leader && leader.progress >= 0.8 && !leader.done;
  if (st.finish && (stretch || close)) {
    const f = st.finish;
    const pulse = 0.6 + 0.4 * Math.sin(simTime * 10);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = rgba('#ffffff', 0.35 * pulse);
    ctx.lineWidth = 26;
    ctx.beginPath();
    ctx.moveTo(f.x0, f.y0);
    ctx.lineTo(f.x1, f.y1);
    ctx.stroke();
    // chequered band
    const len = Math.hypot(f.x1 - f.x0, f.y1 - f.y0);
    const cells = Math.max(4, Math.floor(len / 22));
    const ux = (f.x1 - f.x0) / cells;
    const uy = (f.y1 - f.y0) / cells;
    for (let i = 0; i < cells; i++) {
      for (let row = 0; row < 2; row++) {
        ctx.fillStyle = (i + row) % 2 ? '#111111' : '#ffffff';
        ctx.fillRect(f.x0 + ux * i, f.y0 + uy * i - 11 + row * 11, Math.abs(ux) || 11, 11);
      }
    }
    ctx.restore();
  }
  if (!st.started) return;
  if (view.leaderHighlight && leader && leader.visible && !leader.done && !leader.out) {
    ctx.save();
    const r = leader.r * 1.9 + 4 * Math.sin(simTime * 6);
    ctx.strokeStyle = rgba(leader.color, 0.75);
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(leader.x, leader.y, r, 0, Math.PI * 2);
    ctx.stroke();
    // a small crown marker above the leader
    ctx.fillStyle = '#ffd166';
    const cy = leader.y - leader.r * 2.2 - 14;
    ctx.beginPath();
    ctx.moveTo(leader.x - 14, cy + 8);
    ctx.lineTo(leader.x - 14, cy - 4);
    ctx.lineTo(leader.x - 7, cy + 2);
    ctx.lineTo(leader.x, cy - 8);
    ctx.lineTo(leader.x + 7, cy + 2);
    ctx.lineTo(leader.x + 14, cy - 4);
    ctx.lineTo(leader.x + 14, cy + 8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  if (close) {
    const ids = pr.plan.closeFinish?.leaders ?? [];
    ctx.save();
    ctx.font = 'bold 24px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ids.forEach((i, k) => {
      const c = st.competitors[i];
      if (!c || !c.visible) return;
      const y = c.y - c.r * 1.6 - 22 - (k % 2) * 30;
      const w = ctx.measureText(c.name).width + 22;
      ctx.fillStyle = c.color;
      ctx.beginPath();
      ctx.roundRect(c.x - w / 2, y - 15, w, 30, 15);
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(0,0,0,0.7)';
      ctx.strokeText(c.name, c.x, y + 1);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(c.name, c.x, y + 1);
    });
    ctx.restore();
  }
}

function font(o: OverlaySettings, weight: string, px: number): string {
  return `${weight} ${Math.round(px)}px "${o.fontFamily}", Arial, sans-serif`;
}

function boldText(ctx: Ctx, text: string, x: number, y: number, fill: string, px: number): void {
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(0,0,0,0.85)';
  ctx.lineWidth = Math.max(3, px * 0.15);
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

/** Screen overlays of the plan: announcements, close-finish frame, engagement line, loop fade. */
export function drawPresentationOverlays(
  ctx: Ctx,
  view: PresentationView | undefined,
  o: OverlaySettings,
  W: number,
  H: number,
  s: number,
  simTime: number,
  hasResultBanner: boolean,
): void {
  if (!view) return;
  const pr = view.presenter;
  const plan = pr.plan;
  const area = safeArea(W, H, o.safeMargins);
  const maxW = area.right - area.left;
  const cx = (area.left + area.right) / 2;
  ctx.save();
  // close finish: letterbox bars + slow-motion tag
  if (pr.closeFinishActive(simTime)) {
    const c = plan.closeFinish!;
    const k = clamp01((simTime - (c.t - 1.5)) / 0.4) * clamp01((c.t + 0.6 - simTime) / 0.3);
    const bar = H * 0.05 * k;
    ctx.fillStyle = 'rgba(0,0,0,0.85)';
    ctx.fillRect(0, 0, W, bar);
    ctx.fillRect(0, H - bar, W, bar);
    const speed = pr.speedAt(view.p);
    if (speed < 0.95) {
      ctx.globalAlpha = k;
      ctx.font = font(o, 'bold', 28 * s);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      // in the bottom letterbox bar: never over the leaderboard or the racers
      const label = `SLOW-MO ${speed.toFixed(2).replace(/^0/, '')}×`;
      const tw = ctx.measureText(label).width + 30 * s;
      const th = Math.min(42 * s, bar * 0.8);
      const ty = H - bar / 2;
      ctx.fillStyle = 'rgba(225,29,72,0.9)';
      ctx.beginPath();
      ctx.roundRect(cx - tw / 2, ty - th / 2, tw, th, th / 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillText(label, cx, ty + 1);
      ctx.globalAlpha = 1;
    }
  }
  // announcements
  for (const { a, age } of pr.announcementsAt(view.p)) drawAnnouncement(ctx, a, age, o, H, s, cx, maxW, hasResultBanner);
  // engagement line under the winner banner
  if (plan.engagement && view.p >= plan.engagement.at && o.showResult) {
    const age = view.p - plan.engagement.at;
    ctx.globalAlpha = clamp01(age / 0.3);
    const k = easeOutBack(age / 0.4);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const px = 46 * s;
    ctx.font = font(o, 'bold', px);
    const text = plan.engagement.text;
    const w = Math.min(maxW, ctx.measureText(text).width + 50 * s);
    const y = H * 0.4 + 140 * s;
    ctx.save();
    ctx.translate(cx, y);
    ctx.scale(k, k);
    ctx.fillStyle = '#FFD84D';
    ctx.beginPath();
    ctx.roundRect(-w / 2, -px * 0.85, w, px * 1.7, px * 0.85);
    ctx.fill();
    const fit = Math.min(px, (px * (maxW - 50 * s)) / Math.max(1, ctx.measureText(text).width));
    ctx.font = font(o, 'bold', fit);
    ctx.fillStyle = '#1a1033';
    ctx.fillText(text, 0, 2 * s);
    ctx.restore();
    ctx.globalAlpha = 1;
  }
  // loop transition: dip towards the opening look in the last frames
  if (plan.loopFade > 0) {
    const left = plan.finalDuration - view.p;
    if (left < plan.loopFade) {
      ctx.fillStyle = `rgba(8,8,16,${0.85 * clamp01(1 - left / plan.loopFade)})`;
      ctx.fillRect(0, 0, W, H);
    }
  }
  ctx.restore();
}

function drawAnnouncement(ctx: Ctx, a: Announcement, age: number, o: OverlaySettings, H: number, s: number, cx: number, maxW: number, banner: boolean): void {
  const inT = 0.22;
  const outT = 0.3;
  const alpha = clamp01(age / 0.12) * clamp01((a.dur - age) / outT);
  if (alpha <= 0) return;
  const pop = easeOutBack(age / inT);
  // finish badges sit above the winner banner; others in the upper third, clear of the scoreboard
  const y = a.kind === 'finish' ? H * 0.4 - (banner ? 230 : 0) * s : H * 0.27;
  const big = (a.kind === 'finish' ? 64 : 76) * s;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = font(o, 'bold', big);
  let size = big;
  const tw = ctx.measureText(a.text).width;
  if (tw > maxW) size = (big * maxW) / tw;
  ctx.translate(cx, y);
  ctx.rotate(a.kind === 'hype' ? -0.04 : 0);
  ctx.scale(pop, pop);
  if (a.kind === 'suspense') {
    // heartbeat pulse
    const beat = 1 + 0.05 * Math.max(0, Math.sin(age * 9));
    ctx.scale(beat, beat);
  }
  ctx.font = font(o, 'bold', size);
  const glow = a.kind === 'suspense' ? '#ff3b5c' : a.color;
  // high-contrast backing plate: readable on any arena colour, on a small phone screen, without sound
  {
    const pw = Math.min(maxW + 40 * s, ctx.measureText(a.text).width + 70 * s);
    const ph = size * 1.38;
    ctx.fillStyle = 'rgba(8,6,20,0.78)';
    ctx.strokeStyle = glow;
    ctx.lineWidth = 5 * s;
    ctx.beginPath();
    ctx.roundRect(-pw / 2, -ph / 2, pw, ph, ph * 0.32);
    ctx.fill();
    ctx.stroke();
  }
  ctx.shadowColor = glow;
  ctx.shadowBlur = 14 * s;
  boldText(ctx, a.text, 0, 0, a.kind === 'finish' ? '#ffffff' : a.color, size);
  ctx.shadowBlur = 0;
  if (a.sub) {
    const sp = 38 * s;
    ctx.font = font(o, '600', sp);
    const sw = Math.min(maxW, ctx.measureText(a.sub).width + 36 * s);
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.beginPath();
    ctx.roundRect(-sw / 2, size * 0.62, sw, sp * 1.5, sp * 0.75);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(a.sub, 0, size * 0.62 + sp * 0.78);
  }
  ctx.restore();
}
