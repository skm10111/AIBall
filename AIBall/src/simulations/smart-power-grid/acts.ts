/**
 * The bet gets paid: a big, silly performance with noodle arms and legs. Pure drawing from the scene's age, so every
 * render shows the same dance.
 */
import { drawCharacter, drawWear, type Character, type Mood } from '../power-quest/characters';
import type { Act } from '../../smart/library/acts';
import type { Guest } from '../../smart/library/guests';
import { drawProp } from './props';

type Ctx = CanvasRenderingContext2D;

/** the dance runs at 126 beats per minute */
const BPS = 2.1;

export interface Stage {
  W: number;
  H: number;
  floor: number;
  r: number;
  /** seconds since the act began */
  age: number;
  /** the punishment as it feels: no smile, and tears */
  misery?: boolean;
  /** when the watcher joins a dance (default JOIN_AT) */
  join?: number;
  /** when a dance infects everything around it (never without it) */
  extrasAt?: number;
  /** when the guest walks in (none without it) */
  guestAt?: number;
}

/** the guest needs this long to reach its place and say something */
export const GUEST_WALK = 0.4;

/** performances that need a song */
export const isDance = (act: Act): boolean => act.kind === 'dance' || act.kind === 'sing';

interface Pose {
  dx: number;
  /** above the floor (in radii), on top of the legs */
  up: number;
  tilt: number;
  sx: number;
  sy: number;
  /** hands and feet relative to the body centre, in radii */
  hands: [[number, number], [number, number]];
  feet: [[number, number], [number, number]];
  mood: Mood;
  talk: number;
}

/** the invention goes off this long after the test begins; a moment later everybody sees what it really makes */
export const FUSE = 1.1;
const LANDED = 0.6;

/** length of the legs (radii) */
const LEG = 0.55;
const TAU = Math.PI * 2;

export function poseOf(kind: Act['kind'], age: number, prop = false): Pose {
  // blown into a dress, and the dress wants to dance
  if (kind === 'boom' && age >= FUSE + LANDED) return { ...poseOf('dance', age), mood: 'shock', talk: 0 };
  const b = age * BPS;
  const s = Math.sin(b * Math.PI);
  const hop = Math.abs(s);
  const p: Pose = {
    dx: 0,
    up: 0,
    tilt: 0,
    sx: 1,
    sy: 1,
    hands: [
      [-1.5, 0.3],
      [1.5, 0.3],
    ],
    feet: [
      [-0.4, 1.5],
      [0.4, 1.5],
    ],
    mood: 'happy',
    talk: 0,
  };
  switch (kind) {
    case 'dance': {
      // three moves, two beats of each… and again
      const move = Math.floor(b / 3) % 3;
      if (move === 0) {
        // hips one way, both arms the other
        p.dx = s * 0.35;
        p.tilt = s * 0.3;
        p.hands = [
          [-1.1 - s * 0.7, 0.5 - hop * 0.3],
          [1.1 - s * 0.7, 0.5 - hop * 0.3],
        ];
        p.feet = [
          [-0.5 - p.dx, 1.5],
          [0.5 - p.dx, 1.5],
        ];
      } else if (move === 1) {
        // jump with the arms up, legs apart
        p.up = hop * 0.75;
        p.sy = 0.88 + hop * 0.2;
        p.sx = 1.1 - hop * 0.14;
        p.tilt = Math.sin(b * Math.PI * 0.5) * 0.22;
        p.hands = [
          [-1.25, -1.15 - hop * 0.3],
          [1.25, -1.15 - hop * 0.3],
        ];
        p.feet = [
          [-0.4 - hop * 0.6, 1.5 - hop * 0.25],
          [0.4 + hop * 0.6, 1.5 - hop * 0.25],
        ];
      } else {
        // a wiggle on one leg, faster than anybody should
        const w = Math.sin(b * TAU);
        p.dx = w * 0.16;
        p.tilt = w * 0.24;
        p.sy = 1 - Math.abs(w) * 0.1;
        p.hands = [
          [-1.35, -0.9 + w * 0.7],
          [1.35, -0.9 - w * 0.7],
        ];
        p.feet = [
          [-0.25, 1.5],
          [0.95, 0.9 + w * 0.2],
        ];
      }
      if (prop) p.hands[1] = [1.3, -0.95 - hop * 0.2];
      p.talk = 0.35 + 0.3 * hop;
      break;
    }
    case 'eat': {
      // hand to mouth, again and again, and a growing belly
      const bite = (age * 1.7) % 1;
      const near = bite < 0.5 ? bite * 2 : 2 - bite * 2;
      const full = Math.min(1, age / 3.5);
      p.sx = 1 + 0.24 * full;
      p.sy = 1 + 0.06 * full;
      p.hands = [
        [-1.4, -0.2 + 0.5 * near],
        [1.7 - near * 1.25, -0.5 + near * 0.75],
      ];
      p.talk = near > 0.55 ? 0.95 : 0.25 + 0.25 * Math.abs(Math.sin(age * 22));
      p.tilt = 0.05 * Math.sin(age * 5);
      break;
    }
    case 'scrub': {
      const w = Math.sin(age * 9);
      p.tilt = 0.24 + w * 0.05;
      p.dx = -0.35 + w * 0.06;
      p.hands = [
        [0.75 + w * 0.5, 0.85],
        [1.35 + w * 0.5, 0.75],
      ];
      p.mood = 'angry';
      break;
    }
    case 'pushup': {
      const d = 0.5 + 0.5 * Math.cos(age * 5.6);
      p.up = -0.5 + d * 0.62;
      p.sy = 0.86 + d * 0.14;
      p.sx = 1.1 - d * 0.1;
      p.hands = [
        [-1.1, 1.5 - LEG - 0.5 + 0.55 - p.up + 0.12],
        [1.1, 1.5 - LEG - 0.5 + 0.55 - p.up + 0.12],
      ];
      p.feet = [
        [-1.7, 1.05 - p.up],
        [1.7, 1.05 - p.up],
      ];
      p.mood = d < 0.4 ? 'shock' : 'angry';
      break;
    }
    case 'carry': {
      const w = Math.sin(age * 11);
      p.dx = Math.sin(age * 1.9) * 0.7;
      p.tilt = Math.sin(age * 3.8) * 0.12;
      p.sy = 0.93 + 0.03 * w;
      p.sx = 1.05;
      p.hands = [
        [-0.95, -1.2],
        [0.95, -1.2],
      ];
      p.feet = [
        [-0.4, 1.5 - Math.max(0, w) * 0.3],
        [0.4, 1.5 - Math.max(0, -w) * 0.3],
      ];
      p.mood = 'shock';
      break;
    }
    case 'boom':
      if (age < FUSE) {
        // cannot stand still next to it
        p.dx = Math.sin(age * 60) * 0.03 * (1 + age * 2);
        p.tilt = 0.09 * Math.sin(age * 21);
        p.sy = 1 + 0.04 * Math.sin(age * 26);
        p.hands = [
          [-1.3, 0.4],
          [1.35, -0.2],
        ];
        p.mood = 'shock';
      } else {
        const e = age - FUSE;
        p.up = Math.max(0, Math.sin(Math.min(1, e / 0.6) * Math.PI)) * 1.3;
        p.tilt = e < 0.6 ? (e / 0.6) * TAU : 0.08 * Math.sin(e * 4);
        p.hands =
          e < 0.6
            ? [
                [-1.4, -1],
                [1.4, -1],
              ]
            : [
                [-1.25, 0.8],
                [1.25, 0.8],
              ];
        p.mood = 'shock';
      }
      break;
    case 'sing':
      p.tilt = s * 0.16;
      p.dx = s * 0.12;
      p.hands = [
        [-1.5, -0.7 - hop * 0.4],
        [0.6, 0.55],
      ];
      p.talk = 0.6 + 0.4 * Math.abs(Math.sin(age * 9));
      break;
    case 'mute':
      p.tilt = Math.sin(age * 13) * 0.07;
      p.sy = 1 + 0.05 * Math.sin(age * 13);
      p.hands = [
        [-1.35, -0.5 + 0.8 * Math.sin(age * 10)],
        [1.35, -0.5 - 0.8 * Math.sin(age * 10)],
      ];
      p.mood = 'angry';
      break;
    case 'sleep': {
      // nods off, wakes up with a start, nods off again
      const n = (age % 2.4) / 2.4;
      p.tilt = n < 0.8 ? n * 0.55 : 0;
      p.up = n > 0.8 ? 0.2 * Math.sin(((n - 0.8) / 0.2) * Math.PI) : 0;
      p.hands = [
        [-1.1, 0.7],
        [1.1, 0.7],
      ];
      p.mood = n > 0.8 ? 'shock' : 'normal';
      break;
    }
    case 'shout': {
      const on = age % 1.5 < 0.9;
      p.sy = on ? 1.1 : 0.94;
      p.sx = on ? 0.95 : 1.04;
      p.hands = on
        ? [
            [-0.95, 0.15],
            [0.95, 0.15],
          ]
        : [
            [-1.2, 0.8],
            [1.2, 0.8],
          ];
      p.talk = on ? 0.95 : 0;
      p.mood = on ? 'angry' : 'shock';
      break;
    }
  }
  return p;
}

