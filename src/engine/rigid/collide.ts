import type { Body } from './body';
import type { ArcShape } from './shapes';

const TAU = Math.PI * 2;

export function wrapAngle(a: number): number {
  a = a % TAU;
  if (a > Math.PI) a -= TAU;
  else if (a <= -Math.PI) a += TAU;
  return a;
}

export interface ContactPoint {
  x: number;
  y: number;
  depth: number;
  // solver data
  rax: number;
  ray: number;
  rbx: number;
  rby: number;
  nMass: number;
  tMass: number;
  jn: number;
  jt: number;
  pjn: number;
  velBias: number;
  posBias: number;
}

/** Contact between body a and body b; the normal points from a to b. */
export interface Manifold {
  a: Body;
  b: Body;
  nx: number;
  ny: number;
  count: number;
  p: [ContactPoint, ContactPoint];
  friction: number;
  restitution: number;
  /** largest approaching normal speed at the start of the step */
  impact: number;
  /** warm-start cache: [count, x0, y0, jn0, jt0, x1, y1, jn1, jt1] */
  cache: Float64Array | null;
  /** 2-point block solver data */
  k11: number;
  k12: number;
  k22: number;
  block: boolean;
}

function newPoint(): ContactPoint {
  return { x: 0, y: 0, depth: 0, rax: 0, ray: 0, rbx: 0, rby: 0, nMass: 0, tMass: 0, jn: 0, jt: 0, pjn: 0, velBias: 0, posBias: 0 };
}

export function newManifold(): Manifold {
  return { a: null as unknown as Body, b: null as unknown as Body, nx: 0, ny: 0, count: 0, p: [newPoint(), newPoint()], friction: 0, restitution: 0, impact: 0, cache: null, k11: 0, k12: 0, k22: 0, block: false };
}

function addPoint(m: Manifold, x: number, y: number, depth: number): void {
  if (m.count >= 2) {
    // keep the two deepest
    const k = m.p[0].depth < m.p[1].depth ? 0 : 1;
    if (depth <= m.p[k].depth) return;
    const p = m.p[k];
    p.x = x;
    p.y = y;
    p.depth = depth;
    return;
  }
  const p = m.p[m.count++];
  p.x = x;
  p.y = y;
  p.depth = depth;
}

// ---------------------------------------------------------------------------------------------------------
function circleCircle(a: Body, b: Body, m: Manifold): boolean {
  const ra = (a.shape as { r: number }).r;
  const rb = (b.shape as { r: number }).r;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const rr = ra + rb;
  const d2 = dx * dx + dy * dy;
  if (d2 >= rr * rr) return false;
  const d = Math.sqrt(d2);
  let nx = 0;
  let ny = 1;
  if (d > 1e-9) {
    nx = dx / d;
    ny = dy / d;
  } else {
    const ang = ((a.id * 7919 + b.id * 104729) % 360) * (Math.PI / 180);
    nx = Math.cos(ang);
    ny = Math.sin(ang);
  }
  m.nx = nx;
  m.ny = ny;
  const depth = rr - d;
  const px = a.x + nx * (ra - depth / 2);
  const py = a.y + ny * (ra - depth / 2);
  addPoint(m, px, py, depth);
  return true;
}

/** Polygon a vs circle with centre (cx, cy) and radius r. Normal from polygon to circle. */
function polyPoint(a: Body, cx: number, cy: number, r: number, out: { nx: number; ny: number; depth: number; px: number; py: number }): boolean {
  const v = a.wv;
  const n = a.wn;
  const count = v.length / 2;
  let sep = -Infinity;
  let face = 0;
  for (let i = 0; i < count; i++) {
    const s = n[i * 2] * (cx - v[i * 2]) + n[i * 2 + 1] * (cy - v[i * 2 + 1]);
    if (s > r) return false;
    if (s > sep) {
      sep = s;
      face = i;
    }
  }
  const j = (face + 1) % count;
  const x1 = v[face * 2];
  const y1 = v[face * 2 + 1];
  const x2 = v[j * 2];
  const y2 = v[j * 2 + 1];
  let nx = n[face * 2];
  let ny = n[face * 2 + 1];
  let depth: number;
  if (sep < 1e-9) {
    depth = r - sep;
  } else {
    const u1 = (cx - x1) * (x2 - x1) + (cy - y1) * (y2 - y1);
    const u2 = (cx - x2) * (x1 - x2) + (cy - y2) * (y1 - y2);
    if (u1 <= 0 || u2 <= 0) {
      const vx = u1 <= 0 ? x1 : x2;
      const vy = u1 <= 0 ? y1 : y2;
      const dx = cx - vx;
      const dy = cy - vy;
      const d = Math.hypot(dx, dy);
      if (d >= r) return false;
      nx = d > 1e-9 ? dx / d : nx;
      ny = d > 1e-9 ? dy / d : ny;
      depth = r - d;
    } else {
      depth = r - sep;
    }
  }
  out.nx = nx;
  out.ny = ny;
  out.depth = depth;
  out.px = cx - nx * (r - depth / 2);
  out.py = cy - ny * (r - depth / 2);
  return true;
}

