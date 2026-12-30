// The vintage bike as the rider sees it. The eye is at 0,0,0; metres.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { V, canvas, fbm, glow, mat, mesh, rnd, rr, smooth } from './kit.js';
import { box, capsule, smax, smin, solid } from './shapes.js';
import { withScan } from './surface.js';
import { withBeads } from './water.js';

const angleOf = (v) => ((-225 + (v / 160) * 270) * Math.PI) / 180;

/** How far the wrist bends back when the open hand greets. */
const BEND = 0.7;
/** Folds of the sleeve: place along the arm (0 cuff, 1 elbow), side it is on, slant, width, depth (+ in, - out), how far it goes round. */
const FOLDS = [
  [0.05, 0.4, 0.03, 0.028, 0.0052, 0.5], [0.105, -1.3, -0.04, 0.034, 0.0045, 0.2], [0.16, 1.7, 0.05, 0.03, 0.0042, 0.1], [0.14, 0.2, -0.05, 0.045, -0.0032, 0.3],
  [0.27, -0.5, 0.09, 0.03, 0.0036, -0.1], [0.36, 1.2, -0.1, 0.05, 0.0034, 0], [0.45, -1.6, 0.08, 0.05, -0.0035, 0.1],
  [0.56, 0.3, 0.12, 0.036, 0.0048, 0.1], [0.64, -0.9, -0.09, 0.03, 0.0056, 0.2], [0.69, 1.5, 0.1, 0.04, 0.0062, 0.3], [0.76, 0, -0.07, 0.03, 0.0066, 0.4], [0.83, -1.2, 0.08, 0.034, 0.0068, 0.4], [0.9, 0.7, 0.05, 0.03, 0.007, 0.5],
];
/** Creases of the jeans: place along the leg, slant, width, depth, side (1 outside, -1 inside). */
const CREASES = [[-0.3, 0.03, 0.007, 0.004, -1], [-0.262, 0.05, 0.009, 0.0055, -1], [-0.215, 0.05, 0.009, 0.006, -1], [-0.232, -0.03, 0.008, 0.004, 1], [-0.17, -0.05, 0.01, 0.0055, 1], [-0.155, 0.06, 0.01, 0.0065, -1], [-0.1, -0.05, 0.012, 0.007, 1], [-0.085, 0.05, 0.01, 0.0065, -1], [-0.03, 0.02, 0.013, 0.007, 1]];

/** Paint that was polished for many years: hairlines, small chips, duller where the knees and the jacket rub. Always the same. */
function wornPaint() {
  let n = 41;
  const next = () => (n = (n * 48271) % 2147483647) / 2147483647; // own numbers, so that the traffic stays as it is
  // across the picture: along the tank. In the picture the top of the tank is at 3/4 of the height
  const lines = Array.from({ length: 460 }, () => [next() * 2048, 1024 + next() * 1024, 12 + 150 * next() ** 3, (next() - 0.5) * 1.1 + (next() < 0.3 ? 1.5 : 0), (next() - 0.5) * 24, next() ** 3]);
  const chips = Array.from({ length: 60 }, () => [2048 * next() ** 1.8 * 0.9, 1060 + next() * 940, 1.2 + 3 * next() ** 3]);
  const scratch = (g, style) => lines.forEach(([x, y, long, turn, bow, strong]) => {
    const [dx, dy] = [Math.cos(turn) * long, Math.sin(turn) * long];
    g.strokeStyle = style(strong);
    g.lineWidth = 0.9 + strong * 1.2;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + dx / 2, y + dy / 2 + bow, x + dx, y + dy);
    g.stroke();
  });
  const spots = (g, style, grow) => chips.forEach(([x, y, r]) => {
    g.fillStyle = style;
    g.beginPath();
    g.ellipse(x, y, r * grow, r * grow * 1.3, x, 0, 7);
    g.fill();
  });
  const clouds = (g, w, h, style) => {
    for (let i = 0; i < 128; i++) for (let k = 0; k < 128; k++) {
      g.fillStyle = style(fbm(i * 0.11 + 7, k * 0.11 + 2), k / 128, i / 128);
      g.fillRect((i * w) / 128, (k * h) / 128, w / 128 + 1, h / 128 + 1);
    }
  };
  const map = canvas(2048, 2048, (g, w, h) => {
    clouds(g, w, h, (q) => `rgb(${[0, 1, 2].map((c) => Math.round(255 - 60 * q - c * 4)).join(',')})`);
    scratch(g, (q) => `rgba(255,255,255,${0.1 + 0.4 * q})`);
    spots(g, '#fff', 1.7);
    spots(g, '#5b4a3a', 1);
  });
  // green: roughness. The clear coat is smooth, hairlines and rubbed places are not
  const rough = canvas(2048, 2048, (g, w, h) => {
    clouds(g, w, h, (q, k, i) => {
      const rubbed = smooth(0.5, 0.95, i) * 26 + smooth(0.1, 0.24, Math.abs(k - 0.75)) * 26;
      return `rgb(0,${Math.round(12 + 26 * q + rubbed * (0.4 + q))},0)`;
    });
    scratch(g, (q) => `rgba(0,190,0,${0.16 + 0.5 * q})`);
    spots(g, 'rgb(0,190,0)', 1.5);
  });
  rough.colorSpace = THREE.NoColorSpace;
  return { map, clearcoatRoughnessMap: rough };
}

