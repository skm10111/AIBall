// Puts the ride together. window.draw(t) shows the picture for second t.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { buildBike } from './bike.js';
import { GRADE, makeGrade } from './grade.js';
import { NOISE, V, reseed, smooth } from './kit.js';
import { makeLook } from './look.js';
import { makeMenu } from './menu.js';
import { buildParticles } from './particles.js';
import { fingerWords, visorPaper } from './intro-models.js';
import { FPS, GO, HALF, LENGTH, WIPE, curve, makeRide, turnOf } from './story.js';
import { AREA } from './shadows.js';
import { loadScans } from './surface.js';
import { buildVehicle } from './traffic.js';
import { VISOR } from './water.js';
import { buildWeather } from './weather.js';
import { LAMP_STEP, buildWorld } from './world.js';

const plan = await fetch('/plan.json').then((r) => r.json());
const ride = makeRide(plan);
const T = { ...ride, FPS, LENGTH, TUNNEL: ride.tunnel ?? { from: 1e7, to: 1e7 + 1 }, HIT: ride.hit };
const look = makeLook(ride);
reseed(plan.seed);
const SUN = look.sun;

const [W, H] = [1080, 1920];
const SS = 1.5;
const EYE = 1.5;
const SHUTTER = 0.55 / T.FPS;
const FLIP = `varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}`;

const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
renderer.setSize(W, H);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.BasicShadowMap; // made soft in shadows.js
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.append(renderer.domElement);

const world = buildWorld(renderer, ride, look, await loadScans(look));
const { scene, env, sun, backdrop, grass, cave, sky, water, roadMat } = world;
const dry = roadMat.roughness;
if (world.skyline) backdrop.add(world.skyline);
const weather = buildWeather(scene, ride, look);
const particles = buildParticles(scene, ride, look);
const mood = makeGrade(ride);
const bike = buildBike(env, { free: ride.habits.some((h) => h.hand), palm: ride.habits.some((h) => h.hand === 'wipe'), rain: ride.rains });
bike.sun.color.set(look.light);
const paper = ride.paper && visorPaper(bike.scene);
const scribble = ride.foggy && fingerWords();
const vehicles = ride.actors.map((spec) => {
  const group = buildVehicle(spec);
  group.rotation.order = 'YXZ';
  const lit = new Set();
  group.traverse((o) => [o.material].flat().forEach((m) => m?.isMeshStandardMaterial && lit.add(m)));
  for (const m of lit) m.envMap = env;
  const brakes = [];
  group.traverse((o) => o.name === 'brake' && brakes.push(o.material));
  const wheels = [];
  group.traverse((o) => o.name === 'wheel' && wheels.push(o));
  scene.add(group);
  return { act: group.userData.act, spec, group, lit: [...lit], brakes, wheels };
});

// our own headlight, and the flash of lightning
const beam = new THREE.SpotLight(0xffe9c8, 0, 190, 0.55, 1, 0.9);
beam.map = null;
scene.add(beam, beam.target);
const bolt = new THREE.HemisphereLight(0xc8dcff, 0x39425a, 0);
scene.add(bolt);
/** How much daylight is missing: 1 at night and deep in a tunnel. */
const headlight = look.night ? 1 : look.grey ? 0.25 : 0;

const cam = new THREE.PerspectiveCamera(88, W / H, 0.12, 4000);
const rider = new THREE.PerspectiveCamera(103, W / H, 0.02, 30);
const rear = new THREE.PerspectiveCamera(34, 2, 0.5, 4000);
for (const c of [cam, rider, rear]) c.rotation.order = 'YXZ';

const slope = (f, s, h = 1) => (f(s + h) - f(s - h)) / (2 * h);
/** How steep a road is. line: as in ride.spot. */
const climbOf = (line, s) => Math.atan(slope((q) => T.spot(line, q).y, s, 2));
const wobble = (t, k) => Math.sin(t * 7.3 + k) * 0.5 + Math.sin(t * 12.1 + k * 2.3) * 0.3 + Math.sin(t * 19.7 + k * 4.1) * 0.2;

