// The models of the intros (INTROS in places.js). Every model faces -z, the way we ride; the words look back at us, to +z.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { V, canvas, glow, mat, mesh, smooth } from './kit.js';
import { WORDS } from './intros.js';
import { dice, face, joint, link } from './funny.js';
import { chrome, dark, glass, shadowUnder, wheel } from './traffic.js';

/** The words in the middle of a drawing, each line as wide as `wide` of it, at most `high` tall. */
export function write(c, w, h, { lines = WORDS, font = 'Impact, "Arial Black", sans-serif', color = '#111', wide = 0.86, high = 0.29, shake = 0, step = 0.31, bold = 0 } = {}) {
  c.save();
  c.fillStyle = c.strokeStyle = color;
  c.lineJoin = 'round';
  c.lineWidth = bold;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  lines.forEach((line, i) => {
    c.font = `100px ${font}`;
    const size = Math.min((100 * w * wide) / c.measureText(line).width, h * high * 1.18);
    c.font = `${size}px ${font}`;
    c.save();
    c.translate(w / 2, h * (0.5 + (i - (lines.length - 1) / 2) * step));
    c.rotate(shake * (dice(i + 0.4) - 0.5));
    c.fillText(line, 0, 0);
    if (bold) c.strokeText(line, 0, 0);
    c.restore();
  });
  c.restore();
}
const HAND = '"Segoe Print", "Comic Sans MS", cursive';
const cloth = (map, extra = {}) => new THREE.MeshStandardMaterial({ map, roughness: 0.92, side: THREE.DoubleSide, ...extra });
/** Sunlight on a sign must not decide whether one can read it: a part of the picture gives its own light. */
const readable = (map, k = 0.22, extra = {}) => cloth(map, { emissive: 0xffffff, emissiveMap: map, emissiveIntensity: k, ...extra });
/** Old paper, card or cloth with stains. */
const paper = (w, h, color, draw) => canvas(w, h, (c) => {
  c.fillStyle = color;
  c.fillRect(0, 0, w, h);
  for (let i = 0; i < 160; i++) {
    c.fillStyle = `rgba(70,50,25,${0.015 + 0.03 * dice(i)})`;
    c.beginPath();
    c.ellipse(dice(i + 0.2) * w, dice(i + 0.5) * h, 8 + 90 * dice(i + 0.7), 5 + 40 * dice(i + 0.9), dice(i) * 3, 0, 7);
    c.fill();
  }
  draw(c, w, h);
});

/** In place of the load: a dark room with an old television, and a rolling door. open(t): 0 closed, 1 open */
export function tvRoom(g, spec) {
  const wall = mat(0x8f8a82, 0.85);
  const inner = mat(0x2a2521, 0.95);
  const steel = mat(0x8d8d8c, 0.35, 0.9);
  for (const s of [-1, 1]) {
    mesh(g, new THREE.BoxGeometry(0.06, 2.75, 8.6), wall, s * 1.22, 2.45, -4.3);
    mesh(g, new THREE.BoxGeometry(0.02, 2.6, 3), inner, s * 1.18, 2.45, -1.52);
    mesh(g, new THREE.BoxGeometry(0.1, 2.86, 0.12), steel, s * 1.22, 2.45, 0.03);
  }
  mesh(g, new THREE.BoxGeometry(2.5, 0.06, 8.6), wall, 0, 3.8, -4.3);
  mesh(g, new THREE.BoxGeometry(2.42, 0.08, 8.6), inner, 0, 1.1, -4.3);
  mesh(g, new THREE.BoxGeometry(2.42, 2.7, 0.05), inner, 0, 2.45, -3);
  mesh(g, new THREE.CylinderGeometry(0.17, 0.17, 2.36, 20).rotateZ(Math.PI / 2), steel, 0, 3.64, -0.12);
  // --- the television: wood, a thick glass, two knobs, a wire on top, held by ropes
  const wood = mat(0x5a3219, 0.45, 0, { clearcoat: 0.5 });
  const z = -0.72;
  mesh(g, new RoundedBoxGeometry(2.2, 1.98, 0.75, 5, 0.09), wood, 0, 2.17, z);
  mesh(g, new RoundedBoxGeometry(2.06, 1.62, 0.06, 5, 0.12), mat(0x1a1714, 0.5), 0, 2.27, z + 0.37);
  const picture = canvas(1024, 800, (c, w, h) => {
    const q = c.createRadialGradient(w / 2, h / 2, 60, w / 2, h / 2, w * 0.62);
    q.addColorStop(0, '#f6efd6');
    q.addColorStop(1, '#c9b98a');
    c.fillStyle = q;
    c.fillRect(0, 0, w, h);
    write(c, w, h, { color: '#1c120c', wide: 0.84, high: 0.27 });
    c.fillStyle = 'rgba(30,18,8,.13)';
    for (let y = 0; y < h; y += 8) c.fillRect(0, y, w, 3);
  });
  picture.wrapT = THREE.RepeatWrapping;
  const tube = new THREE.PlaneGeometry(1.9, 1.48, 20, 16);
  const p = tube.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, 0.07 * (1 - (p.getX(i) / 0.95) ** 2) * (1 - (p.getY(i) / 0.74) ** 2));
  const screen = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.35, emissive: 0xffffff, emissiveMap: picture, emissiveIntensity: 1 });
  mesh(g, tube, screen, 0, 2.27, z + 0.405).castShadow = false;
  for (const x of [-0.8, -0.58]) mesh(g, new THREE.CylinderGeometry(0.065, 0.07, 0.07, 20).rotateX(Math.PI / 2), chrome(), x, 1.32, z + 0.39);
  for (let i = 0; i < 9; i++) mesh(g, new THREE.BoxGeometry(0.02, 0.14, 0.02), dark(), 0.2 + i * 0.075, 1.32, z + 0.38);
  for (const s of [-1, 1]) {
    link(g, 0.009, 0.005, chrome())(V(0, 3.15, z), V(s * 0.5, 3.55, z - 0.1));
    link(g, 0.018, 0.018, mat(0xa58a58, 0.95))(V(s * 1.17, 3.5, z + 0.1), V(s * 1.02, 3.14, z + 0.3));
    link(g, 0.018, 0.018, mat(0xa58a58, 0.95))(V(s * 1.02, 3.14, z + 0.3), V(s * 1.02, 3.14, z - 0.35));
  }
  // light of the screen on the frame of the door
  const shine = glow(0xffe2a8, 0.25);
  for (const s of [-1, 1]) mesh(g, new THREE.BoxGeometry(0.012, 2.4, 0.5), shine, s * 1.165, 2.35, -0.3);
  // --- the door hangs from its roll. Its slats come out of it, so the picture on it becomes shorter, not flatter
  const slats = canvas(256, 1024, (c, w, h) => {
    for (let y = 0; y < h; y += 64) {
      const q = c.createLinearGradient(0, y, 0, y + 64);
      q.addColorStop(0, '#d9d5cb');
      q.addColorStop(0.75, '#a8a399');
      q.addColorStop(1, '#5a564f');
      c.fillStyle = q;
      c.fillRect(0, y, w, 64);
    }
  });
  slats.wrapT = THREE.RepeatWrapping;
  const door = new THREE.Group();
  door.position.set(0, 3.74, 0.02);
  g.add(door);
  mesh(door, new THREE.BoxGeometry(2.36, 2.6, 0.04).translate(0, -1.3, 0), mat(0xffffff, 0.55, 0.3, { map: slats }));
  const edge = mesh(g, new RoundedBoxGeometry(2.36, 0.1, 0.07, 3, 0.02), dark(), 0, 1.2, 0.02);
  g.userData.act = (t) => {
    const shut = Math.max(0.03, 1 - spec.open(t));
    door.scale.y = shut;
    slats.repeat.y = shut;
    edge.position.y = 3.74 - 2.6 * shut;
    // the picture jumps once, and the old tube is never quite still
    const jump = smooth(1.62, 1.66, t) * (1 - smooth(1.78, 1.84, t));
    picture.offset.y = 0.16 * jump * Math.sin(t * 60);
    const day = spec.dim ?? 1;
    screen.emissiveIntensity = day * (1 + 0.06 * Math.sin(t * 47) + 0.05 * Math.sin(t * 21)) * (1 - 0.35 * jump);
    shine.emissiveIntensity = 0.18 * day;
  };
}

