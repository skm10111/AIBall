// The models of the funny moments (FUNNY in places.js). Every model faces -z, the way we ride.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { V, canvas, glow, mat, mesh, smooth } from './kit.js';
import { box, capsule, smax, smin, solid } from './shapes.js';
import { cowHead, fur } from './things.js';
import { eatenSign, fieldSign } from './intro-models.js';
import { cached, chrome, dark, glass, shadowUnder, wheel } from './traffic.js';

const UP = V(0, 1, 0);
/** A round limb or tube that can get new ends in every picture. */
export function link(parent, ra, rb, material) {
  const tube = mesh(parent, new THREE.CylinderGeometry(rb, ra, 1, 14), material);
  const ends = [ra, rb].map((r) => mesh(parent, new THREE.SphereGeometry(r, 14, 10), material));
  return (a, b) => {
    const d = b.clone().sub(a);
    tube.position.copy(a).addScaledVector(d, 0.5);
    tube.scale.y = d.length();
    tube.quaternion.setFromUnitVectors(UP, d.normalize());
    ends[0].position.copy(a);
    ends[1].position.copy(b);
  };
}
/** Where the knee or elbow is between a and b; l1 and l2 are the lengths, `way` is where it points. */
export function joint(a, b, l1, l2, way) {
  const d = b.clone().sub(a);
  const long = Math.min(d.length(), l1 + l2 - 0.001);
  d.normalize();
  const along = (l1 * l1 - l2 * l2 + long * long) / (2 * long);
  const out = way.clone().addScaledVector(d, -way.dot(d)).normalize();
  return a.clone().addScaledVector(d, along).addScaledVector(out, Math.sqrt(Math.max(0, l1 * l1 - along * along)));
}

/** What the cyclist wears: shirt, trousers, hat or helmet, and what is in the basket. */
const CYCLISTS = [
  { shirt: 0xe9e6dc, trousers: 0x2b2e36, bike: 0x2f6f5a, tie: 0xb02a22, hat: 'cap', load: 'case' },
  { shirt: 0xc8553a, trousers: 0x8a7a58, bike: 0x9c2b24, hat: 'straw', load: 'bread' },
  { shirt: 0x5a86b0, trousers: 0x4a4038, bike: 0xd8b13a, hat: 'helmet', load: 'flowers' },
];

/**
 * An ordinary city bicycle with a basket, and somebody who sits upright on it as on the way to the shop.
 * turns(t): how far the pedals have turned. push(t): 0 = relaxed, 1 = stands up on the pedals. look(t): + = to the right. wave: [from, to]
 */
export function cyclist(spec) {
  const g = new THREE.Group();
  const c = CYCLISTS[spec.wear % CYCLISTS.length];
  const paint = mat(c.bike, 0.3, 0.2, { clearcoat: 1 });
  const [shirt, trousers, skin, black] = [mat(c.shirt, 0.85), mat(c.trousers, 0.9), mat(0x9a6a4a, 0.75), mat(0x161514, 0.75)];
  const tube = (a, b, r, m = paint) => link(g, r, r, m)(V(...a), V(...b));
  // --- the bicycle
  const wheels = [-0.56, 0.5].map((z) => {
    const w = new THREE.Group();
    w.position.set(0, 0.34, z);
    g.add(w);
    mesh(w, new THREE.TorusGeometry(0.32, 0.02, 10, 44).rotateY(Math.PI / 2), black);
    mesh(w, new THREE.TorusGeometry(0.297, 0.011, 8, 44).rotateY(Math.PI / 2), chrome());
    mesh(w, new THREE.CylinderGeometry(0.022, 0.022, 0.09, 12).rotateZ(Math.PI / 2), chrome());
    for (let i = 0; i < 9; i++) mesh(w, new THREE.CylinderGeometry(0.0022, 0.0022, 0.59, 4), chrome()).rotation.x = (i / 9) * Math.PI;
    mesh(g, new THREE.TorusGeometry(0.36, 0.022, 8, 26, 2.2).rotateZ(z < 0 ? 0.55 : 0.35).rotateY(Math.PI / 2), paint, 0, 0.34, z).scale.x = 1.5;
    return w;
  });
  const [crank, seat, neck] = [[0, 0.3, 0.06], [0, 0.86, 0.22], [0, 0.9, -0.36]];
  for (const s of [-1, 1]) {
    tube([s * 0.05, 0.34, -0.56], [s * 0.04, 0.72, -0.41], 0.012);
    tube([s * 0.05, 0.34, 0.5], [s * 0.03, 0.3, 0.06], 0.01);
    tube([s * 0.05, 0.34, 0.5], [s * 0.02, 0.76, 0.19], 0.01);
    tube([0, 1.08, -0.36], [s * 0.27, 1.12, -0.26], 0.011, chrome());
    tube([s * 0.27, 1.12, -0.26], [s * 0.29, 1.1, -0.14], 0.017, black);
  }
  tube(crank, seat, 0.017);
  tube(crank, [0, 0.72, -0.41], 0.019);
  tube([0, 0.66, 0.16], [0, 0.82, -0.38], 0.016);
  tube([0, 0.7, -0.42], neck, 0.02);
  tube(neck, [0, 1.08, -0.36], 0.013, chrome());
  mesh(g, new RoundedBoxGeometry(0.17, 0.06, 0.25, 4, 0.028), mat(0x4a2c1a, 0.65), 0, 0.89, 0.25);
  mesh(g, new THREE.CylinderGeometry(0.085, 0.085, 0.008, 24).rotateZ(Math.PI / 2), chrome(), 0.055, 0.3, 0.06);
  mesh(g, new THREE.CylinderGeometry(0.04, 0.045, 0.07, 18).rotateX(Math.PI / 2), chrome(), 0, 0.93, -0.45);
  mesh(g, new THREE.CylinderGeometry(0.034, 0.034, 0.01, 18).rotateX(Math.PI / 2), glow(0xfff0d0, 4), 0, 0.93, -0.49);
  mesh(g, new RoundedBoxGeometry(0.05, 0.035, 0.02, 2, 0.008), glow(0xff1c08, 1.6), 0, 0.76, 0.26);
  // the basket, and what the shop had
  const wicker = mat(0xa27a44, 0.95);
  for (let i = 0; i < 5; i++) mesh(g, new THREE.TorusGeometry(0.155 + i * 0.006, 0.011, 6, 22).rotateX(Math.PI / 2), wicker, 0, 0.98 + i * 0.045, -0.63).scale.z = 0.75;
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    mesh(g, new THREE.CylinderGeometry(0.007, 0.007, 0.2, 5), wicker, Math.cos(a) * 0.165, 1.07, -0.63 + Math.sin(a) * 0.124);
  }
  mesh(g, new THREE.CylinderGeometry(0.15, 0.15, 0.015, 20), wicker, 0, 0.97, -0.63).scale.z = 0.75;
  if (c.load === 'bread') for (const [x, q] of [[-0.06, 0.25], [0.02, -0.12], [0.08, -0.35]]) mesh(g, new THREE.CapsuleGeometry(0.034, 0.42, 5, 12), mat(0xc58a45, 0.85), x, 1.24, -0.63).rotation.z = q;
  if (c.load === 'case') mesh(g, new RoundedBoxGeometry(0.3, 0.26, 0.09, 4, 0.02), mat(0x5a3218, 0.5), 0, 1.16, -0.63);
  if (c.load === 'flowers') for (let i = 0; i < 11; i++) {
    const [x, z] = [Math.cos(i * 2.4) * 0.036 * Math.sqrt(i), Math.sin(i * 2.4) * 0.03 * Math.sqrt(i)];
    mesh(g, new THREE.SphereGeometry(0.038, 10, 8), mat([0xe8c22c, 0xd8456a, 0xf2efe6][i % 3], 0.8), x * 1.1, 1.3 - x * x * 3, -0.63 + z);
    mesh(g, new THREE.CylinderGeometry(0.006, 0.006, 0.2, 5), mat(0x3f6b2e, 0.9), x, 1.18, -0.63 + z);
  }
  // --- the person
  const thigh = [-1, 1].map(() => link(g, 0.075, 0.056, trousers));
  const shin = [-1, 1].map(() => link(g, 0.054, 0.04, trousers));
  const shoes = [-1, 1].map(() => mesh(g, new RoundedBoxGeometry(0.085, 0.07, 0.25, 4, 0.03), black));
  const arms = [-1, 1].map((s) => mesh(g, new THREE.CylinderGeometry(0.011, 0.011, 0.17, 8), chrome(), s * 0.09));
  const [belly, chest, shoulders] = [link(g, 0.13, 0.135, shirt), link(g, 0.135, 0.13, shirt), link(g, 0.075, 0.075, shirt)];
  const upper = [-1, 1].map(() => link(g, 0.058, 0.046, shirt));
  const lower = [-1, 1].map(() => link(g, 0.043, 0.033, skin));
  const hands = [-1, 1].map(() => mesh(g, new THREE.SphereGeometry(0.046, 14, 12), skin));
  const head = new THREE.Group();
  g.add(head);
  mesh(head, new THREE.CylinderGeometry(0.048, 0.055, 0.14, 12), skin, 0, 0.02, 0);
  mesh(head, new THREE.SphereGeometry(0.112, 26, 20), skin, 0, 0.16, 0).scale.set(0.88, 1.12, 1);
  mesh(head, new THREE.SphereGeometry(0.02, 10, 8), skin, 0, 0.15, -0.115);
  for (const s of [-1, 1]) {
    mesh(head, new THREE.SphereGeometry(0.024, 10, 8), skin, s * 0.1, 0.155, 0.005);
    mesh(head, new THREE.SphereGeometry(0.014, 10, 8), black, s * 0.038, 0.185, -0.1);
  }
  // a big moustache
  for (const s of [-1, 1]) mesh(head, new THREE.CapsuleGeometry(0.014, 0.05, 4, 8), mat(0xcfcac0, 0.95), s * 0.032, 0.122, -0.112).rotation.z = s * 1.2;
  if (c.hat === 'cap') {
    mesh(head, new THREE.SphereGeometry(0.122, 24, 12, 0, Math.PI * 2, 0, 1.5), mat(0x6b6456, 0.95), 0, 0.2, 0.01).scale.set(1, 0.72, 1.12);
    mesh(head, new THREE.CylinderGeometry(0.1, 0.1, 0.014, 22), mat(0x5b5548, 0.95), 0, 0.205, -0.075);
  } else if (c.hat === 'straw') {
    mesh(head, new THREE.CylinderGeometry(0.22, 0.235, 0.016, 28), mat(0xd2b670, 0.95), 0, 0.225, 0);
    mesh(head, new THREE.CylinderGeometry(0.095, 0.115, 0.1, 24), mat(0xd2b670, 0.95), 0, 0.28, 0);
    mesh(head, new THREE.CylinderGeometry(0.113, 0.117, 0.03, 24), mat(0x7a2a22, 0.9), 0, 0.245, 0);
  } else mesh(head, new THREE.SphereGeometry(0.135, 26, 14, 0, Math.PI * 2, 0, 1.6), mat(0xe7e2d2, 0.35, 0, { clearcoat: 1 }), 0, 0.185, 0.01).scale.set(0.95, 0.95, 1.1);
  // the tie flies over the shoulder
  const tie = c.tie ? [0, 1, 2].map((i) => link(g, 0.022 + i * 0.006, 0.027 + i * 0.006, mat(c.tie, 0.8))) : [];

  g.userData.act = (t) => {
    const turn = spec.turns(t);
    const push = spec.push(t);
    const way = spec.s(t) / 0.34;
    for (const w of wheels) w.rotation.x = -way;
    // standing up on the pedals the bicycle swings from side to side
    const swing = push * Math.sin(turn);
    g.rotation.z = 0.075 * swing;
    const hips = V(-0.03 * swing, 0.98 + 0.15 * push, 0.22 - 0.13 * push);
    const breast = V(-0.05 * swing, 1.46 - 0.05 * push, 0.12 - 0.36 * push);
    const middle = hips.clone().lerp(breast, 0.5).add(V(0, 0.01, 0.03 + 0.05 * push));
    belly(hips, middle);
    chest(middle, breast);
    shoulders(breast.clone().add(V(-0.15, 0.02, 0)), breast.clone().add(V(0.15, 0.02, 0)));
    head.position.copy(breast).add(V(0, 0.1, -0.02 - 0.05 * push));
    head.rotation.set(-0.12 * push + 0.12 * spec.nod(t), -spec.look(t) * 1.5, 0);
    [-1, 1].forEach((s, i) => {
      const a = -turn + (s > 0 ? 0 : Math.PI);
      const pedal = V(s * 0.13, crank[1] + 0.17 * Math.sin(a), crank[2] + 0.17 * Math.cos(a));
      arms[i].position.set(s * 0.075, crank[1] + 0.085 * Math.sin(a), crank[2] + 0.085 * Math.cos(a));
      arms[i].rotation.x = Math.PI / 2 - a;
      const ankle = pedal.clone().add(V(0, 0.1, 0.06));
      const hip = hips.clone().add(V(s * 0.085, 0, 0));
      const knee = joint(hip, ankle, 0.43, 0.43, V(s * 0.12, 0.3, -1));
      thigh[i](hip, knee);
      shin[i](knee, ankle);
      shoes[i].position.copy(pedal).add(V(0, 0.04, -0.03));
      shoes[i].rotation.x = 0.22 * Math.sin(a);
      // one hand may leave the bar and wave
      const [from, to] = s > 0 && spec.wave ? spec.wave : [1e9, 1e9 + 1];
      const k = smooth(from, from + 0.4, t) * (1 - smooth(to - 0.4, to, t));
      const shoulder = breast.clone().add(V(s * 0.17, 0.02, 0));
      const hand = V(s * 0.285, 1.14, -0.2).lerp(breast.clone().add(V(0.36 + 0.12 * Math.sin((t - from) * 11), 0.52, 0.02)), k);
      const elbow = joint(shoulder, hand, 0.29, 0.28, V(s * 0.9, -0.6 + 0.4 * k, 0.5));
      upper[i](shoulder, elbow);
      lower[i](elbow, hand);
      hands[i].position.copy(hand);
    });
    let from = breast.clone().add(V(-0.03, 0.08, -0.1));
    tie.forEach((part, i) => {
      const to = from.clone().add(V(-0.06, i ? 0.01 + 0.03 * Math.sin(t * 17 - i * 1.4) : 0.05, i ? 0.13 : 0.1));
      part(from, to);
      from = to;
    });
  };
  shadowUnder(g, 0.5, 0.85, -0.9);
  return g;
}

/** A head with ears, eyes and a moustache, for somebody who sits. */
export function face(parent, skin, moustache) {
  const head = new THREE.Group();
  parent.add(head);
  const black = mat(0x161514, 0.75);
  mesh(head, new THREE.CylinderGeometry(0.048, 0.055, 0.14, 12), skin, 0, 0.02, 0);
  mesh(head, new THREE.SphereGeometry(0.112, 26, 20), skin, 0, 0.16, 0).scale.set(0.88, 1.12, 1);
  mesh(head, new THREE.SphereGeometry(0.02, 10, 8), skin, 0, 0.15, -0.115);
  for (const s of [-1, 1]) {
    mesh(head, new THREE.SphereGeometry(0.024, 10, 8), skin, s * 0.1, 0.155, 0.005);
    mesh(head, new THREE.SphereGeometry(0.014, 10, 8), black, s * 0.038, 0.185, -0.1);
    if (moustache) mesh(head, new THREE.CapsuleGeometry(0.014, 0.05, 4, 8), mat(moustache, 0.95), s * 0.032, 0.122, -0.112).rotation.z = s * 1.2;
  }
  return head;
}

