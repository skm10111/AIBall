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
import { calculate, FIRST_FINISH_ID, isImportant, RARITY_COLOR, RARITY_RANK, skill, type CalcStep } from '../power-quest/skills';
import { drawTrophy, fitText, PowerQuestSimulation, type Cue, type RaceTalkKind } from '../power-quest/simulation';
import type { PlannedConversation } from '../power-quest/dialogue';
import { raceExchange } from './exchanges';
import type { SimConfig, SoundEvent } from '../../types/simulation';
import type { SmartEpisodeSpec, SpecLine } from '../../smart/types';
import { arenaState, gapLine, shareRanks, planSimultaneous, simultaneousBudget, type ArenaFighter, type ArenaState, type SimultaneousPlan } from './calc';

/** the opening starts at once: a character is on screen from the first frame */
const OPENING = 0.15;
/** shares of the ending: victory, reaction, cliffhanger */
const PHASE = [0.31, 0.64] as const;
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
    });
  }

  sounds(): SoundEvent[] {
    // the text appears almost at once: a few soft keystrokes per line instead of one per letter
    const out = super.sounds().filter((e) => e.type !== 'type');
    this.lines.forEach((l, i) => {
      for (let k = 0; k < 3; k++) out.push({ type: 'type', time: l.t0 + ((l.typeEnd - l.t0) * k) / 3, intensity: 0.75, variant: (k + i) % 4 });
    });
    this.lines.forEach((l, i) => {
      const s = this.extra[i]?.sound;
      if (!s) return;
      const map = { cheer: ['win', 0.35, 2], sting: ['break', 0.5, 1], boing: ['press', 0.6, 3], chime: ['checkpoint', 0.6, 6] } as const;
      const [type, intensity, variant] = map[s];
      out.push({ type, time: l.t0 + 0.05, intensity, variant });
    });
    return out.sort((a, b) => a.time - b.time);
  }
}

export class SmartPowerGridSimulation extends PowerQuestSimulation {
  sim: SimultaneousPlan | null = null;

  /** texts the race exchanges have used this race, so no exchange line repeats */
  private exchangeUsed = new Set<string>();

  constructor(config: SimConfig<'power-quest'>) {
    super(config);
    this.overtakeTalk = true;
  }

  /**
   * The race board, made for a phone screen: one row per character in a fixed order, the live power as the
   * big number with its power rank (gold for the leader), and the track position as a separate, smaller tag so
   * crossing the line first is never confused with having the most power.
   */
  protected drawInventory(ctx: CanvasRenderingContext2D, t: number): void {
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
    const mystery = !!this.p.mysteryPower;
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
    ctx.fillText('POWER', x0 + w - 18, y0 + n * rowH + 18);
  }

  /** two-character reactions to real race events (overtake, legendary, curse, first finish, gaps) */
  protected raceExchange(kind: RaceTalkKind, hero: number, other: number, pick: (n: number) => number): PlannedConversation | null {
    const a = this.cast[hero];
    const b = this.cast[other];
    return a && b ? raceExchange(kind, a, b, pick, this.exchangeUsed) : null;
  }

  get spec(): SmartEpisodeSpec {
    return this.p.smart!;
  }

  /** leaves room for slow motion, so the ending is never cut by the video length */
  protected timelineSeconds(): number {
    return this.duration - (this.cinema.slowMotion ? this.cinema.slowMaxSeconds + 0.6 : 0.6);
  }

