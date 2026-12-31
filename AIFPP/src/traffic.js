// The cars, the van and the truck. Every model faces -z (the way we ride).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { NOISE, V, canvas, fbm, glow, mat, mesh, rnd, rr } from './kit.js';
import { box, capsule, smax, smin, solid } from './shapes.js';
import { withScan } from './surface.js';
import { ball, barrier, box as carton, branch, cow, dog, heap, load, log, person, trunk } from './things.js';
import { loco, racer, superbike, wagon } from './special.js';
import { biker, haywagon, tractor } from './travellers.js';
import { bus, drones, frontSign, gantry, plane, signtrailer, snowyBack, tvRoom } from './intro-models.js';
import { bathtub, busstop, cowcar, cyclist, ducks, goattruck, haytrike, jogger, pianotruck, rowboat, scarecrow, snowman, sofa } from './funny.js';

export const dark = () => mat(0x161616, 0.75);
export const glass = () => mat(0x0a0d11, 0.05, 0.3);
export const chrome = () => mat(0xd8d4cc, 0.18, 1);

/** A wheel that main.js can turn. When it turns fast the holes melt into a ring, as in a real picture. */
export function wheel(car, radius, width, wx, wy, wz) {
  const parent = new THREE.Group();
  parent.name = 'wheel';
  parent.position.set(wx, wy, wz);
  car.add(parent);
  const [x, y, z] = [0, 0, 0];
  const holes = new THREE.Group();
  const ring = mesh(parent, new THREE.CylinderGeometry(radius * 0.55, radius * 0.55, width + 0.018, 28).rotateZ(Math.PI / 2), mat(0x66686a, 0.5, 0.6));
  parent.add(holes);
  parent.userData = { radius, holes, ring };
  mesh(parent, new THREE.CylinderGeometry(radius, radius, width, 36).rotateZ(Math.PI / 2), mat(0x141414, 0.92), x, y, z);
  mesh(parent, new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, width + 0.012, 28).rotateZ(Math.PI / 2), mat(0x8f9194, 0.35, 0.85), x, y, z);
  mesh(parent, new THREE.CylinderGeometry(radius * 0.2, radius * 0.2, width + 0.03, 16).rotateZ(Math.PI / 2), mat(0x3a3a3a, 0.5, 0.7), x, y, z);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    mesh(holes, new THREE.BoxGeometry(width + 0.018, radius * 0.16, radius * 0.24), mat(0x222222, 0.8), x, y + Math.sin(a) * radius * 0.42, z + Math.cos(a) * radius * 0.42).rotation.x = -a;
  }
}
export function shadowUnder(parent, w, from, to) {
  const t = canvas(128, 256, (g) => {
    g.filter = 'blur(14px)';
    g.fillStyle = '#000';
    g.fillRect(24, 24, 80, 208);
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.45, (from - to) * 1.18).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: 0.72, depthWrite: false }));
  m.position.set(0, 0.025, (from + to) / 2);
  parent.add(m);
}
const plate = () =>
  new THREE.MeshStandardMaterial({
    roughness: 0.5,
    map: canvas(256, 72, (g) => {
      g.fillStyle = '#e4e0d2';
      g.fillRect(0, 0, 256, 72);
      g.fillStyle = '#23262b';
      g.font = 'bold 52px Arial';
      g.textAlign = 'center';
      g.fillText('R 4817', 128, 55);
    }),
  });

const shell = new Map();
export const cached = (key, make) => shell.get(key) ?? shell.set(key, make()).get(key);

