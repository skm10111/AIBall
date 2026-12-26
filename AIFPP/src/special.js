// Classic race cars, the racing bike and the train. Every model faces -z, like the ones in traffic.js.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { V, canvas, glow, mat, mesh } from './kit.js';
import { box, capsule, smax, smin, solid } from './shapes.js';
import { cached, chrome, dark, glass, shadowUnder, wheel } from './traffic.js';

/** Paint with stickers: one picture is laid on from above, one from each side, one from behind. */
function decals(spec) {
  const light = [0xe8e0c8, 0xe0a010, 0x4aa0c8].includes(spec.color);
  const stripe = light ? '#15181c' : '#f2ecdc';
  const round = (g, x, y, r) => {
    g.fillStyle = '#f6f2e6';
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
    g.lineWidth = r * 0.07;
    g.strokeStyle = '#111';
    g.stroke();
    g.fillStyle = '#111';
    g.font = `bold ${r * 1.25}px Arial`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(spec.number, x, y + r * 0.07);
  };
  const word = (g, text, x, y, size, color = stripe) => {
    g.fillStyle = color;
    g.font = `italic bold ${size}px Arial`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, x, y);
  };
  const names = ['SPEEDWAY', 'ROCKET OIL', 'TORNADO', 'GRAND TOUR'];
  const name = names[spec.number % names.length];
  // from above: 1.8 m wide, 4.4 m long, front at the top
  const stripes = (g, w, h) => {
    g.fillStyle = stripe;
    if (spec.design === 0) for (const x of [0.36, 0.54]) g.fillRect(w * x, 0, w * 0.1, h);
    if (spec.design === 1) g.fillRect(w * 0.62, 0, w * 0.16, h);
    if (spec.design === 2) {
      g.fillRect(w * 0.4, 0, w * 0.2, h);
      g.fillStyle = '#c22018';
      g.fillRect(w * 0.47, 0, w * 0.06, h);
    }
  };
  const top = canvas(512, 1252, (g, w, h) => {
    stripes(g, w, h);
    round(g, w / 2, h * 0.2, 88);
    round(g, w / 2, h * 0.87, 92);
  });
  // from the side: 4.4 m long, 1.2 m high
  const side = canvas(2048, 558, (g, w, h) => {
    g.fillStyle = stripe;
    g.fillRect(0, h * 0.72, w, h * 0.045);
    if (spec.design === 2) g.fillRect(0, h * 0.79, w, h * 0.02);
    word(g, name, w * 0.245, h * 0.6, 58);
    word(g, 'RACING', w * 0.78, h * 0.6, 56);
    round(g, w * 0.53, h * 0.55, 118);
  });
  const back = canvas(1024, 512, (g, w, h) => {
    stripes(g, w, h);
    round(g, w / 2, h * 0.68, 105);
  });
  const paint = mat(spec.color, 0.24, 0.25, { clearcoat: 1, clearcoatRoughness: 0.04, vertexColors: true });
  paint.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { topMap: { value: top }, sideMap: { value: side }, backMap: { value: back } });
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 op,on;void main(){op=position;on=normal;');
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying vec3 op,on;uniform sampler2D topMap,sideMap,backMap;void main(){').replace('#include <color_fragment>', `#include <color_fragment>
      vec3 nn=normalize(on);vec4 st=vec4(0.);
      if(nn.y>.4)st=texture2D(topMap,vec2(op.x/1.8+.5,.5-op.z/4.4));
      else if(abs(nn.x)>.6)st=texture2D(sideMap,vec2(.5+(op.x>0.?-1.:1.)*op.z/4.4,op.y/1.2));
      else if(nn.z>.4)st=texture2D(backMap,vec2(op.x/1.7+.5,(op.y-.3)/.85));
      diffuseColor.rgb=mix(diffuseColor.rgb,st.rgb,st.a);`);
  };
  return paint;
}

/** A small race car of the sixties: long nose, round tail, low roof. */
export function racer(spec) {
  const g = new THREE.Group();
  const paint = decals(spec);
  const cabin = (p, grow = 0) => {
    const y = p[1] - 0.74;
    const side = Math.abs(p[0]) - (0.68 - 0.36 * y + grow);
    const front = -(p[2] + 0.28 - 1.1 * y) * 0.68 - grow;
    const back = (p[2] - 1.62 + 1.9 * y) * 0.46 - grow;
    const top = p[1] - (1.17 - 0.06 * (p[2] - 0.35) ** 2 + grow);
    return smax(smax(smax(side, front, 0.16), back, 0.2), smax(top, 0.6 - p[1], 0.05), 0.12);
  };
  mesh(g, cached('racer-body', () => solid((p) => {
    const x = Math.abs(p[0]);
    const q = [x + 0.075 * Math.max(0, Math.abs(p[2]) - 1.15) ** 2, p[1], p[2]];
    let d = box(q, [0, 0.5, 0], [0.78, 0.25, 2.08], 0.2);
    // wings over the wheels and a round nose
    for (const z of [-1.28, 1.24]) d = smin(d, capsule([x, p[1], p[2]], [0.64, 0.6, z - 0.32], [0.64, 0.62, z + 0.32], 0.17), 0.2);
    d = smin(d, capsule(p, [0, 0.6, -1.7], [0, 0.66, -0.4], 0.22, 0.3), 0.3);
    d = smin(d, capsule(p, [0, 0.72, 0.9], [0, 0.6, 1.75], 0.28, 0.2), 0.3);
    d = smax(d, -box(p, [0, 0.47, -2.12], [0.36, 0.09, 0.16], 0.07), 0.04);
    for (const z of [-1.28, 1.24]) d = smax(d, -(Math.hypot(p[1] - 0.32, p[2] - z) - 0.375), 0.03);
    return d;
  }, [-1, 0.16, -2.3], [1, 1.12, 2.3], 0.036, { ao: 0.1 })), paint);
  mesh(g, cached('racer-glass', () => solid((p) => cabin(p), [-0.85, 0.5, -0.7], [0.85, 1.3, 1.9], 0.032)), glass());
  mesh(g, cached('racer-roof', () => solid((p) => smax(cabin(p, 0.014), 1.1 - p[1] + 0.05 * Math.max(0, p[2] - 0.5), 0.02), [-0.85, 0.95, -0.7], [0.85, 1.35, 1.9], 0.028)), paint);
  const tube = (a, b, r) => mesh(g, new THREE.TubeGeometry(new THREE.LineCurve3(V(...a), V(...b)), 1, r, 8), paint);
  for (const s of [-1, 1]) {
    tube([s * 0.68, 0.74, -0.26], [s * 0.53, 1.12, 0.15], 0.028);
    tube([s * 0.67, 0.76, 0.72], [s * 0.53, 1.12, 0.62], 0.04);
    for (const z of [-1.28, 1.24]) {
      wheel(g, 0.32, 0.22, s * 0.7, 0.32, z);
      mesh(g, new THREE.CylinderGeometry(0.05, 0.05, 0.05, 6).rotateZ(Math.PI / 2), chrome(), s * 0.84, 0.32, z);
    }
    mesh(g, new THREE.SphereGeometry(0.105, 24, 16), glow(0xfff0cc, 16), s * 0.58, 0.62, -1.83).scale.z = 0.6;
    for (const x of [0.62, 0.45]) {
      mesh(g, new THREE.CylinderGeometry(0.068, 0.068, 0.05, 24).rotateX(Math.PI / 2), chrome(), s * x, 0.62, 2.0);
      mesh(g, new THREE.CylinderGeometry(0.054, 0.054, 0.06, 24).rotateX(Math.PI / 2), glow(0xff1c08, 1.2), s * x, 0.62, 2.01).name = 'brake';
    }
    mesh(g, new THREE.CylinderGeometry(0.045, 0.045, 0.34, 18).rotateX(Math.PI / 2), chrome(), s * 0.24, 0.28, 2.05);
    mesh(g, new THREE.CylinderGeometry(0.036, 0.036, 0.345, 18).rotateX(Math.PI / 2), dark(), s * 0.24, 0.28, 2.052);
    mesh(g, new THREE.SphereGeometry(0.075, 18, 12), chrome(), s * 0.78, 0.86, -0.72).scale.set(1, 0.8, 0.8);
  }
  // leather belts over the bonnet and a filler cap
  for (const x of [-0.3, 0.3]) mesh(g, new RoundedBoxGeometry(0.045, 0.012, 0.3, 2, 0.005), mat(0x5a3418, 0.8), x, 0.875, -1.05);
  mesh(g, new THREE.CylinderGeometry(0.07, 0.07, 0.03, 24), chrome(), 0.3, 0.905, 1.35);
  shadowUnder(g, 1.65, 2.05, -2.05);
  return g;
}

/** Racing bike with a rider who lies flat. It is only seen for a moment. */
export function superbike(spec) {
  const g = new THREE.Group();
  const paint = mat(spec.color, 0.25, 0.2, { clearcoat: 1 });
  const suit = mat(0x17181c, 0.5);
  const part = (a, b, ra, rb, m) => {
    const d = V(...b).sub(V(...a));
    const c = mesh(g, new THREE.CylinderGeometry(rb, ra, d.length(), 16), m, ...V(...a).addScaledVector(d, 0.5).toArray());
    c.quaternion.setFromUnitVectors(V(0, 1, 0), d.clone().normalize());
    mesh(g, new THREE.SphereGeometry(rb, 16, 12), m, ...b);
    mesh(g, new THREE.SphereGeometry(ra, 16, 12), m, ...a);
  };
  for (const z of [-0.7, 0.68]) {
    mesh(g, new THREE.TorusGeometry(0.25, 0.075, 14, 36).rotateY(Math.PI / 2), mat(0x111111, 0.9), 0, 0.32, z);
    mesh(g, new THREE.CylinderGeometry(0.19, 0.19, 0.05, 24).rotateZ(Math.PI / 2), mat(0x30343a, 0.4, 0.8), 0, 0.32, z);
  }
  part([0, 0.62, -0.72], [0, 0.72, 0.1], 0.15, 0.2, paint);
  part([0, 0.45, -0.35], [0, 0.42, 0.22], 0.19, 0.16, paint);
  part([0, 0.82, 0.3], [0, 0.95, 0.88], 0.1, 0.05, paint);
  part([0, 0.95, 0.42], [0, 1.08, -0.12], 0.17, 0.19, suit);
  mesh(g, new THREE.SphereGeometry(0.15, 24, 18), paint, 0, 1.14, -0.38);
  for (const s of [-1, 1]) {
    part([s * 0.12, 0.88, 0.42], [s * 0.25, 0.7, 0.02], 0.1, 0.075, suit);
    part([s * 0.25, 0.7, 0.02], [s * 0.18, 0.42, 0.4], 0.075, 0.055, suit);
    part([s * 0.17, 1.06, -0.12], [s * 0.27, 0.86, -0.52], 0.065, 0.045, suit);
  }
  mesh(g, new RoundedBoxGeometry(0.2, 0.06, 0.05, 3, 0.02), glow(0xff1c08, 5), 0, 0.93, 0.95);
  mesh(g, new RoundedBoxGeometry(0.22, 0.08, 0.05, 3, 0.02), glow(0xfff2dd, 24), 0, 0.68, -0.9);
  part([0.17, 0.42, 0.35], [0.2, 0.62, 0.85], 0.05, 0.055, chrome());
  shadowUnder(g, 0.6, 0.9, -0.9);
  return g;
}

const RED = 0x9a2a1c;
const CREAM = 0xe6dcc0;
const bogie = (g, z) => {
  const steel = mat(0x35322f, 0.7, 0.5);
  mesh(g, new THREE.BoxGeometry(2.1, 0.32, 2.9), steel, 0, 0.68, z);
  for (const q of [-0.95, 0.95]) {
    for (const s of [-1, 1]) {
      mesh(g, new THREE.CylinderGeometry(0.46, 0.46, 0.13, 32).rotateZ(Math.PI / 2), mat(0x6d6a66, 0.35, 0.9), s * 0.78, 0.46, z + q);
      mesh(g, new THREE.BoxGeometry(0.16, 0.24, 0.34), steel, s * 1.05, 0.5, z + q);
    }
    mesh(g, new THREE.CylinderGeometry(0.08, 0.08, 1.7, 10).rotateZ(Math.PI / 2), steel, 0, 0.46, z + q);
  }
};

/** Diesel engine, 17 m; the origin is its middle on top of the rails. */
export function loco() {
  const g = new THREE.Group();
  const red = mat(RED, 0.35, 0.2, { clearcoat: 0.8 });
  const cream = mat(CREAM, 0.4, 0.1, { clearcoat: 0.6 });
  const black = mat(0x191817, 0.75);
  mesh(g, new RoundedBoxGeometry(2.8, 1.35, 16.6, 4, 0.1), red, 0, 1.75, 0);
  mesh(g, new RoundedBoxGeometry(2.78, 1.45, 16.2, 5, 0.35), cream, 0, 2.95, 0.15);
  mesh(g, new THREE.BoxGeometry(2.84, 0.1, 16.62), mat(0xe0b030, 0.4), 0, 2.38, 0);
  mesh(g, new THREE.BoxGeometry(2.5, 0.35, 16.8), black, 0, 0.98, 0);
  for (const z of [-5.4, 5.4]) bogie(g, z);
  mesh(g, new RoundedBoxGeometry(1.9, 0.75, 5, 3, 0.1), black, 0, 0.62, 0);
  for (const s of [-1, 1]) {
    mesh(g, new RoundedBoxGeometry(0.05, 0.62, 1.1, 3, 0.02), glass(), s * 1.385, 2.95, -6.7);
    for (let i = 0; i < 6; i++) mesh(g, new THREE.BoxGeometry(0.05, 0.75, 1.1), mat(0x4c4a45, 0.6, 0.6), s * 1.385, 2.95, -3.6 + i * 1.7);
  }
  const face = -8.32;
  for (const x of [-0.62, 0.62]) mesh(g, new RoundedBoxGeometry(1.08, 0.72, 0.12, 3, 0.05), glass(), x, 2.95, face + 0.28);
  for (const [x, y, r] of [[-0.95, 1.75, 0.17], [0.95, 1.75, 0.17], [0, 3.5, 0.2]]) {
    mesh(g, new THREE.CylinderGeometry(r * 1.3, r * 1.3, 0.12, 28).rotateX(Math.PI / 2), chrome(), x, y, face + 0.02);
    mesh(g, new THREE.CylinderGeometry(r, r, 0.13, 28).rotateX(Math.PI / 2), glow(0xfff0d0, 45), x, y, face - 0.01);
  }
  for (let i = 0; i < 6; i++) mesh(g, new THREE.BoxGeometry(2.5 - i * 0.12, 0.07, 0.1), i % 2 ? black : mat(0xe0b030, 0.5), 0, 0.98 - i * 0.12, face - 0.12);
  for (const x of [-0.85, 0.85]) mesh(g, new THREE.CylinderGeometry(0.2, 0.2, 0.45, 20).rotateX(Math.PI / 2), black, x, 1.12, face - 0.2);
  shadowUnder(g, 2.8, 8.3, -8.3);
  return g;
}

/** Passenger carriage, 16 m, with lit windows. */
export function wagon() {
  const g = new THREE.Group();
  mesh(g, new RoundedBoxGeometry(2.75, 1.2, 15.8, 4, 0.08), mat(RED, 0.4, 0.15, { clearcoat: 0.6 }), 0, 1.7, 0);
  mesh(g, new RoundedBoxGeometry(2.74, 1.25, 15.8, 4, 0.12), mat(CREAM, 0.45, 0.1, { clearcoat: 0.5 }), 0, 2.8, 0);
  mesh(g, new RoundedBoxGeometry(2.7, 0.55, 15.7, 5, 0.26), mat(0x55534e, 0.7, 0.3), 0, 3.48, 0);
  mesh(g, new THREE.BoxGeometry(2.4, 0.35, 15.6), mat(0x191817, 0.8), 0, 0.98, 0);
  const pane = glow(0xffc070, 1.5);
  for (const s of [-1, 1]) for (let i = 0; i < 9; i++) {
    mesh(g, new RoundedBoxGeometry(0.03, 0.82, 1.18, 3, 0.012), chrome(), s * 1.375, 2.78, -6.4 + i * 1.6);
    mesh(g, new RoundedBoxGeometry(0.04, 0.72, 1.06, 3, 0.012), pane, s * 1.378, 2.78, -6.4 + i * 1.6);
  }
  for (const z of [-5.6, 5.6]) bogie(g, z);
  shadowUnder(g, 2.7, 7.9, -7.9);
  return g;
}
