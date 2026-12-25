import { RigidSimulation } from '../../engine/core/rigidSimulation';
import type { Manifold } from '../../engine/rigid/collide';
import type { Body } from '../../engine/rigid/body';
import { box, circle } from '../../engine/rigid/shapes';
import { RigidWorld } from '../../engine/rigid/world';
import { drawZone, gate, peg, wall } from '../../engine/environments/obstacles';
import { cloneObject } from '../../engine/mechanics/mechanics';
import { drawObjects } from '../../engine/objects/draw';
import { glowStroke } from '../../engine/renderer/glow';
import type { ChainReactionParams } from '../../types/settings';
import type { HudData, RenderAssets, SimConfig } from '../../types/simulation';
import { mixHex, rgba } from '../../utils/color';

export type StageKind = 'dominoes' | 'ramp' | 'multiply' | 'wave' | 'finale';

const NEUTRAL = '#9aa3b5';
const TRANSIT = 1.7;
const STAGE_NAMES: Record<StageKind, string> = { dominoes: 'domino run', ramp: 'marble run', multiply: 'multiplier gates', wave: 'colour wave', finale: 'the finale' };

interface Stage {
  index: number;
  kind: StageKind;
  ox: number;
  x0: number;
  x1: number;
  top: number;
  bot: number;
  d: number;
  bodies: Body[];
  pipe: { x: number; y: number };
  /** where the output switch / wire leaves the stage */
  out: { x: number; y: number };
  built: boolean;
  started: boolean;
  startTime: number;
  done: boolean;
  doneTime: number;
  forced: boolean;
  ball: Body | null;
  /** every starter ball dropped this stage (escalation drops a volley) */
  starters: Body[];
  /** starter balls still to drop, and when the next one falls */
  queue: number;
  nextDrop: number;
  retries: number;
  dominoes: Body[];
  pads: Body[];
  gates: Array<{ body: Body; factor: number; bit: number }>;
  expected: number;
  binned: number;
  tray: Body[];
  converted: number;
  waveColor: string;
  pinata: Body | null;
  blocks: Body[];
  floodGate: Body | null;
  floodOpenAt: number;
  labels: Array<{ x: number; y: number; text: string; color: string }>;
}

/**
 * Chain Reaction: a multi-stage contraption. Every stage starts with a ball dropping from a pipe and
 * ends by pressing a switch that wakes the next stage: domino runs, marble ramps with sliding gates,
 * multiplier gates, a colour wave through a tray of balls, and a finale (tower, burst or flood).
 * The camera pans from stage to stage; stages are paced to the video length.
 */
export class ChainReactionSimulation extends RigidSimulation<'chain-reaction'> {
  readonly template = 'chain-reaction' as const;
  stages: Stage[] = [];
  /** index of the stage in progress (−1 before the first) */
  stage = -1;
  finaleFired = false;
  reactions = 0;
  scenery: Body[] = [];
  private planned: number[] = [];
  private slot = 5;
  private nextStart = 0.8;
  private finishAt = Infinity;
  private wirePulse: Array<{ from: number; t: number }> = [];
  /** visible booster strips (tower finale) */
  private zones: Body[] = [];

  constructor(config: SimConfig<'chain-reaction'>) {
    super(config);
    this.init();
  }

  /** stages completed by the fallback helper instead of their own reaction (preflight rejects these runs) */
  get forcedStages(): number {
    return this.stages.filter((s) => s.forced).length;
  }

  get p(): ChainReactionParams {
    return this.params;
  }

  protected setup(): void {
    const p = this.p;
    this.world.gravityY = p.gravity;
    const S = Math.max(3, Math.min(6, Math.floor(p.stageCount)));
    const kinds: StageKind[] = [];
    const pool: StageKind[] = [];
    if (p.dominoes) pool.push('dominoes');
    pool.push('ramp');
    if (p.multiplier) pool.push('multiply');
    if (p.colorWave) pool.push('wave');
    const order = [...pool];
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng.next() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    for (let i = 0; i < S - 1; i++) kinds.push(order[i % order.length]);
    kinds.push('finale');
    const W = this.width;
    const H = this.height;
    const portrait = H > W;
    for (let i = 0; i < S; i++) {
      const ox = i * W;
      const x0 = ox + W * 0.05;
      const x1 = ox + W * 0.95;
      // escalation: larger parts (mobile-first), stage area starts higher (the hook card fades by then)
      const esc = !!p.escalate;
      const top = H * (portrait ? (esc ? 0.2 : 0.24) : 0.17);
      const bot = H * 0.93;
      const d = Math.min(x1 - x0, bot - top) / (esc ? 11.5 : 14);
      this.stages.push({
        index: i,
        kind: kinds[i],
        ox,
        x0,
        x1,
        top,
        bot,
        d,
        bodies: [],
        pipe: { x: x0 + d, y: top + d },
        out: { x: x1 - d, y: top },
        built: false,
        started: false,
        startTime: -1,
        done: false,
        doneTime: -1,
        forced: false,
        ball: null,
        starters: [],
        queue: 0,
        nextDrop: 0,
        retries: 0,
        dominoes: [],
        pads: [],
        gates: [],
        expected: 1,
        binned: 0,
        tray: [],
        converted: 0,
        waveColor: this.palette[i % this.palette.length],
        pinata: null,
        blocks: [],
        floodGate: null,
        floodOpenAt: -1,
        labels: [],
      });
    }
    // pacing: the finale starts at ~75% of the objective window
    this.slot = Math.max(3, (this.deadline * 0.78 - 0.8) / S);
    for (let i = 0; i < S; i++) this.planned.push(0.8 + i * this.slot);
    this.nextStart = this.planned[0];
    this.build(this.stages[0]);
    this.build(this.stages[1]);
    this.status = `Stage 0/${S}`;
  }