function car(spec) {
  const g = new THREE.Group();
  const arches = (p, d) => {
    for (const z of [-1.36, 1.32]) d = smax(d, -(Math.hypot(p[1] - 0.33, p[2] - z) - 0.395), 0.04);
    return d;
  };
  // the cabin leans in on every side
  const cabin = (p, grow = 0) => {
    const y = p[1] - 0.86;
    const side = Math.abs(p[0]) - (0.79 - 0.3 * y + grow);
    const front = -(p[2] + 0.72 - 1.25 * y) * 0.64 - grow;
    const back = (p[2] - 1.62 + 0.95 * y) * 0.74 - grow;
    const top = p[1] - (1.4 - 0.045 * (p[2] - 0.35) ** 2 + grow);
    return smax(smax(smax(side, front, 0.14), back, 0.18), smax(top, 0.7 - p[1], 0.05), 0.12);
  };
  const body = cached('car-body', () =>
    solid(
      (p) => {
        const taper = 0.06 * Math.max(0, Math.abs(p[2]) - 1.3) ** 2;
        const q = [Math.abs(p[0]) + taper, p[1], p[2]];
        let d = box(q, [0, 0.56, 0], [0.89, 0.3, 2.2], 0.16);
        d = smin(d, box(q, [0, 0.72, 0.1], [0.84, 0.17, 2.02], 0.12), 0.12);
        d = smax(d, -capsule(q, [0.93, 0.66, -1.9], [0.93, 0.66, 1.95], 0.045), 0.05);
        return arches(p, smax(d, p[1] - (0.93 - 0.05 * Math.max(0, -p[2] - 0.6) ** 1.6), 0.08));
      },
      [-1, 0.18, -2.35], [1, 1.05, 2.35], 0.04, { ao: 0.12 },
    ),
  );
  const paint = mat(spec.color, 0.3, 0.35, { clearcoat: 1, clearcoatRoughness: 0.05, vertexColors: true });
  mesh(g, body, paint);
  mesh(g, cached('car-glass', () => solid((p) => cabin(p), [-0.95, 0.6, -1], [0.95, 1.55, 1.9], 0.035)), glass());
  mesh(g, cached('car-roof', () => solid((p) => smax(cabin(p, 0.014), 1.335 - p[1], 0.02), [-0.95, 1.2, -1], [0.95, 1.6, 1.9], 0.03)), paint);
  const tube = (a, b, r) => mesh(g, new THREE.TubeGeometry(new THREE.LineCurve3(V(...a), V(...b)), 1, r, 8), paint);
  for (const s of [-1, 1]) {
    tube([s * 0.76, 0.86, -0.66], [s * 0.62, 1.36, -0.08], 0.032);
    tube([s * 0.78, 0.86, 0.4], [s * 0.64, 1.37, 0.42], 0.034);
    tube([s * 0.76, 0.86, 1.52], [s * 0.62, 1.34, 1.07], 0.05);
    const m = mesh(g, new THREE.SphereGeometry(0.1, 20, 14), paint, s * 0.98, 0.96, -0.42);
    m.scale.set(1.1, 0.75, 0.6);
    for (const z of [-1.36, 1.32]) wheel(g, 0.33, 0.21, s * 0.79, 0.33, z);
    mesh(g, new RoundedBoxGeometry(0.4, 0.15, 0.1, 3, 0.04), glass(), s * 0.6, 0.7, -2.14);
    mesh(g, new RoundedBoxGeometry(0.27, 0.095, 0.1, 3, 0.03), glow(0xfff0d8, spec.parked || spec.unlit ? 0 : spec.bright ? 40 : 20), s * 0.6, 0.7, -2.155);
    mesh(g, new RoundedBoxGeometry(0.34, 0.14, 0.08, 3, 0.03), glow(0xff1c08, 1.2), s * 0.62, 0.76, 2.155).name = spec.unlit ? 'off' : 'brake';
  }
  mesh(g, new RoundedBoxGeometry(0.8, 0.12, 0.06, 3, 0.02), dark(), 0, 0.67, -2.19);
  mesh(g, new RoundedBoxGeometry(1.3, 0.17, 0.06, 3, 0.02), dark(), 0, 0.42, -2.2);
  mesh(g, new RoundedBoxGeometry(1.4, 0.16, 0.06, 3, 0.02), dark(), 0, 0.4, 2.2);
  mesh(g, new RoundedBoxGeometry(0.9, 0.025, 0.04, 2, 0.01), chrome(), 0, 0.77, 2.2);
  for (const [z, r] of [[2.235, 0], [-2.235, Math.PI]]) mesh(g, new THREE.PlaneGeometry(0.46, 0.13), plate(), 0, z > 0 ? 0.6 : 0.42, z).rotation.y = r;
  if (spec.unlit) g.traverse((o) => o.name === 'off' && (o.material.emissiveIntensity = 0));
  if (spec.door) carDoor(g, spec, paint);
  shadowUnder(g, 1.8, 2.2, -2.2);
  return g;
}

