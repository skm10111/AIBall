// Road, land, tunnel, trees and sky.
import * as THREE from 'three';
import { NOISE, V, canvas, fbm, glow, mat, mesh, rnd, rr } from './kit.js';
import { buildHazards, withHoles } from './hazards.js';
import { buildJunctions } from './junctions.js';
import { makeLand } from './land.js';
import { buildOffroad } from './offroad.js';
import { buildProps } from './props.js';
import { AREA, DEPTH } from './shadows.js';
import { cleared } from './story.js';
import { withAsphalt, withGround, withScan } from './surface.js';

export const LAMP_STEP = 11;
/** Sideways place of the other carriageway on the wide road. */
const OTHER = -13;

const vec = (a) => new THREE.Vector3(...a);
/** A photo of the sky, turned so that its sun stands where our light comes from. `most`: the brightest it may be. */
const photoSky = (look, photo, most) =>
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { photo: { value: photo }, low: { value: vec(look.fogColor) }, sun: { value: look.sun }, place: { value: V(look.photo.sun[0], look.photo.gain, most) }, tint: { value: vec(look.photo.tint) }, knee: { value: most > 10 ? 1.6 : 0.15 }, dust: { value: look.fog > 0.004 ? 0.5 : 0.1 }, flash: { value: 0 }, time: { value: 0 } },
    vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 d;uniform sampler2D photo;uniform vec3 low,sun,place,tint;uniform float dust,knee;void main(){vec3 v=normalize(d);
      float up=asin(clamp(v.y,-1.,1.))/3.14159265,x=place.x+(atan(v.x,-v.z)-atan(sun.x,-sun.z))/6.2831853;
      // the photo is the upper half of a 4096 x 2048 picture, plus 40 lines
      vec3 c=min(texture2D(photo,vec2(x,1.-(.5-max(up,-.015))*2048./1064.)).rgb*place.y*tint,vec3(place.z));
      // bright clouds keep their shape instead of glowing
      float top=max(c.r,max(c.g,c.b));if(top>.8)c*=(.8+(top-.8)/(1.+(top-.8)*knee))/top;
      c=mix(low,c,smoothstep(-.02,dust,v.y));if(v.y<0.)c=mix(c,low*.35,smoothstep(0.,-.12,v.y));gl_FragColor=vec4(c,1.);}`,
  });
const skyMaterial = (look, photo, most) => look.photo ? photoSky(look, photo, most) :
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { sun: { value: look.sun }, low: { value: vec(look.low) }, mid: { value: vec(look.mid) }, high: { value: vec(look.high) }, dark: { value: vec(look.cloudDark) }, light: { value: vec(look.cloudLight) }, glow: { value: look.glow }, disc: { value: look.grey ? 0 : look.night ? 0.06 : 1 }, cover: { value: look.cover }, stars: { value: look.night && !look.grey ? 1 : 0 }, flash: { value: 0 }, time: { value: 0 } },
    vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 d;uniform vec3 sun,low,mid,high,dark,light;uniform float glow,disc,cover,stars,flash,time;${NOISE}void main(){vec3 v=normalize(d);float y=max(v.y,0.);float s=max(dot(v,sun),0.);
  vec3 c=mix(low,mid,smoothstep(0.,.18,y));c=mix(c,high,smoothstep(.1,.6,y));
  c+=glow*(vec3(1.,.5,.18)*pow(s,7.)*.55+vec3(1.,.75,.45)*pow(s,90.)*1.2)+disc*vec3(1.,.86,.6)*smoothstep(.9993,.9997,s)*14.;
  if(stars>0.){vec2 g=v.xz/(y+.35)*150.;vec2 i=floor(g);float k=h(i);c+=stars*step(.985,k)*smoothstep(.42,.0,length(fract(g)-.5)*1.7)*vec3(.8,.88,1.)*(k-.985)*60.*smoothstep(.02,.25,y);}
  vec2 q=v.xz/(y+.13)+time*vec2(.004,.002);float f=fbm(q*.95+3.);float cl=smoothstep(.62-cover*.36,.86-cover*.2,f)*smoothstep(.015,.13,y);float e=fbm(q*.95+3.+sun.xz*.22);
  vec3 cc=mix(dark,light,clamp((f-e)*4.+.42+.4*glow*pow(s,3.),0.,1.));c=mix(c,cc,cl*.85);
  c+=flash*vec3(.75,.85,1.1)*(.35+f)*(.5+y);
  if(v.y<0.)c=mix(c,low*.35,smoothstep(0.,-.12,v.y));gl_FragColor=vec4(c,1.);}`,
  });

