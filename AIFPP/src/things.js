// People, animals and obstacles of the scenes in incidents.js. Every model faces -z, like the cars.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { NOISE, V, canvas, fbm, glow, mat, mesh, rnd, rr } from './kit.js';
import { capsule, smin, solid } from './shapes.js';
import { withScan } from './surface.js';

const store = new Map();
const once = (key, make) => store.get(key) ?? store.set(key, make()).get(key);

/** A limb that swings around its upper end. */
const limb = (parent, geometry, material, x, y, z) => {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  mesh(g, geometry, material);
  parent.add(g);
  return g;
};

export function person(spec) {
  const g = new THREE.Group();
  const [shirt, trousers, skin, hair] = [[0xa8322a, 0x2b3550, 0x8a5a3e, 0x17110d], [0x2f6d8c, 0x3a352e, 0x9a6a4a, 0x1d1510], [0xc8a23a, 0x26282c, 0x7a4e36, 0x120e0b]][Math.floor(rnd() * 3)].map((c) => mat(c, 0.85));
  mesh(g, once('torso', () => solid((p) => {
    const q = [Math.abs(p[0]), p[1], p[2] * 1.35];
    let d = capsule(q, [0.05, 0.98, 0], [0.09, 1.36, 0], 0.13, 0.13);
    d = smin(d, capsule(q, [0.05, 1.4, 0], [0.18, 1.41, 0], 0.075, 0.065), 0.08);
    return d;
  }, [-0.32, 0.8, -0.2], [0.32, 1.56, 0.2], 0.02, { ao: 0.06 })), shirt);
  mesh(g, new THREE.CapsuleGeometry(0.05, 0.08, 4, 12), skin, 0, 1.5, 0);
  mesh(g, new THREE.SphereGeometry(0.105, 24, 18), skin, 0, 1.64, -0.01).scale.set(0.9, 1.14, 1);
  mesh(g, new THREE.SphereGeometry(0.112, 24, 18, 0, Math.PI * 2, 0, 1.55), hair, 0, 1.66, 0.012).scale.set(0.95, 1.1, 1.02);
  const upperLeg = once('leg-1', () => new THREE.CapsuleGeometry(0.075, 0.34, 5, 14).translate(0, -0.21, 0));
  const lowerLeg = once('leg-2', () => mergeGeometries([new THREE.CapsuleGeometry(0.055, 0.34, 5, 14).translate(0, -0.2, 0)]));
  const upperArm = once('arm-1', () => new THREE.CapsuleGeometry(0.048, 0.22, 5, 12).translate(0, -0.13, 0));
  const lowerArm = once('arm-2', () => new THREE.CapsuleGeometry(0.036, 0.22, 5, 12).translate(0, -0.13, 0));
  const legs = [-1, 1].map((s) => {
    const hip = limb(g, upperLeg, trousers, s * 0.09, 0.95, 0);
    const knee = limb(hip, lowerLeg, trousers, 0, -0.43, 0);
    mesh(knee, once('shoe', () => new THREE.CapsuleGeometry(0.045, 0.13, 4, 10).rotateX(Math.PI / 2)), mat(0x1a1816, 0.7), 0, -0.44, -0.05);
    return { hip, knee, s };
  });
  const arms = [-1, 1].map((s) => {
    const shoulder = limb(g, upperArm, shirt, s * 0.225, 1.4, 0);
    const elbow = limb(shoulder, lowerArm, skin, 0, -0.27, 0);
    mesh(elbow, new THREE.SphereGeometry(0.045, 12, 10), skin, 0, -0.29, 0);
    return { shoulder, elbow, s };
  });
  g.userData.act = (t) => {
    // the steps follow the way walked; at the end both arms go up
    const way = spec.x(t) * 1;
    const fast = Math.min(1, Math.abs(spec.x(t + 0.04) - spec.x(t - 0.04)) / 0.08 / 3);
    const phase = way * (spec.run ? 2.6 : 3.4);
    for (const { hip, knee, s } of legs) {
      hip.rotation.x = Math.sin(phase + (s > 0 ? Math.PI : 0)) * 0.75 * fast;
      knee.rotation.x = -Math.max(0, Math.cos(phase + (s > 0 ? Math.PI : 0))) * 1.1 * fast;
    }
    for (const { shoulder, elbow, s } of arms) {
      const still = 1 - fast;
      shoulder.rotation.set(Math.sin(phase + (s > 0 ? 0 : Math.PI)) * 0.8 * fast + 0.7 * still, 0, s * (0.1 + 0.55 * still));
      elbow.rotation.x = 0.5 + 0.9 * still;
    }
  };
  return g;
}

