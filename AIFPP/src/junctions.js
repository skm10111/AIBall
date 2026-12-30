// The roads that turn away from ours, drawn along the lines of ways.js: bridges, the loop onto the highway, the fork,
// and the avenue of old trees. Only built in rides that have one of them.
import * as THREE from 'three';
import { V, canvas, mat, mesh, rnd, rr, smooth } from './kit.js';
import { withScan } from './surface.js';
import { EXTRA } from './ways.js';

/** Where the painted lines at the edges of the asphalt are, and how thick everything new lies on the old road. */
const EDGE = 3.74;
const THICK = 0.012;
/** The extra lane: from the edge line of the road to its own edge. */
const LANE_IN = 3.55;
const LANE_OUT = 9;

/** Strip along any line. at(u, x): the place. profile: [sideways, height] points, or a function of u that gives them. across(x): where that is in the picture, 0 to 1. */
function ribbon(at, profile, from, to, step, { long = 18, across } = {}) {
  const [pos, uv, index] = [[], [], []];
  const rows = Math.max(1, Math.ceil((to - from) / step));
  for (let r = 0; r <= rows; r++) {
    const u = from + ((to - from) * r) / rows;
    const points = typeof profile === 'function' ? profile(u) : profile;
    const w = points.length;
    points.forEach(([x, y], i) => {
      const p = at(u, x);
      pos.push(p.x, p.y + y, p.z);
      uv.push(across ? across(x, i) : i / (w - 1), u / long);
      if (r && i) {
        const q = r * w + i;
        index.push(q - w - 1, q - w, q - 1, q - w, q, q - 1);
      }
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

export function buildJunctions({ scene, ride, look, place, land, flat, steel, wide, roadMat, dirt, leafMat, bark }) {
  const { ramp, fork, over, avenue, pins, viaduct } = ride;
  if (!ramp && !fork && !over && !avenue && !pins && !viaduct) return;
  const m4 = new THREE.Matrix4();
  const q4 = new THREE.Quaternion();
  const e = new THREE.Euler(0, 0, 0, 'YXZ');
  const ONE = V(1, 1, 1);
  const roads = Object.fromEntries(ride.roads.map((r) => [r.name, r]));
  const concrete = withScan(mat(look.wetRoad ? 0x8b867d : 0xb9b2a6, 0.93, 0, { side: THREE.DoubleSide }), 'concrete', { size: 3.4 });
  const paint = mat(0xcfcbc0, look.wetRoad ? 0.35 : 0.75, 0, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 });
  /** Asphalt with the lines of our own road, and asphalt without lines: a part of the same picture, there and back. */
  const lined = { across: (x) => (x + 4.2) / 8.4 };
  const middle = (a, b) => (x) => 0.09 + 0.37 * (1 - Math.abs((2 * (x - a)) / (b - a) - 1));

  const solid = (geometry, material) => {
    const m = flat(geometry, material);
    m.castShadow = true;
    return m;
  };
  /** A line of paint. x: a number, or a function of u. dash: [painted, free] metres. */
  const line = (at, x, from, to, { width = 0.13, dash, y = THICK + 0.006 } = {}) => {
    const side = typeof x === 'function' ? x : () => x;
    const profile = (u) => [[side(u) - width / 2, y], [side(u) + width / 2, y]];
    if (!dash) return void flat(ribbon(at, profile, from, to, 2), paint);
    for (let u = from; u < to; u += dash[0] + dash[1]) flat(ribbon(at, profile, u, Math.min(to, u + dash[0]), 1.5), paint);
  };
  /** Earth beside a road, down to the ground. side: -1 left, 1 right; x: the edge of the asphalt. */
  const verge = (at, side, x, from, to) => {
    const points = [[x - side * 0.1, -0.012], [x + side * 2.4, -0.14], [x + side * 4.4, -1.15]];
    flat(ribbon(at, side < 0 ? points.reverse() : points, from, to, 2, { long: 8 }), dirt);
  };
  /** Steel rail. */
  const rail = (at, x, from, to, side = Math.sign(x)) => {
    flat(ribbon(at, [[x, 0.42], [x, 0.54], [x - side * 0.07, 0.6], [x, 0.67], [x, 0.8]], from, to, 2, { long: 4 }), steel);
    const n = Math.floor((to - from) / 4) + 1;
    const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.09, 1.05, 0.13), steel, n);
    for (let i = 0; i < n; i++) {
      const p = at(from + i * 4, x + side * 0.11);
      posts.setMatrixAt(i, m4.makeRotationY(-p.heading).setPosition(p.x, p.y + 0.28, p.z));
    }
    posts.castShadow = true;
    scene.add(posts);
  };
  /** The small white posts at both sides. free(u, side): may one stand there? */
  const markers = (at, from, to, free) => {
    const list = [];
    for (let u = from; u < to; u += 25) for (const side of [-1, 1]) if (free(u, side)) list.push(at(u, side * 5.05));
    const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.95, 0.05), mat(0xd8d4c8, 0.7), list.length);
    list.forEach((p, i) => posts.setMatrixAt(i, m4.makeRotationY(-p.heading).setPosition(p.x, p.y + 0.42, p.z)));
    posts.castShadow = true;
    scene.add(posts);
  };
  /** A sign on two legs that looks at those who come along the line. */
  const sign = (at, u, x, w, h, draw, y, turn = 0) => {
    const p = at(u, x);
    const group = new THREE.Group();
    const foot = land(p.x, -p.z) - p.y - 0.3;
    for (const q of w > 1.4 ? [-w * 0.34, w * 0.34] : [0]) mesh(group, new THREE.CylinderGeometry(0.045, 0.045, y + h / 2 - foot, 10), steel, q, (y + h / 2 + foot) / 2, -0.06);
    const face = new THREE.MeshStandardMaterial({ map: canvas(512, Math.round((512 * h) / w), draw), roughness: 0.5, transparent: true, alphaTest: 0.5, emissive: 0xffffff, emissiveIntensity: 0.05 });
    mesh(group, new THREE.PlaneGeometry(w, h), face, 0, y, 0).castShadow = false;
    // its back is plain metal
    mesh(group, new THREE.PlaneGeometry(w * 0.96, h * 0.94).rotateY(Math.PI), steel, 0, y, -0.02);
    group.position.set(p.x, p.y, p.z);
    group.rotation.y = -p.heading + turn;
    scene.add(group);
  };
  const plate = (g, w, h, color) => {
    for (const [inset, c, r] of [[0, '#e8e6dc', 34], [12, color, 26]]) {
      g.fillStyle = c;
      g.beginPath();
      g.roundRect(inset, inset, w - 2 * inset, h - 2 * inset, r);
      g.fill();
    }
    g.fillStyle = g.strokeStyle = '#f2f0e8';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineCap = 'butt';
  };
  const arrow = (g, x, y, angle, size) => {
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    g.lineWidth = size * 0.24;
    g.beginPath();
    g.moveTo(0, size * 0.5);
    g.lineTo(0, -size * 0.2);
    g.stroke();
    g.beginPath();
    g.moveTo(0, -size * 0.6);
    g.lineTo(size * 0.36, -size * 0.08);
    g.lineTo(-size * 0.36, -size * 0.08);
    g.fill();
    g.restore();
  };
  /** Black and yellow: the bend goes to this side. */
  const chevron = (side) => (g, w, h) => {
    g.fillStyle = '#e2b51f';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#16140f';
    const X = (x) => (side > 0 ? x : 1 - x) * w;
    g.beginPath();
    for (const [x, y] of [[0.16, 0.08], [0.5, 0.08], [0.86, 0.5], [0.5, 0.92], [0.16, 0.92], [0.5, 0.5]]) g.lineTo(X(x), y * h);
    g.fill();
  };
  const NAMES = ['ROUTE 12', 'NORTH 7', 'ROUTE 31', 'EAST 4', 'ROUTE 8'];
  const name = (i) => NAMES[(ride.plan.seed + i) % NAMES.length];

  // ------------------------------------------------------------- bridges
  for (const { road, u0, u1, piers, left, right, tall } of ride.decks) {
    const at = road.at;
    const strip = (points) => solid(ribbon(at, points, u0, u1, 3, { long: 4 }), concrete);
    const LOW = tall ? -2.9 : -1.5; // under the beams
    for (const [a, b] of [[-left, -left + 0.45], [right - 0.45, right]]) {
      strip([[a, 0.3], [b, 0.3]]);
      strip([[a, -0.62], [a, 0.3]]);
      strip([[b, 0.3], [b, a < 0 ? -0.05 : -0.62]]);
      if (a > 0) strip([[a, -0.05], [a, 0.3]]);
    }
    strip([[-left + 0.4, -0.03], [right - 0.4, -0.03]]); // the deck beside the asphalt
    strip([[right, -0.4], [-left, -0.4]]);
    for (const x of [-left, right]) strip([[x, -0.62], [x + (x < 0 ? 0.2 : -0.2), -0.62]]);
    const beams = Math.round((left + right - 1.6) / 2.1);
    // a long bridge is one hollow box
    if (tall) for (const p of [[[-3.4, -0.4], [-2.5, LOW]], [[-2.5, LOW], [2.5, LOW]], [[2.5, LOW], [3.4, -0.4]]]) strip([p[1], p[0]]);
    else for (let i = 0; i <= beams; i++) {
      const x = -left + 0.8 + ((left + right - 1.6) * i) / beams;
      strip([[x - 0.28, -0.4], [x - 0.28, LOW]]);
      strip([[x + 0.28, LOW], [x + 0.28, -0.4]]);
      strip([[x + 0.28, LOW], [x - 0.28, LOW]]);
    }
    // low rails, so that one can see the road below
    for (const x of [-left + 0.22, right - 0.22]) {
      for (const y of [0.72, 1.02]) for (const p of [[[x - 0.035, y], [x + 0.035, y]], [[x - 0.035, y - 0.09], [x - 0.035, y]], [[x + 0.035, y], [x + 0.035, y - 0.09]]]) solid(ribbon(at, p, u0, u1, 3), steel);
      const n = Math.floor((u1 - u0) / 2) + 1;
      const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.07, 0.75, 0.1), steel, n);
      for (let i = 0; i < n; i++) {
        const p = at(u0 + ((u1 - u0) * i) / (n - 1), x);
        posts.setMatrixAt(i, m4.makeRotationY(-p.heading).setPosition(p.x, p.y + 0.66, p.z));
      }
      posts.castShadow = true;
      scene.add(posts);
    }
    const wide2 = (left + right) / 2;
    const mid = (right - left) / 2;
    const block = (u, w, h, l, top) => {
      const p = at(u, mid);
      const m = mesh(scene, new THREE.BoxGeometry(w, h, l), concrete, p.x, p.y + top - h / 2, p.z);
      m.rotation.y = -p.heading;
    };
    if (tall) for (const u of piers) {
      // tall pillars, wider at the foot
      const p = at(u, 0);
      const foot = land(p.x, -p.z) - 2;
      const top = p.y + LOW + 0.05;
      const g = new THREE.CylinderGeometry(0.7071, 0.7071 * (1 + (top - foot) * 0.009), top - foot, 4, 1).rotateY(Math.PI / 4).toNonIndexed();
      g.computeVertexNormals();
      const m = mesh(scene, g, concrete, p.x, (top + foot) / 2, p.z);
      m.scale.set(4.6, 1, 2.3);
      m.rotation.y = -p.heading;
    } else for (const u of piers) {
      const c = u + (road === roads.road ? ramp.cross : 0);
      block(c, wide2 * 2 - 0.9, 0.8, 1.15, LOW);
      const n = wide2 > 6 ? 4 : 3;
      for (let i = 0; i < n; i++) {
        const p = at(c, mid + (wide2 - 1.3) * ((2 * i) / (n - 1) - 1));
        const foot = land(p.x, -p.z) - 0.4;
        const top = p.y + LOW - 0.7;
        mesh(scene, new THREE.CylinderGeometry(0.42, 0.42, top - foot, 20), concrete, p.x, (top + foot) / 2, p.z);
      }
    }
    for (const [u, way] of [[u0, -1], [u1, 1]]) {
      block(u + way * 0.4, wide2 * 2 + 0.6, 3.2, 1, -0.05);
      // a joint of rubber and steel across the road
      flat(ribbon(at, [[-left + 0.5, 0.02], [right - 0.5, 0.02]], u - 0.14, u + 0.14, 0.3), mat(0x1b1a19, 0.7, 0.2, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 }));
    }
  }

  // ------------------------------------------------------------- over the highway, round the loop, and onto it
  if (ramp) {
    const { cross, curve, join, end } = ramp;
    const way = roads.road.at;
    const loop = ramp.line.at;
    const start = curve - 110;
    // the place where the ramp has left one road, and where it reaches the next one
    const [off, on] = [curve + 40, join - 34];
    flat(ribbon(way, [[-4.2, 0], [4.2, 0]], roads.road.from, roads.road.to, 2, lined), roadMat);
    verge(way, -1, -4.2, roads.road.from, cross - 24);
    verge(way, 1, 4.2, roads.road.from, start + 8);
    verge(way, -1, -4.2, cross + 26.5, roads.road.to);
    verge(way, 1, 4.2, off - 4, roads.road.to);

    // the extra lane becomes wider, turns into the ramp, and ends beside the highway
    const place = (u, x) => (u < join ? loop(u, x) : ride.main.at(u, x));
    const outer = (u) => LANE_IN + 0.35 + (LANE_OUT - LANE_IN - 0.35) * smooth(start, start + 28, u) * (1 - smooth(end - 52, end, u));
    flat(ribbon(place, (u) => [[LANE_IN, THICK], [(LANE_IN + outer(u)) / 2, THICK], [outer(u), THICK]], start, end, 2, { across: (x, i) => [0.09, 0.45, 0.09][i] }), roadMat);
    line(place, (u) => outer(u) - 0.32, start + 4, end - 4);
    line(place, EDGE, start + 10, curve + 16, { width: 0.2, dash: [2, 2] });
    line(place, EDGE, curve + 16, join - 12);
    line(place, EDGE, join - 12, end - 8, { width: 0.2, dash: [2, 2] });
    verge(place, 1, LANE_OUT, start + 26, cross - 24);
    verge(place, 1, LANE_OUT, cross + 26.5, join);
    verge(place, 1, LANE_OUT, join, end - 50);
    verge(place, -1, LANE_IN + 0.05, off, on);

    // rails where it goes down beside the road, and at the outside of the loop
    rail(way, -5.7, cross - 150, cross - 25);
    rail(way, 5.7, cross - 150, start - 2);
    rail(way, -5.7, cross + 27, cross + 150);
    rail(place, 10, cross + 27.5, curve + 26);
    rail(place, 1.75, off + 14, on - 34, -1);
    for (let u = off + 4; u < on - 26; u += 15) sign(place, u, 1.05, 0.62, 0.78, chevron(1), 1.35, -0.12);
    markers(way, roads.road.from, roads.road.to, (u, side) => (u < cross - 155 || u > cross + 155) && !(side > 0 && u > start - 6 && u < off + 20));
    const goal = name(0);
    sign(way, cross - 128, 6.7, 2.9, 1.5, (g, w, h) => {
      plate(g, w, h, '#1f5a3c');
      g.font = 'bold 88px Arial';
      g.fillText('HIGHWAY', w * 0.41, h * 0.34);
      g.fillText(goal.split(' ')[1], w * 0.41, h * 0.7);
      arrow(g, w * 0.84, h * 0.54, 0.75, 120);
    }, 2.5);
    sign(place, curve + 2, 10.6, 0.95, 0.95, (g, w, h) => {
      for (const [r, c] of [[0.49, '#b3231c'], [0.375, '#eceae0']]) {
        g.fillStyle = c;
        g.beginPath();
        g.arc(w / 2, h / 2, w * r, 0, 7);
        g.fill();
      }
      g.fillStyle = '#171614';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = 'bold 230px Arial';
      g.fillText('50', w / 2, h * 0.53);
    }, 2.1);
    // in the point between the road and the ramp
    sign(way, off + 9, 6.2, 1.5, 1.2, (g, w, h) => {
      plate(g, w, h, '#1f5a3c');
      g.font = 'bold 120px Arial';
      g.fillText('EXIT', w * 0.5, h * 0.3);
      arrow(g, w / 2, h * 0.7, 0.75, 130);
    }, 2.1);
    // a low wall keeps the cars away from the pillar in the middle of the highway
    const s = ramp.bridge;
    solid(ribbon(ride.main.at, [[-7.15, -0.2], [-6.9, 0.35], [-6.7, 0.85], [-6.3, 0.85], [-6.1, 0.35], [-5.85, -0.2]], s - 16, s + 16, 2, { long: 4 }), concrete);
  }

  // ------------------------------------------------------------- the road splits
  if (fork) {
    const { s, side, nose } = fork;
    const other = -side; // the other arm leaves to this side
    const road = roads.branch;
    const { roadX, roadY } = ride;
    /** The other arm, but never over the middle of our road, and at our height as long as both are together. */
    const mouth = (u, x) => {
      const p = road.at(u, x);
      const centre = road.at(u, 0);
      const near = 1 - smooth(s + 75, s + 210, u);
      const edge = roadX(-p.z) + other * LANE_IN;
      if (other * (p.x - edge) < 0) p.x = edge;
      p.y += (roadY(-p.z) - roadY(-centre.z)) * near + THICK;
      return p;
    };
    const across = Array.from({ length: 9 }, (_, i) => [-4.2 + i * 1.05, 0]);
    flat(ribbon(mouth, across, s, road.to, 2, lined), roadMat);
    const [outer, inner] = [other * 4.2, -other * 4.2];
    verge(road.at, other, outer, s, road.to);
    verge(road.at, -other, inner, nose - 4, road.to);
    // short lines where one crosses over to the other arm
    line(ride.main.at, other * EDGE, s + 8, nose - 3, { width: 0.16, dash: [1.5, 1.5] });
    markers(road.at, nose + 40, road.to, () => true);
    const [a, b] = other < 0 ? [name(1), name(0)] : [name(0), name(1)];
    sign(ride.main.at, s - 82, 6.5, 2.7, 2.1, (g, w, h) => {
      plate(g, w, h, '#1f5a3c');
      g.lineWidth = 34;
      g.beginPath();
      g.moveTo(w / 2, h - 46);
      g.lineTo(w / 2, h * 0.72);
      for (const q of [-1, 1]) {
        g.moveTo(w / 2, h * 0.75);
        g.lineTo(w / 2 + q * w * 0.17, h * 0.53);
      }
      g.stroke();
      for (const q of [-1, 1]) arrow(g, w / 2 + q * w * 0.2, h * 0.49, q * 0.72, 90);
      g.font = 'bold 45px Arial';
      g.fillText(a, w * 0.26, h * 0.17);
      g.fillText(b, w * 0.74, h * 0.17);
      g.font = '46px Arial';
      g.fillText(`${12 + (ride.plan.seed % 23)} km`, w * 0.27, h * 0.3);
      g.fillText(`${9 + (ride.plan.seed % 31)} km`, w * 0.73, h * 0.3);
    }, 2.6);
    // the point between both: two boards, one for each arm
    const middleOf = (u) => {
      const p = road.at(u, inner);
      const q = ride.main.at(-p.z, other * 4.2);
      return (p.x + q.x) / 2 - roadX(-p.z);
    };
    const u = nose + 9;
    const x = middleOf(u);
    const place = (q, w) => ride.main.at(-road.at(q, 0).z, w);
    for (const q of [-1, 1]) sign(place, u, x + q * 0.42, 0.8, 0.8, chevron(q), 1.15, 0);
    sign(place, u + 5, middleOf(u + 5), 1.9, 0.62, (g, w, h) => {
      plate(g, w, h, '#1f5a3c');
      g.font = 'bold 92px Arial';
      g.fillText(b === name(0) ? `${a}` : `${b}`, w / 2, h * 0.54);
    }, 2.3);
  }

  // ------------------------------------------------------------- another road goes over ours
  if (over) {
    const road = roads.over;
    const deck = ride.decks.at(-1);
    flat(ribbon(road.at, [[-4.2, 0], [4.2, 0]], road.from, road.to, 2, lined), roadMat);
    for (const side of [-1, 1]) {
      verge(road.at, side, side * 4.2, road.from, deck.u0 + 0.5);
      verge(road.at, side, side * 4.2, deck.u1 - 0.5, road.to);
      rail(road.at, side * 5.7, deck.u0 - 110, deck.u0 - 1);
      rail(road.at, side * 5.7, deck.u1 + 1, deck.u1 + 110);
    }
    // our own rail in front of the pillars
    const x = wide ? 6.9 : 5.7;
    rail(ride.main.at, x, over.s - 12, over.s + 12);
    if (!wide) rail(ride.main.at, -x, over.s - 12, over.s + 12);
    else solid(ribbon(ride.main.at, [[-7.15, -0.2], [-6.9, 0.35], [-6.7, 0.85], [-6.3, 0.85], [-6.1, 0.35], [-5.85, -0.2]], over.s - 16, over.s + 16, 2, { long: 4 }), concrete);
  }

  // ------------------------------------------------------------- a long bridge over a valley
  if (viaduct) {
    const { from, to, deep } = viaduct;
    const at = ride.main.at;
    const long = Math.round((to - from) / 10) * 10;
    sign(at, from - 26, 6.5, 2.3, 1.15, (g, w, h) => {
      plate(g, w, h, '#6b4423');
      g.font = 'bold 62px Arial';
      g.fillText(['WOLF VALLEY', 'MILL VALLEY', 'EAGLE BRIDGE', 'STONE VALLEY'][ride.plan.seed % 4], w / 2, h * 0.36);
      g.font = '54px Arial';
      g.fillText(`${long} m`, w / 2, h * 0.7);
    }, 2.2);
    // the steel rail begins before the bridge and ends after it
    for (const side of [-1, 1]) {
      if (side < 0) rail(at, side * 5.2, from - 22, from - 0.5);
      if (side < 0) rail(at, side * 5.2, to + 0.5, to + 22);
    }
    // a small river on the floor
    if (deep > 25) {
      const mid = (from + to) / 2;
      const bed = (u, x) => {
        const wx = ride.roadX(mid) + u;
        const s = viaduct.river(wx);
        const level = [-24, -12, 0, 12, 24].reduce((sum, q) => sum + land(wx + q, viaduct.river(wx + q)), 0) / 5;
        return { x: wx, y: level + 1.1, z: -(s - x) };
      };
      flat(ribbon(bed, [[-9, 0], [9, 0]], -190, 290, 3), mat(look.snow > 0.5 ? 0xa9bccb : 0x35545c, 0.12));
    }
  }

  // ------------------------------------------------------------- two hairpins on a mountainside
  if (pins) {
    const { bends, join, down, clear } = pins;
    const at = ride.where;
    const [one, two] = bends;
    /** The lanes are wider in the bend, as trucks need it. */
    const more = (u) => 1.1 * bends.reduce((m, b) => Math.max(m, smooth(b.from - 8, b.from + 12, u) * (1 - smooth(b.to - 12, b.to + 8, u))), 0);
    const half = (u) => 4.2 + more(u);
    const from = pins.line.from;
    flat(ribbon(at, (u) => [[-half(u), 0], [0, 0], [half(u), 0]], from, join + 0.3, 1.2, { across: (x, i) => i / 2 }), roadMat);
    for (const side of [-1, 1]) {
      const points = (u) => [[side * (half(u) - 0.1), -0.012], [side * (half(u) + 2), -0.16]];
      flat(ribbon(at, (u) => (side < 0 ? points(u).reverse() : points(u)), from, join + 0.3, 1.5, { long: 8 }), dirt);
    }
    const stone = withScan(mat(look.snow ? 0xa9aaa8 : 0xa89f90, 0.95, 0, { side: THREE.DoubleSide }), 'rock', { size: 1.5, bumps: 1.4 });
    /** The wall that holds the road on the side of the valley, with a low wall or stone blocks on top. */
    const guard = (a, b, side) => {
      const x = (u) => side * (half(u) + 1.75);
      solid(ribbon(at, (u) => [[x(u) + side * 0.2, 0], [x(u) + side * 0.55, -pins.wall - 1.6]], a, b, 1.5), stone);
      if (place.flags) {
        const n = Math.floor((b - a) / 2.6);
        const blocks = new THREE.InstancedMesh(new THREE.BoxGeometry(0.45, 0.8, 1.5), withScan(mat(0xc9c0ac, 0.95), 'concrete', { size: 1.3 }), n);
        for (let i = 0; i < n; i++) {
          const u = a + 1.3 + i * 2.6;
          const p = at(u, x(u));
          blocks.setMatrixAt(i, m4.makeRotationY(-p.heading + rr(-0.05, 0.05)).setPosition(p.x, p.y + 0.22, p.z));
        }
        blocks.castShadow = blocks.receiveShadow = true;
        scene.add(blocks);
        return;
      }
      // 60 cm high, as on old mountain roads, with gaps for the water
      for (let u = a; u < b - 2; u += 13) {
        const end = Math.min(b, u + 12.4);
        for (const [p, q] of [[[-0.2, 0.6], [0.2, 0.6]], [[-0.2, -0.5], [-0.2, 0.6]], [[0.2, 0.6], [0.2, -0.5]]]) solid(ribbon(at, (v) => [[x(v) + p[0], p[1]], [x(v) + q[0], q[1]]], u, end, 1.5), stone);
        for (const v of [u, end]) {
          const p = at(v, x(v));
          mesh(scene, new THREE.BoxGeometry(0.4, 1.1, 0.06), stone, p.x, p.y + 0.05, p.z).rotation.y = -p.heading;
        }
      }
    };
    if (down) {
      guard(-60, one.from + 2, 1);
      guard(one.from + 7, one.to + 3, -1);
      guard(one.to + 6, two.from - 1, -1);
      guard(two.from + 4, join, 1);
    } else {
      guard(-60, one.to + 1, 1);
      guard(one.to - 1, two.to + 1, -1);
      guard(two.to - 3, join, 1);
    }
    guard(join, clear, 1);
    // yellow arrows at the outside, and the number of the bend
    bends.forEach((b, i) => {
      const right = (i === 0) === down; // a bend to the right
      const out = right ? -1 : 1;
      for (const k of [0.2, 0.32, 0.44, 0.56, 0.68, 0.8]) {
        const u = b.from + (b.to - b.from) * k;
        sign(at, u, out * (half(u) + 2.5), 0.8, 0.95, chevron(right ? 1 : -1), 1.75, (right ? 1 : -1) * 0.6);
      }
      sign(at, b.from - 13, 6.9, 0.95, 0.95, (g, w, h) => {
        plate(g, w, h, '#7a2a20');
        g.font = 'bold 250px Arial';
        g.fillText(String(down ? 2 - i : i + 1), w / 2, h * 0.54);
      }, 1.75);
    });
    // before the first one: a red triangle with the shape of the road
    sign(at, one.from - 74, 6.7, 1.15, 1.05, (g, w, h) => {
      for (const [c, q] of [['#c5281f', 0], ['#efece2', 1]]) {
        g.fillStyle = c;
        g.beginPath();
        g.moveTo(w / 2, 10 + q * 100);
        g.lineTo(w - 10 - q * 82, h - 20 - q * 48);
        g.lineTo(10 + q * 82, h - 20 - q * 48);
        g.fill();
      }
      g.strokeStyle = '#1b1a18';
      g.lineWidth = 30;
      g.beginPath();
      g.moveTo(w * 0.42, h * 0.84);
      g.lineTo(w * 0.42, h * 0.62);
      g.arc(w * 0.5, h * 0.6, w * 0.08, Math.PI, 0);
      g.lineTo(w * 0.58, h * 0.78);
      g.stroke();
    }, 2.1);
    markers(at, from, one.from - 20, (u, side) => side < 0 || u < -60);
    markers(at, one.to + 12, two.from - 8, (u, side) => side > 0);
  }

  // ------------------------------------------------------------- old trees that close over the road
  if (avenue) {
    const trees = [];
    for (let s = avenue.from; s < avenue.to; s += 9.5) for (const side of [-1, 1]) {
      const at = s + rr(-1, 1);
      if (land && !ride.open.some((o) => Math.abs(at - o.s) < o.half + 2)) trees.push({ side, k: rr(0.88, 1.15), ...ride.main.at(at, side * rr(7, 7.7)) });
    }
    const PER = 200;
    const ARMS = 8;
    const half = Math.ceil(trees.length / 2);
    for (const list of [trees.slice(0, half), trees.slice(half)]) {
      if (!list.length) continue;
      const leaves = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), leafMat, list.length * PER);
      const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.27, 0.46, 1, 12).translate(0, 0.5, 0), bark, list.length);
      const arms = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.06, 0.19, 1, 7).translate(0, 0.5, 0), bark, list.length * ARMS);
      list.forEach(({ x, z, side, k }, i) => {
        const foot = land(x, -z) - 0.3;
        const fork0 = 4.4 * k; // here the arms begin
        const tip = V(x - side * 0.35, foot + fork0 + 0.4, z);
        q4.setFromUnitVectors(V(0, 1, 0), tip.clone().sub(V(x, foot, z)).normalize());
        trunks.setMatrixAt(i, m4.compose(V(x, foot, z), q4, V(k, fork0 + 0.6, k)));
        const ends = [];
        for (let j = 0; j < ARMS; j++) {
          // most arms reach over the road
          const a = (j / ARMS) * 6.28 + rr(-0.4, 0.4);
          const over = Math.max(0, -side * Math.cos(a));
          const reach = (3.1 + 3.3 * over) * k * rr(0.85, 1.1);
          const to = V(tip.x + Math.cos(a) * reach, tip.y + (rr(2.2, 3.8) + 0.5 * over) * k, tip.z + Math.sin(a) * reach * 0.95);
          ends.push(to);
          const dir = to.clone().sub(tip);
          q4.setFromUnitVectors(V(0, 1, 0), dir.clone().normalize());
          arms.setMatrixAt(i * ARMS + j, m4.compose(tip.clone().addScaledVector(dir, -0.06), q4, V(1, dir.length() * 1.05, 1)));
        }
        for (let j = 0; j < PER; j++) {
          const end = ends[j % ARMS];
          const r = 2.3 * k * Math.cbrt(rnd());
          const [a, b] = [rnd() * 6.28, Math.acos(rr(-0.55, 1))];
          const size = rr(1.2, 2.15) * k;
          const inward = rnd() < 0.35 ? rr(0.45, 0.85) : 1;
          const p = V(tip.x + (end.x - tip.x) * inward + Math.sin(b) * Math.cos(a) * r * 1.2, tip.y + (end.y - tip.y) * inward + 0.5 + Math.cos(b) * r * 0.85, tip.z + (end.z - tip.z) * inward + Math.sin(b) * Math.sin(a) * r * 1.2);
          p.y = Math.max(p.y, foot + 5.4 + size * 0.5); // a truck must fit under it
          leaves.setMatrixAt(i * PER + j, m4.compose(p, q4.setFromEuler(e.set(rnd() * 6, rnd() * 6, rnd() * 6)), ONE.clone().multiplyScalar(size)));
        }
      });
      for (const m of [leaves, trunks, arms]) {
        m.castShadow = true;
        m.receiveShadow = m !== leaves; // as for all other trees, it saves time
        m.computeBoundingSphere();
        scene.add(m);
      }
    }
  }
}
