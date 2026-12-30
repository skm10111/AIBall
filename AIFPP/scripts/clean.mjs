// Finds temporary files that can be made again. Finished videos, the history, music, sounds and textures are never deleted.
// npm run clean                -> only a list, nothing is deleted
// npm run clean -- --yes       -> deletes what the list shows
// npm run clean -- --all       -> also the picture sheets of the last 24 hours (with --yes: deletes them too)
// npm run clean -- --unused    -> code, textures and sounds that nothing seems to use; only a list, always
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readHistory } from './history.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const has = (name) => process.argv.includes(name);
const DAY = 24 * 3600e3;
const mb = (n) => `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB`;
const list = (dir) => (fs.existsSync(path.join(root, dir)) ? fs.readdirSync(path.join(root, dir)).map((f) => path.posix.join(dir, f)) : []);
/** Links to other folders are not followed. */
const sizeOf = (p) => {
  const s = fs.lstatSync(p);
  return s.isDirectory() ? fs.readdirSync(p).reduce((sum, f) => sum + sizeOf(path.join(p, f)), 0) : s.isSymbolicLink() ? 0 : s.size;
};
const age = (p) => Date.now() - fs.statSync(path.join(root, p)).mtimeMs;

function unused() {
  const code = [...list('src'), ...list('scripts')].filter((f) => /\.(m?js|html)$/.test(f)).map((f) => [f, fs.readFileSync(path.join(root, f), 'utf8')]);
  const started = Object.values(JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).scripts).join(' ');
  console.log('Nothing is deleted here. A name that is put together while the program runs is not seen, so look before you remove something.\n');
  const say = (title, items) => console.log(`${title}: ${items.length ? `\n${items.map((q) => `        ${q}`).join('\n')}` : 'none'}`);
  const uses = (text, name) => (text.match(new RegExp(`(?<![\\w$])${name.replace(/\$/g, '\\$')}(?![\\w$])`, 'g')) ?? []).length;
  say('Files that no other file names', code.filter(([f]) => !started.includes(f) && !code.some(([g, text]) => g !== f && text.includes(path.basename(f)))).map(([f]) => f));
  const names = code.flatMap(([f, text]) => [...text.matchAll(/^export (?:async )?(?:const|let|function\*?|class) ([\w$]+)/gm)].map((m) => [f, m[1], text]));
  say('Exported and used nowhere, not even in its own file', names.filter(([f, n, text]) => uses(text, n) < 2 && !code.some(([g, t]) => g !== f && uses(t, n))).map(([f, n]) => `${n} in ${f}`));
  say('Exported, but only used in its own file', names.filter(([f, n, text]) => uses(text, n) > 1 && !code.some(([g, t]) => g !== f && uses(t, n))).map(([f, n]) => `${n} in ${f}`));
  say('Imported and not used', code.flatMap(([f, text]) => [...text.matchAll(/^import (?:\* as ([\w$]+)|([\w$]+)|\{([^}]+)\})/gm)].flatMap((m) => (m[1] ?? m[2] ?? m[3]).split(',').map((q) => q.trim().split(' as ').at(-1)).filter((n) => n && uses(text, n) < 2).map((n) => `${n} in ${f}`))));
  const all = code.map(([, text]) => text).join('\n');
  const files = (dir) => list(dir).flatMap((f) => (fs.statSync(path.join(root, f)).isDirectory() ? files(f) : [f]));
  // a clip or texture is often named without its ending, or only by its first words
  const known = (f) => {
    const base = path.basename(f).replace(/\.\w+$/, '');
    const parts = base.split(/[-_]/);
    return parts.some((_, i) => all.includes(`'${parts.slice(0, parts.length - i).join('-')}'`) || all.includes(`'${parts.slice(0, parts.length - i).join('_')}'`)) || all.includes(base);
  };
  say('Textures and sounds that no code names', [...files('textures'), ...files('sounds')].filter((f) => /\.(jpg|png|hdr|wav|flac|mp3|ogg|m4a)$/i.test(f) && !known(f)).map((f) => `${f} (${mb(fs.statSync(path.join(root, f)).size)})`));
}

/** Somebody draws at this moment: then the files are in use. 5198, 5298: pictures. 5398: the opening title. */
const busy = async () => {
  const open = (port) => new Promise((r) => {
    const s = net.connect(port, '127.0.0.1').on('connect', () => (s.destroy(), r(true))).on('error', () => r(false));
  });
  return (await Promise.all([5198, 5298, 5398].map(open))).some(Boolean) || list('output/work').some((f) => age(f) < 10 * 60e3);
};

async function clean() {
  const still = list('output/stills');
  const single = (f) => /(^|\/|-)\d+\.\d\d\.jpg$/.test(f) || /\/hook-.*-\d+\.jpg$/.test(f) || f.endsWith('.json') || /\/speed-/.test(f);
  const groups = [
    ['Chrome profiles that were made for drawing', list('.chrome')],
    ['Single pictures and plans from tests', still.filter(single)],
    [has('--all') ? 'Picture sheets' : 'Picture sheets older than a day', still.filter((f) => /\.jpg$/.test(f) && !single(f) && (has('--all') || age(f) > DAY))],
    ['Half-made videos', list('output/work').filter((f) => age(f) > 3600e3)],
    ['Pictures for the opening title', list('output/hook')],
    ['Old test pictures and logs', list('output').filter((f) => /\.(jpg|png|log)$/.test(f))],
  ];
  let total = 0;
  for (const [name, files] of groups) {
    const size = files.reduce((sum, f) => sum + sizeOf(path.join(root, f)), 0);
    total += size;
    if (files.length) console.log(`${mb(size).padStart(8)}  ${name} (${files.length})`);
  }
  console.log(`${mb(total).padStart(8)}  together\n`);
  const seen = new Set(groups.flatMap(([, f]) => f));
  const names = new Set(readHistory().map((h) => h.file));
  const videos = list('output').filter((f) => /\.mp4$/.test(f));
  console.log(`Never deleted: ${videos.length} videos (${mb(videos.reduce((sum, f) => sum + sizeOf(path.join(root, f)), 0))}).`);
  for (const f of videos) if (!names.has(path.basename(f))) console.log(`  not in the list on the page: ${f}`);
  const fresh = still.filter((f) => !seen.has(f));
  if (fresh.length) console.log(`Kept: ${fresh.length} picture sheets of the last 24 hours (--all takes them too).`);
  const odd = list('output').filter((f) => !seen.has(f) && !videos.includes(f) && !/\/(stills|work|hook)$/.test(f));
  for (const f of odd) console.log(`  unknown, not touched: ${f}`);
  if (!has('--yes')) return console.log('\nNothing was deleted. "npm run clean -- --yes" deletes the first part.');
  if (await busy()) throw new Error('Pictures are being drawn at this moment. Nothing was deleted; try again when that is finished.');
  let left = 0;
  for (const f of seen) try {
    fs.rmSync(path.join(root, f), { recursive: true, force: true, maxRetries: 3 });
  } catch (e) {
    left++;
    console.log(`  could not be deleted: ${f} (${e.code})`);
  }
  console.log(`\nDeleted${left ? `, except ${left}` : ''}. The next picture takes a little longer, because Chrome starts with an empty profile.`);
}

if (has('--unused')) unused();
else await clean().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
