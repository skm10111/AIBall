// The earth track and the jump beside the road, the railway, and the display that shows our speed.
import * as THREE from 'three';
import { NOISE, canvas, glow, mat, mesh, rr } from './kit.js';
import { shoulder } from './story.js';
import { withGround } from './surface.js';

export function buildOffroad({ scan, scene, ride, look, place, flat, steel, m4 }) {
  const { roadX, roadY, trail, rail } = ride;
  /** A strip along a line beside the road. line(s) = sideways place, height(s, x) = above the road. */
  const ribbon = (line, height, profile, from, to, step, uvLength) => {
    const pos = [];
    const uv = [];
    const index = [];
    const w = profile.length;
    const rows = Math.ceil((to - from) / step);
    for (let r = 0; r <= rows; r++) {
      const s = from + ((to - from) * r) / rows;
      profile.forEach(([x, y], i) => {
        const side = line(s) + x;
        pos.push(roadX(s) + side, roadY(s) + height(s, side) + y, -s);
        uv.push(i / (w - 1), s / uvLength);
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
  };

  if (trail) {
    const earth = mat(look.snow ? 0xb9c0c8 : { plain: 0x6a5238, desert: 0xa87848 }[place.land] ?? 0x7a6248, look.wetRoad ? 0.6 : 1, 0, { side: THREE.DoubleSide });
    earth.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 wp;varying vec2 tu;void main(){wp=position;tu=uv;');
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', `${NOISE}varying vec3 wp;varying vec2 tu;void main(){`).replace('#include <color_fragment>', `#include <color_fragment>
        float rut=smoothstep(.12,.0,abs(tu.x-.38))+smoothstep(.12,.0,abs(tu.x-.62));diffuseColor.rgb*=.7+.45*n(wp.xz*1.7)+.1*n(wp.xz*8.)-.22*rut+.1;`);
    };
    withGround(earth, scan, { steepness: 0 });
    let from = trail.from;
    while (trail.x(from) < 4.4 && from < trail.to) from += 0.5;
    let to = trail.to;
    if (ride.jump) while (trail.x(to) < 4.4 && to > from) to -= 0.5;
    flat(ribbon(trail.x, (s, x) => shoulder(x) + trail.h(s) + 0.025, [[-1.7, -0.06], [-1.1, 0], [-0.4, -0.01], [0.4, -0.01], [1.1, 0], [1.7, -0.06]], from, to, 0.5, 4), earth).castShadow = true;
    if (ride.jump) {
      // striped boards at both sides of the edge, so that the jump can be seen from far away
      const lip = ride.bikeS(ride.jump.lip);
      for (const x of [-2.1, 2.1]) {
        const flag = canvas(64, 256, (g) => {
          for (let i = 0; i < 8; i++) {
            g.fillStyle = i % 2 ? '#f0ece0' : '#c8281c';
            g.fillRect(0, i * 32, 64, 32);
          }
        });
        mesh(scene, new THREE.BoxGeometry(0.28, 1.5, 0.05), mat(0xffffff, 0.7, 0, { map: flag }), roadX(lip) + trail.x(lip) + x, roadY(lip) + ride.jump.high + 0.45, -lip);
      }
    }
  }

  if (rail) {
    const stones = mat(look.snow ? 0xaab2ba : 0x6c655d, 1);
    stones.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 wp;void main(){wp=position;');
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', `${NOISE}varying vec3 wp;void main(){`).replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb*=.45+.5*n(wp.xz*7.)+.6*n(wp.xz*19.);');
    };
    flat(ribbon(rail.x, () => 0, [[-2.6, -0.2], [-1.7, 0.13], [1.7, 0.13], [2.6, -0.2]], rail.from, rail.to, 1.5, 4), stones);
    const iron = mat(0x9a9590, 0.28, 0.9);
    for (const x of [-0.78, 0.78]) flat(ribbon(rail.x, () => 0, [[x - 0.045, 0.16], [x - 0.04, 0.34], [x + 0.04, 0.34], [x + 0.045, 0.16]], rail.from, rail.to, 1.5, 4), iron);
    const n = Math.floor((rail.to - rail.from) / 0.7);
    const wood = new THREE.InstancedMesh(new THREE.BoxGeometry(2.5, 0.13, 0.26), mat(0x4a3b2e, 0.95), n);
    for (let i = 0; i < n; i++) {
      const s = rail.from + i * 0.7;
      wood.setMatrixAt(i, m4.makeRotationY(rr(-0.02, 0.02)).setPosition(roadX(s) + rail.x(s), roadY(s) + 0.13, -s));
    }
    wood.receiveShadow = true;
    wood.frustumCulled = false;
    scene.add(wood);
  }

  // --- the displays ---
  const radars = ride.radars.map((r) => {
    const x = roadX(r.s) + 6.3;
    const y = roadY(r.s) - 0.14;
    const board = document.createElement('canvas');
    [board.width, board.height] = [640, 960];
    const g = board.getContext('2d');
    const map = new THREE.CanvasTexture(board);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const group = new THREE.Group();
    group.position.set(x, y, -r.s);
    group.rotation.y = -Math.atan(roadX(r.s + 1) - roadX(r.s)) - 0.12;
    scene.add(group);
    for (const q of [-0.6, 0.6]) mesh(group, new THREE.CylinderGeometry(0.05, 0.05, 2.2, 12), steel, q, 1, -0.1);
    mesh(group, new THREE.BoxGeometry(2.1, 3.12, 0.16), mat(0x1c1e20, 0.6, 0.3), 0, 3.1, -0.1);
    mesh(group, new THREE.BoxGeometry(1.5, 0.05, 0.7), mat(0x10182a, 0.15, 0.5), 0, 4.85, -0.1).rotation.x = 0.5;
    const shown = mesh(group, new THREE.PlaneGeometry(2, 3), new THREE.MeshBasicMaterial({ map, fog: false }), 0, 3.1, -0.005);
    shown.castShadow = false;
    shown.material.color.setScalar(look.night ? 1.15 : 1.5);
    const lamp = mesh(group, new THREE.BoxGeometry(0.3, 0.22, 0.12), glow(0xffffff, 0), 0.8, 1.35, 0);
    let last = '';
    const draw = (speed, on) => {
      const over = speed > r.limit;
      const key = `${speed}|${on}`;
      if (key === last) return;
      last = key;
      const light = over ? '#ff2a18' : '#22ff5a';
      g.fillStyle = '#060708';
      g.fillRect(0, 0, 640, 960);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#a9a8a2';
      g.beginPath();
      g.arc(320, 190, 165, 0, 7);
      g.fill();
      g.lineWidth = 38;
      g.strokeStyle = '#c81008';
      g.beginPath();
      g.arc(320, 190, 145, 0, 7);
      g.stroke();
      g.fillStyle = '#000';
      g.font = 'bold 165px Arial';
      g.fillText(r.limit, 320, 200);
      g.fillStyle = '#d8d8d0';
      g.font = 'bold 54px Arial';
      g.fillText('YOUR SPEED', 320, 405);
      g.fillStyle = light;
      g.globalAlpha = on ? 1 : 0.12;
      g.font = 'bold 330px Arial';
      g.fillText(speed || '--', 320, 600);
      g.globalAlpha = 1;
      g.font = 'bold 78px Arial';
      g.fillText(over ? 'TOO FAST' : speed ? 'THANK YOU' : '', 320, 810);
      g.fillRect(40, 880, 560, 36);
      map.needsUpdate = true;
    };
    draw(0, true);
    return { r, draw, lamp };
  });
  return {
    /** Shows the speed while we come nearer; red numbers blink. */
    update(t) {
      const s = ride.bikeS(t);
      for (const { r, draw, lamp } of radars) {
        const seen = s > r.from;
        const speed = seen ? Math.round(ride.speedKmh(Math.min(t, r.at))) : 0;
        draw(speed, speed <= r.limit || t % 0.36 < 0.25);
        lamp.material.emissiveIntensity = r.late && t >= ride.snap && t < ride.snap + 0.12 ? 160 : 0;
      }
    },
  };
}
