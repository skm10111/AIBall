// Falling rain and snow around the rider, plus blowing dust.
import * as THREE from 'three';
import { rnd } from './kit.js';

const KIND = {
  rain: { count: 9000, box: [34, 18, 46], fall: [0.8, -9.5, 0], width: 0.009, color: [0.92, 0.97, 1.05], alpha: 0.5, round: 0 },
  storm: { count: 15000, box: [34, 18, 46], fall: [3.4, -10.5, 0.5], width: 0.0095, color: [0.92, 0.97, 1.05], alpha: 0.55, round: 0 },
  pour: { count: 17000, box: [34, 18, 46], fall: [2.2, -11, 0.4], width: 0.0095, color: [0.92, 0.97, 1.05], alpha: 0.62, round: 0 },
  sand: { count: 13000, box: [34, 9, 46], fall: [15, -0.5, 1.5], width: 0.014, color: [0.85, 0.6, 0.36], alpha: 0.7, round: 0 },
  blizzard: { count: 20000, box: [32, 14, 42], fall: [6.5, -1.8, 0.9], width: 0.03, color: [1, 1, 1], alpha: 0.9, round: 1 },
  snow: { count: 9000, box: [32, 16, 42], fall: [1.3, -1.5, 0.6], width: 0.028, color: [1, 1, 1], alpha: 0.85, round: 1 },
};

/** The weather of the whole ride, and the weather that comes and goes (ride.veils). */
export function buildWeather(scene, ride, look) {
  const layers = [];
  if (KIND[ride.plan.weather]) layers.push([layer(scene, ride, look, KIND[ride.plan.weather]), () => 1]);
  for (const [veil, kind] of [['rain', 'pour'], ['sand', 'sand'], ['snow', 'blizzard']]) if (ride.veils.some((v) => v.kind === veil)) layers.push([layer(scene, ride, look, KIND[kind]), (now) => now[veil] ?? 0]);
  return {
    update(t, ...rest) {
      const now = ride.veil(t);
      for (const [l, much] of layers) l.update(t, much(now), ...rest);
    },
    show(on) {
      for (const [l] of layers) l.mesh.visible = on && l.much > 0.01;
    },
  };
}

function layer(scene, ride, look, k) {
  const seed = [];
  const corner = [];
  const index = [];
  for (let i = 0; i < k.count; i++) {
    const q = [rnd(), rnd(), rnd(), rnd()];
    for (const c of [[-1, 0], [1, 0], [-1, 1], [1, 1]]) {
      seed.push(...q);
      corner.push(...c);
    }
    index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(k.count * 12), 3));
  g.setAttribute('seed', new THREE.Float32BufferAttribute(seed, 4));
  g.setAttribute('corner', new THREE.Float32BufferAttribute(corner, 2));
  g.setIndex(index);
  const light = look.night ? 0.16 : ride.plan.time === 'sunset' ? 0.6 : 0.85;
  const tunnel = ride.tunnel ? new THREE.Vector2(ride.tunnel.from, ride.tunnel.to) : new THREE.Vector2(1e6, 1e6);
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      time: { value: 0 }, flash: { value: 0 }, lamp: { value: look.night ? 1 : 0 }, eye: { value: new THREE.Vector3() }, look: { value: new THREE.Vector3(0, 0, -1) }, move: { value: new THREE.Vector3() }, tunnel: { value: tunnel },
      box: { value: new THREE.Vector3(...k.box) }, fall: { value: new THREE.Vector3(...k.fall) }, width: { value: k.width }, color: { value: new THREE.Vector3(...k.color).multiplyScalar(light) }, alpha: { value: k.alpha }, round: { value: k.round },
    },
    vertexShader: `attribute vec4 seed;attribute vec2 corner;uniform float time,width,lamp,flash,round;uniform vec3 eye,look,move,box,fall;uniform vec2 tunnel;varying vec2 c;varying float a,l;
void main(){vec3 v=fall*(.8+.4*seed.w);vec3 sway=round*vec3(sin(time*1.7+seed.w*40.),0.,cos(time*1.3+seed.w*60.))*.35;
  vec3 mid=eye+look*box.z*.36;vec3 p=mod(seed.xyz*box+v*time+sway-mid+box*.5,box)-box*.5+mid;
  vec3 streak=(v-move)*.02;vec3 q=p-streak*corner.y;vec3 dir=normalize(cross(streak+vec3(0.,1e-4,0.),p-eye));
  float d=distance(p,eye);q+=dir*corner.x*width*(.7+.6*seed.w)*max(1.,d*.055);if(round>.5)q-=normalize(streak)*(corner.y*2.-1.)*width;
  c=vec2(corner.x,corner.y*2.-1.);float inside=step(tunnel.x,-p.z)*step(-p.z,tunnel.y);
  a=(1.-inside)*smoothstep(.7,2.2,d)*(1.-smoothstep(box.z*.55,box.z*.86,d));
  float beam=max(0.,dot(normalize(p-eye),look));l=1.+lamp*4.5*smoothstep(.86,.99,beam)*(1.-smoothstep(4.,34.,d))+flash*5.;
  gl_Position=projectionMatrix*viewMatrix*vec4(q,1.);}`,
    fragmentShader: `uniform vec3 color;uniform float alpha,round;varying vec2 c;varying float a,l;void main(){float e=1.-abs(c.x);float k=mix(e,smoothstep(1.,.3,length(c)),round);gl_FragColor=vec4(color*l,alpha*a*k);}`,
  });
  const m = new THREE.Mesh(g, material);
  m.frustumCulled = false;
  m.renderOrder = 5;
  scene.add(m);
  const made = {
    much: 0,
    update(t, much, eye, look3, move, flash) {
      made.much = much;
      material.uniforms.alpha.value = k.alpha * Math.min(1, much);
      material.uniforms.time.value = t;
      material.uniforms.eye.value.copy(eye);
      material.uniforms.look.value.copy(look3);
      material.uniforms.move.value.copy(move);
      material.uniforms.flash.value = flash;
    },
    mesh: m,
  };
  return made;
}
