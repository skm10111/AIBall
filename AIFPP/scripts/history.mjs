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
const save = (list) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const next = `${file}.new`;
  fs.writeFileSync(next, `${JSON.stringify(list, null, 2)}\n`);
  fs.renameSync(next, file);
};
/** `instead` is the id of an older video that this one replaces. */
export const addToHistory = (entry, instead) => save([...readHistory().filter((h) => h.id !== instead), entry]);
export const removeFromHistory = (id) => save(readHistory().filter((h) => h.id !== id));
/** The file of a finished video. Any other name in the list is refused, so that nothing else can be deleted. */
export function videoFile(entry) {
  if (!/^ride-[\d-]+\.mp4$/.test(entry.file)) throw new Error('This video has a strange file name.');
  return path.resolve(path.dirname(file), '../output', entry.file);
}