const tmpPP = { nx: 0, ny: 0, depth: 0, px: 0, py: 0 };

function polyCircle(a: Body, b: Body, m: Manifold, flip: boolean): boolean {
  const r = (b.shape as { r: number }).r;
  if (!polyPoint(a, b.x, b.y, r, tmpPP)) return false;
  m.nx = flip ? -tmpPP.nx : tmpPP.nx;
  m.ny = flip ? -tmpPP.ny : tmpPP.ny;
  addPoint(m, tmpPP.px, tmpPP.py, tmpPP.depth);
  return true;
}

function maxSeparation(a: Body, b: Body): { sep: number; face: number } {
  const av = a.wv;
  const an = a.wn;
  const bv = b.wv;
  const ac = av.length / 2;
  const bc = bv.length / 2;
  let best = -Infinity;
  let face = 0;
  for (let i = 0; i < ac; i++) {
    const nx = an[i * 2];
    const ny = an[i * 2 + 1];
    const ox = av[i * 2];
    const oy = av[i * 2 + 1];
    let min = Infinity;
    for (let k = 0; k < bc; k++) {
      const d = nx * (bv[k * 2] - ox) + ny * (bv[k * 2 + 1] - oy);
      if (d < min) min = d;
    }
    if (min > best) {
      best = min;
      face = i;
    }
  }
  return { sep: best, face };
}

const clipA = [0, 0, 0, 0];
const clipB = [0, 0, 0, 0];

function clipSegment(inp: number[], out: number[], nx: number, ny: number, offset: number): number {
  let num = 0;
  const d0 = nx * inp[0] + ny * inp[1] - offset;
  const d1 = nx * inp[2] + ny * inp[3] - offset;
  if (d0 <= 0) {
    out[num * 2] = inp[0];
    out[num * 2 + 1] = inp[1];
    num++;
  }
  if (d1 <= 0) {
    out[num * 2] = inp[2];
    out[num * 2 + 1] = inp[3];
    num++;
  }
  if (d0 * d1 < 0 && num < 2) {
    const t = d0 / (d0 - d1);
    out[num * 2] = inp[0] + t * (inp[2] - inp[0]);
    out[num * 2 + 1] = inp[1] + t * (inp[3] - inp[1]);
    num++;
  }
  return num;
}

function polyPoly(a: Body, b: Body, m: Manifold): boolean {
  const sa = maxSeparation(a, b);
  if (sa.sep > 0) return false;
  const sb = maxSeparation(b, a);
  if (sb.sep > 0) return false;
  let ref: Body;
  let inc: Body;
  let face: number;
  let flip: boolean;
  if (sb.sep > 0.98 * sa.sep + 0.05) {
    ref = b;
    inc = a;
    face = sb.face;
    flip = true;
  } else {
    ref = a;
    inc = b;
    face = sa.face;
    flip = false;
  }
  const rv = ref.wv;
  const rn = ref.wn;
  const rc = rv.length / 2;
  const nx = rn[face * 2];
  const ny = rn[face * 2 + 1];
  // incident edge: most anti-parallel normal
  const iv = inc.wv;
  const inn = inc.wn;
  const ic = iv.length / 2;
  let ie = 0;
  let minDot = Infinity;
  for (let i = 0; i < ic; i++) {
    const d = nx * inn[i * 2] + ny * inn[i * 2 + 1];
    if (d < minDot) {
      minDot = d;
      ie = i;
    }
  }
  const ie2 = (ie + 1) % ic;
  clipA[0] = iv[ie * 2];
  clipA[1] = iv[ie * 2 + 1];
  clipA[2] = iv[ie2 * 2];
  clipA[3] = iv[ie2 * 2 + 1];
  const f2 = (face + 1) % rc;
  const v1x = rv[face * 2];
  const v1y = rv[face * 2 + 1];
  const v2x = rv[f2 * 2];
  const v2y = rv[f2 * 2 + 1];
  let tx = v2x - v1x;
  let ty = v2y - v1y;
  const tl = Math.hypot(tx, ty) || 1;
  tx /= tl;
  ty /= tl;
  if (clipSegment(clipA, clipB, -tx, -ty, -(tx * v1x + ty * v1y)) < 2) return false;
  if (clipSegment(clipB, clipA, tx, ty, tx * v2x + ty * v2y) < 2) return false;
  m.nx = flip ? -nx : nx;
  m.ny = flip ? -ny : ny;
  let any = false;
  for (let k = 0; k < 2; k++) {
    const px = clipA[k * 2];
    const py = clipA[k * 2 + 1];
    const sep = nx * (px - v1x) + ny * (py - v1y);
    if (sep <= 0) {
      addPoint(m, px - (nx * sep) / 2, py - (ny * sep) / 2, -sep);
      any = true;
    }
  }
  return any;
}

// ---------------------------------------------------------------------------------------------------------
/**
 * Point (with radius r) against a thick arc body. Fills out with the normal from the arc to the point.
 * `side` is used only when the point lies exactly on the centre line.
 */
