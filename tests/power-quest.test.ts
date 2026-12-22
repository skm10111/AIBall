import { describe, expect, it } from 'vitest';
import { calculate, effectFor, mvpSkill, potential, RARITIES, skill, SKILLS } from '../src/simulations/power-quest/skills';
import { createSimulation } from '../src/simulations/registry';
import { defaultTemplateSettings } from '../src/settings/defaults';
import { cinemaPreset } from '../src/engine/presentation/profiles';
import { planPresentation } from '../src/engine/presentation/plan';
import type { PowerQuestSimulation } from '../src/simulations/power-quest/simulation';
import type { AspectRatio } from '../src/types/settings';
import { CAST, type CharKey } from '../src/simulations/power-quest/characters';
import { DialogueManager, bookConversation, chatterConversation, type PlannedConversation } from '../src/simulations/power-quest/dialogue';
import { ACTOR_LINES, BLOCK_LINES, CHATTER, CONVERSATIONS, PRIORITY, VICTIM_LINES } from '../src/simulations/power-quest/dialogue-data';
import { BOOKS, type BookId } from '../src/simulations/power-quest/books';
import { parseScene, sceneSeconds, SCENE_MAX_SECONDS } from '../src/simulations/power-quest/scene';

describe('power quest skills', () => {
  it('has 110 distinct skills in five rarities with valid combo / conflict partners', () => {
    expect(SKILLS.length).toBe(110);
    expect(new Set(SKILLS.map((s) => s.id)).size).toBe(110);
    expect(new Set(SKILLS.map((s) => s.name)).size).toBe(110);
    const count = (r: string) => SKILLS.filter((s) => s.rarity === r).length;
    expect(RARITIES.map(count)).toEqual([33, 26, 22, 20, 9]);
    for (const s of SKILLS) {
      if (s.combo) expect(() => skill(s.combo!.with)).not.toThrow();
      if (s.conflict) expect(() => skill(s.conflict!.with)).not.toThrow();
    }
  });

  it('applies skills in collection order, with combos, conflicts and the Harmony Charm ward', () => {
    // 50 +20 = 70; ×1.5 = 105; Phoenix Rebirth after Flame Spirit: ×4 = 420
    const a = calculate(['ember-spark', 'flame-spirit', 'phoenix-rebirth'], 50);
    expect(a.steps.map((s) => s.after)).toEqual([70, 105, 420]);
    expect(a.steps[2].activation).toBe('combo');
    // the order matters: Phoenix first is a plain ×2
    expect(calculate(['phoenix-rebirth', 'flame-spirit'], 50).steps[0].activation).toBe('normal');
    // conflict: Frozen Heart held → Phoenix Rebirth ×0.75
    const c = calculate(['frozen-heart', 'phoenix-rebirth'], 50);
    expect(c.steps[1].activation).toBe('conflict');
    expect(c.final).toBe(Math.round(Math.round(50 * 1.4) * 0.75));
    // ward: Harmony Charm blocks the conflict
    const w = calculate(['harmony-charm', 'frozen-heart', 'phoenix-rebirth'], 50);
    expect(w.steps[2].activation).toBe('warded');
    expect(w.final).toBe(Math.round(Math.round((50 + 8) * 1.4) * 2));
    // percentages and subtraction; power never goes negative
    expect(calculate(['thunder-clap'], 100).final).toBe(125);
    expect(calculate(['undertow', 'undertow'], 10).final).toBe(0);
  });

  it('previews only combinations that are possible with what is held', () => {
    expect(potential(skill('phoenix-rebirth'), new Set(['flame-spirit']))?.kind).toBe('combo');
    expect(potential(skill('phoenix-rebirth'), new Set(['frozen-heart']))?.kind).toBe('conflict');
    expect(potential(skill('phoenix-rebirth'), new Set(['ember-spark']))).toBeNull();
    expect(effectFor(skill('phoenix-rebirth'), new Set()).activation).toBe('normal');
  });

  it('picks the MVP by recalculating without each skill; a common skill can be MVP', () => {
    // Static Charge enables the Thunder God combo (×3.5 instead of ×2)
    const ids = ['static-charge', 'fire-fist', 'thunder-god'];
    const m = mvpSkill(ids, 50)!;
    const actual = calculate(ids, 50).final;
    for (let i = 0; i < ids.length; i++) {
      const without = calculate(
        ids.filter((_, j) => j !== i),
        50,
      ).final;
      expect(m.contribution).toBeGreaterThanOrEqual(actual - without);
    }
    // Thunder God (×3.5 through its combo with Static Charge) adds the most here
    expect(m.skill.id).toBe('thunder-god');
    expect(m.activation).toBe('combo');
    expect(m.partner?.id).toBe('static-charge');
    expect(m.immediate).toBe(calculate(ids, 50).steps[2].after - calculate(ids, 50).steps[2].before);
    // a common skill is MVP when it matters most: Harmony Charm blocks Void Emperor's ×0.6 curse
    const wardIds = ['harmony-charm', 'holy-light', 'void-emperor'];
    const ward = mvpSkill(wardIds, 50)!;
    expect(ward.skill.id).toBe('harmony-charm');
    expect(ward.skill.rarity).toBe('common');
    expect(ward.prevents.map((s) => s.id)).toEqual(['void-emperor']);
    expect(ward.contribution).toBe(calculate(wardIds, 50).final - calculate(wardIds.slice(1), 50).final);
    // nothing positive → no MVP
    expect(mvpSkill(['undertow'], 10)).toBeNull();
    expect(mvpSkill([], 50)).toBeNull();
  });
});