/** On the front of a truck behind us: the words as in a mirror. */
export function frontSign(g) {
  const map = canvas(1024, 680, (c, w, h) => {
    c.fillStyle = '#f3d22a';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = '#15120c';
    c.lineWidth = 18;
    c.strokeRect(20, 20, w - 40, h - 40);
    write(c, w, h, { color: '#15120c', wide: 0.86, high: 0.28 });
  });
  map.wrapS = THREE.RepeatWrapping;
  map.repeat.x = -1;
  mesh(g, new RoundedBoxGeometry(2.56, 1.74, 0.05, 3, 0.02), dark(), 0, 1.72, -11.83);
  mesh(g, new THREE.PlaneGeometry(2.5, 1.68), readable(map, 0.3), 0, 1.72, -11.865).rotation.y = Math.PI;
}

/** A board on chains under a beam over the road. The cloth flies off at second `off`; at `snap` one chain breaks */
export function gantry(spec) {
  const g = new THREE.Group();
  const [steel, wood] = [mat(0x4a4d4f, 0.6, 0.6), mat(0x6b4c30, 0.9)];
  for (const s of [-1, 1]) {
    mesh(g, new THREE.CylinderGeometry(0.15, 0.19, 9.6, 18), steel, s * 5.9, 4.4, 0);
    mesh(g, new RoundedBoxGeometry(0.8, 0.9, 0.8, 3, 0.06), mat(0x8b8880, 0.95), s * 5.9, 0.1, 0);
    link(g, 0.06, 0.06, steel)(V(s * 5.9, 7.6, 0), V(s * 4.5, 9, 0));
  }
  mesh(g, new RoundedBoxGeometry(12.2, 0.32, 0.32, 3, 0.04), steel, 0, 9.05, 0);
  const [w, h] = [6.9, 3.5];
  const swing = new THREE.Group(); // turns round the chain on the right, which holds
  swing.position.set(w / 2 - 0.4, 8.9, 0);
  g.add(swing);
  const board = new THREE.Group();
  board.position.set(-(w / 2 - 0.4), -0.6 - h / 2, 0);
  swing.add(board);
  const map = paper(1400, 710, '#efe2bd', (c, a, b) => {
    c.strokeStyle = '#8c1f16';
    c.lineWidth = 22;
    c.strokeRect(24, 24, a - 48, b - 48);
    write(c, a, b, { color: '#1b130c', wide: 0.8, high: 0.275 });
  });
  mesh(board, new RoundedBoxGeometry(w + 0.16, h + 0.16, 0.12, 3, 0.03), wood);
  mesh(board, new THREE.PlaneGeometry(w, h), readable(map, 0.3), 0, 0, 0.065);
  const chain = (x) => {
    const m = new THREE.InstancedMesh(new THREE.TorusGeometry(0.055, 0.016, 6, 12), steel, 7);
    const o = new THREE.Object3D();
    for (let i = 0; i < 7; i++) {
      o.position.set(x, h / 2 + 0.06 + i * 0.09, 0);
      o.rotation.set(0, (i % 2) * 1.57, 0);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    }
    board.add(m);
    return m;
  };
  chain(w / 2 - 0.4);
  chain(-w / 2 + 0.4);
  // the cloth: it hangs over the right part, and the wind takes it to us and over our head
  const sheet = new THREE.PlaneGeometry(w * 0.98, h * 1.1, 34, 20);
  const rest = sheet.attributes.position.clone();
  const cover = mesh(g, sheet, readable(paper(256, 256, '#cf3a2e', () => {}), 0.3), 0, 0, 0);
  cover.frustumCulled = false;
  const at = sheet.attributes.position;
  g.userData.act = (t) => {
    const u = Math.max(0, t - spec.snap);
    // it falls a little, swings, and stays crooked
    swing.rotation.z = u ? 0.17 * (1 - Math.exp(-u * 2.6) * Math.cos(u * 7.5)) : 0.006 * Math.sin(t * 2.2);
    const q = Math.max(0, t - spec.off);
    const free = smooth(0, 0.5, q);
    cover.visible = q < 2.2;
    if (!cover.visible) return;
    for (let i = 0; i < at.count; i++) {
      const [x, y] = [rest.getX(i), rest.getY(i)];
      const loose = Math.min(1, free + smooth(-3.4, 3.4, -x) * 0.55 + smooth(1.9, -1.9, y) * 0.3); // the left and lower part already flies
      const wave = Math.sin(x * 1.7 + t * 13) * 0.32 + Math.sin(y * 2.3 - t * 17 + x) * 0.2;
      // folded over to the right at first
      const fold = 1 - 0.5 * smooth(2.4, -3.4, x);
      at.setXYZ(i, x * fold + 1.5 + 0.9 * (1 - fold) + 5 * q * q, 6.45 + y * (1 - 0.15 * free) + 1.1 * free + 2.6 * q * q + 0.1 * wave, 0.14 + loose * (0.55 + wave) + 15 * q * q);
    }
    at.needsUpdate = true;
    sheet.computeVertexNormals();
  };
  return g;
}

