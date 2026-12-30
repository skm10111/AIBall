// Dust, tyre smoke, spray from wet roads, sparks, small stones and leaves.
// Nothing is remembered from picture to picture: every particle is worked out from the second t alone,
// so any picture can be drawn by itself and always looks the same. The ride is only read, never changed.
import * as THREE from 'three';
import { shoulder } from './story.js';

const MOST = 5000;
const [PUFF, SPARK, CHIP, LEAF] = [0, 1, 2, 3];
/** A fixed random number for part k of particle i of emitter e. */
const hash = (e, i, k) => {
  let a = Math.imul(e + 1, 0x9e3779b1) ^ Math.imul(i + 7, 0x85ebca6b) ^ Math.imul(k + 3, 0xc2b2ae35);
  a = Math.imul(a ^ (a >>> 15), 0x2c1b3c6d);
  a = Math.imul(a ^ (a >>> 12), 0x297a2d39);
  return ((a ^ (a >>> 15)) >>> 0) / 4294967296;
};

export function buildParticles(scene, ride, look) {
  const { plan, place, tunnel } = ride;
  const wet = look.wetRoad;
  const white = look.snow > 0.3;
  const windy = plan.weather === 'wind' || plan.weather === 'storm';
  const wind = windy ? [3.2, 0.6] : [0.5, 0.1];
  const earth = white ? [0.8, 0.85, 0.92] : { desert: [0.62, 0.42, 0.25], plain: [0.36, 0.28, 0.19], cliff: [0.46, 0.42, 0.36], coast: [0.46, 0.4, 0.31] }[place.land];
  const smoke = [0.62, 0.62, 0.64];
  const water = [0.55, 0.6, 0.66];
  const speedOf = (f, t) => (f(t + 0.04) - f(t - 0.04)) / 0.08;
  const covered = (s) => !!tunnel && s > tunnel.from && s < tunnel.to;

  // Every emitter: when it works, how many a second, how long one lives, and what one looks like.
  // make(tb, h) gets the second of birth and gives the start (s, x, up), the speed (vs, vx, vy) and the shape.
  const emitters = [];
  let line; // the road of the vehicle, see ride.spot
  const emit = (from, to, rate, life, make) => to > from && emitters.push({ id: emitters.length, from, to, rate, life, make, line });
  const burst = (at, count, life, make) => emit(at, at + 0.05, count / 0.05, life, make);

  // ---------------------------------------------------------------- the other vehicles
  for (const a of ride.actors) {
    const [on, off] = a.on;
    line = a.line;
    const big = a.kind === 'truck';
    if (a.kind === 'rock') {
      const land = on + 1.5; // see fall() in story.js
      burst(land, 10 + 16 * a.size, 1.7, (tb, h) => ({ s: a.s(land) + (h(0) - 0.5) * a.size, x: a.x(land) + (h(1) - 0.5) * a.size, up: 0.15, vs: (h(2) - 0.5) * 5, vx: (h(3) - 0.5) * 5, vy: 0.6 + h(4) * 1.6, drag: 1.8, size: 0.25 + 0.3 * a.size, grow: 1.6 + a.size, alpha: 0.42, color: earth }));
      burst(land, 8 + 14 * a.size, 1.1, (tb, h) => ({ kind: CHIP, s: a.s(land), x: a.x(land), up: 0.15, vs: (h(2) - 0.5) * 9, vx: (h(3) - 0.5) * 9, vy: 1.5 + h(4) * 4, fall: 9.8, size: 0.03 + 0.05 * h(5), alpha: 1, color: earth.map((c) => c * 0.6) }));
      continue;
    }
    if (a.kind === 'deer' || a.kind === 'dog' || a.side || a.unlit || a.parked) continue;
    const tail = { car: 2.1, van: 2.4, truck: 1.4, racer: 2, superbike: 0.8, biker: 0.9, tractor: 1.6, haywagon: 2.2, loco: 0, wagon: 0 }[a.kind];
    const wheel = { car: 0.75, van: 0.8, truck: 0.95, racer: 0.7, superbike: 0.05, biker: 0.05, tractor: 0.8, haywagon: 0.8, loco: 1.4, wagon: 1.4 }[a.kind];
    const v = (t) => speedOf(a.s, t);
    if (a.side) continue;
    if (a.onRails) {
      emit(on, off, 9, 1.8, (tb, h) => ({ s: a.s(tb) + (h(0) - 0.5) * 15, x: a.x(tb) + (h(1) < 0.5 ? -1 : 1) * wheel, up: 0.3, vs: v(tb) * 0.4, vx: (h(2) - 0.5) * 2, vy: 0.3 + h(3) * 0.6, drag: 1.5, size: 0.5, grow: 2.2, alpha: 0.2, color: earth }));
      continue;
    }
    // spray, powder snow or dust that is pulled along behind the wheels
    const kind = wet ? { rate: big ? 60 : 38, life: 1, size: 0.35, grow: big ? 2.4 : 1.5, alpha: big ? 0.2 : 0.15, color: water }
      : white ? { rate: big ? 45 : 28, life: 1.3, size: 0.3, grow: big ? 2.4 : 1.6, alpha: 0.2, color: earth }
        : { rate: big ? 26 : 18, life: 1.2, size: 0.3, grow: big ? 2 : 1.4, alpha: { desert: 0.16, plain: 0.06 }[place.land] ?? 0.05, color: earth };
    emit(on, off, kind.rate, kind.life, (tb, h) => {
      const s = a.s(tb);
      const fast = Math.min(1, Math.abs(v(tb)) / 22);
      if (covered(s) || fast < 0.2) return null;
      return { s: s - a.dir * (tail - h(3) * 0.5), x: a.x(tb) + (h(0) < 0.5 ? -1 : 1) * wheel + (h(1) - 0.5) * 0.4, up: 0.12, vs: v(tb) * 0.45, vx: (h(2) - 0.5) * 1.6, vy: 0.5 + h(4) * 1.3, drag: 1.7, ...kind, alpha: kind.alpha * fast * (a.kind === 'racer' ? 1.5 : 1) };
    });
    // tyres that slide
    const slides = (tb) => (a.crossing ? 1 : a.brake && tb > a.brake[0] && tb < a.brake[1] ? Math.min(1, Math.max(0, (speedOf(v, tb) * -a.dir - 3) / 4)) : 0);
    if (a.crossing || a.brake) {
      const [from, to] = a.crossing ? [Math.max(on, ride.hit - 4), off] : [Math.max(on, a.brake[0]), Math.min(off, a.brake[0] + 4)];
      emit(from, to, 80, 1.5, (tb, h) => {
        const much = slides(tb);
        if (!much || Math.abs(v(tb)) < 2) return null;
        return { s: a.s(tb) - a.dir * tail * 0.7, x: a.x(tb) + (h(0) < 0.5 ? -1 : 1) * wheel, up: 0.1, vs: v(tb) * 0.3, vx: (h(2) - 0.5) * 1.8, vy: 0.4 + h(4) * 0.9, drag: 1.6, size: 0.3, grow: 1.8, alpha: (wet || white ? 0.17 : 0.34) * much, color: wet ? water : white ? earth : smoke };
      });
    }
    // dark exhaust of the trucks
    if (big) emit(on, off, 9, 1.3, (tb, h) => ({ s: a.s(tb) + a.dir * 9.2, x: a.x(tb) + 1.1, up: 3.9, vs: v(tb) * 0.75, vx: (h(2) - 0.5) * 0.5, vy: 1 + h(4) * 0.6, drag: 1.2, size: 0.14, grow: 0.9, alpha: covered(a.s(tb)) ? 0 : 0.26, color: [0.07, 0.07, 0.075] }));
    // the racing bike pulls up everything that lies on the road
    if (a.flash) emit(on, off, 90, 0.9, (tb, h) => ({ s: a.s(tb), x: a.x(tb) + (h(0) - 0.5) * 0.5, up: 0.1, vs: v(tb) * 0.2, vx: (h(2) - 0.5) * 3, vy: 0.5 + h(4), drag: 2, size: 0.25, grow: 1.3, alpha: 0.2, color: wet ? water : earth }));
  }

  for (const make of ride.puffs) make({ emit, burst, CHIP, LEAF, water, earth });

  // ---------------------------------------------------------------- our own bike
  const mine = (t) => ({ s: ride.bikeS(t), x: ride.bikeX(t), v: ride.speedKmh(t) / 3.6 });
  const dirt = (t) => !!ride.trail && t > ride.trailTime[0] && t < ride.trailTime[1] && Math.abs(ride.bikeX(t)) > 4.6 && !ride.flying(t);
  if (ride.trail) {
    const [from, to] = [ride.trailTime[0], Math.min(ride.hit, ride.trailTime[1])];
    // pushed forward by the front wheel, so that it is seen for a moment before we drive through it
    emit(from, to, 70, 0.8, (tb, h) => {
      const b = mine(tb);
      if (!dirt(tb)) return null;
      const side = h(0) < 0.5 ? -1 : 1;
      return { s: b.s + 1, x: b.x + side * 0.12, up: 0.1, vs: b.v * (0.85 + 0.3 * h(1)), vx: side * (0.8 + 2.2 * h(2)), vy: 0.5 + 1.1 * h(3), drag: 0.9, size: 0.12, grow: 0.7, alpha: 0.13, color: earth };
    });
    emit(from, to, 45, 0.7, (tb, h) => {
      const b = mine(tb);
      if (!dirt(tb)) return null;
      const side = h(0) < 0.5 ? -1 : 1;
      return { kind: CHIP, near: true, s: b.s + 1.1, x: b.x + side * 0.1, up: 0.1, vs: b.v * (1 + 0.25 * h(1)), vx: side * (0.5 + 2.5 * h(2)), vy: 1 + 2.6 * h(3), fall: 9.8, size: 0.008 + 0.026 * h(5) ** 2, alpha: 1, color: earth.map((c) => c * 0.55) };
    });
  }
  if (ride.jump) {
    const { down } = ride.jump;
    const b = mine(down);
    burst(down, 90, 1.3, (tb, h) => {
      const side = h(0) < 0.5 ? -1 : 1;
      return { s: b.s + 0.6 + h(5), x: b.x + side * 0.2, up: 0.1, vs: b.v * (0.75 + 0.4 * h(1)), vx: side * (1.2 + 4.5 * h(2)), vy: 0.5 + 2 * h(3), drag: 0.8, size: 0.2, grow: 1.4, alpha: 0.28, color: earth };
    });
    burst(down, 70, 1, (tb, h) => {
      const side = h(0) < 0.5 ? -1 : 1;
      return { kind: CHIP, near: true, s: b.s + 1, x: b.x + side * 0.15, up: 0.1, vs: b.v * (0.95 + 0.4 * h(1)), vx: side * (0.8 + 4 * h(2)), vy: 1.5 + 3.5 * h(3), fall: 9.8, size: 0.008 + 0.034 * h(5) ** 2, alpha: 1, color: earth.map((c) => c * 0.55) };
    });
  }
  /** Glowing metal; `more` changes the start. */
  const sparks = (from, to, rate, more) => emit(from, to, rate, 0.6, (tb, h) => {
    const b = mine(tb);
    return { kind: SPARK, near: true, s: b.s + 1.1 + 0.8 * h(6), x: b.x + (0.35 + 0.35 * h(7)) * (ride.tumble?.way ?? 1), up: 0.06, vs: b.v * (0.85 + 0.5 * h(1)), vx: (h(2) - 0.3) * 6, vy: 0.6 + 4 * h(3), fall: 9.8, size: 0.003 + 0.004 * h(5), alpha: 1, color: [9, 3.6 + 2 * h(4), 0.9], ...more?.(b, h) };
  });
  if (ride.tumble) {
    const { from, to } = ride.tumble;
    const onRoad = Math.abs(ride.bikeX(to)) < 4.5;
    if (onRoad && !ride.tumble.over) sparks(from + 0.25, to, 420);
    if (!ride.tumble.over) emit(from + 0.15, to, 90, 0.9, (tb, h) => {
      const b = mine(tb);
      return { s: b.s + 1.2 + h(5), x: b.x + 0.3 + (h(0) - 0.5), up: 0.1, vs: b.v * (0.7 + 0.35 * h(1)), vx: (h(2) - 0.4) * 5, vy: 0.4 + 1.6 * h(3), drag: 1, size: 0.25, grow: 1.6, alpha: onRoad ? 0.09 : 0.2, color: onRoad ? (wet ? water : smoke) : earth };
    });
    if (!onRoad) emit(from, to, 120, 0.8, (tb, h) => {
      const b = mine(tb);
      return { kind: CHIP, near: true, s: b.s + 1.3, x: b.x + 0.3, up: 0.1, vs: b.v * (0.9 + 0.5 * h(1)), vx: (h(2) - 0.4) * 6, vy: 1 + 4 * h(3), fall: 9.8, size: 0.008 + 0.034 * h(5) ** 2, alpha: 1, color: earth.map((c) => c * 0.55) };
    });
  }
  if (plan.ending === 'between-trucks' && plan.twist === 'squeeze') sparks(ride.hit - 0.24, ride.hit, 600, (b, h) => ({ s: b.s + 0.8, x: b.x + 0.55, up: 0.95, vx: -2.5 * h(2), vs: b.v * (0.8 + 0.4 * h(1)) }));
  // the front tyre when we brake very hard
  emit(3, ride.hit, 50, 0.7, (tb, h) => {
    const b = mine(tb);
    const slow = -(ride.speedKmh(tb + 0.05) - ride.speedKmh(tb - 0.05)) / 0.36;
    if (slow < 5 || b.v < 5 || Math.abs(b.x) > 4.6 || ride.fall(tb) > 0) return null;
    const side = h(0) < 0.5 ? -1 : 1;
    return { s: b.s + 1, x: b.x, up: 0.08, vs: b.v * (0.8 + 0.2 * h(1)), vx: side * (0.4 + 1.6 * h(2)), vy: 0.3 + 0.8 * h(3), drag: 0.9, size: 0.14, grow: 1, alpha: 0.24 * Math.min(1, (slow - 5) / 4), color: wet ? water : white ? earth : smoke };
  });

  // ---------------------------------------------------------------- the air around us
  const leafy = ['broad', 'dense'].includes(place.trees) && !white;
  if (leafy) emit(0, ride.hit, windy ? 22 : 9, 4, (tb, h) => {
    const b = mine(tb);
    const s = b.s + 6 + 75 * h(0);
    if (covered(s)) return null;
    return { kind: LEAF, s, x: -14 * (windy ? 1 : 0.5) + 22 * h(1), up: 0.6 + 4.5 * h(2), vs: wind[1] + (h(3) - 0.5) * 2, vx: wind[0] * (0.7 + h(4)), vy: -0.25 - 0.5 * h(5), sway: 0.5, size: 0.04 + 0.035 * h(6), alpha: 1, color: [[0.42, 0.24, 0.06], [0.36, 0.33, 0.08], [0.24, 0.3, 0.09], [0.45, 0.16, 0.05]][Math.floor(h(7) * 4)] };
  });
  // sand or powder snow that the wind blows over the road
  if (plan.weather === 'wind' && (place.land === 'desert' || white || place.snow)) emit(0, ride.hit, 26, 3.4, (tb, h) => {
    const b = mine(tb);
    const s = b.s + 8 + 95 * h(0);
    if (covered(s)) return null;
    return { s, x: -9 + 14 * h(1), up: 0.12, vs: wind[1], vx: 3.5 + 4 * h(4), vy: 0.05, size: 0.7, grow: 2.2, alpha: 0.2, color: place.snow ? [0.85, 0.9, 0.96] : earth, flat: 0.45 };
  });

  // ---------------------------------------------------------------- drawing
  const parts = { place: 4, shape: 4, tint: 4, move: 4 };
  const makeQuads = () => {
    const quad = new THREE.InstancedBufferGeometry();
    quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    quad.setIndex([0, 1, 2, 0, 2, 3]);
    for (const [name, n] of Object.entries(parts)) {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(MOST * n), n);
      a.setUsage(THREE.DynamicDrawUsage);
      quad.setAttribute(name, a);
    }
    return quad;
  };
  const sun = look.light instanceof THREE.Color ? look.light : new THREE.Color(look.light);
  const sky = look.low.map((v, i) => (v + look.mid[i]) / 2);
  const day = [sun.r, sun.g, sun.b].map((v, i) => v * look.power * 0.2 + sky[i] * look.ambient * 0.75);
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: {
      day: { value: new THREE.Vector3(...day) }, sun: { value: look.sun }, haze: { value: new THREE.Vector3(...look.fogColor) }, thick: { value: look.fog },
      eye: { value: new THREE.Vector3() }, aim: { value: new THREE.Vector3(0, 0, -1) }, lamp: { value: 0 }, flash: { value: 0 },
      cave: { value: new THREE.Vector2(tunnel?.from ?? 1e7, tunnel?.to ?? 1e7 + 1) },
    },
    // place: position and height of the ground. shape: size, opacity, kind, turn. tint: colour, flatness. move: streak, seed.
    vertexShader: `attribute vec4 place,shape,tint,move;varying vec2 c;varying vec4 col;varying vec3 wp;varying vec2 info;varying float ground,flatness;varying vec2 wn;
void main(){c=position.xy;wn=vec2(c.x*cos(shape.w)-c.y*sin(shape.w),c.x*sin(shape.w)+c.y*cos(shape.w));col=vec4(tint.rgb,shape.y);info=vec2(shape.z,move.w);ground=place.w;flatness=tint.a;
  vec3 right=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]),up=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
  vec3 p=place.xyz;
  if(shape.z>.5&&shape.z<1.5){vec3 side=normalize(cross(move.xyz+vec3(0.,1e-4,0.),p-cameraPosition));float w=max(shape.x,distance(p,cameraPosition)*.0008);p+=side*c.x*w+move.xyz*c.y*.5;}
  else{float a=shape.w;vec2 q=vec2(c.x*cos(a)-c.y*sin(a),c.x*sin(a)+c.y*cos(a));if(shape.z>2.5)q=vec2(c.x*cos(a),c.y*.55*(.35+.65*abs(sin(a*1.7))));if(shape.z<.5)q.y*=tint.a;p+=(right*q.x+up*q.y)*shape.x;}
  wp=p;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader: `varying vec2 c;varying vec4 col;varying vec3 wp;varying vec2 info;varying float ground,flatness;varying vec2 wn;uniform vec3 day,sun,haze,eye,aim;uniform float thick,lamp,flash;uniform vec2 cave;
