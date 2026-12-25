import { createSimulation } from '../registry';
import { templateDef } from '../../templates/catalog';
import { ENDING_HOLD, type Competitor } from '../../engine/core/rigidSimulation';
import { PHYSICS_HZ } from '../../engine/physics/world';
import { Rng } from '../../utils/random';
import { VIVID_PALETTE, colorName, distinctColors, hueOf, parsePalette } from '../../utils/color';
import { SoundThrottle } from '../../engine/audio/throttle';
import { worldSize, type AppearanceSettings, type AspectRatio, type TemplateSettings, type TournamentParams, type V2TemplateId } from '../../types/settings';
import type { TournamentRound } from '../../types/templateParams';
import { AFTER, FIRST_INTRO, INTRO, MIN_ROUND, RESULT, parseRounds } from './rounds';
import type { HudData, RenderAssets, SimConfig, SimMetrics, SimResult, SimStats, Simulation, SoundEvent } from '../../types/simulation';
import type { RigidWorld } from '../../engine/rigid/world';
import { defaultTemplateSettings } from '../../settings/defaults';
import type { EntEvent } from '../../types/presentation';

/** Which template plays each round, and how the player count is passed to it. */
export const ROUND_TEMPLATES: Record<TournamentRound, { template: V2TemplateId; name: string; players: (n: number) => Record<string, unknown> }> = {
  race: { template: 'ball-race', name: 'Race', players: (n) => ({ initialBalls: n, teamMode: false, elimination: false }) },
  escape: { template: 'escape-race', name: 'Escape', players: (n) => ({ initialBalls: n, mode: 'first-escape' }) },
  plinko: { template: 'plinko', name: 'Plinko', players: (n) => ({ initialBalls: n, eliminateLowest: false }) },
  survival: { template: 'ball-survival', name: 'Survival', players: (n) => ({ initialBalls: n }) },
  maze: { template: 'portal-maze', name: 'Maze', players: (n) => ({ initialBalls: n }) },
  collect: { template: 'black-hole', name: 'Black Hole', players: (n) => ({ collectors: n }) },
  gravity: { template: 'gravity-switch', name: 'Gravity', players: (n) => ({ teams: n }) },
};

interface Player {
  name: string;
  color: string;
  points: number;
  wins: number;
  outTime: number;
  lastRank: number;
}

type SubSim = Simulation & {
  world: RigidWorld;
  finished: boolean;
  competitors: Competitor[];
  ranking(): Competitor[];
  metrics(): SimMetrics;
  result(): SimResult | null;
  measure: boolean;
};

const POINTS: Record<TournamentParams['pointsScheme'], (rank: number, n: number) => number> = {
  podium: (r) => [10, 6, 4][r] ?? 2,
  linear: (r, n) => n - r,
  winner: (r) => (r === 0 ? 1 : 0),
};

function aspectOf(w: number, h: number): AspectRatio {
  for (const a of ['9:16', '1:1', '16:9'] as const) {
    const s = worldSize(a);
    if (s.width === w && s.height === h) return a;
  }
  return w > h ? '16:9' : w === h ? '1:1' : '9:16';
}

/**
 * Tournament: a series of rounds, each played by another template's simulation with the same players
 * (same colours). Points per round, optional elimination of the last-placed player, champion at the end.
 */
export class TournamentSimulation implements Simulation {
  readonly template = 'tournament' as const;
  stepIndex = 0;
  readonly duration: number;
  readonly width: number;
  readonly height: number;
  params: TournamentParams;
  appearance: AppearanceSettings;
  players: Player[] = [];
  rounds: TournamentRound[];
  roundIndex = -1;
  sub!: SubSim;
  finished = false;
  measure = false;
  private aspect: AspectRatio;
  private phase: 'intro' | 'play' | 'result' | 'done' = 'intro';
  private introDur = INTRO;
  private pendingCue: { at: number; variant: number } | null = null;
  private resultCard: Extract<NonNullable<HudData['roundCard']>, { kind: 'result' }> | null = null;
  private resultStart = 0;
  private before = new Map<Player, number>();
  private phaseStart = 0;
  private roundStart = 0;
  private subDone = -1;
  readonly roundTime: number;
  private events: SoundEvent[] = [];
  private throttle = new SoundThrottle();
  private banner: { text: string; sub: string; color: string; start: number; dur: number } | null = null;
  private resultData: SimResult | null = null;
  private acc: SimMetrics = { events: {}, samples: [], firstEventTime: -1, finishTime: -1, invalid: false, maxCount: 0, maxOverlap: 0, stuckShare: 0, stepMs: 0, steps: 0 };
  private celebrateUntil = -1;
  private ent: EntEvent[] = [];
  /** lead headlines: at most two per round, 9 s apart */
  private leadSaid = 0;
  private leadSaidAt = -100;