/** Cardboard on the back of the goat truck. eaten(t): 0 to 4 bites. Returns act(t) */
export function eatenSign(g, spec) {
  const [w, h] = [1.72, 1.36];
  const signs = [0, 1, 2, 3, 4].map((n) => {
    const map = canvas(1024, 810, (c, a, b) => {
      c.fillStyle = '#c79a5e';
      c.fillRect(0, 0, a, b);
      for (let x = 0; x < a; x += 9) {
        c.fillStyle = `rgba(90,58,24,${x % 18 ? 0.07 : 0.02})`;
        c.fillRect(x, 0, 4, b);
      }
      write(c, a, b, { color: '#140d08', wide: 0.85, high: 0.265, step: 0.29, shake: 0.03 });
      // bites from the top, each one of several teeth
      c.globalCompositeOperation = 'destination-out';
      const bites = [[0.52, 0.02, 0.13], [0.37, 0.04, 0.17], [0.66, 0.05, 0.19], [0.5, 0.2, 0.26]];
      for (const [x, y, r] of bites.slice(0, n)) for (let i = 0; i < 11; i++) {
        const q = (i / 11) * 6.283;
        c.beginPath();
        c.arc(a * x + Math.cos(q) * r * a * 0.72, b * y + Math.sin(q) * r * b * 0.8, r * a * 0.36, 0, 7);
        c.arc(a * x, b * y, r * a * 0.75, 0, 7);
        c.fill();
      }
    });
    const m = mesh(g, new THREE.PlaneGeometry(w, h), readable(map, 0.2, { alphaTest: 0.5 }), 0, 1.5, 2.27);
    m.rotation.x = -0.06;
    return m;
  });
  for (const s of [-1, 1]) link(g, 0.02, 0.02, mat(0x7a5a38, 0.9))(V(s * 0.7, 0.8, 2.25), V(s * 0.7, 1.75, 2.245));
  return (t) => signs.forEach((m, i) => (m.visible = i === Math.round(spec.sign.eaten(t))));
}

/** A leather patch with the words on the back of the biker. */
export function backPatch(g) {
  const map = canvas(1024, 900, (c, w, h) => {
    c.fillStyle = '#1c1611';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = '#c9a24a';
    c.lineWidth = 14;
    c.beginPath();
    c.roundRect(24, 24, w - 48, h - 48, 60);
    c.stroke();
    c.setLineDash([26, 16]);
    c.lineWidth = 6;
    c.beginPath();
    c.roundRect(52, 52, w - 104, h - 104, 44);
    c.stroke();
    write(c, w, h, { color: '#f3e6c4', wide: 0.8, high: 0.26, step: 0.275 });
  });
  // the broad back of a leather vest, bent round the body
  const [r, arc] = [0.33, 1.42];
  const hide = mat(0x1d1713, 0.55, 0, { side: THREE.DoubleSide });
  const vest = mesh(g, new THREE.CylinderGeometry(r - 0.004, r - 0.004, 0.56, 30, 1, true, -arc / 2 - 0.12, arc + 0.24), hide, 0, 1.18, 0.145);
  const patch = mesh(g, new THREE.CylinderGeometry(r, r, 0.42, 30, 1, true, -arc / 2, arc), readable(map, 0.35, { roughness: 0.6 }), 0, 1.2, 0.148);
  for (const m of [vest, patch]) m.rotation.x = -0.2;
}

