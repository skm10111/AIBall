import { RigidSimulation, type Competitor } from '../../engine/core/rigidSimulation';
import type { Body } from '../../engine/rigid/body';
import { circle } from '../../engine/rigid/shapes';
import { oscillate, peg, spinner, wall, zone } from '../../engine/environments/obstacles';
import type { PlinkoParams } from '../../types/settings';
import type { HudData, RenderAssets, SimConfig } from '../../types/simulation';
import { rgba } from '../../utils/color';

interface Slot {
  x0: number;
  x1: number;
  /** points, multiplier (×) or a penalty */
  value: number;
  label: string;
  color: string;
  sensor: Body;
  flash: number;
}

interface Drop {
  at: number;
  comp: number;
  x: number;
}

const BASE_POINTS = 10;

/**
 * Plinko Competition: competitors take turns dropping balls through a peg board (grid, staggered, random
 * or diamond layouts, moving pegs, spinners) into scoring slots (points, multipliers, a jackpot or
 * penalty slots). Rounds are scheduled across the video; the lowest scorer can be knocked out after each
 * round. Highest total after the last round wins.
 */
export class PlinkoSimulation extends RigidSimulation<'plinko'> {
  readonly template = 'plinko' as const;
  slots: Slot[] = [];
  bx0 = 0;
  bx1 = 0;
  top = 0;
  slotTop = 0;
  floor = 0;
  round = 0;
  rounds = 1;
  roundLen = 10;
  ballR = 14;
  landed = 0;
  private queue: Drop[] = [];
  private firstRoundAt = 0.8;
  private roundEnds: number[] = [];

  constructor(config: SimConfig<'plinko'>) {
    super(config);
    this.init();
  }

  get p(): PlinkoParams {
    return this.params;
  }

  protected setup(): void {
    const p = this.p;
    const W = this.width;
    const H = this.height;
    this.world.gravityY = Math.max(300, p.gravity);
    const boardW = Math.min(W * 0.9, H * 0.62);
    this.bx0 = (W - boardW) / 2;
    this.bx1 = this.bx0 + boardW;
    this.top = H * 0.24;
    this.slotTop = H * 0.79;
    this.floor = H * 0.9;
    this.ballR = Math.max(7, Math.min(p.ballRadius, boardW / 22));
    const r = this.ballR;
    const pegR = Math.max(5, Math.min(10, r * 0.55));
    // walls
    wall(this, this.bx0 - 8, this.top - 260, this.bx0 - 8, this.floor + 8, 16);
    wall(this, this.bx1 + 8, this.top - 260, this.bx1 + 8, this.floor + 8, 16);
    wall(this, this.bx0 - 16, this.floor + 8, this.bx1 + 16, this.floor + 8, 16);
    this.buildPegs(boardW, pegR);
    this.buildSlots(boardW);
    // rounds across the video
    const n = Math.max(2, Math.min(8, Math.floor(p.initialBalls)));
    this.makeCompetitors(n);
    const usable = this.deadline * 0.96 - this.firstRoundAt;
    this.rounds = Math.max(1, Math.min(Math.floor(p.rounds), Math.floor(usable / 6)));
    this.roundLen = usable / this.rounds;
    for (let k = 0; k < this.rounds; k++) this.roundEnds.push(this.firstRoundAt + (k + 1) * this.roundLen);
    this.scheduleRound(0);
    this.status = `Round 1/${this.rounds}`;
  }

  private buildPegs(boardW: number, pegR: number): void {
    const p = this.p;
    const r = this.ballR;
    const spacing = Math.max(r * 2.8 + pegR * 2, boardW / 13);
    const y0 = this.top + 70;
    const y1 = this.slotTop - 60;
    let rows = Math.max(4, Math.min(16, Math.floor(p.pegRows)));
    const minRow = r * 2.4 + pegR * 2;
    while (rows > 4 && (y1 - y0) / (rows - 1) < minRow) rows--;
    const rowGap = (y1 - y0) / (rows - 1);
    const cols = Math.floor(boardW / spacing);
    const lo = this.bx0 + r * 2.4 + pegR;
    const hi = this.bx1 - r * 2.4 - pegR;
    const spinnerRows = new Set<number>();
    if (p.spinners) for (let k = 2; k < rows - 1; k += 4) spinnerRows.add(k);
    for (let k = 0; k < rows; k++) {
      const y = y0 + k * rowGap;
      const moving = p.movingPegs && k % 3 === 1;
      const xs: number[] = [];
      if (p.pegLayout === 'diamond') {
        const count = Math.min(cols, k + 3);
        const w = (count - 1) * spacing;
        for (let i = 0; i < count; i++) xs.push((this.bx0 + this.bx1) / 2 - w / 2 + i * spacing);
      } else {
        const off = p.pegLayout === 'staggered' && k % 2 ? spacing / 2 : p.pegLayout === 'random' ? this.rng.range(0, spacing) : 0;
        for (let x = this.bx0 + spacing / 2 + off; x < this.bx1; x += spacing) xs.push(x + (p.pegLayout === 'random' ? this.rng.range(-0.22, 0.22) * spacing : 0));
      }
      if (spinnerRows.has(k)) {
        const sx = this.bx0 + boardW * (k % 8 === 2 ? 0.32 : 0.68);
        spinner(this, sx, y, spacing * 1.5, 10, (k % 2 ? 1 : -1) * 2.6);
        for (const x of xs) if (Math.abs(x - sx) > spacing * 1.1) this.placePeg(x, y, pegR, lo, hi, false);
        continue;
      }
      for (const x of xs) this.placePeg(x, y, pegR, lo, hi, moving);
    }
    if (p.pegLayout === 'diamond') {
      // side deflectors keep balls on the triangle
      const midX = (this.bx0 + this.bx1) / 2;
      wall(this, this.bx0, y0 + rowGap, midX - spacing * 2.2, y0 - 10, 10, 'deflector');
      wall(this, this.bx1, y0 + rowGap, midX + spacing * 2.2, y0 - 10, 10, 'deflector');
    }
  }

