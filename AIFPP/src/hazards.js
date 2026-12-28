// What the scenes in incidents.js put on the road: water, oil, ice, stones, holes, a broken bridge,
// a railway crossing, road-works signs, and the wall of fog, sand or snow.
import * as THREE from 'three';
import { NOISE, V, canvas, glow, mat, mesh, rnd, rr } from './kit.js';
import { shoulder } from './story.js';
import { withScan } from './surface.js';

const MOST = 6;
/** Where the valley under a bridge begins on the left: beside a mountain the hill stays whole. */
const isSteep = (ride) => ['cliff', 'coast'].includes(ride.place.land);
const valley = (ride) => (isSteep(ride) ? -5.2 : -75);
/** Cuts the holes of the ride out of a ground material. `wide`: also the valley under a broken bridge. */
export function withHoles(material, ride, wide) {
  const list = [
    ...ride.holes.map((h) => ({ ...h, rough: Math.min(0.9, (h.x1 - h.x0) * 0.35) })),
    ...(wide ? ride.bridges.map((b) => ({ s: b.s - b.half, long: b.half * 2, x0: valley(ride), x1: 75, rough: isSteep(ride) ? 0.5 : 1.2 })) : []),
  ];
  if (!list.length) return material;
  const [a, b] = [[], []];
  for (let i = 0; i < MOST; i++) {
    const h = list[i];
    const mid = h ? h.s + h.long / 2 : -1e6;
    a.push(h ? new THREE.Vector4(ride.roadX(mid) + (h.x0 + h.x1) / 2, mid, (h.x1 - h.x0) / 2, h.long / 2) : new THREE.Vector4(0, -1e6, 0, 0));
    b.push(h ? new THREE.Vector2((ride.roadX(mid + 2) - ride.roadX(mid - 2)) / 4, h.rough) : new THREE.Vector2(0, 0));
  }
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey?.call(material) ?? '';
  material.onBeforeCompile = (s, r) => {
    Object.assign(s.uniforms, { cutA: { value: a }, cutB: { value: b } });
    s.vertexShader = 'varying vec3 cP;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ncP=(modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader = `varying vec3 cP;uniform vec4 cutA[${MOST}];uniform vec2 cutB[${MOST}];
float ch(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float cn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(ch(i),ch(i+vec2(1,0)),f.x),mix(ch(i+vec2(0,1)),ch(i+1.),f.x),f.y);}
` + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      for(int i=0;i<${MOST};i++){float ds=-cP.z-cutA[i].y,dx=cP.x-cutA[i].x-cutB[i].x*ds;float e=max(abs(dx)-cutA[i].z,abs(ds)-cutA[i].w);
        e+=((cn(cP.xz*2.3)-.5)+.45*(cn(cP.xz*7.)-.5))*cutB[i].y+cutB[i].y*.35;if(e<0.)discard;
        diffuseColor.rgb*=1.-.5*smoothstep(.35,.0,e)*step(.05,cn(cP.xz*5.));}`);
    before.call(material, s, r);
  };
  material.customProgramCacheKey = () => `${key}cut${wide}`;
  return material;
}

