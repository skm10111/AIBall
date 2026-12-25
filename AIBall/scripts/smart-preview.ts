/**
 * Development preview for Smart Power Grid: runs episodes in an ISOLATED scratch folder (its own history and
 * output; the real data/smart and episode numbering are never touched) and saves PNG frames of every scene,
 * optionally an MP4 of the last episode.
 *
 *   npx tsx scripts/smart-preview.ts <scratchDir> [--episodes=N] [--seed=S] [--video] [--res=720]
 *
 * The first N-1 episodes are committed without rendering (to build a history: wins, streaks, promises,
 * memories); the last one is rendered as frames (and as a video with --video).
 */
import fs from 'node:fs';
import path from 'node:path';
import { createCanvas } from '@napi-rs/canvas';
import { SmartStore } from '../server/smart/store';
import { SmartService, type SmartDeps } from '../server/smart/service';
import { runEpisodeSimulation } from '../server/smart/worker';
import { BREAK_SUCK, BREAK_ROOM } from '../src/smart/engine/breakTiming';
import { DEFAULT_FORMAT } from '../src/smart/types';
import { FrameSource } from '../server/rendering/frameSource';
import { startRender, type RenderJob } from '../server/rendering/jobs';
import { probe } from '../server/ffmpeg/ffmpeg';
import type { SmartPowerGridSimulation } from '../src/simulations/smart-power-grid/simulation';
import { SONG_REPLIES } from '../src/smart/library/roasts';
import { crackAt, DOGS_AT, GUEST_WALK, OPEN_AT, QUIT_AT, FUSE, isDance } from '../src/simulations/smart-power-grid/acts';
import { actSeconds, endingPhases, jokeTimes } from '../src/simulations/smart-power-grid/simulation';

