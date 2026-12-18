import fs from 'node:fs';
import { TEMPLATE_INFO } from '../../src/settings/defaults';
import type { TemplateId } from '../../src/types/settings';

export function localDateStamp(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Next file name like `ball-multiplier_2026-12-16_001.mp4`. The counter is per day across all templates,
 * so a day's videos are numbered 001, 002, 003… in render order.
 */
export function nextFileName(dir: string, template: TemplateId, date = new Date()): string {
  const stamp = localDateStamp(date);
  const re = new RegExp(`_${stamp}_(\\d{3,})\\.mp4$`);
  let max = 0;
  let files: string[] = [];
  try {
    files = fs.readdirSync(dir);
  } catch {
    files = [];
  }
  for (const f of files) {
    const m = re.exec(f);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `${TEMPLATE_INFO[template].slug}_${stamp}_${String(max + 1).padStart(3, '0')}.mp4`;
}

/** Only plain file names (no paths) ending in .mp4 are served or uploaded. */
export function isSafeVideoName(name: string): boolean {
  return /^[\w.-]+\.mp4$/i.test(name) && !name.includes('..');
}
