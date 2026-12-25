// The list of finished videos, data/history.json. The planner reads it so that nothing repeats too early.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../data/history.json');
export function readHistory() {
  if (!fs.existsSync(file)) return [];
  const list = JSON.parse(fs.readFileSync(file, 'utf8')); // a damaged file must stop us, not be replaced
  if (!Array.isArray(list)) throw new Error('data/history.json is not a list');
  return list;
}
export function addToHistory(entry) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const next = `${file}.new`;
  fs.writeFileSync(next, `${JSON.stringify([...readHistory(), entry], null, 2)}\n`);
  fs.renameSync(next, file);
}