export const fur = (color, spots) => {
  const m = mat(color, 0.95, 0, { vertexColors: true });
  m.onBeforeCompile = (s) => {
    s.vertexShader = 'varying vec3 fp;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nfp=position;');
    s.fragmentShader = NOISE + 'varying vec3 fp;\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      diffuseColor.rgb*=.7+.5*n(fp.xy*vec2(60.,20.)+fp.z*25.);
      ${spots ? 'diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.62,.58,.5),smoothstep(.5,.56,fbm(fp.zy*2.3+fp.x*.8+' + spots.toFixed(1) + ')));' : ''}`);
  };
  m.customProgramCacheKey = () => `fur${spots}`;
  return m;
};

export function dog(spec) {
  const g = new THREE.Group();
  const coat = fur(0xb58a58, 0);
  mesh(g, once('dog', () => solid((p) => {
    const q = [Math.abs(p[0]), p[1], p[2]];
    let d = capsule(p, [0, 0.47, -0.2], [0, 0.49, 0.2], 0.13, 0.095);
    d = smin(d, capsule(p, [0, 0.54, -0.28], [0, 0.68, -0.4], 0.085, 0.07), 0.08);
    d = smin(d, capsule(p, [0, 0.71, -0.44], [0, 0.67, -0.6], 0.08, 0.038), 0.05);
    d = smin(d, capsule(q, [0.05, 0.77, -0.41], [0.085, 0.86, -0.38], 0.028, 0.012), 0.02);
    return smin(d, capsule(p, [0, 0.54, 0.27], [0, 0.72, 0.5], 0.03, 0.018), 0.04);
  }, [-0.2, 0.28, -0.7], [0.2, 0.92, 0.58], 0.018, { ao: 0.06 })), coat);
  mesh(g, new THREE.SphereGeometry(0.022, 10, 8), mat(0x0b0908, 0.3), 0, 0.68, -0.635);
  const leg = once('dog-leg', () => solid((p) => smin(capsule(p, [0, 0, 0], [0, -0.2, 0.03], 0.05, 0.028), capsule(p, [0, -0.2, 0.03], [0, -0.43, -0.01], 0.024, 0.02), 0.02), [-0.08, -0.48, -0.08], [0.08, 0.08, 0.1], 0.014));
  const legs = [[-0.07, -0.2, 0], [0.07, -0.2, 0.5], [-0.07, 0.2, 2.8], [0.07, 0.2, 3.3]].map(([x, z, phase]) => ({ hip: limb(g, leg, coat, x, 0.45, z), phase }));
  g.userData.act = (t) => {
    for (const { hip, phase } of legs) hip.rotation.x = 0.85 * Math.sin(t * 17 + phase);
    g.children[0].rotation.x = 0.07 * Math.sin(t * 17 + 1);
  };
  void spec;
  return g;
}

/** The head of a cow; it looks to -z. `nose` can move when the cow chews. */
export function cowHead(coat) {
  const head = new THREE.Group();
  mesh(head, once('cow-head', () => solid((p) => {
    const q = [Math.abs(p[0]), p[1], p[2]];
    let d = capsule(p, [0, 0.04, 0], [0, -0.16, -0.34], 0.15, 0.095);
    d = smin(d, capsule(q, [0.13, 0.08, 0.04], [0.31, 0.06, 0.06], 0.05, 0.03), 0.04);
    return smin(d, capsule(q, [0.09, 0.16, 0.02], [0.2, 0.32, -0.03], 0.03, 0.012), 0.03);
  }, [-0.4, -0.32, -0.5], [0.4, 0.42, 0.22], 0.022, { ao: 0.07 })), coat);
  const nose = mesh(head, new THREE.CapsuleGeometry(0.07, 0.05, 4, 12).rotateZ(Math.PI / 2), mat(0x3a2c28, 0.5), 0, -0.17, -0.39);
  for (const x of [-0.12, 0.12]) mesh(head, new THREE.SphereGeometry(0.025, 10, 8), mat(0x080605, 0.1), x, 0.02, -0.12);
  return { head, nose };
}

export function cow(spec) {
  const g = new THREE.Group();
  const coat = fur([0x2a201a, 0x5a3a24, 0x7a6248][Math.floor(spec.tone * 2.99)], spec.tone < 0.7 ? 3 + spec.tone * 9 : 0);
  mesh(g, once('cow', () => solid((p) => {
    const q = [Math.abs(p[0]) * 1.05, p[1], p[2]];
    let d = capsule(q, [0.07, 1.02, -0.5], [0.09, 1.02, 0.55], 0.33, 0.33);
    d = smin(d, capsule(q, [0.1, 1.24, 0.55], [0.12, 1.2, 0.72], 0.15, 0.13), 0.14);
    d = smin(d, capsule(p, [0, 1.14, -0.68], [0, 1.28, -1.02], 0.23, 0.15), 0.18);
    d = smin(d, capsule(q, [0.12, 0.72, 0.5], [0.05, 0.62, 0.5], 0.1, 0.06), 0.08);
    return smin(d, capsule(p, [0, 1.25, 0.86], [0, 0.6, 0.95], 0.03, 0.02), 0.04);
  }, [-0.55, 0.45, -1.3], [0.55, 1.6, 1.05], 0.035, { ao: 0.14 })), coat);
  const { head } = cowHead(coat);
  head.position.set(0, 1.32, -1.06);
  g.add(head);
  const leg = once('cow-leg', () => solid((p) => smin(capsule(p, [0, 0, 0], [0, -0.42, 0], 0.11, 0.06), capsule(p, [0, -0.42, 0], [0, -0.86, 0], 0.05, 0.055), 0.03), [-0.15, -0.95, -0.15], [0.15, 0.15, 0.15], 0.026));
  const legs = [[-0.2, -0.5, 0], [0.2, -0.5, 3.1], [-0.2, 0.58, 3.1], [0.2, 0.58, 0]].map(([x, z, phase]) => ({ hip: limb(g, leg, coat, x, 0.92, z), phase }));
  g.userData.act = (t) => {
    for (const { hip, phase } of legs) hip.rotation.x = 0.2 * Math.sin(t * 2.2 + phase + spec.tone * 6);
    head.rotation.set(0.1 * Math.sin(t * 0.9 + spec.tone * 9), 0.45 * Math.sin(t * 0.5 + spec.tone * 5), 0);
  };
  return g;
}

export function ball() {
  const g = new THREE.Group();
  mesh(g, new THREE.IcosahedronGeometry(0.115, 4), new THREE.MeshStandardMaterial({ roughness: 0.5, map: once('ball', () => canvas(256, 128, (c) => {
    c.fillStyle = '#f2f0ea';
    c.fillRect(0, 0, 256, 128);
    c.fillStyle = '#141414';
    for (let y = 0; y < 3; y++) for (let x = 0; x < 5; x++) {
      c.beginPath();
      c.arc(x * 51 + (y % 2) * 25 + 12, 22 + y * 42, 11, 0, 7);
      c.fill();
    }
  })) }));
  return g;
}

export function box() {
  const g = new THREE.Group();
  const card = once('card', () => canvas(256, 256, (c) => {
    c.fillStyle = '#a97f4e';
    c.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 900; i++) {
      c.fillStyle = `rgba(${rnd() < 0.5 ? '60,40,20' : '220,180,130'},.07)`;
      c.fillRect(rnd() * 256, rnd() * 256, rr(10, 70), 2);
    }
    c.fillStyle = 'rgba(205,180,130,.85)';
    c.fillRect(108, 0, 40, 256);
    c.strokeStyle = 'rgba(70,45,22,.8)';
    c.lineWidth = 5;
    c.strokeRect(3, 3, 250, 250);
    c.fillStyle = 'rgba(60,30,20,.75)';
    c.font = 'bold 30px Arial';
    c.fillText('FRAGILE', 16, 232);
  }));
  mesh(g, new THREE.BoxGeometry(rr(0.72, 0.9), rr(0.56, 0.68), rr(0.66, 0.82)), mat(0xffffff, 0.95, 0, { map: card }));
  return g;
}
const barkMat = () => once('bark', () => withScan(mat(0x4e3a29, 1), 'rock', { size: 1.1, bumps: 1.4, grain: 0.7 }));
const cutMat = () => once('cut', () => new THREE.MeshStandardMaterial({ roughness: 0.9, map: canvas(128, 128, (c) => {
  c.fillStyle = '#c79a62';
  c.fillRect(0, 0, 128, 128);
  c.strokeStyle = 'rgba(110,70,35,.55)';
  for (let r = 6; r < 64; r += 7) {
    c.beginPath();
    c.ellipse(64, 64, r, r * 0.95, 0.4, 0, 7);
    c.stroke();
  }
}) }));
const logGeometry = (r, long) => new THREE.CylinderGeometry(r, r * 1.1, long, 20).rotateZ(Math.PI / 2);
export function log() {
  const g = new THREE.Group();
  mesh(g, logGeometry(0.22, 3.4), [barkMat(), cutMat(), cutMat()]);
  return g;
}

/** Green twigs with leaves, around the points of a line. */
const leaves = (g, points, size) => {
  const leaf = once('leaf', () => canvas(128, 128, (c) => {
    for (let i = 0; i < 70; i++) {
      c.save();
      c.translate(64 + rr(-46, 46), 64 + rr(-46, 46));
      c.rotate(rnd() * 6.28);
      c.fillStyle = `hsl(${rr(74, 104)},${rr(30, 48)}%,${rr(14, 32)}%)`;
      c.beginPath();
      c.ellipse(0, 0, 9, 4, 0, 0, 7);
      c.fill();
      c.restore();
    }
  }));
  const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ map: leaf, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 1 }), points.length);
  const e = new THREE.Euler();
  const q = new THREE.Quaternion();
  points.forEach((p, i) => im.setMatrixAt(i, new THREE.Matrix4().compose(p, q.setFromEuler(e.set(rnd() * 6, rnd() * 6, rnd() * 6)), V(size, size, size).multiplyScalar(rr(0.7, 1.3)))));
  im.castShadow = im.receiveShadow = true;
  im.computeBoundingSphere();
  g.add(im);
};
const stick = (g, a, b, r0, r1) => {
  const d = V(...b).sub(V(...a));
  const m = mesh(g, new THREE.CylinderGeometry(r1, r0, d.length(), 10), barkMat(), ...V(...a).addScaledVector(d, 0.5).toArray());
  m.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
};
/** A tree that lies across the road: roots on the right, crown on the left. */
export function trunk() {
  const g = new THREE.Group();
  stick(g, [4.4, 0.42, 0.2], [-1.2, 0.5, 0], 0.36, 0.27);
  stick(g, [-1.2, 0.5, 0], [-3.4, 0.62, -0.2], 0.27, 0.12);
  for (const [x, y, z] of [[0.6, 1.7, 0.9], [-0.7, 1.9, -0.6], [-1.6, 1.6, 0.9], [-2.4, 1.6, -0.8], [-2.9, 0.4, 0.9], [-1.9, 0.3, -1.2], [1.7, 1.3, -0.7]]) stick(g, [x * 0.92 + 0.5, 0.5, 0], [x, y, z], 0.07, 0.025);
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * 6.28;
    stick(g, [4.3, 0.45, 0.2], [4.8 + 0.3 * rnd(), 0.5 + Math.cos(a) * 0.85, 0.2 + Math.sin(a) * 0.95], 0.11, 0.03);
  }
  leaves(g, Array.from({ length: 150 }, () => {
    const u = rnd() ** 0.7;
    const a = rnd() * 6.28;
    const r = 0.5 + 0.6 * rnd();
    return V(1.5 - 5 * u, Math.max(0.15, 0.85 + Math.sin(a) * r), Math.cos(a) * r * 1.2);
  }), 0.85);
  return g;
}
export function branch() {
  const g = new THREE.Group();
  stick(g, [1.5, 0.05, 0], [-0.3, 0.16, 0.05], 0.13, 0.09);
  stick(g, [-0.3, 0.16, 0.05], [-1.6, 0.1, -0.2], 0.09, 0.03);
  for (const [x, y, z] of [[0.3, 0.6, 0.5], [-0.6, 0.65, -0.5], [-1.1, 0.4, 0.5]]) stick(g, [x + 0.35, 0.12, 0], [x, y, z], 0.045, 0.015);
  leaves(g, Array.from({ length: 60 }, () => V(rr(-1.7, 0.7), rr(0.1, 0.75), rr(-0.65, 0.65))), 0.5);
  return g;
}

/** A road-works barrier with two lamps. */
export function barrier() {
  const g = new THREE.Group();
  const stripes = once('stripes', () => canvas(512, 64, (c) => {
    c.fillStyle = '#efece2';
    c.fillRect(0, 0, 512, 64);
    c.fillStyle = '#c5231a';
    for (let x = -64; x < 560; x += 96) {
      c.beginPath();
      c.moveTo(x, 64);
      c.lineTo(x + 48, 64);
      c.lineTo(x + 96, 0);
      c.lineTo(x + 48, 0);
      c.fill();
    }
  }));
  const plank = mat(0xffffff, 0.6, 0, { map: stripes, emissive: 0xffffff, emissiveMap: stripes, emissiveIntensity: 0.06 });
  const steel = mat(0x6d6e70, 0.6, 0.6);
  for (const y of [0.62, 1.02]) mesh(g, new THREE.BoxGeometry(3.1, 0.24, 0.05), plank, 0, y, 0);
  for (const x of [-1.25, 1.25]) {
    mesh(g, new THREE.BoxGeometry(0.06, 1.2, 0.06), steel, x, 0.6, 0);
    mesh(g, new THREE.BoxGeometry(0.08, 0.06, 1), steel, x, 0.04, 0);
  }
  const lamps = [-1.25, 1.25].map((x) => mesh(g, new THREE.CylinderGeometry(0.1, 0.1, 0.07, 18).rotateX(Math.PI / 2), glow(0xff8a10, 1), x, 1.3, 0));
  g.userData.act = (t) => lamps.forEach((l, i) => (l.material.emissiveIntensity = (t * 1.6 + i * 0.5) % 1 < 0.5 ? 22 : 0.4));
  return g;
}

/** A mass of snow or mud with blocks, trees and stones in it. */
export function heap(spec) {
  const g = new THREE.Group();
  const snow = spec.mass === 'snow';
  const k = spec.small ? 0.2 : 1;
  const mound = once(`mound-${spec.mass}`, () => {
    const p = mergeVertices(new THREE.IcosahedronGeometry(1, 24).deleteAttribute('uv').deleteAttribute('normal'));
    const a = p.attributes.position;
    for (let i = 0; i < a.count; i++) {
      const [x, y, z] = [a.getX(i), a.getY(i), a.getZ(i)];
      const lump = 0.62 + 0.75 * fbm(x * 2.2 + 5 + y, z * 3.4 + 9) + 0.22 * fbm(x * 9 + y * 5, z * 12);
      a.setXYZ(i, x * lump * 4.4, Math.max(-0.4, y * lump * 3.1), z * lump * 8);
    }
    p.computeVertexNormals();
    return p;
  });
  const paint = mat(snow ? 0xe6edf5 : 0x4a3725, snow ? 0.85 : 0.55);
  mesh(g, mound, snow ? paint : withScan(paint, 'rock', { size: 2.4, grain: 0.6 })).scale.setScalar(k);
  const lump = once('lump', () => new THREE.IcosahedronGeometry(1, 1));
  const n = spec.small ? 14 : 130;
  const im = new THREE.InstancedMesh(lump, mat(snow ? 0xdfe7f1 : 0x5a4836, 0.95), n);
  const e = new THREE.Euler();
  const q = new THREE.Quaternion();
  for (let i = 0; i < n; i++) {
    const a = rnd() * 6.28;
    const r = rr(0.75, 1.12);
    const s = rr(0.12, 0.62) * (spec.small ? 0.5 : 1);
    im.setMatrixAt(i, new THREE.Matrix4().compose(V(Math.cos(a) * r * 4.2 * k, rnd() * 2 * k * (1.15 - r) * 2.4 + s * 0.3, Math.sin(a) * r * 7.6 * k), q.setFromEuler(e.set(rnd() * 6, rnd() * 6, rnd() * 6)), V(s, s * rr(0.6, 1), s)));
  }
  im.castShadow = im.receiveShadow = true;
  im.computeBoundingSphere();
  g.add(im);
  if (!spec.small) for (const [x, z, a] of [[1.5, -3, 0.9], [2.4, 2.5, -0.7]]) stick(g, [x, 1.2, z], [x + 2.6 * Math.cos(a), 2.4, z + 3 * Math.sin(a)], 0.17, 0.08);
  return g;
}

/** What lies on an open truck instead of the closed box. */
export function load(g, kind) {
  const wood = mat(0x6d5236, 0.95);
  const steel = mat(0x55575a, 0.5, 0.7);
  mesh(g, new THREE.BoxGeometry(2.5, 0.12, 8.6), wood, 0, 1.12, -4.3);
  mesh(g, new THREE.BoxGeometry(2.5, 2.2, 0.1), steel, 0, 2.2, -8.55);
  for (const x of [-1.22, 1.22]) for (let z = -0.6; z > -8.6; z -= 1.95) mesh(g, new THREE.BoxGeometry(0.08, 1.9, 0.08), steel, x, 2.1, z);
  if (kind === 'logs') {
    const one = new THREE.CylinderGeometry(0.25, 0.27, 7.8, 18).rotateX(Math.PI / 2);
    for (let row = 0; row < 4; row++) for (let i = 0; i < 4 - (row > 2 ? 1 : 0); i++) mesh(g, one, [barkMat(), cutMat(), cutMat()], -0.82 + i * 0.55 + (row % 2) * 0.12, 1.44 + row * 0.46, -4.25 + rr(-0.15, 0.15)).rotation.z = rnd() * 6;
    return;
  }
  for (let z = -0.55; z > -8; z -= 0.86) for (let x = -0.82; x < 1; x += 0.82) for (let y = 0; y < 3; y++) {
    if (z > -1 && (y > 1 || x > 0.5)) continue;
    const b = box();
    b.position.set(x + rr(-0.03, 0.03), 1.5 + y * 0.66, z);
    b.rotation.y = rr(-0.06, 0.06);
    g.add(b);
  }
}