/** The left front door. It opens towards the road at second spec.door. */
function carDoor(g, spec, paint) {
  const hinge = new THREE.Group();
  hinge.position.set(-0.9, 0, -0.62);
  g.add(hinge);
  mesh(hinge, new RoundedBoxGeometry(0.07, 0.55, 1.05, 3, 0.03), paint, 0, 0.62, 0.53);
  mesh(hinge, new RoundedBoxGeometry(0.03, 0.5, 0.95, 3, 0.01), dark(), 0.045, 0.62, 0.53);
  mesh(hinge, new RoundedBoxGeometry(0.025, 0.42, 0.72, 3, 0.01), glass(), 0.07, 1.1, 0.62);
  for (const [z, x] of [[0.24, 0.05], [1.0, 0.07]]) mesh(hinge, new THREE.BoxGeometry(0.04, 0.46, 0.05), paint, x, 1.1, z);
  // the dark opening behind it
  const hole = mesh(g, new THREE.BoxGeometry(0.02, 0.62, 1), mat(0x070707, 1), -0.905, 0.66, -0.09);
  g.userData.act = (t) => {
    const u = Math.min(1, Math.max(0, (t - spec.door) / 0.32));
    hinge.rotation.y = -1.25 * u * u * (3 - 2 * u);
    hinge.visible = hole.visible = u > 0;
  };
}

function van(spec) {
  const g = new THREE.Group();
  const paint = mat(spec.color, 0.42, 0.1, { clearcoat: 0.7, vertexColors: true });
  mesh(
    g,
    solid(
      (p) => {
        const q = [Math.abs(p[0]) + 0.05 * Math.max(0, p[1] - 1.1), p[1], p[2]];
        let d = box(q, [0, 1.22, 0.1], [0.97, 0.93, 2.45], 0.16);
        d = smax(d, -(p[2] + 2.42 - 0.62 * Math.max(0, p[1] - 1.12)) * 0.85, 0.12);
        d = smin(d, box(q, [0, 0.72, -2.2], [0.93, 0.36, 0.45], 0.14), 0.1);
        d = smax(d, -capsule(q, [1, 1.02, -2.2], [1, 1.02, 2.4], 0.035), 0.04);
        for (const z of [-1.65, 1.6]) d = smax(d, -(Math.hypot(p[1] - 0.36, p[2] - z) - 0.43), 0.04);
        return d;
      },
      [-1.1, 0.2, -2.85], [1.1, 2.3, 2.75], 0.05, { ao: 0.14 },
    ),
    paint,
  );
  const rear = 2.56;
  for (const s of [-1, 1]) {
    mesh(g, new RoundedBoxGeometry(0.68, 0.6, 0.03, 3, 0.012), glass(), s * 0.42, 1.55, rear - 0.005);
    mesh(g, new RoundedBoxGeometry(0.11, 0.55, 0.06, 3, 0.02), glow(0xff1c08, 1.2), s * 0.875, 1.02, rear - 0.02).name = 'brake';
    mesh(g, new RoundedBoxGeometry(0.03, 0.42, 1, 3, 0.012), glass(), s * 0.945, 1.58, -1.35);
    for (const y of [0.75, 1.3, 1.85]) mesh(g, new THREE.BoxGeometry(0.05, 0.1, 0.05), dark(), s * 0.93, y, rear);
    mesh(g, new RoundedBoxGeometry(0.1, 0.3, 0.12, 3, 0.03), dark(), s * 1.09, 1.42, -1.85);
    mesh(g, new RoundedBoxGeometry(0.3, 0.16, 0.08, 3, 0.03), glow(0xfff0d8, 10), s * 0.7, 0.8, -2.63);
    for (const z of [-1.65, 1.6]) wheel(g, 0.36, 0.23, s * 0.85, 0.36, z);
  }
  mesh(g, new THREE.BoxGeometry(0.012, 1.75, 0.02), dark(), 0, 1.25, rear);
  mesh(g, new RoundedBoxGeometry(0.05, 0.2, 0.05, 2, 0.02), chrome(), 0.09, 1.08, rear + 0.02);
  mesh(g, new RoundedBoxGeometry(1.86, 0.2, 0.16, 3, 0.05), dark(), 0, 0.42, rear);
  mesh(g, new THREE.PlaneGeometry(0.5, 0.14), plate(), -0.4, 0.9, rear + 0.012);
  if (spec.snow) snowyBack(g, spec);
  shadowUnder(g, 1.95, 2.5, -2.5);
  return g;
}