/** After the fall: the rider lies on the road and opens the eyes. 0: closed, 1: wide open. */
const lying = (t) => !!T.after && t > T.HIT;
const eyes = T.after ? curve([[0, 0], [0.15, 0], [0.7, 0.42], [1, 0.3], [1.25, 0], [1.5, 0], [2, 0.75], [2.9, 1], [3.05, 0], [3.2, 0], [3.5, 1], [4.9, 0.95], [5.05, 0.05], [5.3, 0.7], [6.1, 0.5], [7.1, 0], [8, 0]].map(([u, v]) => [T.after.from + u, v])) : () => 1;
/** Where the bike and the head are at second t. */
function pose(t) {
  if (lying(t)) {
    const u = t - T.after.from;
    return { s: T.downS, v: 0, x: 1.35, tuck: 0, down: 0, lean: 0, heading: -Math.atan(slope(T.roadX, T.downS)), climb: Math.atan(slope(T.roadY, T.downS, 2)), fall: 0, dive: 0, buzz: 0, y: 0.34 + 0.012 * Math.sin(u * 2.4) + 0.05 * smooth(1.2, 2.4, u) };
  }
  const s = T.bikeS(t);
  const v = T.speedKmh(t) / 3.6;
  const x = T.bikeX(t);
  const side = (q) => T.roadX(T.bikeS(q)) + T.bikeX(q);
  const lean = Math.max(-0.4, Math.min(0.4, -T.push(t))) * smooth(4, 12, v);
  const drift = (T.bikeX(t + 0.05) - T.bikeX(t - 0.05)) / 0.1;
  const heading = -T.where(s).heading - Math.atan(drift / Math.max(6, v)) * 0.8;
  const pathHeading = -Math.atan((side(t + 0.05) - side(t - 0.05)) / Math.max(0.01, T.bikeS(t + 0.05) - T.bikeS(t - 0.05)));
  // off the road and in the air the bike follows its own way up and down
  const lift = T.lift(t);
  const up = v > 2 ? Math.atan((T.lift(t + 0.06) - T.lift(t - 0.06)) / (0.12 * v)) * 0.75 : 0;
  // a fall to one side, or over the handlebar
  const down = T.tumble && !T.tumble.over ? smooth(T.tumble.from, T.tumble.from + 0.5, t) : 0;
  const over = T.tumble?.over ? smooth(T.tumble.from, T.tumble.from + 0.62, t) : 0;
  const tuck = T.tuck(t) * (1 - down);
  const climb = climbOf(undefined, s) + up;
  const brake = (T.speedKmh(t + 0.1) - T.speedKmh(t - 0.1)) / 3.6 / 0.2; // m/s²
  const running = T.running ? 1 : smooth(0.15, 0.4, t);
  const buzz = running * (0.35 + v / 40) * (T.fade && t > T.fade[0] ? 0.8 : 1);
  const fall = T.fall(t);
  const air = T.drop ? smooth(T.drop.from, T.drop.from + 0.25, t) : 0;
  return { s, v, x, tuck, down, over, way: T.tumble?.way ?? 1, lean: lean * (1 - air) + air * 0.32 * smooth(T.drop?.from ?? 0, T.hit, t), heading: air ? pathHeading : heading, climb: climb * (1 - air), fall, dive: Math.max(-0.05, Math.min(0.02, brake * 0.0045)), buzz, y: (EYE - 0.24 * tuck) * (1 - down) + 0.5 * down + 0.4 * Math.sin(over * Math.PI) - 0.75 * over ** 3 + lift + T.bump(t) * (1 - air) - fall + buzz * 0.007 * wobble(t, 1) - Math.abs(lean) * 0.12 };
}
function aim(camera, t) {
  const p = pose(t);
  if (lying(t)) {
    const u = t - T.after.from;
    camera.zoom = 1.2 + 0.35 * smooth(1.3, 2.6, u) - 0.35 * smooth(3.6, 5, u);
    camera.updateProjectionMatrix();
    camera.position.set(T.roadX(p.s) + p.x, T.roadY(p.s) + p.y, -p.s);
    // the head lies on its side; it lifts a little, and the eyes follow the deer
    camera.rotation.set(p.climb + 0.2 + 0.1 * smooth(1.3, 2.6, u) - 0.16 * smooth(3.6, 5, u) + 0.02 * wobble(t * 0.18, 3), p.heading + 0.03 * wobble(t * 0.16, 8) + 0.3 * smooth(4.4, 6.6, u), 1.12 - 0.3 * smooth(1.4, 2.6, u) + 0.02 * Math.sin(u * 1.2));
    camera.updateMatrixWorld();
    return p;
  }
  camera.zoom = T.zoom(t) * (1 - 0.1 * p.tuck);
  camera.updateProjectionMatrix();
  const at = T.where(p.s, p.x);
  camera.position.set(at.x, at.y + p.y, at.z);
  const gust = T.gust(t) + (plan.weather === 'wind' || plan.weather === 'storm' ? 0.22 * Math.sin(t * 0.9) * Math.sin(t * 2.3 + 1) : 0);
  const jolt = (T.bump(t + 0.03) - T.bump(t - 0.03)) * 0.7;
  camera.rotation.set(T.headPitch(t) + 0.05 * p.tuck + p.climb + p.dive + jolt - 0.72 * (p.over ?? 0) + p.buzz * 0.0022 * wobble(t, 5), p.heading + T.headYaw(t) + p.buzz * 0.0022 * wobble(t, 9), p.lean * 0.55 - 1.15 * p.down * p.way + 0.55 * p.over + gust * 0.05 + p.buzz * 0.0015 * wobble(t, 3));
  camera.updateMatrixWorld();
  return p;
}
function place(group, spec, t) {
  const s = spec.s(t);
  const x = spec.x(t);
  if (spec.twist) {
    const road = Math.abs(x) < 4.2 ? 0 : -0.1;
    group.position.set(T.roadX(s) + x, T.roadY(s) + road + (spec.y?.(t) ?? 0), -s);
    group.rotation.set(...spec.twist(t));
    return;
  }
  const turn = turnOf(spec, t);
  const hop = spec.hop ? Math.abs(Math.sin((spec.hop - t) * 4.2 + 0.7)) * 0.75 : 0;
  const at = T.spot(spec.line, s, x);
  group.position.set(at.x, at.y + (spec.y ? spec.y(t) : hop), at.z);
  if (spec.spin) {
    group.rotation.set(-t * spec.spin, t * spec.spin * 0.6, 0);
    return;
  }
  if (spec.side) {
    group.rotation.set(spec.hop ? Math.cos((spec.hop - t) * 4.2 + 0.7) * 0.18 : 0, -Math.atan(slope(T.roadX, s)) + spec.turn, 0);
    return;
  }
  if (spec.onRails) {
    group.rotation.set(Math.atan(slope(T.roadY, s, 8)), -Math.atan(slope((q) => T.roadX(q) + T.rail.x(q), s, 6)), 0);
    return;
  }
  // the body leans out a little when it changes direction quickly
  const sway = spec.kind === 'truck' ? 0 : Math.max(-0.05, Math.min(0.05, ((turnOf(spec, t + 0.08) - turnOf(spec, t - 0.08)) / 0.16) * 0.06)) * spec.dir;
  group.rotation.set(spec.dir * climbOf(spec.line, s), -at.heading - (spec.crossing ? 0 : turn * spec.dir) + (spec.dir < 0 ? Math.PI : 0) + (spec.swing ? spec.swing(t) : 0), spec.crossing && spec.kind === 'truck' ? -0.1 * smooth(T.hit - 1.2, T.hit, t) : sway);
}