function run(seed: number, aspect: AspectRatio, duration: number) {
  const st = defaultTemplateSettings('power-quest');
  st.params = { ...st.params, seed };
  st.cinema = cinemaPreset('cinematic');
  st.overlay.countdown = true;
  const sim = createSimulation('power-quest', st, aspect, duration) as unknown as { inner: PowerQuestSimulation; advanceToStep(n: number): void; result(): unknown };
  sim.advanceToStep(Math.round(duration * 240));
  return { sim, inner: sim.inner, st };
}

describe('power quest episodes', () => {
  it.each([
    [11, '9:16' as AspectRatio, 125],
    [12, '16:9' as AspectRatio, 125],
  ])('seed %i %s %is: real collections, a correct ceremony, champion by power and an MVP', (seed, aspect, duration) => {
    const { inner } = run(seed, aspect, duration);
    expect(inner.forcedArrivals).toBe(0);
    for (const h of inner.heroes) {
      // books can move a skill (Theft) or add one (Twins)
      expect(h.inv.length, h.comp.name).toBeGreaterThanOrEqual(3);
      expect(h.inv.length, h.comp.name).toBeLessThanOrEqual(11);
      // one skill per fork at most
      expect(h.forks.size).toBeLessThanOrEqual(inner.forks.length);
    }
    // the ceremony recalculates exactly what was collected, in collection order
    // (plus the first-finish bonus, applied last, for the first ball into the arena)
    const first = [...inner.heroes.keys()].sort((a, b) => inner.heroes[a].arrived - inner.heroes[b].arrived)[0];
    expect(inner.firstFinish).toBe(first);
    for (const c of inner.calc) {
      const h = inner.heroes[c.ci];
      const ids = [...h.inv.map((q) => q.id), ...(c.ci === first ? ['first-finish'] : [])];
      expect(c.steps.map((s) => s.skill.id)).toEqual(ids);
      expect(c.final).toBe(calculate(ids, inner.p.startPower).final);
      if (c.ci === first) expect(c.steps[c.steps.length - 1].after - c.steps[c.steps.length - 1].before).toBe(100);
    }
    const best = Math.max(...inner.calc.map((c) => c.final));
    for (const ci of inner.champion) expect(inner.calc.find((c) => c.ci === ci)!.final).toBe(best);
    const champIds = inner.powerIds(inner.champion[0]);
    expect(inner.mvp?.skill.id ?? null).toBe(mvpSkill(champIds, inner.p.startPower)?.skill.id ?? null);
    // reveal timing stays readable: simple ≥ 0.8 s, important ≥ 1.5 s
    expect(inner.revealScale).toBeGreaterThanOrEqual(0.88);
    expect(inner.result()?.winner).toBeTruthy();
    // the result is declared as the champion is revealed (no dead time before the result banner)
    expect(Math.abs((inner.result() as { finishTime: number }).finishTime - inner.ceremonyEnd)).toBeLessThan(0.05);
  });

  it('places 3–5 different magic books, never at the last fork; books never enter the calculation', () => {
    for (const seed of [11, 12, 21]) {
      const { inner } = run(seed, '9:16', 125);
      const ids = inner.bookSpots.map((b) => b.book.id);
      expect(ids.length).toBeGreaterThanOrEqual(3);
      expect(ids.length).toBeLessThanOrEqual(5);
      expect(new Set(ids).size).toBe(ids.length);
      for (const b of inner.bookSpots) expect(b.fork).toBeLessThan(inner.forks.length - 1);
      // a book is taken once: the first ball reads it, it is gone for the balls behind on the same lane
      const read = inner.bookLog.map((e) => e.book);
      expect(new Set(read).size).toBe(read.length);
      for (const b of inner.bookSpots) if (b.takenBy >= 0) expect(inner.bookLog.find((e) => e.book === b.book.id)?.hero).toBe(b.takenBy);
      // no Twins copy outlives the course, and only skills (and the first-finish bonus) are calculated
      expect(inner.clones.length).toBe(0);
      for (const c of inner.calc) for (const st of c.steps) expect(st.skill.id).not.toMatch(/^book/);
    }
  });

  it('varies the course; places Free Fall / theme orbs mid-stretch; keeps dialogs rare', () => {
    const flavours = new Set<string>();
    for (const seed of [11, 12, 21, 40]) {
      const { inner } = run(seed, '9:16', 125);
      flavours.add(inner.flavour);
      expect(inner.specials.filter((q) => q.kind === 'freefall').length).toBeLessThanOrEqual(1);
      const themes = inner.specials.filter((q) => q.kind === 'theme').length;
      expect(themes).toBeGreaterThanOrEqual(1);
      expect(themes).toBeLessThanOrEqual(2);
      // between two forks, never on the course before the first fork or in the final stretch
      for (const q of inner.specials) {
        expect(q.y).toBeGreaterThan(inner.forks[0].bottomY);
        expect(q.y).toBeLessThan(inner.forks[inner.forks.length - 1].topY);
      }
      // a free fall never leaves a ball stuck or skipping the arena
      expect(inner.forcedArrivals).toBe(0);
      // chatter: rare (at most 9 plus the finish, which may come any time), at least 3.5 s apart, one line per character and situation
      const chat = inner.chatter.filter((c) => c.kind !== 'first');
      expect(chat.length).toBeLessThanOrEqual(9);
      for (let i = 1; i < chat.length; i++) expect(chat[i].t - chat[i - 1].t).toBeGreaterThanOrEqual(3.5);
      const keys = inner.chatter.map((d) => `${d.kind}|${d.hero}`);
      expect(new Set(keys).size).toBe(keys.length);
      // one line on screen at a time, every line from the dialogue content, only racing characters speak
      expectNoOverlap(inner.talk.lines);
      const racing = new Set(inner.cast.map((c) => c.key));
      for (const l of inner.talk.lines) {
        expect(racing.has(l.who)).toBe(true);
        expect(ALL_TEXT.has(l.text), l.text).toBe(true);
      }
    }
    expect(flavours.size).toBeGreaterThanOrEqual(2);
  });

  it('is deterministic', () => {
    const ra = run(21, '9:16', 125).inner;
    const rb = run(21, '9:16', 125).inner;
    expect(ra.collections()).toEqual(rb.collections());
    expect(ra.bookLog).toEqual(rb.bookLog);
    expect(ra.talk.lines).toEqual(rb.talk.lines);
    expect(ra.bookTalk).toEqual(rb.bookTalk);
    expect([ra.freeFallAt, ra.themeIdx]).toEqual([rb.freeFallAt, rb.themeIdx]);
  });

  it('exports close to the requested 2–3 minute length', () => {
    for (const [seed, d] of [
      [31, 125],
      [32, 150],
    ] as const) {
      const st = defaultTemplateSettings('power-quest');
      st.params = { ...st.params, seed, skillTarget: d >= 150 ? 7 : 6 };
      st.cinema = cinemaPreset('cinematic');
      st.overlay.countdown = true;
      const { plan } = planPresentation({ template: 'power-quest', settings: st, aspect: '9:16', duration: d });
      expect(plan.finalDuration, `seed ${seed}`).toBeGreaterThan(d - 3);
      expect(plan.finalDuration, `seed ${seed}`).toBeLessThanOrEqual(d + 0.01);
    }
  });

  it('races the cast: Rex (USA), Carlos (Mexico), Robin (Germany), Joye (Italy), 4 balls by default', () => {
    const { inner } = run(11, '9:16', 125);
    expect(inner.heroes.map((h) => h.comp.name)).toEqual(['Rex', 'Carlos', 'Robin', 'Joye']);
    expect(inner.cast.map((c) => c.country)).toEqual(['usa', 'mexico', 'germany', 'italy']);
    // characters talk during the race (book conversations and chatter)
    expect(inner.talk.lines.length).toBeGreaterThanOrEqual(3);
  });

  it('gives every book read the right conversation: the right victim, no reaction when shielded, nothing when nothing happened', () => {
    let books = 0;
    for (const seed of [11, 12, 21, 40, 55]) {
      const { inner } = run(seed, '9:16', 125);
      expect(inner.bookTalk.length).toBe(inner.bookLog.length);
      for (const e of inner.bookTalk) {
        books++;
        if (e.outcome === 'nothing') expect(e.conv).toBeNull();
        if (!e.accepted) continue;
        const said = inner.talk.lines.filter((l) => l.conv === e.conv && l.start >= e.t - 1e-9 && l.start <= e.t + 1.5 + 12);
        expect(said.length, e.conv!).toBeGreaterThan(0);
        // the reader opens the conversation (unless it was outranked mid-way, it is said in full order)
        expect(said[0].who).toBe(e.actor);
        const victimText = e.book === 'theft' || e.book === 'doom' || e.book === 'swap' ? Object.values(VICTIM_LINES[e.book]).flat() : [];
        if (e.outcome === 'blocked') {
          // nobody complains about an effect they never got
          for (const l of said) expect(victimText.includes(l.text)).toBe(false);
          expect(said.some((l) => e.blockedBy.includes(l.who))).toBe(true);
        }
        if (e.outcome === 'done' && e.target) {
          // targeted books: only the reader and the actual victim talk
          for (const l of said) expect([e.actor, e.target]).toContain(l.who);
        }
      }
    }
    expect(books).toBeGreaterThan(5);
  });

  it('never lets a ball crawl or sit still on the track for long (outside Doom / Time)', () => {
    for (const seed of [40, 55, 71, 114]) {
      const st = defaultTemplateSettings('power-quest');
      st.params = { ...st.params, seed };
      st.cinema = cinemaPreset('cinematic');
      st.overlay.countdown = true;
      const sim = createSimulation('power-quest', st, '9:16', 125) as unknown as { inner: PowerQuestSimulation; advanceToStep(n: number): void };
      const inner = sim.inner;
      const priv = inner as unknown as { flights: Map<unknown, unknown>; ghosts: Set<unknown>; started: boolean };
      const since = inner.heroes.map(() => -1);
      let longest = 0;
      for (let s = 0; s <= 125 * 240; s += 12) {
        sim.advanceToStep(s);
        const t = inner.time;
        if (!priv.started || inner.ceremonyStart >= 0) continue;
        inner.heroes.forEach((h, i) => {
          const b = h.body;
          const exempt = h.arrived >= 0 || h.doomUntil > t || h.slowUntil > t || priv.flights.has(b) || priv.ghosts.has(b);
          if (!exempt && Math.hypot(b.vx, b.vy) < 90) {
            if (since[i] < 0) since[i] = t;
            longest = Math.max(longest, t - since[i]);
          } else since[i] = -1;
        });
      }
      expect(longest, `seed ${seed}`).toBeLessThan(2.5);
      // the time the course no longer takes goes to the results, not lost from the video
      expect(inner.endSim - (inner.ceremonyEnd + inner.celebSeconds), `seed ${seed}`).toBeLessThan(2);
      expect(inner.forcedArrivals).toBe(0);
    }
  });

  it('talking never changes the race: same paths, books and results with the dialogue switched off', () => {
    const on = run(21, '9:16', 125).inner;
    const proto = DialogueManager.prototype as unknown as { submit: (...a: unknown[]) => boolean };
    const submit = proto.submit;
    proto.submit = () => false;
    try {
      const off = run(21, '9:16', 125).inner;
      expect(off.talk.lines.length).toBe(0);
      expect(off.bookLog).toEqual(on.bookLog);
      expect(off.collections()).toEqual(on.collections());
      expect(off.heroes.map((h) => [h.arrived, Math.round(h.body.x * 1000), Math.round(h.body.y * 1000)])).toEqual(
        on.heroes.map((h) => [h.arrived, Math.round(h.body.x * 1000), Math.round(h.body.y * 1000)]),
      );
    } finally {
      proto.submit = submit;
    }
  });
});

