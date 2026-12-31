// People who travel on the same road: a biker who can greet, and a tractor with a hay trailer. Every model faces -z.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { V, glow, mat, mesh, rr, smooth } from './kit.js';
import { backPatch, thrownPapers } from './intro-models.js';
import { chrome, dark, glass, shadowUnder, wheel } from './traffic.js';

/** A round bar from a to b with round ends. */
const bar = (g, a, b, ra, rb, m) => {
  const d = V(...b).sub(V(...a));
  const c = mesh(g, new THREE.CylinderGeometry(rb, ra, d.length(), 16), m, ...V(...a).addScaledVector(d, 0.5).toArray());
  c.quaternion.setFromUnitVectors(V(0, 1, 0), d.clone().normalize());
  mesh(g, new THREE.SphereGeometry(rb, 16, 12), m, ...b);
  mesh(g, new THREE.SphereGeometry(ra, 16, 12), m, ...a);
};

/** An old touring bike with a rider who sits upright. greet: [from, to], the left hand goes up. look: -1 left, 1 right. */
export function biker(spec) {
  const g = new THREE.Group();
  const paint = mat(spec.color, 0.25, 0.2, { clearcoat: 1 });
  const jacket = mat([0x2a211b, 0x1c1f24, 0x4a2c1a][spec.outfit ?? 0], 0.6);
  const jeans = mat(0x27324a, 0.9);
  const steel = mat(0x8b8d90, 0.35, 0.9);
  const black = mat(0x151515, 0.7);
  for (const z of [-0.78, 0.7]) {
    mesh(g, new THREE.TorusGeometry(0.275, 0.055, 14, 40).rotateY(Math.PI / 2), mat(0x131313, 0.92), 0, 0.33, z);
    mesh(g, new THREE.TorusGeometry(0.225, 0.016, 8, 40).rotateY(Math.PI / 2), chrome(), 0, 0.33, z);
    mesh(g, new THREE.CylinderGeometry(0.06, 0.06, 0.12, 16).rotateZ(Math.PI / 2), steel, 0, 0.33, z);
    for (let i = 0; i < 9; i++) mesh(g, new THREE.CylinderGeometry(0.004, 0.004, 0.45, 5), steel, 0, 0.33, z).rotation.x = (i / 9) * Math.PI;
    // mudguard
    mesh(g, new THREE.TorusGeometry(0.35, 0.03, 8, 24, 2.3).rotateZ(z < 0 ? 0.3 : 0.55).rotateY(Math.PI / 2), paint, 0, 0.33, z).scale.x = 2.2;
  }
  for (const s of [-1, 1]) {
    bar(g, [s * 0.1, 0.33, -0.78], [s * 0.1, 0.98, -0.5], 0.024, 0.028, chrome());
    bar(g, [s * 0.09, 0.33, 0.7], [s * 0.09, 0.45, 0.05], 0.022, 0.026, black);
    bar(g, [s * 0.15, 0.34, 0.1], [s * 0.16, 0.36, 1], 0.036, 0.045, chrome());
    bar(g, [s * 0.04, 1.02, -0.46], [s * 0.37, 1.05, -0.33], 0.014, 0.014, chrome());
    mesh(g, new THREE.SphereGeometry(0.05, 14, 10), chrome(), s * 0.36, 1.2, -0.42).scale.z = 0.4;
    // legs
    bar(g, [s * 0.12, 0.86, 0.3], [s * 0.23, 0.76, -0.12], 0.095, 0.07, jeans);
    bar(g, [s * 0.23, 0.76, -0.12], [s * 0.21, 0.36, 0.02], 0.066, 0.05, jeans);
    mesh(g, new RoundedBoxGeometry(0.1, 0.1, 0.27, 3, 0.04), black, s * 0.21, 0.31, -0.04);
    if (spec.bags) mesh(g, new RoundedBoxGeometry(0.17, 0.32, 0.46, 4, 0.05), mat(0x4a2f1c, 0.75), s * 0.24, 0.6, 0.72);
  }
  mesh(g, new RoundedBoxGeometry(0.26, 0.3, 0.42, 4, 0.06), steel, 0, 0.44, -0.08);
  bar(g, [0, 0.55, -0.12], [0, 0.72, -0.16], 0.1, 0.09, steel);
  mesh(g, new THREE.SphereGeometry(0.17, 24, 18), paint, 0, 0.84, -0.17).scale.set(0.9, 0.75, 1.6);
  mesh(g, new RoundedBoxGeometry(0.27, 0.1, 0.72, 4, 0.045), mat(0x241a14, 0.7), 0, 0.8, 0.42);
  mesh(g, new THREE.SphereGeometry(0.105, 24, 16), chrome(), 0, 0.93, -0.62);
  mesh(g, new THREE.CylinderGeometry(0.085, 0.085, 0.03, 24).rotateX(Math.PI / 2), glow(0xfff0d0, 5), 0, 0.93, -0.72);
  mesh(g, new RoundedBoxGeometry(0.12, 0.07, 0.05, 3, 0.02), glow(0xff1c08, 1.2), 0, 0.7, 1.02).name = 'brake';
  if (spec.bags) mesh(g, new THREE.CylinderGeometry(0.11, 0.11, 0.5, 18).rotateZ(Math.PI / 2), mat(0x6a6a48, 0.95), 0, 0.98, 0.74);
  // the rider
  bar(g, [0, 0.92, 0.32], [0, 1.3, 0.2], 0.16, 0.18, jacket);
  bar(g, [-0.15, 1.36, 0.17], [0.15, 1.36, 0.17], 0.085, 0.085, jacket);
  const head = new THREE.Group();
  head.position.set(0, 1.48, 0.13);
  g.add(head);
  mesh(head, new THREE.CylinderGeometry(0.055, 0.06, 0.12, 14), mat(0x8a5a3e, 0.8), 0, 0.02, 0);
  mesh(head, new THREE.SphereGeometry(0.135, 28, 20), mat(spec.helmet ?? 0xe8e2d0, 0.25, 0, { clearcoat: 1 }), 0, 0.16, 0).scale.set(0.93, 1, 1.05);
  mesh(head, new RoundedBoxGeometry(0.2, 0.09, 0.08, 4, 0.035), glass(), 0, 0.15, -0.105);
  const arm = (s, parent, [x, y, z]) => {
    const at = (p) => [p[0] - x, p[1] - y, p[2] - z];
    bar(parent, at([s * 0.2, 1.36, 0.17]), at([s * 0.36, 1.13, -0.04]), 0.07, 0.055, jacket);
    bar(parent, at([s * 0.36, 1.13, -0.04]), at([s * 0.34, 1.07, -0.32]), 0.052, 0.04, jacket);
    mesh(parent, new THREE.SphereGeometry(0.052, 14, 12), black, ...at([s * 0.34, 1.07, -0.35]));
  };
  arm(1, g, [0, 0, 0]);
  const left = new THREE.Group();
  left.position.set(-0.2, 1.36, 0.17);
  g.add(left);
  arm(-1, left, [-0.2, 1.36, 0.17]);
  const up = new THREE.Quaternion().setFromUnitVectors(V(-0.14, -0.29, -0.52).normalize(), V(-0.72, 0.68, -0.15).normalize());
  const swing = new THREE.Quaternion();
  if (spec.patch) backPatch(g);
  const papers = spec.papers && thrownPapers(g, spec);
  g.userData.act = (t) => {
    const [a, b] = spec.greet ?? [1e9, 1e9 + 1];
    const k = smooth(a, a + 0.45, t) * (1 - smooth(b - 0.4, b, t));
    left.quaternion.identity().slerp(up, k);
    left.quaternion.premultiply(swing.setFromAxisAngle(V(0, 0, 1), 0.22 * k * Math.sin((t - a) * 8)));
    head.rotation.y = -(spec.look ?? 0) * 0.95 * smooth(a - 0.35, a + 0.1, t) * (1 - smooth(b - 0.1, b + 0.4, t));
    head.rotation.x = 0.2 * k * Math.max(0, Math.sin((t - a) * 5));
    papers?.(t);
  };
  shadowUnder(g, 0.65, 1, -1);
  return g;
}