function limb(ctx: Ctx, r: number, color: string, x0: number, y0: number, x1: number, y1: number, bend: number): void {
  const mx = (x0 + x1) / 2 + (y1 - y0) * bend;
  const my = (y0 + y1) / 2 - (x1 - x0) * bend;
  for (const [w, c] of [
    [0.2, 'rgba(0,0,0,0.5)'],
    [0.14, color],
  ] as const) {
    ctx.strokeStyle = c;
    ctx.lineWidth = r * w;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0 * r, y0 * r);
    ctx.quadraticCurveTo(mx * r, my * r, x1 * r, y1 * r);
    ctx.stroke();
  }
}

function blob(ctx: Ctx, x: number, y: number, rx: number, ry: number, fill: string): void {
  ctx.fillStyle = fill;
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = Math.max(2, ry * 0.2);
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();
}

/** you can see how it smells: green clouds and three loyal flies */
function drawStink(ctx: Ctx, r: number, age: number): void {
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    const u = (age * 0.55 + i / 4) % 1;
    ctx.globalAlpha = Math.min(1, u * 5, (1 - u) * 2);
    ctx.strokeStyle = '#a6e22e';
    ctx.lineWidth = r * 0.09;
    ctx.beginPath();
    for (let k = 0; k <= 10; k++) {
      const y = -r * (0.95 + u * 0.7 + k * 0.05);
      const x = r * ((i - 1.5) * 0.42 + 0.09 * Math.sin(k * 0.9 + age * 6 + i));
      if (k) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  for (let i = 0; i < 3; i++) {
    const a = age * (3.1 + i * 0.6) + i * 2.1;
    const x = Math.cos(a) * r * (1.05 + 0.15 * i);
    const y = -r * 0.85 + Math.sin(a * 1.7) * r * 0.38;
    blob(ctx, x - r * 0.05, y - r * 0.05, r * 0.05, r * 0.035, '#e8f4ff');
    blob(ctx, x + r * 0.05, y - r * 0.05, r * 0.05, r * 0.035, '#e8f4ff');
    blob(ctx, x, y, r * 0.055, r * 0.045, '#1a1033');
  }
  ctx.restore();
}

/** one performer standing at x on the floor */
function drawPerformer(
  ctx: Ctx,
  ch: Character,
  other: Character,
  act: Act,
  x: number,
  floor: number,
  r: number,
  age: number,
  t: number,
  mirror = false,
  misery = false,
  startled = false,
): void {
  const p = poseOf(act.kind, age, !!act.prop && act.kind === 'dance');
  if (misery && (p.mood === 'happy' || startled)) p.mood = 'shock';
  const skin = act.wear === 'colours' ? other.color : ch.color;
  const body: Character = act.wear === 'colours' ? { ...ch, color: other.color } : ch;
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath();
  ctx.ellipse(x + p.dx * r * (mirror ? -1 : 1), floor + 6, r * (1.05 - p.up * 0.3), r * 0.16, 0, 0, TAU);
  ctx.fill();
  ctx.translate(x, floor - r * (1 + LEG));
  // mirrored twins dance against each other; the face itself is never flipped
  const m = mirror ? -1 : 1;
  ctx.translate(p.dx * r * m, -p.up * r);
  const footY = (y: number) => y + (y >= 1.45 ? p.up * 0 : 0);
  for (const [fx, fy] of p.feet) {
    const hip = Math.sign(fx) * 0.35 * m;
    limb(ctx, r, skin, hip, 0.8, fx * m, footY(fy), 0.12 * Math.sign(fx) * m);
    blob(ctx, (fx + 0.08 * Math.sign(fx)) * r * m, fy * r, r * 0.24, r * 0.12, '#ffffff');
  }
  const held = p.hands[1];
  if (act.kind === 'carry' && act.prop) {
    // a tower that has no business staying up
    for (let i = 4; i >= 0; i--) {
      ctx.save();
      ctx.translate(Math.sin(age * 3.8 - i * 0.55) * r * 0.1 * i, -r * (1.55 + i * 0.52));
      ctx.rotate(Math.sin(age * 3.8 - i * 0.55) * 0.12);
      drawProp(ctx, act.prop, r * 0.95);
      ctx.restore();
    }
  }
  ctx.save();
  ctx.rotate(p.tilt * m);
  ctx.scale(p.sx, p.sy);
  drawCharacter(ctx, body, 0, 0, r, {
    body: true,
    asleep: act.kind === 'sleep' && p.mood === 'normal',
    t,
    mood: p.mood,
    talk: p.talk,
    bare: (act.kind === 'boom' && age > FUSE + 0.15) || (!!act.wear && act.wear !== 'colours' && act.wear !== 'face'),
  });
  if (act.wear && act.wear !== 'colours') drawWear(ctx, act.wear, r, other, t);
  if (act.wear === 'cap') drawStink(ctx, r, age);
  const dressed = act.kind === 'boom' && age > FUSE + 0.15;
  if (act.kind === 'mute') {
    ctx.fillStyle = '#c9ccd6';
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = r * 0.03;
    for (const a of [-0.35, 0.35]) {
      ctx.save();
      ctx.translate(0, r * 0.42);
      ctx.rotate(a);
      ctx.fillRect(-r * 0.5, -r * 0.1, r, r * 0.2);
      ctx.strokeRect(-r * 0.5, -r * 0.1, r, r * 0.2);
      ctx.restore();
    }
  }
  if (act.kind === 'boom' && age > FUSE) {
    // a few grey smudges and a wisp of smoke; the face and its colour stay as they are
    ctx.fillStyle = 'rgba(214,216,226,0.6)';
    for (const [x, y, s, a] of [
      [-0.62, 0.34, 0.15, 0.5],
      [0.66, -0.3, 0.12, -0.4],
      [-0.42, -0.68, 0.11, 0.2],
      [0.52, 0.42, 0.13, 0.7],
    ] as const) {
      ctx.beginPath();
      ctx.ellipse(x * r, y * r, s * r * 1.35, s * r * 0.8, a, 0, TAU);
      ctx.fill();
    }
    for (let i = 0; i < 6; i++) {
      const u = (age * 0.7 + i / 6) % 1;
      ctx.globalAlpha = 0.5 * (1 - u);
      ctx.fillStyle = '#e4e6ef';
      ctx.beginPath();
      ctx.arc((i % 2 ? 1 : -1) * r * (0.35 + 0.25 * Math.sin(age * 2 + i)), -r * (0.95 + u * 1.1), r * (0.09 + 0.16 * u), 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  if (dressed) drawWear(ctx, 'tutu', r, other, t);
  ctx.restore();
  if (misery && act.kind !== 'boom') drawTears(ctx, r, age);
  // arms in front of the body
  p.hands.forEach(([hx, hy], i) => {
    const sd = (i ? 1 : -1) * m;
    const reach = act.kind === 'scrub' ? 0.55 : sd * 0.85;
    const lx = act.kind === 'scrub' ? hx : hx * m;
    limb(ctx, r, skin, reach, 0.2, lx, hy, act.kind === 'scrub' ? 0 : 0.2 * sd);
    blob(ctx, lx * r, hy * r, r * 0.17, r * 0.17, '#ffffff');
  });
  if (act.prop && ['dance', 'eat', 'scrub', 'boom'].includes(act.kind) && !(act.kind === 'boom' && age > FUSE)) {
    const pompom = act.prop === 'pompom';
    const hands = pompom ? p.hands : [held];
    for (const [hx, hy] of hands) {
      ctx.save();
      const flip = act.kind === 'scrub' ? 1 : m;
      ctx.translate((hx - (act.kind === 'scrub' ? 0.3 : 0)) * r * flip, (hy - (act.kind === 'dance' && !pompom ? 0.35 : 0) + (act.kind === 'scrub' ? 0.28 : 0)) * r);
      ctx.rotate(0.2 * Math.sin(age * 7));
      drawProp(ctx, act.prop, r * (act.kind === 'eat' ? 0.95 : act.kind === 'scrub' ? 0.9 : pompom ? 0.75 : 0.85));
      ctx.restore();
    }
  }
  // (once the microphone has walked out there is nothing left to hold)
  if (act.kind === 'sing' && !(act.guest && startled)) {
    const [hx, hy] = held;
    ctx.strokeStyle = '#30343f';
    ctx.lineWidth = r * 0.12;
    ctx.beginPath();
    ctx.moveTo(hx * r * m, (hy + 0.15) * r);
    ctx.lineTo(hx * 0.6 * r * m, (hy - 0.12) * r);
    ctx.stroke();
    blob(ctx, hx * 0.55 * r * m, (hy - 0.16) * r, r * 0.13, r * 0.13, '#9aa3b8');
  }
  // sweat and crumbs
  if (['scrub', 'pushup', 'carry'].includes(act.kind))
    for (let i = 0; i < 5; i++) {
      const u = (age * 1.3 + i * 0.2) % 1;
      const sd = i % 2 ? 1 : -1;
      ctx.globalAlpha = 1 - u;
      blob(ctx, sd * r * (0.8 + u * 0.8), r * (-0.8 - Math.sin(u * Math.PI) * 0.4 + u * 0.5), r * 0.05, r * 0.08, '#8fd8ff');
    }
  if (act.kind === 'eat')
    for (let i = 0; i < 9; i++) {
      const u = (age * 1.9 + i * 0.11) % 1;
      ctx.globalAlpha = 1 - u;
      ctx.fillStyle = ['#ffd84d', '#5fd35f', '#e79a3c'][i % 3];
      ctx.fillRect(Math.cos(i * 2.4) * r * (0.3 + u), r * (0.4 + u * u * 1.1) - Math.abs(Math.sin(i)) * r * 0.3, r * 0.09, r * 0.07);
    }
  ctx.restore();
}

/** disco lights and floor tiles */
function drawDisco(ctx: Ctx, st: Stage): void {
  const { W, H, floor, age } = st;
  const beat = Math.floor(age * BPS);
  const colors = ['#ff4d8d', '#3d8bff', '#3ddc84', '#ffd84d', '#b45cff'];
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 6; i++) {
    const a = Math.PI / 2 + (i - 2.5) * 0.24 + Math.sin(age * 2.4 + i * 1.7) * 0.22;
    ctx.globalAlpha = 0.17;
    ctx.fillStyle = colors[(i + beat) % colors.length];
    ctx.beginPath();
    ctx.moveTo(W / 2, -60);
    ctx.lineTo(W / 2 + Math.cos(a - 0.08) * H, Math.sin(a - 0.08) * H);
    ctx.lineTo(W / 2 + Math.cos(a + 0.08) * H, Math.sin(a + 0.08) * H);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  ctx.save();
  for (let row = 0; row < 2; row++)
    for (let i = 0; i < 7; i++) {
      const y0 = floor + row * 46 - 6;
      const k0 = 1 + row * 0.12;
      const k1 = k0 + 0.12;
      const X = (j: number, k: number) => W / 2 + (j - 3.5) * (W / 6.4) * k;
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = colors[(i * 2 + row * 3 + beat) % colors.length];
      ctx.beginPath();
      ctx.moveTo(X(i, k0) + 3, y0);
      ctx.lineTo(X(i + 1, k0) - 3, y0);
      ctx.lineTo(X(i + 1, k1) - 3, y0 + 42);
      ctx.lineTo(X(i, k1) + 3, y0 + 42);
      ctx.closePath();
      ctx.fill();
    }
  ctx.restore();
}

function floating(ctx: Ctx, st: Stage, prop: 'note' | 'zzz', count: number): void {
  for (let i = 0; i < count; i++) {
    const u = (st.age * 0.45 + i / count) % 1;
    ctx.save();
    ctx.globalAlpha *= Math.min(1, u * 6, (1 - u) * 3);
    ctx.translate(st.W * (0.5 + (((i * 37) % 100) / 100 - 0.5) * 0.9) + Math.sin(st.age * 3 + i) * 24, st.floor - st.r * (1 + u * 3.6));
    ctx.rotate(0.25 * Math.sin(st.age * 4 + i));
    if (prop === 'note') drawProp(ctx, prop, st.r * 0.5);
    else {
      ctx.font = `900 ${Math.round(st.r * (0.35 + u * 0.4))}px Arial, sans-serif`;
      ctx.fillStyle = '#9fd8ff';
      ctx.textAlign = 'center';
      ctx.fillText('Z', 0, 0);
    }
    ctx.restore();
  }
}

/** what losing would look like: behind the opening card, cut off before the invention goes off */
/** two fountains */
function drawTears(ctx: Ctx, r: number, age: number): void {
  ctx.save();
  ctx.fillStyle = '#8fdcff';
  ctx.strokeStyle = 'rgba(20,60,110,0.55)';
  ctx.lineWidth = r * 0.02;
  for (const sd of [-1, 1])
    for (let i = 0; i < 4; i++) {
      const u = (age * 1.5 + i / 4) % 1;
      const x = sd * r * (0.55 + u * 0.85);
      const y = r * (-0.12 - 0.75 * u + 1.9 * u * u);
      ctx.globalAlpha = Math.min(1, (1 - u) * 3);
      ctx.beginPath();
      ctx.ellipse(x, y, r * 0.075, r * 0.11, sd * 0.5, 0, TAU);
      ctx.fill();
      ctx.stroke();
    }
  ctx.restore();
}

/** the whole line at once, the words light up as they are sung (seconds of the wail, see engine/audio/sfx.ts) */
const SUNG_AT = [0, 0.48, 1.42, 1.76];
export function drawKaraoke(ctx: Ctx, W: number, y: number, words: readonly string[], age: number): void {
  ctx.save();
  ctx.translate(W / 2, y);
  ctx.fillStyle = 'rgba(12,6,34,0.9)';
  ctx.strokeStyle = '#ffd84d';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.roundRect(-W / 2 + 24, -84, W - 48, 168, 40);
  ctx.fill();
  ctx.stroke();
  ctx.font = '900 84px Arial, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  const gap = 24;
  const widths = words.map((w) => ctx.measureText(w).width);
  const sum = widths.reduce((a, w) => a + w + gap, -gap);
  const k = Math.min(1, (W - 120) / sum);
  ctx.scale(k, k);
  let x = -sum / 2;
  words.forEach((w, i) => {
    const on = age >= SUNG_AT[i];
    const now = on && !(age >= (SUNG_AT[i + 1] ?? Infinity));
    ctx.save();
    ctx.translate(x + widths[i] / 2, now ? -8 * Math.abs(Math.sin(age * 18)) : 4);
    if (now) ctx.rotate(0.05 * Math.sin(age * 31));
    ctx.fillStyle = on ? '#ffd84d' : '#ffffff';
    ctx.fillText(w, 0, 0);
    ctx.restore();
    x += widths[i] + gap;
  });
  ctx.restore();
}

/** the song's title on a strip, for everybody watching without sound */
export function drawNowPlaying(ctx: Ctx, W: number, y: number, title: string, t: number, label = 'NOW PLAYING'): void {
  ctx.save();
  ctx.font = '900 60px Arial, sans-serif';
  const text = `“${title}”`;
  const tw = ctx.measureText(text).width;
  const k = Math.min(1, (W - 130) / tw);
  const w = tw * k + 80;
  ctx.translate(W / 2, y);
  ctx.rotate(0.012 * Math.sin(t * 9));
  ctx.fillStyle = '#ffd84d';
  ctx.beginPath();
  ctx.roundRect(-w / 2, -66, w, 132, 40);
  ctx.fill();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#7a1230';
  ctx.font = '900 36px Arial, sans-serif';
  ctx.fillText(`${label}:`, 0, -34);
  ctx.font = '900 60px Arial, sans-serif';
  ctx.scale(k, k);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#1a1033';
  ctx.fillText(text, 0, 22 / k);
  ctx.restore();
}

export function drawTeaser(ctx: Ctx, W: number, H: number, act: Act, performer: Character, other: Character, t: number): void {
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#1b0f3d');
  bg.addColorStop(0.7, '#4a1d6e');
  bg.addColorStop(1, '#0a0618');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  const land = W > H;
  const age = act.kind === 'boom' ? t * 0.34 : t + 0.3;
  drawAct(ctx, { W, H, floor: H * (land ? 0.97 : 0.775), r: land ? H * 0.13 : W * (act.kind === 'carry' ? 0.145 : 0.2), age, misery: true }, act, performer, other, false, t);
}

/** when each of the two complains in the opening of the short format */
export const OPEN_AT = [0.6, 2.2] as const;

/** the opening of the short format: one of the two will have to do this, so both of them already suffer */
export function drawDuo(ctx: Ctx, W: number, H: number, act: Act, a: Character, b: Character, t: number): void {
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#2b2f96');
  bg.addColorStop(0.6, '#6a2ea6');
  bg.addColorStop(1, '#2a0f3d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  const land = W > H;
  // the invention hisses, but nobody sees yet what it does
  // nobody sings before they have to: they stand there with the microphone and shake
  if (act.lyrics) act = { ...act, kind: 'boom', prop: 'mic' };
  const age = act.kind === 'boom' ? t * 0.24 : t + 0.3;
  const r = land ? H * 0.13 : W * (act.kind === 'carry' ? 0.13 : act.kind === 'pushup' ? 0.155 : 0.16);
  const floor = H * (land ? 0.97 : 0.755);
  const st: Stage = { W, H, floor, r, age };
  if (isDance(act)) {
    drawDisco(ctx, st);
    floating(ctx, st, 'note', 6);
  }
  if (act.kind === 'sleep') floating(ctx, st, 'zzz', 5);
  [a, b].forEach((ch, i) => {
    const x = W * (i ? 0.725 : 0.275);
    const at = act.kind === 'boom' ? age : age + i * 0.55;
    if (act.kind === 'sleep' && act.prop)
      for (let k = 0; k < 4; k++) {
        ctx.save();
        ctx.translate(x + (i ? 1 : -1) * r * 0.95, floor - r * (0.2 + k * 0.36));
        ctx.rotate(k % 2 ? 0.06 : -0.05);
        drawProp(ctx, act.prop, r * 0.8);
        ctx.restore();
      }
    // whoever speaks jumps up and grows, the other one shrinks back
    const mine = t - OPEN_AT[i];
    const speaks = mine >= 0 && (i === 1 || t < OPEN_AT[1]);
    const heard = t >= OPEN_AT[0] && !speaks;
    const hop = speaks ? Math.abs(Math.sin(mine * 9)) * Math.exp(-mine * 1.6) * r * 0.55 : 0;
    const size = r * (speaks ? 1 + 0.12 * Math.min(1, mine / 0.12) : heard ? 0.92 : 1);
    drawPerformer(ctx, ch, i ? a : b, act, x, floor - hop, size, at, t + i * 0.7, i === 0 && act.kind !== 'scrub', true);
  });
  const said = act.kind === 'shout' && age % 1.5 < 0.95 ? act.say : '';
  if (said) {
    ctx.save();
    ctx.translate(W / 2, floor - r * 2.9);
    ctx.rotate(-0.04);
    ctx.font = '900 96px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 18;
    ctx.strokeStyle = 'rgba(0,0,0,0.85)';
    ctx.strokeText(said, 0, 0);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(said, 0, 0);
    ctx.restore();
  }
}

/** seconds into a dance when the watcher cannot resist any longer */
const JOIN_AT = 4.4;

/** the thing they were talking about, alive: googly eyes, short legs, a name tag and a friendly wave */
export function drawGuest(ctx: Ctx, g: Guest, x: number, floor: number, s: number, age: number, talk: boolean, leaving = false): void {
  const walk = leaving ? 0 : Math.min(1, age / GUEST_WALK);
  const step = walk < 1 ? Math.sin(age * 34) : 0;
  const hop = walk < 1 ? Math.abs(step) * 0.12 : talk ? Math.abs(Math.sin(age * 9)) * 0.05 : 0;
  const cy = -s * (0.72 + hop);
  ctx.save();
  ctx.translate(x, floor);
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath();
  ctx.ellipse(0, 6, s * 0.46, s * 0.08, 0, 0, TAU);
  ctx.fill();
  const skin = '#ffe9c9';
  for (const sd of [-1, 1]) {
    const lift = Math.max(0, step * sd) * 0.16;
    limb(ctx, s, skin, sd * 0.17, cy / s + 0.3, sd * 0.2, -0.05 - lift, 0.05 * sd);
    blob(ctx, sd * s * 0.24, -s * (0.05 + lift), s * 0.12, s * 0.06, '#ffffff');
  }
  // one arm hangs, the other waves
  const wave = Math.sin(age * 11) * 0.14;
  limb(ctx, s, skin, 0.4, cy / s + 0.1, 0.62, cy / s + 0.34, 0.1);
  blob(ctx, s * 0.62, cy + s * 0.34, s * 0.08, s * 0.08, '#ffffff');
  limb(ctx, s, skin, -0.4, cy / s, -0.62 + wave, cy / s - 0.46, -0.1);
  blob(ctx, s * (-0.62 + wave), cy - s * 0.46, s * 0.09, s * 0.09, '#ffffff');
  if (leaving) {
    ctx.save();
    ctx.translate(s * (-0.62 + wave), cy - s * 0.22);
    drawProp(ctx, 'bag', s * 0.62);
    ctx.restore();
  }
  ctx.save();
  ctx.translate(0, cy);
  ctx.rotate(0.05 * Math.sin(age * 6));
  drawProp(ctx, g.prop, s);
  // eyes that do not quite agree
  for (const sd of [-1, 1]) {
    blob(ctx, sd * s * 0.16, -s * 0.16, s * 0.135, s * 0.15, '#ffffff');
    ctx.fillStyle = '#1a1033';
    ctx.beginPath();
    ctx.arc(sd * s * 0.16 - s * (sd < 0 ? 0.05 : 0.02), -s * 0.15 + s * 0.03 * Math.sin(age * 5 + sd), s * 0.055, 0, TAU);
    ctx.fill();
  }
  const open = talk ? 0.03 + 0.07 * Math.abs(Math.sin(age * 17)) : 0.03;
  blob(ctx, 0, s * 0.09, s * 0.11, s * open, '#7a1230');
  ctx.restore();
  // HELLO, I AM …
  const pop = g.name && !leaving ? Math.min(1, Math.max(0, age - GUEST_WALK * 0.6) / 0.2) : 0;
  if (pop > 0) {
    // (a long name moves in from the edge of the picture)
    ctx.font = '900 62px Arial, sans-serif';
    ctx.translate(-Math.max(0, ctx.measureText(g.name).width / 2 - 150), cy - s * 0.98);
    ctx.scale(pop, pop);
    ctx.rotate(-0.05);
    ctx.font = '900 62px Arial, sans-serif';
    const w = Math.max(250, ctx.measureText(g.name).width + 56);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(-w / 2, -72, w, 144, 22);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#d9223f';
    ctx.beginPath();
    ctx.roundRect(-w / 2, -72, w, 54, [22, 22, 0, 0]);
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 32px Arial, sans-serif';
    ctx.fillText('HELLO, I AM', 0, -43);
    ctx.fillStyle = '#1a1033';
    ctx.font = '900 62px Arial, sans-serif';
    ctx.fillText(g.name, 0, 29);
  }
  ctx.restore();
}

/** rising water with foam on top; it is in front of everything, so legs disappear in it */
export function drawFlood(ctx: Ctx, W: number, H: number, floor: number, level: number, color: string, age: number): void {
  if (level <= 0) return;
  const y = floor + 40 - level;
  ctx.save();
  for (const [dy, a, sp] of [
    [-16, 0.4, 2.1],
    [0, 0.62, -2.8],
  ] as const) {
    ctx.globalAlpha = a;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += W / 24) ctx.lineTo(x, y + dy + Math.sin(x * 0.011 + age * sp) * 15);
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalAlpha = 0.95;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 9;
  ctx.beginPath();
  for (let x = 0; x <= W; x += W / 24) ctx.lineTo(x, y + Math.sin(x * 0.011 - age * 2.8) * 15);
  ctx.stroke();
  // a duck, because there is always a duck
  const dx = W * (0.12 + 0.05 * Math.sin(age * 0.9));
  const dy = y - 14 + Math.sin(dx * 0.011 - age * 2.8) * 15;
  ctx.globalAlpha = 1;
  blob(ctx, dx, dy, 46, 28, '#ffd84d');
  blob(ctx, dx + 34, dy - 34, 25, 24, '#ffd84d');
  blob(ctx, dx + 62, dy - 32, 13, 7, '#ff8a2b');
  ctx.fillStyle = '#1a1033';
  ctx.beginPath();
  ctx.arc(dx + 40, dy - 40, 5, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** a jet of water shooting up from (x, y) */
function drawJet(ctx: Ctx, x: number, y: number, power: number, color: string, age: number): void {
  ctx.save();
  for (let i = 0; i < 46; i++) {
    const u = (age * 1.25 + i * 0.137) % 1;
    const side = Math.sin(i * 12.9898) * 1.3;
    ctx.globalAlpha = Math.min(1, (1 - u) * 2.5);
    blob(ctx, x + side * u * 230 * power, y - Math.sin(u * Math.PI * 0.86) * 620 * power + u * u * 160, 17 + 9 * Math.abs(side), 20, i % 4 ? color : '#ffffff');
  }
  ctx.restore();
}

/** after the guest has spoken: everything it was hiding (seconds after its entrance) */
export const FINALE_AT = 1.5;
/** when a guest who quits walks out again */
export const QUIT_AT = 1.85;

/** its whole family comes to look */
function drawFamily(ctx: Ctx, g: Guest, W: number, floor: number, age: number): void {
  for (let i = 0; i < 9; i++) {
    const a = age - i * 0.13;
    if (a <= 0) continue;
    const s = W * (0.15 + 0.03 * ((i * 7) % 3));
    // they fill the front from both sides
    const slot = [0.09, 0.92, 0.27, 0.74, 0.5, 0.18, 0.83, 0.38, 0.63][i];
    const from = slot < 0.5 ? -0.2 : 1.2;
    const k = 1 - (1 - Math.min(1, a / 0.4)) ** 3;
    drawGuest(ctx, { ...g, name: '' }, W * (from + (slot - from) * k), floor + (i < 5 ? 62 : 18), s, a + i, false);
  }
}

/** the dogs start to leave */
export const DOGS_AT = 1.95;
/** they were promised in the opening: three dogs run away from the song, with luggage */
function drawDogs(ctx: Ctx, W: number, floor: number, age: number): void {
  for (let i = 0; i < 3; i++) {
    const u = (age - i * 0.42) / 1.5;
    if (u <= 0 || u >= 1) continue;
    const s = W * [0.13, 0.1, 0.075][i];
    const [coat, dark] = [
      ['#c98a4b', '#7d4d22'],
      ['#f1e3cf', '#8a6a4f'],
      ['#8d93a8', '#4b5064'],
    ][i];
    const run = age * 24 + i;
    ctx.save();
    ctx.translate(W * (1.2 - 1.4 * u), floor + 44 - Math.abs(Math.sin(run / 2)) * s * 0.28);
    ctx.strokeStyle = dark;
    ctx.lineCap = 'round';
    ctx.lineWidth = s * 0.15;
    // legs, then the tail between them and the body
    for (const [x, ph] of [
      [-0.45, 0],
      [-0.25, 2],
      [0.4, 3.4],
      [0.6, 5],
    ]) {
      ctx.beginPath();
      ctx.moveTo(x * s, -s * 0.5);
      ctx.lineTo((x + 0.24 * Math.sin(run + ph)) * s, 0);
      ctx.stroke();
    }
    ctx.strokeStyle = coat;
    ctx.beginPath();
    ctx.moveTo(s * 0.7, -s * 0.75);
    ctx.quadraticCurveTo(s * 1.05, -s * 0.8, s * 1.1, -s * (1.1 + 0.1 * Math.sin(run)));
    ctx.stroke();
    blob(ctx, s * 0.08, -s * 0.68, s * 0.76, s * 0.33, coat);
    blob(ctx, -s * 0.72, -s * 1.08, s * 0.38, s * 0.35, coat);
    blob(ctx, -s * 1.03, -s * 0.98, s * 0.23, s * 0.16, coat);
    blob(ctx, -s * 1.24, -s * 1.04, s * 0.07, s * 0.06, '#1a1033');
    // ears flat on the head, eyes wide open
    blob(ctx, -s * 0.5, -s * 1.1, s * 0.13, s * 0.3, dark);
    blob(ctx, -s * 0.84, -s * 1.2, s * 0.12, s * 0.13, '#ffffff');
    blob(ctx, -s * 0.87, -s * 1.19, s * 0.05, s * 0.06, '#1a1033');
    // the suitcase
    ctx.fillStyle = ['#d9223f', '#2f7de0', '#2fae5a'][i];
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = s * 0.05;
    ctx.beginPath();
    ctx.roundRect(-s * 0.22, -s * 1.52, s * 0.8, s * 0.54, s * 0.08);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(s * 0.05, -s * 1.66, s * 0.26, s * 0.14, s * 0.04);
    ctx.stroke();
    ctx.restore();
  }
}

/** the glass between you and the noise gives up */
const CRACK_AT = 1.7;
/** (a song breaks it with its long last note, and only then the dogs have had enough) */
export const crackAt = (act: Act): number => (act.dogs ? 1.8 : CRACK_AT);
function drawCracks(ctx: Ctx, W: number, H: number, age: number): void {
  const grow = Math.min(1, age / 0.18);
  // the first hit, and a second one a moment later
  const hits: Array<[number, number, number, number]> = [[W * 0.9, H * 0.33, 1.25, grow]];
  if (age > 0.75) hits.push([W * 0.08, H * 0.36, 1.1, Math.min(1, (age - 0.75) / 0.18)]);
  ctx.save();
  // (the headline stays readable)
  ctx.beginPath();
  ctx.rect(0, H * 0.185, W, H);
  ctx.clip();
  // a hole with sharp teeth, and long pointed cracks (thin even lines and rings look like a spider's web)
  ctx.lineJoin = 'miter';
  for (const [x, y, size, k] of hits) {
    const R = W * 0.44 * size * k;
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU + 0.3 * Math.sin(i * 7.3);
      const d = R * (0.6 + 0.4 * Math.abs(Math.sin(i * 3.7 + 1)));
      const bend = 0.13 * (i % 2 ? 1 : -1);
      const p = (dist: number, ang: number): [number, number] => [x + Math.cos(ang) * dist, y + Math.sin(ang) * dist];
      ctx.beginPath();
      ctx.moveTo(...p(R * 0.1, a - 0.28));
      ctx.lineTo(...p(d * 0.5, a + bend - 0.018));
      ctx.lineTo(...p(d, a));
      ctx.lineTo(...p(d * 0.5, a + bend + 0.03));
      ctx.lineTo(...p(R * 0.1, a + 0.28));
      ctx.closePath();
      ctx.fill();
    }
    ctx.beginPath();
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * TAU;
      const d = R * (i % 2 ? 0.13 : 0.2 + 0.04 * Math.sin(i * 5));
      ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
    }
    ctx.closePath();
    ctx.fillStyle = '#0d0722';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6;
    ctx.fill();
    ctx.stroke();
  }
  if (age < 0.12) {
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();
}

/** one, two, three… ninety-four (never more than promised) */
const pushups = (age: number): number => (age < 1.2 ? 1 + Math.floor(age / 0.4) : Math.min(100, 94 + Math.floor((age - 1.2) / 0.9)));

/** the whole performance; `twin`: two of the performer at once */
export function drawAct(ctx: Ctx, st: Stage, act: Act, performer: Character, other: Character, twin: boolean, t: number): void {
  const { W, floor, age } = st;
  const party = act.kind === 'dance' || act.kind === 'sing' || (act.kind === 'boom' && age > FUSE + LANDED);
  if (party) drawDisco(ctx, st);
  if (party) floating(ctx, st, 'note', 7);
  // (behind everybody, so that no face and no name tag is crossed out)
  if (st.guestAt !== undefined && (act.lyrics || act.kind === 'shout') && age > crackAt(act)) drawCracks(ctx, W, st.H, age - crackAt(act));
  if (act.kind === 'sleep') floating(ctx, st, 'zzz', 5);
  if (act.kind === 'sleep' && act.prop)
    for (let i = 0; i < 8; i++) {
      ctx.save();
      ctx.translate(W / 2 + -st.r * (i % 2 ? 1.25 : 1.45), floor - st.r * (0.25 + Math.floor(i / 2) * 0.42));
      ctx.rotate(i % 2 ? 0.06 : -0.05);
      drawProp(ctx, act.prop, st.r * 0.8);
      ctx.restore();
    }
  const pair = act.kind === 'sing' && !act.solo;
  // a dance is catching: at the end even the hats and the notes get up and dance
  const extras = st.extrasAt !== undefined && isDance(act) ? age - st.extrasAt : -1;
  const crowd = (): void => {
    if (extras <= 0) return;
    const worn = act.wear === 'sombrero' || act.wear === 'cap' || act.wear === 'shades' ? act.wear : 'note';
    drawFamily(ctx, { prop: act.prop ?? worn, name: '', says: '' }, W, floor, extras);
  };
  // the one who laughed the loudest ends up dancing along, in the same outfit
  const joins = act.kind === 'dance' || (act.kind === 'boom' && !!act.reply && st.join !== undefined);
  const join = joins && !twin && age > (st.join ?? JOIN_AT) ? Math.min(1, (age - (st.join ?? JOIN_AT)) / 0.35) : 0;
  if (join) {
    const k = 1 - (1 - join) ** 3;
    const jr = st.r * (1 - 0.26 * k);
    drawPerformer(ctx, performer, other, act, W * (0.5 - 0.21 * k), floor, jr, age, t, false);
    drawPerformer(ctx, other, performer, act, W * (1.2 - 0.49 * k), floor, jr, age, t + 0.7, true);
    crowd();
    return;
  }
  // …or the guest does the walking: the performer makes room, and stops smiling
  const came = act.guest && st.guestAt !== undefined && !twin && !pair ? age - st.guestAt : -1;
  // whoever quits really goes
  const leave = act.quits ? Math.min(1, Math.max(0, (came - QUIT_AT) / 1.1)) : 0;
  const room = came > 0 ? (1 - (1 - Math.min(1, came / GUEST_WALK)) ** 3) * (1 - leave) : 0;
  // the thing that leaks stands on the right from the start; the guest climbs out of it
  const source = st.guestAt !== undefined ? act.flood?.source : undefined;
  if (source) {
    ctx.save();
    ctx.translate(W * 0.8 + (came > FINALE_AT ? Math.sin(age * 70) * 5 : 0), floor - W * 0.15);
    drawProp(ctx, source, W * 0.33);
    ctx.restore();
    drawJet(ctx, W * 0.78, floor - W * 0.17, came > FINALE_AT ? 1.25 : 0.22 + 0.06 * Math.sin(age * 9), act.flood!.color, age);
  }
  const r = st.r * (twin || pair ? 0.74 : source ? 0.76 : 1 - 0.24 * room);
  const xs = twin || pair ? [W * 0.29, W * 0.71] : [W * (source ? 0.33 : 0.5 - 0.17 * room)];
  xs.forEach((x, i) => {
    const partner = pair && i === 1;
    drawPerformer(ctx, partner ? other : performer, partner ? performer : other, act, x, floor, r, age, t + i * 0.7, i === 1, st.misery || came > 0, came > 0);
  });
  if (came > 0) {
    if (source) drawGuest(ctx, act.guest!, W * 0.78, floor - W * 0.17 * room, W * 0.29 * room, came, came < 2);
    else if (leave < 1)
      drawGuest(ctx, act.guest!, W * (leave ? 0.78 + 0.6 * leave : 1.25 - 0.47 * room), floor, W * 0.33, came, came < Math.min(2.4, act.quits ? QUIT_AT : 9), leave > 0);
    if (!act.flood && !act.solo && came > FINALE_AT) drawFamily(ctx, act.guest!, W, floor, came - FINALE_AT);
  } else if (!twin && !pair) {
    // the other one watches from the side and cannot hold back
    const sr = st.r * 0.42;
    // on the side where nothing is held
    const x = act.kind === 'scrub' ? sr * 1.7 : W - sr * 1.25;
    // (a song is no laughing matter: both hands on the ears)
    const hurt = !!act.lyrics;
    const y = floor - sr - (hurt ? 0 : Math.abs(Math.sin(age * 9)) * sr * 0.35);
    drawCharacter(ctx, other, x + (hurt ? Math.sin(age * 47) * 5 : 0), y, sr, {
      body: true,
      t,
      mood: hurt ? 'shock' : 'happy',
      lookX: -1,
      talk: 0.4 + 0.4 * Math.abs(Math.sin(age * 12)),
      bare: act.wear === 'sombrero' || act.wear === 'cap',
    });
    if (hurt)
      for (const sd of [-1, 1]) {
        limb(ctx, sr, other.color, x / sr + sd * 0.8, y / sr + 0.55, x / sr + sd * 0.98, y / sr - 0.12, 0.5 * sd);
        blob(ctx, x + sd * sr * 0.98, y - sr * 0.12, sr * 0.24, sr * 0.28, '#ffffff');
      }
  }
  crowd();
  if (act.flood && st.guestAt !== undefined) {
    // slowly at first… and then not
    const burst = Math.max(0, came - FINALE_AT);
    drawFlood(ctx, W, st.H, floor, 46 + Math.min(age, 5) * 14 + Math.min(1, burst / 1.6) * st.H * 0.095, act.flood.color, age);
  }
  const blast = act.kind === 'boom' ? age - FUSE : -1;
  if (blast > 0 && blast < 0.9) {
    const u = blast / 0.9;
    ctx.save();
    ctx.globalAlpha = 1 - u;
    for (const [k, c] of [
      [1, '#ff8a2b'],
      [0.72, '#ffd84d'],
      [0.4, '#ffffff'],
    ] as const) {
      ctx.fillStyle = c;
      ctx.beginPath();
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * TAU;
        const d = st.r * (1 + u * 2.2) * k * (i % 2 ? 1.35 : 0.9);
        ctx.lineTo(W / 2 + Math.cos(a) * d, floor - st.r * 1.4 + Math.sin(a) * d);
      }
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
  if (act.dogs && st.guestAt !== undefined) drawDogs(ctx, W, floor, age - DOGS_AT);
  const said = act.kind === 'shout' ? (age % 1.5 < 0.95 ? act.say : '') : act.kind === 'pushup' ? `${pushups(age)}!` : '';
  if (said) {
    const k = 1 + 0.06 * Math.sin(age * 30);
    ctx.save();
    ctx.translate(W / 2, floor - st.r * (act.kind === 'pushup' ? 3.25 : 2.95));
    ctx.rotate(-0.04);
    ctx.scale(k, k);
    ctx.font = '900 112px Arial, sans-serif';
    const w = ctx.measureText(said).width;
    if (w > W - 100) ctx.scale((W - 100) / w, (W - 100) / w);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 18;
    ctx.strokeStyle = 'rgba(0,0,0,0.85)';
    ctx.strokeText(said, 0, 0);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(said, 0, 0);
    ctx.restore();
  }
}