/** A small open car. Somebody drives, and behind sits a cow, as if that were normal (or, with `snowman`, a snowman in front). look(t): 0 = it looks at the road, 1 = at us, who are to the right of it */
export function cowcar(spec) {
  const g = new THREE.Group();
  const paint = mat([0x9cc4b2, 0xd9c79a, 0xa8463a][spec.wear % 3], 0.35, 0.1, { clearcoat: 0.8, vertexColors: true });
  mesh(g, cached('cowcar', () => solid((p) => {
    const q = [Math.abs(p[0]), p[1], p[2]];
    let d = box(q, [0, 0.62, 0], [0.77, 0.32, 1.78], 0.2);
    d = smin(d, capsule(q, [0.66, 0.56, -1.2], [0.66, 0.56, -1], 0.27, 0.27), 0.12);
    d = smin(d, capsule(q, [0.66, 0.56, 1.05], [0.66, 0.56, 1.25], 0.27, 0.27), 0.12);
    d = smax(d, -box(q, [0, 1.05, 0.32], [0.6, 0.5, 0.95], 0.1), 0.05);
    for (const z of [-1.12, 1.14]) d = smax(d, -Math.max(Math.hypot(p[1] - 0.31, p[2] - z) - 0.37, 0.45 - q[0]), 0.07);
    return d;
  }, [-1.05, 0.2, -2], [1.05, 1.15, 2], 0.032, { ao: 0.14 })), paint);
  const leather = mat(0x6b4426, 0.65);
  for (const s of [-1, 1]) {
    for (const z of [-1.12, 1.14]) wheel(g, 0.31, 0.19, s * 0.68, 0.31, z);
    mesh(g, new THREE.SphereGeometry(0.115, 20, 14), glow(0xfff2d8, 2), s * 0.52, 0.72, -1.72).scale.z = 0.5;
    mesh(g, new THREE.TorusGeometry(0.115, 0.016, 8, 24), chrome(), s * 0.52, 0.72, -1.75);
    mesh(g, new RoundedBoxGeometry(0.1, 0.16, 0.05, 3, 0.02), glow(0xff1c08, 1.2), s * 0.6, 0.7, 1.76).name = 'brake';
    link(g, 0.014, 0.014, chrome())(V(s * 0.6, 0.9, -0.66), V(s * 0.54, 1.28, -0.46));
  }
  link(g, 0.014, 0.014, chrome())(V(-0.54, 1.28, -0.46), V(0.54, 1.28, -0.46));
  const pane = mesh(g, new THREE.PlaneGeometry(1.1, 0.42), new THREE.MeshStandardMaterial({ color: 0xbfd0d6, roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }), 0, 1.09, -0.56);
  pane.rotation.x = 0.48;
  pane.castShadow = false;
  for (const z of [-1.8, 1.8]) mesh(g, new RoundedBoxGeometry(1.4, 0.09, 0.08, 3, 0.035), chrome(), 0, 0.42, z);
  for (const x of [-0.31, 0.31]) mesh(g, new RoundedBoxGeometry(0.5, 0.5, 0.13, 4, 0.05), leather, x, 0.88, 0.22);
  mesh(g, new RoundedBoxGeometry(1.14, 0.3, 0.12, 4, 0.05), leather, 0, 0.86, 1.2);
  // the one who drives
  const [shirt, skin] = [mat(0x4d6a86, 0.9), mat(0x9a6a4a, 0.75)];
  link(g, 0.15, 0.16, shirt)(V(-0.31, 0.62, 0.02), V(-0.31, 1.12, 0.06));
  link(g, 0.075, 0.075, shirt)(V(-0.46, 1.16, 0.06), V(-0.16, 1.16, 0.06));
  mesh(g, new THREE.TorusGeometry(0.17, 0.014, 8, 26), dark(), -0.31, 1, -0.42).rotation.x = -0.35;
  for (const s of [-1, 1]) {
    const [a, b] = [V(-0.31 + s * 0.17, 1.14, 0.05), V(-0.31 + s * 0.15, 1.05, -0.4)];
    const elbow = joint(a, b, 0.28, 0.27, V(s * 0.8, -0.8, 0));
    link(g, 0.055, 0.045, shirt)(a, elbow);
    link(g, 0.042, 0.034, skin)(elbow, b);
  }
  const driver = face(g, skin, 0x5a4a3a);
  driver.position.set(-0.31, 1.22, 0.04);
  mesh(driver, new THREE.CylinderGeometry(0.21, 0.225, 0.016, 28), mat(0xd2b670, 0.95), 0, 0.225, 0);
  mesh(driver, new THREE.CylinderGeometry(0.095, 0.115, 0.1, 24), mat(0xd2b670, 0.95), 0, 0.28, 0);
  // the passenger
  const coat = fur(0x2a201a, 5.3);
  const cow = new THREE.Group();
  cow.position.set(0.24, 0, 0.06);
  g.add(cow);
  mesh(cow, cached('cow-sits', () => solid((p) => {
    const q = [Math.abs(p[0]), p[1], p[2]];
    let d = capsule(p, [0, 0.72, 0.86], [0, 1.22, 0.66], 0.36, 0.3);
    d = smin(d, capsule(p, [0, 1.3, 0.62], [0, 1.68, 0.5], 0.22, 0.15), 0.16);
    // the forelegs lie on the seat in front
    d = smin(d, capsule(q, [0.2, 1.12, 0.5], [0.2, 1.16, 0.2], 0.1, 0.065), 0.08);
    return smin(d, capsule(q, [0.2, 1.16, 0.2], [0.2, 0.92, 0.09], 0.06, 0.055), 0.03);
  }, [-0.5, 0.3, -0.05], [0.5, 1.9, 1.3], 0.035, { ao: 0.12 })), coat);
  for (const s of [-1, 1]) mesh(cow, new THREE.CylinderGeometry(0.055, 0.066, 0.1, 14), dark(), s * 0.2, 0.86, 0.08);
  mesh(cow, new THREE.TorusGeometry(0.185, 0.02, 8, 26).rotateX(1.35), mat(0xa02c22, 0.7), 0, 1.5, 0.56);
  mesh(cow, new THREE.CylinderGeometry(0.045, 0.075, 0.12, 14), mat(0xb08a3a, 0.35, 0.9), 0, 1.36, 0.36);
  const { head, nose } = cowHead(coat);
  head.position.set(0, 1.76, 0.45);
  cow.add(head);
  // or a snowman, who got a lift and waves
  const guest = spec.snowman && new THREE.Group();
  const snow = guest && snowFigure(guest, 1, true);
  if (guest) {
    cow.visible = false;
    guest.position.set(0.31, 0.5, 0.06);
    guest.scale.setScalar(0.92);
    g.add(guest);
  }
  g.userData.act = (t) => {
    const k = spec.look(t);
    if (snow) {
      snow.head.rotation.set(0.08 * k * Math.sin(t * 7), -1.7 * k, 0);
      snow.thumb(V(0.62 - 0.1 * k, 0.95 + 0.5 * k + 0.05 * Math.sin(t * 10) * k, -0.1), -0.45 * k * Math.sin(t * 10));
      snow.other(V(-0.4, 0.85, -0.3), 0);
    }
    head.rotation.set(0.05 * Math.sin(t * 1.3), -2.5 * k + 0.12 * Math.sin(t * 0.8) * (1 - k), 0.05 * Math.sin(t * 5.4));
    // it chews
    nose.position.set(0.028 * Math.sin(t * 5.4), -0.17 - 0.014 * Math.abs(Math.cos(t * 5.4)), -0.39);
    driver.rotation.y = 0.08 * Math.sin(t * 0.7);
  };
  shadowUnder(g, 1.6, 1.8, -1.8);
  return g;
}

/** A sofa on small wheels. Somebody reads the newspaper on it, with a lamp and tea. toast(t): 1 = the paper is down and the cup up, towards us on the left */
export function sofa(spec) {
  const g = new THREE.Group();
  const cloth = mat([0x3f6b4e, 0xb0632a, 0x8a2f3a][spec.wear % 3], 0.95);
  const wood = mat(0x4a2f1c, 0.6);
  const part = (w, h, d, x, y, z, r = 0.09, m = cloth) => mesh(g, new RoundedBoxGeometry(w, h, d, 5, r), m, x, y, z);
  part(2, 0.07, 1.75, 0, 0.27, -0.12, 0.03, wood); // the board under it
  part(1.7, 0.24, 0.85, 0, 0.45, 0.12);
  for (const s of [-1, 1]) {
    part(0.76, 0.17, 0.78, s * 0.39, 0.6, 0.06, 0.07);
    part(0.76, 0.5, 0.2, s * 0.39, 0.86, 0.42).rotation.x = 0.16;
    part(0.24, 0.56, 0.95, s * 0.88, 0.58, 0.1, 0.11);
    for (const z of [-0.78, 0.55]) wheel(g, 0.17, 0.1, s * 0.8, 0.17, z);
    mesh(g, new RoundedBoxGeometry(0.12, 0.05, 0.03, 2, 0.012), glow(0xff1c08, 1.2), s * 0.7, 0.29, 0.77).name = 'brake';
  }
  part(1.86, 0.78, 0.2, 0, 0.74, 0.55, 0.09).rotation.x = 0.14;
  // the lamp swings a little
  const lamp = new THREE.Group();
  lamp.position.set(0.86, 0.3, 0.62);
  g.add(lamp);
  link(lamp, 0.014, 0.014, mat(0xa8893f, 0.35, 0.8))(V(0, 0, 0), V(0, 1.42, 0));
  mesh(lamp, new THREE.CylinderGeometry(0.13, 0.24, 0.27, 28, 1, true), new THREE.MeshStandardMaterial({ color: 0xe9d5a4, emissive: 0xffc873, emissiveIntensity: 0.55, roughness: 0.9, side: THREE.DoubleSide }), 0, 1.42, 0);
  // the reader, in a bathrobe and slippers
  const [robe, skin, legs, slipper] = [mat([0x6a3a5a, 0x2f4f72, 0xc2b48e][spec.wear % 3], 0.95), mat(0x9a6a4a, 0.75), mat(0x5a6a86, 0.95), mat(0xb0483a, 0.95)];
  const breast = V(-0.36, 1.14, 0.2);
  link(g, 0.17, 0.165, robe)(V(-0.36, 0.76, 0.12), breast);
  link(g, 0.08, 0.08, robe)(breast.clone().add(V(-0.15, 0.03, 0)), breast.clone().add(V(0.15, 0.03, 0)));
  for (const s of [-1, 1]) {
    const [hip, foot] = [V(-0.36 + s * 0.09, 0.76, 0.08), V(-0.36 + s * 0.12, 0.38, -0.55)];
    const knee = joint(hip, foot, 0.44, 0.42, V(0, 1, -0.3));
    link(g, 0.095, 0.075, robe)(hip, knee);
    link(g, 0.056, 0.044, legs)(knee, foot);
    mesh(g, new RoundedBoxGeometry(0.11, 0.09, 0.27, 4, 0.04), slipper, foot.x, 0.35, -0.62);
  }
  const head = face(g, skin, 0xcfcac0);
  head.position.copy(breast).add(V(0, 0.1, -0.02));
  mesh(head, new THREE.SphereGeometry(0.122, 24, 12, 0, Math.PI * 2, 0, 1.45), mat(0xa03a30, 0.95), 0, 0.19, 0.015).scale.set(0.96, 1.05, 1.08);
  mesh(head, new THREE.SphereGeometry(0.035, 12, 10), mat(0xe8e2d0, 0.95), 0, 0.34, 0.02);
  const upper = [-1, 1].map(() => link(g, 0.066, 0.056, robe));
  const lower = [-1, 1].map(() => link(g, 0.056, 0.05, robe));
  const hands = [-1, 1].map(() => mesh(g, new THREE.SphereGeometry(0.044, 14, 12), skin));
  // columns, lines and pictures without words
  const print = new THREE.MeshStandardMaterial({ roughness: 0.95, side: THREE.DoubleSide, map: canvas(512, 640, (c) => {
    c.fillStyle = '#dcd7c8';
    c.fillRect(0, 0, 512, 640);
    c.fillStyle = '#2b2925';
    c.fillRect(30, 30, 452, 46);
    c.fillStyle = '#8a877e';
    c.fillRect(30, 100, 290, 170);
    c.fillStyle = '#6d6a62';
    for (let x = 0; x < 3; x++) for (let y = 0; y < 34; y++) if (x === 2 || y > 15) c.fillRect(30 + x * 155, 100 + y * 15, y % 7 === 6 ? 80 : 138, 6);
  }) });
  const paper = new THREE.Group();
  g.add(paper);
  const pages = [-1, 1].map((s) => {
    const page = new THREE.Group();
    paper.add(page);
    mesh(page, new THREE.PlaneGeometry(0.36, 0.5), print, s * 0.18, 0, 0);
    return page;
  });
  const cup = new THREE.Group();
  g.add(cup);
  const china = mat(0xf0ede4, 0.25, 0, { side: THREE.DoubleSide });
  mesh(cup, new THREE.CylinderGeometry(0.05, 0.034, 0.075, 20), china);
  mesh(cup, new THREE.TorusGeometry(0.026, 0.007, 8, 16), china, -0.055, 0, 0);
  g.userData.act = (t) => {
    const k = smooth(0, 1, spec.toast(t));
    head.rotation.set(-0.16 * (1 - k) + 0.1 * k * Math.sin(t * 6), 2 * k, 0); // away from the paper, over the left shoulder
    paper.position.set(-0.36 + 0.14 * k, 1.12 - 0.26 * k, -0.24 + 0.02 * k);
    paper.rotation.set(-0.2 - 0.7 * k, 0, 0);
    pages.forEach((p, i) => (p.rotation.y = (i ? 1 : -1) * (0.32 + 0.03 * Math.sin(t * 13 + i) + 0.2 * k)));
    const rest = V(-0.36 - 0.31, 1.06, -0.32);
    const targets = [rest.lerp(V(-0.78, 1.42 + 0.02 * Math.sin(t * 6), 0.02), k), V(-0.36 + 0.31 - 0.06 * k, 1.06 - 0.22 * k, -0.32)];
    [-1, 1].forEach((s, i) => {
      const shoulder = breast.clone().add(V(s * 0.17, 0.02, 0));
      const elbow = joint(shoulder, targets[i], 0.29, 0.28, V(s * 0.7, -0.9, 0.1));
      upper[i](shoulder, elbow);
      lower[i](elbow, targets[i]);
      hands[i].position.copy(targets[i]);
    });
    // the cup stands on the arm of the sofa until it is needed
    cup.position.copy(V(-0.88, 0.9, -0.1).lerp(targets[0].clone().add(V(-0.03, 0.07, 0)), smooth(0.25, 0.5, k)));
    lamp.rotation.set(0.03 + 0.02 * Math.sin(t * 7), 0, 0.03 * Math.sin(t * 5.1));
  };
  shadowUnder(g, 2, 0.75, -1);
  return g;
}

/** A row of ducks; the last ones are small. at(i, t): where number i is, { x, ds, turn, way }. stare(t): 1 = all look at us; `eye` is where we are, { x, ds } */
export function ducks(spec) {
  const g = new THREE.Group();
  const orange = mat(0xd87a1c, 0.6);
  const black = mat(0x0a0908, 0.2);
  const body = cached('duck', () => solid((p) => {
    const q = [Math.abs(p[0]), p[1], p[2]];
    let d = capsule(p, [0, 0.23, -0.07], [0, 0.25, 0.12], 0.115, 0.095);
    d = smin(d, capsule(p, [0, 0.27, 0.16], [0, 0.35, 0.28], 0.06, 0.018), 0.07);
    d = smin(d, capsule(q, [0.1, 0.25, -0.05], [0.085, 0.27, 0.15], 0.045, 0.02), 0.02);
    return smin(d, capsule(p, [0, 0.27, -0.13], [0, 0.44, -0.17], 0.06, 0.04), 0.06);
  }, [-0.2, 0.08, -0.26], [0.2, 0.5, 0.34], 0.016, { ao: 0.05 }));
  const flock = Array.from({ length: spec.count }, (_, i) => {
    const small = i >= spec.count - spec.small;
    const coat = mat(small ? 0xe6c33a : 0xe9e7de, 0.95, 0, { vertexColors: true });
    const d = new THREE.Group();
    d.scale.setScalar(small ? 0.55 : i ? 1.05 : 1.18);
    g.add(d);
    mesh(d, body, coat);
    const head = new THREE.Group();
    head.position.set(0, 0.46, -0.17);
    d.add(head);
    mesh(head, new THREE.SphereGeometry(0.062, 18, 14), coat.clone(), 0, 0.02, -0.01).material.vertexColors = false;
    mesh(head, new RoundedBoxGeometry(0.056, 0.022, 0.1, 3, 0.01), orange, 0, 0.005, -0.095);
    for (const s of [-1, 1]) mesh(head, new THREE.SphereGeometry(0.0115, 8, 6), black, s * 0.05, 0.035, -0.035);
    const feet = [-1, 1].map((s) => {
      const f = new THREE.Group();
      f.position.set(s * 0.055, 0.14, 0.02);
      d.add(f);
      mesh(f, new THREE.CylinderGeometry(0.01, 0.01, 0.13, 6), orange, 0, -0.065, 0);
      mesh(f, new THREE.BoxGeometry(0.06, 0.01, 0.09), orange, 0, -0.132, -0.025);
      return f;
    });
    shadowUnder(d, 0.24, 0.24, -0.22);
    return { d, head, feet, small };
  });
  g.userData.act = (t) => {
    const k = spec.stare(t);
    flock.forEach(({ d, head, feet, small }, i) => {
      const p = spec.at(i, t);
      const step = p.way * (small ? 20 : 12);
      d.position.set(p.x, spec.ground(p.x) + 0.004, -p.ds);
      d.rotation.set(0, p.turn, 0.13 * Math.sin(step));
      feet.forEach((f, j) => (f.rotation.x = 0.55 * Math.sin(step + j * Math.PI)));
      const to = Math.atan2(-(spec.eye.x - p.x), spec.eye.ds - p.ds) - p.turn;
      head.rotation.set(0.03 * Math.sin(step * 2), Math.max(-2.7, Math.min(2.7, Math.atan2(Math.sin(to), Math.cos(to)))) * smooth(0.12 * (i % 4), 0.55 + 0.12 * (i % 4), k), 0);
    });
  };
  return g;
}