export function tractor(spec) {
  const g = new THREE.Group();
  const paint = mat(spec.color, 0.45, 0.1, { clearcoat: 0.5 });
  const steel = mat(0x3a3a38, 0.7, 0.4);
  for (const s of [-1, 1]) {
    wheel(g, 0.78, 0.42, s * 0.78, 0.78, 0.75);
    wheel(g, 0.42, 0.26, s * 0.68, 0.42, -1.45);
    mesh(g, new THREE.CylinderGeometry(0.92, 0.92, 0.46, 28, 1, true, -0.3, 2.5).rotateZ(Math.PI / 2), mat(spec.color, 0.45, 0.1, { side: THREE.DoubleSide }), s * 0.78, 0.8, 0.75);
    mesh(g, new THREE.CylinderGeometry(0.09, 0.09, 0.05, 18).rotateX(Math.PI / 2), glow(0xfff0d0, 12), s * 0.24, 1.12, -2.03);
    for (const z of [-0.1, 1.2]) bar(g, [s * 0.62, 1.3, z], [s * 0.56, 2.32, z + 0.05], 0.035, 0.035, dark());
  }
  mesh(g, new RoundedBoxGeometry(0.72, 0.62, 1.95, 4, 0.12), paint, 0, 1.14, -1.05);
  mesh(g, new RoundedBoxGeometry(0.6, 0.46, 0.04, 3, 0.02), dark(), 0, 1.1, -2.03);
  mesh(g, new RoundedBoxGeometry(0.5, 0.4, 3, 3, 0.05), steel, 0, 0.7, -0.4);
  bar(g, [0.28, 1.4, -1.2], [0.28, 2.15, -1.2], 0.04, 0.035, steel);
  mesh(g, new RoundedBoxGeometry(1.35, 0.1, 1.6, 4, 0.05), paint, 0, 2.38, 0.55);
  mesh(g, new RoundedBoxGeometry(1.1, 0.12, 1.2, 3, 0.04), steel, 0, 0.95, 0.5);
  // the farmer, with a hat
  bar(g, [0, 1.25, 0.7], [0, 1.72, 0.62], 0.19, 0.18, mat(0x4d6a86, 0.9));
  mesh(g, new THREE.SphereGeometry(0.12, 20, 16), mat(0x9a6a4a, 0.8), 0, 1.98, 0.58);
  mesh(g, new THREE.CylinderGeometry(0.24, 0.25, 0.025, 24), mat(0xcbb27a, 0.95), 0, 2.06, 0.58);
  mesh(g, new THREE.CylinderGeometry(0.11, 0.13, 0.12, 20), mat(0xcbb27a, 0.95), 0, 2.12, 0.58);
  for (const s of [-1, 1]) bar(g, [s * 0.2, 1.7, 0.6], [s * 0.18, 1.45, 0.12], 0.06, 0.045, mat(0x4d6a86, 0.9));
  mesh(g, new THREE.TorusGeometry(0.2, 0.018, 8, 24).rotateX(1.1), dark(), 0, 1.45, 0.05);
  shadowUnder(g, 1.9, 1.7, -2.1);
  return g;
}