/** Origin at the back doors; the cab is at z -11.6. */
function truck(spec) {
  const g = new THREE.Group();
  const back = canvas(1024, 1100, (c, w, h) => {
    c.fillStyle = '#c9c4ba';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = '#77736c';
    c.lineWidth = 7;
    c.strokeRect(16, 16, w / 2 - 20, h - 32);
    c.strokeRect(w / 2 + 4, 16, w / 2 - 20, h - 32);
    for (let i = 0; i < 420; i++) {
      c.fillStyle = `rgba(70,52,34,${rr(0.02, 0.09)})`;
      c.fillRect(rnd() * w, h - rnd() ** 2 * h, rr(2, 9), rr(30, 200));
    }
    const q = c.createLinearGradient(0, h * 0.5, 0, h);
    q.addColorStop(0, 'rgba(80,58,36,0)');
    q.addColorStop(1, 'rgba(80,58,36,.62)');
    c.fillStyle = q;
    c.fillRect(0, h * 0.5, w, h / 2);
    for (let x = 0; x < w; x += 64) {
      c.fillStyle = (x / 64) % 2 ? '#d8d4cc' : '#b3261e';
      c.fillRect(x, h - 62, 64, 30);
    }
  });
  const sideMap = canvas(2048, 660, (c, w, h) => {
    c.fillStyle = '#a7a299';
    c.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 16) {
      c.fillStyle = x % 32 ? 'rgba(255,255,255,.13)' : 'rgba(0,0,0,.16)';
      c.fillRect(x, 0, 8, h);
    }
    c.fillStyle = '#8c2f22';
    c.fillRect(0, h * 0.62, w, h * 0.11);
    for (let i = 0; i < 500; i++) {
      c.fillStyle = `rgba(66,48,30,${rr(0.02, 0.1)})`;
      c.fillRect(rnd() * w, h - rnd() ** 2 * h, rr(3, 16), rr(30, 160));
    }
    for (let x = 0; x < w; x += 128) {
      c.fillStyle = (x / 128) % 2 ? '#d8d4cc' : '#b3261e';
      c.fillRect(x, h - 26, 90, 16);
    }
  });
  const paint = mat(0x8f8a82, 0.95);
  const side = withScan(mat(0xffffff, 0.7, 0.1, { map: sideMap }), 'ribbed', { size: 2.7, grain: 0.45, bumps: 0.8 });
  const steel = mat(0x8d8d8c, 0.35, 0.9);
  const black = mat(0x1b1a19, 0.8);
  if (spec.front) frontSign(g);
  if (spec.load === 'tv') tvRoom(g, spec);
  else if (spec.load) load(g, spec.load);
  else mesh(g, new THREE.BoxGeometry(2.5, 2.75, 8.6), [side, side, paint, paint, mat(0xffffff, 0.55, 0.1, { map: back }), paint], 0, 2.45, -4.3);
  if (!spec.load) for (const x of [-0.86, -0.3, 0.3, 0.86]) {
    mesh(g, new THREE.CylinderGeometry(0.02, 0.02, 2.6, 10), steel, x, 2.45, 0.05);
    for (const y of [1.25, 2.1, 3.6]) mesh(g, new THREE.BoxGeometry(0.11, 0.07, 0.06), steel, x, y, 0.05);
  }
  if (!spec.load) for (const x of [-0.44, 0.44]) mesh(g, new THREE.BoxGeometry(0.42, 0.035, 0.05), steel, x, 1.78, 0.09);
  for (const x of [-1.25, 1.25]) {
    if (!spec.load) mesh(g, new THREE.BoxGeometry(0.07, 2.8, 0.1), steel, x, 2.45, 0.03);
    if (!spec.load) for (const y of [1.4, 2.4, 3.4]) mesh(g, new THREE.BoxGeometry(0.16, 0.09, 0.09), steel, x * 0.94, y, 0.06);
    mesh(g, new THREE.BoxGeometry(0.05, 0.5, 4.2), black, x * 0.98, 0.72, -5.6);
    mesh(g, new THREE.CylinderGeometry(0.3, 0.3, 1.1, 24).rotateX(Math.PI / 2), steel, x * 0.8, 0.72, -9.0);
    mesh(g, new RoundedBoxGeometry(0.12, 0.6, 0.22, 3, 0.03), black, x * 1.12, 2.3, -11.35);
    mesh(g, new RoundedBoxGeometry(0.03, 0.75, 0.95, 3, 0.012), glass(), x * 0.965, 2.25, -10.6);
  }
  if (!spec.load) mesh(g, new THREE.BoxGeometry(2.52, 0.09, 0.12), steel, 0, 3.86, 0);
  mesh(g, new THREE.BoxGeometry(2.4, 0.16, 8.4), black, 0, 0.98, -4.3);
  mesh(g, new RoundedBoxGeometry(2.4, 0.17, 0.14, 3, 0.03), black, 0, 0.58, -0.08);
  for (const x of [-0.8, 0.8]) mesh(g, new THREE.BoxGeometry(0.1, 0.4, 0.1), black, x, 0.78, -0.12);
  for (const x of [-1, 1]) {
    mesh(g, new RoundedBoxGeometry(0.32, 0.13, 0.05, 3, 0.02), black, x, 0.84, 0.02);
    mesh(g, new RoundedBoxGeometry(0.15, 0.1, 0.05, 3, 0.02), glow(0xff1c08, spec.unlit ? 0 : 2.6), x * 1.06, 0.84, 0.04);
    mesh(g, new RoundedBoxGeometry(0.09, 0.1, 0.05, 3, 0.02), glow(0xff7a10, spec.unlit ? 0 : 0.6), x * 0.92, 0.84, 0.04);
    if (!spec.load) mesh(g, new THREE.SphereGeometry(0.035, 12, 8), glow(0xff1c08, spec.unlit ? 0 : 3), x * 1.13, 3.72, 0.06);
    for (const z of [-2.5, -5, -7.5]) mesh(g, new THREE.SphereGeometry(0.035, 10, 8), glow(0xff8a20, spec.unlit ? 0 : 3), x * 1.26, 1.12, z);
    mesh(g, new THREE.BoxGeometry(0.55, 0.62, 0.025), mat(0x0f0f0f, 0.95), x * 0.9, 0.46, -0.75);
    for (const z of [-1.5, -2.7]) {
      wheel(g, 0.5, 0.27, x * 1.08, 0.5, z);
      wheel(g, 0.5, 0.27, x * 0.76, 0.5, z);
    }
    wheel(g, 0.5, 0.3, x * 1.02, 0.5, -10.4);
  }
  mesh(g, new RoundedBoxGeometry(2.4, 2.45, 2.3, 4, 0.16), mat(0x7d2a1c, 0.35, 0.2, { clearcoat: 0.8 }), 0, 1.85, -10.45);
  // the front of the cab
  const face = -11.62;
  mesh(g, new RoundedBoxGeometry(2.1, 0.95, 0.08, 3, 0.03), glass(), 0, 2.45, face);
  mesh(g, new RoundedBoxGeometry(1.5, 0.62, 0.08, 3, 0.03), black, 0, 1.45, face);
  for (const y of [1.28, 1.45, 1.62]) mesh(g, new THREE.BoxGeometry(1.4, 0.035, 0.05), steel, 0, y, face - 0.05);
  mesh(g, new RoundedBoxGeometry(2.45, 0.4, 0.3, 3, 0.06), black, 0, 0.72, face);
  for (const x of [-0.92, 0.92]) {
    mesh(g, new RoundedBoxGeometry(0.42, 0.24, 0.1, 3, 0.04), black, x, 0.98, face - 0.08);
    mesh(g, new RoundedBoxGeometry(0.3, 0.16, 0.1, 3, 0.04), glow(0xfff0d8, spec.dir > 0 || spec.parked ? 0 : spec.bright ? 45 : 22), x, 0.98, face - 0.11);
    mesh(g, new THREE.SphereGeometry(0.04, 10, 8), glow(0xffa030, spec.unlit || spec.parked ? 0 : 3), x, 3.1, face);
  }
  mesh(g, new RoundedBoxGeometry(0.46, 0.13, 0.02, 2, 0.01), plate(), 0, 0.8, 0.02);
  shadowUnder(g, 2.5, 0, -11.6);
  return g;
}