export function buildHazards({ scene, ride, look, steel, land }) {
  const { roadX, roadY } = ride;
  const time = { value: 0 };
  const jobs = [];
  /** A piece of surface that lies on the road. up(x, s): height above it. */
  const sheet = (p, material, up = () => 0.014, [nx, step] = [10, 0.6]) => {
    const pos = [];
    const uv = [];
    const index = [];
    const rows = Math.max(3, Math.ceil(p.long / step));
    for (let r = 0; r <= rows; r++) for (let i = 0; i <= nx; i++) {
      const s = p.s + (p.long * r) / rows;
      const x = p.x0 + ((p.x1 - p.x0) * i) / nx;
      pos.push(roadX(s) + x, roadY(s) + (Math.abs(x) > 4.1 ? shoulder(x) + 0.015 : 0) + up(x, s), -s);
      uv.push(((p.x1 - p.x0) * i) / nx, (p.long * r) / rows);
      if (r && i) {
        const q = r * (nx + 1) + i;
        index.push(q - nx - 2, q - nx - 1, q - 1, q - nx - 1, q, q - 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(index);
    g.computeVertexNormals();
    const m = mesh(scene, g, material);
    m.castShadow = false;
    m.renderOrder = 1;
    return m;
  };
  const SURFACE = {
    water: { color: look.night ? 0x0c0f13 : 0x1f262b, rough: 0.03, alpha: 0.86, bump: 0.02 },
    flood: { color: look.night ? 0x15130f : 0x4d4433, rough: 0.05, alpha: 0.95, bump: 0.05 },
    oil: { color: 0x070708, rough: 0.09, alpha: 0.92, bump: 0 },
    ice: { color: look.snow > 0.6 ? 0x5f6d7a : 0x7d8c99, rough: 0.05, alpha: 0.4, bump: 0.004 },
    gravel: { color: 0x857a6c, rough: 1, alpha: 1, bump: 0.5 },
    earth: { color: look.wetRoad ? 0x46392b : 0x7d6649, rough: 1, alpha: 1, bump: 0.25 },
  };
  const surface = (p, kind) => {
    const k = SURFACE[kind];
    const m = mat(k.color, k.rough, 0, { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    const seen = { value: 1 };
    if (p.from) jobs.push((t) => (seen.value = Math.min(1, Math.max(0, (t - p.from) / 0.35))));
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { time, seen, size: { value: new THREE.Vector2(p.x1 - p.x0, p.long) } });
      s.vertexShader = 'varying vec2 pU;varying vec3 pW;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\npU=uv;pW=position;');
      s.fragmentShader = `${NOISE}varying vec2 pU;varying vec3 pW;uniform float time,seen;uniform vec2 size;
float wave(vec2 p){return ${kind === 'gravel' || kind === 'earth' ? 'n(p*9.)+.6*n(p*23.)' : 'n(p*3.+time*.8)+.5*n(p*8.-time*1.3)'};}\n` + s.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec2 side=min(pU,size-pU);float edge=min(side.x,side.y*.8)+(fbm(pW.xz*1.1)-.55)*1.9;
          diffuseColor.a=seen*${k.alpha.toFixed(2)}*smoothstep(0.,${kind === 'gravel' ? '.9' : kind === 'ice' ? '.6' : '.14'},edge);
          ${kind === 'oil' ? 'float band=fbm(pW.xz*1.6)*9.+edge*2.;diffuseColor.rgb+=.16*(.5+.5*cos(band+vec3(0.,2.1,4.2)))*smoothstep(1.4,.1,edge);' : ''}
          ${kind === 'gravel' ? 'float grit=n(pW.xz*26.);diffuseColor.rgb*=.45+.9*grit;diffuseColor.a*=smoothstep(.12,.4,grit+.5*edge);' : ''}
          ${kind === 'earth' ? 'diffuseColor.rgb*=.6+.6*n(pW.xz*3.)+.2*n(pW.xz*17.);' : ''}
          if(diffuseColor.a<.01)discard;`)
        .replace('#include <normal_fragment_maps>', `float w0=wave(pW.xz);vec3 pb=normalize(vec3(-(wave(pW.xz+vec2(.05,0.))-w0)*${(k.bump * 20).toFixed(2)},1.,-(wave(pW.xz+vec2(0.,.05))-w0)*${(k.bump * 20).toFixed(2)}));normal=normalize((viewMatrix*vec4(pb,0.)).xyz);`);
    };
    m.customProgramCacheKey = () => `patch-${kind}`;
    return m;
  };
  const place = (m, s, x, y = 0) => {
    m.position.set(roadX(s) + x, roadY(s) + (Math.abs(x) > 4.1 ? shoulder(x) : 0) + y, -s);
    m.rotation.y = -Math.atan(roadX(s + 1) - roadX(s));
    return m;
  };

  for (const p of ride.patches) {
    if (p.kind === 'manhole') {
      const lid = canvas(256, 256, (c) => {
        c.fillStyle = '#4b4744';
        c.fillRect(0, 0, 256, 256);
        for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
          c.fillStyle = (x + y) % 2 ? '#77716b' : '#2b2826';
          c.fillRect(x * 16 + 2, y * 16 + 2, 12, 12);
        }
      });
      const g = place(new THREE.Group(), p.s + 0.45, (p.x0 + p.x1) / 2, 0.01);
      mesh(g, new THREE.CylinderGeometry(0.5, 0.5, 0.012, 40), mat(0x060606, 1));
      const cover = mesh(g, new THREE.CylinderGeometry(0.43, 0.43, 0.05, 40), mat(0xffffff, 0.5, 0.75, { map: lid }), 0.05, 0.06, 0);
      cover.rotation.set(0.05, 0.4, -0.09);
      // the wheel tips it over
      jobs.push((t) => (cover.rotation.z = -0.09 + (t > p.at ? 0.45 * Math.exp(-(t - p.at) * 3) * Math.abs(Math.cos((t - p.at) * 9)) : 0)));
      scene.add(g);
    } else if (p.kind === 'hump') {
      const m = mat(look.snow > 0.6 ? 0x8d959d : 0x3a3735, look.wetRoad ? 0.3 : 0.9);
      sheet(p, m, (x, s) => 0.13 * Math.sin(Math.min(1, Math.max(0, (s - p.s) / p.long)) * Math.PI) ** 0.8 + 0.004, [6, 0.08]);
    } else sheet(p, surface(p, p.deep ? 'flood' : p.kind), undefined, p.deep ? [20, 1] : undefined);
    if (p.kind === 'gravel') {
      const stones = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), mat(0x8c8275, 1), 620);
      const m4 = new THREE.Matrix4();
      for (let i = 0; i < 620; i++) {
        const [s, x] = [p.s + rr(0.6, p.long - 0.6), rr(p.x0 + 0.3, p.x1 + 0.7)];
        const k = 0.015 + 0.05 * rnd() ** 3;
        stones.setMatrixAt(i, m4.makeRotationY(rnd() * 6).scale(V(k * 1.3, k, k)).setPosition(roadX(s) + x, roadY(s) + (Math.abs(x) > 4.1 ? shoulder(x) : 0) + k * 0.7, -s));
      }
      stones.castShadow = stones.receiveShadow = true;
      stones.computeBoundingSphere();
      scene.add(stones);
    }
  }

  // ---------------------------------------------------------------- holes: earth walls and a dark floor
  /** Height of the ground, x metres beside the middle of the road, and of the bottom of a gap that is `deep` there. */
  const ground = (x, s) => (Math.abs(x) > 7 ? land(roadX(s) + x, s) : roadY(s) + (Math.abs(x) > 4.1 ? shoulder(x) : 0));
  const bottom = (x, s, deep) => Math.min(roadY(s) - deep, ground(x, s) - Math.min(deep, 1.5));
  /** The inside of a pit. skip: sides without a wall. */
  const pit = (h, x0, x1, s0, s1, deep, material, skip = '', floor = true) => {
    const pos = [];
    const index = [];
    const wall = (a, b, n) => {
      for (let i = 0; i <= n; i++) for (let j = 0; j <= 5; j++) {
        const s = a[1] + ((b[1] - a[1]) * i) / n;
        const x = a[0] + ((b[0] - a[0]) * i) / n;
        const top = ground(x, s) - 0.03;
        const bulge = j ? rr(-0.3, 0.3) * Math.min(1, deep / 3) : 0;
        pos.push(roadX(s) + x + bulge, top + ((bottom(x, s, deep) - top) * j) / 5, -s + bulge * 0.6);
        if (i && j) {
          const q = pos.length / 3 - 1;
          index.push(q - 7, q - 1, q - 6, q - 6, q - 1, q);
        }
      }
    };
    const n = Math.max(2, Math.ceil((s1 - s0) / 1.5));
    const w = Math.max(2, Math.ceil((x1 - x0) / 1.5));
    if (!skip.includes('l')) wall([x0, s0], [x0, s1], n);
    if (!skip.includes('r')) wall([x1, s1], [x1, s0], n);
    wall([x0, s1], [x1, s1], w);
    wall([x1, s0], [x0, s0], w);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    mesh(scene, g, material).castShadow = false;
    if (!floor) return;
    const mid = (s0 + s1) / 2;
    const bed = mesh(scene, new THREE.PlaneGeometry(x1 - x0 + 2, s1 - s0 + 1).rotateX(-Math.PI / 2), material, roadX(mid) + (x0 + x1) / 2, roadY(mid) - deep, -mid);
    bed.castShadow = false;
  };
  const rock = () => withScan(mat(look.snow > 0.6 ? 0x6b6f74 : 0x5c4c3c, 1, 0, { side: THREE.DoubleSide }), 'rock', { size: 2.2, bumps: 1.3 });
  for (const h of ride.holes) {
    const inBridge = ride.bridges.some((b) => Math.abs(b.s - h.s) < b.half);
    const m = 0.12;
    if (inBridge) pit(h, h.x0 - m, h.x1, h.s - m, h.s + h.long + m, 0.75, withScan(mat(0x8b8478, 1, 0, { side: THREE.DoubleSide }), 'concrete', { size: 1.5 }), 'r', false);
    else pit(h, h.x0 - m, h.x1 + m, h.s - m, h.s + h.long + m, h.deep, rock(), h.open ? 'r' : '');
  }

  // ---------------------------------------------------------------- the bridge
  const steep = isSteep(ride);
  const left = valley(ride) - 0.6;
  for (const b of ride.bridges) {
    const [from, to] = [b.s - b.half, b.s + b.half];
    pit(b, left, 76, from, to, b.deep, rock(), '', false);
    // the bottom of the valley follows the land down on the side of a cliff
    const pos = [];
    const index = [];
    const rows = 12;
    for (let i = 0; i <= rows; i++) for (let j = 0; j <= 60; j++) {
      const [q, x] = [from - 1 + ((to - from + 2) * i) / rows, left - 1 + (j * (79 - left)) / 60];
      pos.push(roadX(q) + x, bottom(x, q, b.deep) + 0.1, -q);
      if (i && j) {
        const k = i * 61 + j;
        index.push(k - 62, k - 61, k - 1, k - 61, k, k - 1);
      }
    }
    const bed = new THREE.BufferGeometry();
    bed.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    bed.setIndex(index);
    bed.computeVertexNormals();
    mesh(scene, bed, rock()).castShadow = false;
    if (!steep) mesh(scene, new THREE.PlaneGeometry(150, b.half * 1.1).rotateX(-Math.PI / 2), mat(look.night ? 0x070b0f : 0x26343a, 0.08), roadX(b.s), roadY(b.s) - b.deep + 0.5, -b.s).castShadow = false;
    const hole = ride.holes.find((h) => Math.abs(h.s - b.s) < b.half);
    const stone = withScan(mat(0x9a9286, 0.95), 'concrete', { size: 2 });
    for (const side of [-1, 1]) for (let s = from; s < to; s += 2) {
      const broken = side > 0 && hole && s > hole.s - 1.6 && s < hole.s + hole.long + 0.4;
      // the edge of the deck, posts and rails
      if (!broken) {
        place(mesh(scene, new THREE.BoxGeometry(0.5, 0.95, 2.04), stone), s + 1, side * 4.4, -0.42 + (Math.abs(4.4) > 4.1 ? -shoulder(4.4) : 0));
        place(mesh(scene, new THREE.BoxGeometry(0.12, 1.1, 0.12), steel), s + 1, side * 4.42, 0.55);
        for (const y of [0.55, 1.02]) place(mesh(scene, new THREE.BoxGeometry(0.07, 0.1, 2.05), steel), s + 1, side * 4.42, y);
      }
    }
    // a torn rail hangs into the hole
    if (hole) for (const [s, tilt] of [[hole.s - 0.8, 0.5], [hole.s + hole.long + 0.2, -0.45]]) place(mesh(scene, new THREE.BoxGeometry(0.07, 0.1, 2.6), steel), s, 4.5, 0.45).rotation.x = -tilt;
    for (const s of [b.s - 9, b.s + 9]) mesh(scene, new THREE.BoxGeometry(7, b.deep, 1.4), stone, roadX(s), roadY(s) - 0.9 - b.deep / 2, -s);
  }

  // ---------------------------------------------------------------- the railway crossing
  for (const c of ride.crossings) {
    const s = c.s + c.rails;
    const [x, y] = [roadX(s), roadY(s)];
    const bed = mat(look.snow > 0.6 ? 0xaab2ba : 0x5f584f, 1);
    for (const side of [-1, 1]) mesh(scene, new THREE.BoxGeometry(130, 0.3, 4), bed, x + side * 69.3, y - 0.17, -s);
    mesh(scene, new THREE.BoxGeometry(9.2, 0.1, 3.2), mat(0x3c3835, 0.9), x, y - 0.036, -s);
    const iron = mat(0x9a9590, 0.28, 0.9);
    for (const q of [-0.78, 0.78]) mesh(scene, new THREE.BoxGeometry(270, 0.1, 0.08), iron, x, y - 0.005, -s + q);
    const wood = new THREE.InstancedMesh(new THREE.BoxGeometry(0.26, 0.12, 2.5), mat(0x4a3b2e, 0.95), 300);
    for (let i = 0; i < 300; i++) wood.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x + (i % 2 ? 1 : -1) * (5 + Math.floor(i / 2) * 0.7), y - 0.04, -s));
    wood.frustumCulled = false;
    scene.add(wood);
    const stripes = canvas(512, 32, (g) => {
      for (let i = 0; i < 8; i++) {
        g.fillStyle = i % 2 ? '#c5231a' : '#f0ece2';
        g.fillRect(i * 64, 0, 64, 32);
      }
    });
    const pole = mat(0xffffff, 0.5, 0, { map: stripes, emissive: 0xffffff, emissiveMap: stripes, emissiveIntensity: 0.12 });
    for (const [at, side] of [[c.s, 1], [c.s + c.rails * 2, -1]]) {
      const g = place(new THREE.Group(), at, side * 5);
      scene.add(g);
      mesh(g, new THREE.BoxGeometry(0.4, 1.25, 0.4), mat(0x8c8f91, 0.6, 0.3), 0, 0.6, 0);
      mesh(g, new THREE.CylinderGeometry(0.06, 0.06, 3.6, 12), steel, side * 0.5, 1.8, 0);
      for (const a of [-0.62, 0.62]) mesh(g, new THREE.BoxGeometry(1.35, 0.17, 0.03), mat(0xf0ece2, 0.6), side * 0.5, 3.3, side * 0.06 + a * 0.02).rotation.z = a;
      const lamps = [-0.32, 0.32].map((q) => {
        mesh(g, new THREE.CylinderGeometry(0.2, 0.2, 0.05, 20).rotateX(Math.PI / 2), mat(0x0d0d0d, 0.8), side * 0.5 + q, 2.45, side * 0.05);
        return mesh(g, new THREE.CylinderGeometry(0.12, 0.12, 0.05, 20).rotateX(Math.PI / 2), glow(0xff1408, 0.2), side * 0.5 + q, 2.45, side * 0.09);
      });
      const arm = new THREE.Group();
      arm.position.set(0, 1.1, side * 0.24);
      g.add(arm);
      mesh(arm, new THREE.BoxGeometry(4.9, 0.13, 0.07), pole, -side * 2.4, 0, 0);
      jobs.push((t) => {
        const u = Math.min(1, Math.max(0, (t - c.close[0]) / (c.close[1] - c.close[0])));
        arm.rotation.z = -side * (1 - u ** 1.4) * 1.45;
        lamps.forEach((l, i) => (l.material.emissiveIntensity = t > c.light && ((t * 2.4) % 2 < 1) === !!i ? 26 : 0.2));
      });
    }
  }

  // ---------------------------------------------------------------- cones and signs
  const warn = (word) => canvas(512, 512, (g) => {
    const tri = (d, color) => {
      g.fillStyle = color;
      g.beginPath();
      g.moveTo(256, 14 + d * 1.9);
      g.lineTo(500 - d * 1.7, 456 - d);
      g.lineTo(12 + d * 1.7, 456 - d);
      g.fill();
    };
    tri(0, '#c5281f');
    tri(44, '#f1d23a');
    g.fillStyle = '#17150f';
    g.textAlign = 'center';
    g.font = 'bold 260px Arial';
    g.fillText(word, 256, 400);
  });
  const plate = { works: null, danger: null };
  for (const q of ride.things) {
    if (q.kind === 'cone') {
      const g = place(new THREE.Group(), q.s, q.x);
      mesh(g, new THREE.BoxGeometry(0.42, 0.04, 0.42), mat(0x1c1a19, 0.9), 0, 0.02, 0);
      mesh(g, new THREE.CylinderGeometry(0.035, 0.16, 0.66, 20), mat(0xe04a12, 0.6), 0, 0.36, 0);
      mesh(g, new THREE.CylinderGeometry(0.086, 0.122, 0.17, 20), mat(0xf2f0e8, 0.4, 0, { emissive: 0xffffff, emissiveIntensity: 0.05 }), 0, 0.4, 0);
      scene.add(g);
      continue;
    }
    plate[q.kind] ??= warn(q.kind === 'danger' ? '!' : '!');
    const g = place(new THREE.Group(), q.s, 5);
    mesh(g, new THREE.CylinderGeometry(0.04, 0.04, 2.1, 10), steel, 0, 1, -0.04);
    mesh(g, new THREE.PlaneGeometry(1.15, 1.15), new THREE.MeshStandardMaterial({ map: plate[q.kind], alphaTest: 0.5, transparent: true, roughness: 0.5, emissive: 0xffffff, emissiveMap: plate[q.kind], emissiveIntensity: 0.08 }), 0, 2, 0).castShadow = false;
    scene.add(g);
  }

  // ---------------------------------------------------------------- fog, sand, snow: it also hides the sky
  const TINT = {
    rain: [0.42, 0.47, 0.52, 0.013], fog: [0.66, 0.69, 0.72, 0.062], sand: [0.66, 0.44, 0.24, 0.05], snow: [0.8, 0.85, 0.92, 0.058], cloud: [0.95, 0.97, 1, 0.9], mud: [0.12, 0.08, 0.05, 1.2],
  };
  let dome = null;
  if (ride.veils.length) {
    dome = new THREE.Mesh(new THREE.SphereGeometry(2800, 32, 16), new THREE.MeshBasicMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false, fog: false }));
    dome.renderOrder = -0.4;
    dome.frustumCulled = false;
    scene.add(dome);
  }
  const own = scene.fog.color.clone();
  const thick = scene.fog.density;
  const light = look.night ? 0.075 : ride.plan.time === 'sunset' ? 0.72 : 0.95;
  const color = new THREE.Color();
  return {
    /** Moves everything to second t. Returns how much of the light is gone, 0 to 1. */
    update(t, eye) {
      time.value = t;
      for (const job of jobs) job(t);
      if (!dome) return 0;
      const now = ride.veil(t);
      let [density, dark, cover] = [thick, 0, 0];
      color.copy(own);
      for (const [kind, k] of Object.entries(now)) {
        if (!k) continue;
        const [r, g, b, d] = TINT[kind];
        color.lerp(new THREE.Color().setRGB(r * light, g * light, b * light), Math.min(1, k * 1.25));
        density = Math.max(density, thick + (d * (look.night ? 0.75 : 1) - thick) * k * k);
        dark = Math.max(dark, k);
        cover = Math.max(cover, Math.min(1, k * 1.15));
      }
      scene.fog.color.copy(color);
      scene.fog.density = density;
      dome.position.copy(eye);
      dome.material.color.copy(color);
      dome.material.opacity = cover * (now.rain && cover === Math.min(1, now.rain * 1.15) ? 0.94 : 1);
      dome.visible = cover > 0.002;
      return dark;
    },
  };
}