/** Two axles, low boards, and hay. The bar in front reaches to the tractor. */
export function haywagon() {
  const g = new THREE.Group();
  const wood = mat(0x7a5a38, 0.9);
  const hay = [0xa38a56, 0x94794a, 0xb09a68].map((c) => mat(c, 1));
  mesh(g, new RoundedBoxGeometry(2.05, 0.14, 4.5, 3, 0.03), wood, 0, 0.88, 0);
  for (const s of [-1, 1]) {
    for (const y of [1.05, 1.27]) mesh(g, new RoundedBoxGeometry(0.05, 0.17, 4.5, 2, 0.02), wood, s * 1.01, y, 0);
    for (const z of [-1.45, 1.45]) wheel(g, 0.4, 0.22, s * 0.82, 0.4, z);
    mesh(g, new RoundedBoxGeometry(0.2, 0.13, 0.05, 3, 0.02), glow(0xff5a08, 1.2), s * 0.85, 0.78, 2.28).name = 'brake';
    mesh(g, new THREE.CylinderGeometry(0.08, 0.08, 0.03, 3).rotateX(Math.PI / 2), mat(0xc8281c, 0.5, 0, { emissive: 0xc8281c, emissiveIntensity: 0.25 }), s * 0.5, 0.78, 2.28);
  }
  mesh(g, new THREE.BoxGeometry(2, 0.38, 0.05), wood, 0, 1.12, 2.25);
  for (const [y, w] of [[1.25, 3], [1.85, 3], [2.42, 2]]) for (let i = 0; i < w; i++) for (let j = 0; j < 3; j++) {
    const m = mesh(g, new RoundedBoxGeometry(0.64, 0.56, 1.4, 3, 0.09), hay[(i + j * 2 + Math.round(y)) % 3], (i - (w - 1) / 2) * 0.66, y, (j - 1) * 1.45);
    m.rotation.set(rr(-0.03, 0.03), rr(-0.05, 0.05), rr(-0.03, 0.03));
  }
  for (const s of [-1, 1]) bar(g, [s * 0.5, 0.7, -2.2], [0, 0.6, -3.1], 0.04, 0.04, mat(0x3a3a38, 0.7, 0.4));
  shadowUnder(g, 2.05, 2.3, -2.3);
  return g;
}
