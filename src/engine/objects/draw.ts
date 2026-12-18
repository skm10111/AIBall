import type { Body } from '../rigid/body';
import type { AppearanceSettings } from '../../types/settings';
import type { RenderAssets, Surface } from '../../types/simulation';
import { darken, lighten, rgba } from '../../utils/color';
import { OBJECTS } from './objects';
import type { ObjectKind } from '../../types/templateParams';
import type { PolyShape } from '../rigid/shapes';

const TAU = Math.PI * 2;
type Ctx = CanvasRenderingContext2D;
type Style = AppearanceSettings['objectStyle'];

// ---- fills ------------------------------------------------------------------------------------------------
function paint(ctx: Ctx, path: () => void, color: string, r: number, style: Style): void {
  path();
  if (style === 'outline') {
    ctx.fillStyle = rgba(color, 0.2);
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, r * 0.14);
    ctx.strokeStyle = color;
    ctx.stroke();
    return;
  }
  if (style === 'flat') {
    ctx.fillStyle = color;
  } else {
    const g = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r * 1.25);
    g.addColorStop(0, lighten(color, style === 'glossy' ? 0.45 : 0.3));
    g.addColorStop(0.55, color);
    g.addColorStop(1, darken(color, 0.35));
    ctx.fillStyle = g;
  }
  ctx.fill();
  if (style === 'glossy') {
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.3, -r * 0.38, r * 0.34, r * 0.2, -0.6, 0, TAU);
    ctx.fill();
  }
}

function circlePath(ctx: Ctx, r: number): () => void {
  return () => {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
  };
}

function polyPath(ctx: Ctx, v: number[]): () => void {
  return () => {
    ctx.beginPath();
    ctx.moveTo(v[0], v[1]);
    for (let i = 2; i < v.length; i += 2) ctx.lineTo(v[i], v[i + 1]);
    ctx.closePath();
  };
}

function starPath(ctx: Ctx, r: number, points = 5, inner = 0.46): () => void {
  return () => {
    ctx.beginPath();
    for (let i = 0; i < points * 2; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / points;
      const rr = i % 2 === 0 ? r * 1.12 : r * 1.12 * inner;
      if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
      else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath();
  };
}

function facets(ctx: Ctx, v: number[], color: string): void {
  ctx.strokeStyle = rgba(lighten(color, 0.6), 0.55);
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (let i = 0; i < v.length; i += 2) {
    ctx.moveTo(0, 0);
    ctx.lineTo(v[i], v[i + 1]);
  }
  ctx.stroke();
}

function dots(ctx: Ctx, r: number, n: number, color: string, size: number, seed: number): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const a = (i * 2.399 + seed) % TAU;
    const d = r * 0.75 * Math.sqrt(((i * 0.618 + seed * 0.1) % 1) || 0.5);
    const x = Math.cos(a) * d;
    const y = Math.sin(a) * d;
    ctx.moveTo(x + size, y);
    ctx.arc(x, y, size, 0, TAU);
  }
  ctx.fill();
}

function leaf(ctx: Ctx, x: number, y: number, s: number, color: string, angle = -0.6): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(s * 0.6, 0, s * 0.6, s * 0.28, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function stem(ctx: Ctx, r: number): void {
  ctx.strokeStyle = '#5d4037';
  ctx.lineWidth = Math.max(1.5, r * 0.09);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.85);
  ctx.quadraticCurveTo(r * 0.05, -r * 1.1, r * 0.18, -r * 1.2);
  ctx.stroke();
}

