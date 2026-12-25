/**
 * Smart Power Grid: a Power Quest race told as an episode. The physics, the course, the skills and the scores are
 * exactly Power Quest's (same seed, same result); only the presentation changes:
 *  - the opening is the episode's story (a character on screen from the first frame) ending on a hook card;
 *  - the final calculation runs for all four characters at once (see calc.ts);
 *  - the ending plays victory → emotional reaction → cliffhanger ("Next Episode").
 * The episode texts come from the params (`smart`) and are only drawn, never fed into the simulation.
 */
import { drawCharacter, type Mood } from '../power-quest/characters';
import { drawSkillIcon, withAlpha } from '../power-quest/icons';
import { PreRaceScene, timeScene, type SceneLocation } from '../power-quest/scene';
import { calculate, isFinishBonus, isImportant, SPRINT_FINISH_BONUS, SPRINT_FINISH_ID, RARITY_COLOR, RARITY_RANK, skill, type CalcStep } from '../power-quest/skills';
import { drawTrophy, fitText, GO_TIME, PowerQuestSimulation, type CalcPlan, type Cue, type Popup, type RaceTalkKind } from '../power-quest/simulation';
import type { PlannedConversation } from '../power-quest/dialogue';
import { raceExchange, raceSolo } from './exchanges';
import type { RenderAssets, SimConfig, SoundEvent } from '../../types/simulation';
import { FIXED_DT } from '../../engine/physics/world';
import { AWFUL_SECONDS, SFX } from '../../engine/audio/sfx';
import { BREAK_SECONDS } from '../../smart/engine/breakTiming';
import { petIn } from '../../smart/engine/sfx';
import { BreakInterlude } from './breakRoom';
import { effectOf, lineSounds, musicBars } from './lineSounds';
import { CameraDirector, type ShotCandidates } from './cameraDirector';
import { songOf } from '../../smart/library/pleas';
import { SONG_REPLIES } from '../../smart/library/roasts';
import type { Act } from '../../smart/library/acts';
import { HOOK_LEAD, HOOK_SECONDS, pickHook, type HookInput } from './hookDirector';
import { FAST_RATE, fastWindows, HEAD_FAST_RATE, LIGHT_RATE, HEAD_LIGHT_RATE, TAIL_FAST_RATE, TAIL_LIGHT_RATE, type Span } from './pace';
import { drawPile } from './props';
import { crackAt, DOGS_AT, drawAct, drawFlood, drawKaraoke, FINALE_AT, drawNowPlaying, OPEN_AT, FUSE, GUEST_WALK, isDance } from './acts';
import type { HookCandidate, PaceRequest, PresentState } from '../../types/presentation';
import type { SmartEpisodeSpec, SpecLine } from '../../smart/types';
import { arenaState, boardPlaces, gapLine, shareRanks, stepApplyAt, planSimultaneous, simultaneousBudget, type ArenaFighter, type ArenaState, type SimultaneousPlan } from './calc';

/** the opening starts at once: a character is on screen from the first frame */
const OPENING = 0.15;
/** the performance that pays the bet, before the end card's text joins it */
const ACT_SECONDS = 4.4;
/** a terrible song gets an answer after the punchline */
const DANCE_REPLY = 4.3;
/** …and without a dance the guest answers: it walks in a moment before */
const GUEST_REPLY = 3.1;
const DANCE_SECONDS = 6.3;
const GUEST_SECONDS = 6.2;
const QUIT_SECONDS = 7.3;
/** how long the bet is being paid before the end card (whoever wins: both payments get the same time) */
export function actSeconds(spec: Pick<SmartEpisodeSpec, 'bet' | 'sprint'>, act?: Act): number {
  if (!spec.sprint || !spec.bet) return ACT_SECONDS;
  // (whoever quits needs time to walk out before the end card)
  const one = (a: Act) => (a.quits ? QUIT_SECONDS : isDance(a) || a.reply ? DANCE_SECONDS : a.guest ? GUEST_SECONDS : ACT_SECONDS);
  return act ? one(act) : Math.max(one(spec.bet.acts.won), one(spec.bet.acts.lost));
}
/** when the punchline comes, and the answer to it (0 = none), in seconds of the performance */
export function jokeTimes(sprint: boolean | undefined, act: Act): { punch: number; reply: number } {
  if (!sprint) return { punch: PUNCH_AT, reply: 0 };
  // (its last line needs a moment longer before the microphone comes in)
  if (act.lyrics) return { punch: PUNCH_AT, reply: DANCE_REPLY + 0.15 };
  if (isDance(act) || act.reply) return { punch: PUNCH_AT, reply: DANCE_REPLY };
  // (the invention goes off first)
  return act.guest ? { punch: 0.8, reply: GUEST_REPLY } : { punch: PUNCH_AT, reply: 0 };
}
/** the opening clip of the sprint: the bet, the punishment and a complaint about it */
const SPRINT_OPENING = 4;
/** when its punchline comes */
const PUNCH_AT = 2.5;
/** reading time of an ending line: typing is instant, so only the words count */
const readSeconds = (text: string): number => 0.85 + text.length * 0.034;

/**
 * When the reaction and the cliffhanger start, as shares of the ending: every scene gets the time its lines need,
 * so no line is cut and nobody stands around in silence after a short one.
 */
export function endingPhases(spec: Pick<SmartEpisodeSpec, 'victory' | 'reaction' | 'cliffhanger' | 'bet' | 'sprint' | 'pure'> | null | undefined): [number, number] {
  if (!spec) return [0.31, 0.64];
  // (the pure race only celebrates)
  if (spec.pure) return [1, 1];
  // (the sprint has shown its winner on the finish line)
  const v = spec.sprint ? 0.02 : 0.3 + Math.max(spec.bet ? 1.6 : 1.9, readSeconds(spec.victory[0]?.text ?? ''));
  // …and goes straight to the payment: nobody stands around talking
  const r = spec.sprint ? 0 : spec.reaction.slice(0, 2).reduce((a, l) => a + readSeconds(l.text), 0);
  // a bet is paid on stage first, then the performance goes on behind the end card
  const c = spec.bet ? actSeconds(spec) + (spec.sprint ? 2.7 : 4.2) : Math.max(2.7, 0.8 + readSeconds(spec.cliffhanger.text));
  const sum = v + r + c;
  return [v / sum, (v + r) / sum];
}
export { musicBars } from './lineSounds';

/** as few rows as possible, and no lonely word on the last one */
function balanced(ctx: CanvasRenderingContext2D, words: string[], width: number): string[] {
  let best = wrap(ctx, words, width);
  const n = best.length;
  for (let w = width; n > 1 && w > width * 0.4; w -= 20) {
    const rows = wrap(ctx, words, w);
    if (rows.length > n || rows.some((r) => ctx.measureText(r).width > width)) break;
    best = rows;
  }
  return best;
}

/** runs `draw` with every text call muted (labels, names, numbers) */
function withoutText(ctx: CanvasRenderingContext2D, draw: () => void): void {
  const c = ctx as unknown as Record<string, unknown>;
  const none = () => undefined;
  c.fillText = none;
  c.strokeText = none;
  try {
    draw();
  } finally {
    // back to the prototype's methods
    delete c.fillText;
    delete c.strokeText;
  }
}

/** the break comes once the leader is this far down the course; from the second value on only a conversation delays it */
const BREAK_WAY = 0.36;
const BREAK_WAY_LATEST = 0.62;
/** a conversation is only cut in two if it is still going on here */
const BREAK_WAY_FORCED = 0.8;
/** seconds of peace before it: a joke, a theft or a big pickup is finished first */
const BREAK_CALM = 1.8;
/** the rules on screen after GO (seconds) */
const RULES_SECONDS = 1.8;
/** they wait until "GO!" is gone */
const RULES_AT = GO_TIME + 0.4;
/** the live power on the board is hidden from here on, so the calculation decides */
const HIDE_POWER_WAY = 0.88;
/** seconds between two crowd laughs on the track */
const LAUGH_GAP = 9;
/** the pure race: seconds from GO to the planned end of the course */
const PURE_COURSE = 38;
/** …skill stops on it */
const PURE_FORKS = 5;
/** …and its camera: this long wide, then this long on the leader (a big moment always comes first) */
const PURE_WIDE = 2.4;
const PURE_LEADER = 2.2;
const NO_SHOT: ShotCandidates = { talker: -1, talkerFar: false, event: -1, eventWeight: 0, visible: () => false };
const LOCATIONS: Array<Exclude<SceneLocation, 'none'>> = ['starting-line', 'waiting-room', 'office'];

/** the scene with the line sounds of the script (cheer, sting, boing, chime) */
class EpisodeScene extends PreRaceScene {
  constructor(
    location: Exclude<SceneLocation, 'none'>,
    lines: ReturnType<typeof timeScene>,
    cast: PowerQuestSimulation['cast'],
    W: number,
    H: number,
    spec: SmartEpisodeSpec,
    private readonly extra: SpecLine[],
  ) {
    super(location, '', lines, cast, W, H, {
      caption: false,
      fadeIn: false,
      hook: spec.hook.text ? { text: spec.hook.text, speaker: spec.hook.speaker, mood: spec.hook.mood } : null,
      scale: 1.15,
      listeners: true,
      fast: true,
    });
  }

  sounds(): SoundEvent[] {
    // the text appears almost at once: a few soft keystrokes per line instead of one per letter
    const out = super.sounds().filter((e) => e.type !== 'type');
    out.push(...lineSounds(this.lines, this.extra));
    out.push(...musicBars(0, 0, this.seconds));
    return out.sort((a, b) => a.time - b.time);
  }
}

export class SmartPowerGridSimulation extends PowerQuestSimulation {
  sim: SimultaneousPlan | null = null;

  /** texts the race exchanges have used this race, so no exchange line repeats */
  private exchangeUsed = new Set<string>();

  /** the race camera: close-ups on speakers and big moments (drawing only) */
  director: CameraDirector | null = null;

  /** the break in the middle of the race (played by the countdown wrapper while this race is frozen) */
  interlude: BreakInterlude | null = null;
  /** under the countdown: the same bet between the viewer and a friend */
  pickCta?: string;
  /** no countdown: the opening clip runs straight into the race */
  bareIntro = false;

  /** the race when the black hole came: track order (leader first) and the power so far */
  breakState: { t: number; order: number[]; power: number[] } | null = null;

  constructor(config: SimConfig<'power-quest'>) {
    super(config);
    this.overtakeTalk = true;
    this.talk.muted = this.pure;
    // the box about a combo that might happen hides the race and explains nothing in time
    if (this.quick) {
      this.showPreviews = false;
      // the rule stays clear of the balls, so the first joke does not have to wait for it
      this.goTalkAt = RULES_AT + 0.6;
      this.plainTrack = true;
      this.bareIntro = !!this.p.smart?.sprint;
      if (this.p.smart?.bet) this.pickCta = `${this.p.smart.bet.dare}!`;
    }
    const lines = this.p.smart?.breakRoom;
    if (lines)
      this.interlude = new BreakInterlude(
        this.cast,
        lines,
        this.width,
        this.height,
        {
          ready: () => this.breakReady(),
          begin: () => this.beginBreak(),
          drawRace: (ctx, assets) => this.drawWorld(ctx, assets),
        },
        !!this.p.smart?.bet?.card,
      );
  }

  // ---- the break: this race only says when, everything else happens while it is frozen ---------------------------

  /** how far down the course ball i is (0–1) */
  private wayOf(i: number): number {
    return (this.heroes[i].body.y - this.startY) / Math.max(1, this.arenaY - this.startY);
  }

  private breakReady(): boolean {
    if (!this.started || this.ceremonyStart >= 0) return false;
    const way = Math.max(...this.heroes.map((_, i) => this.wayOf(i)));
    if (way < BREAK_WAY) return false;
    // whoever is talking finishes, nobody starts anything new
    this.talk.hold = true;
    if (way >= BREAK_WAY_FORCED) return true;
    if (way >= BREAK_WAY_LATEST) return !this.talk.busy(this.time);
    // not in the middle of a sentence, a flight or a free fall, and not right after something people still react to
    const t = this.time;
    if (this.bookLog.some((b) => t - b.t < BREAK_CALM) || this.popups.some((p) => p.big && t - p.t < BREAK_CALM) || this.chatter.some((c) => t - c.t < BREAK_CALM)) return false;
    return !this.talk.busy(this.time) && !this.flights.size && !this.ghosts.size && this.time >= this.freeFallUntil;
  }

  private beginBreak(): Array<{ x: number; y: number; r: number }> {
    this.talk.hold = false;
    const order = this.heroes.map((_, i) => i).sort((a, b) => this.heroes[b].body.y - this.heroes[a].body.y || a - b);
    this.breakState = { t: this.time, order, power: this.heroes.map((_, i) => calculate(this.powerIds(i), this.p.startPower).final) };
    // the break room says it for the two; on the track it only comes back if the race turns
    const bet = this.p.smart?.bet;
    if (bet?.card) {
      this.betSaid = order.indexOf(bet.focus) < order.indexOf(bet.other) ? 'ahead' : 'behind';
      this.betTold.add(this.betSaid);
    }
    const v = this.director?.view() ?? { z: 1, left: 0, top: 0 };
    return this.heroes.map((h, i) => {
      const p = this.screenPos(i);
      return { x: (p.x - v.left) * v.z, y: (p.y - v.top) * v.z, r: h.body.boundR * v.z };
    });
  }

  // ---- reactions to what is said on the track --------------------------------------------------------------------

  private heardLine: unknown = null;
  private laughAt = -1;
  private lastLaugh = -Infinity;
  /** the crowd laughs at a comeback, and a line about a dog or a cat is answered by one (sound only) */
  private reactToLines(t: number): void {
    const say = (variant: number, intensity: number) => this.events.push({ type: 'cue', time: t, intensity, variant });
    if (this.laughAt >= 0 && t >= this.laughAt) {
      this.laughAt = -1;
      if (this.ceremonyStart < 0 || t < this.ceremonyStart) say(SFX.laugh, 0.4);
    }
    const line = this.talk.current(t);
    if (line === this.heardLine) return;
    this.heardLine = line;
    if (!line) return;
    const pet = petIn(line.text);
    if (pet) say(SFX[pet], 0.55);
    // an exchange laughs once, after its very last line: that is where the punchline is
    const conv = this.talk.lines.filter((l) => l.conv === line.conv && Math.abs(l.start - line.start) < 20);
    if (conv.length > 1 && !line.conv.startsWith('bet-') && conv[conv.length - 1] === line && conv.some((l) => l.who !== line.who) && !pet && t - this.lastLaugh > LAUGH_GAP) {
      this.lastLaugh = t;
      this.laughAt = line.start + (line.end - line.start) * 0.6;
    }
  }

