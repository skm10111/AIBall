/**
 * Cheap "neon" glow without shadowBlur. A blur in Skia/Canvas costs time in proportion to the covered area,
 * which made 1080p+ frames slow. Here a few wide, transparent strokes are layered under the core stroke.
 */
const HALO: Array<[number, number]> = [
  [22, 0.05],
  [13, 0.09],
  [7, 0.16],
];

export function glowStroke(ctx: CanvasRenderingContext2D, color: string, width: number, strength: number, path: () => void): void {
  ctx.strokeStyle = color;
  if (strength > 0) {
    const prev = ctx.globalAlpha;
    for (const [extra, alpha] of HALO) {
      ctx.globalAlpha = prev * Math.min(1, alpha * (0.6 + strength));
      ctx.lineWidth = width + extra * strength * 2;
      path();
      ctx.stroke();
    }
    ctx.globalAlpha = prev;
  }
  ctx.lineWidth = width;
  path();
  ctx.stroke();
}

/** Glow halo for a filled circle. */
export function glowCircle(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, r: number, strength: number): void {
  if (strength <= 0) return;
  const prev = ctx.globalAlpha;
  ctx.fillStyle = color;
  for (const [extra, alpha] of HALO) {
    ctx.globalAlpha = prev * Math.min(1, alpha * (0.6 + strength));
    ctx.beginPath();
    ctx.arc(x, y, r + extra * strength * 1.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = prev;
}

/** Glow halo for an axis-aligned rectangle. */
export function glowRect(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, w: number, h: number, strength: number): void {
  if (strength <= 0) return;
  const prev = ctx.globalAlpha;
  ctx.fillStyle = color;
  for (const [extra, alpha] of HALO) {
    const e = extra * strength;
    ctx.globalAlpha = prev * Math.min(1, alpha * (0.6 + strength));
    ctx.fillRect(x - e, y - e, w + 2 * e, h + 2 * e);
  }
  ctx.globalAlpha = prev;
}