// ---- decorated objects ------------------------------------------------------------------------------------
function drawFruit(ctx: Ctx, r: number, tag: number, color: string, color2: string, style: Style): void {
  switch (tag) {
    case 2: {
      // grape: cluster
      const s = style === 'outline' ? 'gradient' : style;
      for (const [x, y] of [
        [-0.35, -0.3],
        [0.35, -0.3],
        [0, 0.05],
        [-0.38, 0.38],
        [0.38, 0.38],
        [0, -0.62],
        [0, 0.65],
      ]) {
        ctx.save();
        ctx.translate(x * r, y * r);
        paint(ctx, circlePath(ctx, r * 0.36), color, r * 0.36, s);
        ctx.restore();
      }
      leaf(ctx, 0, -r * 0.9, r * 0.5, color2);
      return;
    }
    case 6: {
      // pineapple
      ctx.fillStyle = color2;
      for (let k = -2; k <= 2; k++) {
        ctx.beginPath();
        ctx.ellipse(k * r * 0.18, -r * 0.95, r * 0.12, r * 0.4, k * 0.25, 0, TAU);
        ctx.fill();
      }
      paint(ctx, () => {
        ctx.beginPath();
        ctx.ellipse(0, r * 0.08, r * 0.78, r * 0.92, 0, 0, TAU);
      }, color, r, style);
      ctx.strokeStyle = darken(color, 0.35);
      ctx.lineWidth = Math.max(1, r * 0.05);
      ctx.beginPath();
      for (let k = -3; k <= 3; k++) {
        ctx.moveTo(k * r * 0.3 - r * 0.6, -r * 0.7);
        ctx.lineTo(k * r * 0.3 + r * 0.6, r * 0.95);
        ctx.moveTo(k * r * 0.3 + r * 0.6, -r * 0.7);
        ctx.lineTo(k * r * 0.3 - r * 0.6, r * 0.95);
      }
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(0, r * 0.08, r * 0.78, r * 0.92, 0, 0, TAU);
      ctx.clip();
      ctx.stroke();
      ctx.restore();
      return;
    }
    case 8: {
      // watermelon: dark green with stripes
      paint(ctx, circlePath(ctx, r), color, r, style);
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.clip();
      ctx.strokeStyle = darken(color, 0.4);
      ctx.lineWidth = r * 0.16;
      for (let k = -2; k <= 2; k++) {
        ctx.beginPath();
        ctx.moveTo(k * r * 0.42, -r);
        ctx.bezierCurveTo(k * r * 0.42 + r * 0.2, -r * 0.3, k * r * 0.42 - r * 0.2, r * 0.3, k * r * 0.42, r);
        ctx.stroke();
      }
      ctx.restore();
      return;
    }
    default:
      break;
  }
  paint(ctx, circlePath(ctx, r), color, r, style);
  if (tag === 1) {
    dots(ctx, r * 0.9, 14, 'rgba(255,240,170,0.9)', Math.max(1, r * 0.05), 3);
    ctx.fillStyle = color2;
    for (let k = 0; k < 5; k++) leaf(ctx, 0, -r * 0.85, r * 0.45, color2, -Math.PI / 2 + (k - 2) * 0.55);
  } else if (tag === 3) {
    dots(ctx, r, 18, rgba(darken(color, 0.25), 0.5), Math.max(0.8, r * 0.035), 1);
    leaf(ctx, 0, -r * 0.9, r * 0.5, color2);
  } else if (tag === 5) {
    ctx.strokeStyle = rgba(darken(color, 0.3), 0.7);
    ctx.lineWidth = Math.max(1, r * 0.05);
    ctx.beginPath();
    ctx.arc(r * 0.9, 0, r * 1.1, Math.PI * 0.75, Math.PI * 1.25);
    ctx.stroke();
    leaf(ctx, 0, -r * 0.9, r * 0.5, color2);
  } else if (tag === 7) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.clip();
    ctx.strokeStyle = rgba('#ffffff', 0.45);
    ctx.lineWidth = Math.max(1, r * 0.035);
    ctx.beginPath();
    for (let k = -4; k <= 4; k++) {
      ctx.moveTo(k * r * 0.25, -r);
      ctx.lineTo(k * r * 0.25 + r * 0.3, r);
      ctx.moveTo(-r, k * r * 0.25);
      ctx.lineTo(r, k * r * 0.25 - r * 0.3);
    }
    ctx.stroke();
    ctx.restore();
  } else {
    stem(ctx, r);
    leaf(ctx, r * 0.1, -r * 1.05, r * 0.45, color2);
  }
}