/** Sky and mountains are drawn after the land, only where nothing hides them. For the depth they are behind everything, however far that is. */
function farthest(object) {
  object.onBeforeRender = (renderer) => renderer.getContext().depthRange(1, 1);
  object.onAfterRender = (renderer) => renderer.getContext().depthRange(0, 1);
}

/** Strip that follows the road; `profile` lists [sideways, height] points. */
function makeStrip({ roadX, roadY }, profile, from, to, step, uvLength, shade) {
  const pos = [];
  const uv = [];
  const col = [];
  const index = [];
  const w = profile.length;
  const rows = Math.ceil((to - from) / step);
  for (let r = 0; r <= rows; r++) {
    const s = from + ((to - from) * r) / rows;
    profile.forEach(([x, y], i) => {
      pos.push(roadX(s) + x, roadY(s) + y, -s);
      uv.push(i / (w - 1), s / uvLength);
      if (shade) col.push(...shade(s, x, y));
      if (r && i) {
        const q = r * w + i;
        index.push(q - w - 1, q - w, q - 1, q - w, q, q - 1);
      }
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (shade) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

export function buildWorld(renderer, ride, look, scan) {
  const { roadX, roadY, place, wide } = ride;
  const { land, sea, inTunnel } = makeLand(ride);
  const strip = (...a) => makeStrip(ride, ...a);
  const START = -60;
  const FINISH = Math.ceil(ride.length + 650);
  const NEAR = Math.ceil(ride.length + 160); // small things end here
  const TUNNEL = ride.tunnel ?? { from: 1e7, to: 1e7 + 1 };
  const BEGIN = ride.pins ? ride.join : START; // before that the hairpins have their own road, see junctions.js
  const pieces = ride.tunnel ? [[BEGIN, TUNNEL.from], [TUNNEL.to, FINISH]] : [[BEGIN, FINISH]];
  /** The same without the long bridge: there is no earth beside the road. */
  const { viaduct } = ride;
  const banks = viaduct ? pieces.flatMap(([a, b]) => (viaduct.from > a && viaduct.to < b ? [[a, viaduct.from], [viaduct.to, b]] : [[a, b]])) : pieces;
  const steep = ['cliff', 'coast'].includes(place.land);
  const lamps = [];
  if (ride.tunnel) for (let s = TUNNEL.from + 7; s < TUNNEL.to - 3; s += LAMP_STEP) lamps.push(s);
  /** Painted light inside the tunnel: orange lamps plus daylight near both ends. */
  const tunnelLight = (s, x, y) => {
    let l = 0.02;
    const near = Math.round((s - TUNNEL.from - 7) / LAMP_STEP);
    for (let i = Math.max(0, near - 3); i <= Math.min(lamps.length - 1, near + 3); i++) for (const side of [-1, 1]) l += 1.25 / (1.6 + (lamps[i] - s) ** 2 * 0.32 + (x - side * 3.9) ** 2 * 0.5 + (y - 5.4) ** 2 * 0.3);
    const day = (look.night ? 0.01 : look.grey ? 0.35 : 0.55) * Math.exp(-(ride.lightsOff ? s - TUNNEL.from : Math.min(s - TUNNEL.from, TUNNEL.to - s)) / 9);
    return [l * 1.0 + day, l * 0.58 + day * 0.8, l * 0.24 + day * 0.66];
  };
  // the lamps can go off: everything beyond `dark` is lit only by our own headlight
  const cave = { dark: { value: 1e7 }, eye: { value: V(0, 0, 0) }, aim: { value: V(0, 0, -1) } };
  const caveMat = (options) => {
    const m = new THREE.MeshBasicMaterial(options);
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, cave);
      sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 wp;void main(){vec4 lp=vec4(position,1.);\n#ifdef USE_INSTANCING\nlp=instanceMatrix*lp;\n#endif\nwp=(modelMatrix*lp).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying vec3 wp;uniform float dark;uniform vec3 eye,aim;void main(){').replace('#include <color_fragment>', `
        vec3 plain=diffuseColor.rgb;
        #include <color_fragment>
        float off=step(dark,-wp.z);vec3 to=wp-eye;float far=length(to);float beam=smoothstep(.86,.985,dot(to/far,aim));
        vec3 head=plain*vec3(1.,.93,.8)*beam*(9./(9.+far*far*.3));diffuseColor.rgb=mix(diffuseColor.rgb,plain*.004+head,off);`);
    };
    return m;
  };
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0, look.fog);
  scene.fog.color.setRGB(...look.fogColor);
  const backdrop = new THREE.Group();
  scene.add(backdrop);
  const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(3000, 48, 32), skyMaterial(look, scan.sky, 30));
  skyMesh.renderOrder = 1;
  farthest(skyMesh);
  backdrop.add(skyMesh);
  const peaks = { cliff: 1.35, coast: 0.7, desert: 0.55, plain: 0.8 }[place.land];
  const haze = (amount, tint) => new THREE.Color().setRGB(...look.low.map((v, i) => v * amount + tint[i] * (1 - amount)));
  const lightness = look.night ? 0.02 : 0.3;
  for (const [d, height, amount, o] of [[1900, 430, look.grey ? 0.96 : 0.68, 1], [1300, 190, look.grey ? 0.9 : 0.45, 5]])
    for (const side of [1, -1]) {
      const top = (x) => (side > 0 ? 1 : 0.4) * height * peaks * (0.25 + 1.15 * fbm(x * 0.0021 + o * 9 + side + (ride.plan.seed % 50), o)) * (0.7 + 0.45 * fbm(x * 0.0045, o)) * (place.land === 'coast' ? 0.05 + 0.95 * Math.min(1, Math.max(0, (300 - x) / 700)) : 1);
      const pos = [];
      const col = [];
      const index = [];
      const base = haze(amount, [lightness * 0.8, lightness * 0.85, lightness]);
      const white = haze(amount * 0.75, look.night ? [0.05, 0.06, 0.09] : [0.95, 0.95, 1]);
      const icy = place.land === 'cliff' && !look.grey;
      const c = new THREE.Color();
      for (let i = 0; i <= 420; i++) {
        const x = -2900 + (5800 * i) / 420;
        const h = top(x);
        for (let j = 0; j <= 10; j++) {
          const y = -160 + ((h + 160) * j) / 10;
          pos.push(x, y, 0);
          const snowline = place.snow ? 0.15 : 0.62;
          c.copy(base).lerp(white, icy ? Math.min(1, Math.max(0, (y / (height * peaks) - snowline + (fbm(x * 0.006, y * 0.011) - 0.45) * 0.9) * 3)) : 0);
          c.multiplyScalar(0.86 + 0.28 * fbm(x * 0.009, y * 0.014));
          col.push(c.r, c.g, c.b);
          if (i && j) {
            const q = i * 11 + j;
            index.push(q - 12, q - 1, q - 11, q - 11, q - 1, q);
          }
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(index);
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide, depthWrite: false }));
      m.position.z = -d * side;
      m.renderOrder = o === 1 ? 2 : 3;
      farthest(m);
      backdrop.add(m);
      if (ride.join !== null) {
        // before the highway we also look to the sides
        const more = m.clone();
        farthest(more);
        more.rotation.y = -Math.PI / 2;
        more.position.set(d * side, 0, 0);
        backdrop.add(more);
      }
    }
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 48, 32), skyMaterial(look, scan.sky, 7)));
  const ground = new THREE.Mesh(new THREE.CircleGeometry(49, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(...look.low.map((v) => v * (0.12 + 0.5 * look.snow))) }));
  ground.position.y = -1.4;
  envScene.add(ground);
  const env = new THREE.PMREMGenerator(renderer).fromScene(envScene, 0.005).texture;
  scene.environment = env;
  scene.environmentIntensity = look.ambient;

  const sun = new THREE.DirectionalLight(look.light, look.power);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -AREA / 2, right: AREA / 2, top: AREA / 2, bottom: -AREA / 2, near: 1, far: 1 + DEPTH });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.05;
  sun.shadow.radius = look.soft;
  scene.add(sun, sun.target);

  // --- road ---
  const asphalt = canvas(1024, 2048, (g, w, h) => {
    g.fillStyle = look.wetRoad ? '#343434' : place.land === 'desert' ? '#57514b' : '#4b4846';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 90000; i++) {
      const v = rr(35, 135) | 0;
      g.fillStyle = `rgba(${v},${v - 2},${v - 5},.12)`; // the real grain comes from the scan
      g.fillRect(rnd() * w, rnd() * h, rr(1, 3), rr(1, 3));
    }
    for (const x of [0.17, 0.33, 0.67, 0.83]) {
      const q = g.createLinearGradient((x - 0.05) * w, 0, (x + 0.05) * w, 0);
      q.addColorStop(0, 'rgba(18,17,17,0)');
      q.addColorStop(0.5, 'rgba(18,17,17,.42)');
      q.addColorStop(1, 'rgba(18,17,17,0)');
      g.fillStyle = q;
      g.fillRect((x - 0.05) * w, 0, 0.1 * w, h);
    }
    g.strokeStyle = 'rgba(16,15,15,.5)';
    for (let k = 0; k < 6; k++) {
      g.lineWidth = rr(2, 5) * 0.45;
      g.beginPath();
      let x = rr(0.1, 0.9) * w;
      let y = rnd() * h * 0.7;
      g.moveTo(x, y);
      for (let i = 0; i < 16; i++) g.lineTo((x += rr(-22, 22)), (y += rr(15, 45)));
      g.stroke();
    }
    const line = (x, lw, c, y0, y1) => {
      g.fillStyle = c;
      g.fillRect(x * w - lw / 2, y0 * h, lw, (y1 - y0) * h);
      g.fillStyle = 'rgba(70,66,62,.55)';
      for (let i = 0; i < 260; i++) g.fillRect(x * w - lw / 2 + rnd() * lw, (y0 + rnd() * (y1 - y0)) * h, rr(1, 5), rr(1, 7));
    };
    line(0.055, 15, '#d9d5ca', 0, 1);
    line(0.945, 15, '#d9d5ca', 0, 1);
    const middle = wide ? '#d9d5ca' : '#dca428';
    line(0.5, 16, middle, 0.05, 0.3);
    line(0.5, 16, middle, 0.55, 0.8);
    if (look.snow) {
      // snow lies between the wheel tracks and at the edges
      for (let i = 0; i < 42000; i++) {
        const x = rnd();
        const track = Math.min(...[0.17, 0.33, 0.67, 0.83].map((q) => Math.abs(x - q)));
        const edge = Math.min(x, 1 - x);
        const much = (edge < 0.09 ? 1 : Math.min(1, track * 9)) * look.snow * (0.35 + 0.9 * fbm(x * 9, i % 97));
        if (rnd() > much) continue;
        g.fillStyle = `rgba(226,232,240,${rr(0.1, 0.42)})`;
        g.beginPath();
        g.ellipse(x * w, rnd() * h, rr(2, 15), rr(4, 38), 0, 0, 7);
        g.fill();
      }
    } else if (place.land === 'desert') {
      for (let i = 0; i < 9000; i++) {
        const x = rnd() < 0.5 ? rnd() ** 3 * 0.25 : 1 - rnd() ** 3 * 0.25;
        g.fillStyle = `rgba(196,146,92,${rr(0.05, 0.25)})`;
        g.fillRect(x * w, rnd() * h, rr(2, 16), rr(3, 26));
      }
    }
  });
  asphalt.wrapT = THREE.RepeatWrapping;
  const road = [[-4.2, 0], [4.2, 0]];
  const flat = (geometry, material) => {
    const m = mesh(scene, geometry, material);
    m.castShadow = false;
    m.frustumCulled = false;
    return m;
  };
  const roadMat = withHoles(withAsphalt(mat(0xffffff, look.wetRoad ? 0.24 : look.snow ? 0.6 : 0.78, 0, { map: asphalt, ...(look.wetRoad ? { clearcoat: 0.6, clearcoatRoughness: 0.12 } : {}) }), scan.asphalt, { grain: look.wetRoad ? 0.7 : 0.9, bumps: look.wetRoad ? 0.5 : 1 }), ride, false);
  const dirt = withHoles(withGround(mat(look.snow ? 0xc9d2dc : place.land === 'desert' ? 0xb58a5c : look.wetRoad ? 0x4b4034 : 0x7a6650, 1), scan, { steepness: 0 }), ride, true);
  for (const [a, b] of pieces) {
    flat(strip(road, a, b, 2, 18), roadMat);
    if (wide) {
      flat(strip([[-6.6, -0.14], [-4.1, -0.015]], a, b, 2, 8), dirt);
      flat(strip([[4.1, -0.015], [6.6, -0.14]], a, b, 2, 8), dirt);
      flat(strip([[OTHER - 4.2, 0], [OTHER + 4.2, 0]], a, b, 2, 18), roadMat);
      flat(strip([[OTHER - 6.6, -0.14], [OTHER - 4.1, -0.015]], a, b, 2, 8), dirt);
      flat(strip([[OTHER + 4.1, -0.015], [OTHER + 6.4, -0.12]], a, b, 2, 8), dirt);
    }
  }

  if (!wide) for (const [a, b] of banks) {
    flat(strip([[-6.6, -0.14], [-4.1, -0.015]], a, b, 2, 8), dirt);
    flat(strip([[4.1, -0.015], [6.6, -0.14]], a, b, 2, 8), dirt);
  }

  // --- tunnel ---
  const buildTunnel = () => {
  flat(strip(Array.from({ length: 15 }, (_, i) => [-4.2 + i * 0.6, 0]), TUNNEL.from, TUNNEL.to, 1.2, 18, (s, x, y) => tunnelLight(s, x, y).map((c) => c * 1.5)), withAsphalt(caveMat({ map: asphalt, vertexColors: true }), scan.asphalt, { grain: 0.9 }));
  const concrete = canvas(1024, 1024, (g, w, h) => {
    g.fillStyle = '#b9b2a6';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 26000; i++) {
      const v = rr(90, 215) | 0;
      g.fillStyle = `rgba(${v},${v - 5},${v - 12},.12)`;
      g.fillRect(rnd() * w, rnd() * h, rr(1, 9), rr(1, 6));
    }
    for (let i = 0; i < 90; i++) {
      g.fillStyle = `rgba(40,34,28,${rr(0.03, 0.12)})`;
      const x = rnd() < 0.5 ? rr(0, 0.3) * w : rr(0.7, 1) * w;
      g.fillRect(x, rnd() * h, rr(30, 160), rr(3, 14));
    }
    g.fillStyle = 'rgba(35,30,26,.75)';
    g.fillRect(0, 0, w, 7);
    g.fillRect(0, h / 2, w, 5);
    g.fillStyle = 'rgba(210,150,30,.85)';
    g.fillRect(w * 0.105, 0, 12, h);
    g.fillRect(w * 0.885, 0, 12, h);
  });
  concrete.wrapT = THREE.RepeatWrapping;
  const arch = [[-5.4, 0], [-5.4, 1], [-5.4, 2], [-5.4, 3.2]];
  for (let i = 1; i < 14; i++) arch.push([-5.4 * Math.cos((i / 14) * Math.PI), 3.2 + 3.5 * Math.sin((i / 14) * Math.PI)]);
  arch.push([5.4, 3.2], [5.4, 2], [5.4, 1], [5.4, 0]);
  const walls = flat(strip(arch, TUNNEL.from, TUNNEL.to, 1.2, 7, tunnelLight), withScan(caveMat({ map: concrete, vertexColors: true, side: THREE.DoubleSide }), 'concrete', { size: 3, grain: 0.6 }));
  walls.castShadow = true;
  for (const side of [-1, 1]) flat(strip(side < 0 ? [[-5.4, 0.22], [-4.25, 0.22], [-4.25, 0]] : [[4.25, 0], [4.25, 0.22], [5.4, 0.22]], TUNNEL.from, TUNNEL.to, 1.2, 4, tunnelLight), caveMat({ color: 0x9a9388, vertexColors: true }));
  const caveLamp = caveMat({ color: 0xffffff });
  caveLamp.map = null;
  caveLamp.color.setRGB(9, 4.2, 1.3);
  const lampMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.3, 0.1, 1.5), caveLamp, lamps.length * 2);
  lamps.forEach((s, i) => [-1, 1].forEach((side, k) => lampMesh.setMatrixAt(i * 2 + k, new THREE.Matrix4().makeRotationZ(side * -0.75).setPosition(roadX(s) + side * 3.75, roadY(s) + 5.55, -s))));
  scene.add(lampMesh);
  // a tunnel whose lamps go off has no light at the far end
  if (ride.lightsOff) mesh(scene, new THREE.PlaneGeometry(14, 14), new THREE.MeshBasicMaterial({ color: 0x030202, fog: false }), roadX(TUNNEL.to - 3), roadY(TUNNEL.to - 3) + 3, 3 - TUNNEL.to);
  const wallMat = withScan(mat(0xd9d0be, 0.95, 0, { side: THREE.DoubleSide }), 'concrete', { size: 4 });
  for (const s of [TUNNEL.from, TUNNEL.to]) {
    const shape = new THREE.Shape().moveTo(-20, -1).lineTo(-20, 13).lineTo(-15, 16).lineTo(15, 16).lineTo(20, 13).lineTo(20, -1).lineTo(-20, -1);
    shape.holes.push(new THREE.Path(arch.map(([x, y]) => new THREE.Vector2(x, y - (y ? 0 : 1)))));
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.9, bevelEnabled: false });
    const first = s === TUNNEL.from;
    mesh(scene, g, wallMat, roadX(s), roadY(s), -s + (first ? 0 : -0.9));
    const rim = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(arch.map(([x, y]) => V(x * 1.05, y * 1.04, 0))), 60, 0.28, 8);
    mesh(scene, rim, withScan(mat(0x857b6d, 0.95), 'concrete'), roadX(s), roadY(s), -s + (first ? 0.9 : -0.9));
  }

  };
  if (ride.tunnel) buildTunnel();

  // --- land ---
  {
    const cols = steep ? [0, 3, 6.4, 7.2, 8, 8.8, 9.6, 11, 13, 15, 17.5, 20, 23, 27, 32, 38, 46, 56, 68, 84, 105, 135, 180, 240, 330, 480, 700] : [0, 3, 6.4, 7.5, 9, 10, 12, 15, 19, 24, 31, 40, 52, 68, 90, 120, 160, 220, 320, 480, 700];
    // finer ground where the bike leaves the road
    if (ride.trail) for (let x = 7; x <= 34; x += 1.5) if (!cols.some((c) => Math.abs(c - x) < 0.6)) cols.push(x);
    if (ride.join !== null) cols.push(1000, 1450);
    cols.sort((a, b) => a - b);
    const xs = [...cols.slice(1).reverse().map((c) => -c), ...cols];
    const rows = [];
    for (let s = START - 200; s <= FINISH + 300; s += steep ? 3 : 4) rows.push(s);
    for (const b of ride.bridges) for (let s = b.s - b.half - 6; s < b.s + b.half + 6; s += 1) rows.push(s + 0.017);
    if (ride.tunnel) for (const q of [TUNNEL.from, TUNNEL.to]) rows.push(q - 0.3, q + 0.3);
    if (ride.jump) {
      const lip = ride.bikeS(ride.jump.lip);
      for (let s = lip - ride.jump.long; s < lip + 5; s += 0.8) rows.push(s + 0.013);
    }
    rows.sort((a, b) => a - b);
    /** One piece of ground. main: the columns of the pieces before and after it; at both ends the others lie on a straight line between them. */
    const piece = (xs, rows, main) => {
    const pos = [];
    const col = [];
    const index = [];
    const [green, gold, rock] = look.ground.map((q) => new THREE.Color(q));
    const white = new THREE.Color(0xdfe7f0);
    const c = new THREE.Color();
    /** Height of the ground, a little lower under the roads. */
    const deep = (x, s) => land(roadX(s) + x, s) - ((Math.abs(x) < 7 || (wide && x < 0 && x > -20 && (Math.abs(x - OTHER) < 6.8))) && !inTunnel(s) ? 0.25 : 0);
    const seam = (x, s) => {
      const i = main.findIndex((q) => q >= x);
      if (main[i] === x) return deep(x, s);
      const [a, b] = [main[i - 1], main[i]];
      return deep(a, s) + ((deep(b, s) - deep(a, s)) * (x - a)) / (b - a);
    };
    rows.forEach((s, r) =>
      xs.forEach((x, i) => {
        const wx = roadX(s) + x;
        pos.push(wx, main && (!r || r === rows.length - 1) ? seam(x, s) : deep(x, s), -s);
        c.copy(green).lerp(gold, Math.min(1, fbm(wx * 0.05, -s * 0.05) * 1.5));
        const slope = Math.min(1, Math.abs(land(wx + 1, s) - land(wx - 1, s)) * 0.45);
        c.lerp(rock, Math.abs(x) > 8 ? slope : 0);
        if (look.snow) c.lerp(white, Math.min(1, look.snow * (1.5 - slope * 0.75) * (0.55 + 0.8 * fbm(wx * 0.2, -s * 0.2))));
        if (place.land === 'coast' && land(wx, s) < sea + 2.5) c.set(0xb39a72);
        col.push(c.r, c.g, c.b);
        if (!r || !i) return;
        if (inTunnel(s) !== inTunnel(rows[r - 1]) && Math.abs(x) <= 10 && Math.abs(xs[i - 1]) <= 10) return;
        const w = xs.length;
        const q = r * w + i;
        index.push(q - w - 1, q - w, q - 1, q - w, q, q - 1);
      }),
    );
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
    };
    const soil = mat(0xffffff, look.wetRoad ? 0.8 : 1, 0, { vertexColors: true });
    // fine detail, so that slopes near the road do not look like plastic
    soil.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 wp;void main(){wp=position;');
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', NOISE + 'varying vec3 wp;void main(){').replace('#include <color_fragment>', '#include <color_fragment>\nvec2 gp=wp.xz+wp.y*vec2(.7,1.3);float near=1.-smoothstep(40.,160.,vViewPosition.z);diffuseColor.rgb*=.72+.36*n(gp*.45)+near*(.2*n(gp*2.3)-.1);');
    };
    const earth = withHoles(withGround(soil, scan), ride, true);
    // finer ground around roads that turn away from ours
    const band = ride.roads.length && ride.fine;
    if (!band) flat(piece(xs, rows), earth);
    else {
      const a = rows.findIndex((s) => s > band.from);
      const b = rows.findLastIndex((s) => s < band.to);
      const more = [...band.cols.filter((x) => !xs.some((q) => Math.abs(q - x) < 0.7)), ...xs].sort((p, q) => p - q);
      const between = [];
      for (let s = rows[a] + band.step; s < rows[b] - band.step / 2; s += band.step) between.push(s);
      flat(piece(xs, rows.slice(0, a + 1)), earth);
      flat(piece(more, [rows[a], ...between, rows[b]], xs), earth);
      flat(piece(xs, rows.slice(b)), earth);
    }
  }

  // --- grass, trees and bushes, in blocks so that far ones are skipped ---
  const blade = new THREE.BufferGeometry();
  {
    const p = [];
    const index = [];
    for (let i = 0; i < 9; i++) {
      const a = rnd() * 6.28;
      const l = rr(0.3, 0.75);
      const ox = rr(-0.18, 0.18);
      const oz = rr(-0.18, 0.18);
      const w = 0.017;
      p.push(ox - w * Math.cos(a), 0, oz - w * Math.sin(a), ox + w * Math.cos(a), 0, oz + w * Math.sin(a), ox + Math.sin(a) * l * 0.4, l, oz + Math.cos(a) * l * 0.4);
      index.push(i * 3, i * 3 + 1, i * 3 + 2);
    }
    blade.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    blade.setIndex(index);
    blade.computeVertexNormals();
  }
  const grassMat = mat(0xffffff, 0.9, 0, { side: THREE.DoubleSide });
  const m4 = new THREE.Matrix4();
  const tint = new THREE.Color();
  const grass = [];
  /** No grass on the earth track and on the railway. */
  const bare = (s, x) => cleared(ride, s, x) || (ride.roads.length > 0 && ride.close(roadX(s) + x, -s)) || [[ride.trail, 1.9], [ride.rail, 2.8]].some(([way, w]) => way && s > way.from && s < way.to && Math.abs(x - way.x(s)) < w);
  const offRoad = (s, side) => (ride.viaduct && s > ride.viaduct.from - 4 && s < ride.viaduct.to + 4) || cleared(ride, s, side * 6) || ride.gaps(side).some(([a, b]) => s > a && s < b) || (side > 0 && !!ride.trail && s > ride.trail.from - 4 && s < ride.trail.to + 4);
  const grassy = place.land !== 'desert' && !place.flags && look.snow < 0.5;
  for (let s0 = -20; grassy && s0 < NEAR; s0 += 40) {
    if (s0 > TUNNEL.from - 1 && s0 + 40 < TUNNEL.to + 1) continue;
    const count = steep ? 5000 : 9500;
    const im = new THREE.InstancedMesh(blade, grassMat, count);
    im.receiveShadow = true;
    for (let i = 0; i < count; i++) {
      const s = s0 + rnd() * 40;
      const left = rnd() < (steep ? 0.8 : 0.5);
      const x = roadX(s) + (left ? (wide ? (rnd() < 0.2 ? -rr(6, 6.6) : -19.4 - rnd() ** 1.9 * 42) : -(6.3 + rnd() ** 1.9 * (steep ? 24 : 42))) : 6.3 + rnd() ** 1.9 * (steep ? 3 : 42));
      const size = inTunnel(s) || (ride.sideRoad !== null && Math.abs(s - ride.sideRoad) < 4.5 && !left) || bare(s, x - roadX(s)) ? 0 : rr(0.7, 1.7);
      m4.makeRotationY(rnd() * 6.28).scale(V(size, size * rr(0.7, 1.2), size)).setPosition(x, land(x, s) - 0.05, -s);
      im.setMatrixAt(i, m4);
      im.setColorAt(i, tint.setHSL(rr(0.13, 0.23), rr(0.35, 0.55), rr(0.17, 0.31)));
    }
    im.computeBoundingSphere();
    im.userData.s = s0 + 20;
    grass.push(im);
    scene.add(im);
  }
  // the same beside the other roads
  for (const r of grassy ? ride.roads : []) for (let u0 = Math.max(r.from, -60); r.name !== 'ramp' && u0 < Math.min(r.to, (ride.ramp?.curve ?? 1e4) + 260); u0 += 40) {
    const list = [];
    for (let i = 0; i < 5200; i++) {
      const p = r.at(u0 + rnd() * 40, (rnd() < 0.5 ? -1 : 1) * (6.4 + rnd() ** 1.9 * 30));
      const side = p.x - roadX(-p.z);
      if ((ride.pins ? side < -30 || side > 9 : Math.abs(side) > (wide ? 60 : 45)) && !ride.close(p.x, p.z)) list.push(p);
    }
    if (!list.length) continue;
    const im = new THREE.InstancedMesh(blade, grassMat, list.length);
    im.receiveShadow = true;
    list.forEach((p, i) => {
      const size = rr(0.7, 1.7);
      im.setMatrixAt(i, m4.makeRotationY(rnd() * 6.28).scale(V(size, size * rr(0.7, 1.2), size)).setPosition(p.x, land(p.x, -p.z) - 0.05, p.z));
      im.setColorAt(i, tint.setHSL(rr(0.13, 0.23), rr(0.35, 0.55), rr(0.17, 0.31)));
    });
    im.computeBoundingSphere();
    im.userData.at = true;
    grass.push(im);
    scene.add(im);
  }
  const steel = mat(0x85837e, 0.85, 0.15, { side: THREE.DoubleSide });
  const tools = { scan, scene, ride, look, place, land, sea, inTunnel, strip, flat, steel, NEAR, FINISH, TUNNEL, steep, wide, m4 };
  const extra = buildProps(tools);
  buildJunctions({ ...tools, roadMat, dirt, ...extra });
  const offroad = buildOffroad(tools);
  const hazards = buildHazards(tools);

  // --- markers and signs ---
  const marks = [];
  for (let s = 0; s < NEAR; s += 25) if (!inTunnel(s) && !(ride.sideRoad !== null && Math.abs(s - ride.sideRoad) < 24) && !(ride.bend !== null && s > ride.bend - 4)) for (const side of [-1, 1]) if (!offRoad(s, side)) marks.push([s, side]);
  const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.95, 0.05), mat(0xd8d4c8, 0.7), marks.length);
  const eyes = new THREE.InstancedMesh(new THREE.BoxGeometry(0.07, 0.12, 0.06), glow(0xff5a20, 1.3), marks.length);
  marks.forEach(([s, side], i) => {
    posts.setMatrixAt(i, m4.makeTranslation(roadX(s) + side * 5.05, roadY(s) + 0.42, -s));
    eyes.setMatrixAt(i, m4.makeTranslation(roadX(s) + side * 5.05, roadY(s) + 0.75, -s));
  });
  posts.castShadow = true;
  scene.add(posts, eyes);
  const sign = (s, side, w, h, draw, y = 2.3) => {
    if (offRoad(s, side) || ride.radars.some((r) => s > r.s - 90 && s < r.s + 20)) return;
    const x = roadX(s) + side * 6.1;
    const base = land(x, s);
    mesh(scene, new THREE.CylinderGeometry(0.045, 0.045, y + h / 2, 10), steel, x, base + (y + h / 2) / 2, -s - 0.05);
    const face = mesh(scene, new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: canvas(512, Math.round((512 * h) / w), draw), roughness: 0.5, transparent: true, alphaTest: 0.5, emissive: 0xffffff, emissiveMap: null, emissiveIntensity: 0.05 }), x, base + y, -s);
    face.castShadow = false;
  };
  const board = (text, small) => (g, w, h) => {
    g.fillStyle = '#e8e6dc';
    g.beginPath();
    g.roundRect(0, 0, w, h, 34);
    g.fill();
    g.fillStyle = '#1f5a3c';
    g.beginPath();
    g.roundRect(12, 12, w - 24, h - 24, 26);
    g.fill();
    g.fillStyle = '#f2f0e8';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = 'bold 92px Arial';
    g.fillText(text, w / 2, small ? h * 0.36 : h / 2);
    g.font = 'bold 62px Arial';
    if (small) g.fillText(small, w / 2, h * 0.72);
  };
  const triangle = (g, w, h) => {
    g.fillStyle = '#c5281f';
    g.beginPath();
    g.moveTo(w / 2, 10);
    g.lineTo(w - 10, h - 20);
    g.lineTo(10, h - 20);
    g.fill();
    g.fillStyle = '#efece2';
    g.beginPath();
    g.moveTo(w / 2, 110);
    g.lineTo(w - 92, h - 68);
    g.lineTo(92, h - 68);
    g.fill();
    g.fillStyle = '#1b1a18';
    g.beginPath();
    g.arc(w / 2, h * 0.68, 62, Math.PI, 0);
    g.fill();
    g.fillRect(w / 2 - 62, h * 0.68, 124, 50);
  };
  if (ride.join === null) sign(62, 1, 2.1, 1.2, board(['NORTH 7', 'ROUTE 12', 'EAST 4', 'ROUTE 31'][ride.plan.seed % 4], `${40 + (ride.plan.seed % 17) * 10} km`), 2.7);
  if (ride.tunnel && TUNNEL.from > 140) sign(TUNNEL.from - 62, 1, 1.15, 1.05, triangle);
  if (ride.length > 420 && ride.join === null) sign(330 + (ride.plan.seed % 60), 1, 2.1, 1.2, board('FUEL', '9 km'), 2.7);

  return { scene, env, sun, backdrop, grass, cave, sky: skyMesh.material, land, offroad, hazards, roadMat, ...extra };
}
