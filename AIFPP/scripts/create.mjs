// Makes one new video: plan, sound, pictures, and then a line in the history.
// node scripts/create.mjs                                   -> the next one of the order (data/order.json, see order.mjs)
// node scripts/create.mjs --ending race --place alps --time sunset --weather rain --song 05-run-on-the-expressway.mp3
// node scripts/create.mjs --again ride-2026-12-26-09-57-27   -> the same ride again with today's program; it replaces the old video
// (--intro truck-tv = begins with this scene, --intro none = begins without words, --title yes = the old opening title in place of an intro,
//  --menu yes | no = with the game menu after the hit, or without it, --song none = no music, --power cool | normal | full = how hard the computer works,
//  --funny cyclist = with this funny moment, also when it is not its turn,
//  --outcome crash | avoid = how the last accident ends, for trying things out; normally 5 of 100 riders get through)
import { fork } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ENDINGS, EVENTS, FUNNY, INTROS, PLACES, TIMES, WEATHERS } from '../src/places.js';
import { makePlan, remakePlan } from '../src/planner.js';
import { POWER, checkComputer, lengthOf } from './computer.mjs';
import { addToHistory, readHistory, videoFile } from './history.mjs';
import { doneInOrder, nextInOrder, planFor } from './order.mjs';
import { makeSound, songs } from './sound.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const option = (name) => (process.argv.includes(`--${name}`) ? process.argv[process.argv.indexOf(`--${name}`) + 1] : undefined);
const choice = {};
for (const [name, list] of [['ending', ENDINGS], ['place', PLACES], ['time', TIMES], ['weather', WEATHERS], ['outcome', { crash: 1, avoid: 1 }], ['funny', FUNNY], ['intro', { ...INTROS, none: 1 }], ['menu', { yes: 1, no: 1 }]]) {
  const v = option(name);
  if (!v) continue;
  if (!Object.hasOwn(list, v)) throw new Error(`Unknown ${name} "${v}". Choose one of: ${Object.keys(list).join(', ')}`);
  choice[name] = v;
}
const computer = checkComputer();
if (computer.problems.length) throw new Error(computer.problems.join(' '));
const power = option('power') ?? computer.advice;
if (!Object.hasOwn(POWER, power)) throw new Error(`Unknown power "${power}". Choose one of: ${Object.keys(POWER).join(', ')}`);
const history = readHistory();
const all = songs();
const again = option('again');
const old = history.find((h) => h.id === again);
if (again && !old) throw new Error('This video is not in the list any more.');
let song = option('song') ?? (old && (old.song === null || all.includes(old.song)) ? (old.song ?? 'none') : undefined);
if (song === 'none') song = null;
else if (song && !all.includes(song)) throw new Error(`There is no song "${song}" in the music folder.`);
else if (!song) {
  // the song that was not used for the longest time; the wild twins are only used together with their calm song
  const last = (s) => history.findLastIndex((h) => h.song === s);
  const list = all.filter((s) => !/^0[24]-.*-fight/.test(s)).sort((a, b) => last(a) - last(b));
  song = list.find((s) => last(s) === last(list[0]) && Math.random() < 0.4) ?? list[0] ?? null;
}
// a ride that is made again keeps its own beginning
const title = option('title') ?? (old?.title ? 'yes' : 'no');
if (!['yes', 'no'].includes(title)) throw new Error('--title must be yes or no.');
const titleFile = path.join(root, 'hook/title.mp4');
if (title === 'yes' && !fs.existsSync(titleFile)) throw new Error('The opening title is missing. Make it with "npm run hook", or choose to skip it.');
if (title === 'yes' && INTROS[choice.intro]) throw new Error('Choose an intro or the opening title, not both.');
// your own choice always wins; without one the order decides. The menu after the hit goes with every ride of the order
const entry = !old && title === 'no' && Object.keys(choice).every((k) => k === 'menu') ? nextInOrder(history) : null;
if (title === 'yes') choice.intro = 'none';
const plan = { ...(old ? remakePlan(old) : entry ? planFor(entry, history, undefined, choice.menu) : makePlan(history, choice)), song, title: title === 'yes' };
const id = `ride-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}`;
const work = path.join(root, 'output/work');
fs.mkdirSync(work, { recursive: true });
// half-made files stay behind when the computer or the program is switched off in the middle
for (const f of fs.readdirSync(work)) if (/^ride-[\d-]+\.(json|flac|mp4)$/.test(f) && Date.now() - fs.statSync(path.join(work, f)).mtimeMs > 3600e3) fs.unlinkSync(path.join(work, f));
const [planFile, sound, part, video] = [path.join(work, `${id}.json`), path.join(work, `${id}.flac`), path.join(work, `${id}.mp4`), path.join(root, 'output', `${id}.mp4`)];
const tell = (m) => process.send?.(m);
tell({ plan });
console.log(`${entry ? 'Next in the order: ' : ''}${plan.title ? 'Opening title' : INTROS[plan.intro]?.name ?? 'No words at the beginning'} | ${ENDINGS[plan.ending].name} (${plan.outcome === 'avoid' ? 'the rider gets through' : 'crash'}) | ${PLACES[plan.place].name} | ${TIMES[plan.time]}, ${WEATHERS[plan.weather]} | ${plan.events.map((e) => EVENTS[e].name).join(', ')} | ${song ?? 'no music'}`);
let stopped = false;
let child = null;
process.on('message', (m) => {
  if (m !== 'stop') return;
  stopped = true;
  child?.send('stop');
});
process.on('disconnect', () => {
  stopped = true;
  if (child?.connected) child.disconnect();
});
let ok = false;
try {
  fs.writeFileSync(planFile, JSON.stringify(plan));
  tell({ stage: 'Making the sound' });
  const { end } = makeSound(plan, sound);
  await new Promise((r) => setImmediate(r));
  if (stopped) throw new Error('stopped');
  tell({ stage: 'Building the scene' });
  child = fork(path.join(root, 'scripts/render.mjs'), ['--plan', planFile, '--sound', sound, '--out', part, '--power', power, ...(plan.title ? ['--title', titleFile] : [])], { silent: true });
  let failure = '';
  child.stdout.on('data', (d) => {
    process.stdout.write(d);
    const m = [...String(d).matchAll(/(\d+)\/(\d+) frames/g)].at(-1);
    const line = String(d);
    if (m) tell({ stage: line.includes('cooling down') ? 'Waiting until the processor has cooled down' : 'Drawing the pictures', done: +m[1], total: +m[2], load: Number(line.match(/load (\d+)/)?.[1]), temperature: Number(line.match(/temperature (\d+)/)?.[1]) || null });
  });
  child.stderr.on('data', (d) => {
    if (/Warning|trace-warnings/.test(d)) return;
    failure += d;
    process.stderr.write(d);
  });
  const code = await new Promise((r) => child.on('close', r));
  if (code) throw new Error(stopped ? 'stopped' : failure.trim().slice(-600) || 'the pictures failed');
  fs.renameSync(part, video);
  addToHistory({ id, date: new Date().toISOString(), file: path.basename(video), seconds: Math.round(end + (plan.title ? lengthOf(titleFile) : 0)), ...plan }, again);
  ok = true;
  if (entry) try {
    doneInOrder(entry);
  } catch (e) {
    console.error(`The order could not be changed: ${e.message}`);
  }
  // only now, when the new video is safe
  if (old) try {
    fs.rmSync(videoFile(old), { force: true });
  } catch (e) {
    console.error(`The old video could not be deleted: ${e.message}`);
  }
  console.log('saved', video);
  tell({ finished: path.basename(video) });
} catch (e) {
  console.error(e.message);
  tell({ error: e.message });
  process.exitCode = 1;
} finally {
  for (const f of [sound, planFile, ...(ok ? [] : [part])]) if (fs.existsSync(f)) fs.unlinkSync(f);
  if (process.connected) process.disconnect();
}
