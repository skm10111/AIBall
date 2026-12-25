/** The things the characters bet for, drawn as simple shapes (no image files, no emoji font), and the pile they make. */
import type { Prop } from '../../smart/library/betCards';

type Ctx = CanvasRenderingContext2D;
const INK = '#1a1230';

/** one prop centred on (0,0), about `s` wide */
export function drawProp(ctx: Ctx, kind: Prop, s: number): void {
  ctx.save();
  // everything is designed on a 100 x 100 square
  ctx.scale(s / 100, s / 100);
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = INK;
  const shape = (fill: string, path: () => void, stroke = true) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    path();
    ctx.fill();
    if (stroke) ctx.stroke();
  };
  const circle = (fill: string, x: number, y: number, r: number, stroke = true) => shape(fill, () => ctx.arc(x, y, r, 0, Math.PI * 2), stroke);
  const box = (fill: string, x: number, y: number, w: number, h: number, r = 6, stroke = true) => shape(fill, () => ctx.roundRect(x, y, w, h, r), stroke);
  const poly = (fill: string, pts: number[][], stroke = true) =>
    shape(
      fill,
      () => {
        pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.closePath();
      },
      stroke,
    );
  const line = (pts: number[][], color = INK, w = 5) => {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
    ctx.restore();
  };
  switch (kind) {
    case 'taco':
      for (let i = 0; i < 5; i++) circle(i % 2 ? '#ff5a4d' : '#5fd35f', -32 + i * 16, -18 - (i === 2 ? 12 : i % 2 ? 9 : 0), 13);
      shape('#ffc64a', () => {
        ctx.arc(0, 22, 46, Math.PI, 0);
        ctx.closePath();
      });
      for (const [x, y] of [
        [-22, 6],
        [2, -8],
        [22, 8],
        [-4, 12],
      ])
        circle('#e39a22', x, y, 3, false);
      break;
    case 'plate':
      circle('#f4f7ff', 0, 0, 44);
      circle('#d5def2', 0, 0, 27);
      shape('#9a6a35', () => ctx.ellipse(6, 4, 15, 9, 0.5, 0, Math.PI * 2), false);
      circle('#d8472f', -10, -8, 6, false);
      break;
    case 'sombrero':
      shape('#f0b13c', () => ctx.ellipse(0, 20, 48, 15, 0, 0, Math.PI * 2));
      shape('#ffd062', () => {
        ctx.moveTo(-22, 16);
        ctx.quadraticCurveTo(-18, -38, 0, -38);
        ctx.quadraticCurveTo(18, -38, 22, 16);
        ctx.closePath();
      });
      line(
        [
          [-20, 6],
          [20, 6],
        ],
        '#e0393e',
        9,
      );
      break;
    case 'note':
      line(
        [
          [-14, 28],
          [-14, -34],
          [30, -42],
          [30, 18],
        ],
        '#ffd84d',
        9,
      );
      circle('#ffd84d', -25, 29, 13);
      circle('#ffd84d', 19, 20, 13);
      break;
    case 'bag':
      line(
        [
          [-14, -24],
          [-14, -42],
          [14, -42],
          [14, -24],
        ],
        INK,
        8,
      );
      box('#4fa3ff', -42, -26, 84, 62, 12);
      box('#2f6fc4', -26, -26, 9, 62, 0, false);
      box('#2f6fc4', 17, -26, 9, 62, 0, false);
      break;
    case 'clover':
      line(
        [
          [0, 6],
          [12, 44],
        ],
        '#1f7a3a',
        8,
      );
      for (const [x, y] of [
        [-17, -17],
        [17, -17],
        [-17, 13],
        [17, 13],
      ])
        circle('#3ddc6a', x, y, 19);
      circle('#3ddc6a', 0, -2, 12, false);
      break;
    case 'tools':
      box('#e0393e', -44, -10, 88, 46, 8);
      box('#b3262b', -44, -10, 88, 13, 5);
      line(
        [
          [-16, -12],
          [-16, -30],
          [16, -30],
          [16, -12],
        ],
        INK,
        8,
      );
      box('#ffd84d', -8, -4, 16, 14, 3);
      break;
    case 'bomb':
      circle('#39345c', -4, 10, 33);
      box('#6a6496', 8, -32, 20, 16, 4);
      line(
        [
          [20, -32],
          [32, -44],
        ],
        '#d9b27a',
        7,
      );
      circle('#ffb02e', 36, -44, 9, false);
      circle('#ffffff', -16, -2, 7, false);
      break;
    case 'coffee':
      ctx.beginPath();
      ctx.arc(28, 8, 15, 0, Math.PI * 2);
      ctx.lineWidth = 9;
      ctx.stroke();
      ctx.lineWidth = 5;
      box('#ffffff', -34, -16, 60, 56, 10);
      shape('#7a4a26', () => ctx.ellipse(-4, -14, 27, 7, 0, 0, Math.PI * 2));
      line(
        [
          [-14, -30],
          [-9, -44],
        ],
        '#d9e2ff',
        6,
      );
      line(
        [
          [6, -30],
          [11, -44],
        ],
        '#d9e2ff',
        6,
      );
      break;
    case 'brush':
      line(
        [
          [-30, 34],
          [14, -14],
        ],
        '#c98d4b',
        12,
      );
      ctx.save();
      ctx.translate(20, -20);
      ctx.rotate(-0.82);
      box('#ff7ab0', -22, -12, 44, 14, 4);
      for (let i = -18; i <= 18; i += 9)
        line(
          [
            [i, 4],
            [i, 20],
          ],
          '#ffffff',
          6,
        );
      ctx.restore();
      break;
    case 'letter':
      box('#ffffff', -44, -30, 88, 60, 6);
      line([
        [-42, -26],
        [0, 8],
        [42, -26],
      ]);
      circle('#ff4d6d', 0, 10, 10);
      break;
    case 'book':
      box('#7b5cff', -34, -42, 68, 84, 6);
      box('#ffffff', -26, 28, 60, 11, 2);
      line(
        [
          [-14, -20],
          [18, -20],
        ],
        '#ffffff',
        7,
      );
      line(
        [
          [-14, -4],
          [10, -4],
        ],
        '#ffffff',
        7,
      );
      break;
    case 'robot':
      line([
        [0, -26],
        [0, -42],
      ]);
      circle('#ff4d6d', 0, -44, 6);
      box('#b9c6de', -36, -28, 72, 62, 12);
      circle('#5dffe0', -15, -4, 9);
      circle('#5dffe0', 15, -4, 9);
      line([
        [-16, 18],
        [16, 18],
      ]);
      break;
    case 'zzz':
      ctx.font = '900 62px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 10;
      ctx.strokeText('Shh', 0, 0);
      ctx.fillStyle = '#9fd0ff';
      ctx.fillText('Shh', 0, 0);
      break;
    case 'shades':
      line(
        [
          [-46, -12],
          [46, -12],
        ],
        INK,
        10,
      );
      box('#2b2550', -44, -14, 38, 30, 10);
      box('#2b2550', 6, -14, 38, 30, 10);
      line(
        [
          [-34, 6],
          [-24, -6],
        ],
        '#8fd0ff',
        6,
      );
      line(
        [
          [16, 6],
          [26, -6],
        ],
        '#8fd0ff',
        6,
      );
      break;
    case 'shirt':
      poly('#ff7ac0', [
        [-18, -36],
        [18, -36],
        [46, -16],
        [32, 6],
        [22, 0],
        [22, 40],
        [-22, 40],
        [-22, 0],
        [-32, 6],
        [-46, -16],
      ]);
      shape('#1a1230', () => ctx.arc(0, -36, 11, 0, Math.PI), false);
      break;
    case 'pizza':
      poly('#ffd062', [
        [-38, -24],
        [38, -24],
        [0, 46],
      ]);
      box('#d58a3a', -44, -38, 88, 18, 9);
      circle('#e0393e', -12, -6, 9, false);
      circle('#e0393e', 13, -2, 9, false);
      circle('#e0393e', 0, 20, 8, false);
      break;
    case 'pompom':
      for (let i = 0; i < 12; i++) circle(i % 2 ? '#ff4d8d' : '#ffd84d', Math.cos((i * Math.PI) / 6) * 26, Math.sin((i * Math.PI) / 6) * 26, 13, false);
      circle('#ff8fb8', 0, 0, 22, false);
      break;
    case 'trophy':
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(0, -16, 38, 0.1, Math.PI - 0.1);
      ctx.stroke();
      ctx.lineWidth = 5;
      shape('#ffd84d', () => {
        ctx.moveTo(-27, -40);
        ctx.lineTo(27, -40);
        ctx.quadraticCurveTo(24, 12, 0, 14);
        ctx.quadraticCurveTo(-24, 12, -27, -40);
      });
      box('#ffd84d', -5, 14, 10, 14, 2);
      box('#a86a2a', -22, 26, 44, 14, 4);
      break;
    case 'dumbbell':
      line(
        [
          [-30, 0],
          [30, 0],
        ],
        '#b9c6de',
        11,
      );
      box('#ff5a4d', -42, -27, 17, 54, 5);
      box('#ff5a4d', 25, -27, 17, 54, 5);
      break;
    case 'clock':
      circle('#ff5a4d', -24, -32, 13);
      circle('#ff5a4d', 24, -32, 13);
      circle('#ff5a4d', 0, 4, 38);
      circle('#ffffff', 0, 4, 28);
      line([
        [0, 4],
        [0, -14],
      ]);
      line([
        [0, 4],
        [12, 12],
      ]);
      break;
    case 'burger':
      shape('#e79a3c', () => {
        ctx.arc(0, -4, 42, Math.PI, 0);
        ctx.closePath();
      });
      box('#5fd35f', -46, -5, 92, 11, 5);
      box('#7a4a26', -42, 6, 84, 14, 6);
      box('#e79a3c', -42, 20, 84, 17, 8);
      for (const x of [-18, 0, 18]) circle('#fff3d0', x, -26 - (x ? 0 : 8), 3.5, false);
      break;
    case 'toilet':
      box('#ffffff', 14, -48, 30, 54, 6);
      box('#cfd8e6', 20, -40, 12, 6, 3);
      poly('#ffffff', [
        [-30, 14],
        [34, 14],
        [22, 46],
        [-12, 46],
      ]);
      shape('#ffffff', () => ctx.ellipse(-4, 8, 40, 15, 0, 0, Math.PI * 2));
      shape('#5fb8ff', () => ctx.ellipse(-4, 7, 27, 8, 0, 0, Math.PI * 2));
      break;
    case 'mic':
      box('#30343f', -11, -8, 22, 58, 8);
      box('#ff4d6d', -11, 12, 22, 7, 2, false);
      box('#6f8296', -17, -16, 34, 13, 4);
      circle('#b9c3d6', 0, -32, 25);
      circle('#dfe5f0', -8, -40, 8, false);
      break;
    case 'pipe':
      // a bend with a flange at both ends, still dripping
      box('#8fa3b8', -26, -40, 52, 74, 8);
      box('#b9c9d8', -16, -34, 9, 62, 4, false);
      box('#6f8296', -38, -48, 76, 16, 5);
      box('#6f8296', -38, 26, 76, 16, 5);
      for (const x of [-27, 27]) for (const y of [-40, 34]) circle('#d5dfe8', x, y, 4);
      circle('#5fb8ff', 34, 48, 4, false);
      break;
    case 'sandwich':
      // not from this year
      poly('#e8c07a', [
        [-46, 26],
        [46, 26],
        [40, 40],
        [-40, 40],
      ]);
      box('#7fae3f', -48, 14, 96, 13, 6);
      shape('#ffd84d', () => {
        ctx.moveTo(-46, 8);
        ctx.lineTo(46, 8);
        ctx.lineTo(30, 16);
        ctx.lineTo(18, 32);
        ctx.lineTo(6, 16);
        ctx.closePath();
      });
      box('#ff9aa8', -44, -1, 88, 10, 5);
      shape('#f0cd8c', () => {
        ctx.moveTo(-46, 0);
        ctx.quadraticCurveTo(-52, -36, -20, -38);
        ctx.quadraticCurveTo(0, -46, 20, -38);
        ctx.quadraticCurveTo(52, -36, 46, 0);
        ctx.closePath();
      });
      for (const [x, y, q] of [
        [-30, -12, 7],
        [33, -20, 6],
        [26, -6, 4],
        [-12, -34, 4],
      ])
        circle('#6fa06a', x, y, q, false);
      break;
    case 'crown':
      poly('#ffd84d', [
        [-40, 28],
        [-44, -24],
        [-20, 0],
        [0, -36],
        [20, 0],
        [44, -24],
        [40, 28],
      ]);
      circle('#ff4d6d', 0, 12, 7, false);
      break;
    case 'cap':
      shape('#2746c4', () => {
        ctx.arc(-6, 10, 36, Math.PI, 0);
        ctx.closePath();
      });
      box('#e0393e', -8, 8, 56, 12, 6);
      circle('#ffffff', -8, -8, 8, false);
      break;
  }
  ctx.restore();
}