function deer() {
  const g = new THREE.Group();
  const body = cached('deer', () =>
    solid(
      (p) => {
        const q = [Math.abs(p[0]), p[1], p[2]];
        let d = capsule(p, [0, 1.02, -0.38], [0, 1.05, 0.48], 0.23, 0.21);
        d = smin(d, capsule(p, [0, 1.15, -0.5], [0, 1.62, -0.86], 0.14, 0.085), 0.16);
        d = smin(d, capsule(p, [0, 1.68, -0.86], [0, 1.58, -1.18], 0.1, 0.05), 0.06);
        d = smin(d, capsule(q, [0.06, 1.74, -0.82], [0.2, 1.86, -0.78], 0.035, 0.02), 0.04);
        // legs stretched for a jump
        d = smin(d, capsule(q, [0.12, 0.95, -0.42], [0.13, 0.6, -0.8], 0.085, 0.045), 0.08);
        d = smin(d, capsule(q, [0.13, 0.6, -0.8], [0.13, 0.42, -1.12], 0.042, 0.028), 0.03);
        d = smin(d, capsule(q, [0.13, 1, 0.45], [0.14, 0.62, 0.78], 0.12, 0.055), 0.1);
        d = smin(d, capsule(q, [0.14, 0.62, 0.78], [0.14, 0.3, 1.14], 0.045, 0.028), 0.03);
        d = smin(d, capsule(q, [0.05, 1.76, -0.84], [0.17, 2.02, -0.74], 0.018, 0.014), 0.02);
        d = smin(d, capsule(q, [0.17, 2.02, -0.74], [0.24, 2.26, -0.9], 0.014, 0.01), 0.02);
        return smin(d, capsule(p, [0, 1.12, 0.66], [0, 1.02, 0.78], 0.05, 0.03), 0.04);
      },
      [-0.4, 0.2, -1.35], [0.4, 2.35, 1.3], 0.028, { ao: 0.1 },
    ),
  );
  mesh(g, body, mat(0x4f3a28, 0.95, 0, { vertexColors: true }));
  for (const x of [-0.07, 0.07]) mesh(g, new THREE.SphereGeometry(0.018, 10, 8), mat(0x0a0806, 0.1), x, 1.7, -0.93);
  return g;
}
/** A deer that stands on its legs. It turns its head to us (from second spec.look), then walks away. */
function doe(spec) {
  const g = new THREE.Group();
  const fur = mat(0x9a6c46, 0.9, 0, { vertexColors: true });
  // short hair in strands, a pale belly and throat, a darker back
  fur.onBeforeCompile = (s) => {
    s.vertexShader = 'varying vec3 fp,fn;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nfp=position;fn=normal;');
    s.fragmentShader = NOISE + 'varying vec3 fp,fn;\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      vec3 fq=fp*vec3(150.,26.,34.);float hair=n(fq.xz+fq.y*.7)*.6+n(fq.yz*.8+9.)*.6;float fd=normalize(fn).y;
      diffuseColor.rgb*=.62+.62*hair;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.62,.52,.42)*(.7+.5*hair),smoothstep(-.35,-.85,fd)*.8);diffuseColor.rgb*=1.-.35*smoothstep(.6,1.,fd);`);
  };
  const body = cached('doe-body', () =>
    solid((p) => {
      const q = [Math.abs(p[0]) * 1.12, p[1], p[2]];
      let d = capsule(q, [0, 1.03, -0.36], [0, 1.1, 0.12], 0.245, 0.18);
      d = smin(d, capsule(q, [0, 1.1, 0.12], [0, 1.12, 0.45], 0.18, 0.2), 0.14);
      d = smin(d, capsule(q, [0.09, 1.02, 0.42], [0.12, 0.8, 0.46], 0.15, 0.09), 0.1);
      d = smin(d, capsule(q, [0.1, 1.02, -0.4], [0.12, 0.84, -0.42], 0.13, 0.08), 0.08);
      d = smin(d, capsule(q, [0, 1.08, -0.45], [0, 1.24, -0.58], 0.18, 0.13), 0.14);
      return smin(d, capsule(p, [0, 1.16, 0.62], [0, 1.02, 0.74], 0.05, 0.03), 0.05);
    }, [-0.35, 0.7, -0.85], [0.35, 1.45, 0.9], 0.026, { ao: 0.1 }));
  mesh(g, body, fur);
  // neck and head turn around the shoulders
  const neck = new THREE.Group();
  neck.position.set(0, 1.18, -0.52);
  neck.rotation.order = 'YXZ';
  g.add(neck);
  mesh(neck, cached('doe-neck', () => solid((p) => capsule(p, [0, -0.08, 0.05], [0, 0.42, -0.24], 0.16, 0.072), [-0.2, -0.3, -0.4], [0.2, 0.55, 0.25], 0.02, { ao: 0.08 })), fur);
  const head = new THREE.Group();
  head.position.set(0, 0.45, -0.25);
  head.rotation.order = 'YXZ';
  neck.add(head);
  mesh(head, cached('doe-head', () =>
    solid((p) => {
      const q = [Math.abs(p[0]), p[1], p[2]];
      let d = smin(capsule(p, [0, 0.03, 0.02], [0, 0, -0.1], 0.098, 0.07), capsule(p, [0, 0, -0.1], [0, -0.06, -0.25], 0.062, 0.044), 0.05);
      d = smin(d, capsule(q, [0.09, 0.09, 0.05], [0.25, 0.16, 0.08], 0.05, 0.016), 0.03);
      d = smin(d, capsule(q, [0.045, 0.11, 0.03], [0.14, 0.4, 0.12], 0.018, 0.013), 0.02);
      d = smin(d, capsule(q, [0.14, 0.4, 0.12], [0.2, 0.62, -0.02], 0.013, 0.008), 0.02);
      return smin(d, capsule(q, [0.1, 0.28, 0.08], [0.13, 0.42, -0.06], 0.011, 0.007), 0.02);
    }, [-0.3, -0.18, -0.34], [0.3, 0.68, 0.22], 0.0105, { ao: 0.05 })), fur);
  mesh(head, new THREE.SphereGeometry(0.028, 12, 10), mat(0x0d0a08, 0.35), 0, -0.055, -0.275);
  for (const x of [-0.078, 0.078]) mesh(head, new THREE.SphereGeometry(0.03, 16, 12), mat(0x050403, 0.04, 0, { clearcoat: 1 }), x, 0.038, -0.062);
  const leg = cached('doe-leg', () => solid((p) => {
    let d = capsule(p, [0, 0, 0], [0, -0.42, 0.02], 0.085, 0.042);
    d = smin(d, capsule(p, [0, -0.42, 0.02], [0, -0.92, 0], 0.036, 0.026), 0.03);
    return smin(d, capsule(p, [0, -0.93, 0], [0, -0.97, -0.03], 0.036, 0.034), 0.02);
  }, [-0.13, -1.02, -0.14], [0.13, 0.12, 0.14], 0.016, { ao: 0.05 }));
  const legs = [[-0.12, -0.42, 0], [0.12, -0.42, Math.PI], [-0.12, 0.44, Math.PI], [0.12, 0.44, 0]].map(([x, z, phase]) => {
    const hip = new THREE.Group();
    hip.position.set(x, 1, z);
    mesh(hip, leg, fur);
    g.add(hip);
    return { hip, phase };
  });
  g.userData.act = (t) => {
    const u = t - spec.look;
    // -1: it stands beside the road and follows us with its head
    const go = spec.look < 0 ? 0 : Math.max(0, Math.min(1, (u - 3.6) / 0.7));
    const see = 1 - go;
    const tilt = Math.max(0, 1 - Math.abs(u - 2.3) / 0.7);
    const turn = 0.75 * see * Math.sign(spec.turn);
    // it bends down to have a better look
    const bow = spec.look < 0 ? 0 : 0.8 * see * Math.max(0, Math.min(1, (u - 1.1) / 0.9));
    neck.rotation.set(-bow + 0.1 * go * Math.sin(u * 5), turn, 0);
    head.rotation.set(-0.12 * see - bow * 0.15 + 0.05 * Math.sin(t * 1.1), turn, 0.22 * tilt * see);
    for (const { hip, phase } of legs) hip.rotation.x = 0.42 * go * Math.sin(u * 6.2 + phase);
  };
  return g;
}
function rock(spec) {
  const g = new THREE.Group();
  const shape = cached('rock', () => {
    const r = mergeVertices(new THREE.IcosahedronGeometry(1, 5).deleteAttribute('uv').deleteAttribute('normal'));
    const p = r.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      const k = 0.62 + 0.62 * fbm(x * 1.3 + 5, y * 1.3 + z * 1.7 + 3) + 0.12 * fbm(x * 5, y * 5 + z * 6);
      p.setXYZ(i, x * k * 1.1, y * k * 0.9, z * k);
    }
    r.computeVertexNormals();
    return r;
  });
  mesh(g, shape, withScan(mat(spec.color, 1), 'rock', { size: 1.5, bumps: 1.3 })).scale.setScalar(spec.size);
  return g;
}

export const buildVehicle = (spec) => ({ car, van, truck, deer, doe, rock, racer, superbike, biker, cyclist, cowcar, sofa, bathtub, scarecrow, haytrike, goattruck, jogger, busstop, snowman, rowboat, pianotruck, ducks, tractor, haywagon, loco, wagon, ball, barrier, box: carton, branch, cow, dog, heap, log, person, trunk, gantry, bus, plane, drones, signtrailer: (q) => signtrailer(q, buildVehicle) })[spec.kind](spec);
