/**
 * Power Quest Arena: the cast. Every ball is a character with a name, a country, a personality, a costume
 * drawn as vectors on the ball, and its own lines for the things that happen in a race.
 *
 * Rex (red, USA): overconfident and sarcastic, celebrates too early. Carlos (blue, Mexico): friendly, street-smart,
 * always making a deal. Robin (green, Germany): clever, logical, brutally honest. Joye (yellow, Italy): charming,
 * flirty, a little confused and accidentally successful. What they say lives in dialogue-data.ts.
 */

export type CharKey = 'rex' | 'carlos' | 'robin' | 'joye';
export type Country = 'germany' | 'mexico' | 'usa' | 'italy';
export type Mood = 'normal' | 'happy' | 'angry' | 'shock' | 'smug';

export interface Character {
  key: CharKey;
  name: string;
  /** colour word kept as an alias for the scene script ("Red: ...") */
  colorName: string;
  color: string;
  country: Country;
  countryName: string;
  personality: string;
  /** resting face */
  mood: Mood;
}

/** in competitor order: index 0 is the first ball, 3 only takes part in 4-ball races */
export const CAST: readonly Character[] = [
  { key: 'rex', name: 'Rex', colorName: 'Red', color: '#ff4d5e', country: 'usa', countryName: 'USA', personality: 'overconfident, competitive, sarcastic', mood: 'smug' },
  {
    key: 'carlos',
    name: 'Carlos',
    colorName: 'Blue',
    color: '#3d8bff',
    country: 'mexico',
    countryName: 'Mexico',
    personality: 'friendly, street-smart, a born dealmaker',
    mood: 'happy',
  },
  {
    key: 'robin',
    name: 'Robin',
    colorName: 'Green',
    color: '#3ddc84',
    country: 'germany',
    countryName: 'Germany',
    personality: 'intelligent, logical, brutally honest',
    mood: 'normal',
  },
  { key: 'joye', name: 'Joye', colorName: 'Yellow', color: '#ffd23f', country: 'italy', countryName: 'Italy', personality: 'charming, flirty, cheerfully confused', mood: 'happy' },
];

// ---- drawing ----------------------------------------------------------------------------------------------------