/** Leaflets that lie in the hand of the biker and fly back to us. Returns act(t) */
export function thrownPapers(g, spec) {
  const map = leaflet();
  const n = 26;
  const many = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.21, 0.28, 3, 3), readable(map, 0.3), n);
  many.frustumCulled = false;
  g.add(many);
  const o = new THREE.Object3D();
  return (t) => {
    for (let i = 0; i < n; i++) {
      const born = -0.55 + i * 0.075;
      const age = t - born;
      const alive = age > 0 && age < 1.5;
      // from the raised hand; the wind stops them, so that they come towards us
      const z = 0.1 + 6.2 * age * smooth(0, 0.4, age);
      o.position.set(-0.75 + (dice(i) - 0.38) * 2.5 * age + 0.1 * Math.sin(age * 9 + i), 1.85 + (dice(i + 0.4) - 0.4) * 1.3 * age - 0.25 * age * age, z);
      // never through our own head
      const near = Math.abs(spec.s(t) - z - spec.eye(t).s);
      o.rotation.set(age * (5 + 4 * dice(i + 0.2)) + i, i * 1.7 + age * 3, age * 4 * (dice(i + 0.6) - 0.5));
      o.scale.setScalar(alive ? Math.max(1e-5, smooth(0.5, 1.1, near)) : 1e-5);
      o.updateMatrix();
      many.setMatrixAt(i, o.matrix);
    }
    many.instanceMatrix.needsUpdate = true;
  };
}
export const leaflet = () => paper(900, 1200, '#f4e7bf', (c, w, h) => {
  c.fillStyle = '#b02318';
  c.fillRect(46, 60, w - 92, 92);
  c.fillRect(46, h - 152, w - 92, 92);
  c.fillStyle = '#f4e7bf';
  c.font = '64px Georgia, serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  for (const y of [108, h - 104]) c.fillText('★   ★   ★   ★   ★', w / 2, y);
  write(c, w, h, { color: '#1a100a', wide: 0.84, high: 0.24, step: 0.215 });
});

/** The sign of the scarecrow, on two posts in front of it. */
export function fieldSign(g) {
  const map = paper(1024, 720, '#b9925c', (c, w, h) => {
    c.fillStyle = 'rgba(60,36,14,.5)';
    for (const y of [0.34, 0.67]) c.fillRect(0, h * y - 3, w, 6);
    for (const x of [40, w - 40]) for (const y of [0.1, 0.24, 0.44, 0.57, 0.77, 0.9]) {
      c.beginPath();
      c.arc(x, h * y, 8, 0, 7);
      c.fill();
    }
    write(c, w, h, { color: '#fff8e6', font: HAND, wide: 0.9, high: 0.33, shake: 0.05, bold: 13 });
  });
  const board = mesh(g, new RoundedBoxGeometry(1.9, 1.34, 0.05, 2, 0.015), mat(0x7a5a38, 0.95), 0, 0.98, -0.34);
  board.rotation.z = 0.03;
  const front = mesh(g, new THREE.PlaneGeometry(1.86, 1.3), readable(map, 0.25), 0, 0.98, -0.37);
  front.rotation.set(0, Math.PI, -0.03);
  for (const s of [-1, 1]) link(g, 0.035, 0.035, mat(0x6e5a44, 0.95))(V(s * 0.75, -0.2, -0.3), V(s * 0.75, 1.75, -0.3));
}

