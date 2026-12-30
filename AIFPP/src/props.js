// Things that stand beside the road: trees, houses, rails, lamps, flags, walls and the sea.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { NOISE, V, canvas, fbm, glow, mat, mesh, rnd, rr } from './kit.js';
import { WALL, cleared } from './story.js';
import { withScan } from './surface.js';

const paint = (geometry, color) => {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.deleteAttribute('uv');
  const c = new THREE.Color(color);
  const n = g.attributes.position.count;
  g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3));
  return g;
};

export function buildProps({ scene, ride, look, place, land, sea, inTunnel, strip, flat, steel, NEAR, TUNNEL, steep, wide, m4 }) {
  const { roadX, roadY, sideRoad, bend } = ride;
  const e = new THREE.Euler();
  const qn = new THREE.Quaternion();
  const out = {};
  const night = look.night;
  /** Is this spot free? d is measured from the middle of the road, with its sign. */
  const free = (s, d) => {
    if (s > TUNNEL.from - 6 && s < TUNNEL.to + 6 && Math.abs(d) < 17) return false;
    if (sideRoad !== null && d > 0 && ((Math.abs(s - sideRoad) < 8 && d < 90) || (s < sideRoad + 60 && s > sideRoad - WALL.length && d < 10))) return false;
    if (wide && d < 0 && d > -20) return false;
    if (ride.open.some((o) => Math.abs(s - o.s) < o.half + (o.left ? 5 : 3) && (d > 0 || o.left) && Math.abs(d) < (o.left ? 140 : 24))) return false;
    if (ride.space.some((q) => s > q - 16 && s < q + 12 && d > 0 && d < 9.5)) return false;
    if (d > 0 && ride.trail && s > ride.trail.from - 25 && s < ride.trail.to + 12 && d < ride.trail.x(s) + 5.5) return false;
    if (d > 0 && ride.rail && s > ride.rail.from && Math.abs(d - ride.rail.x(s)) < 7) return false;
    if (d > 0 && ride.radars.some((r) => s > r.s - 60 && s < r.s + 3 && d < 11)) return false;
    if (ride.viaduct && s > ride.viaduct.from - 6 && s < ride.viaduct.to + 6 && Math.abs(d) < 15) return false;
    if (ride.pins && s < ride.pins.clear && s > ride.join && Math.abs(d) < 9) return false;
    if (ride.avenue && s > ride.avenue.from - 8 && s < ride.avenue.to + 8 && Math.abs(d) < 13) return false;
    if (ride.roads.length && ride.close(roadX(s) + d, -s, 1.8)) return false;
    return true;
  };

  // ------------------------------------------------------------- trees
  const summer = look.snow ? [0.13, 0.2, 0.1] : place.trees === 'dense' ? [0.25, 0.42, 0.17] : [0.2, 0.42, 0.18];
  const leaf = canvas(256, 256, (g) => {
    for (let i = 0; i < 260; i++) {
      const a = rnd() * 6.28;
      const d = Math.sqrt(rnd()) * 108;
      g.save();
      g.translate(128 + Math.cos(a) * d, 128 + Math.sin(a) * d);
      g.rotate(rnd() * 6.28);
      const [h, sat, l] = summer;
      g.fillStyle = `hsl(${(h * 360 + rr(-10, 24)).toFixed(0)},${((sat + rr(-0.1, 0.1)) * 100).toFixed(0)}%,${((l + rr(-0.03, 0.17)) * 100).toFixed(0)}%)`;
      g.beginPath();
      g.ellipse(0, 0, 11, 5, 0, 0, 7);
      g.fill();
      g.restore();
    }
  });
  const quad = new THREE.PlaneGeometry(1, 1);
  const trunk = new THREE.CylinderGeometry(0.1, 0.26, 1, 7);
  const bark = mat(look.wetRoad ? 0x2a2019 : 0x3c2c20, 1);
  const leafMat = new THREE.MeshStandardMaterial({ map: leaf, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 1 });
  /** One ready-made tree that is repeated many times. */
  const stamp = (geometry, material, items, scaleY = 1) => {
    if (!items.length) return;
    const im = new THREE.InstancedMesh(geometry, material, items.length);
    items.forEach(({ s, x, y, k }, i) => im.setMatrixAt(i, m4.makeRotationFromEuler(e.set(rr(-0.04, 0.04), rnd() * 6.28, rr(-0.04, 0.04))).scale(V(k, k * scaleY * rr(0.85, 1.15), k)).setPosition(x, y - 0.1, -s)));
    im.castShadow = true;
    im.receiveShadow = true;
    im.computeBoundingSphere();
    scene.add(im);
  };
  const one = {
    pine() {
      const parts = [paint(new THREE.CylinderGeometry(0.09, 0.2, 2, 6).translate(0, 0.8, 0), 0x3a2a1e)];
      const green = new THREE.Color(place.snow ? 0x24382e : 0x23401f);
      for (let i = 0; i < 8; i++) {
        const y = 1 + i * 0.86;
        const r = 1.75 * (1 - i / 8.7);
        const cone = new THREE.ConeGeometry(r, 1.55, 11, 2, true).translate(0, y + 0.5, 0);
        const p = cone.attributes.position;
        for (let q = 0; q < p.count; q++) {
          const edge = Math.hypot(p.getX(q), p.getZ(q)) / r;
          const a = Math.atan2(p.getZ(q), p.getX(q));
          const k = 1 + 0.24 * Math.sin(a * 5 + i * 2.1) * edge;
          p.setXYZ(q, p.getX(q) * k, p.getY(q) - 0.3 * edge * Math.abs(Math.sin(a * 5.5 + i)), p.getZ(q) * k);
        }
        cone.computeVertexNormals();
        const g = paint(cone, 0xffffff);
        const c = g.attributes.color;
        const gp = g.attributes.position;
        for (let q = 0; q < c.count; q++) {
          const edge = Math.min(1, Math.hypot(gp.getX(q), gp.getZ(q)) / r);
          const t = green.clone().multiplyScalar(0.55 + 0.75 * edge);
          if (look.snow) t.lerp(new THREE.Color(0xe8eef6), look.snow * (edge > 0.35 ? 0.72 : 0.3));
          c.setXYZ(q, t.r, t.g, t.b);
        }
        parts.push(g);
      }
      return mergeGeometries(parts);
    },
    palm() {
      const parts = [];
      let x = 0;
      for (let i = 0; i < 7; i++) {
        parts.push(paint(new THREE.CylinderGeometry(0.13, 0.17, 1.05, 8).rotateZ(-0.06).translate(x, 0.5 + i, 0), i % 2 ? 0x6a5540 : 0x5c4936));
        x += 0.02 * i;
      }
      for (let i = 0; i < 15; i++) {
        const long = 2.6;
        const frond = new THREE.PlaneGeometry(0.62, long, 4, 7).rotateX(-Math.PI / 2).translate(0, 0, -long / 2);
        const p = frond.attributes.position;
        for (let q = 0; q < p.count; q++) {
          const u = -p.getZ(q) / long;
          p.setXYZ(q, p.getX(q) * Math.sin(Math.min(1, u * 1.15 + 0.12) * 3) , 0.75 * u - 1.9 * u * u - Math.abs(p.getX(q)) * 0.75, p.getZ(q));
        }
        frond.rotateX(i % 3 ? 0.1 : -0.35).rotateY(i * 2.4).translate(x, 7, 0);
        frond.computeVertexNormals();
        parts.push(paint(frond, i % 2 ? 0x4a5c24 : 0x3b4e1f));
      }
      return mergeGeometries(parts);
    },
    cactus() {
      const parts = [new THREE.CapsuleGeometry(0.24, 2.6, 6, 14).translate(0, 1.5, 0)];
      for (const [side, y, h] of [[1, 1.2, 1], [-1, 1.65, 0.8]]) parts.push(new THREE.CapsuleGeometry(0.15, 0.5, 5, 12).rotateZ(Math.PI / 2).translate(side * 0.42, y, 0), new THREE.CapsuleGeometry(0.15, h, 5, 12).translate(side * 0.72, y + h / 2, 0));
      return mergeGeometries(parts.map((g) => paint(g, 0x4c6236)));
    },
    stone() {
      const g = mergeVertices(new THREE.IcosahedronGeometry(0.6, 3).deleteAttribute('uv').deleteAttribute('normal'));
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const k = 0.72 + 0.6 * fbm(p.getX(i) * 1.9 + 4, p.getY(i) * 1.9 + p.getZ(i) * 2.3);
        p.setXYZ(i, p.getX(i) * k * 1.2, p.getY(i) * k * 0.8, p.getZ(i) * k);
      }
      g.computeVertexNormals();
      return paint(g, look.snow > 0.6 ? 0xa9b1ba : { desert: 0x94613c, cliff: 0x8f8778, coast: 0x85796a, plain: 0x6d675e }[place.land]);
    },
  };
  const solidMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide });
  const stoneMat = withScan(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), 'rock', { size: 1.6, bumps: 1.3, grain: look.snow > 0.6 ? 0.35 : 0.85 });
  const amount = { broad: 30, dense: 150, pine: steep ? 46 : 40, palm: 9, cactus: 12, few: 5 }[place.trees];
  /** Places for `count` things beside 80 m of a road. Only our own one has no `road`. */
  let road = null;
  const spread = (s0, count, near, reach, power = 1.4) => {
    const items = [];
    for (let i = 0; i < count; i++) {
      const s = s0 + rnd() * 80;
      const side = rnd() < (steep ? 0.72 : 0.5) ? -1 : 1;
      const d = side * ((wide && side < 0 ? 14 : 0) + near + rnd() ** power * reach);
      if (road) {
        const p = road.at(s, d);
        const side = p.x - roadX(-p.z);
        if (Math.abs(side) > (wide && side < 0 ? 24 : ride.pins ? 9 : 12) && free(-p.z, side)) items.push({ s: -p.z, x: p.x, y: land(p.x, -p.z), d });
        continue;
      }
      if (!free(s, d)) continue;
      const x = roadX(s) + d;
      const y = land(x, s);
      if (place.land === 'coast' && y < sea + 3) continue;
      items.push({ s, x, y, d });
    }
    return items;
  };
  const blocks = [];
  for (let s0 = -40; s0 < NEAR + 250; s0 += 80) blocks.push([null, s0]);
  for (const r of ride.roads) if (r.name !== 'ramp') for (let u = Math.max(r.from, -160); u < Math.min(r.to, (ride.ramp?.curve ?? 1e4) + 420); u += 80) blocks.push([r, u]);
  for (const [r, s0] of blocks) {
    road = r;
    stamp((one.stoneMade ??= one.stone()), stoneMat, spread(s0, place.land === 'plain' ? 5 : 26, 7.6, 40, 1.8).map((q) => ({ ...q, k: rr(0.3, 1.5) * (Math.abs(q.d) > 14 ? 1.7 : 0.7) })));
    if (['pine', 'palm', 'cactus'].includes(place.trees)) {
      const range = { pine: [11, 85, [0.8, 1.7]], palm: [8.8, 26, [0.75, 1.15]], cactus: [9, 70, [0.7, 1.7]] }[place.trees];
      one[`${place.trees}Made`] ??= one[place.trees]();
      stamp(one[`${place.trees}Made`], solidMat, spread(s0, amount, range[0], range[1]).map((q) => ({ ...q, k: rr(...range[2]) })));
      if (place.trees !== 'palm') continue;
    }
    // leafy trees and bushes made of many small leaf cards
    const bushes = { palm: 1, cactus: 1, few: 0.85, dense: 0.25 }[place.trees] ?? 0.35;
    const items = spread(s0, place.trees === 'palm' ? 14 : amount, 7.8, place.trees === 'dense' ? 48 : 85, place.trees === 'dense' ? 1.7 : 1.4).map((q) => {
      const bush = rnd() < bushes || Math.abs(q.d) < (place.trees === 'dense' ? 9 : 11.5) + (wide && q.d < 0 ? 14 : 0);
      return { ...q, bush, k: bush ? rr(0.6, 1.3) : rr(0.75, 1.55) * (place.trees === 'dense' ? 1.6 : 1) };
    });
    if (!items.length) continue;
    const per = place.trees === 'dense' ? 24 : 30;
    const leaves = new THREE.InstancedMesh(quad, leafMat, items.length * per);
    const trunks = new THREE.InstancedMesh(trunk, bark, items.length);
    leaves.castShadow = trunks.castShadow = true;
    items.forEach(({ s, x, bush, y, k }, i) => {
      const th = bush ? 0 : rr(2.6, 3.9) * k * (place.trees === 'dense' ? 0.85 : 1);
      m4.makeScale(k, bush ? 0.001 : th * 1.4, k).setPosition(x, y + th * 0.6, -s);
      trunks.setMatrixAt(i, m4);
      for (let j = 0; j < per; j++) {
        const a = rnd() * 6.28;
        const b = Math.acos(rr(-0.6, 1));
        const d = (bush ? 0.8 : 1.75) * k * Math.cbrt(rnd());
        const z = (bush ? rr(0.7, 1.2) : rr(1.4, 2.5)) * k;
        qn.setFromEuler(e.set(rnd() * 6, rnd() * 6, rnd() * 6));
        m4.compose(V(x + Math.sin(b) * Math.cos(a) * d * 1.25, y + th + (bush ? 0.45 : 1.3) * k + Math.cos(b) * d, -s + Math.sin(b) * Math.sin(a) * d * 1.25), qn, V(z, z, z));
        leaves.setMatrixAt(i * per + j, m4);
      }
    });
    leaves.computeBoundingSphere();
    trunks.computeBoundingSphere();
    scene.add(leaves, trunks);
  }

  // ------------------------------------------------------------- houses
  if (place.houses) {
    const wood = mat(place.land === 'cliff' ? 0x5b3b25 : 0xa99a83, 0.95);
    const plaster = mat(0xd8cfbe, 0.95);
    const roof = mat(look.snow ? 0xdde5ee : place.land === 'cliff' ? 0x3c2a22 : 0x7a3b2a, 0.9, 0, { side: THREE.DoubleSide });
    const lit = look.night || look.grey || ride.plan.time === 'sunset';
    const pane = lit ? glow(0xffb45a, night ? 2.6 : 1.4) : mat(0x18222c, 0.1, 0.4);
    for (let s = 70; s < NEAR + 200; s += rr(70, 130)) {
      const side = steep || rnd() < 0.5 ? -1 : 1;
      const d = side * rr(steep ? 19 : 24, 46);
      if (!free(s, d) || (ride.roads.length && ride.close(roadX(s) + d, -s, 9)) || (ride.viaduct && s > ride.viaduct.from - 25 && s < ride.viaduct.to + 25) || (inTunnel(s) || Math.abs(s - TUNNEL.from) < 50 || Math.abs(s - TUNNEL.to) < 50)) continue;
      const x = roadX(s) + d;
      const h = new THREE.Group();
      const [w, l] = [rr(6.5, 8.5), rr(7, 10)];
      const y = Math.max(...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => land(x + (a * w) / 2, s + (b * l) / 2)));
      mesh(h, new THREE.BoxGeometry(w, 12, l), plaster, 0, -3.4, 0);
      mesh(h, new THREE.BoxGeometry(w + 0.1, 2.5, l + 0.1), wood, 0, 3.8, 0);
      const gable = new THREE.Shape().moveTo(-w / 2, 0).lineTo(w / 2, 0).lineTo(0, w * 0.32);
      mesh(h, new THREE.ExtrudeGeometry(gable, { depth: l, bevelEnabled: false }), wood, 0, 5.05, -l / 2);
      for (const q of [-1, 1]) {
        const slab = mesh(h, new THREE.BoxGeometry(w * 0.68, 0.2, l + 1.8), roof, q * w * 0.29, 5.15 + w * 0.145, 0);
        slab.rotation.z = -q * Math.atan(0.64);
        for (const floor of [0.9, 3.7]) for (const u of [-0.28, 0, 0.28]) mesh(h, new THREE.BoxGeometry(0.06, 1.15, 0.95), pane, q * (w / 2 + 0.06), floor, u * l).castShadow = false;
        for (const floor of [0.9, 3.7]) for (const u of [-0.25, 0.25]) mesh(h, new THREE.BoxGeometry(0.95, 1.15, 0.06), pane, u * w, floor, q * (l / 2 + 0.06)).castShadow = false;
      }
      mesh(h, new THREE.BoxGeometry(0.7, 2, 0.7), plaster, w * 0.2, 7, l * 0.2);
      h.position.set(x, y, -s);
      h.rotation.y = rr(-0.5, 0.5);
      scene.add(h);
    }
  }

  // ------------------------------------------------------------- rails and low walls
  const parked = ride.plan.events.includes('near-miss') || ride.space.length > 0;
  const offset = parked ? 6.9 : 5.7;
  const rail = (side, a, b, x0 = offset) => {
    if (b - a < 12) return;
    flat(strip([[side * x0, 0.42], [side * x0, 0.54], [side * (x0 - 0.07), 0.6], [side * x0, 0.67], [side * x0, 0.8]], a, b, 2, 4), steel);
    const n = Math.floor((b - a) / 4);
    const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.09, 1.05, 0.13), steel, n);
    for (let i = 0; i < n; i++) posts.setMatrixAt(i, m4.makeTranslation(roadX(a + i * 4) + side * (x0 + 0.11), roadY(a + i * 4) + 0.28, -(a + i * 4)));
    posts.castShadow = true;
    posts.computeBoundingSphere();
    scene.add(posts);
  };
  /** The parts between a and b that are not in the tunnel, at the side road or at the open bend. */
  const pieces = (side, a, b) => {
    const cuts = [[TUNNEL.from - 1, TUNNEL.to + 1]];
    if (sideRoad !== null && side > 0) cuts.push([sideRoad - WALL.length - 8, sideRoad + 70]);
    if (bend !== null && side > 0) cuts.push([bend - 12, bend + 95]);
    for (const o of ride.open) if (side > 0 || o.left) cuts.push([o.s - o.half - 1, o.s + o.half + 1]);
    if (ride.trail && side > 0) cuts.push([ride.trail.from - 6, ride.trail.to + 6]);
    cuts.push(...ride.gaps(side));
    let list = [[a, b]];
    for (const [f, t] of cuts) list = list.flatMap(([p, q]) => (t <= p || f >= q ? [[p, q]] : [[p, Math.min(q, f)], [Math.max(p, t), q]].filter(([u, v]) => v - u > 1)));
    return list;
  };
  if (steep && place.flags) {
    // low stone blocks along the drop
    const blocks = [];
    for (const [a, b] of pieces(1, -40, NEAR + 100)) for (let s = a; s < b; s += 2.6) if (!cleared(ride, s, 6) && Math.sin(s * 0.013 + 1) > -0.72) blocks.push(s);
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(0.45, 0.75, 1.5), withScan(mat(0xc9c0ac, 0.95), 'concrete', { size: 1.3 }), blocks.length);
    blocks.forEach((s, i) => im.setMatrixAt(i, m4.makeRotationY(rr(-0.06, 0.06)).setPosition(roadX(s) + offset + 0.1, roadY(s) + 0.2, -s)));
    im.castShadow = im.receiveShadow = true;
    scene.add(im);
  } else if (steep) for (const [a, b] of pieces(1, -40, NEAR + 200)) rail(1, a, b);
  else if (!wide) {
    for (let s = -20; s < NEAR; s += rr(180, 320)) for (const side of [-1, 1]) if (rnd() < 0.55) for (const [a, b] of pieces(side, s, s + rr(70, 170))) rail(side, a, b);
  } else for (const [a, b] of pieces(1, -40, NEAR + 200)) if (rnd() < 2) rail(1, a, b, 6.9);

  // ------------------------------------------------------------- poles with wires
  if (place.land === 'plain' && !wide) {
    const wood = mat(0x4a3a2c, 1);
    const wire = mat(0x15120f, 1);
    /** Old trees or a bridge are in the way of the wires. */
    const blocked = (s) => (!!ride.avenue && s + 38 > ride.avenue.from - 8 && s < ride.avenue.to + 8) || (!!ride.over && s + 38 > ride.over.s - 12 && s < ride.over.s + 12);
    for (let s = 4; s < NEAR + 120; s += 38) {
      if ((blocked(s) && blocked(s - 38)) || (s > TUNNEL.from - 45 && s < TUNNEL.to + 10) || cleared(ride, s, -9) || (ride.roads.length && ride.close(roadX(s) - 9.5, -s, 0.5))) continue;
      const x = roadX(s) - 9.5;
      const y = land(x, s);
      mesh(scene, new THREE.CylinderGeometry(0.11, 0.16, 9, 8), wood, x, y + 4.5, -s);
      mesh(scene, new THREE.BoxGeometry(2.2, 0.13, 0.13), wood, x, y + 8.3, -s);
      if ((s + 38 > TUNNEL.from - 45 && s < TUNNEL.to) || blocked(s)) continue;
      for (const o of [-1, 0, 1]) {
        const p = (q) => V(roadX(q) - 9.5 + o, land(roadX(q) - 9.5, q) + 8.42, -q);
        const [a, b] = [p(s), p(s + 38)];
        const c = a.clone().lerp(b, 0.5);
        c.y -= 0.9;
        mesh(scene, new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, c, b), 12, 0.016, 4), wire);
      }
    }
  }

  // ------------------------------------------------------------- street lamps: the light on the road is painted
  if (place.lamps) {
    const pool = canvas(256, 256, (g) => {
      const q = g.createRadialGradient(128, 128, 4, 128, 128, 126);
      q.addColorStop(0, 'rgb(255,255,255)');
      q.addColorStop(0.35, 'rgb(120,120,120)');
      q.addColorStop(1, 'rgb(0,0,0)');
      g.fillStyle = q;
      g.fillRect(0, 0, 256, 256);
    });
    const spots = [];
    const bridge = ride.over?.s ?? ride.ramp?.bridge ?? -1e4;
    for (let s = -20; s < NEAR + 400; s += 36) if (Math.abs(s - bridge) > 13) spots.push(s);
    const pole = mergeGeometries([new THREE.CylinderGeometry(0.07, 0.13, 10, 8).translate(0, 5, 0), new THREE.BoxGeometry(5, 0.09, 0.12).translate(0, 10, 0)].map((g) => paint(g, 0x55585c)));
    const poles = new THREE.InstancedMesh(pole, solidMat, spots.length);
    const heads = new THREE.InstancedMesh(new THREE.BoxGeometry(0.9, 0.1, 0.3), glow(0xffc27a, 22), spots.length * 2);
    const pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(17, 30).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: pool, color: new THREE.Color().setRGB(7, 4.9, 2.7), transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor, depthWrite: false }), spots.length * 2);
    spots.forEach((s, i) => {
      poles.setMatrixAt(i, m4.makeTranslation(roadX(s) - 6.5, roadY(s) - 0.1, -s));
      [-1, 1].forEach((side, j) => {
        heads.setMatrixAt(i * 2 + j, m4.makeTranslation(roadX(s) - 6.5 + side * 2.4, roadY(s) + 9.85, -s));
        const climb = Math.atan(roadY(s + 1) - roadY(s));
        pools.setMatrixAt(i * 2 + j, m4.makeRotationX(climb).setPosition(roadX(s) - 6.5 + side * 5.6, roadY(s) + 0.05, -s));
      });
    });
    for (const q of [poles, heads, pools]) q.frustumCulled = false;
    scene.add(poles, heads, pools);
    out.lampSpots = { step: 36, first: -20 };
  }
  if (place.skyline) {
    const lights = canvas(4096, 512, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      for (let i = 0; i < 480; i++) {
        const middle = rnd() + rnd() + rnd() - 1.5;
        const x = w * (0.5 + middle * 0.62);
        const bw = rr(16, 60);
        const bh = h * (0.08 + rnd() ** 3 * 0.8 * Math.exp(-((middle * 2.1) ** 2)));
        g.fillStyle = `rgb(${rr(14, 26) | 0},${rr(14, 24) | 0},${rr(20, 34) | 0})`;
        g.fillRect(x, h - bh, bw, bh);
        for (let y = h - bh + 3; y < h - 2; y += 5) for (let q = x + 2; q < x + bw - 2; q += 4) if (rnd() < 0.36) {
          g.fillStyle = ['#ffd9a0', '#ffe9c8', '#cfe3ff', '#ffb86a'][(rnd() * 4) | 0];
          g.globalAlpha = rr(0.25, 1);
          g.fillRect(q, y, 2, 2);
          g.globalAlpha = 1;
        }
        if (bh > h * 0.4) {
          g.fillStyle = '#ff5038';
          g.fillRect(x + bw / 2 - 1, h - bh - 8, 3, 8);
        }
      }
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2600, 300), new THREE.MeshBasicMaterial({ map: lights, transparent: true, fog: false, depthWrite: false }));
    m.material.color.setScalar(1.5);
    m.position.set(140, 118, -1250);
    m.renderOrder = -0.5;
    out.skyline = m;
  }

  // ------------------------------------------------------------- strings of small flags over the road
  if (place.flags) {
    const parts = [];
    const colors = [0x2f5fb0, 0xe9e6dc, 0xb3261e, 0x2f7d46, 0xe0b22c];
    for (let s = 90; s < NEAR; s += rr(95, 170)) {
      if ((s > TUNNEL.from - 20 && s < TUNNEL.to + 20) || (ride.pins && s < ride.pins.clear) || (ride.viaduct && s > ride.viaduct.from - 12 && s < ride.viaduct.to + 6)) continue;
      const a = V(roadX(s) - 8.5, roadY(s) + 7.6, -s);
      const b = V(roadX(s + 5) + 7.4, roadY(s) + 6.6, -s - 5);
      for (const p of [a, b]) mesh(scene, new THREE.CylinderGeometry(0.05, 0.07, 8.4, 6), bark, p.x, p.y - 4, p.z);
      const c = a.clone().lerp(b, 0.5);
      c.y -= 1.9;
      const line = new THREE.QuadraticBezierCurve3(a, c, b);
      parts.push(paint(new THREE.TubeGeometry(line, 16, 0.012, 4), 0x222222));
      for (let i = 1; i < 34; i++) {
        const p = line.getPoint(i / 34);
        parts.push(paint(new THREE.PlaneGeometry(0.36, 0.42).rotateX(rr(-0.7, 0.7)).translate(p.x, p.y - 0.22, p.z), colors[i % 5]));
      }
    }
    if (parts.length) mesh(scene, mergeGeometries(parts), solidMat).frustumCulled = false;
  }

  // ------------------------------------------------------------- side road with walls that hide it
  if (sideRoad !== null) {
    const at = (s, d) => [roadX(s) + d, roadY(sideRoad) + (roadY(s) - roadY(sideRoad)) * Math.max(0, 1 - (d - 4) / 8), -s];
    const p = [];
    const index = [];
    for (let i = 0; i <= 20; i++) for (let j = 0; j <= 6; j++) {
      const [x, y, z] = at(sideRoad - 3.2 - Math.max(0, 1.6 - i) + (6.4 + 2 * Math.max(0, 1.6 - i)) * (j / 6), 4 + i * 3);
      p.push(x, y - 0.012, z);
      if (i && j) index.push((i - 1) * 7 + j - 1, i * 7 + j - 1, (i - 1) * 7 + j, (i - 1) * 7 + j, i * 7 + j - 1, i * 7 + j);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    flat(g, mat(look.wetRoad ? 0x2e2d2c : 0x4e4a46, look.wetRoad ? 0.3 : 0.85, 0, { side: THREE.DoubleSide }));
    const brick = canvas(1024, 512, (c, w, h) => {
      c.fillStyle = '#6d6257';
      c.fillRect(0, 0, w, h);
      for (let y = 0; y < 16; y++) for (let x = -1; x < 17; x++) {
        const v = rr(0.75, 1.15);
        c.fillStyle = `rgb(${(172 * v) | 0},${(150 * v) | 0},${(126 * v) | 0})`;
        c.fillRect(x * 64 + (y % 2) * 32 + 2, y * 32 + 2, 60, 28);
      }
    });
    brick.wrapS = brick.wrapT = THREE.RepeatWrapping;
    const wallMat = mat(0xffffff, 0.95, 0, { map: brick, side: THREE.DoubleSide });
    for (const [a, b] of [[sideRoad - WALL.length, sideRoad - WALL.gap], [sideRoad + 4.6, sideRoad + 60]]) {
      const side = flat(strip([[WALL.x, -0.6], [WALL.x, 2.55], [WALL.x + 0.35, 2.55], [WALL.x + 0.35, -0.6]], a, b, 2, 5), wallMat);
      side.castShadow = true;
      for (const s of [a, b]) mesh(scene, new THREE.BoxGeometry(0.6, 3.2, 0.6), mat(0xa39480, 0.95), roadX(s) + WALL.x + 0.17, roadY(s) + 1.1, -s);
    }
  }

  // ------------------------------------------------------------- the sea
  if (place.land === 'coast') {
    const water = mat(ride.plan.time === 'sunset' ? 0x16303c : 0x0f4a63, 0.16, 0.05);
    const time = { value: 0 };
    water.onBeforeCompile = (sh) => {
      sh.uniforms.time = time;
      sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 wp;void main(){wp=(modelMatrix*vec4(position,1.)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', `${NOISE}varying vec3 wp;uniform float time;
float wave(vec2 p){return n(p*.11+time*.35)*1.5+n(p*.37-time*.6)*.55+n(p*1.1+time*.9)*.2;}void main(){`).replace('#include <normal_fragment_maps>', `
        float far=length(vViewPosition);float soft=1./(1.+far*.006);vec2 q=wp.xz;float e=.35;float c0=wave(q);
        vec3 bump=normalize(vec3(-(wave(q+vec2(e,0.))-c0)/e*.8*soft,1.,-(wave(q+vec2(0.,e))-c0)/e*.8*soft));normal=normalize((viewMatrix*vec4(bump,0.)).xyz);`)
        .replace('#include <color_fragment>', '#include <color_fragment>\nfloat foam=smoothstep(1.62,1.95,n(wp.xz*.11+time*.35)*1.5+n(wp.xz*.8+time*.5)*.6);diffuseColor.rgb+=foam*.35;');
    };
    const m = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2), water);
    m.position.set(ride.viaduct ? 2900 : 2990, sea, -500);
    m.frustumCulled = false;
    m.receiveShadow = false;
    scene.add(m);
    out.water = { mesh: m, time };
  }
  return { ...out, leafMat, bark };
}