/** A small country flag, centred at (x, y). */
export function drawFlag(ctx: CanvasRenderingContext2D, country: Country, x: number, y: number, w: number): void {
  const h = w * 0.62;
  const l = x - w / 2;
  const tp = y - h / 2;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(l, tp, w, h, Math.max(1, w * 0.08));
  ctx.clip();
  if (country === 'germany') {
    ['#111111', '#dd0000', '#ffce00'].forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.fillRect(l, tp + (h / 3) * i, w, h / 3 + 0.5);
    });
  } else if (country === 'italy' || country === 'mexico') {
    const cols = country === 'italy' ? ['#009246', '#ffffff', '#ce2b37'] : ['#006847', '#ffffff', '#ce1126'];
    cols.forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.fillRect(l + (w / 3) * i, tp, w / 3 + 0.5, h);
    });
    if (country === 'mexico') {
      // the emblem, simplified to a small brown disc
      ctx.fillStyle = '#8c5a2b';
      ctx.beginPath();
      ctx.arc(x, y, h * 0.16, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // USA: 7 stripes and a canton with a few stars
    for (let i = 0; i < 7; i++) {
      ctx.fillStyle = i % 2 ? '#ffffff' : '#b22234';
      ctx.fillRect(l, tp + (h / 7) * i, w, h / 7 + 0.5);
    }
    ctx.fillStyle = '#3c3b6e';
    ctx.fillRect(l, tp, w * 0.42, h * (4 / 7));
    ctx.fillStyle = '#ffffff';
    for (let r = 0; r < 3; r++)
      for (let c = 0; c < 3; c++) {
        ctx.beginPath();
        ctx.arc(l + w * 0.42 * ((c + 0.5) / 3), tp + h * (4 / 7) * ((r + 0.5) / 3), Math.max(0.6, w * 0.022), 0, Math.PI * 2);
        ctx.fill();
      }
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = Math.max(1, w * 0.04);
  ctx.beginPath();
  ctx.roundRect(l, tp, w, h, Math.max(1, w * 0.08));
  ctx.stroke();
}

export interface CharacterPose {
  mood?: Mood;
  /** draw the ball itself too (the race draws its own ball body) */
  body?: boolean;
  /** time, for blinking */
  t?: number;
  /** 0–1 mouth opening while talking */
  talk?: number;
  /** where the pupils look (−1 … 1) */
  lookX?: number;
  /** a small prop in hand (Carlos' taco) when the character is large enough */
  props?: boolean;
  /** without the own hat, cap or chain (somebody else wears it, or it is swapped) */
  bare?: boolean;
  /** eyes shut (fast asleep) */
  asleep?: boolean;
}

/**
 * A character at (x, y) with radius r: face (eyes, brows, mouth) and costume, always upright.
 * Rex: a stars-and-stripes baseball cap and a cocky grin. Carlos: a sombrero and a moustache (and a taco).
 * Robin: an alpine hat with a feather and round glasses, deadpan. Joye: slick hair, aviator sunglasses and a gold chain.
 */
export function drawCharacter(ctx: CanvasRenderingContext2D, ch: Character, x: number, y: number, r: number, pose: CharacterPose = {}): void {
  const mood = pose.mood ?? ch.mood;
  const t = pose.t ?? 0;
  const talk = pose.talk ?? 0;
  const look = Math.max(-1, Math.min(1, pose.lookX ?? 0));
  const lw = Math.max(1.2, r * 0.07);
  ctx.save();
  ctx.translate(x, y);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (pose.body) {
    const g = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
    g.addColorStop(0, lighten(ch.color, 0.35));
    g.addColorStop(1, ch.color);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = lw;
    ctx.stroke();
  }
  // behind-the-face accessories
  if (ch.key === 'joye') drawJoyeHair(ctx, r);
  // eyes (Joye's are behind sunglasses)
  const blink = pose.asleep || blinking(t, ch.key) ? 0.12 : 1;
  const ex = r * 0.32;
  const ey = -r * 0.12;
  if (ch.key !== 'joye') {
    const ew = r * 0.2;
    const eh = r * (mood === 'shock' ? 0.27 : mood === 'angry' ? 0.17 : 0.23) * blink;
    for (const sd of [-1, 1]) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(sd * ex, ey, ew, Math.max(r * 0.02, eh), 0, 0, Math.PI * 2);
      ctx.fill();
      if (blink === 1) {
        ctx.fillStyle = '#1a1033';
        ctx.beginPath();
        ctx.arc(sd * ex + look * ew * 0.45, ey + eh * 0.15, r * (mood === 'shock' ? 0.08 : 0.1), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  // brows
  ctx.strokeStyle = '#1a1033';
  ctx.lineWidth = lw * (ch.key === 'rex' ? 1.6 : 1.1);
  const browY = ey - r * 0.3;
  const tilt = mood === 'angry' ? 0.13 : mood === 'shock' ? -0.1 : mood === 'smug' ? 0.04 : -0.05;
  for (const sd of [-1, 1]) {
    if (ch.key === 'joye') continue;
    ctx.beginPath();
    ctx.moveTo(sd * (ex + r * 0.2), browY - tilt * r);
    ctx.lineTo(sd * (ex - r * 0.16), browY + tilt * r);
    ctx.stroke();
  }
  if (ch.key === 'joye') drawSunglasses(ctx, r, ex, ey);
  if (ch.key === 'robin') drawGlasses(ctx, r, ex, ey);
  // mouth
  drawMouth(ctx, ch, r, mood, talk, lw);
  if (ch.key === 'carlos') drawMoustache(ctx, r);
  // headwear on top
  if (pose.bare) {
    // nothing on the head
  } else if (ch.key === 'rex') drawCap(ctx, r);
  else if (ch.key === 'carlos') drawSombrero(ctx, r);
  else if (ch.key === 'robin') drawAlpineHat(ctx, r);
  else drawChain(ctx, r);
  if (ch.key === 'carlos' && pose.props && r >= 30) drawTaco(ctx, r * 0.72, r * 0.72, r * 0.34);
  ctx.restore();
}

function blinking(t: number, key: CharKey): boolean {
  const off = { rex: 0.3, carlos: 1.7, robin: 2.6, joye: 0.9 }[key];
  return (t + off) % 3.4 < 0.12;
}

function drawMouth(ctx: CanvasRenderingContext2D, ch: Character, r: number, mood: Mood, talk: number, lw: number): void {
  const my = r * 0.38;
  ctx.strokeStyle = '#1a1033';
  ctx.fillStyle = '#3a0d1e';
  ctx.lineWidth = lw;
  const open = Math.max(talk, mood === 'shock' ? 0.8 : 0);
  if (open > 0.05) {
    ctx.beginPath();
    ctx.ellipse(0, my, r * (mood === 'shock' ? 0.14 : 0.2), r * 0.05 + r * 0.16 * open, 0, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.beginPath();
  if (mood === 'happy') {
    // a big open grin (Rex shows his teeth)
    ctx.moveTo(-r * 0.32, my - r * 0.06);
    ctx.quadraticCurveTo(0, my + r * (ch.key === 'rex' ? 0.4 : 0.3), r * 0.32, my - r * 0.06);
    ctx.closePath();
    ctx.fill();
    if (ch.key === 'rex') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-r * 0.2, my - r * 0.04, r * 0.4, r * 0.07);
    }
  } else if (mood === 'normal' && ch.key === 'robin') {
    // deadpan: a flat line
    ctx.moveTo(-r * 0.18, my + r * 0.02);
    ctx.lineTo(r * 0.18, my + r * 0.02);
    ctx.stroke();
  } else if (mood === 'angry') {
    ctx.moveTo(-r * 0.22, my + r * 0.07);
    ctx.quadraticCurveTo(0, my - r * 0.06, r * 0.22, my + r * 0.07);
    ctx.stroke();
  } else if (mood === 'smug') {
    ctx.moveTo(-r * 0.2, my + r * 0.02);
    ctx.quadraticCurveTo(r * 0.05, my + r * 0.08, r * 0.24, my - r * 0.07);
    ctx.stroke();
  } else {
    ctx.moveTo(-r * 0.2, my);
    ctx.quadraticCurveTo(0, my + r * 0.12, r * 0.2, my);
    ctx.stroke();
  }
}

function drawAlpineHat(ctx: CanvasRenderingContext2D, r: number): void {
  // green felt crown, darker brim, red band and a feather
  const by = -r * 0.72;
  ctx.fillStyle = '#2f5d34';
  ctx.beginPath();
  ctx.moveTo(-r * 0.55, by);
  ctx.lineTo(-r * 0.4, by - r * 0.6);
  ctx.quadraticCurveTo(0, by - r * 0.78, r * 0.4, by - r * 0.6);
  ctx.lineTo(r * 0.55, by);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#c0392b';
  ctx.fillRect(-r * 0.53, by - r * 0.17, r * 1.06, r * 0.14);
  ctx.fillStyle = '#244a29';
  ctx.beginPath();
  ctx.ellipse(0, by, r * 0.88, r * 0.15, 0, 0, Math.PI * 2);
  ctx.fill();
  // feather
  ctx.strokeStyle = '#f1f1e8';
  ctx.lineWidth = Math.max(1.2, r * 0.09);
  ctx.beginPath();
  ctx.moveTo(r * 0.38, by - r * 0.16);
  ctx.quadraticCurveTo(r * 0.75, by - r * 0.55, r * 0.62, by - r * 0.98);
  ctx.stroke();
  ctx.strokeStyle = '#8a8a7a';
  ctx.lineWidth = Math.max(0.8, r * 0.035);
  ctx.stroke();
}

/** somebody else's things on a character drawn at the origin with radius r (`owner`: whose they are) */
export function drawWear(ctx: CanvasRenderingContext2D, what: 'sombrero' | 'cap' | 'shades' | 'tutu' | 'face', r: number, owner: Character, t = 0): void {
  if (what === 'sombrero') drawSombrero(ctx, r * 1.12);
  else if (what === 'cap') drawCap(ctx, r);
  else if (what === 'shades') {
    ctx.save();
    ctx.scale(1.15, 1.15);
    drawSunglasses(ctx, r, r * 0.32, -r * 0.12);
    ctx.restore();
  } else if (what === 'tutu') {
    ctx.strokeStyle = '#c2185b';
    ctx.lineWidth = Math.max(1, r * 0.03);
    for (let row = 0; row < 2; row++)
      for (let i = -5; i <= 5; i++) {
        ctx.fillStyle = (i + row) % 2 ? '#ff7ac0' : '#ffb3dc';
        ctx.beginPath();
        ctx.ellipse(i * r * 0.24, r * (0.62 + row * 0.14) - Math.abs(i) * r * 0.025, r * 0.17, r * 0.24, i * -0.14, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    // a bow on the head
    ctx.fillStyle = '#ff4da6';
    for (const sd of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.02);
      ctx.lineTo(sd * r * 0.55, -r * 1.32);
      ctx.lineTo(sd * r * 0.55, -r * 0.78);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0, -r * 1.02, r * 0.13, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    // a T-shirt with the owner's face
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.99, Math.PI * 0.12, Math.PI * 0.88);
    ctx.closePath();
    ctx.fill();
    drawCharacter(ctx, owner, 0, r * 0.68, r * 0.24, { body: true, t, mood: 'smug' });
  }
}

function drawSombrero(ctx: CanvasRenderingContext2D, r: number): void {
  const by = -r * 0.7;
  // wide brim
  ctx.fillStyle = '#e8b44a';
  ctx.strokeStyle = '#9a6a1c';
  ctx.lineWidth = Math.max(1, r * 0.05);
  ctx.beginPath();
  ctx.ellipse(0, by, r * 1.35, r * 0.24, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // crown
  ctx.beginPath();
  ctx.moveTo(-r * 0.5, by);
  ctx.quadraticCurveTo(-r * 0.48, by - r * 0.85, 0, by - r * 0.88);
  ctx.quadraticCurveTo(r * 0.48, by - r * 0.85, r * 0.5, by);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // fiesta band: red with a green zigzag
  ctx.fillStyle = '#d7263d';
  ctx.fillRect(-r * 0.5, by - r * 0.26, r, r * 0.18);
  ctx.strokeStyle = '#1b9e4b';
  ctx.lineWidth = Math.max(1, r * 0.05);
  ctx.beginPath();
  for (let i = 0; i <= 8; i++) {
    const px = -r * 0.48 + (r * 0.96 * i) / 8;
    const py = by - r * (i % 2 ? 0.24 : 0.1);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();
  // pompoms on the brim
  const pom = ['#d7263d', '#1b9e4b', '#ffffff'];
  for (let i = -2; i <= 2; i++) {
    ctx.fillStyle = pom[(i + 3) % 3];
    ctx.beginPath();
    ctx.arc(i * r * 0.5, by + r * 0.2 - Math.abs(i) * r * 0.04, r * 0.07, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawMoustache(ctx: CanvasRenderingContext2D, r: number): void {
  ctx.fillStyle = '#3b2314';
  const my = r * 0.24;
  for (const sd of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(0, my - r * 0.04);
    ctx.quadraticCurveTo(sd * r * 0.2, my - r * 0.14, sd * r * 0.38, my + r * 0.02);
    ctx.quadraticCurveTo(sd * r * 0.42, my + r * 0.12, sd * r * 0.3, my + r * 0.1);
    ctx.quadraticCurveTo(sd * r * 0.16, my + r * 0.02, 0, my + r * 0.05);
    ctx.closePath();
    ctx.fill();
  }
}

function drawTaco(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.35);
  // filling peeking out
  ctx.fillStyle = '#4caf50';
  ctx.beginPath();
  ctx.arc(0, 0, s * 0.95, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e53935';
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.arc(i * s * 0.32, -s * 0.72 + Math.abs(i) * s * 0.12, s * 0.13, 0, Math.PI * 2);
    ctx.fill();
  }
  // shell
  ctx.fillStyle = '#f2c14e';
  ctx.strokeStyle = '#b8862b';
  ctx.lineWidth = Math.max(1, s * 0.08);
  ctx.beginPath();
  ctx.arc(0, 0, s, Math.PI, Math.PI * 2);
  ctx.arc(0, 0, s * 0.62, Math.PI * 2, Math.PI, true);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawCap(ctx: CanvasRenderingContext2D, r: number): void {
  // navy baseball cap with a white star and a red peak (worn by Rex)
  const by = -r * 0.5;
  ctx.fillStyle = '#1f3a93';
  ctx.beginPath();
  ctx.moveTo(-r * 0.86, by);
  ctx.quadraticCurveTo(-r * 0.8, -r * 1.25, 0, -r * 1.25);
  ctx.quadraticCurveTo(r * 0.8, -r * 1.25, r * 0.86, by);
  ctx.closePath();
  ctx.fill();
  // peak
  ctx.fillStyle = '#c0392b';
  ctx.beginPath();
  ctx.moveTo(r * 0.3, by);
  ctx.quadraticCurveTo(r * 1.2, by - r * 0.12, r * 1.4, by + r * 0.1);
  ctx.quadraticCurveTo(r * 1.0, by + r * 0.2, r * 0.3, by + r * 0.12);
  ctx.closePath();
  ctx.fill();
  // button and star
  ctx.fillStyle = '#c0392b';
  ctx.beginPath();
  ctx.arc(0, -r * 1.24, r * 0.08, 0, Math.PI * 2);
  ctx.fill();
  star(ctx, -r * 0.05, -r * 0.84, r * 0.2, '#ffffff');
}

function star(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? s * 0.45 : s;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
}

function drawGlasses(ctx: CanvasRenderingContext2D, r: number, ex: number, ey: number): void {
  // thin round wire glasses (Robin)
  ctx.strokeStyle = '#2a2a33';
  ctx.lineWidth = Math.max(1, r * 0.045);
  for (const sd of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(sd * ex, ey, r * 0.27, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(-ex + r * 0.27, ey - r * 0.02);
  ctx.quadraticCurveTo(0, ey - r * 0.1, ex - r * 0.27, ey - r * 0.02);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.arc(-ex, ey, r * 0.2, Math.PI * 1.1, Math.PI * 1.4);
  ctx.stroke();
}

function drawJoyeHair(ctx: CanvasRenderingContext2D, r: number): void {
  // slick dark hair with a quiff
  ctx.fillStyle = '#2b1a10';
  ctx.beginPath();
  ctx.moveTo(-r * 0.92, -r * 0.2);
  ctx.quadraticCurveTo(-r * 1.0, -r * 1.0, -r * 0.2, -r * 1.08);
  ctx.quadraticCurveTo(r * 0.55, -r * 1.35, r * 0.95, -r * 0.85);
  ctx.quadraticCurveTo(r * 0.6, -r * 0.95, r * 0.45, -r * 0.72);
  ctx.quadraticCurveTo(0, -r * 0.62, -r * 0.6, -r * 0.55);
  ctx.quadraticCurveTo(-r * 0.8, -r * 0.4, -r * 0.92, -r * 0.2);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = Math.max(1, r * 0.05);
  ctx.beginPath();
  ctx.moveTo(-r * 0.4, -r * 0.92);
  ctx.quadraticCurveTo(r * 0.2, -r * 1.12, r * 0.6, -r * 0.95);
  ctx.stroke();
}

function drawSunglasses(ctx: CanvasRenderingContext2D, r: number, ex: number, ey: number): void {
  ctx.fillStyle = '#14141c';
  ctx.strokeStyle = '#c9a227';
  ctx.lineWidth = Math.max(1, r * 0.045);
  for (const sd of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(sd * (ex - r * 0.22), ey - r * 0.12);
    ctx.lineTo(sd * (ex + r * 0.24), ey - r * 0.12);
    ctx.quadraticCurveTo(sd * (ex + r * 0.22), ey + r * 0.2, sd * ex, ey + r * 0.18);
    ctx.quadraticCurveTo(sd * (ex - r * 0.22), ey + r * 0.16, sd * (ex - r * 0.22), ey - r * 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(-ex + r * 0.22, ey - r * 0.08);
  ctx.quadraticCurveTo(0, ey - r * 0.16, ex - r * 0.22, ey - r * 0.08);
  ctx.stroke();
  // glint
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.beginPath();
  ctx.moveTo(-ex - r * 0.1, ey - r * 0.04);
  ctx.lineTo(-ex + r * 0.02, ey - r * 0.08);
  ctx.stroke();
}

function drawChain(ctx: CanvasRenderingContext2D, r: number): void {
  ctx.strokeStyle = '#e0b43a';
  ctx.lineWidth = Math.max(1.2, r * 0.07);
  ctx.beginPath();
  ctx.arc(0, r * 0.25, r * 0.72, Math.PI * 0.2, Math.PI * 0.8);
  ctx.stroke();
  ctx.fillStyle = '#e0b43a';
  ctx.beginPath();
  ctx.arc(0, r * 0.97, r * 0.1, 0, Math.PI * 2);
  ctx.fill();
}

function lighten(hex: string, k: number): string {
  const n = parseInt(hex.replace('#', ''), 16);
  const ch = (v: number) => Math.round(v + (255 - v) * k);
  return `rgb(${ch((n >> 16) & 255)},${ch((n >> 8) & 255)},${ch(n & 255)})`;
}
