/**
 * Collision shapes of the rigid-body engine. Coordinates are in pixels, local to the body centre
 * (centroid), y pointing down.
 */
export interface CircleShape {
  kind: 'circle';
  r: number;
}

/** Convex polygon; `v` = [x0, y0, x1, y1, …] around the centroid, `n` = outward unit normals of edge i → i+1. */
export interface PolyShape {
  kind: 'poly';
  v: number[];
  n: number[];
  count: number;
  /** bounding radius around the centroid */
  r: number;
}

/** Gap in an arc, relative to the body angle (radians). */
export interface ArcGap {
  a: number;
  size: number;
}

/**
 * Thick ring around the body centre with optional gaps (static / kinematic bodies only). Rotates with the
 * body angle, so a spinning ring is a kinematic body with angular velocity.
 */
export interface ArcShape {
  kind: 'arc';
  r: number;
  thickness: number;
  gaps: ArcGap[];
}

export type Shape = CircleShape | PolyShape | ArcShape;

export function circle(r: number): CircleShape {
  return { kind: 'circle', r: Math.max(0.5, r) };
}

export function arc(r: number, thickness: number, gaps: ArcGap[] = []): ArcShape {
  return { kind: 'arc', r, thickness: Math.max(1, thickness), gaps: gaps.map((g) => ({ ...g })) };
}

/** Signed area and centroid of a simple polygon given as flat coordinates. */
export function polygonCentroid(v: number[]): { area: number; cx: number; cy: number } {
  const n = v.length / 2;
  let a = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < n; i++) {
    const x0 = v[i * 2];
    const y0 = v[i * 2 + 1];
    const x1 = v[((i + 1) % n) * 2];
    const y1 = v[((i + 1) % n) * 2 + 1];
    const cr = x0 * y1 - x1 * y0;
    a += cr;
    cx += (x0 + x1) * cr;
    cy += (y0 + y1) * cr;
  }
  a *= 0.5;
  if (Math.abs(a) < 1e-9) {
    let sx = 0;
    let sy = 0;
    for (let i = 0; i < n; i++) {
      sx += v[i * 2];
      sy += v[i * 2 + 1];
    }
    return { area: 0, cx: sx / n, cy: sy / n };
  }
  return { area: a, cx: cx / (6 * a), cy: cy / (6 * a) };
}

/** Convex hull (monotone chain) of flat points; returns flat coordinates in consistent winding. */
export function convexHull(pts: number[]): number[] {
  const p: Array<[number, number]> = [];
  for (let i = 0; i < pts.length; i += 2) p.push([pts[i], pts[i + 1]]);
  p.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return pts.slice();
  const cross = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: Array<[number, number]> = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 1e-9) lower.pop();
    lower.push(q);
  }
  const upper: Array<[number, number]> = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 1e-9) upper.pop();
    upper.push(q);
  }
  lower.pop();
  upper.pop();
  const out: number[] = [];
  for (const q of lower.concat(upper)) out.push(q[0], q[1]);
  return out;
}

/**
 * Builds a convex polygon shape. The points are hulled and re-centred on their centroid; `offset`
 * receives the centroid so callers can place the body at the polygon's true position.
 */
export function polygon(points: number[], offset?: { x: number; y: number }): PolyShape {
  const hull = convexHull(points);
  const { cx, cy } = polygonCentroid(hull);
  const count = hull.length / 2;
  const v: number[] = new Array(hull.length);
  let r = 0;
  for (let i = 0; i < count; i++) {
    v[i * 2] = hull[i * 2] - cx;
    v[i * 2 + 1] = hull[i * 2 + 1] - cy;
    r = Math.max(r, Math.hypot(v[i * 2], v[i * 2 + 1]));
  }
  const n: number[] = new Array(hull.length);
  for (let i = 0; i < count; i++) {
    const j = (i + 1) % count;
    const ex = v[j * 2] - v[i * 2];
    const ey = v[j * 2 + 1] - v[i * 2 + 1];
    const len = Math.hypot(ex, ey) || 1;
    let nx = ey / len;
    let ny = -ex / len;
    // orient outwards (centroid is the origin)
    const mx = (v[i * 2] + v[j * 2]) / 2;
    const my = (v[i * 2 + 1] + v[j * 2 + 1]) / 2;
    if (nx * mx + ny * my < 0) {
      nx = -nx;
      ny = -ny;
    }
    n[i * 2] = nx;
    n[i * 2 + 1] = ny;
  }
  if (offset) {
    offset.x = cx;
    offset.y = cy;
  }
  return { kind: 'poly', v, n, count, r };
}

