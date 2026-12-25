/**
 * Power Quest Arena: magic books. A book lies at the exit of one lane of a fork; every ball that takes that
 * lane reads it. Books only act during the race (movement, routes, skills changing hands): they are never
 * part of the final power calculation themselves.
 */

export type BookId = 'twins' | 'theft' | 'wings' | 'doom' | 'valhalla' | 'fortune' | 'haste' | 'time' | 'swap' | 'chaos';

export interface Book {
  id: BookId;
  name: string;
  /** one-line effect shown on the course and in the announcement */
  effect: string;
  color: string;
  /** short symbol on the cover */
  symbol: string;
  /** acts against an opponent (a Valhalla shield blocks it) */
  hostile: boolean;
  /** needs a fork after the one it lies at */
  needsNextFork: boolean;
}

export const BOOKS: readonly Book[] = [
  { id: 'twins', name: 'Book of Twins', effect: 'clones the ball for the next fork: 2× skills', color: '#ff9f1c', symbol: '2×', hostile: false, needsNextFork: true },
  { id: 'theft', name: 'Book of Theft', effect: 'steals the last skill of the closest rival', color: '#2ec4b6', symbol: '$', hostile: true, needsNextFork: false },
  { id: 'wings', name: 'Book of Wings', effect: 'flies straight to the next fork', color: '#e0f4ff', symbol: '»', hostile: false, needsNextFork: true },
  { id: 'doom', name: 'Book of Doom', effect: 'curses the race leader: heavy for 3 s', color: '#7b2cbf', symbol: '!', hostile: true, needsNextFork: false },
  { id: 'valhalla', name: 'Book of Valhalla', effect: 'divine shield against the next curse + a charge', color: '#ffd166', symbol: 'V', hostile: false, needsNextFork: false },
  { id: 'fortune', name: 'Book of Fortune', effect: 'guides the ball into the rarest lane of the next fork', color: '#06d6a0', symbol: 'F', hostile: false, needsNextFork: true },
  { id: 'haste', name: 'Book of Haste', effect: 'speed surge for 4 s', color: '#4cc9f0', symbol: '»»', hostile: false, needsNextFork: false },
  { id: 'time', name: 'Book of Time', effect: 'slows every rival for 2.5 s', color: '#90e0ef', symbol: 'T', hostile: true, needsNextFork: false },
  { id: 'swap', name: 'Book of Swap', effect: 'swaps places with the ball just ahead', color: '#f72585', symbol: '<>', hostile: true, needsNextFork: false },
  { id: 'chaos', name: 'Book of Chaos', effect: 'blasts every rival off course', color: '#ef476f', symbol: '#', hostile: true, needsNextFork: false },
];

export const BOOK_BY_ID: ReadonlyMap<BookId, Book> = new Map(BOOKS.map((b) => [b.id, b]));

export function book(id: BookId): Book {
  const b = BOOK_BY_ID.get(id);
  if (!b) throw new Error(`Unknown book ${id}`);
  return b;
}

/** A closed book drawn as vectors: cover in the book colour, page edge, spine and the cover symbol. */
export function drawBookIcon(ctx: CanvasRenderingContext2D, b: Book, x: number, y: number, size: number, glow = 0): void {
  const w = size * 0.78;
  const h = size;
  ctx.save();
  ctx.translate(x, y);
  if (glow > 0) {
    ctx.fillStyle = hexA(b.color, 0.3 * glow);
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.78, 0, Math.PI * 2);
    ctx.fill();
  }
  // pages
  ctx.fillStyle = '#f4ecd8';
  ctx.beginPath();
  ctx.roundRect(-w / 2 + size * 0.06, -h / 2 + size * 0.05, w, h, size * 0.08);
  ctx.fill();
  // cover
  ctx.fillStyle = b.color;
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = Math.max(1.5, size * 0.05);
  ctx.beginPath();
  ctx.roundRect(-w / 2, -h / 2, w, h, size * 0.08);
  ctx.fill();
  ctx.stroke();
  // spine
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fillRect(-w / 2, -h / 2, size * 0.13, h);
  // symbol
  ctx.fillStyle = '#1a1033';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `bold ${Math.round(size * (b.symbol.length > 1 ? 0.36 : 0.5))}px Arial, sans-serif`;
  ctx.fillText(b.symbol, size * 0.06, size * 0.03);
  ctx.restore();
}

function hexA(hex: string, a: number): string {
  const n = parseInt(hex.replace('#', ''), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