describe('power quest pre-race scene', () => {
  const twenty = Array.from(
    { length: 20 },
    (_, i) => [`Rex: Trophy is mine, round ${i}.`, `Robin: Statistically unlikely, Rex.`, `Carlos: I take bets, cash or tacos.`, `Joye: Wait, is the race today?`][i % 4],
  ).join('\n');

  it('fits a full 20-line script in a 150 s video, fewer lines at 125 s, and the race keeps enough course', () => {
    const at = (d: number) => {
      const st = defaultTemplateSettings('power-quest');
      st.params = { ...st.params, seed: 11, sceneLocation: 'office', sceneLines: twenty };
      st.cinema = cinemaPreset('cinematic');
      st.overlay.countdown = true;
      return (createSimulation('power-quest', st, '9:16', d) as unknown as { inner: PowerQuestSimulation }).inner;
    };
    const long = at(150);
    expect(long.prelude!.lines.length).toBe(20);
    const short = at(125);
    expect(short.prelude!.lines.length).toBeLessThan(20);
    expect(short.prelude!.lines.length).toBeGreaterThanOrEqual(8);
    for (const inner of [long, short]) {
      // at least 4 forks, at least 12 s of course per fork
      expect(inner.forkCount).toBeGreaterThanOrEqual(4);
      expect(inner.forks.length).toBe(inner.forkCount);
      expect(inner.gameplayEnd).toBeGreaterThanOrEqual(inner.forkCount * 12 - 0.5);
    }
    // without a script the course keeps the skills that were set
    const st = defaultTemplateSettings('power-quest');
    st.params = { ...st.params, seed: 11 };
    expect((createSimulation('power-quest', st, '9:16', 125) as unknown as { inner: PowerQuestSimulation }).inner.forkCount).toBe(6);
  });

  const script = [
    'Rex: You are all going down.',
    'Carlos: After this race, tacos!',
    'Note: The race starts in 1 minute',
    'Joye: Ciao, bella.',
    'Mario: not in this race',
    '',
    'Green: Hi everyone!!',
  ].join('\n');

  it('parses speakers by name or colour, keeps notes, skips unknown names', () => {
    const lines = parseScene(script, CAST);
    expect(lines.map((l) => l.speaker)).toEqual([0, 1, -1, 3, 2]);
    expect(lines[2].text).toBe('The race starts in 1 minute');
    for (let i = 1; i < lines.length; i++) expect(lines[i].t0).toBeGreaterThan(lines[i - 1].t1);
    // Joye is not in a 3-ball race: her line is left out
    expect(parseScene(script, CAST.slice(0, 3)).map((l) => l.speaker)).toEqual([0, 1, -1, 2]);
    // never longer than the cap (or the time the race allows), at most 20 lines
    const long = Array.from({ length: 30 }, (_, i) => `Rex: line number ${i} that is fairly long to type out`).join('\n');
    expect(sceneSeconds(parseScene(long, CAST))).toBeLessThanOrEqual(SCENE_MAX_SECONDS);
    expect(parseScene(long, CAST).length).toBeLessThanOrEqual(20);
    expect(sceneSeconds(parseScene(long, CAST, 25))).toBeLessThanOrEqual(25);
    const short = Array.from({ length: 30 }, (_, i) => `Rex: Line ${i}.`).join('\n');
    expect(parseScene(short, CAST).length).toBe(20);
    expect(parseScene('', CAST)).toEqual([]);
  });

  it('plays before the countdown, with typing sounds only in the scene, inside the requested length', () => {
    const st = defaultTemplateSettings('power-quest');
    st.params = { ...st.params, seed: 11, sceneLocation: 'office', sceneLines: script };
    st.cinema = cinemaPreset('cinematic');
    st.overlay.countdown = true;
    const sim = createSimulation('power-quest', st, '9:16', 125) as unknown as {
      inner: PowerQuestSimulation;
      preludeSteps: number;
      introSeconds: number;
      step(): void;
      stepIndex: number;
      drainSoundEvents(): Array<{ type: string; time: number }>;
    };
    const scene = sim.inner.prelude!;
    expect(scene).toBeTruthy();
    expect(sim.preludeSteps).toBe(Math.round(scene.seconds * 240));
    expect(sim.introSeconds).toBeGreaterThan(scene.seconds);
    const sounds: Array<{ type: string; time: number }> = [];
    while (sim.stepIndex < 30 * 240) {
      sim.step();
      sounds.push(...sim.drainSoundEvents());
    }
    const typing = sounds.filter((e) => e.type === 'type');
    expect(typing.length).toBeGreaterThan(20);
    for (const e of typing) expect(e.time).toBeLessThan(scene.seconds);
    // the whole video keeps its requested length: the scene comes out of the race
    const { plan } = planPresentation({ template: 'power-quest', settings: st, aspect: '9:16', duration: 125 });
    // (balls that reach the arena early can end an episode up to ~3 s short: the reveal only stretches so far)
    expect(plan.finalDuration).toBeGreaterThan(121.5);
    expect(plan.finalDuration).toBeLessThanOrEqual(125.01);
  });
});