/** Always the same number for the same i, 0 to 1. */
export const dice = (i) => {
  const q = Math.sin(i * 127.1 + 11.7) * 43758.5453;
  return q - Math.floor(q);
};
/**
 * Small things that leave a vehicle and then stay behind in the air. Each one is worked out from the second alone.
 * rate: how many in a second. life: seconds. put(i): where it begins, in the model. grow(i): its size. rise: metres in a second.
 */
function trail(g, spec, geometry, material, { rate, life, put, grow, rise, drag = 0.35, spin = 0 }) {
  const many = new THREE.InstancedMesh(geometry, material, Math.ceil(rate * life) + 1);
  many.frustumCulled = false;
  g.add(many);
  const o = new THREE.Object3D();
  return (t) => {
    const eye = spec.eye(t);
    const [s, x] = [spec.s(t), spec.x(t)];
    const last = Math.floor(t * rate);
    for (let j = 0; j < many.count; j++) {
      const i = last - j;
      const born = i / rate;
      const age = t - born;
      const p = put(i);
      const v = (spec.s(born + 0.02) - spec.s(born - 0.02)) / 0.04;
      // the air stops it quickly
      const world = spec.s(born) - p.z + v * drag * (1 - Math.exp(-age / drag));
      const side = spec.x(born) + p.x + (dice(i + 0.3) - 0.5) * 1.6 * age + 0.06 * Math.sin(age * 5 + i);
      const y = p.y + (rise + 0.5 * (dice(i + 0.6) - 0.5)) * age;
      const near = Math.hypot(side - eye.x, world - eye.s, y - 1.25);
      const k = age < 0 || age > life || y < 0.03 ? 0 : smooth(0, 0.12, age) * (1 - smooth(life * 0.8, life, age)) * smooth(0.35, 1, near);
      o.position.set(side - x, y, s - world);
      o.rotation.set(i + spin * age, i * 2.1, i * 0.7 + spin * age);
      o.scale.setScalar(Math.max(1e-5, k * grow(i)));
      o.updateMatrix();
      many.setMatrixAt(j, o.matrix);
    }
    many.instanceMatrix.needsUpdate = true;
  };
}

/** A bathtub with an engine. Somebody sits in the foam and scrubs. look(t): 1 = at us, who are to the right. squeak(t): 1 = the hand presses the rubber duck, which is the horn */
export function bathtub(spec) {
  const g = new THREE.Group();
  const enamel = mat([0xf3f1ea, 0xf1dcd8, 0xd8e8e4][spec.wear % 3], 0.16, 0, { clearcoat: 1, vertexColors: true });
  const brass = mat(0xb8923e, 0.3, 0.9);
  const tubShape = (p, grow) => {
    // narrow below, wide above, and higher where one leans back
    const y = p[1] - 0.64;
    return box(p, [0, 0.68, 0], [0.4 + 0.14 * y + grow, 0.34 + grow, 0.92 + 0.12 * y + grow], 0.3 + grow) * 0.95;
  };
  mesh(g, cached('bathtub', () => solid((p) => {
    const top = p[1] - 0.93 - 0.1 * smooth(0.2, 0.95, p[2]);
    let d = smax(tubShape(p, 0), top, 0.02);
    d = smin(d, Math.hypot(tubShape([p[0], Math.min(p[1], 0.85), p[2]], 0), top) - 0.035, 0.02);
    return smax(d, -Math.max(tubShape(p, -0.05), -(p[1] - 0.4)), 0.02);
  }, [-0.62, 0.25, -1.15], [0.62, 1.12, 1.15], 0.024, { ao: 0.08 })), enamel);
  // what carries it
  for (const s of [-1, 1]) {
    link(g, 0.028, 0.028, dark())(V(s * 0.3, 0.27, -0.95), V(s * 0.3, 0.27, 1.12));
    for (const z of [-0.7, 0.72]) {
      wheel(g, 0.2, 0.11, s * 0.52, 0.2, z);
      link(g, 0.05, 0.03, brass)(V(s * 0.32, 0.46, z * 0.8), V(s * 0.4, 0.31, z * 0.8));
      mesh(g, new THREE.SphereGeometry(0.05, 14, 10), brass, s * 0.4, 0.3, z * 0.8);
    }
    mesh(g, new THREE.SphereGeometry(0.075, 18, 12), glow(0xfff2d8, 2), s * 0.3, 0.52, -1).scale.z = 0.5;
    mesh(g, new THREE.TorusGeometry(0.075, 0.013, 8, 22), brass, s * 0.3, 0.52, -1.02);
    mesh(g, new RoundedBoxGeometry(0.1, 0.06, 0.03, 2, 0.012), glow(0xff1c08, 1.2), s * 0.3, 0.42, 1.24).name = 'brake';
  }
  for (const z of [-0.7, 0.72]) link(g, 0.022, 0.022, dark())(V(-0.5, 0.2, z), V(0.5, 0.2, z));
  mesh(g, new RoundedBoxGeometry(0.42, 0.26, 0.26, 4, 0.04), mat(0x55585a, 0.5, 0.6), 0, 0.44, 1.1);
  for (let i = 0; i < 5; i++) mesh(g, new THREE.BoxGeometry(0.44, 0.012, 0.28), chrome(), 0, 0.36 + i * 0.04, 1.1);
  link(g, 0.026, 0.03, chrome())(V(0.24, 0.34, 1), V(0.27, 0.36, 1.32));
  // taps in front, a shower behind
  link(g, 0.022, 0.022, chrome())(V(0, 0.93, -0.98), V(0, 1.12, -0.96));
  link(g, 0.022, 0.018, chrome())(V(0, 1.12, -0.96), V(0, 1.07, -0.78));
  for (const s of [-1, 1]) {
    link(g, 0.014, 0.014, chrome())(V(s * 0.12, 0.93, -0.97), V(s * 0.12, 1.02, -0.97));
    link(g, 0.013, 0.013, chrome())(V(s * 0.12 - 0.045, 1.03, -0.97), V(s * 0.12 + 0.045, 1.03, -0.97));
  }
  link(g, 0.014, 0.014, brass)(V(-0.22, 0.4, 1.06), V(-0.22, 1.98, 1.02));
  link(g, 0.014, 0.014, brass)(V(-0.22, 1.98, 1.02), V(-0.12, 2.04, 0.6));
  mesh(g, new THREE.CylinderGeometry(0.03, 0.12, 0.06, 24), brass, -0.12, 2, 0.58);
  // foam
  const lumps = Array.from({ length: 46 }, (_, i) => {
    const over = i > 35; // some of it hangs over the edge
    const z = -0.78 + 1.5 * dice(i);
    const x = over ? (i % 2 ? 1 : -1) * 0.47 : (dice(i + 0.4) - 0.5) * 0.7;
    return [x, over ? 0.95 - 0.1 * dice(i + 0.7) : 0.88 + 0.12 * dice(i + 0.7), over ? z * 0.8 : z, (over ? 0.05 : 0.09) + 0.06 * dice(i + 0.9)];
  });
  mesh(g, cached('foam', () => solid((p) => {
    let d = box(p, [0, 0.82, 0], [0.4, 0.09, 0.86], 0.08);
    for (const [x, y, z, r] of lumps) d = smin(d, Math.hypot(p[0] - x, p[1] - y, p[2] - z) - r, 0.05);
    return d + 0.007 * Math.sin(p[0] * 61) * Math.sin(p[1] * 57) * Math.sin(p[2] * 59);
  }, [-0.64, 0.68, -1], [0.64, 1.2, 1], 0.022, { ao: 0.07 })), mat(0xf7f8f8, 0.95, 0, { vertexColors: true }));
  // the rubber duck on the edge
  const horn = new THREE.Group();
  horn.position.set(0.44, 0.985, -0.42);
  g.add(horn);
  const yellow = mat(0xf2c21a, 0.35, 0, { clearcoat: 0.6 });
  mesh(horn, new THREE.SphereGeometry(0.085, 20, 14), yellow, 0, 0.06, 0.02).scale.set(0.85, 0.72, 1.15);
  mesh(horn, new THREE.SphereGeometry(0.056, 18, 14), yellow, 0, 0.155, -0.04);
  mesh(horn, new RoundedBoxGeometry(0.045, 0.018, 0.05, 3, 0.008), mat(0xd8641c, 0.5), 0, 0.148, -0.105);
  for (const s of [-1, 1]) mesh(horn, new THREE.SphereGeometry(0.009, 8, 6), dark(), s * 0.033, 0.175, -0.083);
  // --- the one who has a bath: an old striped bathing suit and a shower cap
  const skin = mat(0x9a6a4a, 0.6);
  const colour = ['#a8322a', '#28507a', '#2f6b4a'][spec.wear % 3];
  const stripes = mat(0xffffff, 0.85, 0, { map: canvas(16, 128, (c) => {
    for (let i = 0; i < 6; i++) {
      c.fillStyle = i % 2 ? '#ece8da' : colour;
      c.fillRect(0, (i * 128) / 6, 16, 22);
    }
  }) });
  const breast = V(0, 1.3, 0.42);
  link(g, 0.17, 0.165, stripes)(V(0, 0.86, 0.34), breast);
  link(g, 0.078, 0.078, stripes)(breast.clone().add(V(-0.13, 0.03, 0)), breast.clone().add(V(0.13, 0.03, 0)));
  for (const s of [-1, 1]) {
    // the knees look out of the foam
    link(g, 0.075, 0.066, skin)(V(s * 0.13, 0.9, 0.02), V(s * 0.15, 1.08, -0.2));
    link(g, 0.066, 0.055, skin)(V(s * 0.15, 1.08, -0.2), V(s * 0.15, 0.86, -0.42));
  }
  const head = face(g, skin, 0x3a2c22);
  head.position.copy(breast).add(V(0, 0.1, -0.02));
  const cap = mat(0xffffff, 0.35, 0, { clearcoat: 0.6, map: canvas(256, 128, (c) => {
    c.fillStyle = '#e8a8b8';
    c.fillRect(0, 0, 256, 128);
    c.fillStyle = '#fdf6f2';
    for (let i = 0; i < 40; i++) c.beginPath(), c.arc((i % 8) * 32 + (Math.floor(i / 8) % 2) * 16 + 8, Math.floor(i / 8) * 26 + 10, 7, 0, 7), c.fill();
  }) });
  mesh(head, new THREE.SphereGeometry(0.15, 28, 16, 0, Math.PI * 2, 0, 1.75), cap, 0, 0.235, 0.02).scale.set(0.98, 0.86, 1.04);
  mesh(head, new THREE.TorusGeometry(0.118, 0.019, 8, 28).rotateX(Math.PI / 2), cap, 0, 0.212, 0.01);
  const wheelAt = V(-0.05, 1.12, -0.42);
  mesh(g, new THREE.TorusGeometry(0.15, 0.013, 8, 26), dark(), wheelAt.x, wheelAt.y, wheelAt.z).rotation.x = -0.6;
  link(g, 0.013, 0.013, chrome())(wheelAt, V(-0.05, 0.92, -0.85));
  const upper = [-1, 1].map(() => link(g, 0.052, 0.044, skin));
  const lower = [-1, 1].map(() => link(g, 0.042, 0.034, skin));
  const hands = [-1, 1].map(() => mesh(g, new THREE.SphereGeometry(0.045, 14, 12), skin));
  // the brush with the long handle
  const brush = new THREE.Group();
  g.add(brush);
  link(brush, 0.013, 0.013, mat(0xa8763c, 0.6))(V(0, -0.06, 0), V(0, 0.42, 0));
  mesh(brush, new RoundedBoxGeometry(0.075, 0.17, 0.035, 3, 0.015), mat(0xa8763c, 0.6), 0, 0.48, 0);
  mesh(brush, new RoundedBoxGeometry(0.07, 0.16, 0.05, 3, 0.01), mat(0xeee6cf, 0.95), 0, 0.48, -0.035);

  const film = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.05, transparent: true, depthWrite: false });
  film.onBeforeCompile = (q) => {
    // a soap bubble is clear in the middle and shines in colours at the edge
    q.fragmentShader = q.fragmentShader.replace('#include <opaque_fragment>', `float rim=1.-abs(dot(normal,normalize(vViewPosition)));
      outgoingLight=mix(outgoingLight,outgoingLight*(.75+.5*cos(vec3(0.,2.1,4.2)+rim*9.)),.5);
      diffuseColor.a=.16+.84*rim*rim+.6*smoothstep(.93,.98,dot(normal,normalize(vec3(-.35,.75,.56))));
      #include <opaque_fragment>`);
  };
  const bubbles = trail(g, spec, new THREE.SphereGeometry(1, 16, 12), film, { rate: 60, life: 2.4, rise: 0.2, put: (i) => V((dice(i) - 0.5) * 0.8, 1.05 + 0.35 * dice(i + 0.2), -0.6 + 1.4 * dice(i + 0.5)), grow: (i) => 0.03 + 0.08 * dice(i + 0.8) ** 2 });
  g.userData.act = (t) => {
    const k = spec.look(t);
    const press = spec.squeak(t);
    head.rotation.set(0.12 * k * Math.sin(t * 6), -1.75 * k + 0.05 * Math.sin(t * 1.1), 0.05 * Math.sin(t * 6.5) * (1 - k));
    const scrub = Math.sin(t * 7.5);
    const reach = smooth(0, 0.5, press);
    const squash = smooth(0.7, 1, press);
    horn.scale.set(1 + 0.25 * squash, 1 - 0.4 * squash, 1 + 0.2 * squash);
    const targets = [wheelAt.clone().add(V(-0.13, 0.04, 0.02)), V(0.31, 1.6 + 0.09 * scrub, 0.4).lerp(V(0.44, 1.19 - 0.06 * squash, -0.42), reach)];
    [-1, 1].forEach((s, i) => {
      const shoulder = breast.clone().add(V(s * 0.17, 0.02, 0));
      const elbow = joint(shoulder, targets[i], 0.29, 0.28, i ? V(0.9, 0.35 - reach, -0.4) : V(-0.8, -0.7, 0.2));
      upper[i](shoulder, elbow);
      lower[i](elbow, targets[i]);
      hands[i].position.copy(targets[i]);
    });
    // it hangs over the shoulder; while the hand is away, it leans on the edge behind
    brush.position.copy(V(0.31, 1.6 + 0.09 * scrub, 0.4).lerp(V(0.3, 1.05, 0.72), reach));
    brush.rotation.set(2.35 - 2.1 * reach, 0, 0.5 * (1 - reach));
    bubbles(t);
  };
  shadowUnder(g, 1.05, 1.15, -1.05);
  return g;
}

