/**
 * Smart Power Grid V3: the camera director (close-ups on speakers and big moments), the hook director (the best
 * moment opens the video), the moving calculation board and the ducked background music.
 */
import { describe, expect, it } from 'vitest';
import { CameraDirector, chooseShot, MIN_HOLD, ZOOM, type Shot, type ShotCandidates } from '../src/simulations/smart-power-grid/cameraDirector';
import { hookCandidates, pickHook, HOOK_MEMORY, HOOK_SECONDS, type HookInput } from '../src/simulations/smart-power-grid/hookDirector';
import { arenaState, boardPlaces, planSimultaneous, powerOrder, REORDER_ANIM } from '../src/simulations/smart-power-grid/calc';
import { calculate } from '../src/simulations/power-quest/skills';
import { isMusic, MUSIC_BAR, MUSIC_BARS, MUSIC_BASE, musicVariant, soundBuffer } from '../src/engine/audio/sounds';
import { duckMusic, mixStereo, MUSIC_DUCK } from '../src/engine/audio/mixer';
import { endingPhases, musicBars, type SmartPowerGridSimulation } from '../src/simulations/smart-power-grid/simulation';
import { frameCount, hookFrames, planPresentation, videoSeconds } from '../src/engine/presentation/plan';
import { createSimulation } from '../src/simulations/registry';
import { episodeDuration, episodeSettings } from '../src/smart/engine/render';
import { buildSpec } from '../src/smart/engine/spec';
import { generateStory, makeLine, regenerateLine, scriptSeconds, STORY_MAX_SECONDS, STORY_MIN_SECONDS, type StoryInput } from '../src/smart/engine/story';
import { activeThread, activeTopic, addressed, pickBet, threadOpening, threadSpec } from '../src/smart/engine/thread';
import { ASKS, BETS, BRIDGES } from '../src/smart/library/bets';
import { plain, RACE_MAX, VOICES, voiceSections } from '../src/smart/voices';
import { sharesPhrase, StoryRng } from '../src/smart/engine/text';
import { sceneSeconds, timeScene } from '../src/simulations/power-quest/scene';
import { generateEnding } from '../src/smart/engine/ending';
import { defaultProfiles } from '../src/smart/profiles';
import { CHAR_KEYS, DEFAULT_SMART_SETTINGS, type CharKey, type RaceOutcome } from '../src/smart/types';
import { DEFAULT_AUDIO } from '../src/settings/defaults';
import { PHYSICS_HZ } from '../src/engine/physics/world';
import { COUNTDOWN_SECONDS } from '../src/engine/core/countdownIntro';

// ---- camera director --------------------------------------------------------------------------------------------------

const cand = (over: Partial<ShotCandidates> = {}): ShotCandidates => ({ talker: -1, talkerFar: false, event: -1, eventWeight: 0, visible: () => true, ...over });
const wide: Shot = { kind: 'wide', hero: -1, since: 0 };