float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
void main(){float r=length(c),a=col.a,lump=1.;vec3 to=wp-cameraPosition;float d=length(to);
  if(info.x<.5){float cloud=n(c*1.7+info.y*61.)*.6+n(c*4.1+info.y*97.)*.4;a*=smoothstep(1.,.15,r+(cloud-.5)*.75)*(.45+.85*cloud)*smoothstep(-.02,.3,wp.y-ground)*smoothstep(.5,1.9,d);}
  else if(info.x<1.5){float e=(1.-abs(c.x))*smoothstep(1.,.2,abs(c.y));gl_FragColor=vec4(col.rgb*e*a,0.);return;}
  else if(info.x<2.5){ // a lump of earth: uneven edge, lit from above
    float edge=.5+.5*n(normalize(c+1e-4)*1.6+info.y*53.);a*=smoothstep(edge,edge-.14,r);lump=(.3+.75*clamp(.5+.6*wn.y,0.,1.))*(.55+.8*n(c*3.+info.y*31.));}
  else a*=smoothstep(0.,.12,(1.-c.x*c.x)*.8-abs(c.y))*(1.-.35*smoothstep(.1,.0,abs(c.y)))*smoothstep(3.,7.,d); // pointed at both ends, with a rib
  if(a<.003)discard;
  // sunlight shines through dust: brighter when we look towards the sun
  float through=info.x<.5?1.+.45*pow(max(0.,dot(to/d,sun)),6.):1.;
  float inside=step(cave.x,-wp.z)*step(-wp.z,cave.y);
  vec3 light=mix(day*through*(1.+.18*c.y),vec3(.34,.2,.09),inside)+flash*vec3(1.2,1.3,1.6);
  vec3 from=wp-eye;float far=length(from);light+=lamp*vec3(1.,.9,.74)*smoothstep(.85,.985,dot(from/far,aim))*.62/(1.+far*.05);
  vec3 lit=col.rgb*light*lump;float fog=1.-exp(-d*d*thick*thick);
  gl_FragColor=vec4(mix(lit,haze,fog)*a,a);}`,
  });
  // Sparks and small stones that fly along with us get their own scene. It is drawn after the motion blur,
  // because the blur follows the road and would smear them in the wrong direction.
  const close = new THREE.Scene();
  const [cloud, bits] = [scene, close].map((parent) => {
    const m = new THREE.Mesh(makeQuads(), material);
    m.frustumCulled = false;
    m.renderOrder = 4;
    parent.add(m);
    return m;
  });

  const list = [];
  return {
    mesh: cloud,
    bits,
    close,
    /** cam: the camera. lamp: how strong our headlight is, 0 to 1. */
    update(t, cam, eye, aim, lamp, flash) {
      list.length = 0;
      const here = ride.bikeS(t);
      for (const e of emitters) {
        if (t < e.from || t > e.to + e.life) continue;
        const last = Math.floor((Math.min(t, e.to) - e.from) * e.rate);
        for (let i = Math.max(0, Math.ceil((t - e.life - e.from) * e.rate)); i <= last; i++) {
          const tb = e.from + i / e.rate;
          const age = t - tb;
          if (age < 0 || age >= e.life) continue;
          const p = e.make(tb, (k) => hash(e.id, i, k));
          if (!p || p.alpha <= 0) continue;
          const go = p.drag ? (1 - Math.exp(-p.drag * age)) / p.drag : age;
          const now = p.drag ? Math.exp(-p.drag * age) : 1;
          const s = p.s + p.vs * go;
          if (!e.line && (s < here - 45 || s > here + 170)) continue;
          const kind = p.kind ?? PUFF;
          const blown = kind === PUFF && !p.flat ? wind[0] * age * age * 0.35 : 0;
          const x = p.x + p.vx * go + blown + (p.sway ? Math.sin(age * 3 + i) * p.sway : 0);
          const ground = Math.abs(x) < 4.1 ? 0 : shoulder(x);
          let up = p.up + ground + p.vy * go - (p.fall ? (p.fall * age * age) / 2 : 0);
          if (p.fall && up < ground) {
            if (kind === SPARK) up = ground + 0.02; // sparks dance on the road, stones lie down
            else up = ground + 0.01;
          }
          const u = age / e.life;
          const size = p.size + (p.grow ?? 0) * Math.sqrt(u);
          const alpha = kind === PUFF ? p.alpha * Math.min(1, age / 0.08) * (1 - u) ** 1.4 : kind === SPARK ? (1 - u) ** 1.5 : Math.min(1, (1 - u) * 5);
          const at = ride.spot(e.line, s, x);
          const far = e.line ? (at.x - eye.x) ** 2 + (at.z - eye.z) ** 2 : (s - here) ** 2;
          if (e.line && far > 170 ** 2) continue;
          list.push({
            x: at.x, y: at.y + up, z: at.z, ground: at.y + ground, size, alpha, kind, turn: hash(e.id, i, 20) * 6.28 + age * (kind === LEAF ? 5 : 0.5) * (i % 2 ? 1 : -1), color: p.color, flat: p.flat ?? 1,
            mx: p.vx * now, my: p.vy * now - (p.fall ?? 0) * age, mz: -p.vs * now, seed: hash(e.id, i, 21), far, near: !!p.near,
          });
        }
      }
      // far ones first; when there are too many, the far ones are left out
      list.sort((a, b) => b.far - a.far);
      const own = ride.speedKmh(t) / 3.6;
      const count = [0, 0];
      for (const q of list.slice(-MOST)) {
        const data = (q.near ? bits : cloud).geometry.attributes;
        const i = count[+q.near]++;
        data.place.setXYZW(i, q.x, q.y, q.z, q.ground);
        data.shape.setXYZW(i, q.size, q.alpha, q.kind, q.turn);
        data.tint.setXYZW(i, ...q.color, q.flat);
        // the streak of a spark is what we see of its speed while the picture is taken
        data.move.setXYZW(i, q.mx * 0.028, q.my * 0.028, (q.mz + own) * 0.028, q.seed);
      }
      [cloud, bits].forEach((m, i) => {
        m.geometry.instanceCount = count[i];
        for (const k of Object.keys(parts)) m.geometry.attributes[k].needsUpdate = true;
      });
      material.uniforms.eye.value.copy(eye);
      material.uniforms.aim.value.copy(aim);
      material.uniforms.lamp.value = lamp;
      material.uniforms.flash.value = flash;
      return count[0] + count[1];
    },
  };
}