/** A scarecrow with a crow on its arm. arm: 1 = the road is at its right hand, -1 = at its left. wave(t): 1 = that arm waves. off: when the crow flies away. eye(t): where we are */
export function scarecrow(spec) {
  const g = new THREE.Group();
  const wood = mat(0x6e5a44, 0.95);
  const sack = mat(0xb39a68, 0.98);
  const [shirt, trousers] = [mat([0xa03a2c, 0x3f5f86, 0x5d6b38][spec.wear % 3], 0.98), mat([0x3a4458, 0x5a4632, 0x35302c][spec.wear % 3], 0.98)];
  link(g, 0.045, 0.04, wood)(V(0, -0.3, 0.03), V(0, 1.9, 0.03));
  // straw looks out wherever the clothes end
  const straw = (parent, n, spread, long, tilt) => {
    const tuft = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.004, 0.006, 1, 4).translate(0, 0.5, 0), mat(0xc9a955, 0.95), n);
    const o = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      const a = i * 2.4;
      const r = Math.sqrt((i + 0.5) / n);
      o.position.set(Math.cos(a) * r * spread, 0, Math.sin(a) * r * spread);
      o.rotation.set(Math.sin(a) * r * tilt, 0, -Math.cos(a) * r * tilt);
      o.scale.set(1, long * (0.7 + 0.6 * dice(i)), 1);
      o.updateMatrix();
      tuft.setMatrixAt(i, o.matrix);
    }
    tuft.castShadow = true;
    parent.add(tuft);
    return tuft;
  };
  mesh(g, cached('scarecrow', () => solid((p) => {
    let d = capsule(p, [0, 1.12, 0], [0, 1.5, 0], 0.16, 0.18);
    d = smin(d, capsule(p, [-0.17, 1.58, 0], [0.17, 1.58, 0], 0.085, 0.085), 0.12);
    d = smin(d, Math.max(capsule(p, [0, 0.98, 0], [0, 1.1, 0], 0.2, 0.17), 0.95 - p[1]), 0.05);
    return d + 0.008 * Math.sin(p[1] * 34 + 5 * Math.sin(p[0] * 7)) + 0.006 * Math.sin(p[0] * 40 + p[1] * 11);
  }, [-0.36, 0.86, -0.3], [0.36, 1.76, 0.3], 0.018, { ao: 0.07 })), mat(shirt.color, 0.98, 0, { vertexColors: true }));
  mesh(g, new THREE.TorusGeometry(0.165, 0.018, 8, 26).rotateX(Math.PI / 2), mat(0xb8a070, 0.95), 0, 1.08, 0);
  const patch = (x, y, color, z = -0.185) => (mesh(g, new RoundedBoxGeometry(0.12, 0.12, 0.012, 2, 0.004), mat(color, 0.98), x, y, z).rotation.z = 0.2);
  patch(-0.07, 1.3, 0xc9b27a);
  const legs = [-1, 1].map((s) => {
    const leg = new THREE.Group();
    leg.position.set(s * 0.095, 0.98, 0);
    g.add(leg);
    link(leg, 0.1, 0.075, trousers)(V(0, 0, 0), V(s * 0.03, -0.62, 0));
    straw(leg, 26, 0.065, 0.2, 0.5).position.set(s * 0.03, -0.6, 0);
    leg.children.at(-1).rotation.x = Math.PI;
    return leg;
  });
  const arms = [-1, 1].map(() => ({ upper: link(g, 0.075, 0.066, shirt), lower: link(g, 0.066, 0.07, shirt), glove: new THREE.Group() }));
  const hide = mat(0x8c6a3c, 0.9);
  for (const { glove } of arms) {
    g.add(glove);
    straw(glove, 24, 0.06, 0.15, 0.7);
    mesh(glove, new RoundedBoxGeometry(0.1, 0.12, 0.045, 4, 0.02), hide, 0, 0.13, 0);
    for (let i = 0; i < 4; i++) mesh(glove, new THREE.CapsuleGeometry(0.014, 0.07, 4, 8), hide, -0.037 + i * 0.025, 0.21, 0).rotation.z = 0.12 - i * 0.08;
    mesh(glove, new THREE.CapsuleGeometry(0.015, 0.055, 4, 8), hide, 0.068, 0.13, 0).rotation.z = -0.8;
  }
  // the head: a sack with buttons and a sewn smile
  const head = new THREE.Group();
  head.position.set(0, 1.66, 0);
  g.add(head);
  mesh(head, cached('sack', () => solid((p) => {
    let d = capsule(p, [0, 0.13, 0], [0, 0.2, 0], 0.135, 0.13);
    d = smin(d, capsule(p, [0, -0.02, 0], [0, 0.04, 0], 0.075, 0.06), 0.05);
    return d + 0.005 * Math.sin(p[1] * 50 + 4 * Math.sin(p[0] * 13)) + 0.0025 * Math.sin(p[0] * 90) * Math.sin(p[1] * 90);
  }, [-0.18, -0.12, -0.18], [0.18, 0.36, 0.18], 0.012, { ao: 0.05 })), mat(sack.color, 0.98, 0, { vertexColors: true }));
  mesh(head, new THREE.TorusGeometry(0.068, 0.013, 8, 22).rotateX(Math.PI / 2), mat(0x7a5a34, 0.95), 0, 0.03, 0);
  const thread = mat(0x1c1714, 0.9);
  for (const s of [-1, 1]) {
    mesh(head, new THREE.CylinderGeometry(0.027, 0.027, 0.012, 18).rotateX(Math.PI / 2), thread, s * 0.052, 0.2, -0.128);
    mesh(head, new THREE.TorusGeometry(0.02, 0.004, 6, 16), mat(0x5a5048, 0.6), s * 0.052, 0.2, -0.136);
  }
  mesh(head, new THREE.ConeGeometry(0.024, 0.09, 12).rotateX(-Math.PI / 2), mat(0xc8662a, 0.9), 0, 0.155, -0.17);
  for (let i = -3; i <= 3; i++) {
    const [x, y] = [i * 0.021, 0.088 + 0.0032 * i * i];
    const z = -Math.sqrt(0.137 ** 2 - x * x) + 0.003;
    mesh(head, new THREE.BoxGeometry(0.005, 0.026, 0.008), thread, x, y, z).rotation.z = i * 0.12;
    if (i < 3) link(head, 0.004, 0.004, thread)(V(x, y, z), V(x + 0.021, 0.088 + 0.0032 * (i + 1) ** 2, -Math.sqrt(0.137 ** 2 - (x + 0.021) ** 2) + 0.003));
  }
  for (const s of [-1, 1]) {
    const hair = straw(head, 18, 0.05, 0.15, 0.9);
    hair.position.set(s * 0.1, 0.2, 0.03);
    hair.rotation.z = -s * 2.3;
  }
  const hat = mat(0x6a5230, 0.98);
  mesh(head, new THREE.CylinderGeometry(0.25, 0.275, 0.018, 30), hat, 0, 0.275, 0).rotation.set(0.05, 0, 0.07);
  mesh(head, new THREE.CylinderGeometry(0.095, 0.135, 0.16, 26), hat, 0.006, 0.355, 0).rotation.z = 0.07;
  mesh(head, new THREE.CylinderGeometry(0.131, 0.139, 0.035, 26), shirt, 0, 0.297, 0).rotation.z = 0.07;
  // the crow
  const black = mat(0x15161a, 0.45);
  const crow = new THREE.Group();
  g.add(crow);
  link(crow, 0.055, 0.035, black)(V(0, 0.1, -0.05), V(0, 0.08, 0.1));
  mesh(crow, new RoundedBoxGeometry(0.07, 0.012, 0.16, 2, 0.005), black, 0, 0.065, 0.19).rotation.x = -0.15;
  const beak = new THREE.Group();
  beak.position.set(0, 0.18, -0.09);
  crow.add(beak);
  mesh(beak, new THREE.SphereGeometry(0.042, 16, 12), black);
  mesh(beak, new THREE.ConeGeometry(0.017, 0.08, 10).rotateX(-Math.PI / 2), mat(0x2a2a2c, 0.35), 0, -0.004, -0.07);
  const wings = [-1, 1].map((s) => {
    const w = new THREE.Group();
    w.position.set(s * 0.04, 0.12, 0);
    crow.add(w);
    mesh(w, new THREE.SphereGeometry(1, 16, 8), black, s * 0.17, 0, 0.02).scale.set(0.19, 0.008, 0.085);
    return w;
  });
  const near = spec.arm;
  if (spec.sign) fieldSign(g);
  g.userData.act = (t) => {
    const k = smooth(0, 1, spec.wave(t));
    const e = spec.eye(t);
    // straw has no bones: everything swings a little
    head.rotation.set(0.05 + 0.02 * Math.sin(t * 2.1), 0, 0.09 * (1 - k) + near * 0.16 * k * Math.sin(t * 5));
    const [dx, dz] = [e.x - spec.x(t), spec.s(t) - e.s];
    const to = Math.atan2(-dx, -dz) - spec.swing(t);
    head.rotation.y = k * Math.max(-1.4, Math.min(1.4, Math.atan2(Math.sin(to), Math.cos(to))));
    legs.forEach((leg, i) => leg.rotation.set(0.06 * Math.sin(t * 2.6 + i * 1.3), 0, 0.05 * Math.sin(t * 1.9 + i)));
    [-1, 1].forEach((s, i) => {
      const { upper, lower, glove } = arms[i];
      const shoulder = V(s * 0.2, 1.58, 0);
      const up = s === near ? k : 0;
      const a = 1.05 + 0.5 * Math.sin(t * 9); // the forearm goes from side to side
      const elbow = shoulder.clone().add(V(s * 0.36, 0.02 + 0.06 * up, 0));
      const stiff = V(s * 0.36, -0.03, 0);
      const wrist = elbow.clone().add(stiff.lerp(V(s * 0.36 * Math.cos(a), 0.36 * Math.sin(a), -0.04), up));
      upper(shoulder, elbow);
      lower(elbow, wrist);
      glove.position.copy(wrist);
      glove.quaternion.setFromUnitVectors(UP, wrist.clone().sub(elbow).normalize());
    });
    // it sits on the other arm, and leaves when its seat begins to move
    const u = Math.max(0, t - spec.off);
    crow.position.set(-near * (0.5 + 2.1 * u + 0.8 * u * u), 1.655 + 1.5 * u + 0.25 * u * u, 0.6 * u);
    crow.rotation.set(0.35 * smooth(0, 0.3, u), near * (0.4 + 1.1 * smooth(0, 0.4, u)), 0);
    crow.visible = u < 6;
    beak.rotation.y = u ? 0 : 0.7 * Math.sign(Math.sin(t * 2.3)) * smooth(0.2, 0.5, Math.abs(Math.sin(t * 2.3)));
    wings.forEach((w, i) => {
      const s = i ? 1 : -1;
      const open = smooth(0, 0.15, u);
      w.rotation.set(0, -s * 1.35 * (1 - open), s * (open * 0.75 * Math.sin(t * 24) - 0.5 * (1 - open)));
    });
  };
  return g;
}

/** A tiny three-wheeler under a mountain of hay. tilt(t): how far the front is up, in radians. */
export function haytrike(spec) {
  const g = new THREE.Group();
  // everything turns about the rear axle, because the load is behind it
  const all = new THREE.Group();
  const axle = V(0, 0.2, 0.75);
  all.position.copy(axle);
  g.add(all);
  const b = new THREE.Group();
  b.position.copy(axle).negate();
  all.add(b);
  const paint = mat([0x3f7a8c, 0xc9a23a, 0x5f8a4a][spec.wear % 3], 0.45, 0.1, { clearcoat: 0.4, vertexColors: true });
  mesh(b, cached('haytrike', () => solid((p) => {
    const lean = 0.22 * Math.max(0, p[1] - 0.85); // the windscreen leans back
    let d = box([p[0], p[1], p[2] - lean], [0, 0.94, -0.82], [0.56, 0.66, 0.5], 0.16);
    d = smin(d, capsule(p, [0, 0.5, -1.28], [0, 0.72, -1.2], 0.2, 0.16), 0.14); // the nose over the wheel
    d = smax(d, -box(p, [0, 0.98, -0.8], [0.51, 0.6, 0.45], 0.12), 0.02);
    d = smax(d, -box([p[0], p[1], p[2] - lean], [0, 1.18, -1.35], [0.45, 0.25, 0.4], 0.07), 0.02); // glass in front
    d = smax(d, -box(p, [0, 1.02, -0.77], [0.8, 0.46, 0.33], 0.12), 0.02); // no doors
    return smax(d, -(Math.hypot(p[1] - 0.2, p[2] + 1.3) - 0.25), 0.03);
  }, [-0.66, 0.2, -1.55], [0.66, 1.68, -0.1], 0.022, { ao: 0.09 })), paint);
  const pane = mesh(b, new THREE.PlaneGeometry(0.96, 0.52), new THREE.MeshStandardMaterial({ color: 0xbfd0d6, roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }), 0, 1.18, -1.23);
  pane.rotation.x = 0.22;
  pane.castShadow = false;
  wheel(b, 0.2, 0.1, 0, 0.2, -1.3);
  for (const s of [-1, 1]) {
    wheel(b, 0.2, 0.11, s * 0.5, 0.2, 0.75);
    mesh(b, new THREE.SphereGeometry(0.075, 18, 12), glow(0xfff2d8, 2), s * 0.38, 0.68, -1.31).scale.z = 0.5;
    mesh(b, new RoundedBoxGeometry(0.1, 0.07, 0.03, 2, 0.012), glow(0xff1c08, 1.2), s * 0.45, 0.45, 1.3).name = 'brake';
  }
  mesh(b, new RoundedBoxGeometry(1.2, 0.08, 1.62, 3, 0.02), mat(0x5a4632, 0.95), 0, 0.5, 0.48);
  mesh(b, new RoundedBoxGeometry(1.2, 0.2, 0.04, 3, 0.012), mat(paint.color, 0.6), 0, 0.6, 1.28);
  link(b, 0.03, 0.03, dark())(V(0, 0.34, -1), V(0, 0.34, 1.2));
  link(b, 0.025, 0.025, dark())(V(-0.48, 0.2, 0.75), V(0.48, 0.2, 0.75));
  // --- the hay
  const hayShape = (p) => {
    const top = 2.05 + 0.1 * Math.sin(p[2] * 2.3 + 1);
    const wide = 1.12 - 0.2 * Math.max(0, p[1] - 1.9) - 0.75 * smooth(1.15, 0.5, p[1]);
    let d = box(p, [0, top, 0.62], [wide, 1.32, 1.27], 0.42);
    d = smax(d, 1.8 - p[1] - 2.2 * smooth(-0.32, -0.12, p[2]), 0.12); // free place for the cab
    // the ropes cut into it
    for (const z of [-0.2, 0.95]) d += 0.09 * Math.exp(-(((p[2] - z) / 0.1) ** 2));
    return (d + 0.055 * Math.sin(p[0] * 5.1 + 2 * Math.sin(p[1] * 3.1)) * Math.sin(p[1] * 6.3 + p[2] * 2) + 0.035 * Math.sin(p[2] * 9.7 + p[1] * 4) * Math.sin(p[0] * 11) + 0.018 * Math.sin(p[1] * 31 + p[0] * 6) * Math.sin(p[2] * 27)) * 0.85;
  };
  const load = cached('hay', () => solid(hayShape, [-1.35, 0.5, -1.2], [1.35, 3.6, 2.05], 0.055, { ao: 0.22 }));
  const hay = fur(0xe0b25c, 0);
  mesh(b, load, hay);
  const [pos, nor] = [load.getAttribute('position'), load.getAttribute('normal')];
  const straws = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0035, 0.005, 1, 3).translate(0, 0.42, 0), mat(0xffffff, 0.95), 2600);
  const o = new THREE.Object3D();
  const tint = new THREE.Color();
  for (let i = 0; i < straws.count; i++) {
    const j = Math.floor(dice(i) * pos.count);
    o.position.fromBufferAttribute(pos, j);
    // out of the hay, and hanging down
    const out = V(0, 0, 0).fromBufferAttribute(nor, j).multiplyScalar(0.7).add(V((dice(i + 0.2) - 0.5) * 1.5, -0.75 * dice(i + 0.4), (dice(i + 0.6) - 0.5) * 1.5));
    o.quaternion.setFromUnitVectors(UP, out.normalize());
    o.scale.set(1, 0.1 + 0.2 * dice(i + 0.8), 1);
    o.updateMatrix();
    straws.setMatrixAt(i, o.matrix);
    straws.setColorAt(i, tint.setHex([0xd8b964, 0xb8974a, 0xe3cc86, 0x98803e][i % 4]));
  }
  straws.castShadow = true;
  b.add(straws);
  const rope = mat(0x4a3a26, 0.95);
  for (const z of [-0.2, 0.95]) {
    const ring = [];
    for (let i = 0; i < 40; i++) {
      // from outside to the surface, all around
      const a = -0.75 + (i / 39) * (Math.PI + 1.5);
      const [cx, cy] = [Math.cos(a), Math.sin(a)];
      let r = 2.6;
      for (let n = 0; n < 40; n++) r -= Math.max(0, hayShape([cx * r, 1.95 + cy * r, z])) * 0.8;
      ring.push(V(cx * (r + 0.012), 1.95 + cy * (r + 0.012), z));
    }
    mesh(b, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ring), 90, 0.014, 6), rope);
  }
  // --- who drives
  const [shirt, skin] = [mat([0xd8d2c0, 0x8a3a34, 0x4d6a86][spec.wear % 3], 0.9), mat(0x9a6a4a, 0.75)];
  link(b, 0.15, 0.15, shirt)(V(0, 0.62, -0.52), V(0, 1.08, -0.52));
  link(b, 0.072, 0.072, shirt)(V(-0.14, 1.12, -0.52), V(0.14, 1.12, -0.52));
  link(b, 0.08, 0.06, mat(0x3a3a40, 0.9))(V(-0.12, 0.62, -0.55), V(-0.14, 0.66, -0.95));
  link(b, 0.08, 0.06, mat(0x3a3a40, 0.9))(V(0.12, 0.62, -0.55), V(0.14, 0.66, -0.95));
  const head = face(b, skin, 0x2a2622);
  head.scale.setScalar(0.95);
  head.position.set(0, 1.16, -0.54);
  mesh(head, new THREE.SphereGeometry(0.122, 24, 12, 0, Math.PI * 2, 0, 1.5), mat(0x6b6456, 0.95), 0, 0.2, 0.01).scale.set(1, 0.6, 1.1);
  link(b, 0.012, 0.012, dark())(V(0, 0.6, -1.12), V(0, 0.98, -0.92));
  link(b, 0.014, 0.014, dark())(V(-0.22, 1, -0.9), V(0.22, 1, -0.9));
  for (const s of [-1, 1]) {
    const [shoulder, hand] = [V(s * 0.17, 1.11, -0.52), V(s * 0.2, 1.02, -0.89)];
    const elbow = joint(shoulder, hand, 0.28, 0.28, V(s * 0.6, -0.9, 0.2));
    link(b, 0.054, 0.045, shirt)(shoulder, elbow);
    link(b, 0.042, 0.034, skin)(elbow, hand);
    mesh(b, new THREE.SphereGeometry(0.046, 14, 12), skin, hand.x, hand.y, hand.z);
  }
  const flakes = trail(g, spec, new THREE.BoxGeometry(0.007, 0.13, 0.007), mat(0xe0c678, 0.95), { rate: 45, life: 1.7, rise: -0.35, drag: 0.5, spin: 6, put: (i) => V((dice(i) - 0.5) * 2, 0.8 + 2.3 * dice(i + 0.2), 1.2 + 0.7 * dice(i + 0.5)), grow: (i) => 0.6 + 0.8 * dice(i + 0.8) });
  g.userData.act = (t) => {
    const up = spec.tilt(t);
    all.rotation.x = up + 0.006 * Math.sin(t * 9);
    b.rotation.z = 0.016 * Math.sin(t * 2.1) + 0.006 * Math.sin(t * 5.3); // too much weight on top
    // the driver looks ahead, as if nothing were wrong
    head.rotation.set(-0.6 * up, 0.06 * Math.sin(t * 0.9), 0);
    flakes(t);
  };
  shadowUnder(g, 2, 1.8, -1.4);
  return g;
}

