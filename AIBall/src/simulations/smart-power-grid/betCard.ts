/**
 * The bet, told in the first three seconds: whose bet it is, what winning brings and what losing costs. Drawn over the
 * opening clip in place of the general title, so the race already moves underneath.
 */
import { drawCharacter } from '../power-quest/characters';
import type { PowerQuestSimulation } from '../power-quest/simulation';
import type { SpecBet } from '../../smart/types';
import { drawProp } from './props';

type Cast = PowerQuestSimulation['cast'];

/** on screen for the whole opening clip */
export const BET_CARD_SECONDS = 3;
const OUT = 0.2;

const pop = (t: number) => {
  const u = Math.max(0, Math.min(1, t / 0.22));
  return 1 - 0.12 * (1 - u) * (1 - u);
};

function fit(ctx: CanvasRenderingContext2D, text: string, px: number, maxW: number): number {
  ctx.font = `900 ${px}px Arial, sans-serif`;
  const w = ctx.measureText(text).width;
  const size = w > maxW ? Math.floor((px * maxW) / w) : px;
  ctx.font = `900 ${size}px Arial, sans-serif`;
  return size;
}

/** the short format: one sentence and one question (the two are already doing it underneath) */
export function drawLoserCard(ctx: CanvasRenderingContext2D, W: number, H: number, bet: SpecBet, t: number, seconds: number): void {
  if (t < 0 || t >= seconds) return;
  const land = W > H;
  const k = land ? 0.6 : W / 1080;
  ctx.save();
  ctx.globalAlpha = Math.min(1, (seconds - t) / OUT);
  ctx.translate(W / 2, H * (land ? 0.1 : 0.1));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(0,0,0,0.88)';
  const say = (text: string, y: number, px: number, color: string, maxW: number) => {
    const size = fit(ctx, text, px * k, maxW * k);
    ctx.lineWidth = size * 0.18;
    ctx.strokeText(text, 0, y * k);
    ctx.fillStyle = color;
    ctx.fillText(text, 0, y * k);
  };
  say('ONE OF THEM HAS TO', 0, 84, '#ffffff', 1000);
  // two big rows rather than one small one
  const words = bet.lose.split(' ');
  let cut = 1;
  const width = (s: string[]) => s.join(' ').length;
  for (let i = 1; i < words.length; i++) if (Math.max(width(words.slice(0, i)), width(words.slice(i))) < Math.max(width(words.slice(0, cut)), width(words.slice(cut)))) cut = i;
  const rows = words.length > 1 && !land ? [words.slice(0, cut), words.slice(cut)] : [words];
  rows.forEach((row, i) => say(row.join(' '), 140 + i * 150, 158, '#ffd84d', 1000));
  const ask = t - 0.45;
  if (ask > 0) {
    ctx.translate(0, (150 + rows.length * 150) * k);
    ctx.scale(pop(ask) * (1 + 0.03 * Math.sin(t * 9)), pop(ask));
    ctx.fillStyle = 'rgba(196,32,58,0.96)';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6 * k;
    ctx.beginPath();
    ctx.roundRect(-300 * k, -52 * k, 600 * k, 104 * k, 52 * k);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    fit(ctx, 'WHO WILL IT BE?', 64 * k, 540 * k);
    ctx.fillText('WHO WILL IT BE?', 0, 3 * k);
  }
  ctx.restore();
}

export function drawBetCard(ctx: CanvasRenderingContext2D, W: number, H: number, bet: SpecBet, cast: Cast, t: number, seconds = BET_CARD_SECONDS): void {
  if (t < 0 || t >= seconds) return;
  const land = W > H;
  const k = land ? 0.62 : W / 1080;
  const cx = W / 2;
  const w = Math.min(W * 0.92, 1000 * k);
  const top = land ? H * 0.04 : H * 0.055;
  const focus = cast[bet.focus];
  const other = cast[bet.other];
  if (!focus || !other) return;
  ctx.save();
  ctx.globalAlpha = Math.min(1, (seconds - t) / OUT);
  const shade = ctx.createLinearGradient(0, 0, 0, top + 640 * k);
  shade.addColorStop(0, 'rgba(6,3,18,0.9)');
  shade.addColorStop(0.75, 'rgba(6,3,18,0.62)');
  shade.addColorStop(1, 'rgba(6,3,18,0)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, W, top + 640 * k);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  // the two faces, and whose bet it is
  const fy = top + 130 * k;
  const r = 88 * k;
  drawCharacter(ctx, focus, cx - w / 2 + r * 1.35, fy, r, { body: true, t, mood: 'smug', props: true, lookX: 0.8, talk: 0 });
  drawCharacter(ctx, other, cx + w / 2 - r * 1.35, fy, r, { body: true, t, mood: 'smug', props: true, lookX: -0.8, talk: 0 });
  const head = `${focus.name.toUpperCase()}'S BET`;
  const px = fit(ctx, head, 104 * k, w - r * 5.8);
  ctx.lineWidth = px * 0.16;
  ctx.strokeStyle = 'rgba(0,0,0,0.85)';
  ctx.strokeText(head, cx, fy);
  ctx.fillStyle = '#ffd84d';
  ctx.fillText(head, cx, fy);
  // win / lose
  const rowH = 146 * k;
  const row = (i: number, label: string, text: string, prop: SpecBet['winProp'], color: string, at: number) => {
    const age = t - at;
    if (age < 0) return;
    const y = top + 262 * k + rowH / 2 + i * (rowH + 18 * k);
    ctx.save();
    ctx.translate(cx, y);
    ctx.scale(pop(age), pop(age));
    ctx.fillStyle = color;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6 * k;
    ctx.beginPath();
    ctx.roundRect(-w / 2, -rowH / 2, w, rowH, 32 * k);
    ctx.fill();
    ctx.stroke();
    ctx.save();
    ctx.translate(-w / 2 + 82 * k, 0);
    ctx.rotate(0.08 * Math.sin(t * 7 + i * 2));
    drawProp(ctx, prop, 118 * k);
    ctx.restore();
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    const line = `${label} ${text}`;
    fit(ctx, line, 72 * k, w - 190 * k);
    ctx.fillText(line, -w / 2 + 160 * k, 3 * k);
    ctx.restore();
  };
  row(0, 'IF I WIN:', bet.win, bet.winProp, 'rgba(18,140,74,0.95)', -1);
  // what is happening below is what losing looks like
  ctx.save();
  const by = top + 262 * k + 2 * rowH + (30 + 10 * Math.sin(t * 9)) * k;
  if (t > 0.5) {
    ctx.fillStyle = 'rgba(196,32,58,0.95)';
    ctx.beginPath();
    ctx.moveTo(cx - 60 * k, by);
    ctx.lineTo(cx + 60 * k, by);
    ctx.lineTo(cx, by + 52 * k);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  row(1, 'IF I LOSE:', bet.lose, bet.loseProp, 'rgba(196,32,58,0.95)', 0.45);
  ctx.restore();
}