  // ---- body helpers (every body belongs to a stage for clean-up) ------------------------------------------
  private own<B extends Body>(st: Stage, b: B): B {
    st.bodies.push(b);
    return b;
  }

  private floor(st: Stage, xa: number, xb: number, ys: number, kind = 'wall'): Body {
    return this.own(st, wall(this, xa, ys + 8, xb, ys + 8, 16, kind));
  }

  private ramp(st: Stage, xa: number, ya: number, xb: number, yb: number): Body {
    return this.own(st, wall(this, xa, ya, xb, yb, 14, 'wall'));
  }

  private piece(
    st: Stage,
    kind: 'circle' | 'square',
    r: number,
    x: number,
    y: number,
    o: { shape?: ReturnType<typeof box>; color?: string; density?: number; friction?: number; restitution?: number; team?: number } = {},
  ): Body | null {
    const b = this.spawnObject(kind, r, x, y, { ...o, force: true, linearDamping: 0.01 });
    if (!b) return null;
    // starts as scenery until something moves it
    this.objs.pop();
    b.data = { restT: 0, stage: st.index };
    this.scenery.push(b);
    st.bodies.push(b);
    return b;
  }

  private pad(st: Stage, x: number, ys: number, w: number, kind = 'pad'): Body {
    const s = this.own(st, this.addSensor(box(w, 18), x, ys - 9, kind));
    s.data = { stage: st.index };
    st.pads.push(s);
    return s;
  }

  // ---- stage construction -------------------------------------------------------------------------------
  private build(st: Stage): void {
    if (st.built) return;
    st.built = true;
    const { x0, x1, top, bot, d } = st;
    // frame: side walls + floor
    this.own(st, wall(this, x0, top - d, x0, bot, 16));
    this.own(st, wall(this, x1, top - d, x1, bot, 16));
    this.floor(st, x0, x1, bot);
    switch (st.kind) {
      case 'dominoes':
        this.buildDominoes(st);
        break;
      case 'ramp':
        this.buildRamps(st);
        break;
      case 'multiply':
        this.buildMultiply(st);
        break;
      case 'wave':
        this.buildWave(st);
        break;
      case 'finale':
        this.buildFinale(st);
        break;
    }
    void d;
  }

  private dominoRow(st: Stage, xa: number, xb: number, ys: number, color: string): Body[] {
    const d = st.d;
    const hd = d * 1.15;
    const wd = hd * 0.2;
    const sp = hd * 0.58;
    const out: Body[] = [];
    const dir = xb > xa ? 1 : -1;
    // spread evenly so the last domino sits exactly at xb (it must reach the next element)
    const n = Math.max(3, Math.floor(Math.abs(xb - xa) / sp) + 1);
    const step = Math.abs(xb - xa) / (n - 1);
    for (let i = 0; i < n; i++) {
      const b = this.piece(st, 'square', 0, xa + dir * i * step, ys - hd / 2 - 0.3, {
        shape: box(wd, hd),
        color: mixHex(color, '#ffffff', (i % 4) * 0.08),
        density: 1,
        friction: 0.6,
        restitution: 0.02,
      });
      if (b) {
        b.kind = 'domino';
        out.push(b);
      }
    }
    return out;
  }

  private buildDominoes(st: Stage): void {
    const { x0, x1, top, bot, d } = st;
    const twoRows = this.slot > 7.5 && this.rng.next() < 0.75;
    // domino count paced to the stage slot (~0.2 s per domino)
    const maxN = Math.max(6, Math.floor((this.slot - 2) / (twoRows ? 0.4 : 0.2)));
    const sp = d * 1.15 * 0.58;
    const col = this.colorRng.pick(this.palette);
    if (twoRows) {
      const y1 = top + (bot - top) * 0.42;
      const y2 = bot;
      const floorEnd = x1 - 2.2 * d;
      this.ramp(st, x0, y1 - 2.2 * d, x0 + 3.2 * d, y1);
      this.floor(st, x0 + 3.2 * d, floorEnd, y1);
      st.pipe = { x: x0 + 0.6 * d, y: y1 - 3.4 * d };
      // transfer ball right at the ledge, inside the reach of the last domino
      const ballX = floorEnd - 0.12 * d;
      const lastX = ballX - d * 1.15 * 0.75;
      st.dominoes.push(...this.dominoRow(st, Math.max(x0 + 3.9 * d, lastX - maxN * sp), lastX, y1, col));
      this.piece(st, 'circle', d * 0.34, ballX, y1 - d * 0.34 - 0.5, { color: '#ffd166', density: 1.2, restitution: 0.2 });
      this.ramp(st, x1, y1 + 1.1 * d, x1 - 3.1 * d, y2);
      st.dominoes.push(...this.dominoRow(st, Math.min(x1 - 3.7 * d, x0 + 2.2 * d + maxN * sp), x0 + 2.2 * d, y2, mixHex(col, '#ffffff', 0.25)));
      if (this.p.switches) this.pad(st, x0 + 1.1 * d, y2, 1.4 * d);
      st.out = { x: x0 + 1.1 * d, y: y2 };
    } else {
      const y1 = bot;
      this.ramp(st, x0, y1 - 2.4 * d, x0 + 3.4 * d, y1);
      st.pipe = { x: x0 + 0.6 * d, y: y1 - 3.6 * d };
      st.dominoes.push(...this.dominoRow(st, Math.max(x0 + 4.1 * d, x1 - 2.2 * d - maxN * sp), x1 - 2.2 * d, y1, col));
      if (this.p.switches) this.pad(st, x1 - 1.1 * d, y1, 1.4 * d);
      st.out = { x: x1 - 1.1 * d, y: y1 };
    }
  }