function drawPlanet(ctx: Ctx, r: number, tag: number, color: string, color2: string, style: Style): void {
  const t = tag % 7;
  if (t === 5) {
    // star with rays
    ctx.fillStyle = rgba(color, 0.35);
    starPath(ctx, r * 1.25, 8, 0.6)();
    ctx.fill();
    paint(ctx, circlePath(ctx, r * 0.85), color, r, style === 'outline' ? 'gradient' : style);
    return;
  }
  if (t === 6) {
    // galaxy spiral
    ctx.fillStyle = rgba(color, 0.25);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = color2;
    ctx.lineWidth = Math.max(1.5, r * 0.12);
    ctx.lineCap = 'round';
    for (let arm = 0; arm < 3; arm++) {
      ctx.beginPath();
      for (let k = 0; k <= 20; k++) {
        const a = arm * ((TAU) / 3) + k * 0.22;
        const d = (k / 20) * r * 0.95;
        if (k === 0) ctx.moveTo(Math.cos(a) * d, Math.sin(a) * d);
        else ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d);
      }
      ctx.stroke();
    }
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.18, 0, TAU);
    ctx.fill();
    return;
  }
  if (t === 4) {
    // ringed giant: back half of the ring, planet, front half
    ctx.strokeStyle = rgba(lighten(color2, 0.3), 0.9);
    ctx.lineWidth = Math.max(1.5, r * 0.12);
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.35, r * 0.38, -0.35, Math.PI, TAU);
    ctx.stroke();
  }
  paint(ctx, circlePath(ctx, r), color, r, style);
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.clip();
  if (t === 0 || t === 1 || t === 2) {
    dots(ctx, r, t === 0 ? 10 : 6, rgba(color2, 0.7), r * (t === 0 ? 0.08 : 0.16), t + 2);
  } else if (t === 3) {
    ctx.fillStyle = color2;
    for (let k = 0; k < 4; k++) {
      ctx.beginPath();
      ctx.ellipse(Math.cos(k * 1.7) * r * 0.45, Math.sin(k * 2.3) * r * 0.45, r * 0.32, r * 0.2, k, 0, TAU);
      ctx.fill();
    }
  } else if (t === 4) {
    ctx.strokeStyle = rgba(color2, 0.6);
    ctx.lineWidth = r * 0.14;
    for (let k = -2; k <= 2; k++) {
      ctx.beginPath();
      ctx.moveTo(-r, k * r * 0.35);
      ctx.lineTo(r, k * r * 0.35 + r * 0.1);
      ctx.stroke();
    }
  }
  ctx.restore();
  if (t === 4) {
    ctx.strokeStyle = rgba(lighten(color2, 0.3), 0.9);
    ctx.lineWidth = Math.max(1.5, r * 0.12);
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.35, r * 0.38, -0.35, 0, Math.PI);
    ctx.stroke();
  }
}

function drawCandy(ctx: Ctx, r: number, tag: number, color: string, color2: string, style: Style): void {
  if (tag === 5 || tag === 6) {
    // cupcake / cake
    ctx.fillStyle = darken(color2, 0.15);
    ctx.beginPath();
    ctx.moveTo(-r * 0.75, 0);
    ctx.lineTo(r * 0.75, 0);
    ctx.lineTo(r * 0.55, r * 0.95);
    ctx.lineTo(-r * 0.55, r * 0.95);
    ctx.closePath();
    ctx.fill();
    paint(ctx, () => {
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.1, r * 0.95, r * 0.75, 0, Math.PI, TAU);
      ctx.closePath();
    }, color, r, style);
    ctx.fillStyle = '#e63946';
    ctx.beginPath();
    ctx.arc(0, -r * 0.88, r * 0.18, 0, TAU);
    ctx.fill();
    return;
  }
  paint(ctx, circlePath(ctx, r), color, r, style);
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.98, 0, TAU);
  ctx.clip();
  ctx.strokeStyle = color2;
  ctx.lineWidth = r * (0.18 + (tag % 3) * 0.04);
  const arms = 3 + (tag % 3);
  for (let k = 0; k < arms; k++) {
    ctx.beginPath();
    ctx.arc(r * 0.5, 0, r * 0.5, Math.PI, TAU);
    ctx.stroke();
    ctx.rotate(TAU / arms);
  }
  ctx.restore();
  if (tag === 3) {
    ctx.strokeStyle = '#f5f5f5';
    ctx.lineWidth = r * 0.14;
    ctx.beginPath();
    ctx.moveTo(0, r);
    ctx.lineTo(0, r * 1.7);
    ctx.stroke();
  }
}