// ---- dialogue system ------------------------------------------------------------------------------------------------
const KEYS: CharKey[] = ['rex', 'carlos', 'robin', 'joye'];
const ALL4 = new Set<CharKey>(KEYS);
const never = () => false;
const first = () => 0;
const ALL_TEXT = new Set<string>([
  ...CONVERSATIONS.flatMap((c) => c.lines.map((l) => l.text)),
  ...Object.values(ACTOR_LINES).flatMap((m) => Object.values(m).flat()),
  ...Object.values(VICTIM_LINES).flatMap((m) => Object.values(m).flat()),
  ...Object.values(BLOCK_LINES).flat(),
  ...Object.values(CHATTER).flatMap((m) => Object.values(m).flat()),
]);

function expectNoOverlap(lines: Array<{ start: number; end: number }>): void {
  for (let i = 1; i < lines.length; i++) expect(lines[i].start).toBeGreaterThanOrEqual(lines[i - 1].end - 1e-9);
}

const conv = (id: string, priority: number, n = 2): PlannedConversation => ({
  id,
  priority,
  lines: Array.from({ length: n }, (_, i) => ({ who: KEYS[i % 4], text: `${id} ${i}`, mood: 'normal' as const, dur: 2.5 })),
});

describe('power quest book dialogue: selection', () => {
  const SOLO: BookId[] = ['twins', 'wings', 'valhalla', 'fortune', 'haste', 'time', 'chaos'];

  it.each(SOLO)('%s: each reader gets their own supplied conversation, word for word', (book) => {
    for (const actor of KEYS) {
      const p = bookConversation({ book, actor, outcome: 'done' }, ALL4, never, first)!;
      const src = CONVERSATIONS.find((c) => c.trigger === 'book' && c.book === book && c.actor === actor)!;
      expect(p.id).toBe(src.id);
      expect(p.lines.map((l) => [l.who, l.text])).toEqual(src.lines.map((l) => [l.who, l.text]));
      expect(p.lines[0].who).toBe(actor);
      for (const l of p.lines) expect(l.dur).toBeGreaterThanOrEqual(2);
    }
  });

  it.each(['theft', 'doom', 'swap'] as BookId[])('%s: exact attacker → victim pairs first, otherwise the reader plus the real victim', (book) => {
    for (const actor of KEYS)
      for (const target of KEYS) {
        if (actor === target) continue;
        const p = bookConversation({ book, actor, target, outcome: 'done' }, ALL4, never, first)!;
        const exact = CONVERSATIONS.find((c) => c.trigger === 'book' && c.book === book && c.actor === actor && c.target === target);
        if (exact) {
          expect(p.id).toBe(exact.id);
          expect(p.lines.map((l) => l.text)).toEqual(exact.lines.map((l) => l.text));
        } else {
          expect(p.lines.map((l) => l.who)).toEqual([actor, target]);
          expect(ACTOR_LINES[book][actor]).toContain(p.lines[0].text);
          expect(VICTIM_LINES[book as 'theft' | 'doom' | 'swap'][target]).toContain(p.lines[1].text);
          expect(p.lines[1].mood).toBe('angry');
        }
        // only the reader and the victim speak, never a third ball
        for (const l of p.lines) expect([actor, target]).toContain(l.who);
        expect(p.priority).toBe(PRIORITY.attack);
      }
    // no victim known: nothing is said rather than guessing one
    expect(bookConversation({ book, actor: 'rex', outcome: 'done' }, ALL4, never, first)).toBeNull();
  });

  it('includes the supplied exact pairs', () => {
    const ids = (b: BookId) => CONVERSATIONS.filter((c) => c.book === b && c.target).map((c) => `${c.actor}>${c.target}`);
    expect(ids('theft')).toEqual(['rex>carlos', 'carlos>rex', 'robin>joye', 'joye>robin']);
    expect(ids('doom')).toEqual(['rex>robin', 'carlos>rex', 'robin>joye', 'joye>rex']);
    expect(ids('swap')).toEqual(['rex>carlos', 'carlos>rex', 'robin>joye', 'joye>rex']);
  });

  it.each(['theft', 'doom', 'swap', 'time', 'chaos'] as BookId[])('%s blocked by Valhalla: the shield holder reacts, no victim line', (book) => {
    const victims = book === 'theft' || book === 'doom' || book === 'swap' ? Object.values(VICTIM_LINES[book]).flat() : [];
    for (const actor of KEYS)
      for (const holder of KEYS) {
        if (actor === holder) continue;
        const target = victims.length ? holder : undefined;
        const p = bookConversation({ book, actor, target, outcome: 'blocked', blockedBy: [holder] }, ALL4, never, first)!;
        expect(p.lines[0].who).toBe(actor);
        for (const l of p.lines) expect(victims).not.toContain(l.text);
        if (actor === 'rex' && holder === 'joye') {
          expect(p.id).toBe('blocked-rex-joye');
          expect(p.lines.map((l) => l.text)).toEqual(["What?! That should've worked!", 'You have to believe in yourself, buddy.', 'Stop helping me emotionally!']);
        } else {
          expect(p.lines.map((l) => l.who)).toEqual([actor, holder]);
          expect(BLOCK_LINES[holder]).toContain(p.lines[1].text);
        }
      }
  });

  it('Swap with nobody ahead is the speed boost, with its own lines', () => {
    for (const actor of KEYS) {
      const p = bookConversation({ book: 'swap', actor, outcome: 'boost' }, ALL4, never, first)!;
      expect(p.id).toBe(`swap-boost-${actor}`);
      expect(p.lines[0].who).toBe(actor);
      for (const l of p.lines) expect(Object.values(VICTIM_LINES.swap).flat()).not.toContain(l.text);
    }
  });

  it('says nothing for a book with no effect', () => {
    for (const b of BOOKS) expect(bookConversation({ book: b.id, actor: 'rex', target: 'joye', outcome: 'nothing' }, ALL4, never, first)).toBeNull();
  });

  it('only uses characters that are in the race', () => {
    const three = new Set<CharKey>(['rex', 'carlos', 'robin']);
    for (const b of BOOKS)
      for (const actor of three) {
        for (const outcome of ['done', 'boost'] as const) {
          const target = b.id === 'theft' || b.id === 'doom' || b.id === 'swap' ? ([...three].find((k) => k !== actor) as CharKey) : undefined;
          const p = bookConversation({ book: b.id, actor, target, outcome }, three, never, first);
          for (const l of p?.lines ?? []) expect(three.has(l.who)).toBe(true);
        }
      }
    // Robin's Twins conversation needs Joye: without her Robin speaks alone
    expect(bookConversation({ book: 'twins', actor: 'robin', outcome: 'done' }, three, never, first)!.lines.map((l) => l.who)).toEqual(['robin']);
    // a shielded ball is not in the reader's conversation for a book that hits everyone
    const chaos = bookConversation({ book: 'chaos', actor: 'carlos', outcome: 'done', blockedBy: ['rex'] }, ALL4, never, first)!;
    expect(chaos.lines.map((l) => l.who)).toEqual(['carlos', 'rex']);
    expect(BLOCK_LINES.rex).toContain(chaos.lines[1].text);
  });

  it('does not repeat a recent conversation: it falls back to a variation, then to silence', () => {
    const used = new Set<string>();
    const recent = (id: string) => used.has(id);
    const ev = { book: 'theft' as BookId, actor: 'rex' as CharKey, target: 'carlos' as CharKey, outcome: 'done' as const };
    const a = bookConversation(ev, ALL4, recent, first)!;
    used.add(a.id);
    const b = bookConversation(ev, ALL4, recent, first)!;
    expect(b.id).not.toBe(a.id);
    used.add(b.id);
    expect(bookConversation(ev, ALL4, recent, first)).toBeNull();
  });

  it('has race chatter for every character and situation, and nothing hard-coded in the race', () => {
    for (const k of KEYS) for (const [kind, list] of Object.entries(CHATTER[k])) expect(list.length, `${k} ${kind}`).toBeGreaterThan(0);
    expect(chatterConversation('joye', 'first', first)!.priority).toBe(PRIORITY.finish);
    expect(chatterConversation('rex', 'go', first)!.priority).toBe(PRIORITY.chatter);
    expect(chatterConversation('rex', 'behind', first)!.priority).toBe(PRIORITY.position);
  });
});