/** The small truck of the goat and of the piano, with its driver. longer: metres more at the back, and then without side boards. Returns what the driver does: (t, w), w = 1: greets out of the window */
function smallTruck(g, wear, paints, longer = 0) {
  const paint = mat(paints[wear % 3], 0.4, 0.1, { clearcoat: 0.6, vertexColors: true });
  const wood = mat(0x7a5a38, 0.9);
  mesh(g, cached('goattruck', () => solid((p) => {
    const q = [Math.abs(p[0]), p[1], p[2]];
    const lean = 0.25 * Math.max(0, p[1] - 1.1);
    let d = box([p[0], p[1], p[2] - lean], [0, 1.16, -0.5], [0.8, 0.62, 0.58], 0.15);
    d = smin(d, box(p, [0, 0.8, -1.5], [0.6, 0.32, 0.65], 0.2), 0.1);
    d = smin(d, capsule(q, [0.7, 0.62, -1.75], [0.7, 0.62, -1.35], 0.22, 0.22), 0.1);
    d = smax(d, -box(p, [0, 1.2, -0.48], [0.73, 0.55, 0.5], 0.12), 0.02);
    d = smax(d, -box(p, [0, 1.36, -0.46], [1.1, 0.23, 0.36], 0.08), 0.02); // side windows
    d = smax(d, -box(p, [0, 1.38, -0.5], [0.62, 0.21, 1.2], 0.07), 0.02); // in front and behind
    return smax(d, -Math.max(Math.hypot(p[1] - 0.34, p[2] + 1.5) - 0.41, 0.42 - q[0]), 0.05);
  }, [-1.02, 0.3, -2.3], [1.02, 1.9, 0.3], 0.03, { ao: 0.12 })), paint);
  for (const s of [-1, 1]) {
    wheel(g, 0.34, 0.2, s * 0.72, 0.34, -1.5);
    wheel(g, 0.34, 0.2, s * 0.72, 0.34, 1.35 + longer * 0.6);
    mesh(g, new THREE.SphereGeometry(0.11, 20, 14), glow(0xfff2d8, 2), s * 0.5, 0.86, -2.12).scale.z = 0.5;
    mesh(g, new THREE.TorusGeometry(0.11, 0.016, 8, 24), chrome(), s * 0.5, 0.86, -2.14);
    mesh(g, new RoundedBoxGeometry(0.13, 0.1, 0.04, 3, 0.015), glow(0xff1c08, 1.2), s * 0.68, 0.6, 2.2 + longer).name = 'brake';
    if (longer) continue; // an open platform
    for (const y of [0.86, 1.05, 1.24]) mesh(g, new RoundedBoxGeometry(0.04, 0.15, 2, 2, 0.012), wood, s * 0.86, y, 1.18);
    for (const z of [0.25, 1.18, 2.1]) mesh(g, new RoundedBoxGeometry(0.05, 0.62, 0.07, 2, 0.012), wood, s * 0.9, 1.03, z);
  }
  mesh(g, new RoundedBoxGeometry(1.76, 0.1, 2.04 + longer, 3, 0.02), wood, 0, 0.75, 1.18 + longer / 2);
  if (!longer) for (const y of [0.86, 1.05]) mesh(g, new RoundedBoxGeometry(1.74, 0.15, 0.04, 2, 0.012), wood, 0, y, 2.18);
  mesh(g, new RoundedBoxGeometry(0.7, 0.13, 3.7 + longer, 3, 0.03), dark(), 0, 0.5, 0.1 + longer / 2);
  for (const [z, w] of [[-2.2, 1.5], [2.22 + longer, 1.4]]) mesh(g, new RoundedBoxGeometry(w, 0.09, 0.08, 3, 0.035), chrome(), 0, 0.48, z);
  // --- the driver
  const [shirt, skin] = [mat([0xd9d2bf, 0x4d6a86, 0x6a7a3c][wear % 3], 0.9), mat(0x9a6a4a, 0.75)];
  const seat = V(-0.34, 1.22, -0.36);
  link(g, 0.15, 0.15, shirt)(V(-0.34, 0.8, -0.34), seat);
  link(g, 0.072, 0.072, shirt)(seat.clone().add(V(-0.14, 0.03, 0)), seat.clone().add(V(0.14, 0.03, 0)));
  const driver = face(g, skin, 0xbdb6a8);
  driver.scale.setScalar(0.92);
  driver.position.copy(seat).add(V(0, 0.08, -0.02));
  mesh(driver, new THREE.SphereGeometry(0.122, 24, 12, 0, Math.PI * 2, 0, 1.5), mat(0x5b5548, 0.95), 0, 0.2, 0.01).scale.set(1, 0.6, 1.1);
  mesh(g, new THREE.TorusGeometry(0.17, 0.014, 8, 26), dark(), -0.34, 1.12, -0.74).rotation.x = -0.5;
  const upper = [-1, 1].map(() => link(g, 0.055, 0.045, shirt));
  const lower = [-1, 1].map(() => link(g, 0.042, 0.034, skin));
  const hands = [-1, 1].map(() => mesh(g, new THREE.SphereGeometry(0.046, 14, 12), skin));
  return (t, w) => {
    driver.rotation.y = 1.25 * w + 0.06 * Math.sin(t * 0.8);
    [-1, 1].forEach((s, i) => {
      const shoulder = seat.clone().add(V(s * 0.165, 0.01, 0));
      const hand = V(-0.34 + s * 0.15, 1.17, -0.72).lerp(V(-1.1 - 0.05 * Math.cos(t * 9), 1.44 + 0.03 * Math.cos(t * 9), -0.5 + 0.12 * Math.sin(t * 9)), s < 0 ? w : 0);
      const elbow = joint(shoulder, hand, 0.31, 0.3, V(s * 0.7, -0.9, 0.1));
      upper[i](shoulder, elbow);
      lower[i](elbow, hand);
      hands[i].position.copy(hand);
    });
  };
}

/** A small truck brings cabbages to the market. A goat stands on the cab and eats them. look(t): 1 = it looks up at us, who are behind. wave(t): 1 = the driver greets out of the window */
export function goattruck(spec) {
  const g = new THREE.Group();
  const drive = smallTruck(g, spec.wear, [0x7fa3a8, 0xb8503a, 0xd2c08a]);
  // the cabbages
  const heads = new THREE.InstancedMesh(cached('cabbage', () => solid((p) => {
    const a = Math.atan2(p[2], p[0]);
    return Math.hypot(p[0], p[1] * 1.12, p[2]) - 0.15 - 0.012 * Math.sin(a * 5 + p[1] * 26) - 0.006 * Math.sin(a * 13 - p[1] * 40);
  }, [-0.2, -0.2, -0.2], [0.2, 0.2, 0.2], 0.02, { ao: 0.04 })), mat(0xffffff, 0.75, 0, { vertexColors: true }), 130);
  const o = new THREE.Object3D();
  const tint = new THREE.Color();
  for (let i = 0; i < heads.count; i++) {
    const [ix, iz] = [i % 6, Math.floor(i / 6) % 7];
    const layer = Math.floor(i / 42);
    const narrow = 1 - 0.13 * layer;
    o.position.set((ix - 2.5) * 0.29 * narrow + 0.05 * (dice(i) - 0.5), 0.94 + layer * 0.21 + 0.05 * dice(i + 0.3), 0.36 + (iz * 0.275 + 0.1 * (dice(i + 0.6) - 0.5)) * (1 - 0.08 * layer));
    if (i >= 126) o.position.set((i - 127.5) * 0.3, 1.56, 0.5 + 0.2 * dice(i));
    o.rotation.set(dice(i + 0.1) * 6, dice(i + 0.2) * 6, 0);
    o.scale.setScalar(0.92 + 0.25 * dice(i + 0.5));
    o.updateMatrix();
    heads.setMatrixAt(i, o.matrix);
    heads.setColorAt(i, tint.setHex([0x9cc258, 0x7fae4a, 0xb7d27a, 0x6b9a42][i % 4]));
  }
  heads.castShadow = heads.receiveShadow = true;
  g.add(heads);
  // --- the goat looks to the back, where the food is
  const goat = new THREE.Group();
  // in the intro it stands behind its sign
  if (spec.sign) goat.position.set(0.02, 1.36, 1.42);
  else goat.position.set(0.1, 1.77, -0.24);
  goat.rotation.y = Math.PI - (spec.sign ? 0 : 0.18);
  const nibble = spec.sign && eatenSign(g, spec);
  goat.scale.setScalar(1.12);
  g.add(goat);
  const coat = fur([0xe8e2d4, 0xc08a58, 0xd8cbb2][spec.wear % 3], [0, 0, 5.1][spec.wear % 3]);
  const horn = mat(0x5a4e40, 0.7);
  mesh(goat, cached('goat', () => solid((p) => {
    const q = [Math.abs(p[0]), p[1], p[2]];
    let d = capsule(p, [0, 0.62, -0.2], [0, 0.63, 0.24], 0.15, 0.165);
    d = smin(d, capsule(p, [0, 0.66, -0.25], [0, 0.74, -0.34], 0.11, 0.09), 0.08);
    for (const z of [-0.24, 0.27]) {
      d = smin(d, capsule(q, [0.085, 0.55, z], [0.085, 0.3, z + 0.015], 0.062, 0.034), 0.05);
      d = smin(d, capsule(q, [0.085, 0.3, z + 0.015], [0.09, 0.05, z], 0.028, 0.027), 0.02);
    }
    d = smin(d, capsule(p, [0, 0.73, 0.38], [0, 0.86, 0.45], 0.032, 0.018), 0.04); // the tail is up
    return d + 0.005 * Math.sin(p[1] * 60 + p[2] * 30) * Math.sin(p[0] * 50);
  }, [-0.25, 0, -0.5], [0.25, 0.95, 0.55], 0.019, { ao: 0.07 })), coat);
  for (const s of [-1, 1]) for (const z of [-0.24, 0.27]) mesh(goat, new THREE.CylinderGeometry(0.03, 0.036, 0.06, 12), dark(), s * 0.09, 0.03, z);
  const neck = new THREE.Group();
  neck.position.set(0, 0.72, -0.31);
  goat.add(neck);
  mesh(neck, cached('goat-neck', () => solid((p) => capsule(p, [0, 0, 0.02], [0, 0.26, -0.03], 0.1, 0.064), [-0.15, -0.14, -0.16], [0.15, 0.44, 0.16], 0.018, { ao: 0.05 })), coat);
  mesh(neck, new THREE.TorusGeometry(0.084, 0.012, 8, 22).rotateX(Math.PI / 2), mat(0xa02c22, 0.7), 0, 0.13, -0.01);
  mesh(neck, new THREE.CylinderGeometry(0.02, 0.036, 0.055, 14), mat(0xb08a3a, 0.35, 0.9), 0, 0.085, -0.1);
  const head = new THREE.Group();
  head.position.set(0, 0.28, -0.03);
  neck.add(head);
  mesh(head, cached('goat-head', () => solid((p) => {
    let d = capsule(p, [0, 0.03, 0.01], [0, -0.03, -0.2], 0.078, 0.045);
    return smin(d, capsule([Math.abs(p[0]), p[1], p[2]], [0.03, 0.05, -0.05], [0.045, 0.05, -0.05], 0.035, 0.035), 0.03);
  }, [-0.14, -0.14, -0.3], [0.14, 0.16, 0.14], 0.012, { ao: 0.04 })), coat);
  const jaw = mesh(head, new THREE.CapsuleGeometry(0.03, 0.1, 5, 12).rotateX(Math.PI / 2), coat, 0, -0.055, -0.14);
  mesh(jaw, new THREE.ConeGeometry(0.028, 0.17, 10).rotateX(Math.PI), mat(0xcfc6b2, 0.98), 0, -0.1, 0);
  mesh(head, new THREE.SphereGeometry(0.022, 12, 8), mat(0x3a2c28, 0.5), 0, -0.022, -0.238).scale.set(1.2, 0.8, 0.6);
  const ears = [-1, 1].map((s) => {
    const ear = new THREE.Group();
    ear.position.set(s * 0.07, 0.06, 0.03);
    head.add(ear);
    mesh(ear, new THREE.SphereGeometry(1, 14, 8), coat.clone(), s * 0.075, 0, 0).scale.set(0.085, 0.014, 0.034);
    ear.children[0].material.vertexColors = false;
    // the horns bend back
    const curve = new THREE.CatmullRomCurve3([V(s * 0.032, 0.09, 0), V(s * 0.045, 0.19, 0.02), V(s * 0.065, 0.25, 0.08), V(s * 0.085, 0.26, 0.16)]);
    mesh(head, new THREE.TubeGeometry(curve, 16, 0.014, 8), horn);
    mesh(head, new THREE.SphereGeometry(0.017, 12, 10), mat(0xc8a040, 0.15), s * 0.066, 0.055, -0.058);
    mesh(head, new THREE.BoxGeometry(0.004, 0.008, 0.018), dark(), s * 0.0825, 0.055, -0.062);
    return ear;
  });
  const green = new THREE.MeshStandardMaterial({ color: 0x86b048, roughness: 0.8, side: THREE.DoubleSide });
  const leafShape = new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, 0.9);
  const bite = mesh(head, leafShape, green, 0, -0.115, -0.2);
  bite.scale.set(0.085, 0.06, 0.08);
  const leaves = trail(g, spec, leafShape, green, { rate: 9, life: 1.9, rise: -0.15, drag: 0.5, spin: 7, put: (i) => V(0.1 + 0.6 * (dice(i) - 0.5), 1.75 + 0.2 * dice(i + 0.2), 0.7), grow: (i) => (dice(i + 0.8) < 0.65 ? 0.05 + 0.04 * dice(i + 0.4) : 0.001) });
  g.userData.act = (t) => {
    const k = smooth(0, 1, spec.look(t));
    // down for a bite, up again, and it never stops chewing
    const pick = 1 - k;
    const tear = pick * Math.max(0, Math.sin(t * 3.1)) ** 3;
    neck.rotation.set(-2.35 * pick + 0.25 * tear - 0.1 * k, 0.12 * Math.sin(t * 0.9) * pick, 0.1 * tear);
    head.rotation.set(1.15 * pick + 0.02 * k, 0.18 * k, 0.12 * k * Math.sin(t * 1.4));
    jaw.position.set(0.014 * Math.sin(t * 11), -0.055 - 0.012 * Math.abs(Math.cos(t * 11)), -0.14);
    bite.rotation.set(0.5 + 0.15 * Math.sin(t * 11), 0, 0.2 * Math.sin(t * 13));
    // the wind comes from behind it
    ears.forEach((ear, i) => ear.rotation.set(0, (i ? 1 : -1) * (0.55 + 0.12 * Math.sin(t * 19 + i)), (i ? 1 : -1) * (0.05 + 0.2 * Math.sin(t * 16 + i * 2))));
    goat.rotation.z = 0.02 * Math.sin(t * 1.9);
    drive(t, smooth(0, 1, spec.wave(t)));
    leaves(t);
    nibble?.(t);
  };
  shadowUnder(g, 1.7, 2.2, -2.2);
  return g;
}