describe('camera director', () => {
  it('closes in on the speaker, holds the shot, then pans to the one who replies', () => {
    let s = chooseShot(wide, 5, cand({ talker: 1 }));
    expect(s).toEqual({ kind: 'talk', hero: 1, since: 5 });
    // the reply comes too soon: the shot is held
    expect(chooseShot(s, 5 + MIN_HOLD / 2, cand({ talker: 2 }))).toBe(s);
    s = chooseShot(s, 5 + MIN_HOLD, cand({ talker: 2 }));
    expect(s.hero).toBe(2);
    expect(s.kind).toBe('talk');
  });

  it('a speaker far ahead or far behind gets a tighter close-up; a big event cuts in quickly and outranks a line', () => {
    expect(chooseShot(wide, 3, cand({ talker: 0, talkerFar: true })).kind).toBe('talk-far');
    expect(ZOOM['talk-far']).toBeGreaterThan(ZOOM.talk);
    const talk: Shot = { kind: 'talk', hero: 0, since: 10 };
    expect(chooseShot(talk, 10.1, cand({ talker: 0, event: 3 }))).toBe(talk);
    expect(chooseShot(talk, 10.4, cand({ talker: 0, event: 3 }))).toEqual({ kind: 'event', hero: 3, since: 10.4 });
  });

  it('goes back to wide at once when the framed ball leaves the screen, and never frames an invisible ball', () => {
    const talk: Shot = { kind: 'talk', hero: 2, since: 10 };
    expect(chooseShot(talk, 10.1, cand({ talker: 2, visible: (i) => i !== 2 })).kind).toBe('wide');
    expect(chooseShot(wide, 3, cand({ event: 1, visible: () => false })).kind).toBe('wide');
  });

  it('eases the zoom in and out, and the zoomed window never leaves the normal frame', () => {
    const d = new CameraDirector(1080, 1920);
    const at = () => ({ x: 1060, y: 40 }); // a ball in a corner
    for (let i = 0; i < 480; i++) d.step(1 + i / 240, 1 / 240, true, cand({ talker: 0 }), at);
    expect(d.z).toBeCloseTo(ZOOM.talk, 2);
    const v = d.view();
    expect(v.left).toBeGreaterThanOrEqual(0);
    expect(v.top).toBeGreaterThanOrEqual(0);
    expect(v.left + 1080 / v.z).toBeLessThanOrEqual(1080 + 1e-6);
    expect(v.top + 1920 / v.z).toBeLessThanOrEqual(1920 + 1e-6);
    for (let i = 0; i < 480; i++) d.step(3 + i / 240, 1 / 240, false, cand(), at);
    expect(d.z).toBeCloseTo(1, 2);
    expect(d.shot.kind).toBe('wide');
    expect(d.log.map((s) => s.kind)).toEqual(['talk', 'wide']);
  });
});

// ---- hook director ----------------------------------------------------------------------------------------------------

const race = (over: Partial<HookInput> = {}): HookInput => ({
  names: ['Rex', 'Carlos', 'Robin', 'Joye'],
  colors: ['#f00', '#0f0', '#00f', '#ff0'],
  goTime: 0.4,
  books: [],
  freefalls: [],
  legendary: [],
  firstFinish: { hero: 2, t: 60 },
  ...over,
});

describe('hook director', () => {
  it('prefers comedy (a free fall, a theft) over a plain first finish, and names who did it to whom', () => {
    expect(pickHook(race())!.caption).toBe('ROBIN CROSSES THE LINE FIRST!');
    const theft = pickHook(race({ books: [{ hero: 0, book: 'theft', t: 30, target: 1, outcome: 'done' }] }))!;
    expect(theft).toMatchObject({ kind: 'comedy', caption: 'REX ROBS CARLOS!', sub: 'BOOK OF THEFT', t: 30 });
    const fall = pickHook(race({ books: [{ hero: 0, book: 'theft', t: 30, target: 1, outcome: 'done' }], freefalls: [{ hero: 3, t: 44 }] }))!;
    expect(fall.caption).toBe('JOYE FALLS THROUGH EVERYTHING!');
  });

  it('a book that did nothing is no hook, and nothing right after GO is a hook', () => {
    const c = hookCandidates(race({ books: [{ hero: 0, book: 'doom', t: 20, outcome: 'nothing' }], freefalls: [{ hero: 1, t: 1 }] }));
    expect(c.map((m) => m.caption)).toEqual(['ROBIN CROSSES THE LINE FIRST!']);
  });

  it('never shows the power result, follows the character it is about, and prefers a moment with dialogue in it', () => {
    const books = [
      { hero: 0, book: 'doom', t: 20, target: 1, outcome: 'done' },
      { hero: 2, book: 'theft', t: 50, target: 3, outcome: 'done' },
    ];
    expect(pickHook(race({ books }))!).toMatchObject({ t: 20, hero: 0 });
    // the same score, but somebody talks during the second one
    expect(pickHook(race({ books, lines: [{ start: 50.2, end: 52 }] }))!).toMatchObject({ t: 50, hero: 2 });
    const all = hookCandidates(
      race({ books, freefalls: [{ hero: 3, t: 44 }], moments: [{ kind: 'overtake', hero: 1, t: 30 }], legendary: [{ hero: 1, t: 33, rarity: 'legendary', name: 'X' }] }),
    );
    expect(all.length).toBe(6);
    expect(all.some((m) => m.type.startsWith('calc') || /POWER/.test(m.caption))).toBe(false);
    for (const m of all) expect([0, 1, 2, 3]).toContain(m.hero);
  });

  it('does not repeat a hook type used in the last episodes; when all are recent the one used longest ago wins', () => {
    const r = race({ books: [{ hero: 0, book: 'theft', t: 30, target: 1, outcome: 'done' }], freefalls: [{ hero: 3, t: 44 }] });
    expect(pickHook(r)!.type).toBe('free-fall');
    expect(pickHook(r, ['free-fall'])!.type).toBe('book-theft');
    // a plain first finish beats a hook seen last episode
    expect(pickHook(r, ['book-theft', 'free-fall'])!.type).toBe('first-finish');
    // everything recent: the type used longest ago
    expect(pickHook(r, ['first-finish', 'book-theft', 'free-fall'])!.type).toBe('free-fall');
    // after HOOK_MEMORY episodes a type is free again
    const old = [...Array.from({ length: HOOK_MEMORY }, (_, i) => `other-${i}`), 'free-fall'];
    expect(pickHook(r, old)!.type).toBe('free-fall');
    expect(HOOK_MEMORY).toBeGreaterThanOrEqual(10);
    expect(HOOK_MEMORY).toBeLessThanOrEqual(15);
  });

  it('is deterministic: the best score wins, then the earliest', () => {
    const books = [
      { hero: 0, book: 'doom', t: 50, target: 1, outcome: 'done' },
      { hero: 2, book: 'doom', t: 20, target: 3, outcome: 'done' },
    ];
    expect(pickHook(race({ books }))!.t).toBe(20);
    expect(pickHook(race({ books: [...books].reverse() }))!.t).toBe(20);
  });
});

