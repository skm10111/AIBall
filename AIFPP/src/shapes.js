// Smooth solid shapes: describe a body with a distance function, get back a mesh with soft baked shading.
import * as THREE from 'three';

export const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
export const smax = (a, b, k) => -smin(-a, -b, k);
export const capsule = (p, a, b, ra, rb = ra) => {
  const [bx, by, bz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const [px, py, pz] = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const h = Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)));
  return Math.hypot(px - bx * h, py - by * h, pz - bz * h) - (ra + (rb - ra) * h);
};
export const box = (p, c, h, r) => {
  const x = Math.abs(p[0] - c[0]) - h[0] + r;
  const y = Math.abs(p[1] - c[1]) - h[1] + r;
  const z = Math.abs(p[2] - c[2]) - h[2] + r;
  return Math.hypot(Math.max(x, 0), Math.max(y, 0), Math.max(z, 0)) + Math.min(Math.max(x, y, z), 0) - r;
};

/** Surface nets. `ao` is the distance over which creases get darker (0 = off). */
export function solid(sdf, min, max, cell, { ao = 0, uv = 6 } = {}) {
  const n = [0, 1, 2].map((i) => Math.ceil((max[i] - min[i]) / cell) + 1);
  const at = (i, j, k) => i + n[0] * (j + n[1] * k);
  const field = new Float32Array(n[0] * n[1] * n[2]);
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) field[at(i, j, k)] = sdf([min[0] + i * cell, min[1] + j * cell, min[2] + k * cell]);
  const id = new Int32Array(field.length).fill(-1);
  const pos = [];
  const index = [];
  for (let k = 0; k < n[2] - 1; k++)
    for (let j = 0; j < n[1] - 1; j++)
      for (let i = 0; i < n[0] - 1; i++) {
        let count = 0;
        let sx = 0;
        let sy = 0;
        let sz = 0;
        const v = (q) => field[at(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))];
        for (let q = 0; q < 8; q++)
          for (const bit of [1, 2, 4]) {
            if (q & bit) continue;
            const a = v(q);
            const b = v(q | bit);
            if (a < 0 === b < 0) continue;
            const f = a / (a - b);
            sx += (q & 1) + (bit === 1 ? f : 0);
            sy += ((q >> 1) & 1) + (bit === 2 ? f : 0);
            sz += (q >> 2) + (bit === 4 ? f : 0);
            count++;
          }
        if (!count) continue;
        id[at(i, j, k)] = pos.length / 3;
        pos.push(min[0] + (i + sx / count) * cell, min[1] + (j + sy / count) * cell, min[2] + (k + sz / count) * cell);
      }
  const step = [1, n[0], n[0] * n[1]];
  for (let k = 1; k < n[2] - 1; k++)
    for (let j = 1; j < n[1] - 1; j++)
      for (let i = 1; i < n[0] - 1; i++) {
        const c = at(i, j, k);
        for (let a = 0; a < 3; a++) {
          const inside = field[c] < 0;
          if (inside === field[c + step[a]] < 0) continue;
          const u = step[(a + 1) % 3];
          const w = step[(a + 2) % 3];
          const q = [id[c], id[c - u], id[c - u - w], id[c - w]];
          if (q.some((x) => x < 0)) continue;
          if (inside) index.push(q[0], q[1], q[2], q[0], q[2], q[3]);
          else index.push(q[0], q[2], q[1], q[0], q[3], q[2]);
        }
      }
  const normal = [];
  const color = [];
  const uvs = [];
  const e = cell * 0.6;
  for (let i = 0; i < pos.length; i += 3) {
    const p = [pos[i], pos[i + 1], pos[i + 2]];
    const g = [0, 1, 2].map((a) => {
      const hi = [...p];
      const lo = [...p];
      hi[a] += e;
      lo[a] -= e;
      return sdf(hi) - sdf(lo);
    });
    const l = Math.hypot(...g) || 1;
    const d = sdf(p);
    for (let a = 0; a < 3; a++) {
      g[a] /= l;
      pos[i + a] -= g[a] * d; // pull the vertex onto the true surface
    }
    normal.push(...g);
    let shade = 1;
    if (ao) shade = Math.min(1, Math.max(0.25, sdf([p[0] + g[0] * ao, p[1] + g[1] * ao, p[2] + g[2] * ao]) / ao));
    color.push(shade, shade, shade);
    uvs.push((p[0] + p[2] * 0.7) * uv, (p[1] + p[2] * 0.7) * uv);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(index);
  return g;
}