// --- pictures: world, then the bike on top, then blur, glow and colour ---
const size = [W * SS, H * SS];
const worldTarget = new THREE.WebGLRenderTarget(...size, { type: THREE.HalfFloatType, samples: 2, depthTexture: new THREE.DepthTexture(...size, THREE.UnsignedIntType) });
const bikeTarget = new THREE.WebGLRenderTarget(...size, { type: THREE.HalfFloatType, samples: 4 });
const N = 12; // moving things that get their own blur at one time
const blur = new ShaderPass({
  uniforms: {
    tDiffuse: { value: null }, world: { value: null }, depth: { value: null }, bike: { value: null },
    inv: { value: new THREE.Matrix4() }, prev: { value: new THREE.Matrix4() }, frame: { value: 0 },
    toBody: { value: Array.from({ length: N }, () => new THREE.Matrix4()) }, move: { value: Array.from({ length: N }, () => V(0, 0, 0)) }, reach: { value: Array.from({ length: N }, () => new THREE.Vector3()) },
  },
  vertexShader: FLIP,
  fragmentShader: `varying vec2 u;uniform sampler2D world,bike;uniform highp sampler2D depth;uniform mat4 inv,prev,toBody[${N}];uniform vec3 move[${N}],reach[${N}];uniform float frame;${NOISE}
void main(){float z=texture2D(depth,u).r;vec4 p=inv*vec4(vec3(u,z)*2.-1.,1.);p/=p.w;
  for(int i=0;i<${N};i++){vec3 b=(toBody[i]*p).xyz;if(reach[i].x>0.&&abs(b.x)<reach[i].x&&b.y>(reach[i].x>2.?-3.:.06)&&b.y<4.2&&b.z>reach[i].y&&b.z<reach[i].z){p.xyz+=move[i];break;}}
  vec4 q=prev*vec4(p.xyz,1.);vec2 d=q.w>.01?(u-(q.xy/q.w*.5+.5)):vec2(0.);float l=length(d);if(l>.07)d*=.07/l;
  float j=h(floor(gl_FragCoord.xy)+frame*17.)-.5;vec3 s=vec3(0.);for(int i=0;i<28;i++)s+=min(texture2D(world,u-d*((float(i)+.5+j)/28.-.5)).rgb,vec3(24.));
  vec4 c=texture2D(bike,u);gl_FragColor=vec4(s/28.*(1.-c.a)+c.rgb,1.);}`,
});
// ShaderPass copies its uniforms and drops live textures, so they are linked here
blur.uniforms.world.value = worldTarget.texture;
blur.uniforms.depth.value = worldTarget.depthTexture;
blur.uniforms.bike.value = bikeTarget.texture;
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, frame: { value: 0 }, fade: { value: 1 }, glare: { value: 0 }, glareAt: { value: new THREE.Vector2(0.6, 0.7) }, glareColor: { value: V(1, 0.93, 0.78) }, lids: { value: 1 }, danger: { value: 0 }, dark: { value: V(...mood.dark) }, bright: { value: V(...mood.bright) }, warm: { value: mood.warm }, colour: { value: mood.colour }, contrast: { value: mood.contrast }, lift: { value: mood.lift },
    water: { value: V(0, 0, 0) }, dust: { value: V(0, 0, 0) }, dustColor: { value: V(1, 1, 1) }, front: { value: 0 }, smear: { value: 0 }, snowy: { value: 0 }, near: { value: 1 }, time: { value: 0 }, fog: { value: 0 }, fogLight: { value: 0.8 }, swept: { value: 0 }, scribble: { value: null } },
  vertexShader: FLIP,
  fragmentShader: `varying vec2 u;uniform sampler2D tDiffuse;uniform float frame,fade,lids,glare;uniform vec2 glareAt;uniform vec3 glareColor;${NOISE}${GRADE}${VISOR}void main(){vec3 r=visor(tDiffuse,u);
  if(lids<1.){ // half open eyes see a soft picture
    float w=.026*(1.-lids)*(1.-lids),n0=h(gl_FragCoord.xy)*6.28;for(int i=0;i<20;i++){float a=float(i)*2.4+n0;r+=texture2D(tDiffuse,u+vec2(cos(a),sin(a)*.5625)*w*sqrt(float(i)/20.)).rgb;}r/=21.;}
  if(glare>0.){ // the light fills the eye: a white middle, a veil over everything, rays
    vec2 d=(u-glareAt)*vec2(.5625,1.);float l=length(d),a=atan(d.y,d.x);float ray=.5+.5*n(vec2(a*7.,2.))*n(vec2(a*19.,5.));
    r=mix(r,vec3(max(r.r,max(r.g,r.b))),glare*.35)+glareColor*glare*(exp(-l*5.5)*1.6+.2+ray*.36*exp(-l*2.2));}
  vec3 c=graded(r);
  if(lids<1.){float x=(u.x-.5)*2.,edge=lids*lids*.5*(1.-.42*x*x)+lids*.3;float y=u.y-.5;c*=smoothstep(edge+.05,edge-.09,y+.02)*smoothstep(edge*.9+.05,edge*.9-.09,-y);if(lids<.01)c=vec3(0.);}
vec2 q=u-.5;c*=1.-dot(q,q)*.55;
  c=mix(c,mix(vec3(1.),glareColor,.12),smoothstep(.55,.98,glare)); // at its strongest nothing else is left to see
  c+=(h(floor(u*vec2(1080.,1920.))+frame*31.)-.5)*.026;gl_FragColor=vec4(c*fade,1.);}`,
});
const composer = new EffectComposer(renderer);
composer.setPixelRatio(1);
composer.setSize(W, H);
composer.addPass(blur);
composer.addPass(new UnrealBloomPass(new THREE.Vector2(W, H), 0.32, 0.65, 1.15));
composer.addPass(new OutputPass());
composer.addPass(grade);