  // ---- pace: quiet stretches play faster (presentation only, read after the race is over) -----------------------

  private get quick(): boolean {
    return !!this.p.smart?.quickPace;
  }

  pacing(): PaceRequest | null {
    if (!this.quick || this.ceremonyStart < 0) return null;
    const around = (t: number, before: number, after: number): Span => [t - before, t + after];
    const keep: Span[] = [around(GO_TIME, 1, 1)];
    for (const b of this.bookLog) keep.push(around(b.t, 0.6, 2));
    for (const s of this.specials) if (s.used >= 0) keep.push(around(s.used, 0.6, s.kind === 'freefall' ? 3.5 : 1.5));
    // (once somebody is home, the others only have to arrive)
    const decided = this.firstFinish >= 0 ? this.heroes[this.firstFinish].arrived : Infinity;
    for (const p of this.popups) if (p.big && p.t < decided) keep.push(around(p.t, 0.5, 1.4));
    if (this.firstFinish >= 0) keep.push(around(this.heroes[this.firstFinish].arrived, 1.8, 1.5));
    if (this.breakState) keep.push(around(this.breakState.t, 0.6, 0.9));
    if (this.pure) {
      // the race plays at its real speed; only the wait for the last balls after the finish is shorter
      const done = this.ceremonyStart - 0.4;
      const from = this.firstFinish >= 0 ? this.heroes[this.firstFinish].arrived + 1.5 : done;
      return {
        fast: fastWindows({ from, to: done, keep, light: [] }, LIGHT_RATE, FAST_RATE),
        headlinesFrom: RULES_AT + RULES_SECONDS,
        headlinesTo: this.ceremonyStart - 1.4,
        trackHeadlines: false,
      };
    }
    const hook = this.hookMoment();
    if (hook && !this.sprint) keep.push(around(hook.t, hook.lead + 0.5, hook.seconds + 0.5));
    const light: Span[] = this.talk.lines.map((l): Span => [l.start - 0.1, l.end + 0.1]);
    for (const p of this.popups) light.push(around(p.t, 0.4, 0.8));
    const end = this.ceremonyStart - 0.4;
    const first = Math.min(end, ...this.popups.map((p) => p.t - 0.4), ...this.bookLog.map((b) => b.t - 0.6));
    const home = this.firstFinish >= 0 ? Math.min(end, this.heroes[this.firstFinish].arrived + 1.5) : end;
    return {
      fast: [
        ...fastWindows({ from: GO_TIME, to: first, keep, light }, HEAD_LIGHT_RATE, HEAD_FAST_RATE),
        ...fastWindows({ from: first, to: home, keep, light }),
        ...fastWindows({ from: home, to: end, keep, light }, TAIL_LIGHT_RATE, TAIL_FAST_RATE),
        // the last metre of the sprint is what everybody came for
        ...(this.sprint && this.firstFinish >= 0
          ? [
              {
                s0: this.heroes[this.firstFinish].arrived - 0.32,
                s1: this.heroes[this.firstFinish].arrived + 0.05,
                rate: 0.35,
                rampIn: 0.25,
                rampOut: 0.25,
                reason: 'template' as const,
              },
            ]
          : []),
      ],
      headlinesFrom: RULES_AT + RULES_SECONDS,
      headlinesTo: this.ceremonyStart - 1.4,
      trackHeadlines: false,
      // a headline stays for a while: it may not run into a line either
      mute: this.talk.lines.map((l): Span => [l.start - 1.6, l.end]),
    };
  }

  /** a second ball collects for the same character: that can decide the race, so it gets the headline to itself */
  entEvent(e: Parameters<PowerQuestSimulation['entEvent']>[0]): void {
    // names of zones and worlds explain nothing to a viewer and cover what does
    if (this.quick && /^say:(\w+ ZONE|NEW WORLD|.* GETS )/.test(e.label ?? '')) return;
    const b = this.quick && e.label?.startsWith('say:') ? this.bookLog[this.bookLog.length - 1] : undefined;
    if (b && b.book === 'twins' && b.outcome === 'done' && b.t === this.time && e.comps?.[0] === b.hero)
      super.entEvent({ ...e, importance: 9, label: `say:DOUBLE ${this.heroes[b.hero].comp.name.toUpperCase()}!|both collect powers for ${this.heroes[b.hero].comp.name}` });
    else super.entEvent(e);
  }

  // ---- one message at a time -------------------------------------------------------------------------------------

  /** a full card only for the newest pickup and only while nobody talks; otherwise a small chip beside the ball */
  protected popupStyle(pu: Popup, t: number): 'card' | 'chip' | 'none' {
    if (!this.quick) return 'card';
    // four balls in one bunch: only the two latest pickups are still news
    if (this.popups.filter((p) => p !== pu && t >= p.t && (p.t > pu.t || (p.t === pu.t && p.hero < pu.hero))).length >= 2) return 'none';
    const newer = this.popups.some((p) => p !== pu && t >= p.t && (p.t > pu.t || (p.t === pu.t && p.hero < pu.hero)));
    const read = this.bookLog.some((b) => t >= b.t && t - b.t < 1.8);
    return newer || read || this.talk.current(t) || t < RULES_AT + RULES_SECONDS ? 'chip' : 'card';
  }

  /** pickup cards stay inside the picture, also in a close-up */
  protected popupSpan(): [number, number] {
    const v = this.director?.view();
    if (!this.quick || !v) return super.popupSpan();
    const left = v.left + this.camX - this.width / 2;
    return [left + 12, left + this.width / v.z - 12];
  }

  protected drawScreenPanels(ctx: CanvasRenderingContext2D, t: number): void {
    super.drawScreenPanels(ctx, t);
    // (the sprint says it with a finish line)
    if (this.quick && !this.sprint) this.drawRules(ctx, t - RULES_AT);
  }

  /** what decides the race, in three words, right after GO */
  private drawRules(ctx: CanvasRenderingContext2D, age: number): void {
    if (age < 0 || age > RULES_SECONDS) return;
    const w = 820;
    const h = 116;
    const x = this.width / 2;
    // low in the picture: the balls start at the top
    const y = this.height * (this.landscape ? 0.86 : 0.62);
    const k = easeOutBack(Math.min(1, age / 0.3));
    ctx.save();
    ctx.globalAlpha = Math.min(1, age / 0.12, (RULES_SECONDS - age) / 0.25);
    ctx.translate(x, y);
    ctx.scale(k, k);
    ctx.fillStyle = 'rgba(10,6,24,0.92)';
    ctx.strokeStyle = '#ffd84d';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(-w / 2, -h / 2, w, h, 28);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 62px Arial, sans-serif';
    ctx.fillStyle = '#ffd84d';
    fitText(ctx, 'MOST POWER WINS!', 0, -14, w - 60);
    const sub = 'not the fastest';
    ctx.font = 'bold 32px Arial, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(sub, 0, 34);
    ctx.restore();
  }

  /** the leader has passed the point from which the board keeps the power secret (stays so) */
  private powerHidden = false;

  // ---- hook director: the race's best moment opens the video (read after the race is over) --------------------

  hookInput(): HookInput {
    return {
      names: this.heroes.map((h) => h.comp.name),
      colors: this.heroes.map((h) => h.comp.color),
      goTime: GO_TIME,
      books: this.bookLog.map((b) => ({ ...b })),
      freefalls: this.specials.filter((s) => s.kind === 'freefall' && s.used >= 0).map((s) => ({ hero: s.by, t: s.used })),
      moments: this.pure
        ? this.leadLog.map((l) => ({ kind: 'overtake', ...l }))
        : this.chatter.filter((c) => c.kind === 'overtake' || c.kind === 'close').map((c) => ({ kind: c.kind, hero: c.hero, t: c.t })),
      lines: this.talk.lines.map((l) => ({ start: l.start, end: l.end })),
      ...(this.breakState ? { breakAt: this.breakState.t } : {}),
      ...(this.p.smart?.bet ? { star: this.p.smart.bet.focus } : {}),
      legendary: this.popups
        .filter((p) => p.skill.rarity === 'legendary' || p.skill.rarity === 'mythical')
        .map((p) => ({ hero: p.hero, t: p.t, rarity: p.skill.rarity, name: p.skill.name })),
      firstFinish: this.firstFinish >= 0 && this.heroes[this.firstFinish]?.arrived >= 0 ? { hero: this.firstFinish, t: this.heroes[this.firstFinish].arrived } : null,
    };
  }

  /** the opening hook (the presentation places it in the video): only once the race is decided */
  hookMoment(): HookCandidate | null {
    if (this.ceremonyEnd < 0) return null;
    const m = pickHook(this.hookInput(), this.p.smart?.recentHooks ?? []);
    // the clip is the bet and its punishment: it never depends on what happened in the race
    if (this.sprint) {
      const hero = this.p.smart!.bet!.focus;
      return { t: GO_TIME + 3, lead: HOOK_LEAD, seconds: SPRINT_OPENING, kind: 'comedy', type: m?.type ?? 'bet', hero, caption: '', sub: '', color: this.cast[hero].color };
    }
    return m ? { t: m.t, lead: HOOK_LEAD, seconds: HOOK_SECONDS, kind: m.kind, type: m.type, hero: m.hero, caption: m.caption, sub: m.sub, color: m.color } : null;
  }

  // ---- camera director ------------------------------------------------------------------------------------------

  protected afterStep(): void {
    super.afterStep();
    const t = this.time;
    this.talkAboutBet(t);
    if (this.pure) this.watchLead(t);
    else this.countSwaps();
    this.reactToLines(t);
    if (!this.powerHidden && this.started && this.heroes.some((_, i) => this.wayOf(i) >= HIDE_POWER_WAY)) this.powerHidden = true;
    const d = (this.director ??= new CameraDirector(this.width, this.height));
    if (this.sprint) return this.frameDuel(FIXED_DT);
    // close-ups only while racing, and back to wide well before the arena takes over
    const active = this.started && t > 1.2 && (this.ceremonyStart < 0 || t < this.ceremonyStart - 0.7);
    d.step(t, FIXED_DT, active, active ? this.shotCandidates(t) : NO_SHOT, (i) => this.screenPos(i));
  }

  /** the episode's bet on the track: once after a third of the course, again near the end if the race has turned */
  private betSaid: 'ahead' | 'behind' | '' = '';
  private readonly betTold = new Set<string>();
  private whined = false;
  private talkAboutBet(t: number): void {
    const th = this.p.smart?.thread;
    if (!th || !this.started || this.ceremonyStart >= 0) return;
    // told only in the break room: before that nobody knows what they are talking about
    if (!this.sprint && (!this.p.smart!.opening.length || this.p.smart!.bet?.card) && !this.breakState) return;
    const f = this.heroes[th.focus];
    const o = this.heroes[th.other];
    // nobody talks about the bet once one of them is home
    if (!f || !o || f.arrived >= 0 || o.arrived >= 0 || this.talk.busy(t)) return;
    const way = (f.body.y - this.startY) / Math.max(1, this.arenaY - this.startY);
    // the sprint has one fight, right from the start, so nothing covers the finish
    if (this.sprint && this.betSaid) {
      // …but whoever is behind on the last stretch has one more thing to say
      if (this.whined || way < 0.5 || Math.max(f.body.y, o.body.y) > this.startY + (this.arenaY - this.startY) * 0.9) return;
      const speaker = f.body.y < o.body.y ? th.focus : th.other;
      const text = this.p.smart!.bet?.panic;
      if (!text) return;
      if (this.talk.submit({ id: 'whine', priority: 70, lines: [{ who: this.cast[speaker].key, text, mood: 'shock', dur: 1.5 }] }, t)) this.whined = true;
      return;
    }
    if (way < (this.betSaid ? 0.72 : this.sprint ? 0.02 : 0.33) || way > 0.95) return;
    // in front = the focus leads the other one on the track
    const now = f.body.y >= o.body.y ? 'ahead' : 'behind';
    // never the same words twice, however often the two swap places
    if (now === this.betSaid || this.betTold.has(now)) return;
    const roast = this.sprint ? this.p.smart!.bet?.roast : undefined;
    const lines = (roast ?? th[now]).map((l) => this.sayOnTrack(l));
    if (this.talk.submit({ id: `bet-${now}`, priority: 70, lines }, t)) {
      this.betSaid = now;
      this.betTold.add(now);
      this.emit('cue', 0.35, 6 + th.focus);
    }
  }

  private sayOnTrack(l: { speaker: number; text: string; mood: Mood }) {
    return { who: this.cast[l.speaker].key, text: l.text, mood: l.mood, dur: Math.max(1.7, readSeconds(l.text) + 0.3) };
  }

  /**
   * What is said on the track, as big faces under the board: the speaker large with the words beside them, the other
   * one small and listening. A character with a copy on the track appears twice.
   */
  private drawTalkPanel(ctx: CanvasRenderingContext2D, t: number): void {
    const d = this.talk.current(t);
    if (!d) return;
    const hi = this.cast.findIndex((c) => c.key === d.who);
    if (hi < 0) return;
    const conv = this.talk.lines.filter((l) => l.conv === d.conv && Math.abs(l.start - d.start) < 20);
    const with2 = conv.find((l) => l.who !== d.who);
    const li = with2 ? this.cast.findIndex((c) => c.key === with2.who) : -1;
    const twins = (i: number) => i >= 0 && d.conv.startsWith('twins') && this.clones.some((c) => c.owner === i && c.body.alive);
    // the panel comes in once per conversation; between its lines only the faces change
    const u = Math.min(1, (t - conv[0].start) / 0.18);
    const out = Math.min(1, (conv[conv.length - 1].end - t) / 0.15);
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(u, out));
    ctx.translate(0, (1 - u) * -40);
    // who speaks first stands on the left, whoever answers on the right
    this.drawFaces(
      ctx,
      t,
      {
        who: hi,
        to: li,
        text: d.text,
        mood: d.mood,
        age: t - d.start,
        dur: d.end - d.start,
        right: conv[0].who !== d.who,
        twins,
        deadpan: d.who === 'robin' && conv.some((l) => /didn't move/.test(l.text)),
      },
      this.sprint ? 262 : 478,
    );
    ctx.restore();
  }