  private buildRamps(st: Stage): void {
    const { top, bot, d } = st;
    const sh = bot - top;
    // a marble-run column (narrower than wide frames so a ramp takes ~3 s)
    const cx = (st.x0 + st.x1) / 2;
    const half = Math.min((st.x1 - st.x0) / 2, 6.5 * d);
    const x0 = cx - half;
    const x1 = cx + half;
    if (x0 > st.x0 + d) {
      this.own(st, wall(this, x0, top - d, x0, bot, 16));
      this.own(st, wall(this, x1, top - d, x1, bot, 16));
    }
    const n = Math.max(2, Math.min(5, Math.floor(sh / (3.4 * d)), Math.round(this.slot / (this.p.platforms ? 4.5 : 3.6))));
    const gapW = 1.9 * d;
    const gapY = (sh - 2.6 * d) / n;
    const drop = Math.min(gapY * 0.6, (x1 - x0) * 0.28);
    let cupX = 0;
    let cupY = 0;
    for (let k = 0; k < n; k++) {
      const y = top + 1.6 * d + k * gapY;
      if (k % 2 === 0) {
        this.ramp(st, x0, y, x1 - gapW, y + drop);
        if (this.p.platforms && k < n - 1 && k % 2 === 0) {
          const g = gate(this, x1 - gapW / 2, y + drop + 0.9 * d, gapW, 12, -gapW * 1.05, 0, 2.4, 1.0, this.rng.range(0, 2), this.appearance.boundaryColor);
          this.own(st, g);
        }
        cupX = x1 - gapW / 2;
      } else {
        this.ramp(st, x1, y, x0 + gapW, y + drop);
        if (this.p.platforms && k < n - 1) {
          const g = gate(this, x0 + gapW / 2, y + drop + 0.9 * d, gapW, 12, gapW * 1.05, 0, 2.8, 1.0, this.rng.range(0, 2), this.appearance.boundaryColor);
          this.own(st, g);
        }
        cupX = x0 + gapW / 2;
      }
      cupY = y + drop;
    }
    st.pipe = { x: x0 + 0.8 * d, y: top + 0.4 * d };
    // the cup: the whole drop below the last ramp end counts, a tall wall keeps the ball in
    const cupTop = cupY + 0.9 * d;
    const cupH = Math.max(1.2 * d, bot - cupTop);
    const cup = this.own(st, this.addSensor(box(gapW, cupH), cupX, bot - cupH / 2, 'cup'));
    cup.data = { stage: st.index };
    const side = cupX > (x0 + x1) / 2 ? -1 : 1;
    this.own(st, wall(this, cupX + side * (gapW / 2 + 8), Math.max(cupTop, bot - 3 * d), cupX + side * (gapW / 2 + 8), bot, 12));
    st.out = { x: cupX, y: bot - 1.6 * d };
    if (this.p.switches) st.pads.push(cup);
  }

  private buildMultiply(st: Stage): void {
    const { x0, x1, top, bot, d } = st;
    const cx = (x0 + x1) / 2;
    const sh = bot - top;
    const G = this.slot > 7 ? 3 : 2;
    const factors = G === 3 ? [2, 3, 2] : [2, this.rng.pick([2, 3])];
    st.expected = factors.reduce((a, b) => a * b, 1);
    const gw = (x1 - x0) * 0.82;
    for (let k = 0; k < G; k++) {
      const y = top + sh * (0.2 + (0.55 * k) / Math.max(1, G - 1));
      const g = this.own(st, this.addSensor(box(gw, 16), cx, y, 'xgate'));
      g.data = { stage: st.index };
      st.gates.push({ body: g, factor: factors[k], bit: 1 << k });
      st.labels.push({ x: cx, y: y - 0.55 * d, text: `×${factors[k]}`, color: this.palette[(k + st.index) % this.palette.length] });
      // pegs below each gate scatter the copies
      const py = y + sh * 0.09;
      const cols = Math.max(3, Math.floor(gw / (1.7 * d)));
      for (let i = 0; i < cols; i++) {
        const px = cx - gw / 2 + ((i + (k % 2 ? 0.5 : 0.25)) / cols) * gw;
        this.own(st, peg(this, px, py, d * 0.17, 'circle', this.appearance.boundaryColor));
      }
    }
    const bin = this.own(st, this.addSensor(box(x1 - x0 - 30, 1.6 * d), cx, bot - 0.8 * d, 'bin'));
    bin.data = { stage: st.index };
    st.pipe = { x: cx + this.rng.range(-0.6, 0.6) * d, y: top + 0.2 * d };
    st.out = { x: x1 - d, y: bot - 1.6 * d };
  }