/** An old country bus with luggage on the roof. In the back window people hold the words. wave(t): 1 = they wave */
export function bus(spec) {
  const g = new THREE.Group();
  const [low, high] = [[0x2f6b5a, 0xe9dcb8], [0xa03a22, 0xeadfc4], [0x2c5784, 0xe6dfcd]][spec.wear % 3].map((c) => mat(c, 0.38, 0.1, { clearcoat: 0.7 }));
  const inner = mat(0x4a3a2c, 0.95);
  // body: the lower half is one block, the upper half is posts, windows and a roof, so that one looks in
  mesh(g, new RoundedBoxGeometry(2.4, 1.05, 7.8, 5, 0.16), low, 0, 1.02, 0);
  mesh(g, new RoundedBoxGeometry(2.42, 0.07, 7.82, 3, 0.03), chrome(), 0, 1.5, 0);
  mesh(g, new RoundedBoxGeometry(2.36, 0.34, 7.7, 5, 0.15), high, 0, 2.86, 0);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 7; i++) mesh(g, new RoundedBoxGeometry(0.08, 1.2, 0.16, 2, 0.02), high, s * 1.14, 2.1, -3.7 + i * 1.23);
    mesh(g, new THREE.BoxGeometry(0.02, 1.05, 7.2), new THREE.MeshStandardMaterial({ color: 0x20282c, roughness: 0.06, metalness: 0.4, transparent: true, opacity: 0.6 }), s * 1.12, 2.15, 0);
    mesh(g, new RoundedBoxGeometry(0.17, 1.25, 0.16, 4, 0.06), high, s * 1.1, 2.12, 3.78);
    for (const z of [-2.6, 2.2]) wheel(g, 0.46, 0.28, s * 0.98, 0.46, z);
    mesh(g, new RoundedBoxGeometry(0.15, 0.24, 0.06, 3, 0.03), glow(0xff1c08, 1.2), s * 0.98, 1.05, 3.9).name = 'brake';
    mesh(g, new RoundedBoxGeometry(0.11, 0.11, 0.06, 3, 0.03), glow(0xff8a10, 0.6), s * 0.98, 0.84, 3.9);
    mesh(g, new THREE.SphereGeometry(0.14, 18, 12), glow(0xfff2d8, 2), s * 0.8, 1, -3.86).scale.z = 0.4;
  }
  mesh(g, new RoundedBoxGeometry(2.1, 0.95, 0.05, 3, 0.03), glass(), 0, 2.15, -3.84);
  mesh(g, new THREE.BoxGeometry(2.2, 0.03, 7.4), inner, 0, 1.53, 0);
  mesh(g, new THREE.BoxGeometry(2.2, 1.3, 0.04), inner, 0, 2.1, 2.3);
  mesh(g, new RoundedBoxGeometry(2.3, 0.2, 0.18, 3, 0.06), chrome(), 0, 0.55, 3.92);
  mesh(g, new RoundedBoxGeometry(0.52, 0.14, 0.02, 2, 0.01), mat(0xe4e0d2, 0.5), 0, 0.82, 3.91);
  mesh(g, new RoundedBoxGeometry(1.2, 0.4, 0.05, 3, 0.02), low, 0, 1.18, 3.9);
  // luggage under a rope
  const bags = [0x6a3a22, 0x8a7a4a, 0x3f4f5f, 0x7a2f2a, 0x5a4a3a, 0xa08a5a];
  for (let i = 0; i < 12; i++) {
    const [w, h, d] = [0.55 + 0.3 * dice(i), 0.25 + 0.3 * dice(i + 0.3), 0.7 + 0.3 * dice(i + 0.5)];
    mesh(g, new RoundedBoxGeometry(w, h, d, 3, 0.05), mat(bags[i % 6], 0.85), -0.68 + (i % 3) * 0.68, 3.03 + h / 2, 3 - Math.floor(i / 3) * 1.15).rotation.y = 0.2 * (dice(i + 0.8) - 0.5);
  }
  for (const s of [-1, 1]) link(g, 0.02, 0.02, chrome())(V(s * 1.08, 3.2, 3.5), V(s * 1.08, 3.2, -1.5));
  // --- three people on the last bench, who look back to us, and what they hold
  const look = [[0xb0483a, 0x8d5a3c, null], [0x3f6b86, 0xb98560, 0x5a4a3a], [0xc79a3a, 0x7a4a32, null]];
  const people = look.map(([shirt, skin, moustache], i) => {
    const x = (i - 1) * 0.68;
    const [m, k] = [mat(shirt, 0.9), mat(skin, 0.75)];
    link(g, 0.17, 0.16, m)(V(x, 1.55, 3.05), V(x, 2.12, 3.05));
    link(g, 0.08, 0.08, m)(V(x - 0.15, 2.14, 3.05), V(x + 0.15, 2.14, 3.05));
    const head = face(g, k, moustache);
    head.position.set(x, 2.22, 3.06);
    head.rotation.y = Math.PI;
    mesh(head, new THREE.SphereGeometry(0.122, 22, 12, 0, Math.PI * 2, 0, 1.45), mat([0x2a1a12, 0xc2b48e, 0x1c1614][i], 0.95), 0, 0.19, 0.02).scale.set(1, 1, 1.05);
    return { x, head, arms: [-1, 1].map((s) => ({ s, up: link(g, 0.058, 0.048, m), low: link(g, 0.044, 0.036, k), hand: mesh(g, new THREE.SphereGeometry(0.05, 14, 10), k) })) };
  });
  const map = paper(1500, 640, '#f1ead6', (c, w, h) => write(c, w, h, { lines: ['CAN YOU GUESS', 'HOW IT ENDS?'], color: '#a01c12', wide: 0.9, high: 0.42, step: 0.45 }));
  const banner = mesh(g, new THREE.PlaneGeometry(1.98, 0.82, 30, 4), readable(map, 0.35), 0, 1.92, 3.5);
  const [at, rest] = [banner.geometry.attributes.position, banner.geometry.attributes.position.clone()];
  g.userData.act = (t) => {
    const k = smooth(0, 1, spec.wave(t));
    banner.position.y = 1.93 - 0.75 * k; // it goes down, and there are their faces
    banner.visible = k < 0.98;
    for (let i = 0; i < at.count; i++) at.setZ(i, 0.018 * Math.sin(rest.getX(i) * 7 + t * 3));
    at.needsUpdate = true;
    people.forEach(({ x, head, arms }, i) => {
      head.position.y = 2.24 + 0.012 * Math.sin(t * 6 + i * 2);
      head.rotation.z = 0.08 * k * Math.sin(t * 5 + i);
      arms.forEach(({ s, up, low: fore, hand }) => {
        const shoulder = V(x + s * 0.17, 2.12, 3.08);
        const hold = V(x + s * 0.24, 2.36 - 0.4 * k, 3.46);
        const wave = V(x + s * (0.27 + 0.09 * Math.sin(t * 10 + i * 1.7)), 2.5, 3.42);
        const to = hold.lerp(wave, s === (i === 2 ? -1 : 1) || i === 1 ? k : 0);
        const elbow = joint(shoulder, to, 0.29, 0.28, V(s * 0.8, -0.8, 0.2));
        up(shoulder, elbow);
        fore(elbow, to);
        hand.position.copy(to);
      });
    });
  };
  shadowUnder(g, 2.3, 3.9, -3.9);
  return g;
}