  private placePeg(x: number, y: number, pegR: number, lo: number, hi: number, moving: boolean): void {
    let px = x;
    if (px < lo) px = this.bx0 + pegR;
    else if (px > hi) px = this.bx1 - pegR;
    if (px < this.bx0 || px > this.bx1) return;
    if (moving && px > lo && px < hi) {
      const b = this.addKinematic(circle(pegR), px, y, { kind: 'peg', restitution: 0.55, friction: 0.15 });
      oscillate(this, b, 1, 0, Math.min(40, (hi - lo) * 0.05), 2.6, y * 0.01);
      return;
    }
    peg(this, px, y, pegR, this.p.pegShape);
  }

  private buildSlots(boardW: number): void {
    const p = this.p;
    let n = Math.max(5, Math.min(11, Math.floor(boardW / (this.ballR * 3.4))));
    if (n % 2 === 0) n--;
    const w = boardW / n;
    const mid = (n - 1) / 2;
    const jackpot = p.slotStyle === 'jackpot' ? this.rng.pick([...Array(n).keys()].filter((i) => Math.abs(i - mid) >= 1)) : -1;
    for (let i = 0; i < n; i++) {
      const x0 = this.bx0 + i * w;
      const d = Math.abs(i - mid) / Math.max(1, mid);
      let value = 0;
      let label = '';
      let color = '#4cc9f0';
      if (p.slotStyle === 'points') {
        value = [10, 20, 30, 50, 100, 200][Math.min(5, Math.round(d * 5))];
        label = String(value);
        color = d > 0.8 ? '#ffd166' : d > 0.4 ? '#06d6a0' : '#4cc9f0';
      } else if (p.slotStyle === 'multipliers') {
        value = [0.5, 1, 2, 3, 5, 10][Math.min(5, Math.round(d * 5))];
        label = `×${value}`;
        color = value >= 5 ? '#ffd166' : value >= 2 ? '#06d6a0' : '#8d99ae';
      } else if (p.slotStyle === 'jackpot') {
        value = i === jackpot ? 500 : 5 + Math.round(d * 20);
        label = i === jackpot ? 'JACKPOT' : String(value);
        color = i === jackpot ? '#ffd166' : '#4cc9f0';
      } else {
        const bad = i % 2 === 1;
        value = bad ? -40 : 20 + Math.round(d * 40);
        label = bad ? '−40' : String(value);
        color = bad ? '#ef476f' : '#06d6a0';
      }
      if (i > 0) wall(this, x0, this.slotTop, x0, this.floor, 8, 'divider');
      const sensor = zone(this, 'slot', x0 + w / 2, this.floor - 24, w - 12, 30);
      sensor.tag = i;
      this.slots.push({ x0, x1: x0 + w, value, label, color, sensor, flash: 0 });
    }
  }

  private scheduleRound(k: number): void {
    const p = this.p;
    const start = this.firstRoundAt + k * this.roundLen;
    const active = this.competitors.filter((c) => c.outTime < 0);
    const perComp = Math.max(1, Math.min(5, Math.floor(p.ballsPerRound)));
    const total = active.length * perComp;
    const window = Math.max(0.6, this.roundLen * 0.3);
    const step = window / total;
    const boardW = this.bx1 - this.bx0;
    let q = 0;
    for (let j = 0; j < perComp; j++) {
      for (const c of active) {
        const lane = (active.indexOf(c) + 0.5) / active.length;
        const x = this.bx0 + boardW * (0.2 + 0.6 * lane) + this.rng.range(-12, 12);
        this.queue.push({ at: start + 0.15 + q * step, comp: c.index, x });
        q++;
      }
    }
  }