function drawFlower(ctx: Ctx, r: number, tag: number, color: string, color2: string, style: Style): void {
  if (tag <= 2) {
    paint(ctx, () => {
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.75, r, 0, 0, TAU);
    }, color, r, style);
    if (tag >= 1) leaf(ctx, 0, -r * 0.8, r * 0.7, color2);
    return;
  }
  const petals = tag === 5 ? 14 : tag === 6 ? 8 : 10;
  ctx.fillStyle = color;
  for (let k = 0; k < petals; k++) {
    ctx.save();
    ctx.rotate((k * TAU) / petals);
    ctx.beginPath();
    ctx.ellipse(r * 0.55, 0, r * 0.45, r * (tag === 6 ? 0.3 : 0.18), 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  paint(ctx, circlePath(ctx, r * 0.4), color2, r * 0.4, style === 'outline' ? 'gradient' : style);
}

function drawEmoji(ctx: Ctx, r: number, tag: number, color: string, color2: string, style: Style): void {
  paint(ctx, circlePath(ctx, r), color, r, style);
  ctx.fillStyle = color2;
  ctx.strokeStyle = color2;
  const e = tag % 7;
  // eyes
  ctx.beginPath();
  if (e === 4) {
    ctx.lineWidth = r * 0.1;
    ctx.moveTo(-r * 0.5, -r * 0.2);
    ctx.lineTo(-r * 0.2, -r * 0.3);
    ctx.moveTo(r * 0.5, -r * 0.2);
    ctx.lineTo(r * 0.2, -r * 0.3);
    ctx.stroke();
  } else {
    const er = r * (e === 3 ? 0.17 : 0.12);
    ctx.arc(-r * 0.33, -r * 0.2, er, 0, TAU);
    ctx.moveTo(r * 0.33 + er, -r * 0.2);
    ctx.arc(r * 0.33, -r * 0.2, er, 0, TAU);
    ctx.fill();
  }
  // mouth
  ctx.lineWidth = Math.max(1.5, r * 0.1);
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (e === 1 || e === 3) ctx.arc(0, r * 0.25, r * 0.22, 0, TAU);
  else if (e === 2) {
    ctx.moveTo(-r * 0.3, r * 0.38);
    ctx.lineTo(r * 0.3, r * 0.38);
  } else ctx.arc(0, r * 0.08, r * 0.45, 0.2 * Math.PI, 0.8 * Math.PI);
  if (e === 1 || e === 3) ctx.fill();
  else ctx.stroke();
  if (e === 6) {
    // crown
    ctx.fillStyle = '#ffd700';
    ctx.beginPath();
    ctx.moveTo(-r * 0.5, -r * 0.78);
    ctx.lineTo(-r * 0.5, -r * 1.2);
    ctx.lineTo(-r * 0.25, -r * 0.95);
    ctx.lineTo(0, -r * 1.3);
    ctx.lineTo(r * 0.25, -r * 0.95);
    ctx.lineTo(r * 0.5, -r * 1.2);
    ctx.lineTo(r * 0.5, -r * 0.78);
    ctx.closePath();
    ctx.fill();
  }
}

function drawBubble(ctx: Ctx, r: number, color: string): void {
  const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
  g.addColorStop(0, rgba('#ffffff', 0.15));
  g.addColorStop(0.75, rgba(color, 0.22));
  g.addColorStop(1, rgba(color, 0.65));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = rgba(lighten(color, 0.5), 0.9);
  ctx.lineWidth = Math.max(1, r * 0.06);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.35, -r * 0.42, r * 0.22, r * 0.12, -0.7, 0, TAU);
  ctx.fill();
}

