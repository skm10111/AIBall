import { ELEMENT_COLOR, RARITY_COLOR, type Element, type Skill } from './skills';

/**
 * Permanent skill icons, drawn as vectors (no emoji fonts: the offline renderer has none): a badge in
 * the element colour with the element glyph, a rarity ring (double for mythical) and a corner tag with
 * the operation type (+ − × %). The same skill always looks the same in every episode.
 */
export function drawSkillIcon(ctx: CanvasRenderingContext2D, s: Skill, x: number, y: number, size: number, glow = 0): void {
  const r = size / 2;
  const ec = ELEMENT_COLOR[s.element];
  const rc = RARITY_COLOR[s.rarity];
  ctx.save();
  ctx.translate(x, y);
  if (glow > 0) {
    ctx.fillStyle = withAlpha(rc, 0.28 * glow);
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.45, 0, Math.PI * 2);
    ctx.fill();
  }
  // badge
  const g = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r);
  g.addColorStop(0, withAlpha(ec, 0.95));
  g.addColorStop(1, '#141024');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  // rarity ring
  ctx.strokeStyle = rc;
  ctx.lineWidth = Math.max(2, size * 0.09);
  ctx.beginPath();
  ctx.arc(0, 0, r - ctx.lineWidth / 2, 0, Math.PI * 2);
  ctx.stroke();
  if (s.rarity === 'mythical' || s.rarity === 'legendary') {
    ctx.lineWidth = Math.max(1.5, size * 0.035);
    ctx.strokeStyle = s.rarity === 'mythical' ? '#ffffff' : withAlpha('#fff6c8', 0.8);
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.12, 0, Math.PI * 2);
    ctx.stroke();
  }
  // glyph
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#ffffff';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  glyph(ctx, s.element, r * 0.56);
  // operation tag
  const tr = r * 0.36;
  ctx.fillStyle = '#0d0a1a';
  ctx.beginPath();
  ctx.arc(r * 0.72, r * 0.72, tr, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = rc;
  ctx.lineWidth = Math.max(1.5, size * 0.04);
  ctx.stroke();
  ctx.fillStyle = s.op.kind === 'sub' || (s.op.kind === 'mul' && s.op.v < 1) || (s.op.kind === 'pct' && s.op.v < 0) ? '#ff6b6b' : '#ffffff';
  ctx.font = `bold ${Math.round(tr * 1.5)}px Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const sym = s.op.kind === 'add' ? '+' : s.op.kind === 'sub' ? '−' : s.op.kind === 'mul' ? '×' : '%';
  ctx.fillText(sym, r * 0.72, r * 0.74);
  ctx.restore();
}

function glyph(ctx: CanvasRenderingContext2D, e: Element, g: number): void {
  ctx.lineWidth = Math.max(1.5, g * 0.2);
  ctx.beginPath();
  switch (e) {
    case 'flame':
      ctx.moveTo(0, -g);
      ctx.bezierCurveTo(g * 0.9, -g * 0.2, g * 0.75, g * 0.9, 0, g);
      ctx.bezierCurveTo(-g * 0.75, g * 0.9, -g * 0.9, -g * 0.1, -g * 0.2, -g * 0.35);
      ctx.bezierCurveTo(-g * 0.15, 0, 0, -g * 0.4, 0, -g);
      ctx.fill();
      break;
    case 'frost':
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI) / 3;
        ctx.moveTo(Math.cos(a) * g, Math.sin(a) * g);
        ctx.lineTo(-Math.cos(a) * g, -Math.sin(a) * g);
      }
      ctx.stroke();
      break;
    case 'storm':
      ctx.moveTo(g * 0.2, -g);
      ctx.lineTo(-g * 0.55, g * 0.1);
      ctx.lineTo(-g * 0.02, g * 0.1);
      ctx.lineTo(-g * 0.25, g);
      ctx.lineTo(g * 0.6, -g * 0.15);
      ctx.lineTo(g * 0.05, -g * 0.15);
      ctx.closePath();
      ctx.fill();
      break;
    case 'nature':
      ctx.moveTo(-g * 0.8, g * 0.8);
      ctx.quadraticCurveTo(-g * 0.9, -g * 0.9, g * 0.85, -g * 0.85);
      ctx.quadraticCurveTo(g * 0.9, g * 0.9, -g * 0.8, g * 0.8);
      ctx.fill();
      break;
    case 'shadow':
      ctx.arc(0, 0, g, Math.PI * 0.25, Math.PI * 1.75);
      ctx.arc(g * 0.45, 0, g * 0.75, Math.PI * 1.55, Math.PI * 0.45, true);
      ctx.fill();
      break;
    case 'light':
      for (let i = 0; i < 10; i++) {
        const a = (i * Math.PI) / 5 - Math.PI / 2;
        const rr = i % 2 ? g * 0.42 : g;
        if (i) ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
        else ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.fill();
      break;
    case 'arcane':
      ctx.moveTo(0, -g);
      ctx.lineTo(g * 0.7, 0);
      ctx.lineTo(0, g);
      ctx.lineTo(-g * 0.7, 0);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, g * 0.25, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'iron':
      ctx.moveTo(0, -g);
      ctx.lineTo(g * 0.85, -g * 0.55);
      ctx.lineTo(g * 0.7, g * 0.35);
      ctx.lineTo(0, g);
      ctx.lineTo(-g * 0.7, g * 0.35);
      ctx.lineTo(-g * 0.85, -g * 0.55);
      ctx.closePath();
      ctx.fill();
      break;
    case 'wind':
      for (let i = 0; i < 3; i++) {
        const y = (i - 1) * g * 0.6;
        ctx.moveTo(-g * 0.9, y);
        ctx.lineTo(g * (0.3 + 0.2 * (i % 2)), y);
        ctx.arc(g * (0.3 + 0.2 * (i % 2)), y - g * 0.22, g * 0.22, Math.PI / 2, -Math.PI, true);
      }
      ctx.stroke();
      break;
    case 'dark': {
      // an eye of darkness: almond outline with a slit pupil
      ctx.moveTo(-g, 0);
      ctx.quadraticCurveTo(0, -g * 1.05, g, 0);
      ctx.quadraticCurveTo(0, g * 1.05, -g, 0);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(0, 0, g * 0.18, g * 0.45, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    default:
      // tide: a drop
      ctx.moveTo(0, -g);
      ctx.bezierCurveTo(g * 0.25, -g * 0.4, g * 0.75, 0, g * 0.75, g * 0.3);
      ctx.arc(0, g * 0.3, g * 0.75, 0, Math.PI);
      ctx.bezierCurveTo(-g * 0.75, 0, -g * 0.25, -g * 0.4, 0, -g);
      ctx.fill();
      break;
  }
}

export function withAlpha(hex: string, a: number): string {
  const h = hex.replace('#', '');
  const n = parseInt(
    h.length === 3
      ? h
          .split('')
          .map((c) => c + c)
          .join('')
      : h,
    16,
  );
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a))})`;
}