  constructor(config: SimConfig<'tournament'>) {
    this.params = { ...config.params };
    this.appearance = { ...config.appearance };
    this.width = config.world.width;
    this.height = config.world.height;
    this.aspect = aspectOf(this.width, this.height);
    this.duration = config.duration && config.duration > 0 ? config.duration : 60;
    const rounds = parseRounds(this.params.roundSequence);
    this.rounds = rounds.length ? rounds : ['race', 'escape', 'survival'];
    const deadline = Math.max(4, this.duration - ENDING_HOLD);
    const nR = this.rounds.length;
    const fit = (deadline - 0.6 - (FIRST_INTRO + (nR - 1) * INTRO + nR * AFTER + (nR - 1) * RESULT)) / nR;
    this.roundTime = Math.max(8, Math.min(Math.max(this.params.roundTime, MIN_ROUND), fit));
    const n = Math.max(2, Math.min(this.format === 'knockout' ? 6 : 4, Math.floor(this.params.initialBalls)));
    const pal = parsePalette(this.appearance.palette);
    // players need vivid, easy-to-tell colours: greys / washed-out palette entries are skipped
    const vivid = pal.filter((c) => {
      const h = hueOf(c);
      return h.s > 0.4 && h.l > 0.3 && h.l < 0.8;
    });
    const colors = distinctColors(this.appearance.colorMode === 'palette' && vivid.length ? [...vivid, ...VIVID_PALETTE] : VIVID_PALETTE, n);
    this.players = colors.map((color) => ({ name: colorName(color), color, points: 0, wins: 0, outTime: -1, lastRank: 0 }));
    this.startRound(0);
  }

  get format(): NonNullable<TournamentParams['format']> {
    return this.params.format ?? 'points';
  }

  /** knockout: players still in after round i (n → … → 2 for the final round) */
  keepAfter(i: number): number {
    const n = this.players.length;
    const R = this.rounds.length;
    if (R <= 1) return 1;
    return Math.max(2, Math.round(n - ((n - 2) * (i + 1)) / (R - 1)));
  }

  get time(): number {
    return this.stepIndex / PHYSICS_HZ;
  }

  get world(): RigidWorld {
    return this.sub.world;
  }

  get active(): Player[] {
    return this.players.filter((p) => p.outTime < 0);
  }

  /** Builds the next round's simulation with the remaining players' colours. */
  private startRound(i: number): void {
    this.roundIndex = i;
    const kind = this.rounds[i];
    const spec = ROUND_TEMPLATES[kind];
    const def = templateDef(spec.template);
    const players = this.active;
    const rng = new Rng(this.params.seed * 7 + i * 131 + 1);
    let params: Record<string, unknown> = {};
    for (let attempt = 0; attempt < 12; attempt++) {
      params = {
        ...(def.randomize({ rng, difficulty: this.params.difficulty, allowedObjects: [], avoidMechanics: new Set(), avoidEnvironments: new Set() }) as unknown as Record<
          string,
          unknown
        >),
        ...spec.players(players.length),
        seed: this.params.seed + i * 1009,
      };
      if (!def.validate(params as never).length) break;
    }
    const base = defaultTemplateSettings(spec.template) as TemplateSettings;
    const settings: TemplateSettings = {
      ...base,
      params: params as unknown as TemplateSettings['params'],
      appearance: { ...this.appearance, colorMode: 'palette', palette: players.map((p) => p.color).join(', ') },
      // rounds have their own short intro; the pick-one countdown opens only the whole tournament
      overlay: { ...base.overlay, countdown: false },
    };
    this.sub = this.fittedRound(spec.template, settings);
    this.sub.measure = this.measure;
    this.phase = 'intro';
    this.phaseStart = this.time;
    this.introDur = i === 0 ? FIRST_INTRO : INTRO;
    this.subDone = -1;
    this.banner = null;
    this.leadSaid = 0;
    // the round sound's hit (0.45 s into the cue) lands exactly when "ROUND n" slams in
    this.pendingCue = { at: this.phaseStart + this.slamAt() - 0.45, variant: 6 };
    if (this.pendingCue.at <= this.time) this.fireCue();
  }