// each run gets its own new folder (an empty history; nothing is ever overwritten or deleted)
const root = path.join(path.resolve(process.argv[2] ?? 'smart-preview'), `run-${new Date().toISOString().replace(/[:.]/g, '-')}`);
const arg = (k: string, d: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const episodes = Number(arg('episodes', '1'));
const seedBase = Number(arg('seed', '0'));
const video = process.argv.includes('--video');
// where the story is told: --story=start | middle | both | none (default: the app's own defaults)
const story = arg('story', '');
const bet = arg('bet', '');
const res = Number(arg('res', '1080')) as 720 | 1080;

fs.mkdirSync(root, { recursive: true });
const out = path.join(root, 'output');
fs.mkdirSync(out, { recursive: true });
const store = new SmartStore(path.join(root, 'data', 'smart'));
const mix = (seed: number) => (seedBase ? (seed ^ seedBase) >>> 0 : seed);
const withSeed = <T extends { settings: { params: { seed: number } } }>(r: T): T => ({
  ...r,
  settings: { ...r.settings, params: { ...r.settings.params, seed: mix(r.settings.params.seed) } },
});
let renderReal = false;
let realDone: Promise<RenderJob> | null = null;
let n = 0;
const deps: SmartDeps = {
  store,
  outputDir: () => out,
  // --seed varies the race; the render must use the very same seed as the simulation, as the service does
  raceChoices: Number(arg('races', '6')),
  simulate: async (spec, seed, aspect, duration) => {
    const r = await runEpisodeSimulation(spec, mix(seed), aspect, duration);
    console.log(
      `race ${seed}: drama ${r.drama}, ${r.videoSeconds.toFixed(1)} s, ${r.outcome.powerRanking.map((x) => `${x.who} ${x.power}`).join(' / ')}, first home ${r.outcome.firstFinisher}`,
    );
    return r;
  },
  startRender: (req, o) => {
    if (renderReal) {
      const r = withSeed({ ...req, export: { ...req.export, resolution: res } });
      let resolve!: (j: RenderJob) => void;
      realDone = new Promise((ok) => (resolve = ok));
      return startRender(r, {
        filePath: o.filePath,
        onEnd: (j) => {
          void o.onEnd(j);
          resolve(j);
        },
      });
    }
    const job = { id: `job${++n}`, status: 'rendering', filePath: o.filePath, fileName: path.basename(o.filePath), progress: 0, elapsedSec: 0, etaSec: 0, error: '' } as RenderJob;
    queueMicrotask(() => {
      fs.writeFileSync(o.filePath, 'stub');
      job.status = 'done';
      void o.onEnd(job);
    });
    return job;
  },
  cancelRender: () => true,
  probe: (file) => {
    // a real render is checked with the real ffprobe, exactly as the service does
    if (renderReal) return probe(file);
    return {
      width: 1080,
      height: 1920,
      videoCodec: 'h264',
      pixFmt: 'yuv420p',
      profile: 'High',
      fps: 60,
      frames: 5000,
      duration: store.readDraft()?.race?.videoSeconds ?? 80,
      audioCodec: 'aac',
      audioSampleRate: 48000,
      audioChannels: 2,
      audioDuration: store.readDraft()?.race?.videoSeconds ?? 80,
      formatName: 'mp4',
      size: 4,
    };
  },
  uploads: { start: () => null as never, get: () => undefined },
  driveConnected: () => false,
};
const svc = new SmartService(deps);
if (story) {
  svc.updateSettings({
    format: { ...DEFAULT_FORMAT, startStory: story === 'start' || story === 'both', midStory: story === 'middle' || story === 'both' },
  });
}
const flush = () => new Promise((r) => setTimeout(r, 10));

async function main() {
  for (let e = 1; e <= episodes; e++) {
    const last = e === episodes;
    svc.generateScript({ mode: 'smart' });
    // --bet=duet: another story until it is about this bet
    for (let k = 0; bet && k < 200 && store.readDraft()!.script!.thread?.id !== bet; k++) svc.generateScript({ mode: 'smart' });
    svc.approveScript();
    await svc.simulate();
    svc.approveEnding();
    const d = store.readDraft()!;
    const line = (l: { speaker: string; text: string }) => `${l.speaker}: ${l.text}`;
    console.log(`\n=== Episode ${d.episode} (${d.script!.category}) winner ${d.outcome!.winners.join('+')} ===`);
    console.log(d.script!.lines.map(line).join('\n'));
    console.log('hook:', d.script!.hook);
    if (d.ending!.breakRoom)
      console.log(`break room (order ${d.outcome!.breakRoom?.order.join(' ')}):\n  ` + d.ending!.breakRoom.map((l) => `${line(l)}${l.sound ? ` [${l.sound}]` : ''}`).join('\n  '));
    console.log('victory:', d.ending!.victory.map(line).join(' / '));
    console.log('reaction:', d.ending!.reaction.map(line).join(' / '));
    console.log('cliff:', d.ending!.cliffhanger.text);
    if (!last) {
      svc.render();
      await flush();
      await flush();
      continue;
    }
    // frames of every scene
    const req = withSeed(svc.renderRequest(d));
    const fr = new FrameSource({ ...req, export: { ...req.export, resolution: 720 } });
    const inner = (fr.sim as unknown as { inner: SmartPowerGridSimulation }).inner;
    const fps = req.export.fps;
    // find the scene times by running through once
    const marks: Array<[string, number]> = [];
    let calcAt = -1;
    let endAt = -1;
    for (let f = 0; f < fr.totalFrames; f += 6) {
      fr.advanceTo(f);
      if (calcAt < 0 && inner.ceremonyStart >= 0 && inner.time >= inner.ceremonyStart) calcAt = f;
      if (endAt < 0 && inner.ceremonyEnd >= 0 && inner.time >= inner.ceremonyEnd) endAt = f;
    }
    const fr2 = new FrameSource({ ...req, export: { ...req.export, resolution: 720 } });
    const sec = (s: number) => Math.round(s * fps);
    // the hook clip comes first; the episode's own times start after it
    const hk = fr.hookFrames;
    const hook = fr.plan.hook;
    console.log('hook clip:', hook ? `${hook.kind} "${hook.caption}" (${hook.sub}) from ${hook.from.toFixed(2)} s` : 'none');
    if (hk) marks.push(['00-hook-a', sec(0.3)], ['00-hook-b', sec(1.5)], ['00-hook-c', hk - sec(0.15)]);
    marks.push(
      ['00-first-frame', hk],
      ['01-opening-a', hk + sec(2)],
      ['02-opening-b', hk + sec(6)],
      ['03-opening-c', hk + sec(10)],
      ['04-race-a', hk + sec(22)],
      ['05-race-b', hk + sec(40)],
      ['06-race-c', hk + sec(55)],
    );
    // the camera director's close-ups (first few), a moment after each cut
    const intro = (fr.sim as unknown as { introSeconds: number }).introSeconds;
    const shots = (inner.director?.log ?? []).filter((x) => x.kind !== 'wide');
    console.log(
      'close-ups:',
      shots.length,
      shots
        .slice(0, 12)
        .map((x) => `${x.kind}:${inner.heroes[x.hero]?.comp.name}@${x.since.toFixed(1)}`)
        .join(' '),
    );
    shots
      .filter((_, i) => i % Math.max(1, Math.floor(shots.length / 4)) === 0)
      .slice(0, 4)
      .forEach((x, i) => marks.push([`07-zoom-${i}-${x.kind}`, hk + Math.round(fr.presenter.presAt(x.since + intro + 0.9) * fps)]));
    const br = (fr.sim as unknown as { breakWindow: { from: number; to: number } | null }).breakWindow;
    if (br) {
      const at = (s: number) => hk + Math.round(fr.presenter.presAt(br.from + s) * fps);
      console.log(`break: ${br.from.toFixed(1)}–${br.to.toFixed(1)} s of the episode`);
      [0.2, 0.6, 1.0, 1.35, 1.7].forEach((s, i) => marks.push([`08-hole-${i}`, at(s)]));
      [0.6, 2.4, 4.4, 6.4, 7.6].forEach((s, i) => marks.push([`09-break-${i}`, at(BREAK_SUCK + s)]));
      [0.2, 0.45, 0.8, 1.1, 1.45].forEach((s, i) => marks.push([`09-out-${i}`, at(BREAK_SUCK + BREAK_ROOM + s)]));
    }
    if (calcAt >= 0) [0.6, 2.5, 4.5, 6.5, 8.5, 10.5, 12.5, 14].forEach((s, i) => marks.push([`1${i}-calc-${s}s`, calcAt + sec(s)]));
    if (endAt >= 0) [0.4, 1.6, 2.4, 3.4, 4.6, 5.6, 6.6, 7.8].forEach((s, i) => marks.push([`2${i}-ending-${s}s`, endAt + sec(s)]));
    const dir = path.join(root, 'frames');
    fs.mkdirSync(dir, { recursive: true });
    for (const [name, f] of marks.filter(([, f]) => f < fr2.totalFrames).sort((a, b) => a[1] - b[1])) {
      const px = fr2.render(f);
      const c = createCanvas(fr2.width, fr2.height);
      const img = c.getContext('2d').createImageData(fr2.width, fr2.height);
      img.data.set(px);
      c.getContext('2d').putImageData(img, 0, 0);
      fs.writeFileSync(path.join(dir, `${name}.png`), c.toBuffer('image/png'));
    }
    console.log(`frames: ${dir} (video ≈ ${(fr2.totalFrames / fps).toFixed(1)} s, calc at ${(calcAt / fps).toFixed(1)} s, ending at ${(endAt / fps).toFixed(1)} s)`);
    // what is said and heard, on the video's own clock (for reviewing the pace)
    const outer = (s: number) => (fr.sim as unknown as { outer(x: number): number }).outer(s);
    const vt = (s: number) => hk / fps + fr.presenter.presAt(s);
    const log: Array<[number, string]> = [];
    if (hook) log.push([0, 'opening clip starts'], [hk / fps, 'opening clip ends']);
    // with a bet the clip shows the bet and its punishment, and the ending has a performance with a last word
    const card = inner.spec.bet?.card ? inner.spec.bet : undefined;
    if (card?.open)
      log.push([
        0,
        `SHOWS "ONE OF THEM HAS TO ${card.lose}. WHO WILL IT BE?" over ${inner.cast[card.focus].name} and ${inner.cast[card.other].name}, ${card.acts.lost.lyrics ? 'both shaking with a microphone in their hands' : 'both already suffering it'}`,
      ]);
    else if (card) log.push([0, `SHOWS the bet (win: ${card.win} / lose: ${card.lose}) over ${inner.cast[card.focus].name} already paying it`]);
    for (const l of inner.talk.lines) {
      log.push([vt(outer(l.start)), `SAYS ${l.who}: "${l.text}" (on screen ${(vt(outer(l.end)) - vt(outer(l.start))).toFixed(1)} s)`]);
      // the opening clip shows a stretch of the race: its lines are heard there too
      const inClip = hook ? fr.presenter.presAt(outer(l.start)) - hook.from : -1;
      if (hook && !card && inClip > -1 && inClip < hook.seconds) log.push([Math.max(0, inClip), `SAYS ${l.who}: "${l.text}" (in the opening clip)`]);
    }
    for (const l of inner.prelude?.lines ?? []) log.push([vt(l.t0), `SAYS ${inner.cast[l.speaker]?.key}: "${l.text}" (${(l.t1 - l.t0).toFixed(1)} s)`]);
    if (br) {
      log.push([vt(br.from), 'BREAK starts (black hole)'], [vt(br.to), 'BREAK ends']);
      for (const l of inner.interlude!.lines)
        log.push([vt(br.from + BREAK_SUCK + l.t0), `SAYS ${inner.cast[l.speaker]?.key}: "${l.text}" (break room, ${(l.t1 - l.t0).toFixed(1)} s)`]);
    }
    for (const b of inner.bookLog) log.push([vt(outer(b.t)), `EVENT ${inner.cast[b.hero].key} reads the Book of ${b.book} (${b.outcome})`]);
    if (inner.spec.sprint)
      log.push([
        vt(outer(inner.heroes[inner.firstFinish].arrived)),
        `SHOWS ${inner.cast[inner.firstFinish].key} crossing the finish line first: "${inner.cast[inner.firstFinish].name.toUpperCase()} WINS!"`,
      ]);
    else log.push([calcAt / fps, 'final calculation starts'], [endAt / fps, 'winner shown, ending starts']);
    for (const [who, l] of [
      ...(inner.spec.sprint ? [] : d.ending!.victory).map((x) => ['victory', x] as const),
      ...(inner.spec.sprint ? [] : d.ending!.reaction).map((x) => ['reaction', x] as const),
    ])
      log.push([endAt / fps + (who === 'victory' ? 0.3 : 3), `SAYS ${l.speaker}: "${l.text}" (${who}, about here)`]);
    if (card) {
      const act = d.outcome!.powerRanking[0].who === inner.cast[card.focus].key ? card.acts.won : card.acts.lost;
      const [p, o] = act.who === 'focus' ? [card.focus, card.other] : [card.other, card.focus];
      const fill = (s: string) => s.replace('{p}', inner.cast[p].name.toUpperCase()).replace('{o}', inner.cast[o].name.toUpperCase());
      card.open?.forEach((l, i) => log.push([OPEN_AT[i], `SAYS ${inner.cast[l.speaker].key}: "${l.text}" (opening clip)`]));
      const joke = jokeTimes(inner.spec.sprint, act);
      const back = card.focus === p ? card.other : card.focus;
      const from = endAt / fps + ((fr.totalFrames - endAt) / fps) * endingPhases(inner.spec)[1];
      log.push(
        [from, `SHOWS the bet being paid: ${fill(act.caption)}`],
        ...(act.kind === 'boom' ? [[from + FUSE, 'SHOWS and SOUNDS the bomb going off; the performer now wears a pink dress and has to dance'] as [number, string]] : []),
        ...(act.lyrics ? [[from, 'SOUNDS and SHOWS (karaoke strip): the loser sings, loudly and very off-key: ' + act.lyrics.join(' ')] as [number, string]] : []),
        ...(act.lyrics || act.kind === 'shout' ? [[from + crackAt(act), 'SHOWS and SOUNDS the glass of the screen cracking'] as [number, string]] : []),
        ...(act.dogs ? [[from + DOGS_AT, 'SHOWS three dogs with suitcases running away across the stage, 1.9 s'] as [number, string]] : []),
        ...(act.quits ? [[from + joke.reply - GUEST_WALK + QUIT_AT, `SHOWS ${act.guest!.name} walking out of the picture with a suitcase`] as [number, string]] : []),
        [from + joke.punch, `SAYS ${inner.cast[act.by === 'p' ? p : o].key}: "${act.last}" (last word)`],
        ...(joke.reply
          ? [
              [
                from + joke.reply,
                act.guest
                  ? `SHOWS a living ${act.guest.prop} on little legs walking in with a name tag "HELLO, I AM ${act.guest.name}". It SAYS: "${act.guest.says}"`
                  : `SAYS ${inner.cast[act.by === 'p' ? back : p].key}: "${act.reply ?? SONG_REPLIES[Math.abs(inner.spec.episode) % SONG_REPLIES.length]}" (reply)`,
              ] as [number, string],
            ]
          : []),
        ...(inner.spec.sprint && act.guest && !act.solo
          ? [
              [
                from + joke.reply + 1.1,
                act.flood ? 'SHOWS the water shooting up and rising to their chests' : `SHOWS a whole crowd of little living ${act.guest.prop}s running in`,
              ] as [number, string],
            ]
          : []),
        ...(inner.spec.sprint && isDance(act) && !act.guest
          ? [[from + joke.reply + 0.7, `SHOWS a whole crowd of little living things (${act.prop ?? act.wear ?? 'note'}) running in to dance along`] as [number, string]]
          : []),
        [from + actSeconds(inner.spec, act), `SHOWS the end card: SEND THIS TO ${act.share.toUpperCase()}! + FOLLOW`],
      );
    }
    // where the video plays faster than the race
    for (const w of fr.plan.windows.filter((x) => x.rate > 1.5)) log.push([vt(w.s0), `PACE x${w.rate} until ${vt(w.s1).toFixed(1)} s`]);
    const heard: Record<number, string> = {
      5: 'GO chord',
      9: 'whoosh',
      10: 'victory jingle',
      19: 'crowd laughs',
      20: 'crowd laughs loudly',
      21: 'dog barks',
      22: 'cat meows',
      23: 'black hole rumble',
      24: 'burst of air',
      27: 'one horribly sung line, off-key and cracking, 2.9 s',
      28: 'glass cracking',
      26: 'a tiny squeaky voice says something',
      25: 'a marching band playing very badly (late tuba, off-key accordion, cracking trumpet, cowbell), 4.8 s',
    };
    const sounds = new FrameSource({ ...req, export: { ...req.export, resolution: 720 } }).finishEvents();
    for (const e of sounds) if (e.type === 'cue' && heard[e.variant]) log.push([e.time, `SOUND ${heard[e.variant]}`]);
    const music = sounds.filter((e) => e.type === 'cue' && e.variant >= 11 && e.variant <= 18).map((e) => e.time.toFixed(0));
    log.sort((a, b) => a[0] - b[0]);
    fs.writeFileSync(
      path.join(root, 'timeline.txt'),
      log.map(([t, x]) => `${t.toFixed(1).padStart(5)} s  ${x}`).join('\n') + `\nmusic bars (2.4 s each) at: ${music.join(' ')} s\n`,
    );
    console.log('final powers:', JSON.stringify(d.outcome!.powerRanking.map((r) => [r.who, r.power])));
    if (video) {
      renderReal = true;
      svc.render();
      const j = await realDone!;
      console.log('video:', j.status, j.filePath, j.error);
      await new Promise((ok) => setTimeout(ok, 200));
      const after = store.readDraft();
      console.log(
        'validated:',
        after?.stage,
        after?.render?.error || '',
        fs.existsSync(j.filePath) ? `${probe(j.filePath).duration.toFixed(2)} s (expected ${after?.race?.videoSeconds?.toFixed(2)} s)` : 'file removed',
      );
    }
  }
}
main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