function drawOrb(ctx: Ctx, r: number, color: string): void {
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.35, lighten(color, 0.3));
  g.addColorStop(0.8, color);
  g.addColorStop(1, rgba(color, 0.4));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = rgba('#ffffff', 0.6);
  ctx.lineWidth = Math.max(1, r * 0.06);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.7, -0.4, 1.4);
  ctx.stroke();
}

/** Draws an object of `kind` with nominal radius r, centred at the origin (unrotated). */
export function drawObjectShape(ctx: Ctx, kind: string, deco: string, tag: number, r: number, color: string, color2: string, style: Style): void {
  switch (deco) {
    case 'fruit':
      drawFruit(ctx, r, tag, color, color2, style);
      return;
    case 'space':
      drawPlanet(ctx, r, tag, color, color2, style);
      return;
    case 'candy':
      if (kind === 'ring') break;
      drawCandy(ctx, r, tag, color, color2, style);
      return;
    case 'flowers':
      drawFlower(ctx, r, tag, color, color2, style);
      return;
    case 'creatures':
      drawEmoji(ctx, r, tag, color, color2, style);
      return;
    case 'bubbles':
      drawBubble(ctx, r, color);
      return;
    case 'orbs':
      drawOrb(ctx, r, color);
      return;
    default:
      break;
  }
  const def = OBJECTS[kind as ObjectKind];
  switch (kind) {
    case 'fruit':
      drawFruit(ctx, r, tag % 9, color, color2 || '#3fa34d', style);
      return;
    case 'planet':
      drawPlanet(ctx, r, tag % 7, color, color2 || darken(color, 0.4), style);
      return;
    case 'candy':
      drawCandy(ctx, r, tag % 5, color, color2 || '#ffffff', style);
      return;
    case 'emoji':
      drawEmoji(ctx, r, tag % 7, color, color2 || '#1b1b2f', style);
      return;
    case 'bubble':
      drawBubble(ctx, r, color);
      return;
    case 'ring': {
      ctx.save();
      paint(ctx, () => {
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, TAU);
        ctx.arc(0, 0, r * 0.45, 0, TAU, true);
      }, color, r, style);
      ctx.restore();
      return;
    }
    case 'star':
      paint(ctx, starPath(ctx, r), color, r, style);
      return;
    case 'circle':
      paint(ctx, circlePath(ctx, r), color, r, style);
      return;
    default: {
      if (!def) {
        paint(ctx, circlePath(ctx, r), color, r, style);
        return;
      }
      const s = def.shape(r) as PolyShape;
      paint(ctx, polyPath(ctx, s.v), color, r, style);
      if (kind === 'diamond' || kind === 'crystal' || deco === 'gems') facets(ctx, s.v, color);
    }
  }
}

// ---- sprite cache + batch drawing -------------------------------------------------------------------------
function sprite(assets: RenderAssets, b: Body, style: Style, pr: number): { s: Surface; size: number; r: number } {
  const r = b.size;
  const key = `obj|${b.kind}|${b.deco}|${b.tag}|${b.color}|${b.color2}|${Math.round(r * pr * 2) / 2}|${style}|${pr}`;
  const size = Math.ceil(r * 3.4 * pr) + 4;
  let s = assets.cache.get(key);
  if (!s) {
    s = assets.createSurface(size, size);
    const c = s.ctx;
    c.save();
    c.translate(size / 2, size / 2);
    c.scale(pr, pr);
    drawObjectShape(c, b.kind, b.deco, b.tag, r, b.color, b.color2, style);
    c.restore();
    assets.cache.set(key, s);
    if (assets.cache.size > 4000) {
      // keep memory bounded: drop the oldest object sprites
      let n = 0;
      for (const k of assets.cache.keys()) {
        if (k.startsWith('obj|')) assets.cache.delete(k);
        if (++n > 1500) break;
      }
    }
  }
  return { s, size, r };
}