  /**
   * Builds the round's simulation so that it really fills the round: mini-games pace themselves to
   * their duration but some decide early, so a quick deterministic test run (no drawing) measures when
   * it would finish, and the round is rebuilt with a longer pacing target if it would be too short.
   */
  private fittedRound(template: V2TemplateId, settings: TemplateSettings): SubSim {
    const target = this.roundTime;
    const make = (d: number) => createSimulation(template, settings, this.aspect, d) as SubSim;
    const probe = (d: number): number => {
      const p = make(d);
      const end = Math.round((target + 0.4) * PHYSICS_HZ);
      while (p.stepIndex < end) {
        p.step();
        if (p.stepIndex % PHYSICS_HZ === 0) p.drainSoundEvents();
        if (p.finished) return p.time;
      }
      return Infinity;
    };
    let best = target + ENDING_HOLD;
    let bestFinish = probe(best);
    if (bestFinish >= target * 0.8) return make(best);
    const k0 = target / Math.max(1, bestFinish);
    // coarse factors first (as before), then finer ones when every coarse one overshot the round
    for (const k of [k0, 1.6, 2.2, k0 * 0.94, k0 * 0.88, 1.3, 1.45]) {
      const d = Math.min(target * 2.6, (target + ENDING_HOLD) * Math.max(1.1, k));
      const f = probe(d);
      if (f <= target + 0.4 && (bestFinish === Infinity || f > bestFinish)) {
        best = d;
        bestFinish = f;
        if (f >= target * 0.8) break;
      }
    }
    return make(best);
  }

  /** seconds into the intro when the round title slams in */
  private slamAt(): number {
    return this.introDur - INTRO + 0.55;
  }

  private fireCue(): void {
    if (!this.pendingCue) return;
    // the round title slam is a real on-screen moment (no headline: the card itself is the headline)
    this.ent.push({ type: 'milestone', t: this.time, intensity: 0.8, importance: 3, label: 'round-start' });
    this.emit('cue', 0.95, this.pendingCue.variant);
    this.pendingCue = null;
  }

  private emit(type: SoundEvent['type'], intensity: number, variant = 0): void {
    this.acc.events[type] = (this.acc.events[type] ?? 0) + 1;
    if (this.acc.firstEventTime < 0) this.acc.firstEventTime = this.time;
    if (this.throttle.allow(type, this.time)) this.events.push({ type, time: this.time, intensity, variant, material: 0 });
  }

  private showBanner(text: string, sub: string, color: string, dur: number): void {
    this.banner = { text, sub, color, start: this.time, dur };
  }

  private leader(): Player {
    return [...this.players].sort((a, b) => b.points - a.points || b.wins - a.wins || a.lastRank - b.lastRank)[0];
  }

  private playerOf(c: Competitor): Player | undefined {
    return this.players.find((p) => p.name === c.name) ?? this.active[c.index];
  }

  private endRound(): void {
    const players = this.active;
    this.before = new Map(this.players.map((p) => [p, p.points]));
    const ranking = this.sub.ranking();
    const scheme = POINTS[this.params.pointsScheme] ?? POINTS.podium;
    const seen = new Set<Player>();
    ranking.forEach((c, rank) => {
      const p = this.playerOf(c);
      if (!p || seen.has(p)) return;
      seen.add(p);
      p.points += scheme(rank, players.length);
      p.lastRank = rank;
      if (rank === 0) p.wins++;
    });
    this.mergeMetrics(this.sub.metrics(), this.roundStart);
    const winner = ranking[0] ? this.playerOf(ranking[0]) : undefined;
    const last = this.roundIndex === this.rounds.length - 1;
    if (last) {
      // knockout and final formats: the last round's winner is the champion
      this.finishTournament(this.format !== 'points' ? winner : undefined);
      return;
    }
    let outs: Player[] = [];
    if (this.format === 'knockout') {
      // only the top of this round goes through
      const keep = this.keepAfter(this.roundIndex);
      const order = [...players].sort((a, b) => a.lastRank - b.lastRank);
      outs = order.slice(keep);
    } else if (this.format === 'final' && this.roundIndex === this.rounds.length - 2) {
      // the top two on points meet in the final
      outs = [...players].sort((a, b) => b.points - a.points || b.wins - a.wins || a.lastRank - b.lastRank).slice(2);
    } else if (this.params.eliminate && players.length > 2) {
      // elimination: last place overall leaves (keep at least two for the final)
      outs = [[...players].sort((a, b) => a.points - b.points || b.lastRank - a.lastRank)[0]];
    }
    for (const p of outs) p.outTime = this.time;
    const out = outs.length ? { name: outs.map((p) => p.name).join(' & '), color: outs[0].color } : null;
    this.emit('cue', 0.85, 7);
    this.emit('score', 0.8, this.roundIndex);
    if (out) this.emit('eliminate', 0.7);
    this.phase = 'result';
    this.resultStart = this.time;
    this.resultCard = {
      kind: 'result',
      round: this.roundIndex + 1,
      total: this.rounds.length,
      name: ROUND_TEMPLATES[this.rounds[this.roundIndex]].name,
      winner: winner ? { label: winner.name, color: winner.color } : null,
      gained: scheme(0, players.length),
      standings: [...this.players]
        .sort((a, b) => (a.outTime >= 0 ? 1 : 0) - (b.outTime >= 0 ? 1 : 0) || b.points - a.points || b.wins - a.wins)
        .map((p) => ({ label: p.name, color: p.color, points: p.points, before: this.before.get(p) ?? p.points, out: p.outTime >= 0 })),
      eliminated: out ? { label: out.name, color: out.color } : null,
      t: 0,
      dur: RESULT,
    };
  }