/** A small old plane with two pairs of wings, and a banner behind it that reads from the left to the right when it flies to the right */
export function plane(spec) {
  const g = new THREE.Group();
  const [red, cream] = [mat(0xb8281c, 0.4, 0.1, { clearcoat: 0.6 }), mat(0xeee2c4, 0.6)];
  mesh(g, new THREE.CapsuleGeometry(0.55, 3.6, 10, 24).rotateX(Math.PI / 2), red, 0, 0, 0).scale.set(0.85, 1, 1);
  mesh(g, new THREE.CylinderGeometry(0.62, 0.5, 0.8, 24).rotateX(Math.PI / 2), mat(0x77756f, 0.4, 0.8), 0, 0, -2.1);
  for (const y of [-0.5, 1]) mesh(g, new RoundedBoxGeometry(8.6, 0.12, 1.3, 3, 0.05), y > 0 ? red : cream, 0, y, -0.9);
  for (const x of [-3.2, -1.2, 1.2, 3.2]) for (const z of [-1.3, -0.5]) mesh(g, new THREE.CylinderGeometry(0.035, 0.035, 1.5, 6), cream, x, 0.25, z);
  mesh(g, new RoundedBoxGeometry(3, 0.09, 0.8, 3, 0.03), cream, 0, 0.15, 2.3);
  mesh(g, new RoundedBoxGeometry(0.09, 1.3, 0.9, 3, 0.03), red, 0, 0.75, 2.4);
  for (const s of [-1, 1]) mesh(g, new THREE.CylinderGeometry(0.3, 0.3, 0.14, 20).rotateZ(Math.PI / 2), dark(), s * 0.8, -1.2, -1.1);
  mesh(g, new THREE.SphereGeometry(0.24, 18, 14), mat(0x5a3a22, 0.7), 0, 0.72, 0.5);
  const blades = mesh(g, new THREE.CircleGeometry(1.3, 40).rotateY(Math.PI), new THREE.MeshBasicMaterial({ color: 0x1a1a1a, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false }), 0, 0, -2.6);
  blades.castShadow = false;
  // --- rope and banner. It lies along z, so its face looks to the side
  const [long, tall, from] = [23, 7.6, 7.5];
  const map = canvas(2048, 676, (c, w, h) => {
    c.fillStyle = '#fbf6e6';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#c0241a';
    c.fillRect(0, 0, w, 26);
    c.fillRect(0, h - 26, w, 26);
    write(c, w, h, { lines: ['CAN YOU GUESS', 'HOW IT ENDS?'], color: '#14100c', wide: 0.93, high: 0.4, step: 0.42 });
  });
  const strip = new THREE.PlaneGeometry(long, tall, 50, 6);
  const rest = strip.attributes.position.clone();
  const at = strip.attributes.position;
  // the model flies to -z. Seen from its right side, the words begin at the end that is far from the plane
  const banner = mesh(g, strip, readable(map, 0.45), 0, 0, from + long / 2);
  banner.rotation.y = Math.PI / 2;
  banner.frustumCulled = false;
  for (const y of [-1, 1]) link(g, 0.03, 0.03, dark())(V(0, 0, 2.6), V(0, (y * tall) / 2 - 0.3, from));
  g.userData.act = (t) => {
    for (let i = 0; i < at.count; i++) {
      const x = rest.getX(i);
      const back = 0.25 + 0.75 * smooth(long / 2, -long / 2, x);
      at.setXYZ(i, x, rest.getY(i) + 0.25 * back * Math.sin(x * 0.4 + t * 4.4), 0.55 * back * Math.sin(x * 0.55 + t * 6.5));
    }
    at.needsUpdate = true;
    strip.computeVertexNormals();
  };
  return g;
}

/** A van pulls a trailer with a wall of lamps. An arrow until second `words`, then the words, dark from second `dark` on */
export function signtrailer(spec, build) {
  const g = new THREE.Group();
  const tow = build({ kind: 'van', color: 0xb05e12 });
  tow.position.z = -5.3;
  g.add(tow);
  const [steel, black] = [mat(0x2c2610, 0.8), mat(0x0c0c0c, 0.95)];
  mesh(g, new RoundedBoxGeometry(1.9, 0.22, 2.2, 3, 0.04), steel, 0, 0.72, 0);
  link(g, 0.05, 0.05, steel)(V(0, 0.65, -1), V(0, 0.55, -2.75));
  for (const s of [-1, 1]) {
    wheel(g, 0.36, 0.22, s * 1.0, 0.36, 0);
    link(g, 0.05, 0.05, steel)(V(s * 0.6, 0.8, 0.1), V(s * 0.6, 1.4, 0.55));
    mesh(g, new RoundedBoxGeometry(0.22, 0.12, 0.05, 3, 0.02), glow(0xff1c08, 1.6), s * 0.78, 0.72, 1.12).name = 'brake';
  }
  const [w, h] = [2.3, 1.9];
  mesh(g, new RoundedBoxGeometry(w + 0.14, h + 0.14, 0.16, 3, 0.03), black, 0, 2.24, 0.7);
  /** A picture made of round lamps. */
  const lamps = (draw) => canvas(1150, 950, (c) => {
    const [nx, ny] = [92, 76];
    const small = document.createElement('canvas');
    [small.width, small.height] = [nx, ny];
    const q = small.getContext('2d');
    q.fillStyle = '#000';
    q.fillRect(0, 0, nx, ny);
    draw(q, nx, ny);
    const { data } = q.getImageData(0, 0, nx, ny);
    c.fillStyle = '#050403';
    c.fillRect(0, 0, 1150, 950);
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
      const on = data[(y * nx + x) * 4] / 255;
      c.fillStyle = on > 0.45 ? '#ffb02a' : '#1c0f04';
      c.beginPath();
      c.arc((x + 0.5) * 12.5, (y + 0.5) * 12.5, on > 0.45 ? 6 : 3.4, 0, 7);
      c.fill();
    }
  });
  const arrow = lamps((c, a, b) => {
    c.strokeStyle = '#fff';
    c.lineWidth = 9;
    c.beginPath();
    c.moveTo(a * 0.85, b / 2);
    c.lineTo(a * 0.15, b / 2);
    c.lineTo(a * 0.4, b * 0.2);
    c.moveTo(a * 0.15, b / 2);
    c.lineTo(a * 0.4, b * 0.8);
    c.stroke();
  });
  const words = lamps((c, a, b) => write(c, a, b, { color: '#fff', font: '"Arial Black", Arial, sans-serif', wide: 0.95, high: 0.27 }));
  const wall = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.6, emissive: 0xffffff, emissiveMap: words, emissiveIntensity: 1.3 });
  mesh(g, new THREE.PlaneGeometry(w, h), wall, 0, 2.24, 0.79).castShadow = false;
  const lights = [-1, 1].map((s) => mesh(g, new THREE.SphereGeometry(0.11, 18, 14), glow(0xff8a10, 1), s * 0.95, 3.38, 0.72));
  g.userData.act = (t) => {
    wall.emissiveMap = t < spec.words ? arrow : words;
    wall.emissiveIntensity = t > spec.dark ? 0.05 : t < spec.words ? 1.6 : 1.3;
    lights.forEach((m, i) => (m.material.emissiveIntensity = t < spec.dark && (t * 1.6 + i * 0.5) % 1 < 0.5 ? 9 : 0.2));
  };
  shadowUnder(g, 1.9, 1.1, -1.1);
  return g;
}

