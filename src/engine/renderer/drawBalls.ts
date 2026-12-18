import type { Ball } from '../physics/ball';
import type { RenderAssets, Surface } from '../../types/simulation';
import { rgba } from '../../utils/color';

const TAU = Math.PI * 2;
const tmp = { x: 0, y: 0 };
/** [start fraction, end fraction, alpha, width factor] of the trail, newest first */
const TRAIL_LAYERS: Array<[number, number, number, number]> = [
  [0, 0.34, 0.42, 0.85],
  [0.34, 0.67, 0.24, 0.55],
  [0.67, 1, 0.1, 0.3],
];

function glowSprite(assets: RenderAssets, color: string, r: number, strength: number): { s: Surface; size: number } {
  const rb = Math.max(2, Math.round(r));
  const st = Math.round(strength * 10) / 10;
  const key = `glow|${color}|${rb}|${st}`;
  const outer = rb * (1.6 + 1.6 * st);
  const size = Math.ceil(outer * 2);
  let s = assets.cache.get(key);
  if (!s) {
    s = assets.createSurface(size, size);
    const g = s.ctx.createRadialGradient(size / 2, size / 2, rb * 0.6, size / 2, size / 2, outer);
    g.addColorStop(0, rgba(color, 0.55 * Math.min(1, 0.4 + st)));
    g.addColorStop(0.4, rgba(color, 0.18 * Math.min(1.5, 0.5 + st)));
    g.addColorStop(1, rgba(color, 0));
    s.ctx.fillStyle = g;
    s.ctx.fillRect(0, 0, size, size);
    assets.cache.set(key, s);
  }
  return { s, size };
}

export interface BallDrawOptions {
  glow: boolean;
  glowStrength: number;
  trails: boolean;
  trailLength: number;
}

/** Draws trails, glow and balls batched by colour (one fill per colour), so thousands of balls stay cheap. */
export function drawBalls(ctx: CanvasRenderingContext2D, balls: Ball[], opts: BallDrawOptions, assets: RenderAssets): void {
  const groups = new Map<string, Ball[]>();
  for (const b of balls) {
    let g = groups.get(b.color);
    if (!g) groups.set(b.color, (g = []));
    g.push(b);
  }

  if (opts.trails && opts.trailLength > 1) {
    // tapered streaks drawn as 3 polyline layers per colour (newest = widest / most opaque).
    // Few large strokes are much cheaper to rasterise than one stroke per trail segment.
    const len = Math.min(40, Math.floor(opts.trailLength));
    const prev = ctx.globalAlpha;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const [color, list] of groups) {
      ctx.strokeStyle = color;
      const r0 = list[0].r;
      for (let layer = TRAIL_LAYERS.length - 1; layer >= 0; layer--) {
        const [from, to, alpha, width] = TRAIL_LAYERS[layer];
        const k0 = Math.floor(from * len);
        const k1 = Math.max(k0 + 1, Math.ceil(to * len));
        ctx.globalAlpha = alpha;
        ctx.lineWidth = 2 * r0 * width;
        ctx.beginPath();
        let any = false;
        for (const b of list) {
          if (b.trailCount <= k0) continue;
          if (k0 === 0) ctx.moveTo(b.x, b.y);
          else {
            b.trailPoint(k0 - 1, tmp);
            ctx.moveTo(tmp.x, tmp.y);
          }
          for (let k = k0; k < k1 && b.trailPoint(k, tmp); k++) ctx.lineTo(tmp.x, tmp.y);
          any = true;
        }
        if (any) ctx.stroke();
      }
    }
    ctx.globalAlpha = prev;
  }

  if (opts.glow && opts.glowStrength > 0) {
    for (const [color, list] of groups) {
      for (const b of list) {
        const { s, size } = glowSprite(assets, color, b.r, opts.glowStrength);
        ctx.drawImage(s.canvas, b.x - size / 2, b.y - size / 2, size, size);
      }
    }
  }

  for (const [color, list] of groups) {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (const b of list) {
      if (b.squash > 0.01) {
        const sx = 1 + b.squash * 0.9;
        const sy = 1 - b.squash;
        ctx.moveTo(b.x + b.r * sx, b.y);
        ctx.ellipse(b.x, b.y, b.r * sx, b.r * sy, 0, 0, TAU);
      } else {
        ctx.moveTo(b.x + b.r, b.y);
        ctx.arc(b.x, b.y, b.r, 0, TAU);
      }
    }
    ctx.fill();
  }

  // subtle highlight for a glossy look
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.beginPath();
  for (const b of balls) {
    if (b.r < 4) continue;
    const hr = b.r * 0.32;
    const hx = b.x - b.r * 0.32;
    const hy = b.y - b.r * 0.32 * (1 - b.squash);
    ctx.moveTo(hx + hr, hy);
    ctx.arc(hx, hy, hr, 0, TAU);
  }
  ctx.fill();
}