/**
 * Somebody who jogs, quite relaxed. rest: it stands and does exercises instead, and greets with the hand on the side `arm` (1 = its right, -1 = its left).
 * turns(t): how far the legs have come. drink, offer, watch, look, no, wave (t): 0 to 1, what the hands and the head do. go: the second from which dust flies
 */
export function jogger(spec) {
  const g = new THREE.Group();
  const [shirtColour, shortsColour, shoeColour] = [[0xe8842a, 0x23314a, 0xd8e04a], [0x3fa39a, 0x2a2a2e, 0xe8e6e0], [0xc83a4a, 0x39404a, 0x4aa8e0]][spec.wear % 3];
  const [shirt, shorts, skin, shoe, white] = [mat(shirtColour, 0.85), mat(shortsColour, 0.9), mat(0x9a6a4a, 0.65), mat(shoeColour, 0.7), mat(0xf0eee6, 0.9)];
  const thigh = [-1, 1].map(() => link(g, 0.085, 0.06, skin));
  const leg = [-1, 1].map(() => link(g, 0.1, 0.092, shorts));
  const shin = [-1, 1].map(() => link(g, 0.058, 0.038, skin));
  const sock = [-1, 1].map(() => link(g, 0.044, 0.042, white));
  const shoes = [-1, 1].map(() => {
    const s = new THREE.Group();
    g.add(s);
    mesh(s, new RoundedBoxGeometry(0.09, 0.075, 0.27, 4, 0.033), shoe, 0, 0.01, -0.045);
    mesh(s, new RoundedBoxGeometry(0.095, 0.028, 0.285, 3, 0.012), white, 0, -0.028, -0.045);
    return s;
  });
  const [belly, chest, shoulders] = [link(g, 0.13, 0.125, shirt), link(g, 0.125, 0.135, shirt), link(g, 0.075, 0.075, shirt)];
  const seat = mesh(g, new THREE.SphereGeometry(0.145, 20, 14), shorts);
  const sleeve = [-1, 1].map(() => link(g, 0.066, 0.064, shirt));
  const upper = [-1, 1].map(() => link(g, 0.052, 0.042, skin));
  const lower = [-1, 1].map(() => link(g, 0.04, 0.03, skin));
  const hands = [-1, 1].map(() => mesh(g, new THREE.SphereGeometry(0.045, 14, 12), skin));
  const strap = mesh(g, new THREE.CylinderGeometry(0.041, 0.041, 0.028, 18), dark());
  const dial = mesh(strap, new RoundedBoxGeometry(0.02, 0.05, 0.05, 2, 0.008), glow(0xb8e8ff, 0.7), 0, 0, -0.042);
  dial.rotation.y = Math.PI / 2;
  const head = face(g, skin, 0);
  mesh(head, new THREE.SphereGeometry(0.119, 24, 12, 0, Math.PI * 2, 0, 1.25), mat(0x2a1d14, 0.95), 0, 0.185, 0.02).scale.set(0.93, 0.98, 1.05);
  mesh(head, new THREE.TorusGeometry(0.106, 0.018, 8, 30).rotateX(Math.PI / 2), white, 0, 0.222, 0.006).scale.set(0.95, 1.3, 1.08);
  const bottle = new THREE.Group();
  g.add(bottle);
  mesh(bottle, new THREE.CylinderGeometry(0.036, 0.036, 0.15, 20), mat(0x6fc0e8, 0.25, 0, { clearcoat: 1 }), 0, 0.03, 0);
  mesh(bottle, new THREE.CylinderGeometry(0.018, 0.033, 0.04, 16), white, 0, 0.125, 0);
  bottle.visible = !spec.rest;
  const dust = spec.go ? trail(g, spec, new THREE.SphereGeometry(1, 10, 8), new THREE.MeshStandardMaterial({ color: 0xc8b491, roughness: 1, transparent: true, opacity: 0.16, depthWrite: false }), { rate: 40, life: 1.3, rise: 0.5, drag: 0.25, put: (i) => V((dice(i) - 0.5) * 0.3, 0.1, 0.1), grow: (i) => (i / 40 > spec.go ? 0.13 + 0.16 * dice(i + 0.8) : 0.00001) }) : null;
  const zero = () => 0;
  g.userData.act = (t) => {
    const q = (name) => smooth(0, 1, (spec[name] ?? zero)(t));
    const [drink, offer, watch, look, wave] = ['drink', 'offer', 'watch', 'look', 'wave'].map(q);
    const run = spec.rest ? 0 : 1;
    const turn = run ? spec.turns(t) : 0;
    const bend = run ? 0 : 0.42 * Math.sin(t * 2.4) * (1 - wave); // exercises: from side to side
    const hips = V(-0.05 * Math.sign(bend) * Math.abs(bend), 0.93 + run * 0.035 * Math.cos(2 * turn), 0);
    const breast = hips.clone().add(V(0.47 * Math.sin(bend), 0.47 * Math.cos(bend), -0.08 * run));
    const middle = hips.clone().lerp(breast, 0.5);
    const twist = 0.05 * run * Math.sin(turn);
    seat.position.copy(hips);
    belly(hips, middle);
    chest(middle, breast);
    const across = V(Math.cos(bend), -Math.sin(bend), 0);
    const at = (s, k) => breast.clone().addScaledVector(across, s * k).add(V(0, 0.02, s * twist));
    shoulders(at(-1, 0.14), at(1, 0.14));
    head.position.copy(breast).add(V(0.1 * Math.sin(bend), 0.1, -0.02));
    const no = (spec.no ?? zero)(t);
    head.rotation.set(0.35 * drink - 0.55 * watch, spec.rest ? spec.stare(t) : -1.7 * look + 0.25 * watch + 0.45 * no * Math.sin(t * 13), -bend * 0.8);
    [-1, 1].forEach((s, i) => {
      const a = turn + (s > 0 ? 0 : Math.PI);
      const hip = hips.clone().add(V(s * 0.085, -0.02, 0));
      const up = Math.max(0, -Math.cos(a)); // the leg that comes forward is in the air
      const ankle = run ? V(s * 0.075, 0.1 + 0.3 * up * (0.7 + 0.3 * Math.sin(a)) + 0.1 * Math.max(0, Math.sin(a)) ** 2, 0.36 * Math.sin(a) - 0.05) : V(s * 0.2, 0.1, 0);
      const knee = joint(hip, ankle, 0.44, 0.43, V(0, 0.25, -1));
      thigh[i](hip, knee);
      leg[i](hip, hip.clone().lerp(knee, 0.62));
      shin[i](knee, ankle);
      sock[i](knee.clone().lerp(ankle, 0.75), ankle);
      shoes[i].position.copy(ankle).add(V(0, -0.055, 0));
      shoes[i].rotation.set(run * (-0.75 * Math.max(0, Math.sin(a)) * (0.4 + up) + 0.25 * Math.max(0, -Math.sin(a))), run ? 0 : -s * 0.25, 0);
      const shoulder = at(s, 0.175);
      let hand;
      if (run) {
        const swing = -Math.sin(a);
        hand = shoulder.clone().add(V(-s * 0.05, -0.23 + 0.07 * Math.max(0, -swing), -0.23 + 0.17 * swing));
        if (s > 0) hand.lerp(breast.clone().add(V(0.07, 0.17, -0.24)), drink).lerp(breast.clone().add(V(0.62, 0.06 + 0.02 * Math.sin(t * 9), -0.06)), offer);
        else hand.lerp(breast.clone().add(V(0.06, 0.03, -0.31)), watch);
      } else hand = hips.clone().add(V(s * 0.16, 0.05, -0.05)).lerp(shoulder.clone().add(V(s * (0.25 + 0.13 * Math.sin(t * 9)), 0.48, -0.05)), s === spec.arm ? wave : 0);
      const elbow = joint(shoulder, hand, 0.28, 0.27, run ? V(s * (0.4 + 0.6 * (s < 0 ? watch : drink)), -0.8, 0.7 * (1 - offer)) : V(s, -0.2, 0.35));
      sleeve[i](shoulder, shoulder.clone().lerp(elbow, 0.5));
      upper[i](shoulder, elbow);
      lower[i](elbow, hand);
      hands[i].position.copy(hand);
      if (s < 0) {
        strap.position.copy(hand).lerp(elbow, 0.2);
        strap.quaternion.setFromUnitVectors(UP, hand.clone().sub(elbow).normalize());
      } else {
        bottle.position.copy(hand).add(V(0, 0.02 * drink, -0.02));
        bottle.rotation.set(1.7 * drink + 0.2 * (1 - drink) * (1 - offer), 0, 0);
      }
    });
    dust?.(t);
  };
  shadowUnder(g, 0.55, 0.45, -0.45);
  return g;
}