  /** the panel itself: big speaker, words, small listener */
  private drawFaces(
    ctx: CanvasRenderingContext2D,
    t: number,
    l: { who: number; to: number; text: string; mood: Mood; age: number; dur: number; right: boolean; twins?: (i: number) => boolean; deadpan?: boolean },
    y: number,
  ): void {
    const { age, right, who: hi, to: li } = l;
    const x = 24;
    const w = this.width - 48;
    const hh = 216;
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.97)';
    ctx.strokeStyle = this.cast[hi].color;
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.roundRect(x, y, w, hh, 40);
    ctx.fill();
    ctx.stroke();
    const face = (i: number, side: number, speaking: boolean): number => {
      const two = !!l.twins?.(i);
      const r = (speaking ? 82 : 46) * (two ? 0.78 : 1);
      const n = two ? 2 : 1;
      const width = r * 2.1 * n;
      const bounce = speaking ? Math.abs(Math.sin(Math.min(1, age / 0.35) * Math.PI)) * 22 : 0;
      for (let k = 0; k < n; k++) {
        const cx = (side < 0 ? x + 22 : x + w - 22 - width) + r * (1.05 + k * 2.1);
        drawCharacter(ctx, this.cast[i], cx, y + hh - r - 20 - (k ? bounce * 0.4 : bounce), r, {
          body: true,
          t: t + k * 0.6,
          // (the joke is that this face does nothing)
          mood: speaking ? (l.deadpan ? 'normal' : l.mood) : listenerMood(l.mood),
          lookX: two ? (k ? -0.9 : 0.9) : -side * 0.8,
          talk: speaking && !l.deadpan && k === 0 && age < Math.min(1.5, l.dur - 0.25) ? 0.35 + 0.45 * Math.abs(Math.sin(t * 19)) : 0,
        });
      }
      return width + 34;
    };
    const mine = face(hi, right ? 1 : -1, true);
    const theirs = li >= 0 ? face(li, right ? -1 : 1, false) : 16;
    const tx0 = x + (right ? theirs : mine);
    const tw = w - mine - theirs;
    let fs = 60;
    const words = l.text.split(/\s+/);
    ctx.font = `900 ${fs}px Arial, sans-serif`;
    let rows = wrap(ctx, words, tw);
    while (fs > 34 && (rows.length > (fs > 46 ? 2 : 3) || rows.some((q) => ctx.measureText(q).width > tw))) {
      fs -= 3;
      ctx.font = `900 ${fs}px Arial, sans-serif`;
      rows = wrap(ctx, words, tw);
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#16122a';
    rows.forEach((row, i) => ctx.fillText(row, tx0 + tw / 2, y + hh / 2 + 4 + (i - (rows.length - 1) / 2) * fs * 1.14));
    ctx.restore();
  }

  protected drawDialogs(ctx: CanvasRenderingContext2D, t: number, view?: { z: number; left: number; top: number; font: number }): void {
    if (this.sprint && this.firstFinish >= 0) return;
    if (this.quick && !this.landscape && !this.cleanView) this.drawTalkPanel(ctx, t);
    else super.drawDialogs(ctx, t, view);
  }

  private screenPos(i: number): { x: number; y: number } {
    const b = this.heroes[i].body;
    return { x: b.x + this.width / 2 - this.camX, y: b.y + this.height / 2 - this.camY };
  }

  /** what the race offers the camera now: the speaker (and whether far ahead / behind) and the biggest recent event */
  private shotCandidates(t: number): ShotCandidates {
    const H = this.height;
    const line = this.talk.current(t);
    const talker = line ? this.cast.findIndex((c) => c.key === line.who) : -1;
    let talkerFar = false;
    if (talker >= 0) {
      const others = this.heroes.filter((_, i) => i !== talker).map((h) => h.body.y);
      const y = this.heroes[talker].body.y;
      // far ahead (down the course) or far behind the nearest other ball
      talkerFar = others.length > 0 && (y - Math.max(...others) > H * 0.3 || Math.min(...others) - y > H * 0.3);
    }
    let event = -1;
    let eventWeight = 0;
    const offer = (hero: number, w: number) => {
      if (hero >= 0 && w > eventWeight) {
        event = hero;
        eventWeight = w;
      }
    };
    // a real flight (Wings), not a short guided lane entry
    for (const [body, fl] of this.flights)
      if (fl.dur >= 1 && t >= fl.t0 && t < fl.t0 + fl.dur)
        offer(
          this.heroes.findIndex((h) => h.body === body),
          5,
        );
    for (const sp of this.specials) if (sp.used >= 0 && t - sp.used < 2) offer(sp.by, sp.kind === 'freefall' ? 4.5 : 2.5);
    for (let i = this.heroes.length - 1; i >= 0; i--) {
      const a = this.heroes[i].arrived;
      if (a >= 0 && t - a < 1.4 && this.firstFinish === i) offer(i, 4);
    }
    for (let k = this.popups.length - 1; k >= 0 && t - this.popups[k].t < 1.4; k--) if (this.popups[k].big) offer(this.popups[k].hero, 3.5);
    for (let k = this.bookLog.length - 1; k >= 0 && t - this.bookLog[k].t < 1.5; k--) offer(this.bookLog[k].hero, this.bookLog[k].outcome === 'nothing' ? 1.5 : 3);
    // somebody new in front
    const led = this.leadLog[this.leadLog.length - 1];
    if (led && t - led.t < 1.3) offer(led.hero, 2);
    const visible = (i: number) => {
      const h = this.heroes[i];
      if (!h || !h.body.alive || (h.arrived >= 0 && t - h.arrived > 1.4)) return false;
      const p = this.screenPos(i);
      return p.y > 90 && p.y < H - 90 && p.x > 0 && p.x < this.width;
    };
    return { talker, talkerFar, event, eventWeight, leader: this.leaderShot(t), visible };
  }

  /**
   * Positions for the presentation overlays (the leader ring, the finish line) through the director's zoom, so a
   * ring is drawn around the ball, never at the spot the ball would have without the close-up.
   */
  presentState(): PresentState | null {
    const st = super.presentState();
    const v = this.director?.view();
    if (!st || !v || v.z <= 1.001) return st;
    const X = (x: number) => (x - v.left) * v.z;
    const Y = (y: number) => (y - v.top) * v.z;
    return {
      ...st,
      finish: st.finish ? { x0: X(st.finish.x0), y0: Y(st.finish.y0), x1: X(st.finish.x1), y1: Y(st.finish.y1) } : undefined,
      competitors: st.competitors.map((c) => ({ ...c, x: X(c.x), y: Y(c.y), r: c.r * v.z })),
    };
  }

  /** the world through the director's zoom; the screen panels (board, arena, ending) are drawn unzoomed on top */
  drawWorld(ctx: CanvasRenderingContext2D, assets: RenderAssets): void {
    const v = this.director?.view() ?? { z: 1, left: 0, top: 0 };
    const t = this.time;
    this.deferPanels = true;
    ctx.save();
    ctx.scale(v.z, v.z);
    ctx.translate(-v.left, -v.top);
    if (this.cleanView) withoutText(ctx, () => super.drawWorld(ctx, assets));
    else super.drawWorld(ctx, assets);
    ctx.restore();
    this.deferPanels = false;
    if (this.cleanView) this.drawSpotlight(ctx, v);
    // the opening clip says one thing: the bet on its card, or what the characters say
    const silent = this.cleanView && !!this.p.smart?.bet?.card;
    if (!silent && (this.ceremonyStart < 0 || t < this.ceremonyStart)) this.drawDialogs(ctx, t, { ...v, font: this.cleanView ? 52 : v.z > 1.05 ? 36 : 30 });
    if (!this.cleanView) this.drawScreenPanels(ctx, t);
  }

  /**
   * The opening hook's shot: a tight close-up that follows one character, lit from above, with every text and
   * panel gone except what the characters say. Set on the hook clip's own copy of the race (drawing only).
   */
  setHookShot(hero: number): void {
    this.cleanView = true;
    this.director ??= new CameraDirector(this.width, this.height);
    this.director.follow = hero;
  }