export function box(w: number, h: number): PolyShape {
  const hw = w / 2;
  const hh = h / 2;
  return polygon([-hw, -hh, hw, -hh, hw, hh, -hw, hh]);
}

/** Regular polygon with `sides` corners and circumradius `r`; the first corner points up. */
export function regularPolygon(sides: number, r: number, rotation = 0): PolyShape {
  const pts: number[] = [];
  for (let i = 0; i < sides; i++) {
    const a = rotation - Math.PI / 2 + (i * Math.PI * 2) / sides;
    pts.push(Math.cos(a) * r, Math.sin(a) * r);
  }
  return polygon(pts);
}

/** Area of a shape (for mass); arcs are treated as static. */
export function shapeArea(s: Shape): number {
  if (s.kind === 'circle') return Math.PI * s.r * s.r;
  if (s.kind === 'poly') return Math.abs(polygonCentroid(s.v).area);
  return 2 * Math.PI * s.r * s.thickness;
}

/** Moment of inertia about the centroid for unit density. */
export function shapeInertia(s: Shape): number {
  if (s.kind === 'circle') return 0.5 * shapeArea(s) * s.r * s.r;
  if (s.kind === 'arc') return shapeArea(s) * s.r * s.r;
  // polygon: sum over triangles (origin, v_i, v_i+1)
  let I = 0;
  for (let i = 0; i < s.count; i++) {
    const j = (i + 1) % s.count;
    const x0 = s.v[i * 2];
    const y0 = s.v[i * 2 + 1];
    const x1 = s.v[j * 2];
    const y1 = s.v[j * 2 + 1];
    const cr = Math.abs(x0 * y1 - x1 * y0);
    I += (cr * (x0 * x0 + x0 * x1 + x1 * x1 + y0 * y0 + y0 * y1 + y1 * y1)) / 12;
  }
  return I;
}

/** Bounding radius of a shape around the body centre. */
export function shapeRadius(s: Shape): number {
  if (s.kind === 'arc') return s.r + s.thickness / 2;
  return s.r;
}

/** Smallest feature (used to choose substeps against tunnelling). */
export function shapeMinFeature(s: Shape): number {
  if (s.kind === 'circle') return s.r;
  if (s.kind === 'arc') return s.thickness / 2;
  // polygon: smallest distance from centroid to an edge
  let m = Infinity;
  for (let i = 0; i < s.count; i++) {
    const d = -(s.v[i * 2] * -s.n[i * 2] + s.v[i * 2 + 1] * -s.n[i * 2 + 1]);
    m = Math.min(m, Math.abs(d));
  }
  return Math.max(1, m);
}

/** Uniformly scaled copy of a shape. */
export function scaleShape(s: Shape, k: number): Shape {
  if (s.kind === 'circle') return circle(s.r * k);
  if (s.kind === 'arc') return arc(s.r * k, s.thickness * k, s.gaps);
  return polygon(s.v.map((x) => x * k));
}

/**
 * Splits a convex polygon (world-space flat points) by the line through (px, py) with normal (nx, ny).
 * Returns the two halves (each with ≥ 3 points) or null if the line does not cut it.
 */
export function splitConvex(points: number[], px: number, py: number, nx: number, ny: number): [number[], number[]] | null {
  const n = points.length / 2;
  const a: number[] = [];
  const b: number[] = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const x0 = points[i * 2];
    const y0 = points[i * 2 + 1];
    const x1 = points[j * 2];
    const y1 = points[j * 2 + 1];
    const d0 = (x0 - px) * nx + (y0 - py) * ny;
    const d1 = (x1 - px) * nx + (y1 - py) * ny;
    if (d0 >= 0) a.push(x0, y0);
    if (d0 <= 0) b.push(x0, y0);
    if ((d0 > 0 && d1 < 0) || (d0 < 0 && d1 > 0)) {
      const t = d0 / (d0 - d1);
      const x = x0 + (x1 - x0) * t;
      const y = y0 + (y1 - y0) * t;
      a.push(x, y);
      b.push(x, y);
    }
  }
  if (a.length < 6 || b.length < 6) return null;
  if (Math.abs(polygonCentroid(a).area) < 1 || Math.abs(polygonCentroid(b).area) < 1) return null;
  return [a, b];
}