/** Hundreds of small lights in the air. They stand as the words until second `apart`, then each flies its own way */
export function drones(spec) {
  const g = new THREE.Group();
  const [w, h, wide] = [240, 150, 50];
  const c = document.createElement('canvas');
  [c.width, c.height] = [w, h];
  const q = c.getContext('2d');
  write(q, w, h, { color: '#fff', font: 'Arial, sans-serif', wide: 0.92, high: 0.29, bold: 3 });
  const { data } = q.getImageData(0, 0, w, h);
  const spots = [];
  for (let y = 0; y < h; y += 3) for (let x = 0; x < w; x += 3) if (data[(y * w + x) * 4 + 3] > 110) spots.push([(x / w - 0.5) * wide, (0.5 - y / h) * wide * (h / w)]);
  const many = new THREE.InstancedMesh(new THREE.SphereGeometry(0.21, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 1.8, 3), fog: false }), spots.length);
  many.frustumCulled = false;
  many.castShadow = false;
  g.add(many);
  const o = new THREE.Object3D();
  g.userData.act = (t) => {
    const u = Math.max(0, t - spec.apart);
    spots.forEach(([x, y], i) => {
      const go = Math.max(0, u - 0.5 * dice(i + 0.9));
      const f = 7 * go * go;
      o.position.set(x + 0.09 * Math.sin(t * 2.3 + i) + (dice(i) - 0.5) * 3 * f + x * 0.12 * f, y + 0.09 * Math.sin(t * 1.9 + i * 2) + (0.25 + dice(i + 0.3)) * 1.6 * f, (dice(i + 0.6) - 0.3) * 2 * f);
      o.scale.setScalar(Math.max(1e-5, (0.85 + 0.25 * Math.sin(t * 9 + i * 5)) * (1 - smooth(1.8, 3, u))));
      o.updateMatrix();
      many.setMatrixAt(i, o.matrix);
    });
    many.instanceMatrix.needsUpdate = true;
  };
  return g;
}

