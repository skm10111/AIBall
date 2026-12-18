import type { Body } from '../rigid/body';
import { box, circle, regularPolygon, type Shape } from '../rigid/shapes';
import { RigidWorld } from '../rigid/world';
import type { RigidSimulation } from '../core/rigidSimulation';
import type { V2TemplateId } from '../../types/settings';

type Sim = RigidSimulation<V2TemplateId>;

/** Rotating bar (kinematic). */
export function spinner(sim: Sim, x: number, y: number, length: number, thickness: number, w: number, color?: string): Body {
  const b = sim.addKinematic(box(length, thickness), x, y, { kind: 'spinner', w, color, friction: 0.2 });
  return b;
}

/** Static round bumper; templates kick objects away on contact with `kick`. */
export function bumper(sim: Sim, x: number, y: number, r: number, color?: string): Body {
  return sim.addFixed(circle(r), x, y, { kind: 'bumper', color, restitution: 0.9 });
}

/** Pushes `b` away from the centre of `from` to at least `speed`. */
export function kick(b: Body, from: Body, speed: number): void {
  const dx = b.x - from.x;
  const dy = b.y - from.y;
  const d = Math.hypot(dx, dy) || 1;
  const along = (b.vx * dx + b.vy * dy) / d;
  if (along < speed) {
    b.vx += ((speed - along) * dx) / d;
    b.vy += ((speed - along) * dy) / d;
  }
  from.flash = 1;
}

/**
 * Kinematic body that oscillates along (ax, ay) with amplitude A and period T (moving platforms,
 * sliding walls, gates). Driven every substep so contacts get the correct surface velocity.
 */
export function oscillate(sim: Sim, b: Body, ax: number, ay: number, amplitude: number, period: number, phase = 0): void {
  const x0 = b.x;
  const y0 = b.y;
  const l = Math.hypot(ax, ay) || 1;
  sim.addAnimator((t, h) => {
    const s = Math.sin(((t + h) / period) * Math.PI * 2 + phase) * amplitude;
    RigidWorld.drive(b, x0 + (ax / l) * s, y0 + (ay / l) * s, b.angle, h);
  });
}

/**
 * Gate: a bar that slides open for `openTime` every `period` seconds. Returns the bar; it is drawn
 * by the generic renderer.
 */
export function gate(sim: Sim, x: number, y: number, w: number, h: number, slideX: number, slideY: number, period: number, openTime: number, phase = 0, color?: string): Body {
  const b = sim.addKinematic(box(w, h), x, y, { kind: 'gate', color });
  sim.addAnimator((t, dt) => {
    const tt = (((t + dt + phase) % period) + period) % period;
    // smooth open → hold → close
    const ramp = 0.3;
    let k = 0;
    if (tt < ramp) k = tt / ramp;
    else if (tt < openTime) k = 1;
    else if (tt < openTime + ramp) k = 1 - (tt - openTime) / ramp;
    RigidWorld.drive(b, x + slideX * k, y + slideY * k, 0, dt);
  });
  return b;
}

/** Static wall segment between two points (thickness t). */
export function wall(sim: Sim, x1: number, y1: number, x2: number, y2: number, t = 16, kind = 'wall', color?: string): Body {
  const len = Math.hypot(x2 - x1, y2 - y1);
  return sim.addFixed(box(len + t * 0.5, t), (x1 + x2) / 2, (y1 + y2) / 2, { kind, color, angle: Math.atan2(y2 - y1, x2 - x1), friction: 0.5 });
}

/** Two angled walls forming a funnel with an opening of `gap` centred at (cx, y). */
export function funnel(sim: Sim, cx: number, y: number, topWidth: number, gap: number, height: number, t = 16, color?: string): Body[] {
  return [wall(sim, cx - topWidth / 2, y - height, cx - gap / 2, y, t, 'funnel', color), wall(sim, cx + topWidth / 2, y - height, cx + gap / 2, y, t, 'funnel', color)];
}

