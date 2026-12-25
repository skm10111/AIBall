// Small helpers shared by the world, the traffic and the bike.
import * as THREE from 'three';

let seed = 7;
export const reseed = (n) => (seed = 1 + (n % 2147483000));
export const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
export const rr = (a, b) => a + (b - a) * rnd();
export const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const mat = (color, roughness = 0.6, metalness = 0, extra = {}) => new THREE.MeshPhysicalMaterial({ color, roughness, metalness, ...extra });
export const glow = (color, strength) => new THREE.MeshStandardMaterial({ color: 0x000000, emissive: color, emissiveIntensity: strength });
export const canvas = (w, h, draw) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
};
export const mesh = (parent, geometry, material, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
};
export const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const hash = (x, y) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const value = (x, y) => {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const f = (x - i) ** 2 * (3 - 2 * (x - i));
  const g = (y - j) ** 2 * (3 - 2 * (y - j));
  return (hash(i, j) * (1 - f) + hash(i + 1, j) * f) * (1 - g) + (hash(i, j + 1) * (1 - f) + hash(i + 1, j + 1) * f) * g;
};
export const fbm = (x, y) => value(x, y) * 0.5 + value(x * 2.1, y * 2.1) * 0.25 + value(x * 4.3, y * 4.3) * 0.13 + value(x * 9, y * 9) * 0.07;
export const NOISE = `float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<6;i++){s+=a*n(p);p=p*2.03+17.;a*=.5;}return s;}`;