  private finishTournament(finalWinner?: Player): void {
    const champ = finalWinner ?? this.leader();
    this.finished = true;
    this.phase = 'done';
    const summary =
      this.format === 'points'
        ? `${champ.points} points · ${champ.wins} round win${champ.wins === 1 ? '' : 's'}`
        : `won the final · ${champ.wins} round win${champ.wins === 1 ? '' : 's'}`;
    this.resultData = { winner: champ.name, winnerColor: champ.color, summary, finishTime: this.time };
    this.acc.finishTime = this.time;
    this.acc.events.finish = (this.acc.events.finish ?? 0) + 1;
    this.emit('win', 1);
    this.celebrateUntil = this.time + 3;
    this.showBanner(`${champ.name.toUpperCase()} IS CHAMPION!`, summary, champ.color, 4.5);
  }

  private mergeMetrics(m: SimMetrics, offset: number): void {
    const a = this.acc;
    for (const [k, v] of Object.entries(m.events)) if (k !== 'finish' && k !== 'win') a.events[k] = (a.events[k] ?? 0) + v;
    for (const s of m.samples) a.samples.push({ ...s, t: s.t + offset });
    a.invalid ||= m.invalid;
    a.maxCount = Math.max(a.maxCount, m.maxCount);
    a.maxOverlap = Math.max(a.maxOverlap, m.maxOverlap);
    a.stuckShare += m.stuckShare;
    a.stepMs += m.stepMs;
    a.steps += m.steps;
  }

  step(): void {
    this.stepIndex++;
    const t = this.time;
    if (this.pendingCue && t >= this.pendingCue.at) this.fireCue();
    if (this.phase === 'intro') {
      if (t - this.phaseStart >= this.introDur) {
        this.phase = 'play';
        this.roundStart = t;
      }
    } else if (this.phase === 'result') {
      // the finished round keeps moving quietly behind the result card
      this.sub.step();
      this.sub.drainSoundEvents();
      if (t - this.resultStart >= RESULT) {
        this.resultCard = null;
        this.startRound(this.roundIndex + 1);
      }
    } else if (this.phase === 'play') {
      this.sub.measure = this.measure;
      this.sub.step();
      for (const e of this.sub.drainSoundEvents()) this.events.push({ ...e, time: e.time + this.roundStart });
      this.forwardMoments();
      if (this.sub.finished && this.subDone < 0) this.subDone = t;
      const over = (this.subDone >= 0 && t - this.subDone >= AFTER) || t - this.roundStart >= this.roundTime + 0.4;
      if (over) this.endRound();
    } else if (this.celebrateUntil > t && this.stepIndex % 60 === 0 && this.phase === 'done') {
      // keep the final sub-simulation's celebration alive under the champion banner
      this.sub.step();
      this.sub.drainSoundEvents();
    }
  }

  /**
   * The round's real moments become the tournament's (names written into the text: the tournament has no
   * per-round competitor list for the director). Lead changes after the opening and the mini-games' own
   * headlines only; the round cards already cover winners and eliminations.
   */
  private forwardMoments(): void {
    const evs = this.sub.drainEntEvents?.() ?? [];
    for (const e of evs) {
      const t = e.t + this.roundStart;
      if (e.type === 'milestone' && e.label?.startsWith('say:')) this.ent.push({ ...e, t, comps: undefined });
      else if (e.type === 'lead-change' && e.t > 6 && t - this.leadSaidAt >= 9 && this.leadSaid < 2) {
        const c = this.sub.competitors[e.comps?.[0] ?? -1];
        if (c) this.leadSaidAt = t;
        if (c) this.leadSaid++;
        if (c) this.ent.push({ type: 'milestone', t, intensity: 0.6, importance: 5, label: `say:${c.name.toUpperCase()} TAKES THE LEAD!|round ${this.roundIndex + 1}` });
      } else if (e.type !== 'winner' && e.type !== 'slowmo') this.ent.push({ type: 'milestone', t, intensity: e.intensity, importance: Math.min(3, e.importance), label: e.type }); // a moment, no headline
    }
  }