// ---- moving calculation board -----------------------------------------------------------------------------------------

describe('moving calculation board', () => {
  const sets = [['ember-spark'], ['flame-spirit', 'fire-fist'], [], ['frost-bite', 'thorn-prick', 'phoenix-rebirth']];
  const results = sets.map((ids, ci) => ({ ci, ...calculate(ids, 50) }));
  const plan = planSimultaneous(results, 0, 12, 50);

  it('cards stand in power order (ties by character) and end on the official ranking', () => {
    const start = boardPlaces(plan, 0, 50);
    expect([...start.entries()].map(([ci, p]) => [ci, p.place])).toEqual([0, 1, 2, 3].map((ci) => [ci, ci]));
    const end = boardPlaces(plan, plan.revealAt + 1, 50);
    const st = arenaState(plan, plan.revealAt + 1, 50);
    const order = [...st.fighters].sort((a, b) => b.settled - a.settled || a.ci - b.ci).map((f) => f.ci);
    order.forEach((ci, k) => expect(end.get(ci)!.place).toBe(k));
    expect(powerOrder(plan, plan.revealAt + 1, 50)).toEqual(order);
  });

  it('a card slides between places (never jumps) and every place is taken at rest', () => {
    let prev = boardPlaces(plan, 0, 50);
    let moved = false;
    for (let t = 0; t <= plan.revealAt + 1; t += 1 / 30) {
      const now = boardPlaces(plan, t, 50);
      for (const [ci, p] of now) {
        expect(Math.abs(p.place - prev.get(ci)!.place)).toBeLessThan(0.5);
        if (p.moving) moved = true;
      }
      const places = [...now.values()].map((p) => p.place);
      if (places.every((p) => Number.isInteger(p))) expect([...places].sort()).toEqual([0, 1, 2, 3]);
      prev = now;
    }
    expect(moved).toBe(true);
    expect(REORDER_ANIM).toBeGreaterThan(0.2);
  });
});

// ---- background music ------------------------------------------------------------------------------------------------