function glowSprite(assets: RenderAssets, color: string, r: number, strength: number, pr: number): { s: Surface; size: number } {
  const rb = Math.max(2, Math.round(r));
  const st = Math.round(strength * 10) / 10;
  const key = `oglow|${color}|${rb}|${st}|${pr}`;
  const outer = rb * (1.5 + 1.4 * st);
  const size = Math.ceil(outer * 2 * pr);
  let s = assets.cache.get(key);
  if (!s) {
    s = assets.createSurface(size, size);
    const g = s.ctx.createRadialGradient(size / 2, size / 2, rb * 0.6 * pr, size / 2, size / 2, outer * pr);
    g.addColorStop(0, rgba(color, 0.5 * Math.min(1, 0.4 + st)));
    g.addColorStop(0.45, rgba(color, 0.16 * Math.min(1.5, 0.5 + st)));
    g.addColorStop(1, rgba(color, 0));
    s.ctx.fillStyle = g;
    s.ctx.fillRect(0, 0, size, size);
    assets.cache.set(key, s);
  }
  return { s, size: size / pr };
}

const tmp = { x: 0, y: 0 };

/** Presentation options for competitor ("hero") bodies — drawing only, collisions are never changed. */
export interface HeroLook {
  isHero: (b: Body) => boolean;
  /** visual size factor */
  scale: number;
  /** glossy marble shading + soft contact shadow (round objects) */
  marble: boolean;
  /** speed-dependent tapered motion trail */
  speedTrails: boolean;
}

/** cached marble overlay: rim shading + specular highlight, drawn over a round sprite */
function marbleSprite(assets: RenderAssets, r: number, pr: number): { s: Surface; size: number } {
  const key = `marble|${Math.round(r * pr)}`;
  const size = Math.ceil(r * 2 * pr) + 2;
  let s = assets.cache.get(key);
  if (!s) {
    s = assets.createSurface(size, size);
    const c = s.ctx;
    const R = r * pr;
    const m = size / 2;
    const rim = c.createRadialGradient(m - R * 0.25, m - R * 0.3, R * 0.2, m, m, R);
    rim.addColorStop(0, 'rgba(0,0,0,0)');
    rim.addColorStop(0.7, 'rgba(0,0,0,0.05)');
    rim.addColorStop(1, 'rgba(0,0,0,0.38)');
    c.fillStyle = rim;
    c.beginPath();
    c.arc(m, m, R, 0, TAU);
    c.fill();
    const hl = c.createRadialGradient(m - R * 0.38, m - R * 0.42, 0, m - R * 0.38, m - R * 0.42, R * 0.5);
    hl.addColorStop(0, 'rgba(255,255,255,0.85)');
    hl.addColorStop(0.35, 'rgba(255,255,255,0.35)');
    hl.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = hl;
    c.beginPath();
    c.arc(m, m, R, 0, TAU);
    c.fill();
    // thin bright rim light at the bottom right
    c.strokeStyle = 'rgba(255,255,255,0.22)';
    c.lineWidth = Math.max(1, R * 0.06);
    c.beginPath();
    c.arc(m, m, R * 0.9, 0.1, 1.3);
    c.stroke();
    assets.cache.set(key, s);
  }
  return { s, size: size / pr };
}

function drawSpeedTrail(ctx: Ctx, b: Body, r: number): void {
  const speed = b.speed;
  const n = Math.max(0, Math.min(14, Math.floor(speed / 70)));
  if (n < 2 || b.trailCount < 2) return;
  let px = b.x;
  let py = b.y;
  const prev = ctx.globalAlpha;
  ctx.lineCap = 'round';
  ctx.strokeStyle = b.color;
  for (let k = 0; k < n && b.trailPoint(k, tmp); k++) {
    const f = 1 - k / n;
    ctx.globalAlpha = prev * 0.35 * f;
    ctx.lineWidth = r * 1.5 * f;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(tmp.x, tmp.y);
    ctx.stroke();
    px = tmp.x;
    py = tmp.y;
  }
  ctx.globalAlpha = prev;
}