/** Snow on the back of the van, with the words in it. The wiper takes it away from second `wipe` on. Returns act(t) */
export function snowyBack(g, spec) {
  const [w, h] = [1.78, 1.34];
  const map = canvas(1200, 904, (c, a, b) => {
    c.fillStyle = '#eef3f8';
    c.fillRect(0, 0, a, b);
    for (let i = 0; i < 900; i++) {
      c.fillStyle = dice(i) < 0.5 ? 'rgba(170,190,212,.16)' : 'rgba(255,255,255,.3)';
      c.beginPath();
      c.arc(dice(i + 0.1) * a, dice(i + 0.3) * b, 4 + 16 * dice(i + 0.7), 0, 7);
      c.fill();
    }
    // a finger goes through to the dark glass; the snow lies higher beside it
    write(c, a, b, { color: '#ffffff', font: HAND, wide: 0.86, high: 0.31, shake: 0.05, bold: 40 });
    write(c, a, b, { color: '#141b22', font: HAND, wide: 0.86, high: 0.31, shake: 0.05, bold: 20 });
  });
  const uniforms = { sweep: { value: 0 }, slide: { value: 0 } };
  const snow = readable(map, 0.12, { transparent: true });
  snow.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.fragmentShader = 'uniform float sweep,slide;\n' + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      { vec2 p=(vMapUv-vec2(.5,-.02))*vec2(${w.toFixed(2)},${h.toFixed(2)});float r=length(p),a=atan(p.x,p.y)/1.62; // -1 left to 1 right
        float edge=.012*sin(p.x*41.)+.01*sin(p.y*57.);
        float round_=min(min(vMapUv.x,1.-vMapUv.x)*${w.toFixed(2)},min(vMapUv.y,1.-vMapUv.y)*${h.toFixed(2)});
        if(round_<.035+edge*1.6)discard;
        if(r<1.18+edge&&a*.5+.5<sweep)discard;
        if(slide>0.&&r>=1.18+edge)diffuseColor.a*=1.-slide;}`);
  };
  snow.customProgramCacheKey = () => 'snowy back';
  mesh(g, new RoundedBoxGeometry(1.62, 1.18, 0.03, 3, 0.02), glass(), 0, 1.32, 2.57);
  const sheet = mesh(g, new THREE.PlaneGeometry(w, h), snow, 0, 1.33, 2.615);
  const roof = mat(0xf2f6fa, 0.95);
  mesh(g, new RoundedBoxGeometry(1.7, 0.16, 4.2, 5, 0.08), roof, 0, 2.17, 0.35);
  const arm = new THREE.Group();
  arm.position.set(0, 0.64, 2.66);
  g.add(arm);
  mesh(arm, new RoundedBoxGeometry(0.035, 1.16, 0.03, 2, 0.01), dark(), 0, 0.6, 0);
  g.userData.act = (t) => {
    const u = t - spec.snow.wipe;
    // there, and back again
    const k = u < 0 ? 0 : u < 0.55 ? smooth(0, 0.55, u) : 1 - smooth(0.7, 1.25, u);
    const far = u < 0 ? 0 : u < 0.55 ? smooth(0, 0.55, u) : 1;
    uniforms.sweep.value = far * 1.02;
    uniforms.slide.value = smooth(1, 1.8, u);
    arm.rotation.z = 1.5 - 3 * k;
    sheet.position.y = 1.33 - 0.25 * smooth(1, 1.9, u);
  };
}

/** The leaflet on our visor. It belongs to the scene of the bike, where 0,0,0 is the eye. */
export function visorPaper(scene) {
  const map = leaflet();
  const g = new THREE.Group();
  const [w, h] = [0.226, 0.3];
  const sheet = new THREE.PlaneGeometry(w, h, 26, 34);
  const rest = sheet.attributes.position.clone();
  const at = sheet.attributes.position;
  const m = mesh(g, sheet, readable(map, 0.42));
  m.frustumCulled = false;
  scene.add(g);
  /** u: seconds since it hit the glass; front: where the hand is, 0 left to 1 right; pull: the hand is at work */
  return (t, { slap, wipe }, front, camera) => {
    const u = t - slap;
    const gone = t - (wipe + 1.42);
    g.visible = t > slap - 0.4 && gone < 0.35;
    if (!g.visible) return;
    g.quaternion.copy(camera.quaternion);
    const zoom = 1 / camera.zoom;
    const come = smooth(-0.4, 0, u); // out of the air
    const hold = smooth(0.12, 0.3, front) * (t > wipe ? 1 : 0); // the hand has its left edge
    const drag = t > wipe ? Math.max(0, front - 0.2) : 0;
    const hit = u > 0 ? Math.exp(-u * 9) : 0;
    const out = Math.max(0, gone);
    g.position.set((0.9 - 0.9 * come) * 0.4 + 0.004 + 0.31 * drag + 0.9 * out, (0.012 + 0.22 * (1 - come)) - 0.07 * drag * drag + 0.25 * out, -0.232 - 1.7 * (1 - come) ** 1.4).applyQuaternion(g.quaternion);
    m.scale.setScalar(zoom);
    m.rotation.set(1.6 * (1 - come), -2.2 * (1 - come), 0.045 - 1.5 * (1 - come) - 0.55 * drag);
    for (let i = 0; i < at.count; i++) {
      const [x, y] = [rest.getX(i) / w, rest.getY(i) / h]; // -0.5 to 0.5
      // pressed to the round glass; the edges are free and beat in the wind
      const rim = Math.max(Math.abs(x), Math.abs(y)) * 2;
      const loose = smooth(0.55, 1, rim);
      let z = 0.05 * x * x + 0.03 * y * y;
      z -= loose * (0.006 + 0.011 * Math.sin(t * 46 + x * 9 + y * 13) + 0.007 * Math.sin(t * 71 - x * 17 + y * 5)) * (0.55 + 2 * hit);
      z -= smooth(0.2, 0.5, x) * smooth(0.12, 0.5, y) * (0.03 + 0.018 * Math.sin(t * 31)); // one corner is up
      // a fold that never went away
      z += 0.0025 * Math.exp(-(((y + 0.02 + 0.05 * x) / 0.012) ** 2));
      // in the hand it creases and becomes narrow
      const crease = hold * (0.012 * Math.sin(y * 26 + x * 8) + 0.01 * Math.sin(y * 43 - x * 21 + 1.3)) * smooth(0.6, -0.5, x);
      const narrow = 1 - 0.42 * hold * smooth(0.5, -0.5, x);
      at.setXYZ(i, rest.getX(i) + 0.02 * hold * (0.5 - x), rest.getY(i) * narrow + 0.01 * hold * Math.sin(x * 9), z + crease - 0.03 * hold * smooth(-0.1, 0.5, x));
    }
    at.needsUpdate = true;
    sheet.computeVertexNormals();
  };
}

/** What a finger wrote on the visor: white where the glass is clear. */
export const fingerWords = () => canvas(1080, 1920, (c, w, h) => {
  c.fillStyle = '#000';
  c.fillRect(0, 0, w, h);
  c.save();
  c.translate(0, h * 0.235); // the band that the hand can reach
  c.filter = 'blur(3px)';
  write(c, w, h * 0.4, { color: '#fff', font: HAND, wide: 0.83, high: 0.34, step: 0.31, shake: 0.05, bold: 15 });
  // water runs down from the letters
  for (let i = 0; i < 13; i++) {
    const [x, y, long] = [w * (0.12 + 0.76 * dice(i + 0.2)), h * 0.4 * (0.28 + 0.62 * dice(i + 0.6)), 50 + 170 * dice(i + 0.9)];
    const q = c.createLinearGradient(0, y, 0, y + long);
    q.addColorStop(0, 'rgba(255,255,255,0)');
    q.addColorStop(0.3, 'rgba(255,255,255,.75)');
    q.addColorStop(1, 'rgba(255,255,255,.9)');
    c.fillStyle = q;
    c.fillRect(x, y, 6, long);
    c.beginPath();
    c.arc(x + 3, y + long, 6.5, 0, 7);
    c.fill();
  }
  c.restore();
});