  private buildWave(st: Stage): void {
    const { x0, x1, bot, d, top } = st;
    const cx = (x0 + x1) / 2;
    const tw = Math.min((x1 - x0) * 0.82, 13 * d);
    const ys = bot;
    this.own(st, wall(this, cx - tw / 2, ys - 4.2 * d, cx - tw / 2, ys, 14));
    this.own(st, wall(this, cx + tw / 2, ys - 4.2 * d, cx + tw / 2, ys, 14));
    const r = d * 0.3;
    const cols = Math.max(4, Math.min(16, Math.floor((tw - 20) / (2 * r + 1))));
    // escalation: later trays are fuller
    const baseRows = this.slot > 7 ? 5 : 4;
    // escalation: later trays get an extra row while the tray stays within ~72 balls (object budget)
    const rows = baseRows + (this.p.escalate && cols * (baseRows + 1) <= 72 ? Math.min(1, Math.floor(st.index / 2)) : 0);
    const startX = cx - ((cols - 1) * (2 * r + 1)) / 2;
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const b = this.piece(st, 'circle', r, startX + i * (2 * r + 1), ys - r - 0.3 - j * (2 * r + 0.4), {
          color: NEUTRAL,
          density: 1,
          restitution: 0.45,
          friction: 0.2,
          team: 0,
        });
        if (b) {
          b.kind = this.p.objectType === 'square' ? 'circle' : b.kind;
          st.tray.push(b);
        }
      }
    }
    st.pipe = { x: cx + this.rng.range(-1.5, 1.5) * d, y: top + 0.3 * d };
    st.out = { x: x1 - d, y: ys - 4.2 * d };
  }

  private buildFinale(st: Stage): void {
    const { x0, x1, top, bot, d } = st;
    const cx = (x0 + x1) / 2;
    const sh = bot - top;
    const f = this.p.finale;
    if (f === 'tower') {
      this.ramp(st, x0, top + 2.2 * d, x0 + (x1 - x0) * 0.4, bot);
      st.pipe = { x: x0 + 0.7 * d, y: top + 0.6 * d };
      const bx = x0 + (x1 - x0) * (this.p.escalate ? 0.75 : 0.72);
      const u = d * 0.85;
      const rows = this.slot > 7 ? 6 : 5;
      for (let r = 0; r < rows; r++) {
        const cnt = rows - r;
        for (let i = 0; i < cnt; i++) {
          const b = this.piece(st, 'square', 0, bx + (i - (cnt - 1) / 2) * (u + 0.5), bot - u / 2 - r * u - 0.3, {
            shape: box(u, u),
            color: mixHex(this.palette[(r + i) % this.palette.length], '#ffffff', 0.15),
            density: 0.9,
            friction: 0.6,
            restitution: 0.05,
          });
          if (b) {
            b.data = { ...(b.data ?? {}), x0: b.x, y0: b.y };
            st.blocks.push(b);
          }
        }
      }
      st.labels.push({ x: bx, y: bot - rows * u - 0.8 * d, text: 'FINALE', color: '#ffd166' });
      if (this.p.escalate) {
        // a booster strip between the ramp and the tower launches the wrecking ball into it
        const xa = x0 + (x1 - x0) * 0.4;
        const xb = bx - ((rows - 1) / 2) * (u + 0.5) - u / 2 - 0.4 * d;
        if (xb - xa > 0.4 * d) {
          const z = this.own(st, this.addSensor(box(xb - xa, 1.4 * d), (xa + xb) / 2, bot - 0.7 * d, 'tboost'));
          z.data = { stage: st.index };
          this.zones.push(z);
        }
      }
    } else if (f === 'burst') {
      const r = Math.min(x1 - x0, sh) * 0.14;
      const pin = this.own(st, this.addFixed(circle(r), cx, top + sh * 0.42, { kind: 'pinata', color: '#ff4d8d', restitution: 0.4 }));
      st.pinata = pin;
      st.pipe = { x: cx + r * 0.35, y: top + 0.2 * d };
    } else {
      // flood: reservoir top-right held by a gate, released by a switch
      const resW = (x1 - x0) * 0.42;
      const yR = top + sh * 0.36;
      const gx = x1 - resW;
      this.floor(st, gx, x1, yR);
      const gh = 3.6 * d;
      const g = this.own(st, this.addKinematic(box(16, gh), gx, yR - gh / 2, { kind: 'floodgate', color: '#ffd166' }));
      st.floodGate = g;
      this.addAnimator((t, h) => {
        const open = st.floodOpenAt >= 0 ? Math.min(1, Math.max(0, (t + h - st.floodOpenAt) / 0.6)) : 0;
        RigidWorld.drive(g, gx, yR - gh / 2 - open * (gh + d), 0, h);
      });
      const r = d * 0.26;
      const cols = Math.max(4, Math.min(14, Math.floor((resW - 30) / (2 * r + 1))));
      // 6 rows still sit below the gate top (6 × 0.52 d < 3.6 d); only while the reservoir stays within ~72 balls
      const rows = this.p.escalate && cols * 6 <= 72 ? 6 : 5;
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          this.piece(st, 'circle', r, gx + 16 + r + i * (2 * r + 1), yR - r - 0.3 - j * (2 * r + 0.4), {
            color: mixHex('#4dabf7', '#ffffff', ((i + j) % 3) * 0.12),
            density: 0.8,
            restitution: 0.3,
            friction: 0.1,
          });
        }
      }
      this.ramp(st, gx - 0.3 * d, yR + 1.0 * d, x0 + 1.2 * d, bot - 2.6 * d);
      for (let k = 1; k < 4; k++) {
        const t = k / 4;
        this.own(
          st,
          peg(this, gx - 0.3 * d + (x0 + 1.2 * d - gx + 0.3 * d) * t, yR + 1.0 * d + (bot - 3.6 * d - yR) * t - 1.1 * d, d * 0.2, 'circle', this.appearance.boundaryColor),
        );
      }
      // switch: the pipe ball rolls onto the pad
      this.ramp(st, x0, top + 1.6 * d, x0 + 3.2 * d, top + 2.4 * d);
      const pd = this.own(st, this.addSensor(box(1.2 * d, 0.9 * d), x0 + 3.9 * d, top + 2.2 * d, 'floodpad'));
      pd.data = { stage: st.index };
      st.pads.push(pd);
      st.pipe = { x: x0 + 0.6 * d, y: top + 0.3 * d };
      st.labels.push({ x: gx + resW / 2, y: yR - gh - 0.6 * d, text: 'FINALE', color: '#ffd166' });
    }
  }

  private destroy(st: Stage): void {
    for (const b of st.bodies) if (b.alive) this.world.remove(b);
    st.bodies.length = 0;
  }

  // ---- flow ----------------------------------------------------------------------------------------------
  /** starter balls for a stage: 1 → 2 → 4 → 8 with escalation, capped by what the stage geometry handles */
  volley(st: Stage): number {
    if (!this.p.escalate) return 1;
    const cap =
      st.kind === 'dominoes'
        ? 1
        : st.kind === 'ramp'
          ? 4
          : st.kind === 'multiply'
            ? Math.max(1, Math.min(4, Math.floor(36 / st.expected)))
            : st.kind === 'wave'
              ? 6
              : this.p.finale === 'tower'
                ? 1
                : this.p.finale === 'flood'
                  ? 2
                  : 1; // the piñata bursts on the first hit
    return Math.max(1, Math.min(cap, 2 ** st.index));
  }

  private dropBall(st: Stage, extra = false): void {
    const d = st.d;
    const heavy = st.kind === 'finale' && this.p.finale === 'tower';
    // escalation: one bigger, heavier wrecking ball for the tower (a volley of heavy balls jams on the ramp)
    const r = heavy ? d * (this.p.escalate ? 0.68 : 0.55) : d * 0.32;
    const b = this.spawnObject(this.p.objectType, r, st.pipe.x + (extra ? this.rng.range(-0.15, 0.15) * d : 0), st.pipe.y + d * 0.4, {
      vx: this.rng.range(-20, 20) + (st.kind === 'ramp' || st.kind === 'dominoes' ? 40 : 0),
      vy: 60,
      color: st.kind === 'wave' ? st.waveColor : '#ffd166',
      team: st.kind === 'wave' ? 1 : -1,
      density: heavy ? (this.p.escalate ? 10 : 7) : 2.5,
      force: true,
      restitution: 0.25,
      friction: 0.4,
    });
    if (b) {
      b.data = { restT: 0, stage: st.index, starter: 1, gmask: 0 };
      if (!extra) st.ball = b;
      st.starters.push(b);
      st.bodies.push(b);
    }
    this.burst(st.pipe.x, st.pipe.y + d * 0.4, '#ffffff', 8, 200, 3);
    this.emit('press', 0.7, st.index);
  }

  private startStage(i: number): void {
    const st = this.stages[i];
    this.build(st);
    if (i + 1 < this.stages.length) this.build(this.stages[i + 1]);
    if (i - 2 >= 0) this.destroy(this.stages[i - 2]);
    st.started = true;
    st.startTime = this.time;
    this.stage = i;
    this.status = `Stage ${i + 1}/${this.stages.length}`;
    this.camTargetX = st.ox + this.width / 2;
    if (st.kind === 'finale') this.showBanner('FINALE!', '', '#ffd166', 1.2);
    else this.showBanner(`STAGE ${i + 1}`, '', '#ffffff', 0.9);
    this.dropBall(st);
    const v = this.volley(st);
    st.queue = v - 1;
    if (st.kind === 'multiply') st.expected *= v;
    st.nextDrop = this.time + 0.32;
    if (v > 1) this.entEvent({ type: 'milestone', intensity: 0.6, importance: 4, label: `say:NOW ×${v} BALLS!|${STAGE_NAMES[st.kind]}` });
  }

  private complete(st: Stage, forced = false): void {
    if (st.done) return;
    st.done = true;
    st.forced = forced;
    st.doneTime = this.time;
    this.reactions++;
    this.emit('checkpoint', 0.9, st.index);
    if (this.p.escalate && !forced && st.kind !== 'finale') this.entEvent({ type: 'milestone', intensity: 0.7, importance: 4, label: `say:${this.payoff(st)}` });
    this.burst(st.out.x, st.out.y, '#7CFC9A', 16, 320, 4);
    if (st.kind === 'finale') return;
    this.wirePulse.push({ from: st.index, t: this.time });
    const next = st.index + 1;
    this.nextStart = Math.max(this.time + TRANSIT, this.planned[next] - this.slot * 0.3);
    this.camTargetX = this.stages[next].ox + this.width / 2;
    this.build(this.stages[next]);
  }

  /** headline for a finished stage, from what really happened in it */
  private payoff(st: Stage): string {
    if (st.kind === 'dominoes') {
      const n = st.dominoes.filter((b) => b.hits > 0).length;
      return n >= 5 ? `${n} DOMINOES DOWN!` : 'STAGE CLEAR!';
    }
    if (st.kind === 'multiply') return st.binned >= 4 ? `×${st.binned} BALLS!` : 'MULTIPLIED!';
    if (st.kind === 'wave') return st.converted >= 5 ? `${st.converted} LIT UP!` : 'WAVE DONE!';
    return ['BULLSEYE!', 'RIGHT ON TARGET!', 'SWITCH HIT!'][st.index % 3];
  }

  private fireFinale(st: Stage): void {
    if (this.finaleFired) return;
    this.finaleFired = true;
    this.complete(st);
    const f = this.p.finale;
    if (f === 'burst' && st.pinata && st.pinata.alive) {
      const pin = st.pinata;
      this.world.remove(pin);
      // escalation: the piñata holds as many pieces as the object budget allows
      const n = this.p.escalate ? Math.max(40, Math.min(96, this.p.maxBalls - this.objs.length - this.scenery.filter((b) => b.alive).length - 12)) : 40;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2 + this.rng.range(-0.1, 0.1);
        const sp = this.rng.range(350, 850);
        const b = this.spawnObject(this.p.objectType, st.d * this.rng.range(0.18, 0.28), pin.x + Math.cos(a) * pin.boundR * 0.5, pin.y + Math.sin(a) * pin.boundR * 0.5, {
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp - 200,
          color: this.palette[k % this.palette.length],
          force: true,
          restitution: 0.6,
        });
        if (b) {
          b.data = { restT: 0, stage: st.index };
          st.bodies.push(b);
        }
      }
      this.burst(pin.x, pin.y, '#ff4d8d', 40, 700, 7);
      this.emit('break', 1, 1);
      this.emit('multiply', 0.9, 2);
      this.slowMotion(0.9, 0.35);
      if (this.p.escalate) this.entEvent({ type: 'milestone', intensity: 1, importance: 7, label: `say:${n} PIECES!|the finale bursts` });
    } else if (f === 'flood') {
      st.floodOpenAt = this.physTime;
      this.emit('chain', 0.9, 3);
    } else {
      this.emit('break', 0.9, 4);
      this.slowMotion(0.9, 0.35);
    }
    this.finishAt = Math.min(this.deadline, Math.max(this.time + 2.6, this.duration * 0.3));
  }

  protected onContact(m: Manifold): void {
    const a = m.a;
    const b = m.b;
    if ((a.kind === 'domino' || b.kind === 'domino') && a.type === 'dynamic' && b.type === 'dynamic') {
      for (const x of [a, b]) {
        if (x.kind === 'domino' && x.hits === 0 && m.impact > 25) {
          x.hits = 1;
          x.flash = 0.6;
          this.reactions++;
          this.emit('chain', 0.45, this.reactions % 12);
        }
      }
    }
    if (a.kind === 'pinata' || b.kind === 'pinata') {
      const pin = a.kind === 'pinata' ? a : b;
      const st = this.stages.find((s) => s.pinata === pin);
      if (st && st.started) this.fireFinale(st);
      return;
    }
    if (a.type === 'dynamic' && b.type === 'dynamic' && a.team >= 0 && b.team >= 0 && a.team !== b.team) {
      // colour wave: a lit ball lights the neutral one and kicks it up
      const lit = a.team === 1 ? a : b;
      const other = lit === a ? b : a;
      if (other.team !== 0 || other.lastChange === this.stepIndex) return;
      const st = this.stages[Number(other.data?.stage ?? -1)];
      if (!st || !st.started) return;
      other.team = 1;
      other.lastChange = this.stepIndex;
      other.level = lit.level + 1;
      other.color = mixHex(st.waveColor, '#ffffff', Math.min(0.5, other.level * 0.05));
      other.flash = 1;
      other.vy -= this.rng.range(300, 480);
      other.vx += this.rng.range(-160, 160);
      st.converted++;
      this.reactions++;
      this.emit('score', 0.5, st.converted % 8);
    }
  }

  protected onSensorStay(s: Body, o: Body): void {
    if (s.kind === 'tboost' && o.type === 'dynamic' && o.vx < 1300) o.vx = Math.min(1300, o.vx + 5200 / 240);
  }

  protected onSensorEnter(s: Body, o: Body): void {
    if (o.type !== 'dynamic') return;
    const st = this.stages[Number(s.data?.stage ?? -1)];
    if (!st || !st.started) return;
    if (s.kind === 'pad' || s.kind === 'cup') {
      if (s.kind === 'cup' && !st.starters.includes(o)) return;
      if (!st.done) {
        s.flash = 1;
        this.emit('press', 0.9, 5);
        this.complete(st);
      }
    } else if (s.kind === 'floodpad') {
      s.flash = 1;
      this.emit('press', 0.9, 6);
      this.fireFinale(st);
    } else if (s.kind === 'xgate') {
      const g = st.gates.find((q) => q.body === s);
      if (!g || !o.data) return;
      const mask = Number(o.data.gmask ?? 0);
      if (mask & g.bit) return;
      o.data.gmask = mask | g.bit;
      o.cooldown = 0;
      // copies stay inside the object budget (escalated stages can have many balls in flight at once)
      const room = this.p.escalate ? Math.max(0, this.p.maxBalls - 10 - this.objs.length) : g.factor - 1;
      const clones = room > 0 ? cloneObject(this, o, Math.min(g.factor - 1, room), this.rng, 0.02) : [];
      for (const c of clones) {
        c.data = { restT: 0, stage: st.index, gmask: mask | g.bit };
        st.bodies.push(c);
      }
      s.flash = 1;
      this.reactions += clones.length;
      this.emit('multiply', 0.7, g.factor + st.index);
    } else if (s.kind === 'bin') {
      if (o.data && !o.data.binned) {
        o.data.binned = 1;
        st.binned++;
        this.emit('score', 0.4, st.binned % 8);
      }
    }
  }

  protected beforeStep(): void {
    if (this.finished) return;
    const cur = this.stage >= 0 ? this.stages[this.stage] : null;
    if (cur && cur.queue > 0 && !cur.done && this.time >= cur.nextDrop) {
      cur.queue--;
      cur.nextDrop = this.time + 0.32;
      this.dropBall(cur, true);
    }
    const next = this.stage + 1;
    const prevDone = this.stage < 0 || this.stages[this.stage].done;
    if (next < this.stages.length && prevDone && this.time >= this.nextStart) this.startStage(next);
  }

  protected afterStep(dt: number): void {
    // clean up what left the world
    for (const b of this.objs) if (b.y > this.height + 300) this.removeObject(b);
    this.updateActivity(dt);
    for (const st of this.stages) for (const s of st.pads) if (s.flash > 0) s.flash = Math.max(0, s.flash - dt * 2);
    for (const st of this.stages) for (const g of st.gates) if (g.body.flash > 0) g.body.flash = Math.max(0, g.body.flash - dt * 3);
    if (this.finished) return;
    const st = this.stage >= 0 ? this.stages[this.stage] : null;
    if (st && st.started && !st.done) this.checkStage(st);
    if (this.finaleFired && this.time >= this.finishAt) {
      const S = this.stages.length;
      this.finish('CHAIN COMPLETE!', `${S} stages · ${this.reactions} reactions`, '#7CFC9A');
    }
  }

  private checkStage(st: Stage): void {
    const elapsed = this.time - st.startTime;
    const S = this.stages.length;
    const lastFinale = this.deadline - 2.7;
    // latest time this stage may take so that the remaining stages still fit before the deadline
    const latest = Math.min(st.startTime + this.slot * 1.4 + 2.5, lastFinale - (S - 1 - st.index) * (TRANSIT + 1.2));
    switch (st.kind) {
      case 'dominoes': {
        if (!this.p.switches) {
          const last = st.dominoes[st.dominoes.length - 1];
          if (last && (!last.alive || Math.abs(Math.sin(last.angle)) > 0.75)) this.complete(st);
        }
        break;
      }
      case 'ramp':
        this.retryBall(st);
        break;
      case 'multiply': {
        const target = Math.max(2, Math.ceil(st.expected * 0.7));
        if (st.binned >= target) this.complete(st);
        else if (elapsed > 2 && this.stepIndex % 60 === 0) {
          // all copies are resting (nothing left to fall in)?
          const active = this.objs.some((b) => Number(b.data?.stage) === st.index);
          if (!active && st.binned > 0) this.complete(st);
        }
        break;
      }
      case 'wave': {
        if (st.tray.length && st.converted >= Math.ceil(st.tray.length * 0.85)) this.complete(st);
        else this.retryBall(st, false);
        break;
      }
      case 'finale': {
        if (this.p.finale === 'tower' && st.blocks.length) {
          let k = 0;
          for (const b of st.blocks) {
            const dx = b.x - Number(b.data?.x0 ?? b.x);
            const dy = b.y - Number(b.data?.y0 ?? b.y);
            if (!b.alive || dx * dx + dy * dy > st.d * st.d) k++;
          }
          if (k >= st.blocks.length * 0.3) this.fireFinale(st);
        }
        break;
      }
    }
    if (!st.done && this.time >= latest) {
      // fallback so the video always resolves: the switch is pressed by the stage's helper arm
      if (st.kind === 'finale') {
        this.fireFinale(st);
        st.forced = true;
      } else this.complete(st, true);
    }
  }

  /** respawns the stage ball if it was lost or got stuck */
  private retryBall(st: Stage, needsCup = true): void {
    if (this.stepIndex % 60 !== 0) return;
    const b = st.ball;
    const lost = !b || !b.alive || b.y > st.bot + 200;
    const stuck = b && b.alive && b.speed < 8 && Number(b.data?.restT ?? 0) > 0.5 && this.scenery.includes(b);
    if ((lost || stuck) && st.retries < 3 && (needsCup || st.converted === 0)) {
      st.retries++;
      if (b && b.alive) this.world.remove(b);
      this.dropBall(st);
    }
  }

  // ---- active / settled pieces --------------------------------------------------------------------------
  /** resting pieces are scenery (physical, drawn, but not counted as active objects) */
  private updateActivity(dt: number): void {
    let w = 0;
    for (const b of this.scenery) {
      if (!b.alive) continue;
      if (b.speed > 30 || Math.abs(b.w) > 0.6) {
        if (b.data) b.data.restT = 0;
        this.objs.push(b);
      } else this.scenery[w++] = b;
    }
    this.scenery.length = w;
    let k = 0;
    for (const b of this.objs) {
      if (b.alive && b.speed < 10 && Math.abs(b.w) < 0.25) {
        const d = b.data ?? (b.data = {});
        d.restT = Number(d.restT ?? 0) + dt;
        if (Number(d.restT) > 0.7) {
          this.scenery.push(b);
          continue;
        }
      } else if (b.data) b.data.restT = 0;
      this.objs[k++] = b;
    }
    this.objs.length = k;
    for (const b of this.scenery) if (b.flash > 0) b.flash = Math.max(0, b.flash - dt * 4);
  }

  protected counter() {
    return { label: 'Reactions', value: this.reactions };
  }

  hud(): HudData | null {
    const h = super.hud() ?? {};
    const S = this.stages.length;
    const done = this.stages.filter((s) => s.done).length;
    h.bar = [
      { color: '#7CFC9A', fraction: done / S },
      { color: '#3d4452', fraction: 1 - done / S },
    ];
    return h;
  }

  // ---- drawing --------------------------------------------------------------------------------------------
  protected drawEnvironment(ctx: CanvasRenderingContext2D, assets: RenderAssets): void {
    const a = this.appearance;
    const glow = a.glow ? a.glowStrength : 0;
    const viewL = this.camX - this.width;
    const viewR = this.camX + this.width;
    for (const st of this.stages) {
      if (!st.built || st.ox + this.width < viewL || st.ox > viewR) continue;
      // stage panel
      ctx.fillStyle = rgba(st.done ? '#7CFC9A' : a.boundaryColor, st.done ? 0.05 : 0.04);
      ctx.fillRect(st.x0, st.top - st.d, st.x1 - st.x0, st.bot - st.top + st.d);
      // pipe
      ctx.strokeStyle = rgba(a.boundaryColor, 0.85);
      ctx.lineWidth = st.d * 0.9;
      ctx.lineCap = 'butt';
      ctx.beginPath();
      ctx.moveTo(st.pipe.x, st.top - st.d * 1.2);
      ctx.lineTo(st.pipe.x, st.pipe.y);
      ctx.stroke();
      ctx.strokeStyle = rgba('#000000', 0.35);
      ctx.lineWidth = st.d * 0.6;
      ctx.beginPath();
      ctx.moveTo(st.pipe.x, st.top - st.d * 1.2);
      ctx.lineTo(st.pipe.x, st.pipe.y);
      ctx.stroke();
      // sensors: pads, cups, gates, bins
      for (const b of st.bodies) {
        if (!b.alive || !b.sensor) continue;
        if (b.kind === 'xgate') {
          const g = st.gates.find((q) => q.body === b);
          const col = this.palette[((g?.bit ?? 1) + st.index) % this.palette.length];
          glowStroke(ctx, b.flash > 0.05 ? '#ffffff' : col, 6, glow, () => {
            ctx.beginPath();
            ctx.moveTo(b.minX, b.y);
            ctx.lineTo(b.maxX, b.y);
          });
        } else if (b.kind === 'bin') {
          ctx.fillStyle = rgba('#7CFC9A', 0.1);
          ctx.fillRect(b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY);
        } else {
          const lit = st.done || b.flash > 0.05;
          ctx.fillStyle = lit ? '#7CFC9A' : '#ff6b6b';
          ctx.fillRect(b.minX, b.maxY - 12, b.maxX - b.minX, 12);
          ctx.beginPath();
          ctx.arc((b.minX + b.maxX) / 2, b.maxY - 18, 7, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      for (const l of st.labels) {
        ctx.font = `bold ${Math.round(st.d * 0.55)}px Arial, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(0,0,0,0.55)';
        ctx.strokeText(l.text, l.x, l.y);
        ctx.fillStyle = l.color;
        ctx.fillText(l.text, l.x, l.y);
      }
      if (st.pinata && st.pinata.alive) {
        const pnt = st.pinata;
        const r = pnt.boundR;
        ctx.save();
        ctx.beginPath();
        ctx.arc(pnt.x, pnt.y, r, 0, Math.PI * 2);
        ctx.clip();
        for (let k = -4; k <= 4; k++) {
          ctx.fillStyle = this.palette[(k + 8) % this.palette.length];
          ctx.fillRect(pnt.x - r, pnt.y + (k * r) / 4.5 - r / 9, r * 2, (r * 2) / 9);
        }
        ctx.restore();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(pnt.x, pnt.y, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(pnt.x, pnt.y - r);
        ctx.lineTo(pnt.x, st.top - st.d);
        ctx.stroke();
      }
    }
    // wires between stages
    if (this.p.switches) {
      for (let i = 0; i + 1 < this.stages.length; i++) {
        const s0 = this.stages[i];
        const s1 = this.stages[i + 1];
        if (!s0.built || s0.ox > viewR || s1.ox + this.width < viewL) continue;
        const yW = s0.top - s0.d * 1.6;
        const pts: Array<[number, number]> = [
          [s0.out.x, s0.out.y],
          [s0.out.x, yW],
          [s1.pipe.x, yW],
          [s1.pipe.x, s1.top - s1.d * 1.2],
        ];
        const lit = s0.done;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        glowStroke(ctx, lit ? '#7CFC9A' : rgba(a.boundaryColor, 0.4), 4, lit ? glow : 0, () => {
          ctx.beginPath();
          ctx.moveTo(pts[0][0], pts[0][1]);
          for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
        });
        const pulse = this.wirePulse.find((q) => q.from === i);
        if (pulse) {
          const f = (this.time - pulse.t) / TRANSIT;
          if (f >= 0 && f <= 1) {
            let total = 0;
            const seg: number[] = [];
            for (let k = 1; k < pts.length; k++) {
              const l = Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
              seg.push(l);
              total += l;
            }
            let dist = f * total;
            let k = 0;
            while (k < seg.length - 1 && dist > seg[k]) dist -= seg[k++];
            const t = seg[k] ? dist / seg[k] : 0;
            const x = pts[k][0] + (pts[k + 1][0] - pts[k][0]) * t;
            const y = pts[k][1] + (pts[k + 1][1] - pts[k][1]) * t;
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(x, y, 10, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }
    for (const z of this.zones) if (z.alive) drawZone(ctx, z, '#06d6a0', 'boost', this.time, 0);
    this.drawFixedBodies(ctx, (b) => b.kind !== 'pinata' && b.x > viewL - 400 && b.x < viewR + 400);
    drawObjects(ctx, this.scenery, a, assets);
  }
}