const texel = AREA / 4096;
const right = V(0, 1, 0).cross(SUN).normalize();
const up = SUN.clone().cross(right).normalize();
const before = new THREE.PerspectiveCamera(88, W / H, 0.12, 4000);
before.rotation.order = 'YXZ';
const ghost = new THREE.Group();

/** For speed tests (scripts/speed.mjs sets window.timing): waits until the graphics chip is ready, then writes down the time since the last call. */
const gl = renderer.getContext();
let since = 0;
function clock(part, drawn) {
  if (!window.timing) return;
  const bound = gl.getParameter(gl.FRAMEBUFFER_BINDING);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  gl.bindFramebuffer(gl.FRAMEBUFFER, bound);
  const { ms, draws } = window.timing;
  if (part) ms[part] = (ms[part] ?? 0) + performance.now() - since;
  if (drawn) draws[part] = [renderer.info.render.calls, renderer.info.render.triangles];
  since = performance.now();
}

function draw(t) {
  clock();
  const frame = Math.round(t * T.FPS);
  aim(before, t - SHUTTER);
  const p = aim(cam, t);
  blur.uniforms.prev.value.multiplyMatrices(before.projectionMatrix, before.matrixWorldInverse);
  blur.uniforms.inv.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).invert();
  const deep = Math.min(smooth(T.TUNNEL.from - 1, T.TUNNEL.from + 14, p.s), 1 - smooth(T.TUNNEL.to - 14, T.TUNNEL.to + 1, p.s));

  backdrop.position.set(cam.position.x, cam.position.y - 1.5, cam.position.z);
  // the shadow area moves in whole shadow pixels, so shadows do not shimmer
  const focus = cam.position.clone().add(T.join !== null ? V(-34 * Math.sin(p.heading), 0, -34 * Math.cos(p.heading)) : V(0, 0, -34));
  const a = Math.round(focus.dot(right) / texel) * texel - focus.dot(right);
  const b = Math.round(focus.dot(up) / texel) * texel - focus.dot(up);
  focus.addScaledVector(right, a).addScaledVector(up, b);
  sun.target.position.copy(focus);
  sun.position.copy(focus).addScaledVector(SUN, 120);
  // on a line of our own we look in all directions
  const early = T.join !== null && p.s < T.join + (T.pins ? 60 : 0);
  for (const g of grass) g.visible = g.userData.at || early ? g.boundingSphere.center.distanceTo(cam.position) < 170 : Math.abs(g.userData.s - p.s - 60) < 150;
  const flash = T.flash(t);
  sky.uniforms.flash.value = flash;
  sky.uniforms.time.value = t;
  bolt.intensity = flash * 2.2 * (1 - deep) + (lying(t) ? (look.night ? 0.5 : 2.4) : 0);
  // in a false alarm the lamps come back
  const off = T.lightsOff ?? (T.flicker && t < T.flicker.back ? T.flicker : null);
  const dark = off ? T.TUNNEL.from + Math.floor((p.s + 130 - 170 * smooth(off.from, off.to, t) - T.TUNNEL.from) / LAMP_STEP) * LAMP_STEP + 1.5 : 1e7;
  const dead = off && t > off.from ? smooth(off.from + 0.6, off.to, t) : 0;
  cave.dark.value = off && t >= off.from ? dark : 1e7;
  const ahead = V(0, 0, -1).applyEuler(new THREE.Euler(p.climb - (lying(t) ? -0.06 : 0.055) + p.dive, p.heading, 0, 'YXZ'));
  beam.position.copy(cam.position).add(V(0, -0.45, 0)).addScaledVector(ahead, 0.6);
  beam.target.position.copy(beam.position).addScaledVector(ahead, 20);
  beam.decay = dead > 0.5 ? 1.9 : 0.9;
  const veiled = world.hazards.update(t, cam.position);
  const lampOn = T.lampAt(t);
  beam.intensity = (dead > 0.5 ? 44 : 78 * Math.max(headlight, deep * 0.25, 0.35 * veiled)) * lampOn;
  if (lying(t)) beam.intensity *= 0.11; // the lamp of the fallen bike is close to the deer
  if (T.dimmed) beam.intensity *= 1 - 0.92 * T.dimmed(t); // the words are right in front of us, and must not glare
  cave.eye.value.copy(beam.position);
  cave.aim.value.copy(ahead);
  if (water) water.time.value = t;
  world.offroad.update(t);
  sun.intensity = look.power * (1 - 0.8 * veiled);
  // a wet road shines
  const rain = T.veil(t).rain ?? 0;
  if (!look.wetRoad) roadMat.roughness = dry + (0.24 - dry) * rain;
  weather.update(t, cam.position, V(0, 0, -1).applyEuler(cam.rotation), cam.position.clone().sub(before.position).divideScalar(SHUTTER), flash);

  particles.update(t, cam, beam.position, ahead, Math.min(1, headlight + deep * 0.25) * lampOn, flash);

  let slot = 0;
  const far = ({ spec }) => {
    if (!T.roads.length) return Math.abs(spec.s(t) - p.s);
    const at = T.spot(spec.line, spec.s(t));
    return Math.hypot(at.x - cam.position.x, at.z - cam.position.z);
  };
  const near = [...vehicles].sort((a, b) => far(a) - far(b));
  for (const reach of blur.uniforms.reach.value) reach.set(0, 0, 0);
  near.forEach(({ act, spec, group, lit, brakes, wheels }) => {
    group.visible = t >= spec.on[0] && t <= spec.on[1];
    if (!group.visible) return;
    place(ghost, spec, t - SHUTTER);
    place(group, spec, t);
    act?.(t);
    group.updateMatrixWorld();
    if (slot < N) {
      blur.uniforms.toBody.value[slot].copy(group.matrixWorld).invert();
      blur.uniforms.move.value[slot].copy(ghost.position).sub(group.position);
      const [back, front] = T.LENGTH[spec.kind];
      if (spec.kind === 'rock') blur.uniforms.reach.value[slot++].set(2.01, -2, 2);
      else blur.uniforms.reach.value[slot++].set(spec.kind === 'truck' ? 1.55 : spec.onRails ? 1.8 : spec.kind === 'superbike' ? 0.6 : spec.kind === 'deer' || spec.kind === 'doe' ? 0.5 : spec.kind === 'heap' ? 5.5 : HALF[spec.kind] + 0.22, spec.kind === 'heap' ? -9 : -front - 0.4, spec.kind === 'heap' ? 9 : -back + 0.4);
    }
    const s = spec.s(t);
    const shade = spec.line === 'over' ? 0 : smooth(T.TUNNEL.from - 2, T.TUNNEL.from + 8, s) * (1 - smooth(T.TUNNEL.to - 8, T.TUNNEL.to + 2, s));
    for (const m of lit) m.envMapIntensity = look.ambient * (1 - 0.85 * shade) * (1 - 0.93 * dead * shade);
    // wheels: the way driven, sideways for a car that comes out of a side road
    const way = (q) => (spec.side ? -spec.x(q) : spec.s(q) * spec.dir);
    const fast = Math.abs(way(t) - way(t - SHUTTER));
    for (const w of wheels) {
      const { radius, holes, ring } = w.userData;
      w.rotation.x = -(way(t) / radius) % (Math.PI * 2);
      ring.visible = fast / radius > 0.5;
      holes.visible = !ring.visible;
    }
    const on = spec.brake && t > spec.brake[0] && t < spec.brake[1];
    // hazard lights, and the indicator of a car that turns
    const flick = (spec.hazard || spec.blinks) && t % 0.8 < 0.42;
    for (const m of brakes) m.emissiveIntensity = on || flick ? 9 : spec.parked ? 0.15 : 1.2;
  });

  // the bike
  const { group, needle, lights, lamp } = bike;
  group.visible = !lying(t);
  for (const o of [particles.mesh, particles.close]) if (o) o.visible = !lying(t);
  rider.zoom = T.zoom(t) * (1 - 0.1 * p.tuck);
  rider.updateProjectionMatrix();
  rider.rotation.set(T.headPitch(t) + 0.05 * p.tuck - p.dive * 0.4, T.headYaw(t), 0);
  group.rotation.z = -0.012 + p.lean * 0.45 - 0.3 * p.down * (p.way ?? 1);
  group.rotation.x = p.dive * 0.8;
  const shake = p.buzz * 0.0012;
  group.position.set(shake * wobble(t * 2.1, 2), shake * wobble(t * 2.7, 7) + 0.2 * p.tuck, -0.1 + 0.2 * p.tuck);
  const kick = Math.exp(-Math.max(0, t - 0.2) * 6) * (t > 0.2 && !T.running ? 1 : 0); // the engine starts
  group.position.y += kick * 0.006 * Math.sin(t * 60) - 1.3 * (p.over ?? 0);
  // the hands: brakes when the bike slows down hard, bars with every move to the side
  const slowing = -(T.speedKmh(t + 0.12) - T.speedKmh(t - 0.04)) / 3.6 / 0.16;
  const panic = T.panic(t);
  const drift = (T.bikeX(t + 0.12) - T.bikeX(t - 0.04)) / 0.16;
  const swerve = p.v > 3 && !T.flying(t) && !(T.drop && t > T.drop.from - 0.4) ? Math.max(-0.2, Math.min(0.2, -drift * 0.026)) : 0;
  const pull = (T.speedKmh(t + 0.25) - T.speedKmh(t - 0.15)) / 3.6 / 0.4; // m/s², the hand is a little ahead of the bike
  const brake = Math.max(panic, smooth(2, 7, slowing));
  const twist = (0.05 * Math.max(-1, Math.min(3.5, pull)) + 0.02 * wobble(t * 0.13, 4)) * (T.running ? 1 : smooth(0.2, GO, t)) * (1 - brake);
  // the left hand leaves the bar
  const h = T.habits.find((q) => q.hand && t > q.from && t < q.to);
  const free = {};
  if (h?.hand === 'greet') {
    free.up = smooth(h.from, h.from + 0.6, t) * (1 - smooth(h.to - 0.65, h.to, t));
    free.open = smooth(0.12, 0.75, free.up);
    free.wag = 0.13 * free.up ** 3 * Math.sin((t - h.from - 0.5) * 7.2);
  } else if (h?.hand === 'wipe') {
    // the palm moves over the glass, from the left to the right. The arm swings around the elbow, which stays at the left side
    const k = smooth(h.from, h.from + WIPE.from + 0.08, t) * (1 - smooth(h.from + WIPE.to - 0.12, h.to, t));
    const x = Math.min(0.94, Math.max(0.02, T.visor(t).front));
    const far = 0.2;
    free.to = { k, at: [(x - 0.5) * 2 * 0.707 * far, -0.025 - 0.2 * (x - 0.55) ** 2, 0.1 - far], elbow: [-0.27, -0.33, 0] };
    free.open = smooth(0.05, 0.7, k);
  } else if (h) {
    // stretches the fingers twice, just above the grip
    const u = (t - h.from) / (h.to - h.from);
    free.lift = smooth(0, 0.18, u) * (1 - smooth(0.82, 1, u));
    free.open = free.lift * (0.9 * smooth(0.1, 0.34, u) * (1 - smooth(0.42, 0.56, u)) + 0.75 * smooth(0.52, 0.68, u) * (1 - smooth(0.74, 0.92, u)));
  }
  bike.fob.rotation.set(0.25 * p.dive + 0.05 * p.buzz * wobble(t * 1.4, 3), 0, 0.12 * wobble(t * 0.7, 1) * Math.min(1, 0.3 + p.v / 15) - p.lean * 0.4);
  // rain on the bike
  bike.soak(T.wet(t), Math.max(0, p.s) * 0.006 + t * 0.03);
  bike.handle({ turn: swerve + panic * (0.2 + 0.035 * wobble(t * 1.7, 4)), brake, clutch: Math.max(panic, T.clutch(t)), twist, shake: panic * wobble(t * 2.4, 6), ...free });
  paper?.(t, T.paper, T.visor(t).front, rider);
  needle.rotation.y = -bike.angleOf(T.speedKmh(t) + p.buzz * 0.5 * wobble(t, 11));
  const blink = T.blinks.some(([a, b]) => t > a && t < b) && t % 0.7 < 0.38;
  lights[0].emissiveIntensity = blink ? 3.2 : 0.05;
  const low = t > T.lowFuel;
  const signOn = low && (t - T.lowFuel) % 0.7 < 0.42;
  lights[1].emissiveIntensity = signOn ? 3.4 : 0.05;
  bike.petrol.visible = low;
  bike.display.visible = !low;
  bike.count(T.odometer + Math.max(0, p.s) / 1000, T.fuel);
  // the meter has its own light in the dark
  const dusk = Math.max(look.night ? 1 : 0, deep * 0.6) * (1 - dead * 0.5) * (T.running ? 1 : smooth(0.3, 0.8, t));
  for (const l of bike.dash) {
    l.visible = dusk > 0;
    l.intensity = 0.02 * dusk;
  }
  bike.dial.emissiveIntensity = 0.16 + 0.07 * dusk;
  bike.dial.emissive.setRGB(1, 1 - 0.14 * dusk, 1 - 0.36 * dusk);
  bike.display.material.color.setScalar(look.night ? 0.75 : 1);
  bike.petrol.material.color.setScalar(signOn ? 1.7 : 0.16);
  bike.scene.environmentIntensity = look.ambient * 1.25 * (1 - 0.86 * deep) * (1 - 0.8 * dead) + flash * 2;
  bike.scene.environmentRotation.y = -(cam.rotation.y - T.headYaw(t));
  const local = SUN.clone().applyAxisAngle(V(0, 1, 0), -(cam.rotation.y - T.headYaw(t)));
  bike.sun.position.copy(local).multiplyScalar(8);
  bike.sun.intensity = look.power * (1 - deep) * (1 - 0.8 * veiled) + flash * 1.5;
  const phase = (((p.s - T.TUNNEL.from - 7) % LAMP_STEP) + LAMP_STEP) % LAMP_STEP;
  if (deep > 0) {
    lamp.position.set(1.6, 3.2, phase - LAMP_STEP / 2);
    lamp.intensity = deep * 8 * (1 - 0.97 * dead);
  } else if (world.lampSpots && !early) {
    const { step, first } = world.lampSpots;
    const u = (((p.s - first) % step) + step) % step;
    lamp.position.set(-1.6, 3.2, (u < step / 2 ? u : u - step) * 0.35);
    lamp.intensity = 3.2 * Math.exp(-((Math.min(u, step - u) / 9) ** 2));
  } else lamp.intensity = 0;
  lamp.visible = lamp.intensity > 0; // a light that is off costs time too
  if (look.night || dead) {
    // light that comes back from the road
    bike.scene.environmentIntensity += 0.2;
  }
  const snap = T.snap && t >= T.snap ? Math.exp(-(t - T.snap) * 14) * 2 : 0; // the flash of the speed camera
  renderer.toneMappingExposure = (1 + snap) * look.exposure + deep * (look.night ? 0.2 : 0.5);

  clock('moving everything');
  // mirrors
  rear.position.copy(cam.position);
  rear.rotation.set(-p.climb * 1 - 0.02, p.heading + Math.PI, 0);
  renderer.setRenderTarget(bike.mirrorTarget);
  renderer.shadowMap.autoUpdate = true;
  weather.show(false);
  renderer.render(scene, rear);
  clock('mirrors and shadows', true);
  renderer.shadowMap.autoUpdate = false;
  renderer.setRenderTarget(worldTarget);
  weather.show(deep < 1);
  renderer.render(scene, cam);
  clock('world', true);
  renderer.shadowMap.autoUpdate = true;
  renderer.setRenderTarget(bikeTarget);
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  renderer.autoClear = false;
  if (particles.bits.geometry.instanceCount) {
    // sparks and stones, behind the bike. Every render() smooths the whole large picture once more, so not when there are none
    renderer.render(particles.close, cam);
    renderer.clearDepth();
  }
  renderer.render(bike.scene, rider);
  clock('bike and rider', true);
  renderer.autoClear = true;
  renderer.setRenderTarget(null);
  blur.uniforms.frame.value = grade.uniforms.frame.value = frame % 97;
  grade.uniforms.danger.value = T.survived ? 0 : lying(t) ? 0.45 : smooth(T.HIT - 0.9, T.HIT - 0.1, t);
  grade.uniforms.glare.value = T.glareAt(t);
  // the visor. When the eyes go to something small and near, one sees less of what is on it
  const visor = T.visor(t);
  const light = (look.night ? 0.16 : plan.time === 'sunset' ? 0.62 : 0.8) * (1 - 0.75 * deep);
  Object.assign(grade.uniforms.near, { value: lying(t) ? 0 : 1 - 0.75 * smooth(1.3, 3, T.zoom(t)) });
  grade.uniforms.water.value.set(...visor.water);
  grade.uniforms.dust.value.set(...visor.dust);
  grade.uniforms.dustColor.value.set(light, light * 0.86, light * 0.68);
  grade.uniforms.front.value = visor.front;
  grade.uniforms.smear.value = visor.smear;
  grade.uniforms.snowy.value = plan.weather === 'snow' ? 0.75 : 0;
  grade.uniforms.time.value = t;
  if (scribble) {
    // where the hand never comes, the warm air of the ride dries it
    grade.uniforms.scribble.value = scribble;
    grade.uniforms.fog.value = lying(t) ? 0 : 1 - smooth(T.foggy.wipe + 1, T.foggy.wipe + 3, t);
    grade.uniforms.swept.value = t > T.foggy.wipe ? 1 : 0;
    grade.uniforms.fogLight.value = look.night ? 0.5 : 0.8;
  }
  if (T.glareFrom) {
    // where the sun or the headlights are in the picture
    const car = T.glareFrom === 'car' && vehicles.find((v) => v.spec.bright && v.spec.dir < 0 && t < v.spec.on[1] && v.spec.s(t) > p.s);
    const spot = car ? car.group.position.clone().add(V(0, 0.7, 0)) : cam.position.clone().addScaledVector(SUN, 500);
    spot.project(cam);
    const ahead = spot.z < 1;
    grade.uniforms.glareAt.value.set(ahead ? Math.min(0.9, Math.max(0.1, spot.x / 2 + 0.5)) : 0.62, ahead ? Math.min(0.92, Math.max(0.3, spot.y / 2 + 0.5)) : 0.8);
    grade.uniforms.glareColor.value.set(...(T.glareFrom === 'car' ? [0.95, 0.97, 1] : [1, 0.9, 0.7]));
  }
  grade.uniforms.lids.value = lying(t) ? eyes(t) * 0.99 : 1;
  grade.uniforms.fade.value = (T.running ? 1 : smooth(0, 0.3, t)) * (T.fade ? 1 - smooth(...T.fade, t) : 1);
  composer.render();
  clock('blur, glow, colour, visor');
}
const menu = T.menu && makeMenu();
window.picture = async (t, quality = 0.95) => {
  const after = menu && t > T.HIT - 0.5 / T.FPS; // from the hit on there is only the menu
  if (!after) draw(t);
  const picture = await new Promise((done) => (after ? menu(t - T.HIT) : renderer.domElement).toBlob(done, 'image/jpeg', quality));
  clock('packing as JPEG');
  return picture;
};
window.send = async (t, name) => {
  const r = await fetch('/frame/' + name, { method: 'POST', body: await window.picture(t) });
  if (!r.ok) throw new Error('frame not saved');
  clock('sending');
};
window.record = async (count) => {
  for (let i = 0; i < count; i++) await window.send(i / T.FPS, i);
  window.finished = true;
};
window.ready = true;