  /** a beam from the top of the frame onto the followed character; everything else falls into the dark */
  private drawSpotlight(ctx: CanvasRenderingContext2D, v: { z: number; left: number; top: number }): void {
    const i = this.director?.follow ?? -1;
    if (i < 0) return;
    const p = this.screenPos(i);
    const x = (p.x - v.left) * v.z;
    const y = (p.y - v.top) * v.z;
    const W = this.width;
    const H = this.height;
    const R = this.r * v.z;
    ctx.save();
    const dark = ctx.createRadialGradient(x, y, R * 2.2, x, y, R * 11);
    dark.addColorStop(0, 'rgba(4,3,14,0)');
    dark.addColorStop(0.45, 'rgba(4,3,14,0.32)');
    dark.addColorStop(1, 'rgba(4,3,14,0.6)');
    ctx.fillStyle = dark;
    ctx.fillRect(0, 0, W, H);
    // the beam: narrow at the top, as wide as the pool of light at the character
    ctx.globalCompositeOperation = 'lighter';
    const top = W / 2 + (x - W / 2) * 0.6;
    const LAYERS = 14;
    for (let k = 1; k <= LAYERS; k++) {
      // many thin layers: a soft edge instead of a hard triangle, fading out below the character
      const w = k / LAYERS;
      const beam = ctx.createLinearGradient(0, 0, 0, y + R * 1.6);
      beam.addColorStop(0, 'rgba(255,240,205,0.035)');
      beam.addColorStop(0.75, 'rgba(255,240,205,0.022)');
      beam.addColorStop(1, 'rgba(255,240,205,0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(top - R * 0.8 * w, 0);
      ctx.lineTo(top + R * 0.8 * w, 0);
      ctx.lineTo(x + R * 3 * w, y + R * 1.6);
      ctx.lineTo(x - R * 3 * w, y + R * 1.6);
      ctx.closePath();
      ctx.fill();
    }
    const pool = ctx.createRadialGradient(x, y, 0, x, y, R * 3.6);
    pool.addColorStop(0, 'rgba(255,240,205,0.16)');
    pool.addColorStop(1, 'rgba(255,240,205,0)');
    ctx.fillStyle = pool;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  /**
   * The race board, made for a phone screen: one row per character in a fixed order, the live power as the
   * big number with its power rank (gold for the leader), and the track position as a separate, smaller tag so
   * crossing the line first is never confused with having the most power.
   */
  protected drawInventory(ctx: CanvasRenderingContext2D, t: number): void {
    if (this.sprint) return this.drawSprintBoard(ctx, t);
    const n = this.heroes.length;
    const land = this.landscape;
    const rowH = land ? 66 : 70;
    const w = land ? 560 : 1020;
    const x0 = land ? 24 : (this.width - w) / 2;
    const y0 = land ? 150 : 140;
    const icon = land ? 38 : 42;
    const power = this.heroes.map((_, i) => calculate(this.powerIds(i), this.p.startPower).final);
    const pRank = shareRanks(power);
    const order = this.heroes.map((h, i) => ({ i, y: h.body.y, home: h.arrived >= 0 ? h.arrived : Infinity }));
    // track position: balls already home by arrival time, the rest by how far down the course they are
    order.sort((a, b) => a.home - b.home || b.y - a.y);
    const track = new Array<number>(n);
    order.forEach((o, k) => (track[o.i] = k + 1));
    const mystery = !!this.p.mysteryPower && (!this.quick || this.powerHidden);
    ctx.fillStyle = 'rgba(8,6,20,0.7)';
    ctx.beginPath();
    ctx.roundRect(x0, y0 - 12, w, n * rowH + 44, 20);
    ctx.fill();
    ctx.textBaseline = 'middle';
    for (const [i, h] of this.heroes.entries()) {
      const y = y0 + i * rowH + rowH / 2;
      const lead = !mystery && pRank[i] === 1 && power.some((p, j) => j !== i && p < power[i]);
      if (lead) {
        ctx.fillStyle = 'rgba(255,216,77,0.16)';
        ctx.strokeStyle = 'rgba(255,216,77,0.75)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(x0 + 6, y - rowH / 2 + 3, w - 12, rowH - 6, 14);
        ctx.fill();
        ctx.stroke();
      }
      drawCharacter(ctx, this.cast[i], x0 + 36, y + 4, 19, { body: true, t });
      ctx.textAlign = 'left';
      ctx.fillStyle = h.comp.color;
      ctx.font = `bold ${land ? 26 : 30}px Arial, sans-serif`;
      fitText(ctx, h.comp.name, x0 + 64, y, land ? 100 : 118);
      const ix = x0 + (land ? 172 : 194);
      const room = w - (ix - x0) - (land ? 200 : 236);
      const gap = Math.min(icon + 4, room / Math.max(1, h.inv.length));
      h.inv.forEach((q, k) => {
        const age = t - q.t;
        const pop = age < 0.3 ? 1 + 0.4 * Math.sin((age / 0.3) * Math.PI) : 1;
        drawSkillIcon(ctx, skill(q.id), ix + k * gap + icon / 2, y, icon * pop);
      });
      // track position tag (small, neutral) and the power (big; rank-coloured)
      const tx = x0 + w - (land ? 150 : 176);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.beginPath();
      ctx.roundRect(tx - 34, y - 17, 68, 34, 10);
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.font = 'bold 20px Arial, sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.fillText(ordinal(track[i]), tx, y + 1);
      ctx.textAlign = 'right';
      ctx.font = `900 ${land ? 34 : 40}px Arial, sans-serif`;
      ctx.fillStyle = lead ? '#ffd84d' : '#ffffff';
      ctx.fillText(mystery ? '???' : String(power[i]), x0 + w - 18, y + 2);
    }
    // column captions under the board, so "1ST" on the track is read as position, not as power rank
    ctx.font = 'bold 17px Arial, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.textAlign = 'center';
    ctx.fillText('TRACK', x0 + w - (land ? 150 : 176), y0 + n * rowH + 18);
    ctx.textAlign = 'right';
    ctx.fillText(mystery && this.quick ? 'SECRET NOW' : 'POWER', x0 + w - 18, y0 + n * rowH + 18);
  }

  /** two-character reactions to real race events (overtake, legendary, curse, first finish, gaps) */
  protected raceExchange(kind: RaceTalkKind, hero: number, other: number, pick: (n: number) => number): PlannedConversation | null {
    const a = this.cast[hero];
    const b = this.cast[other];
    return a && b ? (raceExchange(kind, a, b, pick, this.exchangeUsed) ?? raceSolo(kind, a.key, pick, this.exchangeUsed)) : null;
  }

  get spec(): SmartEpisodeSpec {
    return this.p.smart!;
  }

  protected courseForks(): number {
    return this.pure ? PURE_FORKS : (this.p.smart?.forks ?? super.courseForks());
  }

  /** a short course starts with its first choice, not with an empty track */
  protected firstForkAt(): number {
    return this.sprint ? 2.5 : this.p.smart?.forks || this.pure ? 5.5 : super.firstForkAt();
  }

  // ---- the pure race: story mode is off -------------------------------------------------------------------------

  private get pure(): boolean {
    return !!this.p.smart?.pure;
  }
  /** every new leader on the track (a hair does not count) */
  readonly leadLog: Array<{ hero: number; t: number }> = [];
  private leader = -1;
  private watchLead(t: number): void {
    if (!this.started || this.firstFinish >= 0 || t < GO_TIME + 2) return;
    const best = this.heroes.reduce((a, h, i) => (h.body.y > this.heroes[a].body.y ? i : a), 0);
    if (best === this.leader) return;
    if (this.leader >= 0) {
      if (this.heroes[best].body.y - this.heroes[this.leader].body.y < this.r) return;
      this.leadLog.push({ hero: best, t });
      this.swaps++;
      this.lastSwapAt = t;
    }
    this.leader = best;
  }
  /** a quiet moment: the camera goes in on the leader and out again, so the picture never stands still */
  private leaderShot(t: number): number {
    const s = this.director?.shot;
    if (!this.pure || !s || this.leader < 0 || this.firstFinish >= 0) return -1;
    if (s.kind === 'leader') return t - s.since < PURE_LEADER ? s.hero : -1;
    return s.kind === 'wide' && t - s.since >= PURE_WIDE ? this.leader : -1;
  }

  // ---- the sprint: the race between a bet and its payoff, for somebody who is about to swipe ----------------------

  private get sprint(): boolean {
    return !!this.p.smart?.sprint;
  }
  protected finishBonus(): { id: string; value: number } {
    return this.sprint ? { id: SPRINT_FINISH_ID, value: SPRINT_FINISH_BONUS } : super.finishBonus();
  }
  protected plainRace(): boolean {
    return this.sprint;
  }
  protected firstHomeLabel(hi: number): string {
    // (the sprint's own banner says it, see drawSprintWinner)
    return this.sprint ? 'first-home' : super.firstHomeLabel(hi);
  }
  /** the race is about two of them: they are bigger than the others */
  protected faceScale(hero = -1): number {
    if (!this.sprint) return 1;
    const bet = this.p.smart!.bet;
    return hero < 0 || hero === bet?.focus || hero === bet?.other ? 1.22 : 0.98;
  }
  protected racerRadius(): number {
    return this.sprint ? 58 : super.racerRadius();
  }
  /** the bet is between two: nobody else can win it for them */
  protected racers(): readonly number[] | null {
    const bet = this.p.smart?.bet;
    return this.sprint && bet ? [bet.focus, bet.other] : null;
  }
  /** whoever is behind already sees it coming */
  protected moodNow(i: number, t: number): { mood?: Mood; talk: number } {
    const m = super.moodNow(i, t);
    const pair = this.racers();
    if (!pair?.includes(i) || m.mood || !this.started || t < GO_TIME + 1) return m;
    const rival = pair[0] === i ? pair[1] : pair[0];
    const front = this.firstFinish >= 0 ? this.firstFinish === i : this.heroes[i].body.y > this.heroes[rival].body.y;
    return { mood: front ? 'happy' : 'shock', talk: 0 };
  }
  /** how often the lead changed on the way (a hair does not count) */
  swaps = 0;
  lastSwapAt = 0;
  private ahead = 0;
  private countSwaps(): void {
    const pair = this.racers();
    if (!pair || !this.started || this.firstFinish >= 0) return;
    const d = this.heroes[pair[0]].body.y - this.heroes[pair[1]].body.y;
    if (Math.abs(d) < this.r * 0.4) return;
    if (this.ahead && Math.sign(d) !== this.ahead) {
      this.swaps++;
      this.lastSwapAt = this.time;
    }
    this.ahead = Math.sign(d);
  }
  /** as bright as the stage before and after it: one video, not three */
  protected drawBackdrop(ctx: CanvasRenderingContext2D): void {
    if (!this.sprint) return;
    const [W, H] = [this.width, this.height];
    const g = ctx.createLinearGradient(0, this.camY - H / 2, 0, this.camY + H / 2);
    g.addColorStop(0, '#2b2f96');
    g.addColorStop(0.55, '#5a2ea6');
    g.addColorStop(1, '#8a2f8f');
    ctx.fillStyle = g;
    ctx.fillRect(this.camX - W, this.camY - H, W * 2, H * 2);
  }
  /** the camera of the sprint: as close as it can get with both of them in the picture */
  private frameDuel(dt: number): void {
    const d = this.director!;
    const bet = this.p.smart!.bet;
    const racing = this.started && (this.ceremonyStart < 0 || this.time < this.ceremonyStart);
    const [a, b] = bet && racing ? [this.screenPos(bet.focus), this.screenPos(bet.other)] : [];
    let z = 1;
    let [x, y] = [this.width / 2, this.height / 2];
    if (a && b) {
      const seen = (p: { y: number }) => p.y > -60 && p.y < this.height + 60;
      // one of them far away: stay with whoever is on the screen
      // (whoever leads, if only one fits)
      const front = a.y > b.y ? a : b;
      const [p, q] = seen(a) && seen(b) ? [a, b] : [front, front];
      z = Math.max(1, Math.min(1.6, this.width / (Math.abs(p.x - q.x) + 460), (this.height * 0.55) / (Math.abs(p.y - q.y) + 420)));
      x = (p.x + q.x) / 2;
      // (the words are at the top of the picture)
      y = (p.y + q.y) / 2 - (this.height * 0.09) / z;
    }
    d.z += (z - d.z) * Math.min(1, dt * 2.6);
    const k = Math.min(1, dt * 6);
    d.fx += (x - d.fx) * k;
    d.fy += (y - d.fy) * k;
  }
  /** everybody arrives at the only gate together: two must fit through its mouth side by side */
  protected gateMouth(): number {
    return this.sprint ? 5 : super.gateMouth();
  }
  protected fixedCourse(): number {
    return this.sprint ? 9 : this.pure ? PURE_COURSE : super.fixedCourse();
  }
  protected stragglerLimit(): number {
    return this.sprint ? 14 : this.pure ? 10 : super.stragglerLimit();
  }
  protected chatAllowed(): boolean {
    return !this.sprint;
  }
  protected hasSpecials(): boolean {
    return !this.sprint;
  }
  protected homeAfter(): number {
    return this.sprint ? 0.9 : 0;
  }

  /** the complaints in the opening clip: as soon as the bet has been read */
  drawPlea(ctx: CanvasRenderingContext2D, t: number, seconds: number): void {
    const bet = this.p.smart?.bet;
    const i = t >= OPEN_AT[1] ? 1 : 0;
    const line = bet?.open?.[i];
    const age = t - OPEN_AT[i];
    if (!bet || !line || age < 0) return;
    ctx.save();
    ctx.globalAlpha = Math.min(1, age / 0.12, (seconds - t) / 0.15);
    this.drawFaces(ctx, t, { who: line.speaker, to: i ? bet.focus : bet.other, text: line.text, mood: line.mood, age, dur: seconds - OPEN_AT[i], right: !!i }, this.height * 0.8);
    ctx.restore();
  }

  /** the photo finish, in two lines nobody can miss */
  private drawSprintWinner(ctx: CanvasRenderingContext2D, t: number, bet: NonNullable<SmartEpisodeSpec['bet']>): void {
    const hi = this.firstFinish;
    const k = easeOutBack(Math.min(1, (t - this.heroes[hi].arrived) / 0.22));
    if (k <= 0) return;
    const [f, o] = [this.cast[bet.focus].name.toUpperCase(), this.cast[bet.other].name.toUpperCase()];
    ctx.save();
    ctx.translate(this.width / 2, this.height * 0.15);
    ctx.scale(k, k);
    ctx.rotate(-0.03);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(0,0,0,0.9)';
    ctx.lineWidth = 26;
    ctx.font = '900 168px Arial, sans-serif';
    ctx.fillStyle = this.cast[hi].color;
    fitStroked(ctx, `${this.cast[hi].name.toUpperCase()} WINS!`, 0, 0, this.width - 70);
    ctx.lineWidth = 16;
    ctx.font = '900 78px Arial, sans-serif';
    ctx.fillStyle = '#ffffff';
    fitStroked(ctx, `${hi === bet.focus ? o : f} LOST THE BET!`, 0, 136, this.width - 90);
    ctx.restore();
  }

  /** what is at stake, and nothing else: whoever made the bet, and what happens if they lose */
  private drawSprintBoard(ctx: CanvasRenderingContext2D, t: number): void {
    const bet = this.p.smart?.bet;
    if (!bet) return;
    if (this.firstFinish >= 0) return this.drawSprintWinner(ctx, t, bet);
    const W = this.width;
    const land = this.landscape;
    const h = 118;
    const w = land ? 900 : W - 48;
    const y0 = land ? 24 : 118;
    ctx.save();
    ctx.fillStyle = 'rgba(196,32,58,0.96)';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(W / 2 - w / 2, y0, w, h, 34);
    ctx.fill();
    ctx.stroke();
    // either of the two
    [bet.focus, bet.other].forEach((c, i) => drawCharacter(ctx, this.cast[c], W / 2 + (i ? 1 : -1) * (w / 2 - 78), y0 + h / 2 + 12, 46, { body: true, t, mood: 'shock' }));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 56px Arial, sans-serif';
    ctx.fillStyle = '#ffffff';
    fitText(ctx, `LOSER: ${bet.lose}`, W / 2, y0 + h / 2 + 3, w - 300);
    ctx.restore();
  }

  /** leaves room for slow motion, so the ending is never cut by the video length */
  protected timelineSeconds(): number {
    // (the sprint's course has its own length; the video only has to leave room for a slow one)
    if (this.sprint) return 26;
    return this.duration - (this.p.smart?.breakRoom ? BREAK_SECONDS : 0) - (this.cinema.slowMotion ? this.cinema.slowMaxSeconds + 0.6 : 0.6);
  }

  protected calcBudget(_n: number, k: number): number {
    return this.sprint ? 0.3 : simultaneousBudget(k);
  }

  protected makePrelude(W: number, H: number): PreRaceScene | null {
    const spec = this.p.smart;
    if (!spec || !spec.opening.length) return null;
    const lines = timeScene(
      spec.opening.map((l) => ({ speaker: l.speaker < this.cast.length ? l.speaker : -1, text: l.text, mood: l.mood, action: l.action })),
      OPENING,
      Math.max(4, this.sceneRoom - 2),
      true,
    );
    if (!lines.length) return null;
    return new EpisodeScene(LOCATIONS[Math.abs(spec.episode) % LOCATIONS.length], lines, this.cast, W, H, spec, spec.opening);
  }

  protected planCeremony(results: Array<{ ci: number; steps: CalcStep[]; final: number }>, at: number): number {
    const plan = planSimultaneous(results, at, this.endSim - this.celebSeconds - at, this.p.startPower, this.quick, this.sprint);
    this.sim = plan;
    this.calc = plan.plans;
    this.revealScale = plan.scale;
    this.fixedScale = 1;
    return plan.end;
  }

  protected scheduleCues(): void {
    const sim = this.sim!;
    const cues: Cue[] = [];
    cues.push({ t: this.ceremonyStart, fn: () => this.emit('cue', 0.7, 5) });
    let prevLeaders: number[] = [];
    sim.slotAt.forEach((t0, k) => {
      // one sound per slot: the most important step applied in it
      const steps = this.calc.map((c) => c.steps[k]).filter((s): s is CalcStep => !!s);
      const top = steps.reduce<CalcStep | null>(
        (a, s) => (!a || RARITY_RANK[s.skill.rarity] + (s.activation !== 'normal' ? 5 : 0) > RARITY_RANK[a.skill.rarity] + (a.activation !== 'normal' ? 5 : 0) ? s : a),
        null,
      );
      cues.push({
        t: t0 + 0.3 * Math.min(1, sim.slotDur[k]),
        fn: () => {
          if (!top) return;
          const rank = RARITY_RANK[top.skill.rarity];
          if (top.activation === 'combo') this.emit('chain', 0.9, 4);
          else if (top.activation === 'conflict') this.emit('break', 0.8, 2);
          else this.emit((['score', 'score', 'checkpoint', 'evolve', 'evolve'] as const)[rank], 0.5 + rank * 0.1, k + rank * 3);
          this.entEvent({
            type: 'milestone',
            comps: this.calc.map((c) => c.ci),
            intensity: steps.some(isImportant) ? 0.9 : 0.4,
            importance: steps.some(isImportant) ? 5 : 2,
            label: 'calc-slot',
          });
        },
      });
      const leaders = sim.leaders[k];
      const changed = k > 0 && leaders.length === 1 && !prevLeaders.includes(leaders[0]);
      prevLeaders = leaders;
      if (changed) cues.push({ t: t0 + sim.slotDur[k] * 0.6, fn: () => this.emit('cue', 0.6, 3) });
    });
    for (const c of this.calc) cues.push({ t: c.finalAt, fn: () => (this.heroes[c.ci].comp.score = c.final) });
    cues.push({ t: sim.revealAt, fn: () => this.emit('multiply', 0.9, 1) });
    // (the sprint cheered at the finish line; what comes now is a punishment)
    if (!this.sprint) cues.push({ t: this.ceremonyEnd, fn: () => this.emit('win', 1, 1) });
    // the ending's beats: reaction and cliffhanger
    const ce = this.celebSeconds;
    const phase = endingPhases(this.p.smart);
    if (!this.sprint && !this.pure) cues.push({ t: this.ceremonyEnd + ce * phase[0], fn: () => this.emit('press', 0.5, 2) });
    if (!this.pure) cues.push({ t: this.ceremonyEnd + ce * phase[1], fn: () => this.emit('cue', 0.9, 5) });
    // the crowd enjoys the performance
    if (this.p.smart?.bet) {
      const paid = this.champion.includes(this.p.smart.bet.focus) ? this.p.smart.bet.acts.won : this.p.smart.bet.acts.lost;
      const joke = jokeTimes(this.p.smart.sprint, paid);
      const at = this.ceremonyEnd + ce * phase[1];
      if (paid.kind === 'boom') cues.push({ t: at + FUSE, fn: () => this.emit('break', 1, 2) });
      const sound = (s: number, variant: number) => cues.push({ t: at + s, fn: () => this.events.push({ type: 'cue', time: this.time, intensity: 0.7, variant }) });
      if (paid.lyrics) sound(0, SFX.wail);
      if (paid.dogs) sound(DOGS_AT, SFX.dog);
      if (paid.lyrics || paid.kind === 'shout') sound(crackAt(paid), SFX.glass);
      if (joke.reply && paid.guest) {
        sound(joke.punch + 0.8, SFX.laugh);
        sound(joke.reply, SFX.hello);
        if (!paid.solo) sound(joke.reply - GUEST_WALK + FINALE_AT, SFX.release);
        sound(joke.reply - GUEST_WALK + FINALE_AT + 0.4, SFX.bigLaugh);
      } else sound((joke.reply || joke.punch) + 1, SFX.bigLaugh);
    }
    // the pile of the paid bet lands
    if (this.p.smart?.bet && !this.sprint)
      for (let k = 0; k < 7; k++)
        cues.push({
          t: this.ceremonyEnd + ce * phase[0] + 0.45 + k * 0.17,
          fn: () => this.events.push({ type: 'collision', time: this.time, intensity: 0.35 + 0.04 * k, variant: k }),
        });
    // the lines' own effects (a laughing crowd, a dog, a cat): pushed directly, never throttled
    const spec = this.p.smart;
    if (spec) {
      const effect = (sound: SpecLine['sound'], t0: number, t1: number) => {
        const e = effectOf(sound === 'cheer' ? '' : sound, t0, t1);
        if (e) cues.push({ t: e.time, fn: () => this.events.push({ ...e, time: this.time }) });
      };
      if (!spec.sprint) effect(spec.victory[0]?.sound, this.ceremonyEnd + 0.3, this.ceremonyEnd + ce * phase[0]);
      const shown = spec.sprint ? [] : spec.reaction.slice(0, 2);
      const sum = shown.reduce((a, l) => a + readSeconds(l.text), 0);
      let at = this.ceremonyEnd + ce * phase[0];
      for (const l of shown) {
        const dur = (ce * (phase[1] - phase[0]) * readSeconds(l.text)) / sum;
        effect(l.sound, at, at + dur);
        at += dur;
      }
    }
    // background music under the ending (pushed directly: music bars are never throttled and never block a cue)
    // …until a dance starts: that gets the worst song ever recorded
    const acts = this.p.smart?.bet?.acts;
    const act = acts && (this.champion.includes(this.p.smart!.bet!.focus) ? acts.won : acts.lost);
    const awful = !!act && isDance(act) && !act.lyrics;
    const danceAt = this.ceremonyEnd + ce * phase[1];
    if (awful)
      for (let at = danceAt; at < this.ceremonyEnd + ce - 0.6; at += AWFUL_SECONDS)
        cues.push({ t: at, fn: () => this.events.push({ type: 'cue', time: this.time, intensity: 0.7, variant: SFX.awfulSong }) });
    // (the pure race has its music from the first to the last second, see FrameSource)
    for (const bar of this.pure ? [] : musicBars(1, this.ceremonyEnd + 0.6, awful ? danceAt : this.ceremonyEnd + ce))
      cues.push({ t: bar.time, fn: () => this.events.push({ ...bar, time: this.time }) });
    cues.sort((a, b) => a.t - b.t);
    this.cues = cues;
    this.cueIdx = 0;
  }

  // ---- the arena: the final power showdown, all four calculating at once -----------------------------------------

  protected drawCeremony(ctx: CanvasRenderingContext2D, t: number): void {
    const sim = this.sim;
    if (!sim) return;
    const W = this.width;
    const H = this.height;
    const land = this.landscape;
    // the finish line said it all
    if (this.sprint) return;
    const st = arenaState(sim, t, this.p.startPower);
    const fade = Math.min(1, (t - this.ceremonyStart) / 0.35);
    this.drawArenaBackdrop(ctx, t, fade);
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // title + episode
    const titleY = land ? 56 : 120;
    ctx.font = `bold ${land ? 50 : 62}px Arial, sans-serif`;
    ctx.lineWidth = 8;
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.strokeText('FINAL POWER SHOWDOWN', W / 2, titleY);
    ctx.fillStyle = '#ffd84d';
    ctx.fillText('FINAL POWER SHOWDOWN', W / 2, titleY);
    // status: who leads now (or the official result)
    this.drawArenaStatus(ctx, t, st, W / 2, land ? 112 : 200);
    // the board: one card per fighter, standing in power order; a card slides to its new place when the ranking
    // changes (portrait: rows top to bottom; landscape: columns left to right)
    const n = st.fighters.length;
    const top = land ? 150 : 250;
    const bottom = H - (land ? 116 : 350);
    const gap = 14;
    const places = boardPlaces(sim, t, this.p.startPower);
    const maxAbs = Math.max(1, ...this.calc.map((c) => Math.abs(c.final)), ...st.fighters.map((f) => Math.abs(f.shown)));
    // the moving cards are drawn last, so a climbing card passes over the others
    const drawOrder = [...st.fighters].sort((a, b) => Math.abs(places.get(a.ci)!.moving) - Math.abs(places.get(b.ci)!.moving) || a.ci - b.ci);
    for (const f of drawOrder) {
      const p = places.get(f.ci)!;
      if (land) {
        const cw = (W - 40 - gap * (n - 1)) / n;
        this.drawFighter(ctx, t, f, st, 20 + p.place * (cw + gap), top, cw, bottom - top, maxAbs, p.moving);
      } else {
        const rh = (bottom - top - gap * (n - 1)) / n;
        this.drawFighter(ctx, t, f, st, 30, top + p.place * (rh + gap), W - 60, rh, maxAbs, p.moving);
      }
    }
    // the top two and the real gap between them
    this.drawGapBar(ctx, st, W / 2, H - (land ? 60 : 275), Math.min(W - 80, 900));
    ctx.restore();
  }

  /** one shared stage for the four: dark arena, a spotlight, light rays and a floor */
  private drawArenaBackdrop(ctx: CanvasRenderingContext2D, t: number, fade: number): void {
    const W = this.width;
    const H = this.height;
    ctx.save();
    ctx.globalAlpha = fade;
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#120a2e');
    bg.addColorStop(0.55, '#1c0f3f');
    bg.addColorStop(1, '#07040f');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    // slow light rays from the top centre
    ctx.translate(W / 2, -H * 0.05);
    for (let i = 0; i < 9; i++) {
      const a = Math.PI / 2 + (i - 4) * 0.2 + Math.sin(t * 0.6 + i) * 0.03;
      ctx.fillStyle = `rgba(255,216,77,${0.035 + 0.02 * Math.sin(t * 1.3 + i * 2)})`;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a - 0.05) * H * 1.3, Math.sin(a - 0.05) * H * 1.3);
      ctx.lineTo(Math.cos(a + 0.05) * H * 1.3, Math.sin(a + 0.05) * H * 1.3);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = fade;
    const spot = ctx.createRadialGradient(W / 2, H * 0.5, 20, W / 2, H * 0.5, Math.max(W, H) * 0.6);
    spot.addColorStop(0, 'rgba(120,80,255,0.22)');
    spot.addColorStop(1, 'rgba(120,80,255,0)');
    ctx.fillStyle = spot;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  private drawArenaStatus(ctx: CanvasRenderingContext2D, t: number, st: ArenaState, x: number, y: number): void {
    const land = this.landscape;
    let text: string;
    let color = '#ffffff';
    let pop = 0;
    if (st.phase === 'reveal') {
      text = 'OFFICIAL RESULT';
      pop = Math.max(0, 1 - (t - this.sim!.revealAt) / 0.4);
    } else if (st.phase === 'intro') text = 'ALL FOUR CALCULATE AT ONCE';
    else if (st.leaders.length > 1) text = 'TIED AT THE TOP';
    else {
      // the leader by the numbers on screen: a power that still counts up has not taken the lead yet
      const top = [...st.fighters].sort((a, b) => b.shown - a.shown)[0].ci;
      const now = this.quick ? top : st.leaders[0];
      const name = this.heroes[now].comp.name.toUpperCase();
      color = this.heroes[now].comp.color;
      if (now === st.leaders[0] && st.leaderChangeAge >= 0 && st.leaderChangeAge < 1.2) {
        text = `NEW POWER LEADER: ${name}`;
        pop = Math.max(0, 1 - st.leaderChangeAge / 0.35);
      } else text = st.phase === 'final' ? `${name} ON TOP… FINAL SCORES` : `${name} LEADS`;
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1 + 0.18 * pop, 1 + 0.18 * pop);
    ctx.font = `bold ${land ? 34 : 42}px Arial, sans-serif`;
    const w = ctx.measureText(text).width + 60;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.beginPath();
    ctx.roundRect(-w / 2, -32, w, 64, 32);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.fillText(text, 0, 2);
    ctx.restore();
  }

  /**
   * One fighter card: character, name, the animated power (the main number), rank, the step being applied now and
   * the whole calculation so far (every applied step with its real change). (x, y, w, h) is the card's place on
   * the board; it slides when the ranking changes.
   */
  private drawFighter(ctx: CanvasRenderingContext2D, t: number, f: ArenaFighter, st: ArenaState, x: number, y: number, w: number, h: number, maxAbs: number, moving: number): void {
    const hero = this.heroes[f.ci];
    const color = hero.comp.color;
    const land = this.landscape;
    const reveal = st.phase === 'reveal';
    const revAge = reveal ? t - this.sim!.revealAt : 0;
    const winner = reveal && f.rank === 1;
    const last = reveal && f.rank === Math.max(...st.fighters.map((g) => g.rank)) && f.rank > 1;
    const s = f.step;
    const neg = !!s && s.after < s.before;
    const special = s ? s.activation !== 'normal' : false;
    const legendary = !!s && (s.skill.rarity === 'legendary' || s.skill.rarity === 'mythical');
    const fresh = s ? Math.max(0, 1 - f.stepAge / 0.9) : 0;
    // layout: portrait = a full-width row (character left, numbers right, calculation below);
    // landscape = a column (character on top, numbers, calculation list under it)
    // quick: only the face, the power and what happens to it now, as big as the card allows
    const big = this.quick && !land;
    const r = land ? Math.min(w * 0.2, 78) : big ? Math.min(h * 0.31, 104) : Math.min(h * 0.26, 88);
    const cx = land ? x + w / 2 : x + 24 + r * 1.25;
    const cy = land ? y + 34 + r : y + 26 + r;
    let mood: Mood = f.leader ? 'smug' : 'normal';
    if (s && fresh > 0) mood = neg || s.activation === 'conflict' ? 'shock' : special || legendary ? 'happy' : mood;
    if (reveal) mood = winner ? 'happy' : last ? 'angry' : 'normal';
    ctx.save();
    // the card
    const glow = f.leader || winner;
    if (this.quick) {
      // solid: a card that slides over another one hides it
      ctx.fillStyle = '#20133f';
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 26);
      ctx.fill();
    }
    ctx.fillStyle = glow ? 'rgba(255,216,77,0.1)' : 'rgba(255,255,255,0.06)';
    ctx.strokeStyle = glow ? '#ffd84d' : withAlpha(color, 0.55);
    ctx.lineWidth = glow ? 5 : 3;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 26);
    ctx.fill();
    ctx.stroke();
    if (reveal && !winner) ctx.globalAlpha *= 0.8;
    if (f.leader || winner) {
      const hr = r * (1.45 + 0.05 * Math.sin(t * 6));
      const g = ctx.createRadialGradient(cx, cy, r * 0.6, cx, cy, hr);
      g.addColorStop(0, withAlpha(winner ? '#ffd84d' : color, 0.5));
      g.addColorStop(1, withAlpha(winner ? '#ffd84d' : color, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, hr, 0, Math.PI * 2);
      ctx.fill();
    }
    // the skill's effect around the character
    if (s && fresh > 0) {
      const ec = s.activation === 'combo' ? '#ffd84d' : s.activation === 'conflict' || neg ? '#ff5a6e' : legendary ? RARITY_COLOR[s.skill.rarity] : '#5dffa0';
      const big = special || legendary;
      ctx.strokeStyle = withAlpha(ec, fresh);
      ctx.lineWidth = big ? 12 : 7;
      ctx.beginPath();
      ctx.arc(cx, cy, r * (1.05 + (1 - fresh) * (big ? 0.7 : 0.4)), 0, Math.PI * 2);
      ctx.stroke();
      if (big) {
        ctx.fillStyle = withAlpha(ec, 0.8 * fresh);
        for (let k = 0; k < 12; k++) {
          const a = (k / 12) * Math.PI * 2 + f.ci;
          const d = r * (1.2 + (1 - fresh) * 0.8);
          ctx.beginPath();
          ctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 6 * fresh + 2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    const shake = s && neg && f.stepAge < 0.35 ? Math.sin(f.stepAge * 70) * 8 * (1 - f.stepAge / 0.35) : 0;
    const bounce = winner ? Math.abs(Math.sin(revAge * 5)) * 12 : 0;
    drawCharacter(ctx, this.cast[f.ci], cx + shake, cy - bounce, r, { body: true, t, mood, talk: 0, props: true });
    if (f.leader && !reveal) drawCrown(ctx, cx, cy - r - 14, r * 0.5);
    if (winner) drawCrown(ctx, cx, cy - r - 14 - bounce, r * 0.6);
    // rank badge (with a climb / drop arrow while the card moves)
    const br = reveal ? (land ? 32 : 36) : land ? 24 : 28;
    const bx = x + br + 10;
    const by = y + br + 10;
    ctx.fillStyle = winner ? '#ffd84d' : reveal ? '#ffffff' : withAlpha(color, 0.95);
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#140c22';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold ${Math.round(br * 1.05)}px Arial, sans-serif`;
    ctx.fillText(`#${f.rank}`, bx, by + 2);
    if (moving !== 0 && !reveal) {
      ctx.font = `bold ${land ? 26 : 30}px Arial, sans-serif`;
      ctx.fillStyle = moving > 0 ? '#5dffa0' : '#ff5a6e';
      ctx.fillText(moving > 0 ? '▲' : '▼', bx, by + br + 22);
    }
    // name
    const nameY = land ? cy + r + 30 : cy + r + 28;
    ctx.font = `bold ${land ? 30 : 32}px Arial, sans-serif`;
    ctx.fillStyle = color;
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(0,0,0,0.7)';
    fitStroked(ctx, hero.comp.name.toUpperCase(), cx, nameY, land ? w - 20 : r * 2.6);
    // the power: the biggest number on the card
    const px = land ? x + w / 2 : x + 40 + r * 2.5;
    const py = land ? nameY + 56 : y + (big ? 84 : 66);
    const fz = Math.round((land ? 60 : big ? 124 : 78) * (1 + 0.16 * f.pulse));
    ctx.font = `bold ${fz}px Arial, sans-serif`;
    ctx.textAlign = land ? 'center' : 'left';
    ctx.lineWidth = 8;
    const shown = f.shown.toLocaleString('en-US');
    ctx.strokeText(shown, px, py);
    ctx.fillStyle = winner ? '#ffd84d' : f.pulse > 0 ? (neg ? '#ff8080' : '#9dffc4') : '#ffffff';
    ctx.fillText(shown, px, py);
    // progress bar
    const barX = land ? x + 24 : px;
    const barW = land ? w - 48 : x + w - 24 - px;
    const barY = land ? py + 44 : y + (big ? 164 : 128);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.beginPath();
    ctx.roundRect(barX, barY - 6, barW, 12, 6);
    ctx.fill();
    ctx.fillStyle = winner ? '#ffd84d' : color;
    ctx.beginPath();
    ctx.roundRect(barX, barY - 6, Math.max(12, (barW * Math.max(0, f.shown)) / maxAbs), 12, 6);
    ctx.fill();
    // the step being applied now (portrait: beside the power; landscape: under the bar)
    ctx.textAlign = 'center';
    if (s && !reveal) {
      if (land) this.drawStepChip(ctx, s, x + w / 2, barY + 46, w - 24, f.stepAge);
      else if (big) this.drawStepChip(ctx, s, px + barW / 2, y + 236, barW, f.stepAge, 1.45);
      else this.drawStepChip(ctx, s, x + w - 24 - 190, y + 66, 380, f.stepAge);
    } else if (f.done && !reveal && !big && st.phase !== 'intro') {
      ctx.font = `600 ${land ? 22 : 26}px Arial, sans-serif`;
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      if (land) ctx.fillText('✓ CALCULATED', x + w / 2, barY + 46);
      else ctx.fillText('✓ CALCULATED', x + w - 24 - 190, y + 66);
    }
    // the whole calculation so far
    const plan = this.calc.find((c) => c.ci === f.ci);
    if (plan && !big) {
      const listY = land ? barY + 92 : barY + 24;
      const listX = land ? x + 14 : px;
      this.drawStepList(ctx, t, plan, f.stepIndex, listX, listY, land ? w - 28 : x + w - 20 - px, y + h - 12 - listY, land ? 1 : 2);
    }
    ctx.restore();
  }

  /** every step applied so far as small chips (icon, name, ±change), the newest one popping in */
  private drawStepList(ctx: CanvasRenderingContext2D, t: number, plan: CalcPlan, upTo: number, x: number, y: number, w: number, h: number, cols: number): void {
    const n = plan.steps.length;
    if (!n || h < 20) return;
    const gap = 8;
    const rows = Math.ceil(n / cols);
    const ch = Math.min(54, (h - gap * (rows - 1)) / rows);
    const cw = (w - gap * (cols - 1)) / cols;
    for (let k = 0; k <= upTo && k < n; k++) {
      const s = plan.steps[k];
      const d = s.after - s.before;
      const age = t - stepApplyAt(plan, k);
      const pop = age < 0.25 ? 0.7 + 0.3 * (age / 0.25) : 1;
      const cx = x + (k % cols) * (cw + gap);
      const cy = y + Math.floor(k / cols) * (ch + gap);
      const col = s.activation === 'combo' ? '#ffd84d' : s.activation === 'conflict' || d < 0 ? '#ff5a6e' : s.activation === 'warded' ? '#3ddc84' : RARITY_COLOR[s.skill.rarity];
      ctx.save();
      ctx.translate(cx + cw / 2, cy + ch / 2);
      ctx.scale(pop, pop);
      ctx.fillStyle = age < 0.6 ? withAlpha(col, 0.35) : 'rgba(10,6,24,0.82)';
      ctx.strokeStyle = withAlpha(col, 0.9);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-cw / 2, -ch / 2, cw, ch, ch / 2);
      ctx.fill();
      ctx.stroke();
      const icon = ch - 8;
      drawSkillIcon(ctx, s.skill, -cw / 2 + 4 + icon / 2, 0, icon);
      const val = `${d >= 0 ? '+' : '−'}${Math.abs(d).toLocaleString('en-US')}`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'right';
      ctx.font = `bold ${Math.round(ch * 0.52)}px Arial, sans-serif`;
      ctx.fillStyle = d < 0 ? '#ff8080' : '#7dffb0';
      ctx.fillText(val, cw / 2 - 12, 1);
      const vw = ctx.measureText(val).width;
      ctx.textAlign = 'left';
      ctx.font = `600 ${Math.round(ch * 0.44)}px Arial, sans-serif`;
      ctx.fillStyle = '#ffffff';
      const name = isFinishBonus(s.skill.id) ? 'First finish' : s.activation === 'combo' ? `${s.skill.name} combo` : s.skill.name;
      fitTextLeft(ctx, name, -cw / 2 + 10 + icon, 1, cw - icon - vw - 30);
      ctx.restore();
    }
  }

  /** the skill applied now, with its real effect (+N / −N, combo, conflict, legendary) */
  private drawStepChip(ctx: CanvasRenderingContext2D, s: CalcStep, cx: number, cy: number, width: number, age: number, zoom = 1): void {
    const land = this.landscape;
    const maxW = width / zoom;
    const u = Math.min(1, age / 0.18);
    const d = s.after - s.before;
    const tag =
      s.activation === 'combo'
        ? this.quick
          ? 'COMBO BONUS!'
          : 'COMBO!'
        : s.activation === 'conflict'
          ? this.quick
            ? 'BAD MIX!'
            : 'CONFLICT!'
          : s.activation === 'warded'
            ? 'BLOCKED'
            : s.skill.rarity === 'legendary' || s.skill.rarity === 'mythical'
              ? s.skill.rarity.toUpperCase()
              : '';
    const name = isFinishBonus(s.skill.id) ? 'First finish' : s.skill.name;
    const val = `${d >= 0 ? '+' : '−'}${Math.abs(d).toLocaleString('en-US')}`;
    const h = land ? 58 : 70;
    ctx.save();
    ctx.globalAlpha *= u;
    ctx.translate(cx, cy);
    ctx.scale((0.85 + 0.15 * u) * zoom, (0.85 + 0.15 * u) * zoom);
    const col = s.activation === 'combo' ? '#ffd84d' : s.activation === 'conflict' || d < 0 ? '#ff5a6e' : s.activation === 'warded' ? '#3ddc84' : RARITY_COLOR[s.skill.rarity];
    ctx.fillStyle = 'rgba(10,6,24,0.88)';
    ctx.strokeStyle = col;
    ctx.lineWidth = tag ? 5 : 3;
    ctx.beginPath();
    ctx.roundRect(-maxW / 2, -h / 2, maxW, h, h / 2);
    ctx.fill();
    ctx.stroke();
    const icon = h - 14;
    drawSkillIcon(ctx, s.skill, -maxW / 2 + 8 + icon / 2, 0, icon, isImportant(s) ? 1 : 0);
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.font = `bold ${land ? 32 : 38}px Arial, sans-serif`;
    ctx.fillStyle = d < 0 ? '#ff8080' : '#7dffb0';
    ctx.fillText(val, maxW / 2 - 20, 1);
    const vw = ctx.measureText(val).width;
    ctx.textAlign = 'left';
    const lx = -maxW / 2 + 16 + icon;
    const lw = maxW - icon - vw - 50;
    if (tag) {
      ctx.font = `bold ${land ? 18 : 21}px Arial, sans-serif`;
      ctx.fillStyle = col;
      fitTextLeft(ctx, tag, lx, -h * 0.2, lw);
      ctx.font = `bold ${land ? 22 : 26}px Arial, sans-serif`;
      ctx.fillStyle = '#ffffff';
      fitTextLeft(ctx, name, lx, h * 0.17, lw);
    } else {
      ctx.font = `bold ${land ? 24 : 28}px Arial, sans-serif`;
      ctx.fillStyle = RARITY_COLOR[s.skill.rarity];
      fitTextLeft(ctx, name, lx, 1, lw);
    }
    ctx.restore();
  }

  /** the top two and the real distance between them */
  private drawGapBar(ctx: CanvasRenderingContext2D, st: ArenaState, cx: number, cy: number, w: number): void {
    if (st.phase === 'intro') return;
    const land = this.landscape;
    // the numbers of the cards as they count up, never ahead of them
    const [a, b] = [st.first, st.second].map((ci) => st.fighters.find((f) => f.ci === ci)!).sort((x, y) => y.shown - x.shown);
    const ha = this.heroes[a.ci].comp;
    const hb = this.heroes[b.ci].comp;
    const g = gapLine(a.shown - b.shown, a.shown, st.decided);
    const h = land ? 84 : 110;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.strokeStyle = g.close ? '#ffd84d' : 'rgba(255,255,255,0.25)';
    ctx.lineWidth = g.close ? 5 : 3;
    ctx.beginPath();
    ctx.roundRect(cx - w / 2, cy - h / 2, w, h, 24);
    ctx.fill();
    ctx.stroke();
    ctx.textBaseline = 'middle';
    ctx.font = `bold ${land ? 30 : 36}px Arial, sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillStyle = ha.color;
    ctx.fillText(`${ha.name.toUpperCase()} ${a.shown.toLocaleString('en-US')}`, cx - w / 2 + 28, cy - h * 0.2);
    ctx.textAlign = 'right';
    ctx.fillStyle = hb.color;
    ctx.fillText(`${hb.name.toUpperCase()} ${b.shown.toLocaleString('en-US')}`, cx + w / 2 - 28, cy - h * 0.2);
    ctx.textAlign = 'center';
    ctx.font = `bold ${land ? 32 : 40}px Arial, sans-serif`;
    ctx.fillStyle = g.close ? '#ffd84d' : '#ffffff';
    const need = this.quick && !st.decided && a.shown !== b.shown;
    // the twist of the whole race, said out loud
    const robbed = this.quick && st.phase === 'reveal' && this.firstFinish >= 0 && !st.leaders.includes(this.firstFinish);
    if (robbed) ctx.fillStyle = '#ff8b99';
    ctx.fillText(
      robbed
        ? `${this.heroes[this.firstFinish].comp.name.toUpperCase()} CAME HOME FIRST… AND LOST!`
        : need
          ? `${hb.name.toUpperCase()} NEEDS ${(a.shown - b.shown + 1).toLocaleString('en-US')} MORE!`
          : g.close || a.shown === b.shown
            ? g.text
            : `${ha.name.toUpperCase()} ${g.text}`,
      cx,
      cy + h * 0.24,
    );
    ctx.restore();
  }

  // ---- the ending: victory → reaction → cliffhanger -------------------------------------------------------------

  protected drawCelebration(ctx: CanvasRenderingContext2D, t: number): void {
    const W = this.width;
    const H = this.height;
    const age = t - this.ceremonyEnd;
    const ce = this.celebSeconds;
    const spec = this.p.smart;
    // one shared stage (opaque: the track never shows through)
    this.drawStage(ctx, t);
    if (!spec) return;
    const phase = endingPhases(spec);
    const p1 = ce * phase[0];
    const p2 = ce * phase[1];
    // (the sprint has no victory scene, not even for one frame)
    const scene = this.sprint && spec.bet ? 2 : age < p1 ? 0 : age < p2 ? 1 : 2;
    const start = scene === 0 ? 0 : scene === 1 ? p1 : p2;
    const span = scene === 0 ? p1 : scene === 1 ? p2 - p1 : ce - p2;
    const local = Math.max(0, age - start);
    // a soft cut between scenes: the next one is there at once (no blank beat)
    const dip = scene > 0 ? Math.max(0, 1 - local / 0.1) : 0;
    ctx.save();
    ctx.globalAlpha = 1 - dip * 0.35;
    if (scene === 0 || (scene === 1 && !spec.reaction.length)) this.drawVictory(ctx, t, scene === 0 ? age : local + p1, scene === 0 ? p1 : p2, spec);
    else if (scene === 1) this.drawConversation(ctx, t, local, span, spec.reaction);
    else if (spec.bet) this.drawPayoff(ctx, t, local, spec.bet);
    else this.drawCliffhanger(ctx, t, local, spec);
    ctx.restore();
    void W;
    void H;
  }

  /** the post-race stage: deep gradient, a soft spotlight and a floor line (characters stand on it) */
  private drawStage(ctx: CanvasRenderingContext2D, t: number, floorY = this.height * (this.landscape ? 0.78 : 0.7)): void {
    const W = this.width;
    const H = this.height;
    ctx.save();
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, this.sprint ? '#2b2f96' : '#1b0f3d');
    bg.addColorStop(0.6, this.sprint ? '#6a2ea6' : '#2a1352');
    bg.addColorStop(1, this.sprint ? '#2a0f3d' : '#0a0618');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    const spot = ctx.createRadialGradient(W / 2, floorY - H * 0.18, 20, W / 2, floorY - H * 0.18, Math.max(W, H) * 0.55);
    spot.addColorStop(0, `rgba(255,220,140,${0.2 + 0.03 * Math.sin(t * 2)})`);
    spot.addColorStop(1, 'rgba(255,220,140,0)');
    ctx.fillStyle = spot;
    ctx.fillRect(0, 0, W, H);
    const fl = ctx.createLinearGradient(0, floorY, 0, H);
    fl.addColorStop(0, 'rgba(255,255,255,0.10)');
    fl.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = fl;
    ctx.fillRect(0, floorY, W, H - floorY);
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, floorY);
    ctx.lineTo(W, floorY);
    ctx.stroke();
    ctx.restore();
  }

  private drawVictory(ctx: CanvasRenderingContext2D, t: number, age: number, span: number, spec: SmartEpisodeSpec): void {
    const W = this.width;
    const H = this.height;
    const land = this.landscape;
    const champ = this.heroes[this.champion[0]];
    const top = this.calc.find((c) => c.ci === this.champion[0])!;
    const tie = this.champion.length > 1;
    const k = easeOutBack(Math.min(1, age / 0.4));
    // the winner fills about half the width (portrait); a tie shares the stage
    const r = land ? H * 0.2 : W * (tie ? 0.17 : 0.25);
    const cx = land ? W * 0.3 : W / 2;
    const cy = land ? H * 0.5 : H * 0.36;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(k, k);
    const glowR = r * 1.7 + 14 * Math.sin(age * 5);
    const g = ctx.createRadialGradient(0, 0, r * 0.5, 0, 0, glowR);
    g.addColorStop(0, withAlpha(champ.comp.color, 0.55));
    g.addColorStop(1, withAlpha(champ.comp.color, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, glowR, 0, Math.PI * 2);
    ctx.fill();
    // confetti
    for (let i = 0; i < 26; i++) {
      const a = i * 2.4 + age * 0.8;
      const d = r * (1.3 + ((i * 37) % 50) / 60) + age * 40;
      ctx.fillStyle = ['#ffd84d', '#ff4d5e', '#3d8bff', '#3ddc84', '#ffffff'][i % 5];
      ctx.globalAlpha = Math.max(0, 1 - age / span) * 0.9;
      ctx.fillRect(Math.cos(a) * d, Math.sin(a) * d * 0.8 + age * 60, 12, 6);
    }
    ctx.globalAlpha = 1;
    const bounce = Math.abs(Math.sin(age * 4)) * r * 0.06;
    if (tie)
      this.champion.forEach((ci, i) =>
        drawCharacter(ctx, this.cast[ci], (i - (this.champion.length - 1) / 2) * r * 2.3, -bounce, r, { body: true, t, mood: 'happy', props: true }),
      );
    else
      drawCharacter(ctx, this.cast[this.champion[0]], 0, -bounce, r, {
        body: true,
        t,
        mood: 'happy',
        props: true,
        talk: spec.victory.length && age > 0.35 && age < 1.4 ? 0.3 + 0.4 * Math.abs(Math.sin(t * 18)) : 0,
      });
    drawTrophy(ctx, tie ? 0 : r * 1.05, tie ? -r * 1.35 : -r * 0.95, land ? 1.1 : 1.25);
    ctx.restore();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const tx = land ? W * 0.7 : W / 2;
    let ty = land ? H * 0.2 : cy + r + 120;
    ctx.font = `bold ${land ? 34 : 40}px Arial, sans-serif`;
    ctx.fillStyle = '#ffd84d';
    ctx.fillText(tie ? 'CO-CHAMPIONS' : 'CHAMPION', tx, land ? ty : H * 0.075);
    if (land) ty += 90;
    ctx.font = `bold ${land ? 92 : 104}px Arial, sans-serif`;
    ctx.lineWidth = 10;
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    const title = tie ? this.champion.map((i) => this.heroes[i].comp.name.toUpperCase()).join(' & ') : `${champ.comp.name.toUpperCase()} WINS!`;
    ctx.fillStyle = champ.comp.color;
    fitStroked(ctx, title, tx, ty, land ? W * 0.55 : W - 80);
    ty += land ? 84 : 96;
    ctx.font = `bold ${land ? 50 : 58}px Arial, sans-serif`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`${top.final.toLocaleString('en-US')} POWER`, tx, ty);
    // the winner's line, readable at once
    const l = spec.victory[0];
    if (l && age > 0.3 && !spec.sprint) this.drawBubble(ctx, l, tx, ty + (land ? 130 : 150), land ? W * 0.55 : W - 90, age - 0.3, 'none');
    // the final ranking
    const ranks = [...this.calc].sort((a, b) => b.final - a.final);
    const y0 = land ? H - 70 : H - 370;
    const cw = Math.min(260, (W - 60) / ranks.length);
    const rr = shareRanks(ranks.map((c) => c.final));
    ranks.forEach((c, i) => {
      const x = (land ? W * 0.7 : W / 2) + (i - (ranks.length - 1) / 2) * cw;
      drawCharacter(ctx, this.cast[c.ci], x - cw * 0.26, y0, 30, { body: true, t });
      ctx.textAlign = 'left';
      ctx.font = 'bold 22px Arial, sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.fillText(`#${rr[i]}`, x - cw * 0.08, y0 - 16);
      ctx.font = 'bold 32px Arial, sans-serif';
      ctx.fillStyle = i === 0 ? '#ffd84d' : '#ffffff';
      fitText(ctx, c.final.toLocaleString('en-US'), x + cw * 0.12, y0 + 14, cw * 0.55);
    });
  }

  /**
   * The emotional reaction as a scene: two characters side by side on the same floor, facing each other, one
   * speaking at a time (the listener reacts silently); a single character gets a close-up. Long lines that would
   * make two characters too small use alternating close-ups instead.
   */
  private drawConversation(ctx: CanvasRenderingContext2D, t: number, age: number, span: number, lines: SpecLine[]): void {
    const W = this.width;
    const H = this.height;
    const land = this.landscape;
    const shown = lines.filter((l) => this.cast[l.speaker]).slice(0, 2);
    if (!shown.length) return;
    // each line gets a share of the scene by its length (a short line never waits behind a long one)
    const weights = shown.map((l) => readSeconds(l.text));
    const sum = weights.reduce((a, b) => a + b, 0);
    let acc = 0;
    let cur = 0;
    shown.forEach((_, i) => {
      if (age >= (acc / sum) * span) cur = i;
      acc += weights[i];
    });
    const lineStart = (shown.slice(0, cur).reduce((a, _, i) => a + weights[i], 0) / sum) * span;
    const la = age - lineStart;
    const speakers = [...new Set(shown.map((l) => l.speaker))];
    const long = shown.some((l) => l.text.length > 80);
    const layout: 'pair' | 'close' = speakers.length === 2 && !long ? 'pair' : 'close';
    const floor = H * (land ? 0.78 : 0.7);
    if (layout === 'pair') {
      const left = speakers[0];
      const right = speakers[1];
      const bet = this.p.smart?.bet;
      const paid = bet && speakers.includes(bet.focus) && speakers.includes(bet.other) ? bet : undefined;
      const won = !!paid && this.champion.includes(paid.focus);
      const twin = !!paid && this.bookLog.some((b) => b.book === 'twins' && b.outcome === 'done' && b.hero === paid.focus);
      // with a twin there are three on the stage: everybody a little smaller, the twin in the middle
      const r = land ? H * 0.17 : W * (twin ? 0.16 : 0.2);
      const xs = land ? [W * 0.3, W * 0.7] : twin ? [W * 0.22, W * 0.8] : [W * 0.27, W * 0.73];
      const prop = paid && (won ? paid.winProp : paid.loseProp);
      // (or on the other one, when the prize is something they have to do)
      const payer = paid && (won && paid.otherPays ? paid.other : paid.focus);
      // music is not something to be buried in: whoever has to dance, dances
      const dance = prop === 'note';
      // the bet is paid for everybody to see: it rains down on the one who made it
      const flood = this.sprint && paid ? (won ? paid.acts.won : paid.acts.lost).flood : undefined;
      const pile = (front: boolean) => {
        if (!paid) return;
        // no toolboxes: water, up to the knees
        if (flood) {
          if (front) drawFlood(ctx, W, H, floor, Math.min(1, age / 1.2) * 130, flood.color, age);
          return;
        }
        const x = xs[payer === left ? 0 : 1];
        if (twin && !front) drawPile(ctx, prop!, W * 0.52, floor, r * 1.8, r * 0.7, r * 0.55, age, false, 14);
        if (dance) drawPile(ctx, prop!, x, floor, r * 2.8, r * 0.3, r * 0.5, age, front, 12);
        else drawPile(ctx, prop!, x, floor, r * 3, r * (this.sprint ? 0.5 : 1.35), r * 0.72, age, front);
      };
      pile(false);
      [left, right].forEach((ci, side) => {
        const speaking = shown[cur].speaker === ci;
        const line = shown.find((l) => l.speaker === ci)!;
        const s = speaking ? 1 : 0.9;
        const rr = r * s;
        const x = xs[side];
        const y = floor - rr - 6;
        // the listener reacts silently: a small nod and an expression that answers the speaker
        const mood: Mood | undefined = speaking ? line.mood : listenerMood(shown[cur].mood);
        const nod = speaking ? 0 : Math.sin(t * 4) * 3;
        ctx.save();
        if (!speaking) ctx.globalAlpha *= 0.85;
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.beginPath();
        ctx.ellipse(x, floor + 4, rr * 0.85, rr * 0.16, 0, 0, Math.PI * 2);
        ctx.fill();
        if (dance && ci === payer) {
          ctx.translate(x + Math.sin(t * 5) * rr * 0.16, y - Math.abs(Math.sin(t * 7.5)) * rr * 0.3);
          ctx.rotate(0.3 * Math.sin(t * 7.5));
          ctx.translate(-x, -y);
        }
        drawCharacter(ctx, this.cast[ci], x, y + nod, rr, {
          body: true,
          t,
          mood,
          props: true,
          lookX: side === 0 ? 0.8 : -0.8,
          talk: speaking && la < 1.4 ? 0.3 + 0.4 * Math.abs(Math.sin(t * 18)) : 0,
        });
        ctx.restore();
      });
      if (twin) {
        const tr = r * 0.8;
        const x = W * 0.52;
        ctx.strokeStyle = this.cast[paid!.focus].color;
        ctx.lineWidth = 6;
        ctx.setLineDash([20, 14]);
        ctx.beginPath();
        ctx.arc(x, floor - tr - 6, tr * 1.14, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        drawCharacter(ctx, this.cast[paid!.focus], x, floor - tr - 6, tr, { body: true, t: t + 0.7, mood: won ? 'happy' : 'shock', props: true, lookX: 0 });
      }
      pile(true);
      // the bubble above the speaker, its tail pointing down at them
      const ci = shown[cur].speaker;
      const side = ci === left ? 0 : 1;
      const bw = land ? W * 0.46 : W - 80;
      const bx = land ? xs[side] : W / 2;
      const by = floor - r * 2 - (land ? 150 : 210);
      this.drawBubble(ctx, shown[cur], bx, by, bw, la, side === 0 ? 'down-left' : 'down-right', xs[side]);
      // names under the floor
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `bold ${land ? 34 : 40}px Arial, sans-serif`;
      [left, right].forEach((c, i) => {
        ctx.fillStyle = this.heroes[c]?.comp.color ?? this.cast[c].color;
        ctx.fillText(this.cast[c].name.toUpperCase(), xs[i], floor + 50);
      });
      return;
    }
    // close-up: the current speaker large, centred (or on the left in landscape)
    const l = shown[cur];
    const r = land ? H * 0.26 : W * 0.3;
    const x = land ? W * 0.28 : W / 2;
    const cut = Math.min(1, la / 0.15);
    const y = floor - r - 6 + (1 - cut) * 30;
    ctx.save();
    ctx.globalAlpha *= cut;
    drawCharacter(ctx, this.cast[l.speaker], x, y, r, { body: true, t, mood: l.mood, props: true, talk: la < 1.4 ? 0.3 + 0.4 * Math.abs(Math.sin(t * 18)) : 0 });
    ctx.restore();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold ${land ? 36 : 42}px Arial, sans-serif`;
    ctx.fillStyle = this.cast[l.speaker].color;
    ctx.fillText(this.cast[l.speaker].name.toUpperCase(), x, floor + 50);
    if (land) this.drawBubble(ctx, l, W * 0.68, H * 0.42, W * 0.5, la, 'left', x + r);
    else this.drawBubble(ctx, l, W / 2, y - r - 150, W - 80, la, 'down-center', x);
  }

  /** the bet is paid: the whole stage for one silly performance, which goes on while the end card asks to send it */
  private drawPayoff(ctx: CanvasRenderingContext2D, t: number, age: number, bet: NonNullable<SmartEpisodeSpec['bet']>): void {
    const W = this.width;
    const H = this.height;
    const land = this.landscape;
    const act = this.champion.includes(bet.focus) ? bet.acts.won : bet.acts.lost;
    const pi = act.who === 'focus' ? bet.focus : bet.other;
    const oi = act.who === 'focus' ? bet.other : bet.focus;
    const twin = act.kind !== 'sing' && this.bookLog.some((b) => b.book === 'twins' && b.outcome === 'done' && b.hero === pi);
    const floor = H * (land ? 0.78 : 0.7);
    // the longer the song, the less anybody is in control
    const joke = jokeTimes(this.sprint, act);
    const guest = this.sprint && joke.reply && !twin ? act.guest : undefined;
    // (a guest walks in and out by the clock)
    const wild = this.sprint && isDance(act) && !guest ? Math.max(0, age - PUNCH_AT) * 0.7 : 0;
    drawAct(
      ctx,
      {
        W,
        H,
        floor,
        r: land ? H * 0.16 : W * (act.kind === 'carry' ? 0.165 : 0.24),
        age: age + wild,
        join: actSeconds(this.p.smart!, act) + wild,
        guestAt: guest ? joke.reply - GUEST_WALK : undefined,
        extrasAt: this.sprint && isDance(act) && !guest ? joke.reply + 0.7 + wild : undefined,
      },
      act,
      this.cast[pi],
      this.cast[oi],
      twin,
      t,
    );
    const names = (s: string) => s.replace('{p}', this.cast[pi].name.toUpperCase()).replace('{o}', this.cast[oi].name.toUpperCase());
    const end = age - actSeconds(this.p.smart!, act);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    const big = (rows: string[], y: number, size: number, color: string, a: number) => {
      const k = easeOutBack(Math.min(1, Math.max(0, a) / 0.3));
      if (a <= 0) return;
      ctx.save();
      ctx.translate(W / 2, y);
      ctx.scale(k, k);
      ctx.font = `900 ${size}px Arial, sans-serif`;
      ctx.lineWidth = size * 0.17;
      ctx.strokeStyle = 'rgba(0,0,0,0.85)';
      ctx.fillStyle = color;
      rows.forEach((row, i) => fitStroked(ctx, row, 0, (i - (rows.length - 1) / 2) * size * 1.12, W - 80));
      ctx.restore();
    };
    const size = land ? 60 : 92;
    if (end < 0) {
      ctx.font = `900 ${size}px Arial, sans-serif`;
      big(balanced(ctx, names(act.caption).split(' '), W - 100), H * (land ? 0.12 : 0.115), size, '#ffd84d', age + 0.05);
    } else {
      big(['SEND THIS TO'], H * 0.06, size * 0.72, '#ffffff', end);
      ctx.font = `900 ${size}px Arial, sans-serif`;
      const rows = balanced(ctx, `${act.share}!`.toUpperCase().split(' '), W - 100);
      // under the label, however many rows it needs
      big(rows, H * 0.06 + size * (0.55 + rows.length * 0.56), size, '#ffd84d', end - 0.12);
    }
    ctx.restore();
    if (!land && guest && age >= joke.reply && end < 0.35) {
      this.drawGuestLine(ctx, guest.says, age - joke.reply, H * 0.745, Math.min(1, (0.35 - end) / 0.2));
    } else if (!land && joke.reply && (isDance(act) || act.reply) && age >= joke.reply && end < 0.35) {
      const by = act.by === 'p' ? oi : pi;
      const text = act.reply ?? SONG_REPLIES[Math.abs(this.p.smart!.episode) % SONG_REPLIES.length];
      ctx.save();
      ctx.globalAlpha *= Math.min(1, (0.35 - end) / 0.2);
      this.drawFaces(ctx, t, { who: by, to: by === pi ? oi : pi, text, mood: 'smug', age: age - joke.reply, dur: 1.8, right: true }, H * 0.745);
      ctx.restore();
    } else if (!land && age >= joke.punch && end < 0.35 && !(guest && age > joke.reply - GUEST_WALK)) {
      const by = act.by === 'p' ? pi : oi;
      ctx.save();
      ctx.globalAlpha *= Math.min(1, (age - joke.punch) / 0.12, (0.35 - end) / 0.2);
      this.drawFaces(
        ctx,
        t,
        { who: by, to: by === pi ? oi : pi, text: act.last, mood: act.dogs ? 'happy' : by === pi ? 'shock' : 'smug', age: age - joke.punch, dur: 2.2, right: by === oi },
        H * 0.745,
      );
      ctx.restore();
    }
    if (!land && act.lyrics && this.sprint) {
      if (age < PUNCH_AT) drawKaraoke(ctx, W, H * 0.79, act.lyrics, age);
    } else if (!land && isDance(act) && (age < PUNCH_AT || (end > 0 && !this.sprint)))
      drawNowPlaying(ctx, W, H * (end > 0 ? 0.9 : 0.77), songOf(this.p.smart!.episode + (end > 0 ? 1 : 0)), t, end > 0 ? 'UP NEXT' : 'NOW PLAYING');
    this.drawFollow(ctx, W / 2, land ? H * 0.9 : H * 0.79, end - 0.4, guest, act.quits);
  }

  /** what the guest says: the same place as every other line, but clearly nobody of the four */
  private drawGuestLine(ctx: CanvasRenderingContext2D, text: string, age: number, y: number, alpha: number): void {
    const W = this.width;
    const k = easeOutBack(Math.min(1, age / 0.22));
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.translate(W / 2, y + 108);
    ctx.scale(k, k);
    ctx.fillStyle = '#ffd84d';
    ctx.strokeStyle = '#7a1230';
    ctx.lineWidth = 9;
    ctx.lineJoin = 'round';
    // the tail points at the guest
    ctx.beginPath();
    ctx.moveTo(W * 0.2, -92);
    ctx.lineTo(W * 0.27, -168);
    ctx.lineTo(W * 0.31, -92);
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(-W / 2 + 24, -108, W - 48, 216, 40);
    ctx.stroke();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(W * 0.2, -92);
    ctx.lineTo(W * 0.27, -168);
    ctx.lineTo(W * 0.31, -92);
    ctx.fill();
    ctx.fillStyle = '#1a1033';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 66px Arial, sans-serif';
    const rows = wrap(ctx, text.split(' '), W - 130);
    rows.forEach((row, i) => ctx.fillText(row, 0, 4 + (i - (rows.length - 1) / 2) * 82));
    ctx.restore();
  }

  private drawCliffhanger(ctx: CanvasRenderingContext2D, t: number, age: number, spec: SmartEpisodeSpec): void {
    const W = this.width;
    const H = this.height;
    const land = this.landscape;
    const u = Math.min(1, age / 0.2);
    const label = 'WHAT HAPPENS NEXT?';
    const text = spec.cliffhanger.text.toUpperCase();
    ctx.save();
    ctx.globalAlpha = u;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // a question, not an episode number (reads the same in episode 3 or 300)
    const ly = land ? 90 : 170;
    ctx.font = `bold 46px Arial, sans-serif`;
    const lw = ctx.measureText(label).width + 80;
    ctx.fillStyle = '#ffd84d';
    ctx.beginPath();
    ctx.roundRect(W / 2 - lw / 2, ly - 42, lw, 84, 42);
    ctx.fill();
    ctx.fillStyle = '#140c22';
    ctx.fillText(label, W / 2, ly + 2);
    ctx.restore();
    // the character it is about, large
    const ch = this.cast[spec.cliffhanger.speaker];
    const r = land ? H * 0.22 : W * 0.26;
    const cx = land ? W * 0.25 : W / 2;
    const cy = land ? H * 0.58 : H * 0.355;
    if (ch) {
      ctx.save();
      ctx.globalAlpha = u;
      const k = 0.9 + 0.1 * easeOut(u);
      drawCharacter(ctx, ch, cx, cy, r * k, { body: true, t, mood: spec.cliffhanger.mood, props: true });
      ctx.restore();
    }
    // the hook: short, large, all at once (a quick pop, no typing)
    const tx = land ? W * 0.64 : W / 2;
    const ty = land ? H * 0.58 : cy + r + (land ? 0 : 210);
    const maxW = land ? W * 0.6 : W - 90;
    const pop = easeOutBack(Math.min(1, Math.max(0, age - 0.1) / 0.3));
    let fz = land ? 74 : 86;
    ctx.font = `bold ${fz}px Arial, sans-serif`;
    let rows = wrap(ctx, text.split(/\s+/), maxW);
    while (rows.length > 3 && fz > 52) {
      fz -= 6;
      ctx.font = `bold ${fz}px Arial, sans-serif`;
      rows = wrap(ctx, text.split(/\s+/), maxW);
    }
    const lh = fz * 1.12;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.translate(tx, ty);
    ctx.scale(pop, pop);
    ctx.lineWidth = 10;
    ctx.strokeStyle = 'rgba(0,0,0,0.65)';
    rows.forEach((row, i) => {
      const y = (i - (rows.length - 1) / 2) * lh;
      ctx.strokeText(row, 0, y);
      ctx.fillStyle = i === rows.length - 1 && ch ? ch.color : '#ffffff';
      ctx.fillText(row, 0, y);
    });
    ctx.restore();
    this.drawFollow(ctx, W / 2, land ? H * 0.88 : H * 0.77, age - 0.7);
  }

  /** the end card's call to action: a pulsing FOLLOW button with a bell, so viewers know what to do next */
  private drawFollow(ctx: CanvasRenderingContext2D, cx: number, cy: number, age: number, guest?: Act['guest'], quits = false): void {
    if (age <= 0) return;
    const land = this.landscape;
    const pop = easeOutBack(Math.min(1, age / 0.35));
    const pulse = 1 + 0.045 * Math.sin(Math.max(0, age - 0.35) * Math.PI * 2.2);
    const bw = land ? 460 : 560;
    const bh = land ? 104 : 122;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(pop * pulse, pop * pulse);
    ctx.shadowColor = 'rgba(255,40,80,0.55)';
    ctx.shadowBlur = 34;
    const g = ctx.createLinearGradient(0, -bh / 2, 0, bh / 2);
    g.addColorStop(0, '#ff4d6d');
    g.addColorStop(1, '#e0123f');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect(-bw / 2, -bh / 2, bw, bh, bh / 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.stroke();
    // bell (rings a little)
    const bx = -bw / 2 + bh * 0.62;
    const s = bh * 0.3;
    ctx.save();
    ctx.translate(bx, -s * 0.15);
    ctx.rotate(0.22 * Math.sin(age * 9) * Math.max(0, 1 - (age % 2.2) / 0.8));
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(-s, s * 0.7);
    ctx.quadraticCurveTo(-s * 0.75, s * 0.45, -s * 0.72, -s * 0.1);
    ctx.quadraticCurveTo(-s * 0.7, -s * 0.95, 0, -s * 0.98);
    ctx.quadraticCurveTo(s * 0.7, -s * 0.95, s * 0.72, -s * 0.1);
    ctx.quadraticCurveTo(s * 0.75, s * 0.45, s, s * 0.7);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, s * 0.92, s * 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${land ? 50 : 60}px Arial, sans-serif`;
    ctx.fillText('FOLLOW', bh * 0.32, 3);
    ctx.restore();
    // what it is for, under the button
    ctx.save();
    ctx.globalAlpha = Math.min(1, Math.max(0, (age - 0.25) / 0.3));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold ${land ? 32 : this.sprint ? 58 : 38}px Arial, sans-serif`;
    ctx.lineWidth = this.sprint ? 11 : 7;
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    const sub = guest && quits ? `${guest.name} NEEDS A NEW JOB!` : guest ? `${guest.name} WILL BE BACK!` : this.p.smart?.bet ? 'FOR THE NEXT BET!' : 'FOR THE NEXT RACE!';
    const sy = cy + bh / 2 + (land ? 40 : this.sprint ? 64 : 50);
    ctx.strokeText(sub, cx, sy);
    ctx.fillStyle = '#ffd84d';
    ctx.fillText(sub, cx, sy);
    ctx.restore();
  }

  /**
   * A speech bubble whose text is readable almost at once: a short line appears whole (0.2 s fade), a longer one
   * word by word in at most 0.5 s. `tail` points at the speaker (tailX: the speaker's x).
   */
  private drawBubble(
    ctx: CanvasRenderingContext2D,
    l: SpecLine,
    cx: number,
    cy: number,
    maxW: number,
    age: number,
    tail: 'none' | 'down-left' | 'down-right' | 'down-center' | 'left',
    tailX = cx,
  ): void {
    const ch = this.cast[l.speaker];
    const land = this.landscape;
    let fs = land ? 44 : 52;
    ctx.font = `bold ${fs}px Arial, sans-serif`;
    let rows = wrap(ctx, l.text.split(/\s+/), maxW - 70);
    while (rows.length > 3 && fs > 36) {
      fs -= 4;
      ctx.font = `bold ${fs}px Arial, sans-serif`;
      rows = wrap(ctx, l.text.split(/\s+/), maxW - 70);
    }
    const bw = Math.min(maxW, Math.max(...rows.map((r) => ctx.measureText(r).width)) + 70);
    const lh = fs * 1.22;
    const bh = rows.length * lh + 44;
    const u = Math.min(1, age / 0.15);
    const words = l.text.split(/\s+/).length;
    const revealDur = l.text.length <= 40 ? 0 : Math.min(0.5, words * 0.05);
    const visWords = revealDur ? Math.ceil(words * Math.min(1, age / revealDur)) : words;
    ctx.save();
    ctx.globalAlpha *= u;
    ctx.translate(cx, cy);
    ctx.scale(0.92 + 0.08 * u, 0.92 + 0.08 * u);
    ctx.fillStyle = 'rgba(255,255,255,0.97)';
    ctx.strokeStyle = ch ? ch.color : '#ffd84d';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(-bw / 2, -bh / 2, bw, bh, 30);
    ctx.fill();
    ctx.stroke();
    if (tail !== 'none') {
      ctx.beginPath();
      if (tail === 'left') {
        ctx.moveTo(-bw / 2 + 2, -22);
        ctx.lineTo(-bw / 2 - 34, 10);
        ctx.lineTo(-bw / 2 + 2, 22);
      } else {
        const tx = Math.max(-bw / 2 + 50, Math.min(bw / 2 - 50, tailX - cx));
        ctx.moveTo(tx - 24, bh / 2 - 2);
        ctx.lineTo(tx + (tail === 'down-left' ? -10 : tail === 'down-right' ? 10 : 0), bh / 2 + 40);
        ctx.lineTo(tx + 24, bh / 2 - 2);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // cover the stroke where the tail joins the bubble
      ctx.fillRect(
        tail === 'left' ? -bw / 2 - 1 : Math.max(-bw / 2 + 50, Math.min(bw / 2 - 50, tailX - cx)) - 21,
        tail === 'left' ? -19 : bh / 2 - 6,
        tail === 'left' ? 6 : 42,
        tail === 'left' ? 38 : 6,
      );
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#16122a';
    let used = 0;
    rows.forEach((row, i) => {
      const rw = row.split(' ');
      const vis = rw.slice(0, Math.max(0, visWords - used)).join(' ');
      used += rw.length;
      ctx.fillText(vis, 0, -bh / 2 + 22 + lh * (i + 0.5));
    });
    ctx.restore();
  }
}

/** what a listener's face does while the other speaks */
function listenerMood(m: Mood | undefined): Mood {
  if (m === 'angry') return 'smug';
  if (m === 'happy') return 'happy';
  if (m === 'shock') return 'shock';
  if (m === 'smug') return 'angry';
  return 'normal';
}

/** centred, stroked, shrunk to fit */
function fitStroked(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number): void {
  const w = ctx.measureText(text).width;
  ctx.save();
  ctx.translate(x, y);
  if (w > maxW) ctx.scale(maxW / w, maxW / w);
  ctx.strokeText(text, 0, 0);
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

function wrap(ctx: CanvasRenderingContext2D, words: string[], maxW: number): string[] {
  const rows: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (cur && ctx.measureText(next).width > maxW) {
      rows.push(cur);
      cur = w;
    } else cur = next;
  }
  if (cur) rows.push(cur);
  return rows.length ? rows : [''];
}

/** left-aligned text shrunk to fit maxW */
function fitTextLeft(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number): void {
  const w = ctx.measureText(text).width;
  if (w <= maxW) ctx.fillText(text, x, y);
  else {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(maxW / w, 1);
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }
}

/** a small gold crown (the current leader / the champion) */
function drawCrown(ctx: CanvasRenderingContext2D, cx: number, cy: number, w: number): void {
  const h = w * 0.62;
  ctx.save();
  ctx.fillStyle = '#ffd84d';
  ctx.strokeStyle = '#8a5a00';
  ctx.lineWidth = Math.max(2, w * 0.05);
  ctx.beginPath();
  ctx.moveTo(cx - w / 2, cy + h / 2);
  ctx.lineTo(cx - w / 2, cy - h * 0.2);
  ctx.lineTo(cx - w / 4, cy + h * 0.1);
  ctx.lineTo(cx, cy - h / 2);
  ctx.lineTo(cx + w / 4, cy + h * 0.1);
  ctx.lineTo(cx + w / 2, cy - h * 0.2);
  ctx.lineTo(cx + w / 2, cy + h / 2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function easeOut(u: number): number {
  return 1 - (1 - u) * (1 - u);
}

function easeOutBack(u: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2);
}

/** 1 → "1ST", 2 → "2ND" … */
function ordinal(k: number): string {
  return `${k}${k === 1 ? 'ST' : k === 2 ? 'ND' : k === 3 ? 'RD' : 'TH'}`;
}