/** Sheep wait for the bus, in a proper row. arm: 1 = the road is to the right of the group, -1 = to the left. hope(t): 1 = they look at us. sad(t): 1 = we are not the bus. eye(t): where we are */
export function busstop(spec) {
  const g = new THREE.Group();
  const road = spec.arm;
  const [wood, plank, roof] = [mat(0x6b4c30, 0.9), mat(0x8a6844, 0.92), mat([0x7a3a2c, 0x4a5a48, 0x5a4a3c][spec.wear % 3], 0.9)];
  const part = (w, h, d, x, y, z, m) => mesh(g, new RoundedBoxGeometry(w, h, d, 2, 0.012), m, x, y, z);
  // --- the shelter is open to the road
  const back = (d) => -road * d;
  part(1.75, 0.3, 3.5, back(1.75), 0, -1.5, mat(0x8b8880, 0.95));
  for (const z of [-3.1, 0.1]) for (const d of [1.05, 2.4]) part(0.09, 2.2, 0.09, back(d), 1.2, z, wood);
  for (let i = 0; i < 9; i++) part(0.035, 0.2, 3.24, back(2.42), 0.35 + i * 0.215, -1.5, plank);
  for (const z of [-3.1, 0.1]) for (let i = 0; i < 9; i++) if (i < 4 || i > 6) part(1.3, 0.2, 0.035, back(1.75), 0.35 + i * 0.215, z, plank);
  const top = part(2, 0.07, 3.75, back(1.7), 2.36, -1.5, roof);
  top.rotation.z = road * 0.13;
  part(0.4, 0.05, 2.5, back(2.15), 0.62, -1.5, plank);
  for (const z of [-2.5, -0.5]) part(0.3, 0.45, 0.06, back(2.15), 0.38, z, wood);
  // the sign: a white bus on blue, and a timetable that nobody can read
  const post = V(back(0.35), 0, -3.75);
  link(g, 0.03, 0.03, mat(0x9a9c9e, 0.4, 0.7))(V(post.x, 0, post.z), V(post.x, 2.5, post.z));
  const plate = canvas(256, 256, (c) => {
    c.fillStyle = '#1f4f96';
    c.fillRect(0, 0, 256, 256);
    c.strokeStyle = c.fillStyle = '#f4f4f0';
    c.lineWidth = 9;
    c.strokeRect(13, 13, 230, 230);
    c.beginPath();
    c.roundRect(56, 60, 144, 124, 18);
    c.fill();
    for (const x of [72, 160]) c.fillRect(x, 176, 26, 28);
    c.fillStyle = '#1f4f96';
    c.fillRect(70, 84, 116, 52);
    for (const x of [82, 174]) c.beginPath(), c.arc(x, 160, 9, 0, 7), c.fill();
  });
  for (const r of [0, Math.PI]) {
    const p = mesh(g, new THREE.PlaneGeometry(0.52, 0.52), new THREE.MeshStandardMaterial({ map: plate, roughness: 0.45 }), post.x, 2.25, post.z + (r ? -0.034 : 0.034));
    p.rotation.y = r;
  }
  part(0.3, 0.42, 0.03, post.x, 1.42, post.z + 0.035, mat(0xe6e3d8, 0.7));
  for (let i = 0; i < 6; i++) part(0.22, 0.016, 0.034, post.x, 1.56 - i * 0.055, post.z + 0.037, dark());
  // --- the sheep
  const wool = cached('wool', () => solid((p) => {
    const q = [p[0] * 1.02, p[1], p[2]];
    let d = capsule(q, [0, 0.68, -0.22], [0, 0.68, 0.24], 0.27, 0.285);
    d = smin(d, capsule(q, [0, 0.8, -0.33], [0, 0.88, -0.4], 0.16, 0.13), 0.12);
    d = smin(d, capsule(q, [0, 0.72, 0.5], [0, 0.6, 0.56], 0.07, 0.05), 0.06);
    return (d + 0.032 * Math.sin(p[0] * 24 + 2 * Math.sin(p[2] * 9)) * Math.sin(p[1] * 23) * Math.sin(p[2] * 22 + p[0] * 4) + 0.01 * Math.sin(p[0] * 57) * Math.sin(p[1] * 61) * Math.sin(p[2] * 53)) * 0.8;
  }, [-0.36, 0.32, -0.62], [0.36, 1.1, 0.7], 0.022, { ao: 0.09 }));
  const skull = cached('sheep-head', () => solid((p) => {
    let d = capsule(p, [0, 0.02, 0], [0, -0.075, -0.19], 0.088, 0.055);
    return smin(d, capsule([Math.abs(p[0]), p[1], p[2]], [0.07, 0.05, 0.02], [0.185, 0.005, 0.035], 0.028, 0.02), 0.03);
  }, [-0.24, -0.18, -0.29], [0.24, 0.14, 0.12], 0.014, { ao: 0.04 }));
  const black = mat(0x26211e, 0.8, 0, { vertexColors: true });
  const limb = mat(0x26211e, 0.8);
  // where each one is: metres from the road, along the row, size, how far it has turned, and whether it sits
  const rows = [[0, 0.25, 1, 0], [0.06, -0.62, 0.94, 0.12], [-0.04, -1.5, 1.05, -0.1], [0.05, -2.3, 0.62, 0.1], [0.02, -3, 0.98, 0], [2, -1.35, 0.95, 0, true]];
  const flock = rows.map(([d, z, size, more, sits], i) => {
    const s = new THREE.Group();
    s.position.set(back(d), sits ? 0.36 : 0, z);
    s.rotation.y = -road * (sits ? 1.75 : 2.3 + more); // towards the road, and a little towards us
    s.scale.setScalar(size);
    g.add(s);
    const coat = mat([0xe9e3d4, 0xdcd3c0, 0xf0ebe0][i % 3], 1, 0, { vertexColors: true, emissive: 0xe9e3d4, emissiveIntensity: 0.07 }); // light goes through wool
    const body = new THREE.Group();
    s.add(body);
    if (sits) body.position.set(0, 0.1, -0.25), body.rotation.x = 0.85;
    mesh(body, wool, coat);
    const legs = [];
    for (const [x, z2] of [[-0.12, -0.26], [0.12, -0.26], [-0.13, 0.28], [0.13, 0.28]]) {
      const hip = new THREE.Group();
      hip.position.set(x, 0.5, z2);
      (sits && z2 < 0 ? body : s).add(hip);
      link(hip, 0.045, 0.032, limb)(V(0, 0, 0), V(0, sits && z2 > 0 ? -0.36 : -0.43, 0));
      mesh(hip, new THREE.CylinderGeometry(0.034, 0.042, 0.07, 12), dark(), 0, sits && z2 > 0 ? -0.38 : -0.465, 0);
      if (sits) hip.position.set(x, z2 > 0 ? 0.42 : 0.5, z2 > 0 ? -0.3 : z2), hip.rotation.x = z2 > 0 ? 0.6 : 0.1;
      legs.push(hip);
    }
    const head = new THREE.Group();
    head.position.set(0, sits ? 1.12 : 0.98, sits ? -0.02 : -0.45);
    s.add(head);
    mesh(head, skull, black);
    // a tuft of wool on the head
    for (const [x, y, z2, r] of [[0, 0.1, 0.02, 0.07], [-0.045, 0.085, -0.02, 0.05], [0.045, 0.085, -0.02, 0.05], [0, 0.09, -0.06, 0.045]]) mesh(head, new THREE.SphereGeometry(r, 12, 10), coat.clone(), x, y, z2).material.vertexColors = false;
    for (const x of [-1, 1]) {
      mesh(head, new THREE.SphereGeometry(0.022, 12, 10), mat(0xe8dfc4, 0.2), x * 0.07, 0.02, -0.07);
      mesh(head, new THREE.SphereGeometry(0.012, 10, 8), dark(), x * 0.082, 0.02, -0.082);
    }
    shadowUnder(s, 0.55, 0.55, -0.5);
    return { s, body, head, legs, sits };
  });
  // luggage
  const leather = mat(0x7a4a26, 0.6);
  const bag = mesh(g, new RoundedBoxGeometry(0.17, 0.36, 0.5, 4, 0.035), leather, back(-0.42), 0.2, -1.1);
  bag.rotation.y = 0.12;
  for (const z of [-0.14, 0.14]) mesh(bag, new RoundedBoxGeometry(0.18, 0.37, 0.035, 2, 0.01), mat(0x4a2a14, 0.6), 0, 0, z);
  mesh(bag, new THREE.TorusGeometry(0.06, 0.011, 8, 16, Math.PI).rotateY(Math.PI / 2), dark(), 0, 0.18, 0);
  g.userData.act = (t) => {
    const e = spec.eye(t);
    flock.forEach(({ s, body, head, legs, sits }, i) => {
      const k = smooth(0.09 * i, 0.4 + 0.09 * i, spec.hope(t));
      const low = smooth(0.08 * i, 0.5 + 0.08 * i, spec.sad(t));
      const [dx, dz] = [e.x - spec.x(t) - s.position.x, spec.s(t) - e.s - s.position.z];
      const turn = Math.atan2(-dx, -dz) - s.rotation.y;
      const us = Math.max(-1.3, Math.min(1.3, Math.atan2(Math.sin(turn), Math.cos(turn))));
      const chew = Math.sin(t * (1.1 + 0.1 * i) + i * 2.1);
      head.rotation.set(0.14 * k * (1 - low) - 0.85 * low + 0.05 * chew * (1 - k), us * k * (1 - low) + 0.3 * chew * (1 - k) * (1 - low), 0.08 * Math.sin(t * 5 + i) * low);
      // on its toes to see better, then the air goes out
      body.scale.y = 1 + 0.012 * Math.sin(t * 2.2 + i) - 0.05 * low;
      if (!sits) body.position.y = 0.02 * k * (1 - low);
      // the first one holds out a leg, so that the bus stops
      if (!i) legs[road > 0 ? 0 : 1].rotation.x = (1.45 + 0.12 * Math.sin(t * 7)) * k * (1 - low);
    });
  };
  return g;
}

/** Snow with sunglasses and a straw hat, on its way to melt. arm: the side of its thumb, 1 = its right. sits: it is a passenger and has no lowest ball. Returns head, thumb hand and the other arm */
function snowFigure(g, arm, sits) {
  const light = { emissive: 0xdfeaf4, emissiveIntensity: 0.13 }; // light goes through snow
  const snow = mat(0xf4f7fa, 0.82, 0, { vertexColors: true, ...light });
  const twig = mat(0x4a3524, 0.95);
  const black = mat(0x0c0c0d, 0.12, 0, { clearcoat: 1 });
  mesh(g, cached(sits ? 'snowman-sits' : 'snowman', () => solid((p) => {
    // warm days: the lowest ball has begun to run
    let d = Math.hypot(p[0], p[1] - 0.92, p[2]) - 0.31;
    d = smin(d, sits ? Math.hypot(p[0], p[1] - 0.6, p[2]) - 0.3 : Math.max(Math.hypot(p[0], (p[1] - 0.36) * 1.05, p[2]) - 0.44, -p[1]), 0.05);
    if (!sits) d = smin(d, Math.max(Math.hypot(p[0] * 0.8, p[1] * 4, p[2] * 0.9) - 0.5, -p[1]), 0.1);
    return d + 0.008 * Math.sin(p[0] * 21 + 2 * Math.sin(p[1] * 9)) * Math.sin(p[1] * 17) * Math.sin(p[2] * 19);
  }, [-0.7, -0.02, -0.65], [0.7, 1.26, 0.65], 0.03, { ao: 0.12 })), snow);
  for (const y of [0.82, 0.96, 1.09]) mesh(g, new THREE.SphereGeometry(0.027, 12, 10), black, 0, y, -Math.sqrt(0.31 ** 2 - (y - 0.92) ** 2) - 0.005);
  const head = new THREE.Group();
  head.position.set(0, 1.2, 0);
  g.add(head);
  mesh(head, new THREE.SphereGeometry(0.215, 32, 24), mat(0xf4f7fa, 0.82, 0, light), 0, 0.15, 0).scale.y = 0.96;
  mesh(head, new THREE.ConeGeometry(0.036, 0.27, 14).rotateX(-Math.PI / 2), mat(0xe0701c, 0.7), 0, 0.14, -0.32);
  for (const s of [-1, 1]) {
    mesh(head, new RoundedBoxGeometry(0.15, 0.1, 0.03, 4, 0.014), black, s * 0.09, 0.215, -0.2).rotation.y = -s * 0.32;
    link(head, 0.008, 0.008, black)(V(s * 0.155, 0.24, -0.17), V(s * 0.215, 0.24, 0.02));
  }
  link(head, 0.01, 0.01, black)(V(-0.03, 0.235, -0.22), V(0.03, 0.235, -0.22));
  for (let i = -2; i <= 2; i++) mesh(head, new THREE.SphereGeometry(0.015, 10, 8), black, i * 0.04, 0.045 + 0.007 * i * i, -Math.sqrt(0.205 ** 2 - (i * 0.04) ** 2 - 0.0095));
  const straw = mat(0xd9bd74, 0.95);
  mesh(head, new THREE.CylinderGeometry(0.31, 0.335, 0.018, 34), straw, 0, 0.31, 0).rotation.x = 0.06;
  mesh(head, new THREE.CylinderGeometry(0.135, 0.17, 0.14, 28), straw, 0, 0.38, 0.004);
  mesh(head, new THREE.CylinderGeometry(0.164, 0.172, 0.045, 28), mat(0xc23a2c, 0.9), 0, 0.342, 0.004);
  // arms of twigs, with mittens
  const wool = mat(0xc23a2c, 0.98);
  const arms = [-1, 1].map((s) => {
    const hand = new THREE.Group();
    hand.scale.setScalar(1.45);
    g.add(hand);
    mesh(hand, new THREE.SphereGeometry(0.08, 18, 14), wool, 0, 0.02, 0).scale.set(0.9, 0.95, 0.75);
    mesh(hand, new THREE.CylinderGeometry(0.052, 0.056, 0.05, 16), mat(0xf0ece0, 0.98), 0, -0.07, 0);
    if (s === arm) mesh(hand, new THREE.CapsuleGeometry(0.03, 0.1, 6, 12), wool, 0, 0.13, 0);
    const wood = link(g, 0.026, 0.02, twig);
    return (to, tilt = 0) => {
      wood(V(s * 0.24, 1, 0), to);
      hand.position.copy(to);
      hand.rotation.z = tilt;
    };
  });
  return { head, thumb: arms[arm > 0 ? 1 : 0], other: arms[arm > 0 ? 0 : 1], arm };
}

/** A snowman with a suitcase wants a lift, in the sun. arm: 1 = the road is at its right hand. sad(t): 1 = nobody stopped. eye(t): where we are */
export function snowman(spec) {
  const g = new THREE.Group();
  g.scale.setScalar(1.2);
  const { head, thumb, other, arm } = snowFigure(g, spec.arm, false);
  // what it has lost already
  const pool = mesh(g, new THREE.CircleGeometry(0.85, 40).rotateX(-Math.PI / 2), mat(0x3c4650, 0.04, 0.2, { transparent: true, opacity: 0.55, depthWrite: false }), 0.1, 0.012, -0.1);
  pool.castShadow = false;
  pool.scale.set(1, 1, 0.72);
  const leather = mat([0x7a4a26, 0x2f5a5e, 0x8a2f2a][spec.wear % 3], 0.55);
  const brass = mat(0xb8923e, 0.3, 0.9);
  const bag = new THREE.Group();
  bag.position.set(-arm * 0.82, 0, -0.12);
  bag.rotation.y = arm * 0.25;
  g.add(bag);
  mesh(bag, new RoundedBoxGeometry(0.62, 0.42, 0.2, 5, 0.04), leather, 0, 0.23, 0);
  for (const s of [-1, 1]) {
    mesh(bag, new RoundedBoxGeometry(0.045, 0.43, 0.21, 2, 0.01), mat(0x3a2616, 0.7), s * 0.18, 0.23, 0);
    mesh(bag, new RoundedBoxGeometry(0.05, 0.04, 0.02, 2, 0.006), brass, s * 0.18, 0.34, -0.11);
  }
  mesh(bag, new THREE.TorusGeometry(0.075, 0.014, 8, 20, Math.PI), dark(), 0, 0.44, 0);
  for (const [x, y, c, q] of [[-0.03, 0.25, 0xe8c23a, 0.2], [0.07, 0.15, 0x4a9ac8, -0.3], [-0.25, 0.16, 0xe8e4d8, 0.1]]) mesh(bag, new THREE.BoxGeometry(0.09, 0.07, 0.004), mat(c, 0.8), x, y, -0.102).rotation.z = q;
  g.userData.act = (t) => {
    const k = smooth(0, 1, spec.sad(t));
    const e = spec.eye(t);
    const to = Math.atan2(-(e.x - spec.x(t)), -(spec.s(t) - e.s)) - spec.swing(t);
    head.rotation.set(-0.42 * k, Math.max(-1.6, Math.min(1.6, Math.atan2(Math.sin(to), Math.cos(to)))) * (1 - 0.4 * k), 0.03 * Math.sin(t * 1.7));
    // the thumb goes to and fro, until we are past
    thumb(V(arm * (0.8 + 0.08 * Math.sin(t * 5)), 1.36 - 0.6 * k, -0.2), -arm * (0.25 + 0.3 * Math.sin(t * 5)) * (1 - k) - arm * 2.6 * k);
    other(V(-arm * 0.68, 0.78 - 0.08 * k, -0.12), arm * 2.4);
  };
  shadowUnder(g, 1.1, 0.5, -0.6);
  return g;
}

