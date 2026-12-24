import type { OverlaySettings, TemplateSettings } from '../../types/settings';
import type { RenderAssets, Simulation } from '../../types/simulation';
import { formatTime } from '../../utils/format';
import { drawHud, drawIntro, drawPick, drawRoundCard, drawTrack, safeArea } from './hud';
import { applyCamera, drawPresentationOverlays, drawWorldHighlights, type PresentationView } from './cinema';

export type { PresentationView } from './cinema';

export interface FrameTarget {
  width: number; // output pixels
  height: number;
  worldWidth: number;
  worldHeight: number;
}

function fitFont(ctx: CanvasRenderingContext2D, text: string, family: string, weight: string, size: number, maxWidth: number): number {
  let s = size;
  ctx.font = `${weight} ${s}px "${family}", Arial, sans-serif`;
  const w = ctx.measureText(text).width;
  if (w > maxWidth && w > 0) {
    s = Math.max(8, Math.floor((s * maxWidth) / w));
    ctx.font = `${weight} ${s}px "${family}", Arial, sans-serif`;
  }
  return s;
}

/** Text with a dark outline + drop offset for legibility (no blur: blur is very slow at 1080p+). */
function drawText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, scale: number): void {
  const size = parseFloat(/(\d+(?:\.\d+)?)px/.exec(ctx.font)?.[1] ?? '30');
  ctx.lineJoin = 'round';
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillText(text, x, y + 3 * scale);
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = Math.max(2, size * 0.09);
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

/** Draws titles, counter, timer, statistics and the optional watermark in output pixel space. */
export function drawOverlays(
  ctx: CanvasRenderingContext2D,
  sim: Simulation,
  o: OverlaySettings,
  t: FrameTarget,
  assets: RenderAssets,
  settings?: TemplateSettings,
  view?: PresentationView,
): void {
  const s = Math.min(t.width, t.height) / 1080;
  const W = t.width;
  const H = t.height;
  const area = safeArea(W, H, !!o.safeMargins);
  const maxW = o.safeMargins ? area.right - area.left : W * 0.9;
  const cx = o.safeMargins ? (area.left + area.right) / 2 : W / 2;
  const stats = sim.stats();
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';

  const lines: { text: string; size: number; weight: string }[] = [];
  if (o.title.trim()) lines.push({ text: o.title, size: o.fontSize * s, weight: 'bold' });
  if (o.subtitle.trim()) lines.push({ text: o.subtitle, size: o.fontSize * 0.55 * s, weight: '600' });
  if (o.showCounter) lines.push({ text: `${stats.counterLabel}: ${stats.counterValue.toLocaleString('en-US')}`, size: o.fontSize * 0.85 * s, weight: 'bold' });

  const gap = 14 * s;
  const sizes = lines.map((l) => fitFont(ctx, l.text, o.fontFamily, l.weight, l.size, maxW));
  const total = sizes.reduce((a, b) => a + b, 0) + gap * Math.max(0, lines.length - 1);
  const top = o.safeMargins ? area.top : 70 * s;
  const bottom = o.safeMargins ? area.bottom : H - 110 * s;
  let y = o.textPosition === 'top' ? top : o.textPosition === 'center' ? (H - total) / 2 : bottom - total;
  lines.forEach((l, i) => {
    ctx.font = `${l.weight} ${sizes[i]}px "${o.fontFamily}", Arial, sans-serif`;
    drawText(ctx, l.text, cx, y, o.textColor, s);
    y += sizes[i] + gap;
  });
  const hud = sim.hud?.();
  if (hud && settings) {
    const hudY = o.textPosition === 'top' ? y + 6 * s : top;
    drawHud(ctx, hud, o, settings.appearance, W, H, hudY, s);
    if (hud.track) drawTrack(ctx, hud.track, o, W, H, s);
  }
  // with a pick-one countdown the hook is the strip's title instead
  if (hud?.roundCard) drawRoundCard(ctx, hud.roundCard, o, W, H, s);
  if (hud?.pick) drawPick(ctx, hud.pick, o, W, H, s);
  else if (o.introText) drawIntro(ctx, o.introText, sim.time, o, W, H, s);
  drawPresentationOverlays(ctx, view, o, W, H, s, sim.time, !!hud?.banner && hud.banner.alpha > 0);

  const small = Math.round(30 * s);
  if (o.showTimer) {
    ctx.textAlign = 'right';
    ctx.font = `bold ${small}px "${o.fontFamily}", Arial, sans-serif`;
    drawText(ctx, formatTime(sim.time), W - 30 * s, 26 * s, o.textColor, s);
  }
  if (o.showStats) {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.font = `600 ${Math.round(small * 0.8)}px "${o.fontFamily}", Arial, sans-serif`;
    const items: Array<[string, string | number]> = [['Balls', stats.balls], ...stats.extra, ['Time', formatTime(sim.time)]];
    let yy = H - 26 * s;
    for (let i = items.length - 1; i >= 0; i--) {
      drawText(ctx, `${items[i][0]}: ${items[i][1]}`, 30 * s, yy, o.textColor, s);
      yy -= small * 0.8 + 8 * s;
    }
  }

  // optional user watermark (never a mandatory app watermark)
  const wmAlpha = Math.max(0, Math.min(1, o.watermarkOpacity));
  let wmBottom = H - 26 * s;
  if (assets.watermark && o.watermarkImage) {
    const img = assets.watermark;
    const maxSide = 150 * s;
    const k = Math.min(maxSide / img.width, maxSide / img.height);
    const iw = img.width * k;
    const ih = img.height * k;
    ctx.globalAlpha = wmAlpha;
    ctx.drawImage(img, W - iw - 30 * s, wmBottom - ih, iw, ih);
    ctx.globalAlpha = 1;
    wmBottom -= ih + 10 * s;
  }
  if (o.watermarkText.trim()) {
    ctx.globalAlpha = wmAlpha;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.font = `bold ${Math.round(small * 0.9)}px "${o.fontFamily}", Arial, sans-serif`;
    drawText(ctx, o.watermarkText, W - 30 * s, wmBottom, '#ffffff', s);
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

/** Renders one complete video frame: background → world (scaled) → overlays. */
export function renderFrame(ctx: CanvasRenderingContext2D, sim: Simulation, settings: TemplateSettings, t: FrameTarget, assets: RenderAssets, view?: PresentationView): void {
  const a = settings.appearance;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  if (a.gradientEnabled) {
    // the gradient is rasterised once and blitted every frame
    const key = `bg|${a.background}|${a.gradientColor}|${t.width}x${t.height}`;
    let bg = assets.cache.get(key);
    if (!bg) {
      for (const k of assets.cache.keys()) if (k.startsWith('bg|')) assets.cache.delete(k);
      bg = assets.createSurface(t.width, t.height);
      const g = bg.ctx.createLinearGradient(0, 0, t.width * 0.3, t.height);
      g.addColorStop(0, a.background);
      g.addColorStop(1, a.gradientColor);
      bg.ctx.fillStyle = g;
      bg.ctx.fillRect(0, 0, t.width, t.height);
      assets.cache.set(key, bg);
    }
    ctx.drawImage(bg.canvas, 0, 0);
  } else {
    ctx.fillStyle = a.background;
    ctx.fillRect(0, 0, t.width, t.height);
  }

  const k = Math.min(t.width / t.worldWidth, t.height / t.worldHeight);
  assets.pixelRatio = k;
  ctx.save();
  ctx.translate((t.width - t.worldWidth * k) / 2, (t.height - t.worldHeight * k) / 2);
  ctx.scale(k, k);
  // the director's camera (zoom / framing) sits on top of the template's own view
  applyCamera(ctx, view, sim.time, t.worldWidth, t.worldHeight);
  sim.drawWorld(ctx, assets);
  // a break scene in the middle of a competition fills the frame like the opening does: no overlays on top
  if (view?.clean || (sim as unknown as { inBreak?: boolean }).inBreak) {
    ctx.restore();
    return;
  }
  if (view) drawWorldHighlights(ctx, sim.presentState?.() ?? null, view, sim.time);
  ctx.restore();

  drawOverlays(ctx, sim, settings.overlay, t, assets, settings, view);
}