  private score(b: Body, slot: Slot): void {
    if (b.data?.scored) return;
    const c = this.competitors[b.team];
    if (!c) return;
    const pts = this.p.slotStyle === 'multipliers' ? BASE_POINTS * slot.value : slot.value;
    c.score = Math.max(0, c.score + pts);
    b.data = { ...(b.data ?? {}), scored: 1, at: this.time };
    slot.flash = 1;
    this.landed++;
    this.emit('score', pts >= 100 || slot.label === 'JACKPOT' ? 1 : 0.6, slot.sensor.tag);
    if (slot.label === 'JACKPOT' || pts >= 100) {
      this.showBanner(slot.label === 'JACKPOT' ? 'JACKPOT!' : `+${pts}`, c.name, c.color, 1.2);
      this.burst(b.x, b.y, slot.color, 30, 520, 6);
    } else this.burst(b.x, b.y, pts < 0 ? '#ef476f' : c.color, 10, 260, 4);
  }

  protected onSensorEnter(s: Body, o: Body): void {
    if (s.kind !== 'slot' || o.type !== 'dynamic') return;
    const slot = this.slots[s.tag];
    if (slot) this.score(o, slot);
  }

  protected beforeStep(): void {
    while (this.queue.length && this.queue[0].at <= this.time) {
      const d = this.queue.shift()!;
      const c = this.competitors[d.comp];
      if (c.outTime >= 0) continue;
      const b = this.spawnObject(this.p.objectType, this.ballR, d.x, this.top - 40, {
        color: c.color,
        team: c.index,
        force: true,
        vx: this.rng.range(-30, 30),
        restitution: Math.min(0.8, this.p.bounciness),
        friction: 0.1,
      });
      if (b) {
        b.data = { born: this.time, still: 0 };
        this.emit('press', 0.3, d.comp);
      }
    }
  }

  protected afterStep(dt: number): void {
    for (const s of this.slots) if (s.flash > 0) s.flash -= dt * 2;
    for (const b of this.objs) {
      if (b.data?.scored) {
        if (this.time - Number(b.data.at) > 1.2) this.removeObject(b);
        continue;
      }
      // anti-stuck: a ball resting on a peg gets a small sideways nudge
      if (b.speed < 15) {
        const still = Number(b.data?.still ?? 0) + dt;
        if (b.data) b.data.still = still;
        if (still > 0.8) {
          if (b.data) b.data.still = 0;
          b.vx += (this.rng.next() < 0.5 ? -1 : 1) * 140;
          b.vy -= 60;
        }
      } else if (b.data) b.data.still = 0;
    }
    if (this.finished || this.round >= this.rounds) return;
    if (this.time >= this.roundEnds[this.round]) this.endRound();
  }

  /** remaining balls of the round are scored by the slot beneath them */
  private endRound(): void {
    for (const b of this.objs) {
      if (b.data?.scored) continue;
      const slot = this.slots.find((s) => b.x >= s.x0 && b.x < s.x1) ?? this.slots[Math.floor(this.slots.length / 2)];
      this.score(b, slot);
    }
    this.queue = [];
    const k = this.round;
    this.round++;
    const ranked = this.ranking().filter((c) => c.outTime < 0);
    if (this.round >= this.rounds) {
      const w = ranked[0];
      this.finish(w, `${Math.round(w.score)} points`);
      return;
    }
    if (this.p.eliminateLowest && ranked.length > 2) {
      const low = ranked[ranked.length - 1];
      this.eliminate(low);
    } else {
      this.showBanner(`Round ${k + 1} done`, `${ranked[0].name} leads`, ranked[0].color, 1.4);
    }
    this.emit('checkpoint', 0.8, this.round);
    this.status = `Round ${this.round + 1}/${this.rounds}`;
    this.scheduleRound(this.round);
  }

  protected competitorValue(c: Competitor): string {
    return c.outTime >= 0 ? 'OUT' : String(Math.round(c.score));
  }

  protected counter() {
    return { label: 'Balls landed', value: this.landed };
  }

  hud(): HudData | null {
    const h = super.hud() ?? {};
    h.rowsTitle = 'Score';
    return h;
  }

  protected drawEnvironment(ctx: CanvasRenderingContext2D, assets: RenderAssets): void {
    void assets;
    const fontSize = Math.max(16, Math.min(30, (this.slots[0]?.x1 - this.slots[0]?.x0) * 0.3));
    for (const s of this.slots) {
      ctx.fillStyle = rgba(s.color, 0.18 + Math.max(0, s.flash) * 0.5);
      ctx.fillRect(s.x0, this.slotTop, s.x1 - s.x0, this.floor - this.slotTop);
      ctx.fillStyle = s.color;
      ctx.font = `bold ${s.label.length > 4 ? fontSize * 0.6 : fontSize}px Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(s.label, (s.x0 + s.x1) / 2, this.floor + 40);
    }
    // drop lanes
    const active = this.competitors.filter((c) => c.outTime < 0);
    const boardW = this.bx1 - this.bx0;
    active.forEach((c, i) => {
      const x = this.bx0 + boardW * (0.2 + (0.6 * (i + 0.5)) / active.length);
      ctx.fillStyle = c.color;
      ctx.beginPath();
      ctx.moveTo(x - 14, this.top - 90);
      ctx.lineTo(x + 14, this.top - 90);
      ctx.lineTo(x, this.top - 66);
      ctx.closePath();
      ctx.fill();
    });
    this.drawFixedBodies(ctx);
  }
}
