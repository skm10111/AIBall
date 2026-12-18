import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ASSETS_DIR } from './config/config';

const ALLOWED_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.mp3', '.wav', '.ogg', '.m4a', '.aac', '.flac']);

export function isSafeAssetId(id: string): boolean {
  return /^[a-f0-9]{16}\.[a-z0-9]{2,5}$/.test(id);
}

export function assetPath(id: string): string | null {
  if (!isSafeAssetId(id)) return null;
  const p = path.join(ASSETS_DIR, id);
  return fs.existsSync(p) ? p : null;
}

/** Stores an imported file (watermark image / background music) and returns its id. */
export function saveAsset(originalName: string, data: Buffer): string {
  const ext = path.extname(originalName).toLowerCase();
  if (!ALLOWED_EXT.has(ext)) throw new Error(`Unsupported file type ${ext || '(none)'}`);
  if (!data.length) throw new Error('Empty file');
  const id = `${crypto.randomBytes(8).toString('hex')}${ext}`;
  fs.mkdirSync(ASSETS_DIR, { recursive: true });
  fs.writeFileSync(path.join(ASSETS_DIR, id), data);
  return id;
}
