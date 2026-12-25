export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function hslToHex(h: number, s: number, l: number): string {
  h = ((h % 360) + 360) % 360;
  s /= 100;
  l /= 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const hex = (x: number) =>
    Math.round(x * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${hex(f(0))}${hex(f(8))}${hex(f(4))}`;
}

export function parseHex(hex: string): [number, number, number] {
  let h = hex.trim().replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h.slice(0, 6), 16);
  if (Number.isNaN(n)) return [255, 255, 255];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgba(hex: string, alpha: number): string {
  const [r, g, b] = parseHex(hex);
  return `rgba(${r},${g},${b},${clamp(alpha, 0, 1)})`;
}

export function isHexColor(s: string): boolean {
  return /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.test(s.trim());
}

/** 36 evenly spaced vivid hues — random colours are quantised to these so balls can be batch-drawn. */
export const VIVID_PALETTE: readonly string[] = Array.from({ length: 36 }, (_, i) => hslToHex(i * 10, 88, 60));

export function parsePalette(input: string): string[] {
  return input
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(isHexColor)
    .map((s) => (s.startsWith('#') ? s : `#${s}`).toLowerCase());
}

/** Linear mix of two hex colours (t = 0 → a, 1 → b). */
export function mixHex(a: string, b: string, t: number): string {
  const [r1, g1, b1] = parseHex(a);
  const [r2, g2, b2] = parseHex(b);
  const k = clamp(t, 0, 1);
  const h = (x: number) =>
    Math.round(x)
      .toString(16)
      .padStart(2, '0');
  return `#${h(r1 + (r2 - r1) * k)}${h(g1 + (g2 - g1) * k)}${h(b1 + (b2 - b1) * k)}`;
}

export const lighten = (c: string, t: number) => mixHex(c, '#ffffff', t);
export const darken = (c: string, t: number) => mixHex(c, '#000000', t);

/** Hue of a hex colour in degrees (0..360) and lightness 0..1. */
export function hueOf(hex: string): { h: number; s: number; l: number } {
  const [r, g, b] = parseHex(hex).map((x) => x / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return { h: h * 60, s, l };
}

/** Human colour name for winner announcements ("Blue wins!"). */
export function colorName(hex: string): string {
  const { h, s, l } = hueOf(hex);
  if (s < 0.15) return l > 0.75 ? 'White' : l < 0.25 ? 'Black' : l > 0.5 ? 'Silver' : 'Grey';
  if (h < 12 || h >= 345) return 'Red';
  if (h < 35) return l < 0.45 ? 'Brown' : 'Orange';
  if (h < 52) return 'Gold';
  if (h < 68) return 'Yellow';
  if (h < 95) return 'Lime';
  if (h < 150) return 'Green';
  if (h < 175) return 'Teal';
  if (h < 200) return 'Cyan';
  if (h < 240) return 'Blue';
  if (h < 270) return 'Indigo';
  if (h < 295) return 'Purple';
  if (h < 325) return 'Magenta';
  return 'Pink';
}

/** Picks n well-separated colours from a palette (deterministic, distinct names where possible). */
export function distinctColors(palette: readonly string[], n: number): string[] {
  const out: string[] = [];
  const used = new Set<string>();
  for (const c of palette) {
    if (out.length >= n) break;
    const name = colorName(c);
    if (used.has(name)) continue;
    used.add(name);
    out.push(c);
  }
  // fill with evenly spaced vivid hues that have unused names
  for (let k = 0; out.length < n && k < 36; k++) {
    const c = hslToHex((k * 137.5) % 360, 85, 58);
    const name = colorName(c);
    if (used.has(name)) continue;
    used.add(name);
    out.push(c);
  }
  while (out.length < n) out.push(hslToHex(out.length * 47, 80, 60));
  return out;
}