  drainEntEvents(): EntEvent[] {
    const e = this.ent;
    this.ent = [];
    return e;
  }

  advanceToStep(targetStep: number): void {
    while (this.stepIndex < targetStep) this.step();
  }

  updateLive(config: SimConfig): void {
    this.appearance = { ...config.appearance };
  }

  drainSoundEvents(): SoundEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  drawWorld(ctx: CanvasRenderingContext2D, assets: RenderAssets): void {
    this.sub.drawWorld(ctx, assets);
  }

  hud(): HudData | null {
    const h: HudData = {};
    const champ = this.resultData?.winner;
    h.rows = [...this.players]
      .sort((a, b) => (a.outTime >= 0 ? 1 : 0) - (b.outTime >= 0 ? 1 : 0) || b.points - a.points || b.wins - a.wins)
      .map((p) => ({ label: p.name, color: p.color, value: `${p.points} pts`, state: p.outTime >= 0 ? 'out' : champ === p.name ? 'win' : 'normal' }));
    const kind = this.rounds[this.roundIndex];
    h.status = this.finished ? 'Final standings' : `Round ${this.roundIndex + 1}/${this.rounds.length} · ${ROUND_TEMPLATES[kind].name}`;
    if (this.phase === 'intro') {
      const final = this.roundIndex === this.rounds.length - 1;
      const ko = this.format === 'knockout';
      const headToHead = final && this.format !== 'points' && this.active.length === 2;
      const sub = headToHead
        ? `${this.active[0].name} vs ${this.active[1].name} · winner takes all`
        : ko
          ? `${this.active.length} players · top ${this.keepAfter(this.roundIndex)} go through`
          : this.format === 'final' && this.roundIndex === this.rounds.length - 2
            ? 'top 2 on points reach the final'
            : this.roundIndex === 0
              ? `${this.rounds.length} rounds · ${this.active.length} players`
              : `${this.leader().name} leads with ${this.leader().points} pts`;
      h.roundCard = {
        kind: 'intro',
        round: this.roundIndex + 1,
        total: this.rounds.length,
        name: ROUND_TEMPLATES[kind].name,
        sub,
        final,
        t: this.time - this.phaseStart,
        dur: this.introDur,
        slamAt: this.slamAt(),
      };
    } else if (this.phase === 'result' && this.resultCard) {
      h.roundCard = { ...this.resultCard, t: this.time - this.resultStart };
      h.rows = undefined;
      h.status = undefined;
    }
    const bn = this.banner;
    const own = bn && this.time - bn.start <= bn.dur;
    if (own) {
      const age = this.time - bn.start;
      h.banner = { text: bn.text, sub: bn.sub, color: bn.color, alpha: Math.max(0, Math.min(1, age / 0.2, (bn.dur - age) / 0.4)) };
    } else if (this.phase === 'play') {
      const sb = this.sub.hud?.()?.banner;
      if (sb) h.banner = sb;
    }
    return h;
  }

  result(): SimResult | null {
    return this.resultData;
  }

  metrics(): SimMetrics {
    if (this.phase !== 'play' && this.phase !== 'intro') return this.acc;
    // include the round in progress
    const m = { ...this.acc, events: { ...this.acc.events }, samples: [...this.acc.samples] };
    const cur = this.sub.metrics();
    for (const [k, v] of Object.entries(cur.events)) if (k !== 'finish' && k !== 'win') m.events[k] = (m.events[k] ?? 0) + v;
    for (const s of cur.samples) m.samples.push({ ...s, t: s.t + this.roundStart });
    m.invalid ||= cur.invalid;
    m.maxCount = Math.max(m.maxCount, cur.maxCount);
    m.stuckShare += cur.stuckShare;
    m.stepMs += cur.stepMs;
    m.steps += cur.steps;
    return m;
  }

  stats(): SimStats {
    return { balls: this.sub.stats().balls, counterLabel: 'Round', counterValue: this.roundIndex + 1, extra: [] };
  }
}
