// The vintage bike as the rider sees it. The eye is at 0,0,0; metres.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { V, canvas, glow, mat, mesh, rnd, rr } from './kit.js';
import { box, capsule, smax, smin, solid } from './shapes.js';
import { withScan } from './surface.js';

const angleOf = (v) => ((-225 + (v / 160) * 270) * Math.PI) / 180;

export function buildBike(env) {
  const scene = new THREE.Scene();
  scene.environment = env;
  const B = new THREE.Group();
  B.position.z = -0.1;
  scene.add(B);
  // everything that turns with the handlebar hangs on `turning`; the axis is the steering head
  const axis = V(0, -0.45, -0.68);
  const turning = new THREE.Group();
  turning.position.copy(axis);
  turning.rotation.order = 'YXZ';
  B.add(turning);
  const H = new THREE.Group();
  H.position.copy(axis).negate();
  turning.add(H);
  let part = B;
  const add = (g, m, x = 0, y = 0, z = 0, p = part) => mesh(p, g, m, x, y, z);
  const chrome = mat(0xe9e4dc, 0.1, 1);
  const black = mat(0x131313, 0.5, 0.2);
  const rubber = mat(0x171717, 0.88);
  const paint = mat(0x123427, 0.22, 0.2, { clearcoat: 1, clearcoatRoughness: 0.05 });
  const gold = mat(0xd0a24c, 0.35, 0.8);
  const tube = (pts, r, m, seg = 60) => add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => V(...p))), seg, r, 18), m);

  // tank
  const shape = (t) => [0.15 * Math.sin(Math.PI * Math.min(1, 0.1 + t * 0.8)) ** 0.5, 0.125 * Math.sin(Math.PI * Math.min(1, 0.1 + t * 0.78)) ** 0.55];
  const onTank = (t, a, lift = 0) => {
    const [w, h] = shape(t);
    const c = Math.cos(a);
    const s = Math.sin(a);
    return [(w + lift) * Math.sign(c) * Math.abs(c) ** 0.78, -0.62 + (h + lift) * Math.sign(s) * Math.abs(s) ** 0.78, -0.5 + t * 0.52];
  };
  {
    const p = [];
    const index = [];
    for (let i = 0; i <= 80; i++)
      for (let k = 0; k <= 64; k++) {
        p.push(...onTank(i / 80, (k / 64) * Math.PI * 2));
        if (i && k) {
          const q = 65 * i + k;
          index.push(q - 66, q - 1, q - 65, q - 65, q - 1, q);
        }
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    const two = paint.clone();
    two.side = THREE.DoubleSide;
    add(g, two);
    for (const [a, r] of [[0.62, 0.0016], [0.55, 0.0008]]) for (const s of [0, 1]) tube(Array.from({ length: 24 }, (_, i) => onTank(0.02 + (i / 23) * 0.9, s ? Math.PI - a : a, 0.0006)), r, gold, 90);
    add(new THREE.CylinderGeometry(0.034, 0.038, 0.018, 48), chrome, 0, -0.492, -0.35);
    add(new THREE.TorusGeometry(0.036, 0.005, 12, 48).rotateX(Math.PI / 2), chrome, 0, -0.484, -0.35);
    add(new THREE.CylinderGeometry(0.007, 0.007, 0.005, 24), black, 0, -0.482, -0.35);
  }

  part = H;
  // headlamp casing that carries the meter, forks and yoke
  add(solid((p) => {
    let d = capsule(p, [0, -0.5, -0.86], [0, -0.51, -0.74], 0.103, 0.08);
    d = smin(d, capsule([Math.abs(p[0]), p[1], p[2]], [0.06, -0.47, -0.71], [0.108, -0.5, -0.71], 0.04, 0.036), 0.05);
    return smin(d, box(p, [0, -0.45, -0.68], [0.12, 0.02, 0.05], 0.018), 0.05);
  }, [-0.2, -0.68, -1.02], [0.2, -0.33, -0.55], 0.006, { ao: 0.03 }), paint.clone()).material.vertexColors = true;
  add(new THREE.TorusGeometry(0.108, 0.011, 16, 64), chrome, 0, -0.502, -0.905);
  for (const x of [-0.108, 0.108]) {
    add(new THREE.CylinderGeometry(0.021, 0.021, 0.7, 28), chrome, x, -0.85, -0.72);
    add(new THREE.CylinderGeometry(0.03, 0.03, 0.25, 28), paint, x, -0.64, -0.72);
    add(new THREE.CylinderGeometry(0.0165, 0.018, 0.016, 6), chrome, x, -0.425, -0.69);
  }
  add(new RoundedBoxGeometry(0.075, 0.04, 0.06, 4, 0.012), chrome, 0, -0.43, -0.655);
  part = B;
  // engine top and frame, seen in the gap in front of the tank
  for (let i = 0; i < 9; i++) add(new RoundedBoxGeometry(0.2 - Math.abs(i - 4) * 0.006, 0.006, 0.19, 2, 0.002), mat(0x77756f, 0.45, 0.8), 0, -0.79 - i * 0.016, -0.42);
  // front mudguard, a long way down
  add(new THREE.TorusGeometry(0.33, 0.075, 14, 40, 2.2).rotateY(Math.PI / 2).rotateX(0.5), paint, 0, -1.2, -0.92).scale.set(0.8, 1, 1);

  part = H;
  // meter
  const face = canvas(1024, 1024, (g) => {
    g.translate(512, 512);
    const q = g.createRadialGradient(0, -60, 60, 0, 0, 512);
    q.addColorStop(0, '#f4ecd6');
    q.addColorStop(1, '#d9cba6');
    g.fillStyle = q;
    g.beginPath();
    g.arc(0, 0, 512, 0, 7);
    g.fill();
    g.strokeStyle = g.fillStyle = '#1d1a16';
    g.lineWidth = 8;
    g.beginPath();
    g.arc(0, 0, 468, 0, 7);
    g.stroke();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = 'bold 82px Georgia';
    for (let v = 0; v <= 160; v += 5) {
      const a = angleOf(v);
      const big = v % 20 === 0;
      g.lineWidth = big ? 15 : 6;
      g.beginPath();
      g.moveTo(Math.cos(a) * 455, Math.sin(a) * 455);
      g.lineTo(Math.cos(a) * (big ? 385 : 415), Math.sin(a) * (big ? 385 : 415));
      g.stroke();
      if (big) g.fillText(v, Math.cos(a) * 308, Math.sin(a) * 308);
    }
    g.font = 'italic 50px Georgia';
    g.fillText('km/h', 0, -130);
    g.fillStyle = '#141d19';
    g.beginPath();
    g.roundRect(-170, 150, 340, 190, 20);
    g.fill();
    g.fillStyle = '#ffb65c';
    g.font = 'bold 50px Consolas';
    g.fillText('014 382', 0, 197);
    g.font = 'bold 54px Consolas';
    g.fillText('E', -138, 284);
    g.fillText('F', 138, 284);
    for (let i = 0; i < 6; i++) {
      g.globalAlpha = i < 2 ? 1 : 0.17;
      g.fillRect(-104 + i * 35, 256, 28, 52);
    }
    g.globalAlpha = 1;
  });
  const D = new THREE.Group();
  D.position.set(0, -0.342, -0.762);
  D.rotation.x = 0.7;
  D.scale.setScalar(1.3);
  H.add(D);
  add(new THREE.CylinderGeometry(0.076, 0.066, 0.06, 72), black, 0, -0.031, 0, D);
  add(new THREE.CircleGeometry(0.069, 72).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: face, roughness: 0.7, emissive: 0xffffff, emissiveMap: face, emissiveIntensity: 0.16 }), 0, 0.001, 0, D);
  add(new THREE.TorusGeometry(0.0725, 0.0065, 20, 90).rotateX(Math.PI / 2), chrome, 0, 0.004, 0, D);
  // the petrol sign: it takes the place of the small display when the tank is nearly empty
  const sign = canvas(680, 380, (g) => {
    g.fillStyle = '#1a0d04';
    g.fillRect(0, 0, 680, 380);
    g.fillStyle = g.strokeStyle = '#ffa21f';
    g.fillRect(92, 70, 128, 236);
    g.fillRect(70, 300, 172, 26);
    g.fillStyle = '#1a0d04';
    g.fillRect(114, 94, 84, 70);
    g.lineWidth = 16;
    g.lineCap = g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(222, 186);
    g.lineTo(252, 186);
    g.lineTo(252, 268);
    g.quadraticCurveTo(272, 296, 290, 268);
    g.lineTo(290, 140);
    g.lineTo(258, 100);
    g.stroke();
    g.fillStyle = '#ffa21f';
    g.font = 'bold 118px Arial';
    g.textAlign = 'center';
    g.fillText('LOW', 474, 188);
    g.font = 'bold 82px Arial';
    g.fillText('E', 372, 304);
    g.lineWidth = 9;
    for (let i = 0; i < 5; i++) g.strokeRect(416 + i * 40, 242, 28, 62);
  });
  const petrol = add(new THREE.PlaneGeometry(0.0464, 0.026).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: sign, toneMapped: true }), 0, 0.0019, 0.033, D);
  petrol.visible = petrol.castShadow = petrol.receiveShadow = false;
  const needle = new THREE.Group();
  needle.position.y = 0.004;
  D.add(needle);
  add(new THREE.BoxGeometry(0.066, 0.001, 0.0024), glow(0xd01c12, 0.55), 0.021, 0, 0, needle);
  add(new THREE.CylinderGeometry(0.0062, 0.0062, 0.004, 24), black, 0, 0, 0, needle);
  const lights = [-1, 1].map((s) => {
    add(new THREE.CylinderGeometry(0.0095, 0.0095, 0.014, 24), chrome, s * 0.092, -0.028, 0.02, D);
    return add(new THREE.SphereGeometry(0.0068, 20, 12), glow(s < 0 ? 0x18e060 : 0xff9a20, 0.05), s * 0.092, -0.021, 0.02, D).material;
  });

  // handlebar
  tube([[-0.43, -0.4, -0.47], [-0.31, -0.385, -0.53], [-0.2, -0.4, -0.61], [-0.1, -0.42, -0.652], [0, -0.422, -0.655], [0.1, -0.42, -0.652], [0.2, -0.4, -0.61], [0.31, -0.385, -0.53], [0.43, -0.4, -0.47]], 0.0125, chrome, 120);

  const leather = canvas(512, 512, (g) => {
    g.fillStyle = '#8a8078';
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 9000; i++) {
      g.fillStyle = `rgba(${rnd() < 0.5 ? '30,24,20' : '200,185,170'},${rr(0.03, 0.14)})`;
      g.beginPath();
      g.ellipse(rnd() * 512, rnd() * 512, rr(1, 5), rr(1, 3), rnd() * 3, 0, 7);
      g.fill();
    }
  });
  leather.wrapS = leather.wrapT = THREE.RepeatWrapping;
  const glove = withScan(mat(0x4a2f20, 0.55, 0, { vertexColors: true }), 'leather', { size: 0.22, grain: 0.75, bumps: 1.2 });
  const pad = withScan(mat(0x2a1c14, 0.45, 0, { vertexColors: true }), 'leather', { size: 0.15 });
  const jacket = withScan(mat(0x2b2a29, 0.5, 0, { vertexColors: true }), 'leather', { size: 0.4, bumps: 1.3 });
  const jeans = mat(0x343a45, 0.95, 0, { bumpMap: leather, bumpScale: 0.5, vertexColors: true });

  const hands = [];
  for (const s of [-1, 1]) {
    part = H;
    const a = V(s * 0.43, -0.4, -0.47);
    const b = V(s * 0.3, -0.386, -0.535);
    const along = b.clone().sub(a).normalize();
    const G = new THREE.Group();
    G.position.copy(a.clone().lerp(b, 0.36));
    G.quaternion.setFromUnitVectors(V(-s, 0, 0), along);
    G.updateMatrix();
    H.add(G);
    // the hand turns around the grip, the lever around its bolt
    const joint = (at) => {
      const j = new THREE.Group();
      j.position.copy(at);
      H.add(j);
      const inner = new THREE.Group();
      inner.position.copy(at).negate();
      j.add(inner);
      return [j, inner];
    };
    const [wristJoint, K] = joint(G.position);
    const [leverJoint, L] = joint(V(s * 0.29, -0.39, -0.565));
    add(new THREE.CylinderGeometry(0.0185, 0.0185, 0.145, 28).rotateZ(Math.PI / 2), rubber, 0, 0, 0, G);
    add(new THREE.CylinderGeometry(0.023, 0.023, 0.012, 28).rotateZ(Math.PI / 2), chrome, s * 0.078, 0, 0, G);
    add(new RoundedBoxGeometry(0.04, 0.04, 0.046, 4, 0.01), black, -s * 0.105, 0, 0, G);
    add(new THREE.CylinderGeometry(0.006, 0.006, 0.01, 16).rotateX(1.2), s > 0 ? glow(0xb01810, 0.4) : chrome, -s * 0.105, 0.018, 0.018, G);

    part = K;
    // one smooth glove: palm, four fingers round the grip, thumb underneath, wrist and cuff
    const P = (x, y, z) => V(s * x, y, z).applyMatrix4(G.matrix).toArray();
    const wrist = P(0.004, 0.016, 0.088);
    const cuff = [s * 0.405, -0.425, -0.335];
    const elbow = [s * 0.45, -0.58, -0.08];
    const bones = [];
    const fingers = [0.04, 0.0145, -0.011, -0.0355].map((x, i) => {
      const long = [0.9, 1, 1.04, 0.98][i];
      const j = [P(x * 0.95, 0.034, 0.014), P(x, 0.0365, -0.021), P(x, 0.014, -0.0435 * long), P(x, -0.013, -0.04 * long), P(x, -0.026, -0.018)];
      const r = [0.0142, 0.0128, 0.0119, 0.011, 0.0098].map((q) => q * (i === 0 ? 0.9 : 1));
      bones.push([P(x * 0.55, 0.017, 0.074), j[0], 0.0165, 0.0155]);
      return j.slice(1).map((q, k) => [j[k], q, r[k], r[k + 1]]);
    });
    bones.push([P(-0.01, 0.006, 0.07), P(-0.05, 0.002, 0.042), 0.018, 0.0165], [P(-0.05, 0.002, 0.042), P(-0.066, -0.012, 0.018), 0.0155, 0.0135], [P(-0.066, -0.012, 0.018), P(-0.062, -0.024, -0.004), 0.0132, 0.0112]);
    bones.push([P(0.012, 0.012, 0.06), P(0.02, 0.006, 0.04), 0.024, 0.02]);
    const hand = (p) => {
      let d = capsule(p, wrist, cuff, 0.0285, 0.036);
      for (const q of bones) d = smin(d, capsule(p, ...q), 0.014);
      let f = 9;
      for (const finger of fingers) {
        let one = 9;
        for (const q of finger) one = smin(one, capsule(p, ...q), 0.004);
        f = smin(f, one, 0.0035);
      }
      return smin(d, f, 0.009);
    };
    const lo = [Math.min(s * 0.29, s * 0.47), -0.47, -0.6];
    const hi = [Math.max(s * 0.29, s * 0.47), -0.32, -0.31];
    add(solid(hand, lo, hi, 0.0028, { ao: 0.016, uv: 9 }), glove);
    // knuckle guards and the strap on the wrist
    const knuckles = [0.04, 0.0145, -0.011, -0.0355].map((x) => [P(x, 0.0425, 0.012), P(x, 0.0455, -0.012), 0.0105, 0.0095]);
    add(solid((p) => smax(Math.min(...knuckles.map((q) => capsule(p, ...q))), -hand(p) + 0.0002, 0.001), lo, hi, 0.0028, { ao: 0.01, uv: 9 }), pad);
    const w0 = V(...wrist);
    const dir = V(...cuff).sub(w0).normalize();
    const strap = add(new THREE.TorusGeometry(0.0315, 0.0052, 10, 40), pad.clone(), ...w0.clone().addScaledVector(dir, 0.026).toArray());
    strap.material.vertexColors = false;
    strap.quaternion.setFromUnitVectors(V(0, 0, 1), dir);
    // jacket sleeve with folds
    const c0 = V(...cuff);
    const run = V(...elbow).sub(c0);
    add(solid((p) => {
      const k = ((p[0] - c0.x) * run.x + (p[1] - c0.y) * run.y + (p[2] - c0.z) * run.z) / run.lengthSq();
      const start = [c0.x - run.x * 0.1, c0.y - run.y * 0.1, c0.z - run.z * 0.1];
      const fold = 0.0035 * Math.sin(k * 24 + p[0] * 60) + 0.002 * Math.sin(k * 47 - p[1] * 70);
      return smin(capsule(p, start, elbow, 0.045, 0.062) + fold, capsule(p, start, [start[0] + run.x * 0.04, start[1] + run.y * 0.04, start[2] + run.z * 0.04], 0.049), 0.006);
    }, [Math.min(s * 0.32, s * 0.54), -0.67, -0.44], [Math.max(s * 0.32, s * 0.54), -0.35, -0.02], 0.007, { ao: 0.02, uv: 7 }), jacket);

    // two fingers that reach over to the lever when the rider brakes
    const reach = [0.0145, -0.011].map((x) => [[P(x, 0.034, 0.012), P(x, 0.034, -0.032), 0.0132, 0.0122], [P(x, 0.034, -0.032), P(x, 0.012, -0.066), 0.0122, 0.0112], [P(x, 0.012, -0.066), P(x, -0.012, -0.066), 0.0112, 0.0098]]);
    const pull = add(solid((p) => Math.min(...reach.map((q) => q.reduce((d, o) => smin(d, capsule(p, ...o), 0.004), 9))), lo, hi, 0.0028, { ao: 0.012, uv: 9 }), glove);
    pull.visible = false;
    hands.push({ s, hand: wristJoint, lever: leverJoint, along, pull });

    // levers, cables and mirrors
    part = L;
    tube([[s * 0.29, -0.39, -0.565], [s * 0.34, -0.398, -0.585], [s * 0.425, -0.408, -0.553]], 0.0056, chrome);
    add(new THREE.SphereGeometry(0.009, 20, 14), chrome, s * 0.427, -0.408, -0.552);
    part = H;
    tube([[s * 0.28, -0.392, -0.57], [s * 0.21, -0.36, -0.68], [s * 0.14, -0.41, -0.78], [s * 0.1, -0.54, -0.76], [s * 0.05, -0.7, -0.62]], 0.0044, rubber);
    tube([[s * 0.285, -0.398, -0.565], [s * 0.2, -0.385, -0.665], [s * 0.1, -0.44, -0.72]], 0.0038, rubber);
    tube([[s * 0.262, -0.375, -0.56], [s * 0.285, -0.27, -0.575], [s * 0.315, -0.185, -0.585]], 0.0052, chrome);

    // legs on both sides of the tank
    part = B;
    add(solid((p) => {
      const fold = 0.004 * Math.sin(p[2] * 70 + p[0] * 40) * smax(0, p[2] + 0.5, 0.1);
      return smin(capsule(p, [s * 0.17, -0.77, 0.12], [s * 0.255, -0.7, -0.27], 0.095, 0.074) + fold, capsule(p, [s * 0.255, -0.71, -0.27], [s * 0.27, -1.15, -0.14], 0.07, 0.06), 0.05);
    }, [Math.min(s * 0.02, s * 0.4), -1.2, -0.4], [Math.max(s * 0.02, s * 0.4), -0.55, 0.05], 0.012, { ao: 0.05, uv: 5 }), jeans);
  }

  // mirrors show the real road behind
  const mirrorTarget = new THREE.WebGLRenderTarget(960, 480, { type: THREE.HalfFloatType, samples: 4 });
  for (const s of [-1, 1]) {
    const m = new THREE.Group();
    m.position.set(s * 0.325, -0.14, -0.585);
    m.rotation.set(0.02, -s * 0.24, 0);
    H.add(m);
    add(new THREE.SphereGeometry(0.057, 40, 24), chrome, 0, 0, -0.022, m).scale.set(1, 1, 0.42);
    add(new THREE.TorusGeometry(0.0545, 0.0045, 14, 60), chrome, 0, 0, 0.004, m);
    const g = new THREE.CircleGeometry(0.053, 60);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 - (uv.getX(i) - 0.5) * 0.5 + s * -0.17, uv.getY(i));
    add(g, new THREE.MeshBasicMaterial({ map: mirrorTarget.texture, color: 0xd0d0d0 }), 0, 0, 0.006, m).castShadow = false;
  }

  const sun = new THREE.DirectionalLight(0xffb070, 3.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -1.1, right: 1.1, top: 1.1, bottom: -1.1, near: 1, far: 20 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.004;
  scene.add(sun, sun.target);
  const lamp = new THREE.PointLight(0xff9038, 0, 30, 1.2);
  scene.add(lamp);
  return { scene, group: B, needle, lights, sun, lamp, mirrorTarget, angleOf, petrol, handle(turn, brake, shake) {
    // turn: bars to the left (+) or right (-). brake: 0 to 1. shake: small quick movements of the hands
    turning.rotation.y = turn;
    turning.rotation.z = turn * 0.12;
    for (const { s, hand, lever, along, pull } of hands) {
      hand.quaternion.setFromAxisAngle(along, s * (brake * 0.2 + shake * 0.05));
      lever.rotation.y = -s * brake * 0.16;
      pull.visible = brake > 0.12;
    }
  } };
}
