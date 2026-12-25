import type { AppearanceSettings, OverlaySettings } from '../../types/settings';
import type { HudData } from '../../types/simulation';
import { rgba } from '../../utils/color';

type Ctx = CanvasRenderingContext2D;

/**
 * Safe area for Shorts / Reels / TikTok UI (fractions of the frame). Horizontally symmetric — the
 * margin is the larger one (the platforms' action buttons on the right) on both sides — so centred
 * text (banner, hook, scoreboard) stays on the true centre of the frame.
 */
export function safeArea(W: number, H: number, enabled: boolean): { top: number; bottom: number; left: number; right: number } {
  if (!enabled) return { top: 0, bottom: H, left: 0, right: W };
  const portrait = H > W;
  const side = W * (portrait ? 0.13 : 0.08);
  return {
    top: H * (portrait ? 0.075 : 0.06),
    bottom: H * (portrait ? 0.82 : 0.9),
    left: side,
    right: W - side,
  };
}

function font(o: OverlaySettings, weight: string, px: number): string {
  return `${weight} ${Math.round(px)}px "${o.fontFamily}", Arial, sans-serif`;
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function outlinedText(ctx: Ctx, text: string, x: number, y: number, color: string, px: number): void {
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(0,0,0,0.6)';
  ctx.lineWidth = Math.max(2, px * 0.12);
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

/**
 * Draws the scoreboard rows, share bar, status line and banner. Returns the y coordinate below the
 * scoreboard so further text can be stacked.
 */
export function drawHud(ctx: Ctx, hud: HudData, o: OverlaySettings, a: AppearanceSettings, W: number, H: number, yStart: number, s: number): number {
  const area = safeArea(W, H, o.safeMargins);
  const cx = (area.left + area.right) / 2;
  const maxW = area.right - area.left;
  let y = yStart;
  ctx.save();
  if (hud.status) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = font(o, '600', 30 * s);
    outlinedText(ctx, hud.status, cx, y, o.textColor, 30 * s);
    y += 42 * s;
  }
  if (o.showScoreboard && hud.board) {
    y = drawBoard(ctx, hud.board, o, cx, maxW, y, s);
  } else if (o.showScoreboard && hud.rows && hud.rows.length) {
    const rows = hud.rows.slice(0, 10);
    const style = a.hudStyle ?? 'pill';
    if (style === 'minimal') {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const px = 30 * s;
      ctx.font = font(o, 'bold', px);
      const text = rows.map((r) => `${r.label} ${r.value}`).join('  ·  ');
      let size = px;
      const w = ctx.measureText(text).width;
      if (w > maxW) {
        size = Math.max(14 * s, (px * maxW) / w);
        ctx.font = font(o, 'bold', size);
      }
      // draw each segment in its colour
      let x = cx - Math.min(w, maxW) / 2;
      ctx.textAlign = 'left';
      for (const [i, r] of rows.entries()) {
        const seg = `${r.label} ${r.value}${i < rows.length - 1 ? '  ·  ' : ''}`;
        ctx.globalAlpha = r.state === 'out' ? 0.4 : 1;
        outlinedText(ctx, seg, x, y, r.color, size);
        x += ctx.measureText(seg).width;
      }
      ctx.globalAlpha = 1;
      y += size + 14 * s;
    } else if (style === 'bar') {
      const px = 28 * s;
      const rowH = px + 14 * s;
      const w = Math.min(maxW * 0.62, 520 * s);
      const x0 = area.left;
      for (const r of rows) {
        ctx.globalAlpha = r.state === 'out' ? 0.45 : 1;
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        roundRect(ctx, x0, y, w, rowH - 6 * s, 10 * s);
        ctx.fill();
        ctx.fillStyle = r.color;
        roundRect(ctx, x0, y, 12 * s, rowH - 6 * s, 6 * s);
        ctx.fill();
        if (r.state === 'win') {
          ctx.strokeStyle = r.color;
          ctx.lineWidth = 3 * s;
          roundRect(ctx, x0, y, w, rowH - 6 * s, 10 * s);
          ctx.stroke();
        }
        ctx.font = font(o, 'bold', px);
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'left';
        outlinedText(ctx, r.label, x0 + 24 * s, y + (rowH - 6 * s) / 2, '#ffffff', px);
        ctx.textAlign = 'right';
        outlinedText(ctx, r.value, x0 + w - 14 * s, y + (rowH - 6 * s) / 2, r.color, px);
        y += rowH;
      }
      ctx.globalAlpha = 1;
      y += 6 * s;
    } else {
      // pills, wrapped and centred
      const px = 28 * s;
      const pad = 14 * s;
      const h = px + 16 * s;
      ctx.font = font(o, 'bold', px);
      const widths = rows.map((r) => ctx.measureText(`${r.label} ${r.value}`).width + pad * 2 + 22 * s);
      const lines: number[][] = [[]];
      let lw = 0;
      widths.forEach((w, i) => {
        if (lw + w > maxW && lines[lines.length - 1].length) {
          lines.push([]);
          lw = 0;
        }
        lines[lines.length - 1].push(i);
        lw += w + 10 * s;
      });
      for (const line of lines) {
        const total = line.reduce((acc, i) => acc + widths[i] + 10 * s, -10 * s);
        let x = cx - total / 2;
        for (const i of line) {
          const r = rows[i];
          ctx.globalAlpha = r.state === 'out' ? 0.4 : 1;
          ctx.fillStyle = r.state === 'win' ? rgba(r.color, 0.85) : 'rgba(0,0,0,0.5)';
          roundRect(ctx, x, y, widths[i], h, h / 2);
          ctx.fill();
          ctx.strokeStyle = r.color;
          ctx.lineWidth = 3 * s;
          ctx.stroke();
          ctx.fillStyle = r.color;
          ctx.beginPath();
          ctx.arc(x + pad + 7 * s, y + h / 2, 7 * s, 0, Math.PI * 2);
          ctx.fill();
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          outlinedText(ctx, `${r.label} ${r.value}`, x + pad + 20 * s, y + h / 2 + 1, '#ffffff', px);
          x += widths[i] + 10 * s;
        }
        y += h + 10 * s;
      }
      ctx.globalAlpha = 1;
    }
  }
  if (o.showScoreboard && hud.bar && hud.bar.length) {
    const w = Math.min(maxW * 0.86, 820 * s);
    const h = 16 * s;
    let x = cx - w / 2;
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    roundRect(ctx, x - 3 * s, y - 3 * s, w + 6 * s, h + 6 * s, h / 2);
    ctx.fill();
    for (const seg of hud.bar) {
      const sw = w * Math.max(0, seg.fraction);
      if (sw <= 0) continue;
      ctx.fillStyle = seg.color;
      ctx.fillRect(x, y, sw, h);
      x += sw;
    }
    y += h + 16 * s;
  }
  if (o.showResult && hud.banner && hud.banner.alpha > 0) {
    const b = hud.banner;
    ctx.globalAlpha = b.alpha;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const big = 92 * s;
    ctx.font = font(o, 'bold', big);
    let size = big;
    const tw = ctx.measureText(b.text).width;
    if (tw > maxW) {
      size = (big * maxW) / tw;
      ctx.font = font(o, 'bold', size);
    }
    const by = H * 0.4;
    const bh = size * (b.sub ? 2.2 : 1.5);
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    roundRect(ctx, area.left, by - bh / 2, maxW, bh, 24 * s);
    ctx.fill();
    const ty = b.sub ? by - size * 0.35 : by;
    outlinedText(ctx, b.text, cx, ty, b.color, size);
    if (b.sub) {
      const sub = 40 * s;
      ctx.font = font(o, '600', sub);
      outlinedText(ctx, b.sub, cx, by + size * 0.55, '#ffffff', sub);
    }
    ctx.globalAlpha = 1;
  }
  ctx.restore();
  return y;
}

/**
 * Compact spectator leaderboard: the top three (or the leader) as rank chips; competitors glide between
 * slots when places change (positions are stepped with the simulation, so it is deterministic).
 */
function drawBoard(ctx: Ctx, board: NonNullable<HudData['board']>, o: OverlaySettings, cx: number, maxW: number, y: number, s: number): number {
  if (!board.entries.length) return y;
  const slots = board.mode === 'leader' ? 1 : 3;
  const h = 56 * s;
  const gap = 12 * s;
  const slotW = Math.min((maxW - gap * (slots - 1)) / slots, 300 * s);
  const total = slotW * slots + gap * (slots - 1);
  const x0 = cx - total / 2;
  const px = 30 * s;
  ctx.save();
  ctx.textBaseline = 'middle';
  for (const e of [...board.entries].sort((a, b) => b.pos - a.pos)) {
    if (e.pos > slots - 0.02) continue;
    const vis = clamp01(slots - e.pos);
    const x = x0 + e.pos * (slotW + gap);
    ctx.globalAlpha = vis * (e.state === 'out' ? 0.4 : 1);
    const lead = e.pos < 0.5;
    ctx.fillStyle = e.state === 'win' ? rgba(e.color, 0.9) : 'rgba(0,0,0,0.55)';
    roundRect(ctx, x, y, slotW, h, h / 2);
    ctx.fill();
    ctx.lineWidth = (lead ? 4 : 2.5) * s;
    ctx.strokeStyle = e.color;
    ctx.stroke();
    // rank badge
    const rank = Math.round(e.pos) + 1;
    ctx.fillStyle = rank === 1 ? '#FFD84D' : rank === 2 ? '#E5E7EB' : '#F4A261';
    ctx.beginPath();
    ctx.arc(x + h / 2, y + h / 2, h * 0.36, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1a1033';
    ctx.textAlign = 'center';
    ctx.font = font(o, 'bold', 26 * s);
    ctx.fillText(String(rank), x + h / 2, y + h / 2 + 1);
    // colour dot + name
    ctx.fillStyle = e.color;
    ctx.beginPath();
    ctx.arc(x + h + 10 * s, y + h / 2, 9 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.textAlign = 'left';
    const nx = x + h + 26 * s;
    let size = px;
    ctx.font = font(o, 'bold', size);
    const nw = ctx.measureText(e.label).width;
    const room = x + slotW - nx - 16 * s;
    if (nw > room) {
      size = Math.max(14 * s, (px * room) / nw);
      ctx.font = font(o, 'bold', size);
    }
    // the winner's chip is filled with its colour: dark text reads on any colour
    if (e.state === 'win') {
      ctx.fillStyle = '#1a1033';
      ctx.fillText(e.label, nx, y + h / 2 + 1);
    } else outlinedText(ctx, e.label, nx, y + h / 2 + 1, '#ffffff', size);
  }
  ctx.restore();
  return y + h + 12 * s;
}

/** Big hook text shown during the first seconds. */
export function drawIntro(ctx: Ctx, text: string, t: number, o: OverlaySettings, W: number, H: number, s: number): void {
  const DUR = 2.6;
  if (!text.trim() || t > DUR) return;
  // fully visible on the very first frame: the objective must be clear before anything moves
  const alpha = Math.max(0, Math.min(1, (DUR - t) / 0.5));
  const area = safeArea(W, H, o.safeMargins);
  const maxW = area.right - area.left;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const k = 1 + 0.06 * Math.sin(Math.min(1, t / 0.3) * Math.PI);
  let size = Math.max(84 * s, o.fontSize * 1.8 * s) * k;
  ctx.font = font(o, 'bold', size);
  const w = ctx.measureText(text).width;
  if (w > maxW - 40 * s) {
    size = (size * (maxW - 40 * s)) / w;
    ctx.font = font(o, 'bold', size);
  }
  const cx = (area.left + area.right) / 2;
  const cy = H * 0.27;
  // dark hook card: high contrast over any arena
  const pw = Math.min(maxW, ctx.measureText(text).width + 64 * s);
  const ph = size * 1.5;
  ctx.fillStyle = 'rgba(8,6,20,0.78)';
  ctx.strokeStyle = '#FFD84D';
  ctx.lineWidth = 5 * s;
  ctx.beginPath();
  ctx.roundRect(cx - pw / 2, cy - ph / 2, pw, ph, ph * 0.3);
  ctx.fill();
  ctx.stroke();
  outlinedText(ctx, text, cx, cy, o.textColor, size);
  ctx.restore();
}

// ---- pre-start "pick one" intro ---------------------------------------------------------------------------------
const COUNT_COLORS: Record<number, string> = { 5: '#4ADE80', 4: '#A3E635', 3: '#FACC15', 2: '#FB923C', 1: '#F43F5E' };

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
/** ease-out with a small overshoot (pop-in) */
function easeOutBack(x: number): number {
  const t = clamp01(x);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function lighten(hex: string, k: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const ch = (v: number) => Math.round(v + (255 - v) * k);
  return `rgb(${ch((n >> 16) & 255)},${ch((n >> 8) & 255)},${ch(n & 255)})`;
}

function boldText(ctx: Ctx, text: string, x: number, y: number, fill: string, px: number, stroke = 'rgba(0,0,0,0.85)'): void {
  ctx.lineJoin = 'round';
  ctx.strokeStyle = stroke;
  ctx.lineWidth = Math.max(3, px * 0.16);
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

function fitSize(ctx: Ctx, o: OverlaySettings, text: string, px: number, maxW: number): number {
  ctx.font = font(o, 'bold', px);
  const w = ctx.measureText(text).width;
  return w > maxW ? (px * maxW) / w : px;
}

function drawGo(ctx: Ctx, p: NonNullable<HudData['pick']>, o: OverlaySettings, W: number, H: number, s: number): void {
  const cx = W / 2;
  const cy = H * 0.42;
  // white flash
  if (p.t < 0.15) {
    ctx.fillStyle = `rgba(255,255,255,${0.45 * (1 - p.t / 0.15)})`;
    ctx.fillRect(0, 0, W, H);
  }
  // rotating burst rays
  const rays = 14;
  const len = Math.max(W, H) * (0.35 + p.phase * 0.5);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(p.t * 1.4);
  ctx.fillStyle = 'rgba(124,255,107,0.18)';
  for (let i = 0; i < rays; i++) {
    const a = (i / rays) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a - 0.09) * len, Math.sin(a - 0.09) * len);
    ctx.lineTo(Math.cos(a + 0.09) * len, Math.sin(a + 0.09) * len);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  const size = 230 * s * (0.6 + 0.4 * easeOutBack(p.t / 0.25)) * (1 + 0.25 * p.phase);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = font(o, 'bold', size);
  ctx.shadowColor = '#7CFF6B';
  ctx.shadowBlur = 40 * s;
  boldText(ctx, 'GO!', cx, cy, '#7CFF6B', size, 'rgba(0,40,0,0.9)');
  ctx.shadowBlur = 0;
}

/**
 * Pre-start intro, drawn over the visible arena (the first frame must show the race, not a card): the
 * hook and every competitor as a compact strip at the top with a spotlight hopping between them, a
 * colour-coded 3 → 1 countdown in the middle with a shockwave on every beat, and a call to comment a
 * pick. "GO!" (count 0) bursts when the race starts.
 */
export function drawPick(ctx: Ctx, p: NonNullable<HudData['pick']>, o: OverlaySettings, W: number, H: number, s: number): void {
  if (p.alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = clamp01(p.alpha);
  if (p.count <= 0) {
    drawGo(ctx, p, o, W, H, s);
    ctx.restore();
    return;
  }
  const area = safeArea(W, H, o.safeMargins);
  const cx = W / 2;
  const maxW = area.right - area.left;
  const t = p.t;
  const accent = COUNT_COLORS[p.count] ?? '#FFD84D';

  // ---- chip layout (wrapped, centred)
  const n = p.options.length;
  const chipH = (n > 6 ? 50 : 62) * s;
  const chipPx = (n > 6 ? 28 : 34) * s;
  const chipGap = 10 * s;
  ctx.font = font(o, 'bold', chipPx);
  const widths = p.options.map((opt) => ctx.measureText(opt.label).width + chipH * 0.9 + 26 * s);
  const lines: number[][] = [[]];
  let lw = 0;
  widths.forEach((w, i) => {
    if (lw + w > maxW + 40 * s && lines[lines.length - 1].length) {
      lines.push([]);
      lw = 0;
    }
    lines[lines.length - 1].push(i);
    lw += w + chipGap;
  });
  const titlePx = 86 * s; // mobile-first: the hook must read on a phone at a glance
  const pillH = 48 * s;
  const titleY = area.top + titlePx * 0.6;
  const pillY = titleY + titlePx * 0.6 + 14 * s;
  const chipsY = pillY + pillH + 16 * s;
  const stripBottom = chipsY + lines.length * (chipH + chipGap);

  // ---- light top shade only: the arena below stays visible
  const shade = ctx.createLinearGradient(0, 0, 0, stripBottom + 80 * s);
  shade.addColorStop(0, 'rgba(0,0,0,0.72)');
  shade.addColorStop(0.75, 'rgba(0,0,0,0.5)');
  shade.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, W, stripBottom + 80 * s);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // ---- hook title: bounces in, then wobbles
  if (p.title) {
    // starts at 70% size so the very first frame (the thumbnail) already shows the hook
    const k = 0.85 + 0.15 * easeOutBack(t / 0.3);
    ctx.save();
    ctx.translate(cx, titleY);
    ctx.rotate(Math.sin(t * 3.4) * 0.03);
    ctx.scale(k, k);
    const tp = fitSize(ctx, o, p.title, titlePx, maxW + 60 * s);
    ctx.font = font(o, 'bold', tp);
    boldText(ctx, p.title, 0, 0, '#ffffff', tp);
    ctx.restore();
  }
  // ---- "PICK YOUR WINNER" pill, pulsing on the beat
  {
    const k = (0.6 + 0.4 * easeOutBack(t / 0.3)) * (1 + 0.08 * Math.pow(Math.max(0, 1 - p.phase * 3), 2));
    // never the same words twice: a hook that already asks to pick gets a different call to action
    const label = /pick|choose/i.test(p.title ?? '') ? 'CHOOSE A COLOR NOW' : 'PICK YOUR WINNER';
    ctx.font = font(o, 'bold', 30 * s);
    const pw = ctx.measureText(label).width + 44 * s;
    ctx.save();
    ctx.translate(cx, pillY + pillH / 2);
    ctx.scale(k, k);
    ctx.fillStyle = '#FFD84D';
    roundRect(ctx, -pw / 2, -pillH / 2, pw, pillH, pillH / 2);
    ctx.fill();
    ctx.fillStyle = '#1a1033';
    ctx.fillText(label, 0, 2 * s);
    ctx.restore();
  }
  // ---- competitor chips: staggered pop-in, then a spotlight hopping between them
  const allIn = 0.08 + n * 0.05 + 0.25;
  const hop = t < allIn ? -1 : Math.floor(Math.pow(t - allIn, 0.85) * 6) % Math.max(1, n);
  lines.forEach((line, li) => {
    const total = line.reduce((acc, i) => acc + widths[i] + chipGap, -chipGap);
    let x = cx - total / 2;
    const y = chipsY + li * (chipH + chipGap);
    for (const i of line) {
      const opt = p.options[i];
      const start = 0.08 + i * 0.05;
      const w = widths[i];
      if (t >= start) {
        const lit = i === hop;
        const k = easeOutBack((t - start) / 0.28) * (lit ? 1.1 : 1);
        ctx.save();
        ctx.translate(x + w / 2, y + chipH / 2 - (lit ? 6 * s : 0));
        ctx.scale(k, k);
        if (lit) {
          ctx.shadowColor = opt.color;
          ctx.shadowBlur = 28 * s;
        }
        ctx.fillStyle = lit ? opt.color : 'rgba(0,0,0,0.55)';
        roundRect(ctx, -w / 2, -chipH / 2, w, chipH, chipH / 2);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.lineWidth = (lit ? 4 : 3) * s;
        ctx.strokeStyle = lit ? '#ffffff' : opt.color;
        roundRect(ctx, -w / 2, -chipH / 2, w, chipH, chipH / 2);
        ctx.stroke();
        // glossy ball token
        const br = chipH * 0.3;
        const bx = -w / 2 + chipH * 0.5;
        const ball = ctx.createRadialGradient(bx - br * 0.35, -br * 0.4, br * 0.1, bx, 0, br);
        ball.addColorStop(0, '#ffffff');
        ball.addColorStop(0.35, lighten(opt.color, 0.35));
        ball.addColorStop(1, opt.color);
        ctx.beginPath();
        ctx.arc(bx, 0, br, 0, Math.PI * 2);
        ctx.fillStyle = ball;
        ctx.fill();
        ctx.lineWidth = 2 * s;
        ctx.strokeStyle = 'rgba(0,0,0,0.4)';
        ctx.stroke();
        ctx.textAlign = 'left';
        ctx.font = font(o, 'bold', chipPx);
        boldText(ctx, opt.label, bx + br + 12 * s, 2 * s, '#ffffff', chipPx, 'rgba(0,0,0,0.75)');
        ctx.restore();
      }
      x += w + chipGap;
    }
  });

  // ---- countdown over the arena: colour-coded number, draining ring, shockwave on every beat
  ctx.textAlign = 'center';
  const ny = Math.max(stripBottom + 140 * s, H * 0.58);
  const numR = 88 * s;
  const pop = easeOutBack(clamp01(p.phase / 0.22));
  const wave = clamp01(p.phase / 0.6);
  const halo = ctx.createRadialGradient(cx, ny, numR * 0.4, cx, ny, numR * 1.6);
  halo.addColorStop(0, 'rgba(0,0,0,0.5)');
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(cx - numR * 1.6, ny - numR * 1.6, numR * 3.2, numR * 3.2);
  if (wave < 1) {
    ctx.beginPath();
    ctx.arc(cx, ny, numR * (1 + wave * 1.3), 0, Math.PI * 2);
    ctx.strokeStyle = accent;
    ctx.globalAlpha = clamp01(p.alpha) * (1 - wave) * 0.85;
    ctx.lineWidth = 9 * s * (1 - wave);
    ctx.stroke();
    ctx.globalAlpha = clamp01(p.alpha);
  }
  ctx.beginPath();
  ctx.arc(cx, ny, numR, 0, Math.PI * 2);
  ctx.lineWidth = 10 * s;
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, ny, numR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - p.phase));
  ctx.strokeStyle = accent;
  ctx.lineCap = 'round';
  ctx.stroke();
  const ns = 150 * s * (0.55 + 0.45 * pop);
  ctx.font = font(o, 'bold', ns);
  ctx.shadowColor = accent;
  ctx.shadowBlur = 30 * s;
  boldText(ctx, String(p.count), cx, ny + ns * 0.04, accent, ns);
  ctx.shadowBlur = 0;

  // ---- call to action under the countdown
  const ctaPx = (p.cta ? 46 : 34) * s;
  ctx.globalAlpha = clamp01(p.alpha) * clamp01((t - 0.6) / 0.3) * (0.8 + 0.2 * Math.sin(t * 6));
  ctx.font = font(o, 'bold', ctaPx);
  if (p.cta) {
    boldText(ctx, 'You vs a friend:', cx, ny + numR + 56 * s, '#ffffff', ctaPx);
    boldText(ctx, p.cta, cx, ny + numR + 116 * s, '#ffd84d', ctaPx);
  } else boldText(ctx, 'Comment your pick!', cx, ny + numR + 50 * s, '#ffffff', ctaPx);
  ctx.restore();
}

/**
 * Live race tracker: one thin lane per competitor near the bottom of the safe area, a ball on each lane
 * at its progress, the leader glowing, and a chequered finish line. Lets viewers see at a glance how
 * close the race is and how far there is to go.
 */
export function drawTrack(ctx: Ctx, track: NonNullable<HudData['track']>, o: OverlaySettings, W: number, H: number, s: number): void {
  if (!o.showScoreboard || track.length < 2) return;
  const area = safeArea(W, H, o.safeMargins);
  const n = track.length;
  const laneH = Math.max(12, Math.min(22, 120 / n)) * s;
  const pad = 12 * s;
  const tagH = 30 * s;
  const w = area.right - area.left;
  const h = n * laneH + pad * 2;
  const x0 = area.left;
  const y0 = area.bottom - h - 12 * s;
  const flagW = 18 * s;
  const lx0 = x0 + pad + laneH * 0.5;
  const lx1 = x0 + w - pad - flagW - laneH * 0.6;
  let lead = -1;
  for (let i = 0; i < n; i++) if (!track[i].out && (lead < 0 || track[i].progress > track[lead].progress)) lead = i;
  // the tracker steps aside for the finish: it fades out from 85% (the finish line and the leaders are
  // then on screen and must not be covered) and stays hidden after the result
  const lp = lead >= 0 ? track[lead].progress : 0;
  const fade = track.some((t) => t.done) ? 0 : Math.max(0, Math.min(1, (0.9 - lp) / 0.05));
  if (fade <= 0.01) return;
  ctx.save();
  ctx.globalAlpha *= fade;
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  roundRect(ctx, x0, y0, w, h, 14 * s);
  ctx.fill();
  // "LIVE" tag
  ctx.font = font(o, 'bold', 20 * s);
  const tw = ctx.measureText('LIVE').width + 34 * s;
  ctx.fillStyle = '#E11D48';
  roundRect(ctx, x0, y0 - tagH - 6 * s, tw, tagH, tagH / 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(x0 + 14 * s, y0 - 6 * s - tagH / 2, 5 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('LIVE', x0 + 24 * s, y0 - 6 * s - tagH / 2 + 1);
  // chequered finish line
  const cell = Math.max(4, (h - pad) / 8);
  const fx = x0 + w - pad - flagW;
  for (let r = 0; r * cell < h - pad; r++) {
    for (let c = 0; c < 2; c++) {
      ctx.fillStyle = (r + c) % 2 ? '#111111' : '#ffffff';
      ctx.fillRect(fx + c * (flagW / 2), y0 + pad / 2 + r * cell, flagW / 2, Math.min(cell, h - pad - r * cell));
    }
  }
  for (let i = 0; i < n; i++) {
    const tr = track[i];
    const y = y0 + pad + laneH * (i + 0.5);
    const px = lx0 + (lx1 - lx0) * clamp01(tr.progress);
    ctx.globalAlpha = tr.out ? 0.3 : 1;
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(2, laneH * 0.22);
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.beginPath();
    ctx.moveTo(lx0, y);
    ctx.lineTo(lx1, y);
    ctx.stroke();
    ctx.strokeStyle = rgba(tr.color, 0.6);
    ctx.beginPath();
    ctx.moveTo(lx0, y);
    ctx.lineTo(px, y);
    ctx.stroke();
    const isLead = i === lead && !tr.done;
    const r = laneH * (isLead ? 0.5 : 0.4);
    if (isLead) {
      ctx.shadowColor = tr.color;
      ctx.shadowBlur = 16 * s;
    }
    ctx.fillStyle = tr.color;
    ctx.beginPath();
    ctx.arc(px, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = (isLead ? 2.5 : 1.5) * s;
    ctx.strokeStyle = isLead || tr.done ? '#ffffff' : 'rgba(0,0,0,0.5)';
    ctx.stroke();
  }
  ctx.restore();
}

// ---- multi-round cards ------------------------------------------------------------------------------------------
type RoundCard = NonNullable<HudData['roundCard']>;

/** deterministic pseudo-random 0..1 from an integer */
function hash01(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export function drawRoundCard(ctx: Ctx, c: RoundCard, o: OverlaySettings, W: number, H: number, s: number): void {
  if (c.kind === 'intro') drawRoundIntro(ctx, c, o, W, H, s);
  else drawRoundResult(ctx, c, o, W, H, s);
}

/** "ROUND 2" announcement: a slanted band sweeps in, the title slams down with a flash, a shake and sparks. */
function drawRoundIntro(ctx: Ctx, c: Extract<RoundCard, { kind: 'intro' }>, o: OverlaySettings, W: number, H: number, s: number): void {
  const t = c.t;
  const fade = clamp01((c.dur - t) / 0.3);
  if (fade <= 0) return;
  const cx = W / 2;
  const cy = H * 0.42;
  const accentA = c.final ? '#FFD84D' : '#8B5CF6';
  const accentB = c.final ? '#FF8A3D' : '#22D3EE';
  const rel = t - c.slamAt;
  ctx.save();
  ctx.globalAlpha = fade;
  // dim
  ctx.fillStyle = `rgba(0,0,0,${0.45 * clamp01(t / 0.25)})`;
  ctx.fillRect(0, 0, W, H);
  // screen shake right after the slam
  if (rel > 0 && rel < 0.35) {
    const k = (1 - rel / 0.35) * 14 * s;
    ctx.translate(Math.sin(rel * 90) * k, Math.cos(rel * 75) * k * 0.6);
  }
  // slanted band sweeping in from the left
  const bandIn = easeOutBack(clamp01(t / Math.max(0.2, c.slamAt - 0.05)));
  const bandH = 330 * s;
  ctx.save();
  ctx.translate(cx + (1 - bandIn) * -W * 1.2, cy);
  ctx.rotate(-0.07);
  const g = ctx.createLinearGradient(-W, 0, W, 0);
  g.addColorStop(0, accentA);
  g.addColorStop(1, accentB);
  ctx.fillStyle = 'rgba(12,10,30,0.92)';
  ctx.fillRect(-W, -bandH / 2, W * 2, bandH);
  ctx.fillStyle = g;
  ctx.fillRect(-W, -bandH / 2 - 10 * s, W * 2, 10 * s);
  ctx.fillRect(-W, bandH / 2, W * 2, 10 * s);
  ctx.restore();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (rel >= 0) {
    // flash
    if (rel < 0.18) {
      ctx.fillStyle = `rgba(255,255,255,${0.5 * (1 - rel / 0.18)})`;
      ctx.fillRect(-50, -50, W + 100, H + 100);
    }
    // sparks flying out of the slam
    for (let i = 0; i < 22; i++) {
      const a = hash01(i + c.round * 31) * Math.PI * 2;
      const sp = (380 + hash01(i * 7 + c.round) * 520) * s;
      const d = sp * Math.min(1.2, rel) * (1 - Math.min(1.2, rel) * 0.35);
      const life = clamp01(1 - rel / 1.1);
      if (life <= 0) break;
      ctx.globalAlpha = fade * life;
      ctx.fillStyle = i % 3 === 0 ? '#ffffff' : i % 2 ? accentA : accentB;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.7, (4 + hash01(i) * 6) * s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = fade;
    // title slams from huge to its size
    const k = rel < 0.28 ? 2.4 - 1.4 * easeOutBack(rel / 0.28) : 1 + 0.03 * Math.sin(rel * 6);
    const title = c.final ? 'FINAL ROUND' : `ROUND ${c.round}`;
    const px = fitSize(ctx, o, title, 150 * s, W * 0.86);
    ctx.save();
    ctx.translate(cx, cy - 40 * s);
    ctx.scale(k, k);
    ctx.font = font(o, 'bold', px);
    ctx.shadowColor = accentA;
    ctx.shadowBlur = 36 * s;
    boldText(ctx, title, 0, 0, '#ffffff', px, c.final ? '#7a3b00' : '#2a1468');
    ctx.restore();
    ctx.shadowBlur = 0;
    // game name pill
    const nIn = easeOutBack((rel - 0.18) / 0.3);
    if (nIn > 0) {
      const label = c.name.toUpperCase();
      ctx.font = font(o, 'bold', 52 * s);
      const pw = ctx.measureText(label).width + 70 * s;
      const ph = 78 * s;
      ctx.save();
      ctx.translate(cx, cy + 82 * s);
      ctx.scale(nIn, nIn);
      const pg = ctx.createLinearGradient(-pw / 2, 0, pw / 2, 0);
      pg.addColorStop(0, accentA);
      pg.addColorStop(1, accentB);
      ctx.fillStyle = pg;
      roundRect(ctx, -pw / 2, -ph / 2, pw, ph, ph / 2);
      ctx.fill();
      boldText(ctx, label, 0, 3 * s, '#ffffff', 52 * s, 'rgba(0,0,0,0.55)');
      ctx.restore();
    }
    // round pips + subline
    const pIn = clamp01((rel - 0.3) / 0.25);
    if (pIn > 0) {
      ctx.globalAlpha = fade * pIn;
      const gap = 40 * s;
      for (let i = 0; i < c.total; i++) {
        const x = cx + (i - (c.total - 1) / 2) * gap;
        ctx.beginPath();
        ctx.arc(x, cy + 160 * s, 11 * s, 0, Math.PI * 2);
        ctx.fillStyle = i < c.round ? accentA : 'rgba(255,255,255,0.25)';
        ctx.fill();
      }
      ctx.font = font(o, '600', 36 * s);
      boldText(ctx, c.sub, cx, cy + 212 * s, '#ffffff', 36 * s, 'rgba(0,0,0,0.6)');
    }
  } else {
    // anticipation before the slam
    ctx.globalAlpha = fade * clamp01((t - 0.1) / 0.3);
    ctx.font = font(o, 'bold', 48 * s);
    boldText(ctx, c.round === 1 ? 'GET READY' : 'NEXT UP', cx, cy, '#ffffff', 48 * s);
  }
  ctx.restore();
}

/** Between rounds: who won, the points they got, and the standings with growing bars (and who is out). */
function drawRoundResult(ctx: Ctx, c: Extract<RoundCard, { kind: 'result' }>, o: OverlaySettings, W: number, H: number, s: number): void {
  const t = c.t;
  const alpha = Math.min(clamp01(t / 0.25), clamp01((c.dur - t) / 0.3));
  if (alpha <= 0) return;
  const area = safeArea(W, H, o.safeMargins);
  const cx = W / 2;
  const cardW = Math.min(W * 0.9, area.right - area.left + 60 * s);
  const n = c.standings.length;
  const rowH = 74 * s;
  const cardH = 300 * s + n * rowH + (c.eliminated ? 70 * s : 0);
  const top = H * 0.44 - cardH / 2;
  const left = cx - cardW / 2;
  const accent = c.winner?.color ?? '#FFD84D';
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(0, 0, W, H);
  const k = 0.9 + 0.1 * easeOutBack(t / 0.3);
  ctx.translate(cx, top + cardH / 2);
  ctx.scale(k, k);
  ctx.translate(-cx, -(top + cardH / 2));
  const bg = ctx.createLinearGradient(0, top, 0, top + cardH);
  bg.addColorStop(0, 'rgba(26,22,58,0.95)');
  bg.addColorStop(1, 'rgba(10,12,30,0.95)');
  ctx.fillStyle = bg;
  roundRect(ctx, left, top, cardW, cardH, 34 * s);
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 5 * s;
  ctx.shadowColor = accent;
  ctx.shadowBlur = 24 * s;
  roundRect(ctx, left, top, cardW, cardH, 34 * s);
  ctx.stroke();
  ctx.shadowBlur = 0;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let y = top + 46 * s;
  ctx.font = font(o, 'bold', 32 * s);
  boldText(ctx, `ROUND ${c.round} OF ${c.total} · ${c.name.toUpperCase()}`, cx, y, 'rgba(255,255,255,0.8)', 32 * s, 'rgba(0,0,0,0.5)');
  y += 76 * s;
  if (c.winner) {
    const wIn = easeOutBack((t - 0.1) / 0.35);
    const text = `${c.winner.label.toUpperCase()} WINS!`;
    const px = fitSize(ctx, o, text, 84 * s, cardW - 60 * s);
    ctx.save();
    ctx.translate(cx, y);
    ctx.scale(wIn, wIn);
    ctx.font = font(o, 'bold', px);
    boldText(ctx, text, 0, 0, c.winner.color, px);
    ctx.restore();
    // +points rising
    const pIn = clamp01((t - 0.35) / 0.3);
    if (pIn > 0) {
      ctx.globalAlpha = alpha * pIn;
      ctx.font = font(o, 'bold', 46 * s);
      boldText(ctx, `+${c.gained} pts`, cx, y + 62 * s - pIn * 6 * s, '#FFD84D', 46 * s);
      ctx.globalAlpha = alpha;
    }
  }
  y += 128 * s;

  // standings with bars growing from the old to the new score
  const maxPts = Math.max(1, ...c.standings.map((r) => r.points));
  const grow = clamp01((t - 0.45) / 0.9);
  const ease = 1 - Math.pow(1 - grow, 3);
  const barX = left + 210 * s;
  const barW = cardW - 210 * s - 130 * s;
  c.standings.forEach((r, i) => {
    const rIn = clamp01((t - 0.3 - i * 0.08) / 0.25);
    if (rIn <= 0) return;
    const ry = y + i * rowH;
    ctx.globalAlpha = alpha * rIn * (r.out ? 0.5 : 1);
    ctx.textAlign = 'left';
    ctx.font = font(o, 'bold', 38 * s);
    ctx.beginPath();
    ctx.arc(left + 44 * s, ry, 15 * s, 0, Math.PI * 2);
    ctx.fillStyle = r.color;
    ctx.fill();
    const lp = fitSize(ctx, o, r.label, 38 * s, 130 * s);
    ctx.font = font(o, 'bold', lp);
    boldText(ctx, r.label, left + 70 * s, ry + 2 * s, '#ffffff', lp, 'rgba(0,0,0,0.6)');
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    roundRect(ctx, barX, ry - 16 * s, barW, 32 * s, 16 * s);
    ctx.fill();
    const pts = r.before + (r.points - r.before) * ease;
    const w = Math.max(32 * s, (barW * pts) / maxPts);
    const bg2 = ctx.createLinearGradient(barX, 0, barX + w, 0);
    bg2.addColorStop(0, r.color);
    bg2.addColorStop(1, lighten(r.color, 0.35));
    ctx.fillStyle = bg2;
    roundRect(ctx, barX, ry - 16 * s, w, 32 * s, 16 * s);
    ctx.fill();
    ctx.textAlign = 'right';
    ctx.font = font(o, 'bold', 36 * s);
    boldText(ctx, `${Math.round(pts)}`, left + cardW - 40 * s, ry + 2 * s, '#ffffff', 36 * s, 'rgba(0,0,0,0.6)');
    if (r.out && t > 1.2) {
      ctx.textAlign = 'center';
      const sk = easeOutBack((t - 1.2) / 0.25);
      ctx.save();
      ctx.translate(barX + barW / 2, ry);
      ctx.rotate(-0.12);
      ctx.scale(sk, sk);
      ctx.globalAlpha = alpha;
      ctx.font = font(o, 'bold', 40 * s);
      boldText(ctx, 'OUT', 0, 2 * s, '#F43F5E', 40 * s, '#3a0010');
      ctx.restore();
    }
  });
  ctx.globalAlpha = alpha;
  if (c.eliminated && t > 1.2) {
    ctx.textAlign = 'center';
    ctx.globalAlpha = alpha * clamp01((t - 1.2) / 0.3);
    ctx.font = font(o, 'bold', 38 * s);
    boldText(ctx, `${c.eliminated.label} ${c.eliminated.label.includes(' & ') ? 'are' : 'is'} eliminated!`, cx, y + n * rowH + 20 * s, c.eliminated.color, 38 * s);
  }
  ctx.restore();
}