describe('background music', () => {
  const audio = DEFAULT_AUDIO;

  it('is synthesized here (original): eight soft bars, one per variant, never clipping', () => {
    for (let k = 0; k < MUSIC_BARS; k++) {
      const buf = soundBuffer('cue', MUSIC_BASE + k, 48000);
      expect(buf.length).toBeGreaterThan(MUSIC_BAR * 48000);
      let peak = 0;
      for (const v of buf) peak = Math.max(peak, Math.abs(v));
      expect(peak).toBeGreaterThan(0.05);
      expect(peak).toBeLessThan(0.8);
    }
    expect(isMusic({ type: 'cue', variant: MUSIC_BASE })).toBe(true);
    expect(isMusic({ type: 'cue', variant: 9 })).toBe(false);
    expect(musicVariant(1, 5)).toBe(MUSIC_BASE + 5);
  });

  it('fills the talking parts bar by bar', () => {
    const bars = musicBars(0, 0, 10);
    expect(bars.length).toBe(4);
    bars.forEach((b, k) => expect(b.time).toBeCloseTo(k * MUSIC_BAR, 9));
    expect(bars.every((b) => isMusic(b))).toBe(true);
    expect(musicBars(1, 50, 51)).toEqual([]);
  });

  it('ducks under every other sound and comes back after it', () => {
    const sr = 1000;
    const n = 4000;
    const l = new Float32Array(n);
    const r = new Float32Array(n);
    for (let i = 1000; i < 1300; i++) l[i] = r[i] = 0.4; // a line / effect
    const music = new Float32Array(n).fill(0.1);
    const curve = duckMusic(l, r, music, sr);
    expect(curve[500]).toBe(1);
    expect(curve[1150]).toBeCloseTo(MUSIC_DUCK, 1);
    expect(curve[3900]).toBeGreaterThan(0.9);
  });

  it('never makes the effects louder or quieter: the effects-only part of a mix is unchanged by the music', () => {
    const fx = [{ type: 'win' as const, time: 0.1, intensity: 0.8, variant: 0 }];
    const withMusic = [...fx, { type: 'cue' as const, time: 3, intensity: 0.45, variant: MUSIC_BASE }];
    const a = mixStereo(fx, 4, audio);
    const b = mixStereo(withMusic, 4, audio);
    for (let i = 0; i < 48000 * 2; i += 997) expect(b.left[i]).toBeCloseTo(a.left[i], 5);
    let tail = 0;
    for (let i = 48000 * 3.2; i < 48000 * 3.8; i++) tail = Math.max(tail, Math.abs(b.left[i] - a.left[i]));
    expect(tail).toBeGreaterThan(0.005);
  });
});

// ---- a real Smart episode ---------------------------------------------------------------------------------------------