/** Peg of a chosen shape. */
export function peg(sim: Sim, x: number, y: number, r: number, shape: 'circle' | 'diamond' | 'square' | 'hexagon', color?: string): Body {
  let s: Shape;
  let angle = 0;
  if (shape === 'circle') s = circle(r);
  else if (shape === 'diamond') {
    s = box(r * 1.5, r * 1.5);
    angle = Math.PI / 4;
  } else if (shape === 'square') s = box(r * 1.6, r * 1.6);
  else s = regularPolygon(6, r * 1.05);
  return sim.addFixed(s, x, y, { kind: 'peg', color, angle, restitution: 0.55, friction: 0.15 });
}

/** Rectangular sensor zone. */
export function zone(sim: Sim, kind: string, x: number, y: number, w: number, h: number, angle = 0): Body {
  return sim.addSensor(box(w, h), x, y, kind, { angle });
}

/** Round sensor zone. */
export function roundZone(sim: Sim, kind: string, x: number, y: number, r: number): Body {
  return sim.addSensor(circle(r), x, y, kind);
}

export interface PortalPair {
  a: Body;
  b: Body;
  color: string;
}

/** Linked portals (round sensors); templates call teleport() from onSensorEnter. */
export function portalPair(sim: Sim, ax: number, ay: number, bx: number, by: number, r: number, color: string): PortalPair {
  const a = roundZone(sim, 'portal', ax, ay, r);
  const b = roundZone(sim, 'portal', bx, by, r);
  a.color = b.color = color;
  a.data = { link: 0 };
  b.data = { link: 0 };
  return { a, b, color };
}

/** Draws a portal swirl. */
export function drawPortal(ctx: CanvasRenderingContext2D, b: Body, t: number): void {
  const r = b.boundR;
  ctx.save();
  ctx.translate(b.x, b.y);
  for (let k = 0; k < 3; k++) {
    ctx.strokeStyle = b.color;
    ctx.globalAlpha = 0.85 - k * 0.25;
    ctx.lineWidth = 4 - k;
    ctx.beginPath();
    ctx.arc(0, 0, r * (1 - k * 0.25), t * (3 + k) + k, t * (3 + k) + k + Math.PI * 1.4);
    ctx.stroke();
  }
  ctx.globalAlpha = 0.25 + 0.35 * Math.max(0, b.flash);
  ctx.fillStyle = b.color;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  // activation: a shock ring expands from the portal (and its destination)
  if (b.flash > 0) {
    const f = Math.min(1, b.flash);
    ctx.globalAlpha = f;
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, r * (1 + (1 - f) * 1.6), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

/** Draws a translucent zone with chevrons pointing along `angle` (boosters) or stripes (slow zones). */
export function drawZone(ctx: CanvasRenderingContext2D, b: Body, color: string, pattern: 'boost' | 'slow' | 'plain', t: number, dirAngle = 0): void {
  ctx.save();
  ctx.beginPath();
  if (b.shape.kind === 'circle') ctx.arc(b.x, b.y, b.shape.r, 0, Math.PI * 2);
  else {
    ctx.moveTo(b.wv[0], b.wv[1]);
    for (let i = 2; i < b.wv.length; i += 2) ctx.lineTo(b.wv[i], b.wv[i + 1]);
    ctx.closePath();
  }
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.18;
  ctx.fill();
  ctx.globalAlpha = 0.7;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.clip();
  if (pattern !== 'plain') {
    ctx.translate(b.x, b.y);
    ctx.rotate(dirAngle);
    const R = b.boundR;
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = 5;
    ctx.beginPath();
    const off = pattern === 'boost' ? (t * 120) % 40 : 0;
    for (let x = -R - 40; x < R + 40; x += 40) {
      if (pattern === 'boost') {
        ctx.moveTo(x + off - 10, -14);
        ctx.lineTo(x + off + 4, 0);
        ctx.lineTo(x + off - 10, 14);
      } else {
        ctx.moveTo(x, -R);
        ctx.lineTo(x + 20, R);
      }
    }
    ctx.stroke();
  }
  ctx.restore();
}