describe('power quest dialogue manager', () => {
  it('plays one conversation at a time, line after line', () => {
    const m = new DialogueManager();
    expect(m.submit(conv('a', PRIORITY.activation, 3), 10)).toBe(true);
    expect(m.lines.map((l) => l.start)).toEqual([10, 10 + 2.5 + m.cfg.lineGap, 10 + 2 * (2.5 + m.cfg.lineGap)]);
    expect(m.current(11)?.text).toBe('a 0');
    expect(m.current(13)?.text).toBe('a 1');
    // a chatter line (lower, no wait) is refused while it plays
    expect(m.submit(conv('c', PRIORITY.chatter, 1), 11, 0)).toBe(false);
    expectNoOverlap(m.lines);
  });

  it('lets a higher priority interrupt, queues an equal one briefly and drops it once outdated', () => {
    const m = new DialogueManager();
    m.submit(conv('book', PRIORITY.activation, 3), 0);
    // an attack interrupts: the current line ends now, the rest is dropped
    expect(m.submit(conv('attack', PRIORITY.attack, 2), 1)).toBe(true);
    expect(m.lines.filter((l) => l.conv === 'book').map((l) => l.end)).toEqual([1]);
    expect(m.current(1.5)?.conv).toBe('attack');
    // another book while the attack plays: queued up to 1.5 s, but the attack lasts longer, so it is outdated
    expect(m.submit(conv('late', PRIORITY.activation, 1), 2, 1.5)).toBe(true);
    for (let t = 2; t < 9; t += 1 / 240) m.update(t);
    expect(m.lines.some((l) => l.conv === 'late')).toBe(false);
    // a queued one that is still fresh starts as soon as the current one ends
    m.submit(conv('x', PRIORITY.activation, 1), 20);
    m.submit(conv('y', PRIORITY.activation, 1), 21.5, 1.5);
    for (let t = 21.5; t < 26; t += 1 / 240) m.update(t);
    const y = m.lines.find((l) => l.conv === 'y')!;
    expect(y.start).toBeGreaterThanOrEqual(22.5);
    expect(y.start).toBeLessThan(22.5 + 0.01);
    expectNoOverlap(m.lines);
  });

  it('the finish outranks everything; closing the race keeps finish-line dialogue only', () => {
    const m = new DialogueManager();
    m.submit(conv('attack', PRIORITY.attack, 3), 0);
    expect(m.submit(conv('first', PRIORITY.finish, 1), 1)).toBe(true);
    m.close(2);
    expect(m.current(2.5)?.conv).toBe('first');
    expect(m.submit(conv('after', PRIORITY.attack, 1), 5, 1)).toBe(false);
    expect(m.submitFinal(conv('final', PRIORITY.finish, 1), 6)).toBe(true);
    // a new race starts with a fresh manager: nothing from the old race carries over
    const fresh = new DialogueManager();
    expect(fresh.lines.length).toBe(0);
    expect(fresh.recent('attack')).toBe(false);
  });

  it('cuts the current conversation when the race ends (non-finish talk)', () => {
    const m = new DialogueManager();
    m.submit(conv('book', PRIORITY.activation, 3), 0);
    m.close(1);
    expect(m.current(1.5)).toBeNull();
    expect(m.lines.every((l) => l.end <= 1)).toBe(true);
  });
});