describe('Smart episode with hook, camera and music', () => {
  const R = ['rex', 'carlos', 'robin', 'joye'] as CharKey[];
  const outcome = (): RaceOutcome => {
    const powers = [900, 700, 500, 300];
    const ranking = R.map((who, i) => ({ who, power: powers[i], rank: i + 1 }));
    return {
      seed: 1,
      participants: [...CHAR_KEYS],
      finishOrder: [...R],
      firstFinisher: R[0],
      powerRanking: ranking,
      winners: ['rex'],
      finalPower: Object.fromEntries(ranking.map((r) => [r.who, r.power])),
      skills: Object.fromEntries(CHAR_KEYS.map((k) => [k, []])),
      combos: [],
      conflicts: [],
      bonuses: [],
      mvp: null,
      legendary: {},
      events: [],
      videoSeconds: 85,
      fingerprint: 'x',
    } as unknown as RaceOutcome;
  };

  it('picks a hook from the race, puts it before the video, zooms during the race and plays music only in the talking parts', { timeout: 240_000 }, () => {
    const seed = 5;
    const settings = DEFAULT_SMART_SETTINGS;
    const usage = { lines: {}, episodes: [] };
    const script = generateStory({ episode: 3, history: [], profiles: defaultProfiles(), usage, settings, cliffhanger: null, date: '2026-12-23', seed });
    const end = generateEnding({ episode: 3, history: [], script, outcome: outcome(), profiles: defaultProfiles(), usage, settings, seed });
    const dur = episodeDuration(script.seconds);
    const spec = buildSpec(3, script, end);
    const ts = episodeSettings(spec, seed);
    const { plan } = planPresentation({ template: 'power-quest', settings: ts, aspect: '9:16', duration: dur });
    expect(plan.hook).toBeDefined();
    const hook = plan.hook!;
    expect(hook.seconds).toBe(HOOK_SECONDS);
    expect(hook.from).toBeGreaterThanOrEqual(0);
    expect(hook.from + hook.seconds).toBeLessThanOrEqual(plan.finalDuration + 1e-6);
    expect(hook.hero).toBeGreaterThanOrEqual(0);
    expect(hookFrames(plan, 30)).toBe(90);
    expect(frameCount(plan, 30)).toBe(90 + Math.ceil(plan.finalDuration * 30 - 1e-6));
    expect(videoSeconds(plan)).toBeCloseTo(plan.finalDuration + 3, 6);

    const w = createSimulation('power-quest', ts, '9:16', dur) as unknown as {
      inner: SmartPowerGridSimulation;
      advanceToStep(n: number): void;
      drainSoundEvents(): Array<{ type: string; time: number; variant: number }>;
    };
    const events: Array<{ type: string; time: number; variant: number }> = [];
    const total = Math.round((dur + COUNTDOWN_SECONDS + 2) * PHYSICS_HZ);
    for (let s = 0; s < total; s += 240) {
      w.advanceToStep(s);
      events.push(...w.drainSoundEvents());
    }
    const inner = w.inner;
    const intro = (w as unknown as { introSeconds: number }).introSeconds;
    // close-ups happened during the race, and only then
    const shots = inner.director!.log;
    expect(shots.some((s) => s.kind !== 'wide')).toBe(true);
    for (const s of shots) if (s.kind !== 'wide') expect(inner.ceremonyStart < 0 || s.since < inner.ceremonyStart).toBe(true);
    // the two of the opening talk about their bet on the track, with the bet's own words
    const said = inner.talk.lines.filter((l) => l.conv.startsWith('bet-')).map((l) => l.text);
    expect(said.length).toBeGreaterThan(0);
    const bet = [...spec.thread!.ahead, ...spec.thread!.behind].map((l) => l.text);
    for (const x of said) expect(bet).toContain(x);

    // the hook shot: at the hook's moment nothing but the dialogue is written on the frame
    const hs = createSimulation('power-quest', ts, '9:16', dur) as unknown as {
      setHookShot(h: number): void;
      advanceToStep(n: number): void;
      drawWorld(c: unknown, a: unknown): void;
      inner: SmartPowerGridSimulation;
    };
    hs.setHookShot(hook.hero);
    hs.advanceToStep(Math.round((hook.from + 1.3) * PHYSICS_HZ));
    const seen = new Set<string>();
    hs.drawWorld(textSpy(seen), { cache: new Map(), createSurface: (width: number, height: number) => ({ canvas: { width, height }, ctx: textSpy(new Set()) }) });
    const line = hs.inner.talk.current(hs.inner.time);
    for (const x of seen) expect(line?.text ?? '').toContain(x);
    expect(hs.inner.director!.shot.kind === 'wide' ? hs.inner.director!.z : 2).toBeGreaterThan(1.5);

    // the leader ring sits on the ball through the zoom, never beside it
    const v = hs.inner.director!.view();
    const st = hs.inner.presentState()!;
    const me = hs.inner as unknown as { screenPos(i: number): { x: number; y: number }; heroes: Array<{ comp: { name: string } }> };
    for (const [i, h] of me.heroes.entries()) {
      const c = st.competitors.find((x) => x.name === h.comp.name);
      if (!c) continue;
      const p = me.screenPos(i);
      expect(c.x).toBeCloseTo((p.x - v.left) * v.z, 3);
      expect(c.y).toBeCloseTo((p.y - v.top) * v.z, 3);
    }
    // music: in the opening scene and in the ending, never during the race or the arena
    const music = events.filter(isMusic);
    expect(music.length).toBeGreaterThan(2);
    const scene = inner.prelude!.seconds;
    for (const m of music) expect(m.time < scene || m.time >= intro + inner.ceremonyEnd - 1e-6).toBe(true);
    expect(music.some((m) => m.time < scene)).toBe(true);
    expect(music.some((m) => m.time > intro + inner.ceremonyEnd)).toBe(true);
  });
});

/** a canvas context that draws nothing and remembers every text written on it */
function textSpy(seen: Set<string>): unknown {
  const gradient = { addColorStop: () => undefined };
  const props: Record<string, unknown> = {
    canvas: { width: 1080, height: 1920 },
    measureText: (t: string) => ({ width: t.length * 14 }),
    fillText: (t: string) => void seen.add(t),
    strokeText: (t: string) => void seen.add(t),
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    createConicGradient: () => gradient,
    createPattern: () => null,
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    getLineDash: () => [],
  };
  const base = new Proxy(props, { get: (o, k) => (k in o ? o[k as string] : typeof k === 'string' && /^[a-z]/.test(k) ? () => undefined : undefined) });
  return Object.create(base);
}