function arcPoint(a: Body, s: ArcShape, px: number, py: number, r: number, out: { nx: number; ny: number; depth: number; px: number; py: number }): boolean {
  const dx = px - a.x;
  const dy = py - a.y;
  const d = Math.hypot(dx, dy);
  const half = s.thickness / 2;
  const reach = r + half;
  if (Math.abs(d - s.r) >= reach) return false;
  const phi = Math.atan2(dy, dx);
  let qx = 0;
  let qy = 0;
  let inGap = false;
  for (const g of s.gaps) {
    const ga = a.angle + g.a;
    const delta = wrapAngle(phi - ga);
    if (Math.abs(delta) < g.size / 2) {
      const ea = ga + (delta >= 0 ? g.size / 2 : -g.size / 2);
      qx = a.x + Math.cos(ea) * s.r;
      qy = a.y + Math.sin(ea) * s.r;
      inGap = true;
      break;
    }
  }
  if (!inGap) {
    if (d < 1e-9) return false;
    qx = a.x + (dx / d) * s.r;
    qy = a.y + (dy / d) * s.r;
  }
  const ex = px - qx;
  const ey = py - qy;
  const dist = Math.hypot(ex, ey);
  if (dist >= reach) return false;
  if (dist > 1e-6) {
    out.nx = ex / dist;
    out.ny = ey / dist;
  } else {
    const sgn = d >= s.r ? 1 : -1;
    out.nx = (sgn * dx) / (d || 1);
    out.ny = (sgn * dy) / (d || 1);
  }
  out.depth = reach - dist;
  out.px = px - out.nx * (r - out.depth / 2);
  out.py = py - out.ny * (r - out.depth / 2);
  return true;
}

function arcCircle(a: Body, b: Body, m: Manifold, flip: boolean): boolean {
  const s = a.shape as ArcShape;
  if (!arcPoint(a, s, b.x, b.y, (b.shape as { r: number }).r, tmpPP)) return false;
  m.nx = flip ? -tmpPP.nx : tmpPP.nx;
  m.ny = flip ? -tmpPP.ny : tmpPP.ny;
  addPoint(m, tmpPP.px, tmpPP.py, tmpPP.depth);
  return true;
}

/** Polygon vs arc: vertices and edge midpoints are tested as points (good enough for gameplay rings). */
function arcPoly(a: Body, b: Body, m: Manifold, flip: boolean): boolean {
  const s = a.shape as ArcShape;
  const v = b.wv;
  const n = v.length / 2;
  let sx = 0;
  let sy = 0;
  let cnt = 0;
  let found = false;
  for (let i = 0; i < n; i++) {
    for (let h = 0; h < 2; h++) {
      const j = (i + 1) % n;
      const px = h === 0 ? v[i * 2] : (v[i * 2] + v[j * 2]) / 2;
      const py = h === 0 ? v[i * 2 + 1] : (v[i * 2 + 1] + v[j * 2 + 1]) / 2;
      if (arcPoint(a, s, px, py, 0.5, tmpPP)) {
        sx += tmpPP.nx * tmpPP.depth;
        sy += tmpPP.ny * tmpPP.depth;
        cnt++;
        addPoint(m, tmpPP.px, tmpPP.py, tmpPP.depth);
        found = true;
      }
    }
  }
  if (!found) return false;
  const l = Math.hypot(sx, sy);
  let nx = l > 1e-9 ? sx / l : 0;
  let ny = l > 1e-9 ? sy / l : 1;
  if (cnt === 0) return false;
  if (flip) {
    nx = -nx;
    ny = -ny;
  }
  m.nx = nx;
  m.ny = ny;
  return true;
}

/**
 * Narrow phase. Fills `m` (normal from a to b) and returns true if the shapes overlap.
 * Arcs are only supported against circles and polygons.
 */
export function collide(a: Body, b: Body, m: Manifold): boolean {
  m.count = 0;
  m.a = a;
  m.b = b;
  const ka = a.shape.kind;
  const kb = b.shape.kind;
  if (ka === 'circle') {
    if (kb === 'circle') return circleCircle(a, b, m);
    if (kb === 'poly') return polyCircle(b, a, m, true);
    return arcCircle(b, a, m, true);
  }
  if (ka === 'poly') {
    if (kb === 'circle') return polyCircle(a, b, m, false);
    if (kb === 'poly') return polyPoly(a, b, m);
    return arcPoly(b, a, m, true);
  }
  if (kb === 'circle') return arcCircle(a, b, m, false);
  if (kb === 'poly') return arcPoly(a, b, m, false);
  return false;
}

/** True if the world-space point lies inside the body's shape. */
export function containsPoint(b: Body, px: number, py: number): boolean {
  const s = b.shape;
  if (s.kind === 'circle') return (px - b.x) ** 2 + (py - b.y) ** 2 <= s.r * s.r;
  if (s.kind === 'poly') {
    for (let i = 0; i < b.wv.length / 2; i++) {
      if (b.wn[i * 2] * (px - b.wv[i * 2]) + b.wn[i * 2 + 1] * (py - b.wv[i * 2 + 1]) > 0) return false;
    }
    return true;
  }
  return arcPoint(b, s, px, py, 0, tmpPP);
}