const hash = (n: number) => {
  const s = Math.sin(n * 91.7 + 47.3) * 24634.6345;
  return s - Math.floor(s);
};

/** seconds until the whole pile has landed */
export const PILE_SECONDS = 1.6;

/**
 * Props rain down and pile up around (cx, floor): `width` wide, `height` high in the middle. `front` false draws the
 * part behind the character, true the part in front, so the character ends up stuck in it.
 */
export function drawPile(ctx: Ctx, kind: Prop, cx: number, floor: number, width: number, height: number, size: number, age: number, front: boolean, count = 34): void {
  for (let i = 0; i < count; i++) {
    if ((i % 3 !== 0) !== front) continue;
    // low and wide first, then the top of the heap
    const level = i / count;
    const x = cx + (hash(i * 3.3) - 0.5) * width * (1 - level * 0.62);
    const rest = floor - size * 0.3 - level * height;
    const t = age - 0.05 - level * (PILE_SECONDS - 0.5) - hash(i) * 0.1;
    if (t < 0) continue;
    const fall = Math.min(1, t / 0.4);
    const top = rest - 1500;
    let y = top + (rest - top) * fall * fall;
    if (fall >= 1) {
      const b = t - 0.4;
      y -= Math.abs(Math.sin(b * 13)) * 26 * Math.exp(-b * 9);
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((hash(i * 7.1) - 0.5) * 1.3 + (1 - fall) * 5);
    drawProp(ctx, kind, size * (0.85 + 0.3 * hash(i * 5.9)));
    ctx.restore();
  }
}