// ---- the story thread -------------------------------------------------------------------------------------------------

/** the first script from `from` on that is built on a bet */
const betScript = (input: (seed: number) => StoryInput, from: number) => {
  for (let seed = from; seed < from + 60; seed++) {
    const s = generateStory(input(seed));
    if (activeThread(s)) return s;
  }
  throw new Error('no bet story found');
};

describe('story thread: one bet from the opening to the ending', () => {
  const profiles = defaultProfiles();
  const input = (seed: number, over: Partial<StoryInput> = {}): StoryInput => ({
    episode: 3,
    history: [],
    profiles,
    usage: { lines: {}, episodes: [] },
    settings: DEFAULT_SMART_SETTINGS,
    cliffhanger: null,
    date: '2026-12-23',
    seed,
    ...over,
  });
  const result = (winner: CharKey): RaceOutcome => {
    const order = [winner, ...CHAR_KEYS.filter((k) => k !== winner)];
    const ranking = order.map((who, i) => ({ who, power: 900 - i * 200, rank: i + 1 }));
    return {
      seed: 1,
      participants: [...CHAR_KEYS],
      finishOrder: order,
      firstFinisher: winner,
      powerRanking: ranking,
      winners: [winner],
      finalPower: Object.fromEntries(ranking.map((r) => [r.who, r.power])),
      skills: {},
      combos: [],
      conflicts: [],
      bonuses: [],
      mvp: null,
      legendary: {},
      events: [],
      videoSeconds: 85,
      fingerprint: 'x',
    };
  };

  it('every bet is complete, short enough to read on the track, and never repeats itself', () => {
    expect(BETS.length).toBe(20);
    expect(new Set(BETS.map((b) => b.id)).size).toBe(20);
    for (const k of CHAR_KEYS) expect(BETS.filter((b) => b.other === k).length).toBe(5);
    for (const b of BETS) {
      const say = (x: string) => x.split('{focus}').join('Carlos');
      for (const l of [...b.ahead, ...b.behind]) expect(say(l).length, l).toBeLessThanOrEqual(46);
      for (const l of [...b.won, ...b.lost]) expect(say(l).length, l).toBeLessThanOrEqual(50);
      expect(say(b.hook).length).toBeLessThanOrEqual(70);
      for (const end of [b.won, b.lost]) {
        const all = [b.offer, b.forfeit, b.accept, ...end].map(say);
        for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) expect(sharesPhrase(all[i], all[j]), `${b.id}: ${all[i]} | ${all[j]}`).toBe(false);
      }
      // whoever takes the bet and however it is introduced, the opening keeps its length
      for (const focus of CHAR_KEYS) {
        if (focus === b.other) continue;
        for (const category of ['last-place', 'win-streak', 'rivalry', 'food'] as const)
          for (let seed = 0; seed < 4; seed++) {
            const lines = threadOpening(b, focus, category, profiles, new StoryRng(seed));
            expect(lines.map((l) => l.speaker)).toEqual([b.other, focus, b.other, focus]);
          }
      }
    }
    for (const k of CHAR_KEYS) for (const l of [...ASKS[k], ...Object.values(BRIDGES[k]).flat()]) expect(l.length).toBeLessThan(45);
  });

  it('the opening is one exchange: opener, offer, "and if I lose?", penalty, deal; the question is about the bet', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const s = betScript(input, seed * 100);
      const th = activeThread(s)!;
      expect(s.lines.map((l) => l.speaker)).toEqual([s.focus, th.other, s.focus, th.other, s.focus]);
      expect(s.hook).toBe(th.bet.hook.split('{focus}').join(profiles[s.focus].name));
      expect(s.seconds).toBeGreaterThanOrEqual(STORY_MIN_SECONDS - 1.5);
      expect(s.seconds).toBeLessThanOrEqual(STORY_MAX_SECONDS);
    }
  });

  it('the ending pays the very bet of the opening, for a win and for a loss', () => {
    const s = betScript(input, 4);
    const th = activeThread(s)!;
    for (const won of [true, false]) {
      const w = won ? s.focus : CHAR_KEYS.find((k) => k !== s.focus)!;
      const e = generateEnding({ episode: 3, history: [], script: s, outcome: result(w), profiles, usage: { lines: {}, episodes: [] }, settings: DEFAULT_SMART_SETTINGS, seed: 4 });
      expect(e.reaction.map((l) => l.speaker)).toEqual([th.other, s.focus]);
      expect(e.reaction.map((l) => l.dialogueId)).toEqual([0, 1].map((i) => `thread.${th.bet.id}.${won ? 'won' : 'lost'}.${i}`));
    }
  });

  it('the one the opener names is the one who answers', () => {
    expect(addressed('Joye, can I borrow your trophy?', 'carlos', profiles)).toBe('joye');
    expect(addressed('Nobody can stop me.', 'carlos', profiles)).toBeNull();
    // the voices' own first lines name nobody, so whoever is picked can answer
    for (const k of CHAR_KEYS)
      for (const [section, list] of Object.entries(VOICES[k]))
        if (section.endsWith('.say') || section.startsWith('open.')) for (const l of list) expect(addressed(l, k, profiles), l).toBeNull();
  });

  it('an edited offer ends the thread everywhere; another line of the bet swaps the whole bet', () => {
    const s = betScript(input, 6);
    const old = s.thread!.id;
    const edited = { ...s, lines: s.lines.map((l, i) => (i === 1 ? makeLine(3, 2, l.speaker, 'Something else.', l.emotion, '') : l)) };
    expect(threadSpec(edited)).toBeUndefined();
    const e = generateEnding({
      episode: 3,
      history: [],
      script: edited,
      outcome: result(s.focus),
      profiles,
      usage: { lines: {}, episodes: [] },
      settings: DEFAULT_SMART_SETTINGS,
      seed: 4,
    });
    expect(e.reaction.some((l) => l.dialogueId.startsWith('thread.'))).toBe(false);
    const r = regenerateLine(s, 3, input(6), 1);
    expect(r.thread!.id).not.toBe(old);
    expect(r.lines[0]).toEqual(s.lines[0]);
    for (const l of r.lines.slice(1)) expect(l.dialogueId.startsWith(`thread.${r.thread!.id}.`)).toBe(true);
    expect(activeThread(r)).not.toBeNull();
    expect(r.hook).not.toBe(s.hook);
  });

  it('a bet does not come back within the cooldown', () => {
    const cool = DEFAULT_SMART_SETTINGS.dialogueCooldown;
    const bet = BETS.find((b) => b.other === 'carlos')!;
    const usage = { lines: { [`thread.${bet.id}.offer`]: { count: 1, last: 10 } }, episodes: [] };
    for (let i = 0; i < 30; i++) expect(pickBet('rex', ['carlos'], 10 + cool, usage, cool, new StoryRng(i))!.id).not.toBe(bet.id);
    const later = Array.from({ length: 60 }, (_, i) => pickBet('rex', ['carlos'], 11 + cool, usage, cool, new StoryRng(i))!.id);
    expect(later).toContain(bet.id);
  });

  it('no dead air: the reply comes at once, and the ending scenes share the time by their lines', () => {
    const lines = [
      { speaker: 0, text: 'Last place? There must be a mistake.' },
      { speaker: 1, text: 'Cheer up! I have an offer.' },
    ];
    const fast = timeScene(lines, 0.15, undefined, true);
    expect(fast[1].t0 - fast[0].t1).toBeLessThanOrEqual(0.15);
    expect(sceneSeconds(fast, true) - fast[1].t1).toBeLessThanOrEqual(0.2);
    // the script's estimate is the scene's real length
    expect(
      scriptSeconds(
        [
          { speaker: 'rex', text: lines[0].text },
          { speaker: 'carlos', text: lines[1].text },
        ],
        '',
      ),
    ).toBeCloseTo(sceneSeconds(fast, true), 1);
    const line = (text: string) => ({ speaker: 0, text, mood: 'happy' as const, action: 'none' as const });
    const end = (reaction: string[]) =>
      endingPhases({ victory: [line('Never in doubt.')], reaction: reaction.map(line), cliffhanger: { text: 'Can Rex make it two in a row?', speaker: 0, mood: 'smug' } });
    const [a, b] = end(['Okay, okay! One week of tacos, coming up.', 'First order: ten. With everything.']);
    expect(b - a).toBeGreaterThan(0.38);
    const one = end(['The skills hate me.']);
    expect(one[1] - one[0]).toBeLessThan(b - a);
    expect(1 - b).toBeGreaterThan(0.25);
  });
});

