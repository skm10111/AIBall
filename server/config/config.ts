import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// PHYSICS_STUDIO_ROOT is set here and inherited by render worker threads, which run from a bundled copy
export const ROOT_DIR = process.env.PHYSICS_STUDIO_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
process.env.PHYSICS_STUDIO_ROOT = ROOT_DIR;

// load .env (server-only secrets) once
const envFile = path.join(ROOT_DIR, '.env');
if (fs.existsSync(envFile) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envFile);
}

export const DATA_DIR = process.env.PHYSICS_STUDIO_DATA_DIR || path.join(ROOT_DIR, 'data');
export const ASSETS_DIR = path.join(DATA_DIR, 'assets');
export const TMP_DIR = path.join(DATA_DIR, 'tmp');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');

export const PORT = Number(process.env.PORT) || 5180;
export const HOST = '127.0.0.1';

export interface AppConfig {
  outputDir: string;
  autoUpload: boolean;
  driveFolderId: string;
  driveFolderName: string;
}

const DEFAULT_CONFIG: AppConfig = {
  outputDir: process.env.OUTPUT_DIR || path.join(ROOT_DIR, 'output'),
  autoUpload: false,
  driveFolderId: '',
  driveFolderName: '',
};

for (const d of [DATA_DIR, ASSETS_DIR, TMP_DIR]) fs.mkdirSync(d, { recursive: true });

let cached: AppConfig | null = null;

export function loadConfig(): AppConfig {
  if (cached) return cached;
  let stored: Partial<AppConfig> = {};
  try {
    stored = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')) as Partial<AppConfig>;
  } catch {
    stored = {};
  }
  cached = { ...DEFAULT_CONFIG, ...stored };
  return cached;
}

export function saveConfig(patch: Partial<AppConfig>): AppConfig {
  const next: AppConfig = { ...loadConfig() };
  if (typeof patch.outputDir === 'string' && patch.outputDir.trim()) {
    const dir = path.resolve(patch.outputDir.trim());
    fs.mkdirSync(dir, { recursive: true });
    fs.accessSync(dir, fs.constants.W_OK);
    next.outputDir = dir;
  }
  if (typeof patch.autoUpload === 'boolean') next.autoUpload = patch.autoUpload;
  if (typeof patch.driveFolderId === 'string') next.driveFolderId = patch.driveFolderId;
  if (typeof patch.driveFolderName === 'string') next.driveFolderName = patch.driveFolderName;
  const tmp = `${CONFIG_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2));
  fs.renameSync(tmp, CONFIG_FILE);
  cached = next;
  return next;
}

/** for tests */
export function resetConfigCache(): void {
  cached = null;
}

export function outputDir(): string {
  const dir = loadConfig().outputDir;
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