  protected calcBudget(_n: number, k: number): number {
    return simultaneousBudget(k);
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
    const plan = planSimultaneous(results, at, this.endSim - this.celebSeconds - at, this.p.startPower);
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
    cues.push({ t: this.ceremonyEnd, fn: () => this.emit('win', 1, 1) });
    // the ending's beats: reaction and cliffhanger
    const ce = this.celebSeconds;
    cues.push({ t: this.ceremonyEnd + ce * PHASE[0], fn: () => this.emit('press', 0.5, 2) });
    cues.push({ t: this.ceremonyEnd + ce * PHASE[1], fn: () => this.emit('cue', 0.9, 5) });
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
    // the four fighters in fixed places (Rex, Carlos / Robin, Joye): positions never change with the ranking
    const n = st.fighters.length;
    const cols = land ? n : 2;
    const rows = Math.ceil(n / cols);
    const top = land ? 150 : 260;
    const bottom = H - (land ? 120 : 250);
    const cw = W / cols;
    const ch = (bottom - top) / rows;
    const maxAbs = Math.max(1, ...this.calc.map((c) => Math.abs(c.final)), ...st.fighters.map((f) => Math.abs(f.shown)));
    const order = [...st.fighters].sort((a, b) => a.ci - b.ci);
    order.forEach((f, i) => this.drawFighter(ctx, t, f, st, (i % cols) * cw, top + Math.floor(i / cols) * ch, cw, ch, maxAbs));
    // the top two and the real gap between them
    this.drawGapBar(ctx, st, W / 2, H - (land ? 60 : 150), Math.min(W - 80, 900));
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
      const name = this.heroes[st.leaders[0]].comp.name.toUpperCase();
      color = this.heroes[st.leaders[0]].comp.color;
      if (st.leaderChangeAge >= 0 && st.leaderChangeAge < 1.2) {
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

  /** one fighter: big character, name, the animated power (the main number), rank, the skill applied now */
  private drawFighter(ctx: CanvasRenderingContext2D, t: number, f: ArenaFighter, st: ArenaState, x: number, y: number, w: number, h: number, maxAbs: number): void {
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
    const cx = x + w / 2;
    const r = Math.min(w * 0.24, h * 0.2, land ? 120 : 140);
    const cy = y + r + (land ? 30 : 40);
    // mood from what really happens
    let mood: Mood = f.leader ? 'smug' : 'normal';
    if (s && fresh > 0) mood = neg || s.activation === 'conflict' ? 'shock' : special || legendary ? 'happy' : mood;
    if (reveal) mood = winner ? 'happy' : last ? 'angry' : 'normal';
    ctx.save();
    if (reveal && !winner) ctx.globalAlpha *= 0.78;
    // leader / winner halo
    if (f.leader || winner) {
      const hr = r * (1.45 + 0.05 * Math.sin(t * 6));
      const g = ctx.createRadialGradient(cx, cy, r * 0.6, cx, cy, hr);
      g.addColorStop(0, withAlpha(winner ? '#ffd84d' : color, 0.55));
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
      ctx.lineWidth = big ? 14 : 8;
      ctx.beginPath();
      ctx.arc(cx, cy, r * (1.05 + (1 - fresh) * (big ? 0.9 : 0.5)), 0, Math.PI * 2);
      ctx.stroke();
      if (big) {
        ctx.fillStyle = withAlpha(ec, 0.8 * fresh);
        for (let k = 0; k < 12; k++) {
          const a = (k / 12) * Math.PI * 2 + f.ci;
          const d = r * (1.2 + (1 - fresh) * 1.1);
          ctx.beginPath();
          ctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 7 * fresh + 2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    // shake on a loss of power
    const shake = s && neg && f.stepAge < 0.35 ? Math.sin(f.stepAge * 70) * 8 * (1 - f.stepAge / 0.35) : 0;
    const bounce = winner ? Math.abs(Math.sin(revAge * 5)) * 16 : 0;
    drawCharacter(ctx, this.cast[f.ci], cx + shake, cy - bounce, r, { body: true, t, mood, talk: 0, props: true });
    if (f.leader && !reveal) drawCrown(ctx, cx, cy - r - 18, r * 0.55);
    if (winner) drawCrown(ctx, cx, cy - r - 18 - bounce, r * 0.65);
    // rank badge
    const bx = cx - r - (land ? 34 : 44);
    const by = y + (land ? 34 : 44);
    const br = reveal ? (land ? 34 : 40) : land ? 24 : 28;
    ctx.fillStyle = winner ? '#ffd84d' : reveal ? '#ffffff' : withAlpha(color, 0.9);
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#140c22';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold ${Math.round(br * 1.05)}px Arial, sans-serif`;
    ctx.fillText(`#${f.rank}`, bx, by + 2);
    // name
    let ty = cy + r + (land ? 34 : 42);
    ctx.font = `bold ${land ? 34 : 40}px Arial, sans-serif`;
    ctx.fillStyle = color;
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(0,0,0,0.7)';
    ctx.strokeText(hero.comp.name.toUpperCase(), cx, ty);
    ctx.fillText(hero.comp.name.toUpperCase(), cx, ty);
    // the power: the biggest number on screen
    ty += land ? 58 : 74;
    const fz = Math.round((land ? 66 : 84) * (1 + 0.16 * f.pulse));
    ctx.font = `bold ${fz}px Arial, sans-serif`;
    ctx.lineWidth = 8;
    ctx.strokeText(f.shown.toLocaleString('en-US'), cx, ty);
    ctx.fillStyle = winner ? '#ffd84d' : f.pulse > 0 ? (neg ? '#ff8080' : '#9dffc4') : '#ffffff';
    ctx.fillText(f.shown.toLocaleString('en-US'), cx, ty);
    // progress bar
    ty += land ? 46 : 56;
    const bw = Math.min(w - 60, 380);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.beginPath();
    ctx.roundRect(cx - bw / 2, ty - 7, bw, 14, 7);
    ctx.fill();
    ctx.fillStyle = winner ? '#ffd84d' : color;
    ctx.beginPath();
    ctx.roundRect(cx - bw / 2, ty - 7, Math.max(14, (bw * Math.max(0, f.shown)) / maxAbs), 14, 7);
    ctx.fill();
    // the step being applied: icon, name, its real change
    ty += land ? 44 : 56;
    if (s && !reveal) this.drawStepChip(ctx, s, cx, ty, Math.min(w - 24, 470), f.stepAge);
    else if (f.done && !reveal && st.phase !== 'intro') {
      ctx.font = `600 ${land ? 24 : 28}px Arial, sans-serif`;
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.fillText('✓ CALCULATED', cx, ty);
    }
    ctx.restore();
  }

  /** the skill applied now, with its real effect (+N / −N, combo, conflict, legendary) */
  private drawStepChip(ctx: CanvasRenderingContext2D, s: CalcStep, cx: number, cy: number, maxW: number, age: number): void {
    const land = this.landscape;
    const u = Math.min(1, age / 0.18);
    const d = s.after - s.before;
    const tag =
      s.activation === 'combo'
        ? 'COMBO!'
        : s.activation === 'conflict'
          ? 'CONFLICT!'
          : s.activation === 'warded'
            ? 'BLOCKED'
            : s.skill.rarity === 'legendary' || s.skill.rarity === 'mythical'
              ? s.skill.rarity.toUpperCase()
              : '';
    const name = s.skill.id === FIRST_FINISH_ID ? 'First finish' : s.skill.name;
    const val = `${d >= 0 ? '+' : '−'}${Math.abs(d).toLocaleString('en-US')}`;
    const h = land ? 58 : 70;
    ctx.save();
    ctx.globalAlpha *= u;
    ctx.translate(cx, cy);
    ctx.scale(0.85 + 0.15 * u, 0.85 + 0.15 * u);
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
    const a = st.fighters.find((f) => f.ci === st.first)!;
    const b = st.fighters.find((f) => f.ci === st.second)!;
    const ha = this.heroes[a.ci].comp;
    const hb = this.heroes[b.ci].comp;
    const g = gapLine(st.gap, a.settled, st.decided);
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
    ctx.fillText(`${ha.name.toUpperCase()} ${a.settled.toLocaleString('en-US')}`, cx - w / 2 + 28, cy - h * 0.2);
    ctx.textAlign = 'right';
    ctx.fillStyle = hb.color;
    ctx.fillText(`${hb.name.toUpperCase()} ${b.settled.toLocaleString('en-US')}`, cx + w / 2 - 28, cy - h * 0.2);
    ctx.textAlign = 'center';
    ctx.font = `bold ${land ? 32 : 40}px Arial, sans-serif`;
    ctx.fillStyle = g.close ? '#ffd84d' : '#ffffff';
    ctx.fillText(g.close || st.gap === 0 ? g.text : `${ha.name.toUpperCase()} ${g.text}`, cx, cy + h * 0.24);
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
    const p1 = ce * PHASE[0];
    const p2 = ce * PHASE[1];
    const scene = age < p1 ? 0 : age < p2 ? 1 : 2;
    const start = scene === 0 ? 0 : scene === 1 ? p1 : p2;
    const span = scene === 0 ? p1 : scene === 1 ? p2 - p1 : ce - p2;
    const local = age - start;
    // a quick dip between scenes (never to black)
    const dip = scene > 0 ? Math.max(0, 1 - local / 0.18) : 0;
    ctx.save();
    ctx.globalAlpha = 1 - dip * 0.85;
    if (scene === 0 || (scene === 1 && !spec.reaction.length)) this.drawVictory(ctx, t, scene === 0 ? age : local + p1, scene === 0 ? p1 : p2, spec);
    else if (scene === 1) this.drawConversation(ctx, t, local, span, spec.reaction);
    else this.drawCliffhanger(ctx, t, local, span, spec);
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
    bg.addColorStop(0, '#1b0f3d');
    bg.addColorStop(0.6, '#2a1352');
    bg.addColorStop(1, '#0a0618');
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
        talk: age > 0.35 && age < 1.4 ? 0.3 + 0.4 * Math.abs(Math.sin(t * 18)) : 0,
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
    if (l && age > 0.3) this.drawBubble(ctx, l, tx, ty + (land ? 130 : 150), land ? W * 0.55 : W - 90, age - 0.3, 'none');
    // the final ranking
    const ranks = [...this.calc].sort((a, b) => b.final - a.final);
    const y0 = land ? H - 70 : H - 150;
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
    const weights = shown.map((l) => 0.6 + l.text.length / 40);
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
    const long = shown.some((l) => l.text.length > (land ? 70 : 46));
    const layout: 'pair' | 'close' = speakers.length === 2 && !long ? 'pair' : 'close';
    const floor = H * (land ? 0.78 : 0.7);
    if (layout === 'pair') {
      const r = land ? H * 0.17 : W * 0.2;
      const left = speakers[0];
      const right = speakers[1];
      const xs = land ? [W * 0.3, W * 0.7] : [W * 0.27, W * 0.73];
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

  private drawCliffhanger(ctx: CanvasRenderingContext2D, t: number, age: number, span: number, spec: SmartEpisodeSpec): void {
    const W = this.width;
    const H = this.height;
    const land = this.landscape;
    void span;
    const u = Math.min(1, age / 0.2);
    ctx.save();
    ctx.globalAlpha = u;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // a question, not an episode number (reads the same in episode 3 or 300)
    const ly = land ? 90 : 170;
    ctx.font = 'bold 46px Arial, sans-serif';
    const lw = ctx.measureText('WHAT HAPPENS NEXT?').width + 80;
    ctx.fillStyle = '#ffd84d';
    ctx.beginPath();
    ctx.roundRect(W / 2 - lw / 2, ly - 42, lw, 84, 42);
    ctx.fill();
    ctx.fillStyle = '#140c22';
    ctx.fillText('WHAT HAPPENS NEXT?', W / 2, ly + 2);
    ctx.restore();
    // the character it is about, large
    const ch = this.cast[spec.cliffhanger.speaker];
    const r = land ? H * 0.22 : W * 0.26;
    const cx = land ? W * 0.25 : W / 2;
    const cy = land ? H * 0.58 : H * 0.42;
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
    let rows = wrap(ctx, spec.cliffhanger.text.toUpperCase().split(/\s+/), maxW);
    while (rows.length > 3 && fz > 52) {
      fz -= 6;
      ctx.font = `bold ${fz}px Arial, sans-serif`;
      rows = wrap(ctx, spec.cliffhanger.text.toUpperCase().split(/\s+/), maxW);
    }
    const lh = fz * 1.12;
    ctx.save();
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
    this.drawFollow(ctx, W / 2, land ? H * 0.88 : H * 0.855, age - 0.7);
  }

  /** the end card's call to action: a pulsing FOLLOW button with a bell, so viewers know what to do next */
  private drawFollow(ctx: CanvasRenderingContext2D, cx: number, cy: number, age: number): void {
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
    ctx.font = `bold ${land ? 32 : 38}px Arial, sans-serif`;
    ctx.lineWidth = 7;
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    const sub = 'FOR THE NEXT RACE!';
    const sy = cy + bh / 2 + (land ? 40 : 50);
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
