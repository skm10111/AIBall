/**
 * The opening title ("4 Players. Random Powers. Only ONE Can Win!"): on screen for the first two seconds, over the
 * picture that is already playing, then gone. One row per sentence, each popping in a moment after the last.
 */
export const TITLE_SECONDS = 2;
const OUT = 0.25;

/** the sentences of the title, one row each (at most four) */
export function titleRows(text: string): string[] {
  const rows = (text.match(/[^.!?]+[.!?]*/g) ?? []).map((s) => s.trim()).filter(Boolean);
  return rows.length <= 4 ? rows : [...rows.slice(0, 3), rows.slice(3).join(' ')];
}

/** draws the title at video time t (design pixels) */
export function drawOpeningTitle(ctx: CanvasRenderingContext2D, W: number, H: number, text: string, t: number): void {
  const rows = titleRows(text);
  if (!rows.length || t < 0 || t >= TITLE_SECONDS) return;
  const land = W > H;
  const out = Math.max(0, (t - (TITLE_SECONDS - OUT)) / OUT);
  const size = Math.min(W, H) * (land ? 0.085 : 0.092);
  const top = H * (land ? 0.05 : 0.085);
  ctx.save();
  ctx.globalAlpha = 1 - out;
  // a soft shade behind the rows, so the title reads on any picture
  const shadeH = top + rows.length * size * 1.25 + size * 1.6;
  const g = ctx.createLinearGradient(0, 0, 0, shadeH);
  g.addColorStop(0, 'rgba(6,3,18,0.82)');
  g.addColorStop(0.65, 'rgba(6,3,18,0.6)');
  g.addColorStop(1, 'rgba(6,3,18,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, shadeH);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  rows.forEach((row, i) => {
    // the first row is there from frame one; the others follow quickly, so everything can be read in time
    const age = i === 0 ? 1 : (t - i * 0.18) / 0.16;
    if (age <= 0) return;
    const u = Math.min(1, age);
    const pop = 1 + 0.35 * (1 - u) * (1 - u) + out * 0.15;
    const last = i === rows.length - 1 && rows.length > 1;
    let px = size * (last ? 1.12 : 1);
    ctx.font = `900 ${Math.round(px)}px Arial, sans-serif`;
    const w = ctx.measureText(row).width;
    if (w > W * 0.92) {
      px *= (W * 0.92) / w;
      ctx.font = `900 ${Math.floor(px)}px Arial, sans-serif`;
    }
    ctx.save();
    ctx.translate(W / 2, top + size * 0.6 + i * size * 1.25);
    ctx.scale(pop, pop);
    ctx.globalAlpha = (1 - out) * u;
    ctx.lineWidth = px * 0.17;
    ctx.strokeStyle = 'rgba(0,0,0,0.85)';
    ctx.strokeText(row, 0, 0);
    ctx.fillStyle = last ? '#ffd84d' : '#ffffff';
    ctx.fillText(row, 0, 0);
    ctx.restore();
  });
  ctx.restore();
}