/** free: the left hand leaves the grip in this ride, so it needs its other shapes. palm: it also wipes the visor with the palm. rain: beads of water. */
export function buildBike(env, { free = false, palm = false, rain = false } = {}) {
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
  const water = { wet: { value: 0 }, creep: { value: 0 } };
  const paint = mat(0x123427, 0.22, 0.2, { clearcoat: 1, clearcoatRoughness: 0.05 });
  const gold = mat(0xd0a24c, 0.35, 0.8);
  const thread = mat(0xb98a4a, 0.8);
  const brass = mat(0xb9a684, 0.32, 1);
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
    // a surface over a part of the tank: from and to along it (0 front, 1 back) and around it (0 right side, a quarter = top)
    const sheet = (t0, t1, a0, a1, n, m, lift) => {
      const p = [];
      const uv = [];
      const index = [];
      for (let i = 0; i <= n; i++)
        for (let k = 0; k <= m; k++) {
          const [t, a] = [t0 + ((t1 - t0) * i) / n, a0 + ((a1 - a0) * k) / m];
          p.push(...onTank(t, a, lift(t, a, i / n, k / m)));
          uv.push(t, a / Math.PI / 2);
          if (i && k) {
            const q = (m + 1) * i + k;
            index.push(q - m - 2, q - 1, q - m - 1, q - m - 1, q - 1, q);
          }
        }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(index);
      g.computeVertexNormals();
      return g;
    };
    // the two halves are pressed together: a flat rib with a fine groove on both sides, from the cap to the back
    const rib = (t, a) => {
      const x = (Math.cos(a) * shape(t)[0]) / (0.25 + 0.75 * smooth(0.37, 0.5, t)); // it begins narrow
      return Math.sin(a) < 0 ? 0 : smooth(0.37, 0.47, t) * (0.0022 * (1 - smooth(0.0035, 0.0055, Math.abs(x))) - 0.0009 * Math.exp(-(((Math.abs(x) - 0.0068) / 0.0012) ** 2)));
    };
    const two = paint.clone();
    two.side = THREE.DoubleSide;
    Object.assign(two, wornPaint());
    two.clearcoatRoughness = 1; // the picture holds the real values
    if (rain) withBeads(two, water, 'vec2((position.x+sign(position.x)*(-.495-position.y)*.8),position.z)');
    add(sheet(0, 1, 0, Math.PI * 2, 70, 480, rib), two);
    // rubber pads for the knees, with ribs
    const pads = rubber.clone();
    pads.side = THREE.DoubleSide;
    pads.roughness = 0.72;
    for (const s of [0, 1]) add(sheet(0.36, 0.93, s ? Math.PI + 0.7 : -0.7, s ? Math.PI - 0.5 : 0.5, 110, 60, (t, a, i, k) => {
      const edge = 1 - Math.max(Math.abs(i * 2 - 1) ** 5 + Math.abs(k * 2 - 1) ** 5, 0);
      const inner = smooth(0.35, 0.5, edge);
      return -0.0015 + 0.0085 * smooth(0, 0.3, edge) - 0.0022 * inner * (0.5 + 0.5 * Math.cos(i * Math.PI * 2 * 15)) ** 3;
    }), pads);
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
  // the lock under the meter, the key, and its leather strap
  add(new THREE.CylinderGeometry(0.0135, 0.0145, 0.016, 36), black, 0, -0.405, -0.65);
  add(new THREE.TorusGeometry(0.0125, 0.0022, 12, 40).rotateX(Math.PI / 2), chrome, 0, -0.397, -0.65);
  const key = new THREE.Group();
  key.position.set(0, -0.397, -0.65);
  H.add(key);
  add(new RoundedBoxGeometry(0.0065, 0.012, 0.0022, 2, 0.0006), chrome, 0, 0.004, 0, key);
  {
    const head = new THREE.Shape().absellipse(0, 0, 0.0115, 0.0095, 0, 7);
    head.holes.push(new THREE.Path().absellipse(0, 0.0045, 0.0028, 0.0024, 0, 7));
    add(new THREE.ExtrudeGeometry(head, { depth: 0.0018, bevelSize: 0.0006, bevelThickness: 0.0006, bevelSegments: 2, curveSegments: 40 }), brass, 0, 0.0185, -0.0009, key);
  }
  const fob = new THREE.Group();
  fob.position.set(0, -0.374, -0.65);
  H.add(fob);
  add(new THREE.TorusGeometry(0.0062, 0.0008, 8, 32).rotateY(0.6), chrome, 0, -0.004, 0.002, fob);
  add(new RoundedBoxGeometry(0.012, 0.036, 0.003, 3, 0.0014), mat(0x6b3a1e, 0.6), 0.003, -0.026, 0.0175, fob).rotation.x = -0.25;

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
      // 160 is smaller and farther out, or the display hides its first number
      if (v === 160) {
        g.font = 'bold 62px Georgia';
        g.fillText(v, 238, 206);
      } else if (big) g.fillText(v, Math.cos(a) * 308, Math.sin(a) * 308);
    }
    g.font = 'italic 50px Georgia';
    g.fillText('km/h', 0, -130);
    g.fillStyle = '#141d19';
    g.beginPath();
    g.roundRect(-170, 150, 340, 190, 20);
    g.fill();
  });
  const D = new THREE.Group();
  D.position.set(0, -0.342, -0.762);
  D.rotation.x = 0.7;
  D.scale.setScalar(1.3);
  H.add(D);
  add(new THREE.CylinderGeometry(0.076, 0.066, 0.06, 72), black, 0, -0.031, 0, D);
  const dial = add(new THREE.CircleGeometry(0.069, 72).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: face, roughness: 0.7, emissive: 0xffffff, emissiveMap: face, emissiveIntensity: 0.16 }), 0, 0.001, 0, D).material;
  if (rain) withBeads(dial, water, 'vec2(uv.x,-uv.y)*.18', 0.012);
  add(new THREE.TorusGeometry(0.0725, 0.0065, 20, 90).rotateX(Math.PI / 2), chrome, 0, 0.004, 0, D);
  // the small display: kilometres with tenths, and the fuel. It is drawn again only when a number changes
  let pen;
  const shown = canvas(680, 380, (g) => (pen = g));
  const display = add(new THREE.PlaneGeometry(0.0464, 0.026).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: shown }), 0, 0.0018, 0.033, D);
  display.castShadow = display.receiveShadow = false;
  if (rain) withBeads(display.material, water, 'vec2(.5+(uv.x-.5)*.336,.261+(uv.y-.5)*.188)*vec2(.18,-.18)', 0.03);
  let last = '';
  const count = (km, fuel) => {
    const tenths = Math.floor(km * 10 + 1e-6);
    const now = `${tenths} ${fuel}`;
    if (now === last) return;
    last = now;
    const g = pen;
    const digits = String(tenths).padStart(7, '0');
    g.fillStyle = '#0f1512';
    g.fillRect(0, 0, 680, 380);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = 'bold 118px Consolas';
    for (let i = 0; i < 7; i++) {
      const x = 76 + i * 86 + (i === 6 ? 12 : 0);
      g.fillStyle = i === 6 ? '#ffb65c' : '#26302b';
      g.fillRect(x - 38, 34, 76, 128);
      g.fillStyle = i === 6 ? '#0f1512' : '#ffb65c';
      g.fillText(digits[i], x, 102);
    }
    g.fillStyle = '#ffb65c';
    g.font = 'bold 104px Consolas';
    g.fillText('E', 66, 280);
    g.fillText('F', 614, 280);
    for (let i = 0; i < 6; i++) {
      g.globalAlpha = i < fuel ? 1 : 0.17;
      g.fillRect(126 + i * 73, 228, 58, 100);
    }
    g.globalAlpha = 1;
    shown.needsUpdate = true;
  };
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
  const jacket = withScan(mat(0x2b2a29, 0.56, 0, { vertexColors: true }), 'leather', { size: 0.4, bumps: 1.3 });
  // denim: slanting threads, a few of them paler. Its own numbers, so that the traffic stays as it is
  const denim = canvas(512, 512, (g) => {
    g.fillStyle = '#c4c8d0';
    g.fillRect(0, 0, 512, 512);
    g.lineWidth = 1.6;
    for (let i = -512; i < 512; i += 4) {
      g.strokeStyle = `rgba(${fbm(i * 0.31, 4) > 0.48 ? '255,255,255' : '40,48,70'},${0.06 + 0.16 * fbm(i * 0.17, 1)})`;
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i + 512, 512);
      g.stroke();
    }
  });
  denim.wrapS = denim.wrapT = THREE.RepeatWrapping;
  denim.repeat.set(5, 5);
  const jeans = mat(0x474b55, 0.95, 0, { map: denim, bumpMap: leather, bumpScale: 0.5, vertexColors: true });

  const cloths = [glove, pad, jacket, jeans].map((m) => ({ m, color: m.color.clone(), roughness: m.roughness }));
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
    /** Where the forearm goes when the hand bends back at the wrist. */
    const cuffAt = (bend, line = 0) => V(...cuff).sub(V(...wrist)).lerp(V(0, 0, 0.115).applyQuaternion(G.quaternion), line).applyAxisAngle(V(1, 0, 0).applyQuaternion(G.quaternion), -bend).add(V(...wrist)).toArray();
    // open: 0 holds the grip, 1 is a flat hand
    const makeHand = (open, bend, line) => {
      const mix = (a, b) => a + (b - a) * open;
      const bones = [];
      const fingers = [0.04, 0.0145, -0.011, -0.0355].map((x, i) => {
        const long = [0.9, 1, 1.04, 0.98][i];
        let j = [P(x * 0.95, 0.034, 0.014), P(x, 0.0365, -0.021), P(x, 0.014, -0.0435 * long), P(x, -0.013, -0.04 * long), P(x, -0.026, -0.018)];
        if (open) {
          // every joint turns from its angle on the grip to nearly straight
          let [y, z, far] = [0.034, 0.014, 0];
          j = [j[0], ...[[0.07, 0.14, 0.035, 0.033], [-0.785, 0.1, 0.032, 0.03], [-1.7, -0.02, 0.0272, 0.024], [-2.6, -0.14, 0.0256, 0.018]].map(([a, b, l, m], n) => {
            const angle = mix(a, b);
            const step = mix(l, m * long);
            y += Math.sin(angle) * step;
            z -= Math.cos(angle) * step;
            if (n) far += step;
            return P(x + (x - 0.002) * far * (line ? 0.6 : 3.6) * open, y, z);
          })];
        }
        const r = [0.0142, 0.0128, 0.0119, 0.011, 0.0098].map((q) => q * (i === 0 ? 0.9 : 1));
        bones.push([P(x * 0.55, 0.017, 0.074), j[0], 0.0165, 0.0155]);
        return j.slice(1).map((q, k) => [j[k], q, r[k], r[k + 1]]);
      });
      const thumb = [[-0.01, 0.006, 0.07], [-0.05, 0.002, 0.042], [-0.066, -0.012, 0.018], [-0.062, -0.024, -0.004]].map((q, i) => P(...q.map((v, a) => mix(v, (line ? [[-0.01, 0.006, 0.07], [-0.044, 0.004, 0.046], [-0.059, 0.003, 0.018], [-0.063, 0.006, -0.01]] : [[-0.01, 0.006, 0.07], [-0.05, 0.004, 0.047], [-0.074, 0.001, 0.025], [-0.091, 0, 0.004]])[i][a]))));
      bones.push([thumb[0], thumb[1], 0.018, 0.0165], [thumb[1], thumb[2], 0.0155, 0.0135], [thumb[2], thumb[3], 0.0132, 0.0112]);
      bones.push([P(0.012, 0.012, 0.06), P(0.02, 0.006, 0.04), 0.024, 0.02]);
      const end = cuffAt(bend, line);
      return (p) => {
        let d = capsule(p, wrist, end, 0.0285, 0.036);
        for (const q of bones) d = smin(d, capsule(p, ...q), 0.014);
        let f = 9;
        for (const finger of fingers) {
          let one = 9;
          for (const q of finger) one = smin(one, capsule(p, ...q), 0.004);
          f = smin(f, one, 0.0035);
        }
        return smin(d, f, 0.009);
      };
    };
    const lo = [Math.min(s * 0.29, s * 0.47), -0.47, -0.6];
    const hi = [Math.max(s * 0.29, s * 0.47), -0.32, -0.31];
    // knuckle guards and the strap on the wrist
    const knuckles = [0.04, 0.0145, -0.011, -0.0355].map((x) => [P(x, 0.0425, 0.012), P(x, 0.0455, -0.012), 0.0105, 0.0095]);
    const w0 = V(...wrist);
    // the left hand can leave the grip: a few hands between closed and open, one of them is shown
    // after them three more for the palm on the visor: there the wrist bends to the other side. Fingers and thumb are close together, hand and arm in one line. [open, bend, line]
    const shapes = [[0, 0]];
    if (s < 0 && free) shapes.push(...[0.2, 0.4, 0.6, 0.8, 1].map((q) => [q, BEND * q]));
    if (s < 0 && palm) shapes.push(...[0.2, 0.4, 0.6, 0.8, 1].map((q) => [0.93 * q, -0.25 * q, q]));
    const poses = shapes.map(([open, bend, line = 0]) => {
      part = new THREE.Group();
      K.add(part);
      const hand = makeHand(open, bend, line);
      const [from, to] = open ? [[-0.53, -0.49, -0.64], [-0.25, -0.27, -0.3]] : [lo, hi];
      add(solid(hand, from, to, open ? 0.0033 : 0.0028, { ao: 0.016, uv: 9 }), glove);
      add(solid((p) => smax(Math.min(...knuckles.map((q) => capsule(p, ...q))), -hand(p) + 0.0002, 0.001), lo, hi, 0.0028, { ao: 0.01, uv: 9 }), pad);
      const dir = V(...cuffAt(bend, line)).sub(w0).normalize();
      const strap = add(new THREE.TorusGeometry(0.0315, 0.0052, 10, 40), pad.clone(), ...w0.clone().addScaledVector(dir, 0.026).toArray());
      strap.material.vertexColors = false;
      strap.quaternion.setFromUnitVectors(V(0, 0, 1), dir);
      return part;
    });

    // jacket sleeve: it hangs on the wrist and points to the elbow. Folds gather behind the cuff and at the elbow
    const c0 = V(...cuff);
    const run = V(...elbow).sub(c0);
    const sleeve = new THREE.Group();
    H.add(sleeve);
    const cloth = new THREE.Group();
    cloth.position.copy(c0).negate();
    sleeve.add(cloth);
    part = cloth;
    const axisOf = run.clone().normalize();
    const over = V(0, 1, 0).addScaledVector(axisOf, -axisOf.y).normalize(); // the upper side of the arm
    const across = over.clone().cross(axisOf);
    const start = c0.clone().addScaledVector(run, -0.2).toArray();
    const sleeveAt = (p) => {
      const q = [p[0] - c0.x, p[1] - c0.y, p[2] - c0.z];
      const k = (q[0] * run.x + q[1] * run.y + q[2] * run.z) / run.lengthSq();
      const angle = Math.atan2(q[0] * across.x + q[1] * across.y + q[2] * across.z, q[0] * over.x + q[1] * over.y + q[2] * over.z);
      let fold = 0;
      for (const [at, side, tilt, wide, deep, reach] of FOLDS) {
        const away = Math.cos(angle * s - side);
        const u = (k - at - tilt * Math.sin(angle * s - side)) / wide;
        if (Math.abs(u) < 3) fold += deep * Math.exp(-u * u) * smooth(-reach, 0.9, away);
      }
      fold += 0.0022 * (fbm(k * 6 + 3, angle * 1.3 + 9) - 0.5);
      // a seam along the arm and the hem at the cuff
      const seam = Math.exp(-(((angle * s - 1.05) / 0.045) ** 2)) * 0.0016;
      const hem = -0.0022 * smooth(-0.19, -0.175, k) * (1 - smooth(-0.112, -0.102, k)) + 0.0014 * Math.exp(-(((k + 0.098) / 0.008) ** 2));
      return smax(capsule(p, start, elbow, 0.043, 0.062) + fold + seam + hem, (-0.175 - k) * run.length(), 0.004);
    };
    add(solid(sleeveAt, [Math.min(s * 0.32, s * 0.54), -0.67, -0.44], [Math.max(s * 0.32, s * 0.54), -0.33, -0.02], 0.0048, { ao: 0.014, uv: 7 }), jacket);
    // a zip and a press stud at the cuff
    const onSleeve = (k, a) => {
      const way = over.clone().multiplyScalar(Math.cos(a)).addScaledVector(across, Math.sin(a) * s);
      const from = c0.clone().addScaledVector(run, k);
      let r = 0.02;
      for (let i = 0; i < 30; i++) r += sleeveAt(from.clone().addScaledVector(way, r).toArray()) * -0.8;
      return from.addScaledVector(way, r).toArray();
    };
    const zip = Array.from({ length: 16 }, (_, i) => onSleeve(-0.16 + i * 0.026, -0.5));
    tube(zip, 0.0032, black, 60);
    // all teeth are one part, because every separate part costs time
    const tilt = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), axisOf);
    const tooth = (i, f) => new THREE.BoxGeometry(0.005, 0.0022, 0.0018).applyQuaternion(tilt).translate(...V(...zip[i]).lerp(V(...zip[i + 1]), f).addScaledVector(over, 0.0022).toArray());
    add(mergeGeometries(zip.slice(1).flatMap((_, i) => [0, 0.33, 0.66].map((f) => tooth(i, f)))), brass);
    add(new THREE.SphereGeometry(0.0058, 20, 12), brass, ...onSleeve(-0.138, 0.35)).scale.set(1, 0.6, 1);

    // two fingers that reach over to the lever: the right hand brakes, the left hand pulls the clutch
    part = K;
    const reach = [-0.011, -0.0355].map((x) => {
      const j = [P(x, 0.034, -0.012), P(x, 0.041, -0.036), P(x, 0.036, -0.072), P(x, 0.012, -0.104), P(x, -0.006, -0.1)];
      return j.slice(1).map((q, i) => [j[i], q, [0.0138, 0.0126, 0.0116, 0.0106][i], [0.0126, 0.0116, 0.0106, 0.0096][i]]);
    });
    const pull = add(solid((p) => Math.min(...reach.map((q) => q.reduce((d, o) => smin(d, capsule(p, ...o), 0.004), 9))), [lo[0], lo[1], -0.66], hi, 0.0028, { ao: 0.012, uv: 9 }), glove);
    pull.visible = false;
    hands.push({ s, hand: wristJoint, lever: leverJoint, pull, poses, sleeve, rest: G.position.clone(), turn: V(1, 0, 0).applyQuaternion(G.quaternion), back: V(0, 0, 1).applyQuaternion(G.quaternion), cuffs: shapes.map(([, bend, line]) => V(...cuffAt(bend, line)).sub(G.position)), wrist: V(...wrist).sub(G.position), frame: G.quaternion.clone().invert(), elbow: V(...elbow), run: axisOf });

    // levers, cables and mirrors
    part = L;
    tube([[s * 0.29, -0.39, -0.565], P(-0.055, 0.008, -0.08), P(-0.01, 0.006, -0.092), P(0.052, 0.002, -0.088)], 0.0056, chrome);
    add(new THREE.SphereGeometry(0.009, 20, 14), chrome, ...P(0.055, 0.002, -0.0875));
    part = H;
    tube([[s * 0.28, -0.392, -0.57], [s * 0.21, -0.36, -0.68], [s * 0.14, -0.41, -0.78], [s * 0.1, -0.54, -0.76], [s * 0.05, -0.7, -0.62]], 0.0044, rubber);
    tube([[s * 0.285, -0.398, -0.565], [s * 0.2, -0.385, -0.665], [s * 0.1, -0.44, -0.72]], 0.0038, rubber);
    tube([[s * 0.262, -0.375, -0.56], [s * 0.285, -0.27, -0.575], [s * 0.315, -0.185, -0.585]], 0.0052, chrome);

    // legs on both sides of the tank
    part = B;
    // creases that run from the side of the knee over the thigh, a seam on the outside
    const creases = (p) => {
      const out = (p[0] * s - 0.21) / 0.09;
      let fold = 0;
      for (const [z, slope, wide, deep, side] of CREASES) fold += deep * (Math.exp(-(((p[2] - z - slope * out) / wide) ** 2)) - 0.55 * Math.exp(-(((p[2] - z - slope * out - wide * 1.7) / wide) ** 2))) * smooth(-0.9, 0.9, out * side);
      return fold;
    };
    const legAt = (p) => {
      const fold = creases(p);
      const seam = 0.0024 * Math.exp(-(((p[0] * s - 0.262 - (p[2] + 0.1) * -0.12) / 0.0035) ** 2)) - 0.0016 * Math.exp(-(((p[0] * s - 0.254 - (p[2] + 0.1) * -0.12) / 0.005) ** 2));
      const soft = 0.004 * (fbm(p[0] * 22 + 5, p[2] * 16 + 40) - 0.5);
      return smin(capsule(p, [s * 0.17, -0.77, 0.12], [s * 0.255, -0.7, -0.27], 0.095, 0.074) + fold + (p[1] > -0.76 ? seam : 0) + soft, capsule(p, [s * 0.255, -0.71, -0.27], [s * 0.27, -1.15, -0.14], 0.07, 0.06) + soft, 0.05);
    };
    const leg = solid(legAt, [Math.min(s * 0.02, s * 0.4), -1.2, -0.4], [Math.max(s * 0.02, s * 0.4), -0.55, 0.05], 0.0065, { ao: 0.022, uv: 5 });
    // worn and paler where the knee stretches the cloth
    const [at, tone] = [leg.attributes.position, leg.attributes.color];
    for (let i = 0; i < at.count; i++) {
      let worn = 1 + 0.75 * Math.exp(-(((at.getZ(i) + 0.24) / 0.09) ** 2) - ((at.getX(i) * s - 0.25) / 0.05) ** 2) * smooth(-0.72, -0.63, at.getY(i));
      const line = Math.min(1.35, Math.max(0.45, 1 - 75 * creases([at.getX(i), 0, at.getZ(i)]))); // dark in a crease, pale on its edge
      worn *= line;
      tone.setXYZ(i, tone.getX(i) * worn, tone.getY(i) * worn, tone.getZ(i) * worn);
    }
    add(leg, jeans);
    // two rows of yellow thread along the seam
    for (const x of [0.236, 0.243]) tube(Array.from({ length: 26 }, (_, i) => {
      const z = -0.33 + i * 0.0145;
      let y = -0.5;
      for (let n = 0; n < 30; n++) y -= legAt([s * (x - 0.1 * (z + 0.1)), y, z]) * 0.8;
      return [s * (x - 0.1 * (z + 0.1)), y + 0.0004, z];
    }), 0.0011, thread, 80);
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
  // the light of the meter at night on both hands. Two weak lamps at the sides: one in the middle would shine back from the fuel cap, and they do not reach the tank
  const dash = [-1, 1].map((s) => {
    const l = new THREE.PointLight(0xffb878, 0, 0.42, 2);
    l.position.set(s * 0.33, -0.29, -0.62);
    l.visible = false; // by day it costs nothing
    H.add(l);
    return l;
  });
  return { scene, group: B, dial, dash, display, count, needle, lights, sun, lamp, mirrorTarget, angleOf, petrol, fob, soak(amount, way) {
    // rain: beads on tank and meter, darker and shinier leather and cloth
    if (!rain) return;
    water.wet.value = amount;
    water.creep.value = way;
    for (const { m, color, roughness } of cloths) {
      m.color.copy(color).multiplyScalar(1 - (m === jeans ? 0.42 : 0.22) * amount);
      m.roughness = roughness * (1 - (m === jeans ? 0.25 : 0.42) * amount);
    }
  }, handle({ turn, brake, clutch, twist, shake, up = 0, lift = 0, open = 0, wag = 0, to = null }) {
    // turn: bars to the left (+) or right (-). brake, clutch: 0 to 1. twist: the throttle, + is more. shake: small quick movements
    // to = { k, at, elbow }: the left hand goes to a place and turns its palm to the face, k 0 to 1; hand and forearm are in one line from the elbow
    // the left hand: up = raised to greet, lift = just above the grip, open = fingers, all 0 to 1; wag = to the side and back
    turning.rotation.y = turn;
    turning.rotation.z = turn * 0.12;
    for (const h of hands) {
      const left = h.s < 0;
      const press = left ? clutch : brake;
      const [u, l] = left ? [up, lift] : [0, 0];
      const n = left && h.poses.length > 1 ? Math.round(Math.min(1, open) * 5) : 0;
      const shape = to && n ? 5 + n : n;
      h.poses.forEach((p, i) => (p.visible = i === shape));
      h.hand.quaternion.setFromAxisAngle(h.turn, 1.12 * u + 0.72 * l + (left ? 0 : twist) - press * 0.08 + shake * 0.05);
      if (wag) h.hand.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0.35, 0.94), wag));
      // up in an arc: first away from the grip, then to its place
      h.hand.position.copy(h.rest).add(V(-0.115 * u, 0.175 * u + 0.03 * Math.sin(Math.PI * u) + 0.052 * l, 0.035 * u + 0.02 * l));
      const k = left && to ? to.k : 0;
      if (k) {
        // where the fingers and the palm point: from the grip, over a hand with its thumb up, to the flat hand on the glass
        const pointing = (fingers, palm) => {
          const z = fingers.clone().negate().normalize();
          const y = palm.clone().negate();
          y.addScaledVector(z, -y.dot(z)).normalize();
          return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(y.clone().cross(z), y, z)).multiply(h.frame);
        };
        const reach = V(...to.at).sub(V(...to.elbow));
        reach.z *= 0.25;
        const middle = pointing(V(0.25, 0.6, -0.75), V(1, 0, 0.1));
        const flat = pointing(reach, V(0, 0, 1));
        h.hand.quaternion.copy(new THREE.Quaternion().slerp(middle, k).slerp(middle.clone().slerp(flat, k), k));
        h.hand.position.lerp(V(...to.at), k).add(V(0, 0.03 * Math.sin(Math.PI * k), 0));
      }
      // the sleeve follows the wrist; on the way up and down it stays in line with it, or one could look into its end
      const at = h.cuffs[shape].clone().applyQuaternion(h.hand.quaternion).add(h.hand.position);
      h.sleeve.position.copy(at);
      h.sleeve.quaternion.setFromUnitVectors(h.run, h.elbow.clone().add(V(-0.04 * u, 0.04 * u, -0.04 * u)).lerp(V(...(to?.elbow ?? [0, 0, 0])), k).sub(at).normalize().lerp(at.clone().sub(h.wrist.clone().applyQuaternion(h.hand.quaternion).add(h.hand.position)).normalize(), 0.85 * Math.min(1, 4 * k * (1 - k))).normalize());
      // first the fingers reach over, then they pull the lever
      const over = smooth(0.02, 0.4, press);
      const hard = smooth(0.35, 1, press);
      h.pull.visible = press > 0.02 && !u && !l && !k;
      h.pull.position.copy(h.back).multiplyScalar(0.05 * (1 - over) + 0.017 * hard).add(V(0, -0.024 * (1 - over), 0));
      h.lever.rotation.y = -h.s * hard * 0.15;
    }
  } };
}