/** Draws trails, glow and object bodies. Bodies with size 0 (shards, custom polygons) are drawn from their shape. */
export function drawObjects(ctx: Ctx, bodies: Body[], a: AppearanceSettings, assets: RenderAssets, hero?: HeroLook): void {
  const pr = Math.max(0.5, Math.min(4, assets.pixelRatio ?? 1));
  const style = a.objectStyle ?? 'glossy';
  if (hero) {
    for (const b of bodies) {
      if (!hero.isHero(b)) continue;
      const r = b.radius * hero.scale;
      if (hero.speedTrails) drawSpeedTrail(ctx, b, r);
      if (hero.marble) {
        // soft contact shadow below the ball
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.beginPath();
        ctx.ellipse(b.x + r * 0.12, b.y + r * 0.55, r * 0.95, r * 0.45, 0, 0, TAU);
        ctx.fill();
      }
    }
  }
  if (a.trails && a.trailLength > 1) {
    const len = Math.min(32, Math.floor(a.trailLength));
    const prev = ctx.globalAlpha;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const b of bodies) {
      if (b.trailCount < 2) continue;
      ctx.strokeStyle = b.color;
      ctx.lineWidth = b.radius * 0.9;
      ctx.globalAlpha = 0.22;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      for (let k = 0; k < len && b.trailPoint(k, tmp); k++) ctx.lineTo(tmp.x, tmp.y);
      ctx.stroke();
    }
    ctx.globalAlpha = prev;
  }
  if (a.glow && a.glowStrength > 0) {
    for (const b of bodies) {
      const { s, size } = glowSprite(assets, b.color, b.radius * Math.min(1.1, b.pop), a.glowStrength, pr);
      ctx.drawImage(s.canvas, b.x - size / 2, b.y - size / 2, size, size);
    }
  }
  for (const b of bodies) {
    if (b.size > 0 && b.deco !== 'shard') {
      const { s, size } = sprite(assets, b, style, pr);
      const isHero = !!hero && hero.isHero(b);
      const k = b.pop * (isHero ? hero!.scale : 1);
      const ws = (size / pr) * k;
      if (b.angle === 0 && k === 1) {
        ctx.drawImage(s.canvas, b.x - ws / 2, b.y - ws / 2, ws, ws);
      } else {
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(b.angle);
        ctx.drawImage(s.canvas, -ws / 2, -ws / 2, ws, ws);
        ctx.restore();
      }
      if (isHero && hero!.marble && (b.kind === 'circle' || b.kind === 'ball')) {
        const m = marbleSprite(assets, b.radius * k, pr);
        ctx.drawImage(m.s.canvas, b.x - m.size / 2, b.y - m.size / 2, m.size, m.size);
      }
    } else if (b.shape.kind === 'poly') {
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.angle);
      const v = (b.shape as PolyShape).v;
      paint(ctx, polyPath(ctx, v), b.color, b.radius, style);
      ctx.restore();
    } else if (b.shape.kind === 'circle') {
      ctx.save();
      ctx.translate(b.x, b.y);
      paint(ctx, circlePath(ctx, b.shape.r), b.color, b.shape.r, style);
      ctx.restore();
    }
    if (b.flash > 0.01) {
      ctx.globalAlpha = Math.min(1, b.flash) * 0.6;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius * 0.9, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (b.shield > 0) {
      ctx.strokeStyle = rgba('#7df9ff', 0.4 + 0.4 * Math.min(1, b.shield));
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius + 6, 0, TAU);
      ctx.stroke();
    }
  }
}

/** Path of a body's collision shape in world space (for environment drawing). */
export function shapePath(ctx: Ctx, b: Body): void {
  const s = b.shape;
  ctx.beginPath();
  if (s.kind === 'circle') ctx.arc(b.x, b.y, s.r, 0, TAU);
  else if (s.kind === 'poly') {
    ctx.moveTo(b.wv[0], b.wv[1]);
    for (let i = 2; i < b.wv.length; i += 2) ctx.lineTo(b.wv[i], b.wv[i + 1]);
    ctx.closePath();
  }
}