// ---- the character voices ---------------------------------------------------------------------------------------------

describe('character voices', () => {
  const profiles = defaultProfiles();
  const input = (seed: number, over: Partial<StoryInput> = {}): StoryInput => ({
    episode: 1,
    history: [],
    profiles,
    usage: { lines: {}, episodes: [] },
    settings: DEFAULT_SMART_SETTINGS,
    cliffhanger: null,
    date: '2026-12-23',
    seed,
    ...over,
  });

  it('every character has 300 different lines, in every section, and race lines fit a bubble', () => {
    for (const k of CHAR_KEYS) {
      const all = Object.values(VOICES[k]).flat();
      expect(all.length, k).toBeGreaterThanOrEqual(300);
      expect(new Set(all).size).toBe(all.length);
      expect(Object.keys(VOICES[k]).sort()).toEqual(voiceSections(k).sort());
      for (const [section, list] of Object.entries(VOICES[k])) {
        expect(list.length, `${k} ${section}`).toBeGreaterThan(1);
        for (const l of list) {
          expect(plain(l), l).not.toMatch(/^\[/);
          if (section.startsWith('race.') || section.endsWith('.run')) expect(plain(l).replace('{name}', 'Carlos').length, l).toBeLessThanOrEqual(RACE_MAX);
          else expect(plain(l).length, l).toBeLessThanOrEqual(80);
        }
      }
    }
    const lines = CHAR_KEYS.flatMap((k) => Object.values(VOICES[k]).flat());
    expect(new Set(lines).size).toBe(lines.length);
  });

  it('an argument stays on its topic from the opening through the race to the ending', () => {
    let topics = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const s = generateStory(input(seed));
      const tp = activeTopic(s);
      if (!tp) continue;
      topics++;
      const slots = s.lines.map((l) => l.dialogueId.split('.').slice(1, 3).join('.'));
      expect(slots.slice(0, 3)).toEqual(['say', 'reply', 'push'].map((b) => `${tp.topic}.${b}`));
      expect(s.lines[1].speaker).toBe(tp.other);
      expect(s.seconds).toBeLessThanOrEqual(STORY_MAX_SECONDS);
      // the roast is aimed at whoever just talked
      if (s.lines[4]) expect(slots[4]).toBe(`roast.${s.lines[3].speaker}`);
      const run = threadSpec(s)!;
      const f = CHAR_KEYS[run.focus];
      expect(VOICES[f][`${tp.topic}.run`].map(plain)).toContain(run.ahead[0].text);
      const w = seed % 2 ? tp.focus : CHAR_KEYS.find((k) => k !== tp.focus && k !== tp.other)!;
      const order = [w, ...CHAR_KEYS.filter((k) => k !== w)];
      const outcome = {
        participants: [...CHAR_KEYS],
        finishOrder: order,
        firstFinisher: w,
        winners: [w],
        powerRanking: order.map((who, i) => ({ who, power: 900 - i * 200, rank: i + 1 })),
        legendary: {},
        events: [],
      } as unknown as RaceOutcome;
      const e = generateEnding({ episode: 1, history: [], script: s, outcome, profiles, usage: { lines: {}, episodes: [] }, settings: DEFAULT_SMART_SETTINGS, seed });
      const loser = w === tp.focus ? tp.other : tp.focus;
      expect(e.victory[0].dialogueId.startsWith(`v.${tp.topic}.won.${w}`)).toBe(true);
      expect(e.reaction.map((l) => l.dialogueId.split('.').slice(1, 3).join('.'))).toEqual([`${tp.topic}.lost`, `roast.${loser}`]);
    }
    expect(topics).toBeGreaterThan(20);
  });

  it('never mentions a relative or a pet that is switched off', () => {
    const off = defaultProfiles();
    for (const k of CHAR_KEYS) {
      off[k].pets.forEach((p) => (p.enabled = false));
      [...off[k].family, ...off[k].friends].forEach((r) => (r.enabled = false));
    }
    for (let seed = 1; seed <= 80; seed++)
      for (const l of generateStory(input(seed, { profiles: off })).lines) expect(l.text).not.toMatch(/\bmy (dog|cat|sister|brother|grandma|mom|cousin)\b|Abuela|Rocky|\{/i);
  });
});