/** A rowing boat on small wheels. One rows with the back to the front, so the rower looks at us. turns(t): how far the oars have come. glance(t): 1 = over the shoulder, to see the way. hail(t): 1 = a nod for us */
export function rowboat(spec) {
  const g = new THREE.Group();
  const [outside, stripe] = [[0x2f6a86, 0xf0ece0], [0xe9e4d4, 0xa8322a], [0x3f6b4a, 0xe8d9a8]][spec.wear % 3];
  const wood = mat(0x9a6a3c, 0.6);
  // the hull: pointed in front, a flat board behind
  const wide = (z) => 0.62 * Math.sqrt(Math.max(0, 1 - Math.max(0, (-z - 0.1) / 1.75) ** 2)) * (1 - 0.14 * smooth(0.4, 1.5, z));
  const top = (z) => 0.7 + 0.17 * Math.max(0, -z / 1.8) ** 2;
  mesh(g, cached('rowboat', () => solid((p) => {
    const [y, z] = [p[1], p[2]];
    const low = 0.24 + 0.3 * Math.max(0, (-z - 0.7) / 1.1) ** 2;
    const u = Math.max(0, Math.min(1, (y - low) / 0.46));
    const half = wide(z) * (0.62 + 0.38 * Math.sqrt(u));
    const shell = (inside) => smax(smax(Math.abs(p[0]) - half + inside, low + inside - y, 0.12), z - 1.5 + inside, 0.02);
    const d = smax(smax(shell(0), -shell(0.05), 0.012), y - top(z), 0.012);
    // the planks lie over each other
    return d * 0.85 + 0.006 * ((y * 11) % 1);
  }, [-0.72, 0.16, -1.95], [0.72, 0.95, 1.6], 0.028, { ao: 0.1 })), mat(outside, 0.45, 0, { clearcoat: 0.5, vertexColors: true }));
  for (const s of [-1, 1]) {
    const edge = new THREE.CatmullRomCurve3(Array.from({ length: 12 }, (_, i) => -1.82 + i * 0.3).map((z) => V(s * wide(z), top(z), z)));
    mesh(g, new THREE.TubeGeometry(edge, 40, 0.028, 8), mat(stripe, 0.5));
    for (const z of [-0.85, 0.95]) wheel(g, 0.17, 0.09, s * 0.5, 0.17, z);
    mesh(g, new RoundedBoxGeometry(0.1, 0.06, 0.03, 2, 0.012), glow(0xff1c08, 1.2), s * 0.38, 0.38, 1.53).name = 'brake';
    link(g, 0.012, 0.012, chrome())(V(s * 0.6, 0.68, 0), V(s * 0.62, 0.8, 0));
  }
  for (const z of [-0.85, 0.95]) link(g, 0.02, 0.02, dark())(V(-0.5, 0.17, z), V(0.5, 0.17, z));
  for (const z of [-0.95, -0.1, 1.1]) mesh(g, new RoundedBoxGeometry(2 * wide(z) - 0.06, 0.045, 0.24, 2, 0.015), wood, 0, 0.55, z);
  // rudder, a lifebuoy and a small flag at the back
  mesh(g, new RoundedBoxGeometry(0.035, 0.46, 0.2, 2, 0.012), wood, 0, 0.47, 1.62);
  mesh(g, new THREE.TorusGeometry(0.17, 0.05, 12, 30), mat(0xf0ece2, 0.6), 0.33, 0.66, 1.4);
  for (let i = 0; i < 4; i++) mesh(g, new THREE.TorusGeometry(0.17, 0.053, 12, 8, 0.5), mat(0xc8322a, 0.6), 0.33, 0.66, 1.4).rotation.z = i * (Math.PI / 2) + 0.5;
  link(g, 0.01, 0.01, wood)(V(-0.42, 0.66, 1.48), V(-0.42, 1.32, 1.52));
  const flag = [0, 1, 2].map(() => mesh(g, new THREE.BoxGeometry(0.012, 0.17, 0.12), mat(0xe0a024, 0.9)));
  // --- the rower, in a group that is turned round: here -z is the way he looks, to us
  const r = new THREE.Group();
  r.rotation.y = Math.PI;
  g.add(r);
  const [knit, vest, skin, trousers] = [mat(0x24344e, 0.95), mat(0xe8661c, 0.8), mat(0x9a6a4a, 0.75), mat(0x4a4438, 0.95)];
  const [belly, chest, shoulders] = [link(r, 0.165, 0.18, vest), link(r, 0.18, 0.165, vest), link(r, 0.08, 0.08, knit)];
  const upper = [-1, 1].map(() => link(r, 0.066, 0.056, knit));
  const lower = [-1, 1].map(() => link(r, 0.055, 0.044, knit));
  const hands = [-1, 1].map(() => mesh(r, new THREE.SphereGeometry(0.05, 14, 12), skin));
  for (const s of [-1, 1]) {
    const [hip, foot] = [V(s * 0.1, 0.63, 0.06), V(s * 0.14, 0.38, -0.66)];
    const knee = joint(hip, foot, 0.42, 0.42, V(0, 1, -0.2));
    link(r, 0.085, 0.065, trousers)(hip, knee);
    link(r, 0.062, 0.05, trousers)(knee, foot);
    mesh(r, new RoundedBoxGeometry(0.1, 0.22, 0.09, 4, 0.035), mat(0xd8b02a, 0.4), foot.x, 0.44, -0.7);
  }
  const head = face(r, skin, 0xe2ddd0);
  // a white beard and a captain's cap
  mesh(head, new THREE.SphereGeometry(0.1, 18, 14), mat(0xe2ddd0, 0.98), 0, 0.085, -0.045).scale.set(0.95, 0.85, 0.8);
  mesh(head, new THREE.CylinderGeometry(0.15, 0.118, 0.07, 28), mat(0xf2efe6, 0.8), 0, 0.29, 0).rotation.x = 0.12;
  mesh(head, new THREE.CylinderGeometry(0.119, 0.117, 0.045, 28), mat(0x16202e, 0.7), 0, 0.24, 0);
  mesh(head, new THREE.CylinderGeometry(0.105, 0.105, 0.012, 24), mat(0x101418, 0.2), 0, 0.222, -0.055);
  const oars = [-1, 1].map(() => {
    const o = new THREE.Group();
    g.add(o);
    mesh(o, new THREE.CylinderGeometry(0.032, 0.036, 1.75, 12).rotateX(Math.PI / 2), wood, 0, 0, 0.36);
    mesh(o, new RoundedBoxGeometry(0.21, 0.035, 0.48, 3, 0.012), mat(stripe, 0.6), 0, 0, 1.32);
    return o;
  });
  g.userData.act = (t) => {
    const p = spec.turns(t);
    const pull = 0.5 - 0.5 * Math.cos(p); // 0 = the arms are long, 1 = the oars are at the chest
    const up = Math.max(0, -Math.sin(p)) ** 0.7; // on the way back the blades are in the air
    const lean = 0.42 - 0.8 * pull;
    const hips = V(0, 0.68, 0.06);
    const breast = hips.clone().add(V(0, 0.46 * Math.cos(lean), -0.46 * Math.sin(lean)));
    const middle = hips.clone().lerp(breast, 0.45);
    belly(hips, middle);
    chest(middle, breast);
    shoulders(breast.clone().add(V(-0.15, 0.03, 0)), breast.clone().add(V(0.15, 0.03, 0)));
    head.position.copy(breast).add(V(0, 0.1, -0.02));
    const [look, nod] = [smooth(0, 1, spec.glance(t)), spec.hail(t)];
    head.rotation.set(0.25 * nod * Math.sin(t * 9) - 0.12 * lean, 2.1 * look, 0);
    const sweep = -0.62 + 1.24 * pull; // the blade goes from the front to the back
    [-1, 1].forEach((s, i) => {
      const pin = V(s * 0.62, 0.8, 0);
      const flat = Math.cos(0.52 - 0.34 * up);
      const out = V(s * Math.cos(sweep) * flat, -Math.sin(0.52 - 0.34 * up), Math.sin(sweep) * flat);
      oars[i].position.copy(pin);
      oars[i].quaternion.setFromUnitVectors(V(0, 0, 1), out);
      const grip = pin.clone().addScaledVector(out, -0.48);
      const hand = V(-grip.x, grip.y, -grip.z); // the group of the rower is turned round
      const j = 1 - i;
      const shoulder = breast.clone().add(V(-s * 0.17, 0.02, 0));
      const elbow = joint(shoulder, hand, 0.3, 0.29, V(-s * 0.7, -0.7, 0.4));
      upper[j](shoulder, elbow);
      lower[j](elbow, hand);
      hands[j].position.copy(hand);
    });
    // every stroke gives a small jerk
    r.position.z = 0.02 * Math.sin(p);
    g.rotation.x += 0.012 * Math.sin(p);
    flag.forEach((f, i) => {
      f.position.set(-0.42 + 0.02 * i * Math.sin(t * 19 - i), 1.22, 1.58 + i * 0.115);
      f.rotation.y = 0.35 * Math.sin(t * 19 - i * 1.3);
    });
  };
  shadowUnder(g, 1.2, 1.5, -1.7);
  return g;
}

/** A small truck with a grand piano, and somebody in a tailcoat who plays it. The sheets of music fly away. nod(t): 1 = a nod to us, who are to the right */
export function pianotruck(spec) {
  const g = new THREE.Group();
  const drive = smallTruck(g, spec.wear, [0x8a2f2a, 0x3a5a78, 0xc9b88a], 1);
  const lack = mat(0x0b0b0c, 0.08, 0, { clearcoat: 1, side: THREE.DoubleSide });
  const brass = mat(0xb8923e, 0.3, 0.9);
  const bed = 0.8;
  const piano = new THREE.Group();
  piano.position.set(0, bed, 2.28);
  g.add(piano);
  const outline = (k = 1) => {
    const q = new THREE.Shape();
    q.moveTo(-0.7 * k, 0);
    q.lineTo(0.7 * k, 0);
    q.lineTo(0.7 * k, 0.42);
    q.bezierCurveTo(0.7 * k, 0.95, 0.12, 0.8, 0.06, 1.25);
    q.bezierCurveTo(0.03, 1.56 * k, -0.62 * k, 1.6 * k, -0.7 * k, 1.25);
    q.closePath();
    return q;
  };
  const plank = (k, high) => new THREE.ExtrudeGeometry(outline(k), { depth: high, bevelEnabled: false, curveSegments: 24 }).rotateX(-Math.PI / 2);
  mesh(piano, plank(1, 0.27), lack, 0, 0.6, 0);
  mesh(piano, plank(0.93, 0.004), brass, 0, 0.872, -0.03);
  const lid = new THREE.Group();
  lid.position.set(-0.7, 0.885, 0);
  lid.rotation.z = 0.68;
  piano.add(lid);
  mesh(lid, plank(1, 0.02), lack, 0.7, 0, 0);
  link(piano, 0.011, 0.011, lack)(V(0.62, 0.86, -0.4), V(0.32, 0.885 + 0.82, -0.4));
  for (const [x, z] of [[-0.58, -0.12], [0.58, -0.12], [-0.33, -1.25]]) {
    link(piano, 0.03, 0.05, lack)(V(x, 0.07, z), V(x, 0.6, z));
    mesh(piano, new THREE.CylinderGeometry(0.04, 0.04, 0.03, 16).rotateZ(Math.PI / 2), brass, x, 0.04, z);
  }
  link(piano, 0.014, 0.014, lack)(V(0, 0.6, -0.2), V(0, 0.1, -0.12));
  for (const x of [-0.05, 0.05]) mesh(piano, new RoundedBoxGeometry(0.03, 0.012, 0.12, 2, 0.004), brass, x, 0.09, -0.06);
  // the keys
  mesh(piano, new RoundedBoxGeometry(1.4, 0.07, 0.24, 3, 0.015), lack, 0, 0.635, 0.1);
  for (const s of [-1, 1]) mesh(piano, new RoundedBoxGeometry(0.075, 0.17, 0.24, 3, 0.02), lack, s * 0.662, 0.72, 0.1);
  mesh(piano, new THREE.BoxGeometry(1.24, 0.02, 0.16), mat(0xf4f0e4, 0.3), 0, 0.68, 0.115);
  const sharps = new THREE.InstancedMesh(new THREE.BoxGeometry(0.013, 0.018, 0.095), mat(0x0c0c0c, 0.4), 36);
  const o = new THREE.Object3D();
  for (let i = 0; i < 36; i++) {
    o.position.set(-0.6 + 0.0239 * [0, 1, 3, 4, 5].map((q) => q + 7 * Math.floor(i / 5))[i % 5] + 0.012, 0.698, 0.08);
    o.updateMatrix();
    sharps.setMatrixAt(i, o.matrix);
  }
  piano.add(sharps);
  const paper = new THREE.MeshStandardMaterial({ roughness: 0.95, side: THREE.DoubleSide, map: canvas(256, 340, (c) => {
    c.fillStyle = '#f4f0e2';
    c.fillRect(0, 0, 256, 340);
    c.fillStyle = '#2b2925';
    for (let y = 0; y < 6; y++) {
      for (let i = 0; i < 5; i++) c.fillRect(20, 30 + y * 50 + i * 6, 216, 1.5);
      for (let i = 0; i < 9; i++) {
        const h = 28 + y * 50 + ((i * 7 + y * 5) % 6) * 4;
        c.beginPath();
        c.ellipse(34 + i * 23, h, 5, 3.6, -0.3, 0, 7);
        c.fill();
        c.fillRect(38 + i * 23, h - 20, 1.5, 20);
      }
    }
  }) });
  mesh(piano, new RoundedBoxGeometry(0.66, 0.24, 0.015, 2, 0.006), lack, 0, 1, -0.13).rotation.x = -0.25;
  const pages = [-1, 1].map((s) => mesh(piano, new THREE.PlaneGeometry(0.22, 0.3), paper, s * 0.115, 1.03, -0.115));
  // --- the bench and the one who plays
  mesh(piano, new RoundedBoxGeometry(0.62, 0.09, 0.32, 4, 0.03), mat(0x5a1c1c, 0.6), 0, 0.45, 0.6);
  for (const x of [-0.26, 0.26]) for (const z of [0.48, 0.72]) link(piano, 0.018, 0.022, lack)(V(x, 0, z), V(x, 0.42, z));
  const [coat, white, skin] = [mat(0x15161a, 0.85), mat(0xf4f1e8, 0.8), mat(0x9a6a4a, 0.75)];
  for (const s of [-1, 1]) {
    const [hip, foot] = [V(s * 0.1, 0.57, 0.58), V(s * 0.09, 0.1, 0.06)];
    const knee = joint(hip, foot, 0.43, 0.42, V(0, 1, -0.6));
    link(piano, 0.085, 0.062, coat)(hip, knee);
    link(piano, 0.058, 0.045, coat)(knee, foot);
    mesh(piano, new RoundedBoxGeometry(0.085, 0.07, 0.24, 4, 0.03), lack, foot.x, 0.05, 0);
  }
  const body = new THREE.Group();
  body.position.set(0, 0.55, 0.6);
  piano.add(body);
  link(body, 0.15, 0.17, coat)(V(0, 0.04, 0), V(0, 0.5, -0.03));
  link(body, 0.078, 0.078, coat)(V(-0.15, 0.54, -0.03), V(0.15, 0.54, -0.03));
  mesh(body, new THREE.SphereGeometry(0.12, 18, 14), white, 0, 0.42, -0.1).scale.set(0.75, 1.3, 0.8);
  for (const s of [-1, 1]) mesh(body, new THREE.ConeGeometry(0.036, 0.075, 12).rotateZ(s * Math.PI / 2), white, s * 0.035, 0.6, -0.125);
  const head = face(body, skin, 0);
  head.position.set(0, 0.62, -0.04);
  // wild white hair, which the wind lifts
  const hair = new THREE.Group();
  head.add(hair);
  const locks = Array.from({ length: 26 }, (_, i) => {
    const a = Math.PI * (0.02 + (0.96 * (i % 13)) / 12);
    const from = V(0.1 * Math.cos(a), 0.2 + 0.09 * Math.sin(a) - (i > 12 ? 0.02 : 0), i > 12 ? 0.075 : 0.01);
    return { from, a, draw: link(hair, 0.034, 0.012, mat(0xe9e6de, 0.98)) };
  });
  const tails = [-1, 1].map((s) => [0, 1, 2].map((i) => link(piano, 0.06 - i * 0.008, 0.052 - i * 0.008, coat)));
  const upper = [-1, 1].map(() => link(piano, 0.062, 0.052, coat));
  const lower = [-1, 1].map(() => link(piano, 0.052, 0.042, coat));
  const cuffs = [-1, 1].map(() => mesh(piano, new THREE.SphereGeometry(0.043, 14, 10), white));
  const hands = [-1, 1].map(() => mesh(piano, new RoundedBoxGeometry(0.085, 0.04, 0.13, 4, 0.018), skin));
  const sheets = trail(g, spec, new THREE.PlaneGeometry(0.21, 0.29), paper, { rate: 1.6, life: 2.6, rise: 0.25, drag: 0.5, spin: 5, put: (i) => V(0.3 * (dice(i) - 0.5), bed + 1.35, 2.2), grow: () => 1 });
  g.userData.act = (t) => {
    drive(t, 0);
    const beat = t * ((2 * Math.PI) / 1.1); // as in the sound: two beats in 1.1 s
    const nod = smooth(0, 1, spec.nod(t));
    body.rotation.set(-0.12 - 0.09 * Math.sin(beat), 0, 0.1 * Math.sin(beat / 2));
    head.rotation.set(-0.12 * (1 - nod) + 0.3 * nod * Math.sin(t * 8) - 0.1 * Math.sin(beat), -1.45 * nod, 0);
    locks.forEach(({ from, a, draw }, i) => draw(from, from.clone().add(V(0.09 * Math.cos(a) + 0.015 * Math.sin(t * 17 + i), 0.05 * Math.sin(a) + 0.03 * Math.sin(t * 21 + i * 1.7), 0.12 + 0.03 * dice(i)))));
    [-1, 1].forEach((s, i) => {
      const shoulder = V(s * 0.17, 0.53, -0.03).applyEuler(body.rotation).add(body.position);
      // the hands run over the keys and come down hard
      const x = s * 0.27 + 0.16 * Math.sin(beat / 2 + i * 1.9) + 0.05 * Math.sin(beat * 2 + i);
      const lift = Math.max(0, Math.sin(beat * 2 + i * Math.PI)) ** 2;
      const hand = V(x, 0.725 + 0.1 * lift, 0.14);
      const wrist = hand.clone().add(V(0, 0.015, 0.09));
      const elbow = joint(shoulder, wrist, 0.3, 0.28, V(s * 0.7, -0.7, 0.4));
      upper[i](shoulder, elbow);
      lower[i](elbow, wrist);
      cuffs[i].position.copy(wrist);
      hands[i].position.copy(hand);
      hands[i].rotation.x = 0.35 * lift - 0.1;
      let from = V(s * 0.09, 0.56, 0.72);
      tails[i].forEach((part, n) => {
        const to = from.clone().add(V(0.02 * Math.sin(t * 13 + n + i), 0.02 + 0.05 * Math.sin(t * 15 - n * 1.3 + i * 2), 0.16));
        part(from, to);
        from = to;
      });
      pages[i].rotation.set(-0.25, -s * (0.12 + 0.1 * Math.abs(Math.sin(t * 16 + i))), 0);
    });
    sheets(t);
  };
  shadowUnder(g, 1.7, 3.1, -2.2);
  return g;
}
