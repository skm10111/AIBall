import { RigidSimulation, type Competitor } from '../../engine/core/rigidSimulation';
import { COUNTDOWN_SECONDS } from '../../engine/core/countdownIntro';
import type { Body } from '../../engine/rigid/body';
import type { Manifold } from '../../engine/rigid/collide';
import { box, circle } from '../../engine/rigid/shapes';
import { bumper, drawZone, kick, peg, spinner, wall, zone } from '../../engine/environments/obstacles';
import { PHYSICS_HZ } from '../../engine/physics/world';
import type { PowerQuestParams } from '../../types/settings';
import type { HudData, RenderAssets, SimConfig } from '../../types/simulation';
import { Rng } from '../../utils/random';
import { drawSkillIcon, withAlpha } from './icons';
import {
  calculate,
  isImportant,
  mvpSkill,
  opText,
  potential,
  RARITY_COLOR,
  RARITY_LABEL,
  RARITY_RANK,
  skill,
  skillsOf,
  type CalcStep,
  type MvpResult,
  type Op,
  type Rarity,
  type Skill,
} from './skills';

export type Zone = 'beginner' | 'advanced' | 'legendary';
const ZONE_LABEL: Record<Zone, string> = { beginner: 'BEGINNER ZONE', advanced: 'ADVANCED ZONE', legendary: 'LEGENDARY ZONE' };
const ZONE_SUB: Record<Zone, string> = { beginner: 'plus and minus skills', advanced: 'percent and × skills', legendary: 'combos and curses' };
const ZONE_TINT: Record<Zone, string> = { beginner: '#3ddc84', advanced: '#4fa8ff', legendary: '#ffbf1f' };
/** share of the gameplay time at which the advanced / legendary zones begin (2–25 s, 25–55 s, 55–85 s of 90) */
const ZONE_AT: [number, number] = [0.27, 0.61];

const HERO_COLORS = [
  { name: 'Red', color: '#ff4d5e' },
  { name: 'Blue', color: '#3d8bff' },
  { name: 'Green', color: '#3ddc84' },
  { name: 'Yellow', color: '#ffd23f' },
];
const RACER_CAT = 2;
const GO_TIME = 0.4;
/** estimated seconds per course piece (the pacing assist corrects the rest) */
const EST = { ramp: 3.3, fork: 2.8, pegs: 1.6, bumpers: 2.0 } as const;

/** ceremony timing (s): header, simple skill, important skill, final reveal, leaderboard insert */
const T_HEAD = 1.3;
const T_SIMPLE = 0.9;
const T_IMPORTANT = 1.7;
const T_FINAL = 1.3;
const T_INSERT = 1.0;

interface Lane {
  skill: Skill;
  cx: number;
  orb: Body;
}
interface Fork {
  index: number;
  zone: Zone;
  lanes: Lane[];
  topY: number;
  mouthY: number;
  orbY: number;
  bottomY: number;
  /** estimated time the field reaches it */
  eta: number;
}
interface Bonus {
  skill: Skill;
  zone: Zone;
  orb: Body;
  x: number;
  y: number;
}
interface Hero {
  comp: Competitor;
  body: Body;
  /** collected skills in order */
  inv: Array<{ id: string; t: number }>;
  held: Set<string>;
  forks: Set<number>;
  bonuses: Set<number>;
  arrived: number;
  best: number;
  bestAt: number;
  kicks: number;
  streak: number;
  lastKick: number;
}
interface Popup {
  hero: number;
  skill: Skill;
  t: number;
  /** activation when collected (for the colour of the card); the effect itself stays hidden until the ceremony */
  big: boolean;
}
interface Preview {
  hero: number;
  fork: number;
  skill: Skill;
  partner: Skill;
  kind: 'combo' | 'conflict';
  op: Op;
  t: number;
}
interface CalcPlan {
  ci: number;
  steps: CalcStep[];
  final: number;
  t0: number;
  headEnd: number;
  /** start time of each skill reveal (and its end = next start / finalAt) */
  stepAt: number[];
  stepDur: number[];
  finalAt: number;
  insertAt: number;
  end: number;
}
interface Cue {
  t: number;
  fn: () => void;
}

/**
 * Power Quest Arena: three (2–4) balls race down a procedural branching course. Every fork offers 2–3
 * lanes, each with a skill orb (50-skill library, five rarities); the physics decides which lane a ball
 * takes. Skills are collected in order, combos and conflicts depend on what is already held, and the
 * accumulated power stays hidden (Mystery Power) until the final calculation ceremony, where each
 * competitor's skills are applied one by one, the leaderboard updates after each competitor, and the
 * champion — decided only by final power — is celebrated with its MVP skill.
 */
export class PowerQuestSimulation extends RigidSimulation<'power-quest'> {
  readonly template = 'power-quest' as const;
  heroes: Hero[] = [];
  forks: Fork[] = [];
  bonuses: Bonus[] = [];
  x0 = 0;
  x1 = 0;
  trackW = 0;
  startY = 0;
  arenaY = 0;
  floorY = 0;
  r = 18;
  /** timeline (simulation seconds) */
  endSim = 0;
  celebSeconds = 5;
  gameplayEnd = 0;
  private zoneStarts: Array<{ zone: Zone; y: number }> = [];
  /** pacing map: course y → estimated time (scaled so the arena is reached on schedule) */
  private paceY: number[] = [];
  private paceT: number[] = [];
  /** y below the last fork (final-stretch announcement) */
  private lastForkY = Infinity;
  private finalStretch = false;
  private spinHit = new Map<number, number>();
  private zoneSeen = 0;
  private startGate: Body | null = null;
  private started = false;
  private bumpers: Body[] = [];
  private boosts: Body[] = [];
  private popups: Popup[] = [];
  private previews: Preview[] = [];
  private previewShown = new Set<string>();
  private lastPreviewEnd = -10;
  /** last headline this template wrote (previews wait for it to clear) */
  private lastSay = -10;
  private arrivedCount = 0;
  /** stragglers were moved into the arena by the safety fallback (preflight rejects such concepts) */
  forcedArrivals = 0;
  ceremonyStart = -1;
  calc: CalcPlan[] = [];
  champion: number[] = [];
  mvp: MvpResult | null = null;
  ceremonyEnd = -1;
  private cues: Cue[] = [];
  private cueIdx = 0;
  private resultCalled = false;
  /** expected reveal time vs available time (preflight check): skills per second scale used */
  revealScale = 1;
  /** fixed-segment scale used by the ceremony */
  fixedScale = 1;
  private skillRng: Rng;

  constructor(config: SimConfig<'power-quest'>) {
    super(config);
    this.skillRng = new Rng(((config.params.seed >>> 0) ^ 0x2c1b3c6d) >>> 0);
    this.init();
  }

  get p(): PowerQuestParams {
    return this.params;
  }

  get landscape(): boolean {
    return this.width > this.height;
  }

  /** competitors in calculation order */
  get calcOrder(): number[] {
    if (this.p.calcOrder === 'arrival') return [...this.heroes.keys()].sort((a, b) => this.heroes[a].arrived - this.heroes[b].arrived || a - b);
    return this.heroes.map((_, i) => i);
  }

  // ---- setup -------------------------------------------------------------------------------------------------
  protected setup(): void {
    const p = this.p;
    const W = this.width;
    const H = this.height;
    const n = Math.max(2, Math.min(4, Math.floor(p.initialBalls)));
    this.r = Math.max(12, Math.min(26, p.ballRadius));
    // timeline: the wrapped simulation runs (export − 3 s); the opening takes the profile's intro length
    const lead = Math.round(this.cinema.introSeconds * PHYSICS_HZ) / PHYSICS_HZ;
    const total = this.duration + COUNTDOWN_SECONDS;
    this.endSim = Math.max(30, total - lead - 0.05);
    this.celebSeconds = Math.max(5, Math.min(8, Math.round(total * 0.04)));
    const target = Math.max(5, Math.min(8, Math.round(p.skillTarget)));
    const budget = n * (T_HEAD + T_FINAL + T_INSERT) + n * (target + 0.4) * 1.15;
    this.gameplayEnd = Math.max(20, this.endSim - this.celebSeconds - budget);

    this.world.gravityY = Math.max(400, p.gravity);
    this.trackW = Math.min(W * 0.88, H * 0.72);
    this.x0 = (W - this.trackW) / 2;
    this.x1 = this.x0 + this.trackW;
    this.startY = 260;
    const end = this.buildCourse(target);
    this.arenaY = end + 40;
    this.floorY = this.buildArena(this.arenaY);
    // side walls absorb impacts: a ball flying off a ramp end drops instead of bouncing back onto the ramp
    for (const sw of [wall(this, this.x0 - 8, -400, this.x0 - 8, this.floorY + 8, 16), wall(this, this.x1 + 8, -400, this.x1 + 8, this.floorY + 8, 16)]) {
      sw.restitution = 0.02;
      sw.friction = 0.6;
    }

    // competitors: Red, Blue, Green (Yellow) in fixed start slots drawn per seed
    const comps = this.makeCompetitors(n);
    comps.forEach((c, i) => {
      c.name = HERO_COLORS[i].name;
      c.color = HERO_COLORS[i].color;
    });
    const slots = Array.from({ length: n }, (_, i) => i);
    const srng = new Rng(((p.seed >>> 0) ^ 0x5f3759df) >>> 0);
    for (let i = n - 1; i > 0; i--) {
      const j = srng.int(0, i + 1);
      [slots[i], slots[j]] = [slots[j], slots[i]];
    }
    const shelfY = this.startY;
    this.startGate = this.addFixed(box(this.trackW, 12), (this.x0 + this.x1) / 2, shelfY + this.r + 8, { kind: 'start-gate' });
    for (let i = 0; i < n; i++) {
      const comp = comps[i];
      const x = this.x0 + this.trackW * ((slots[i] + 0.5) / n) * 0.7 + this.trackW * 0.15;
      const b = this.spawnObject(p.objectType, this.r, x, shelfY, {
        color: comp.color,
        team: comp.index,
        force: true,
        restitution: Math.min(0.75, p.bounciness),
        friction: Math.max(0.05, p.friction),
      });
      if (!b) continue;
      b.category = RACER_CAT;
      if (!p.ballCollisions) b.mask = 0xffff & ~RACER_CAT;
      comp.bodies.push(b);
      this.heroes.push({ comp, body: b, inv: [], held: new Set(), forks: new Set(), bonuses: new Set(), arrived: -1, best: shelfY, bestAt: 0, kicks: 0, streak: 0, lastKick: -10 });
    }
    this.camX = this.camTargetX = W / 2;
    this.camY = this.camTargetY = shelfY + H * 0.3;
  }

  /** Builds the course from the top; returns the y where the arena begins. */
  private buildCourse(target: number): number {
    const p = this.p;
    const rng = this.rng;
    const F = target;
    const play = this.gameplayEnd - 3;
    // forks at even intervals from ~8 s to ~7 s before the arena
    const etas = Array.from({ length: F }, (_, k) => 8 + ((play - 7 - 8) * k) / Math.max(1, F - 1));
    const zones: Zone[] = etas.map((t) => (t < play * ZONE_AT[0] ? 'beginner' : t < play * ZONE_AT[1] ? 'advanced' : 'legendary'));
    if (!zones.includes('beginner')) zones[0] = 'beginner';
    if (!zones.includes('legendary')) zones[F - 1] = 'legendary';
    if (!zones.includes('advanced')) zones[Math.floor(F / 2)] = 'advanced';
    const lanesN = Math.max(2, Math.min(3, Math.round(p.lanes)));
    const plan = this.planSkills(zones, lanesN);
    // bonus orbs: one in the advanced zone (two on longer courses)
    const bonusAt = new Set<number>();
    const adv = zones.map((z, i) => (z === 'advanced' ? i : -1)).filter((i) => i >= 0);
    if (adv.length) bonusAt.add(adv[adv.length - 1]);
    if (F >= 7) bonusAt.add(zones.indexOf('legendary'));

    let y = this.startY + this.r * 2 + 120;
    let tau = GO_TIME + 0.8;
    this.paceY = [this.startY, y];
    this.paceT = [GO_TIME, tau];
    const mark = () => {
      this.paceY.push(y);
      this.paceT.push(tau);
    };
    let dir = rng.next() < 0.5 ? 1 : -1;
    let spice = 0;
    const style = p.courseStyle;
    // something happens every few seconds: ramps carry boost pads, and spice pieces (bumpers / pegs) sit between them
    const spicePiece = () => {
      const pegs = style === 'pegs' ? spice % 2 === 0 : style === 'ramps' ? false : rng.next() < 0.45;
      if (pegs) {
        y = this.buildPegs(y);
        tau += EST.pegs;
      } else {
        y = this.buildBumpers(y);
        tau += EST.bumpers;
      }
      mark();
      spice++;
    };
    const ramp = (boost: boolean) => {
      y = this.buildRamp(y, dir, boost);
      dir = -dir;
      tau += EST.ramp;
      mark();
    };
    let ramps = 0;
    for (let k = 0; k < F; k++) {
      if (k === 0 || zones[k] !== zones[k - 1]) this.zoneStarts.push({ zone: zones[k], y: k === 0 ? this.startY + this.r * 2 + 60 : y - 30 });
      const extra = bonusAt.has(k) ? EST.pegs : 0;
      let lastWasRamp = false;
      while (tau + extra < etas[k] - 0.3) {
        const room = etas[k] - (tau + extra);
        const spiceEvery = style === 'ramps' ? 3 : 2;
        if (lastWasRamp && ramps % spiceEvery === 0 && room > EST.bumpers * 0.6) {
          spicePiece();
          lastWasRamp = false;
        } else {
          ramp(true);
          ramps++;
          lastWasRamp = true;
        }
      }
      if (bonusAt.has(k) && plan.bonus) {
        y = this.buildPegs(y, plan.bonus, zones[k]);
        tau += EST.pegs;
        mark();
      }
      y = this.buildFork(y, k, zones[k], plan.lanes[k], tau);
      tau += EST.fork;
      mark();
    }
    // the final stretch into the arena: bumpers, then ramps
    this.lastForkY = y;
    spicePiece();
    while (tau < play - 0.6) ramp(true);
    // the schedule reaches the arena 3 s before the planned end of the course
    const k = (this.gameplayEnd - 3 - GO_TIME) / Math.max(1, tau - GO_TIME);
    this.paceT = this.paceT.map((q) => GO_TIME + (q - GO_TIME) * k);
    return y;
  }

  /**
   * Skills for every lane: distinct across the course; legendary / mythical lanes whose combo partners (and
   * some conflict partners) appear in earlier lanes, so combos and curses are genuinely possible.
   */
  private planSkills(zones: Zone[], lanesN: number): { lanes: Skill[][]; bonus: Skill | null } {
    const rng = this.skillRng;
    const used = new Set<string>();
    const lanes: Skill[][] = zones.map(() => []);
    const legForks = zones.map((z, i) => (z === 'legendary' ? i : -1)).filter((i) => i >= 0);
    const take = (pool: Skill[]): Skill | null => {
      const free = pool.filter((s) => !used.has(s.id));
      if (!free.length) return null;
      const s = free[rng.int(0, free.length)];
      used.add(s.id);
      return s;
    };
    // 1) legendary zone: legendary skills, one mythical lane with mythicChance (later fork)
    const myth = rng.next() < this.p.mythicChance;
    legForks.forEach((fi, j) => {
      for (let l = 0; l < lanesN; l++) {
        const wantMyth = myth && j === legForks.length - 1 && l === 0;
        const s = take(skillsOf(wantMyth ? 'mythical' : 'legendary')) ?? take(skillsOf('legendary'));
        if (s) lanes[fi].push(s);
      }
    });
    // 2) partners: combo partners first, then conflict partners, placed in the earliest zone matching their rarity
    const zoneFor = (r: Rarity): Zone => (r === 'common' ? 'beginner' : r === 'rare' || r === 'epic' ? 'advanced' : 'legendary');
    const partners: Array<{ id: string; before: number }> = [];
    for (const fi of legForks)
      for (const s of lanes[fi]) {
        if (s.combo) partners.push({ id: s.combo.with, before: fi });
      }
    for (const fi of legForks)
      for (const s of lanes[fi]) {
        if (s.conflict && rng.next() < 0.6) partners.push({ id: s.conflict.with, before: fi });
      }
    for (const pt of partners) {
      if (used.has(pt.id)) continue;
      const ps = skill(pt.id);
      const z = zoneFor(ps.rarity);
      const cand = zones.map((zz, i) => (zz === z && i < pt.before && lanes[i].length < lanesN ? i : -1)).filter((i) => i >= 0);
      if (!cand.length) continue;
      const fi = cand[rng.int(0, cand.length)];
      lanes[fi].push(ps);
      used.add(ps.id);
    }
    // 3) fill the rest from the zone's pool (advanced forks always offer at least one multiplier)
    zones.forEach((z, fi) => {
      if (z === 'advanced' && !lanes[fi].some((s) => s.rarity === 'epic')) {
        const e = take(skillsOf('epic'));
        if (e && lanes[fi].length < lanesN) lanes[fi].push(e);
      }
      while (lanes[fi].length < lanesN) {
        const pool = z === 'beginner' ? skillsOf('common') : z === 'advanced' ? [...skillsOf('rare'), ...skillsOf('epic')] : skillsOf('legendary');
        const s = take(pool) ?? take([...skillsOf('rare'), ...skillsOf('common')]);
        if (!s) break;
        lanes[fi].push(s);
      }
      // lane order is shuffled so rarity is not tied to a side
      for (let i = lanes[fi].length - 1; i > 0; i--) {
        const j = rng.int(0, i + 1);
        [lanes[fi][i], lanes[fi][j]] = [lanes[fi][j], lanes[fi][i]];
      }
    });
    const bonus = take([...skillsOf('rare'), ...skillsOf('epic')]);
    return { lanes, bonus };
  }

  private buildRamp(y: number, dir: number, boostPad: boolean): number {
    const gap = this.r * 2 + 84;
    const drop = Math.tan((8 * Math.PI) / 180) * (this.trackW - gap);
    const xa = dir > 0 ? this.x0 : this.x1;
    const xb = dir > 0 ? this.x1 - gap : this.x0 + gap;
    wall(this, xa, y, xb, y + drop, 14, 'ramp');
    if (boostPad) {
      const u = 0.45;
      const bx = xa + (xb - xa) * u;
      const by = y + drop * u - this.r - 2;
      const pad = zone(this, 'boost', bx, by, 150, this.r * 2.4, Math.atan2(drop, xb - xa));
      pad.data = { dir };
      this.boosts.push(pad);
    }
    return y + drop + this.r * 2 + 92;
  }

  private buildPegs(y: number, bonus?: Skill, z?: Zone): number {
    const rows = 4;
    const sp = this.r * 4.4;
    // the outermost pegs stay far enough from the side walls that no ball can wedge between them
    const margin = this.r * 2 + 40;
    const cols = Math.floor((this.trackW - 2 * margin) / sp) + 1;
    const off = (this.trackW - (cols - 1) * sp) / 2;
    for (let rI = 0; rI < rows; rI++) {
      const shift = rI % 2 ? sp / 2 : 0;
      for (let c = 0; c < cols - (rI % 2); c++) {
        const x = this.x0 + off + c * sp + shift;
        peg(this, x, y + 40 + rI * 74, 7, 'circle');
      }
    }
    if (bonus && z) {
      // a bonus orb in a gap of the second row, off centre: only some balls pass through it
      const side = this.rng.next() < 0.5 ? -1 : 1;
      const x = this.x0 + this.trackW / 2 + side * this.trackW * 0.18;
      const yy = y + 40 + 74 * 1.5;
      const orb = this.addSensor(circle(this.r * 1.6), x, yy, 'bonus');
      orb.tag = this.bonuses.length;
      this.bonuses.push({ skill: bonus, zone: z, orb, x, y: yy });
    }
    return y + 40 + rows * 74 + 40;
  }

  private buildBumpers(y: number): number {
    const cx = (this.x0 + this.x1) / 2;
    const w = this.trackW;
    const br = Math.max(22, this.r * 1.5);
    const pts: Array<[number, number]> = [
      [cx - w * 0.25, y + 90],
      [cx + w * 0.25, y + 90],
      [cx, y + 230],
    ];
    for (const [x, yy] of pts) this.bumpers.push(bumper(this, x, yy, br, '#ff8fd8'));
    return y + 330;
  }

  private buildFork(y: number, index: number, z: Zone, skills: Skill[], eta: number): number {
    const L = skills.length;
    // a funnel drops the field onto a rotating paddle: balls arriving at different moments are flung into
    // different lanes (the physics decides the route)
    const cx = (this.x0 + this.x1) / 2;
    const gapW = this.r * 3.2;
    const fh = (this.trackW / 2) * Math.tan((22 * Math.PI) / 180);
    wall(this, this.x0, y, cx - gapW / 2, y + fh, 14, 'funnel');
    wall(this, this.x1, y, cx + gapW / 2, y + fh, 14, 'funnel');
    // the paddle sweeps a circle clear of the funnel and of the lane peaks (no pinching)
    const half = this.trackW * 0.15;
    const spY = y + fh + half + this.r * 2 + 24;
    const spin = spinner(this, cx, spY, half * 2, 14, (this.rng.next() < 0.5 ? -1 : 1) * (2.2 + this.rng.next() * 1.2), '#ffd84d');
    spin.kind = 'spinner';
    const mouthY = spY + half + this.r * 2 + 30;
    const laneW = this.trackW / L;
    const cw = this.r * 2.7;
    const slope = Math.tan((38 * Math.PI) / 180);
    const mh = (laneW / 2 - cw / 2) * slope;
    const chuteTop = mouthY + mh;
    const chuteH = 170;
    const lanes: Lane[] = [];
    for (let l = 0; l < L; l++) {
      const a = this.x0 + l * laneW;
      const b = a + laneW;
      const c = (a + b) / 2;
      wall(this, a, mouthY, c - cw / 2, chuteTop, 12, 'lane');
      wall(this, b, mouthY, c + cw / 2, chuteTop, 12, 'lane');
      wall(this, c - cw / 2, chuteTop, c - cw / 2, chuteTop + chuteH, 12, 'lane');
      wall(this, c + cw / 2, chuteTop, c + cw / 2, chuteTop + chuteH, 12, 'lane');
      const orb = this.addSensor(circle(cw / 2 + 6), c, chuteTop + chuteH / 2, 'skill');
      orb.tag = index;
      orb.data = { lane: l };
      lanes.push({ skill: skills[l], cx: c, orb });
    }
    this.forks.push({ index, zone: z, lanes, topY: y, mouthY, orbY: chuteTop + chuteH / 2, bottomY: chuteTop + chuteH, eta });
    return chuteTop + chuteH + 70;
  }

  private buildArena(y: number): number {
    const cx = (this.x0 + this.x1) / 2;
    const floor = y + 420;
    // funnel walls into a wide basin with a gentle V floor; an arrival line at the top
    wall(this, this.x0, y + 60, this.x0 + this.trackW * 0.12, y + 200, 16, 'arena');
    wall(this, this.x1, y + 60, this.x1 - this.trackW * 0.12, y + 200, 16, 'arena');
    wall(this, this.x0, floor - 50, cx, floor, 16, 'arena');
    wall(this, this.x1, floor - 50, cx, floor, 16, 'arena');
    zone(this, 'arrive', cx, y + 120, this.trackW, 30);
    return floor;
  }

  // ---- simulation --------------------------------------------------------------------------------------------
  protected raceStarted(): boolean {
    // during the calculation the leaderboard is driven by the ceremony (no course-position lead changes)
    return this.started && this.ceremonyStart < 0;
  }

  /** course position never makes a leader: the gameplay order is the calculation order */
  ranking(): Competitor[] {
    if (this.ceremonyStart >= 0 && this.time >= this.ceremonyStart) {
      const done = new Set(this.calc.filter((c) => this.time >= c.insertAt).map((c) => c.ci));
      return [...this.competitors].sort((a, b) => {
        const da = done.has(a.index);
        const db = done.has(b.index);
        if (da !== db) return da ? -1 : 1;
        return b.score - a.score || this.calcOrder.indexOf(a.index) - this.calcOrder.indexOf(b.index);
      });
    }
    return [...this.competitors];
  }

  protected beforeStep(): void {
    const t = this.time;
    if (!this.started && t >= GO_TIME) {
      this.started = true;
      if (this.startGate) this.world.remove(this.startGate);
      this.startGate = null;
      this.emit('press', 0.7);
      this.entEvent({ type: 'race-start', intensity: 0.6, importance: 2 });
    }
    if (!this.started || this.ceremonyStart >= 0) return;
    const yStar = this.scheduleY(t);
    for (const h of this.heroes) {
      const b = h.body;
      if (h.arrived >= 0) {
        b.gravityScale = 1;
        b.linearDamping = 1.2;
        continue;
      }
      // pacing assist: a ball well behind the schedule gets a little more gravity, one well ahead a little
      // less and some drag; inside ±260 px nothing changes, so the physics decides the order and the lanes
      const d = yStar - b.y;
      const dd = Math.abs(d) < 220 ? 0 : d - Math.sign(d) * 220;
      b.gravityScale = Math.max(0.45, Math.min(2.4, 1 + dd / 240));
      b.linearDamping = dd < 0 ? Math.min(1.6, -dd / 380) : this.p.airDrag;
      // anti-stuck
      if (b.y > h.best + 6) {
        h.best = b.y;
        h.bestAt = t;
      } else if (t - h.bestAt > 2.4) {
        // anti-stuck: a nudge towards the middle of the track, stronger each time at the same spot
        h.streak = t - h.lastKick < 3.5 ? h.streak + 1 : 0;
        h.lastKick = t;
        h.bestAt = t;
        h.kicks++;
        const toMid = b.x < (this.x0 + this.x1) / 2 ? 1 : -1;
        b.vx += toMid * (240 + 140 * Math.min(4, h.streak));
        b.vy -= 180 + 140 * Math.min(4, h.streak);
      }
    }
  }

  protected afterStep(): void {
    const t = this.time;
    // zone entries (the leading ball)
    if (this.started && this.ceremonyStart < 0) {
      const lead = Math.max(...this.heroes.map((h) => h.body.y));
      while (this.zoneSeen < this.zoneStarts.length && lead >= this.zoneStarts[this.zoneSeen].y) {
        const z = this.zoneStarts[this.zoneSeen];
        this.zoneSeen++;
        this.emit('checkpoint', 0.7, this.zoneSeen);
        this.entEvent({ type: 'milestone', intensity: 0.6, importance: 6, label: `say:${ZONE_LABEL[z.zone]}|${ZONE_SUB[z.zone]}` });
      }
      if (!this.finalStretch && lead >= this.lastForkY) {
        this.finalStretch = true;
        this.emit('checkpoint', 0.8, 6);
        this.entEvent({ type: 'milestone', intensity: 0.7, importance: 6, label: 'say:FINAL STRETCH!|next stop: the arena' });
      }
      this.updatePreviews(t);
      this.updateCamera();
      // stragglers: the safety fallback (counted and rejected by the preflight)
      if (this.arrivedCount < this.heroes.length && t > this.gameplayEnd + 6) {
        for (const h of this.heroes) {
          if (h.arrived >= 0) continue;
          this.forcedArrivals++;
          h.body.x = (this.x0 + this.x1) / 2;
          h.body.y = this.arenaY + 200;
          h.body.vx = h.body.vy = 0;
          this.arrive(h);
        }
      }
      if (this.arrivedCount === this.heroes.length && this.ceremonyStart < 0) this.beginCeremony(t + 0.9);
    } else if (this.ceremonyStart >= 0) {
      this.camTargetY = this.arenaY + 260 - this.height * 0.08;
    }
    // ceremony cues
    while (this.cueIdx < this.cues.length && this.cues[this.cueIdx].t <= t) this.cues[this.cueIdx++].fn();
    if (this.ceremonyEnd >= 0 && !this.resultCalled && t >= this.ceremonyEnd + Math.max(0, this.celebSeconds - this.cinema.celebrationSeconds)) {
      this.resultCalled = true;
      const champs = this.champion.map((i) => this.heroes[i].comp);
      const top = this.calc.find((c) => c.ci === this.champion[0])!;
      const summary = `${top.final.toLocaleString('en-US')} power${this.mvp ? ` · MVP ${this.mvp.skill.name}` : ''}`;
      if (champs.length === 1) this.finish(champs[0], summary);
      else this.finish(champs.map((c) => c.name).join(' & '), `tie at ${summary}`, champs[0].color);
    }
    // celebration particles
    if (this.ceremonyEnd >= 0 && t >= this.ceremonyEnd && t < this.ceremonyEnd + this.celebSeconds && this.stepIndex % 30 === 0) {
      const c = this.heroes[this.champion[0]].comp.color;
      const x = this.camX + (this.fxRng.next() - 0.5) * this.width * 0.8;
      const y = this.camY + (this.fxRng.next() - 0.6) * this.height * 0.6;
      this.burst(x, y, this.fxRng.next() < 0.5 ? c : '#ffd84d', 22, 560, 6);
    }
  }

  /** where the schedule wants the field at time t (course y) */
  scheduleY(t: number): number {
    const T = this.paceT;
    const Y = this.paceY;
    if (t <= T[0]) return Y[0];
    for (let i = 1; i < T.length; i++) {
      if (t <= T[i]) return Y[i - 1] + ((Y[i] - Y[i - 1]) * (t - T[i - 1])) / Math.max(1e-6, T[i] - T[i - 1]);
    }
    return this.arenaY + 150;
  }

  private updateCamera(): void {
    const act = this.heroes.filter((h) => h.arrived < 0);
    const ys = (act.length ? act : this.heroes).map((h) => h.body.y);
    const lo = Math.min(...ys);
    const hi = Math.max(...ys);
    const H = this.height;
    // frame the field; when it is spread out, keep the leader in view
    let y = (lo + hi) / 2 + H * 0.05;
    y = Math.min(y, lo + H * 0.33);
    y = Math.max(y, hi - H * 0.36);
    this.camTargetY = Math.min(Math.max(y, this.startY + H * 0.3), this.floorY - H * 0.42);
    this.camTargetX = this.width / 2;
  }

  protected onContact(m: Manifold): void {
    const a = m.a;
    const b = m.b;
    const ball = a.team >= 0 ? a : b.team >= 0 ? b : null;
    const other = ball === a ? b : a;
    if (!ball) return;
    if (other.kind === 'spinner') {
      // the paddle decides the route: a whack per ball and fork
      const last = this.spinHit.get(ball.id) ?? -10;
      if (this.time - last > 1.5) {
        this.spinHit.set(ball.id, this.time);
        this.emit('press', 0.55, 2);
        this.entEvent({ type: 'milestone', comps: [ball.team], intensity: 0.4, importance: 2, x: ball.x, y: ball.y, label: 'route' });
      }
      return;
    }
    if (other.kind === 'peg') {
      // soft chimes through the peg fields
      const key = ball.id + 0.5;
      const last = this.spinHit.get(key) ?? -10;
      if (this.time - last > 0.5) {
        this.spinHit.set(key, this.time);
        this.emit('score', 0.22, 10 + (this.noteCounter++ % 5));
      }
      return;
    }
    if (other.kind !== 'bumper') return;
    kick(ball, other, 520);
    this.emit('score', 0.45, 3);
    this.burst(ball.x, ball.y, '#ff8fd8', 8, 260, 4);
  }

  protected onSensorEnter(s: Body, o: Body): void {
    if (o.team < 0) return;
    const hi = this.heroes.findIndex((h) => h.body === o);
    if (hi < 0) return;
    const h = this.heroes[hi];
    if (s.kind === 'skill' && this.ceremonyStart < 0) {
      if (h.forks.has(s.tag)) return;
      const f = this.forks[s.tag];
      const lane = f.lanes[Number(s.data?.lane ?? 0)];
      h.forks.add(s.tag);
      this.collect(hi, lane.skill, s.x, s.y);
    } else if (s.kind === 'bonus' && this.ceremonyStart < 0) {
      if (h.bonuses.has(s.tag)) return;
      h.bonuses.add(s.tag);
      this.collect(hi, this.bonuses[s.tag].skill, s.x, s.y, true);
    } else if (s.kind === 'arrive' && h.arrived < 0) this.arrive(h);
  }

  protected onSensorStay(s: Body, o: Body): void {
    if (s.kind !== 'boost' || o.team < 0) return;
    const dir = Number(s.data?.dir ?? 1);
    if (o.vx * dir < 520) o.vx += dir * 40;
    if (this.stepIndex % 24 === 0) this.emit('checkpoint', 0.35, 7);
  }

  private collect(hi: number, s: Skill, x: number, y: number, bonus = false): void {
    const h = this.heroes[hi];
    h.inv.push({ id: s.id, t: this.time });
    h.held.add(s.id);
    h.comp.progress = h.inv.length / 10;
    const rank = RARITY_RANK[s.rarity];
    const big = rank >= 3;
    this.popups.push({ hero: hi, skill: s, t: this.time, big });
    // rarity-specific sound and effect (normal pickups never stop the action)
    const snd = (['score', 'checkpoint', 'multiply', 'evolve', 'evolve'] as const)[rank];
    this.emit(snd, 0.5 + rank * 0.12, rank * 2 + hi);
    this.burst(x, y, RARITY_COLOR[s.rarity], 10 + rank * 8, 260 + rank * 90, 4 + rank);
    if (big) {
      this.burst(x, y, '#ffffff', 16, 520, 4);
      if (s.rarity === 'mythical') this.emit('win', 0.6, 2);
      this.entEvent({
        type: 'milestone',
        comps: [hi],
        intensity: 0.9,
        importance: s.rarity === 'mythical' ? 8 : 7,
        x,
        y,
        label: `say:${h.comp.name.toUpperCase()} GETS ${s.name.toUpperCase()}!|${RARITY_LABEL[s.rarity].toLowerCase()} ${opText(s.op)}`,
      });
    } else this.entEvent({ type: 'milestone', comps: [hi], intensity: 0.4 + rank * 0.15, importance: 2 + rank, x, y, label: bonus ? 'bonus-skill' : `skill-${s.rarity}` });
  }

  private arrive(h: Hero): void {
    h.arrived = this.time;
    this.arrivedCount++;
    this.emit('checkpoint', 0.6, 9);
    this.burst(h.body.x, h.body.y, h.comp.color, 18, 380, 5);
    if (this.arrivedCount === this.heroes.length) {
      this.entEvent({ type: 'milestone', intensity: 0.8, importance: 7, label: 'say:CALCULATION TIME!|who has the most power?' });
    }
  }

  /** potential combo / conflict previews for balls approaching a fork with a legendary or mythical lane */
  private updatePreviews(t: number): void {
    for (const [hi, h] of this.heroes.entries()) {
      if (h.arrived >= 0) continue;
      const f = this.forks.find((ff) => !h.forks.has(ff.index) && h.body.y < ff.topY && h.body.y > ff.topY - this.height * 0.4);
      if (!f) continue;
      for (const lane of f.lanes) {
        if (RARITY_RANK[lane.skill.rarity] < 3) continue;
        const pot = potential(lane.skill, h.held);
        if (!pot) continue;
        const key = `${hi}|${f.index}|${lane.skill.id}`;
        if (this.previewShown.has(key) || this.lastPreviewEnd - t > 1) continue;
        this.previewShown.add(key);
        const at = Math.max(t, this.lastPreviewEnd, this.lastSay + 1.7);
        this.previews.push({ hero: hi, fork: f.index, skill: lane.skill, partner: pot.partner, kind: pot.kind, op: pot.op, t: at });
        this.lastPreviewEnd = at + 2.6;
        this.emit('cue', 0.5, pot.kind === 'combo' ? 3 : 1);
        this.entEvent({ type: 'milestone', comps: [hi], intensity: 0.6, importance: 4, label: `preview-${pot.kind}` });
      }
    }
  }

  entEvent(e: Parameters<RigidSimulation<'power-quest'>['entEvent']>[0]): void {
    if (e.label?.startsWith('say:')) this.lastSay = this.time;
    super.entEvent(e);
  }

  // ---- ceremony ----------------------------------------------------------------------------------------------
  private beginCeremony(at: number): void {
    this.ceremonyStart = at;
    for (const c of this.competitors) c.progress = 0;
    const order = this.calcOrder;
    const results = order.map((ci) => ({ ci, ...calculate(this.heroes[ci].inv.map((q) => q.id), this.p.startPower) }));
    // timing adapted to the actual skills: simple 0.8–1 s, important 1.5–2 s
    const fixed = results.length * (T_HEAD + T_FINAL + T_INSERT);
    const skillT = results.reduce((a, r) => a + r.steps.reduce((x, st) => x + (isImportant(st) ? T_IMPORTANT : T_SIMPLE), 0), 0);
    const avail = this.endSim - this.celebSeconds - at;
    let f = skillT > 0 ? (avail - fixed) / skillT : 1;
    f = Math.max(0.89, Math.min(1.11, f));
    let g = (avail - skillT * f) / fixed;
    g = Math.max(0.8, Math.min(1.5, g));
    this.revealScale = f;
    this.fixedScale = g;
    let t = at;
    this.calc = results.map((r) => {
      const t0 = t;
      const headEnd = t0 + T_HEAD * g;
      t = headEnd;
      const stepAt: number[] = [];
      const stepDur: number[] = [];
      for (const st of r.steps) {
        const d = (isImportant(st) ? T_IMPORTANT : T_SIMPLE) * f;
        stepAt.push(t);
        stepDur.push(d);
        t += d;
      }
      const finalAt = t;
      t += T_FINAL * g;
      const insertAt = t;
      t += T_INSERT * g;
      return { ci: r.ci, steps: r.steps, final: r.final, t0, headEnd, stepAt, stepDur, finalAt, insertAt, end: t };
    });
    this.ceremonyEnd = t;
    // champion (authoritative final power; ties are shared) and its MVP skill
    const best = Math.max(...this.calc.map((c) => c.final));
    this.champion = this.calc.filter((c) => c.final === best).map((c) => c.ci);
    const champ = this.heroes[this.champion[0]];
    this.mvp = mvpSkill(champ.inv.map((q) => q.id), this.p.startPower);
    this.scheduleCues();
  }

  private scheduleCues(): void {
    const cues: Cue[] = [];
    cues.push({ t: this.ceremonyStart, fn: () => this.emit('cue', 0.7, 5) });
    let leader: number[] = [];
    let leaderPower = -1;
    for (const c of this.calc) {
      const h = this.heroes[c.ci];
      cues.push({
        t: c.t0,
        fn: () => {
          this.emit('press', 0.6, c.ci);
          this.entEvent({ type: 'milestone', comps: [c.ci], intensity: 0.5, importance: 3, label: 'calc-start' });
        },
      });
      c.steps.forEach((st, k) => {
        cues.push({
          t: c.stepAt[k] + 0.35 * Math.min(1, c.stepDur[k]),
          fn: () => {
            const rank = RARITY_RANK[st.skill.rarity];
            if (st.activation === 'combo') this.emit('chain', 0.9, 4);
            else if (st.activation === 'conflict') this.emit('break', 0.8, 2);
            else this.emit((['score', 'score', 'checkpoint', 'evolve', 'evolve'] as const)[rank], 0.5 + rank * 0.1, k + rank * 3);
            // combos / conflicts are highlighted on the card row itself (an announcement would cover the card)
            this.entEvent({ type: 'milestone', comps: [c.ci], intensity: st.activation === 'normal' ? 0.4 : 0.9, importance: st.activation === 'normal' ? 2 : 5, label: `calc-${st.activation}` });
            if (st.activation !== 'normal') this.burst(this.camX, this.camY, st.activation === 'combo' ? '#ffd84d' : '#c77dff', 30, 600, 6);
          },
        });
      });
      cues.push({
        t: c.finalAt,
        fn: () => {
          this.emit('checkpoint', 0.9, 8);
          h.comp.score = c.final;
        },
      });
      cues.push({
        t: c.insertAt,
        fn: () => {
          const prev = leader;
          if (c.final > leaderPower) {
            leader = [c.ci];
            leaderPower = c.final;
          } else if (c.final === leaderPower) leader = [...leader, c.ci];
          this.emit('multiply', 0.7, c.ci);
          if (prev.length && !prev.includes(leader[0]) && leader.length === 1) {
            this.emit('cue', 0.9, 5);
            this.entEvent({ type: 'milestone', comps: [c.ci], intensity: 1, importance: 8, label: `say:NEW LEADER: ${h.comp.name.toUpperCase()}!|${c.final.toLocaleString('en-US')} power` });
          } else if (prev.length && leader.length > 1 && leader.includes(c.ci)) {
            this.entEvent({ type: 'milestone', comps: [c.ci], intensity: 1, importance: 8, label: `say:TIED FOR THE LEAD!|${c.final.toLocaleString('en-US')} power each` });
          } else this.entEvent({ type: 'milestone', comps: [c.ci], intensity: 0.5, importance: 3, label: 'calc-insert' });
        },
      });
    }
    cues.push({
      t: this.ceremonyEnd,
      fn: () => {
        this.emit('win', 1, 1);
        if (this.mvp) this.emit('evolve', 0.8, 9);
      },
    });
    cues.sort((a, b) => a.t - b.t);
    this.cues = cues;
    this.cueIdx = 0;
  }

  /** leaderboard at time t: inserted competitors by power (ties share a rank), then the rest */
  private boardAt(t: number): Array<{ ci: number; rank: number; power: number | null }> {
    const done = this.calc.filter((c) => t >= c.insertAt).sort((a, b) => b.final - a.final || this.calcOrder.indexOf(a.ci) - this.calcOrder.indexOf(b.ci));
    const out: Array<{ ci: number; rank: number; power: number | null }> = [];
    done.forEach((c, i) => {
      const rank = i > 0 && c.final === done[i - 1].final ? out[i - 1].rank : i + 1;
      out.push({ ci: c.ci, rank, power: c.final });
    });
    for (const ci of this.calcOrder) if (!done.some((c) => c.ci === ci)) out.push({ ci, rank: 0, power: null });
    return out;
  }

  // ---- reporting ---------------------------------------------------------------------------------------------
  protected counter() {
    return { label: 'Skills', value: this.heroes.reduce((a, h) => a + h.inv.length, 0) };
  }

  protected competitorValue(c: Competitor): string {
    const h = this.heroes[c.index];
    return h ? `${h.inv.length} skills` : '';
  }

  hud(): HudData | null {
    // the pick-one opening reads the competitors from here; afterwards the template draws its own panels
    if (this.time < 0.01) return super.hud();
    return { board: { mode: 'leader', entries: [] } };
  }

  /** per-competitor collections (for tests and the preflight) */
  collections(): Array<{ name: string; skills: string[] }> {
    return this.heroes.map((h) => ({ name: h.comp.name, skills: h.inv.map((q) => q.id) }));
  }

  // ---- drawing -----------------------------------------------------------------------------------------------
  protected drawEnvironment(ctx: CanvasRenderingContext2D, assets: RenderAssets): void {
    const t = this.time;
    // zone backdrops
    const zs = this.zoneStarts;
    for (let i = 0; i < zs.length; i++) {
      const y0 = zs[i].y;
      const y1 = i + 1 < zs.length ? zs[i + 1].y : this.arenaY;
      ctx.fillStyle = withAlpha(ZONE_TINT[zs[i].zone], 0.05);
      ctx.fillRect(this.x0 - 30, y0, this.trackW + 60, y1 - y0);
      ctx.fillStyle = withAlpha(ZONE_TINT[zs[i].zone], 0.85);
      ctx.font = 'bold 30px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ZONE_LABEL[zs[i].zone], (this.x0 + this.x1) / 2, y0 + 4);
      ctx.fillRect(this.x0, y0 + 26, this.trackW, 3);
    }
    for (const b of this.boosts) drawZone(ctx, b, '#7cf5ff', 'boost', t, Number(b.data?.dir ?? 1) > 0 ? b.angle : b.angle + Math.PI);
    // arena
    const cx = (this.x0 + this.x1) / 2;
    const ay = this.arenaY;
    ctx.fillStyle = 'rgba(255,216,77,0.07)';
    ctx.fillRect(this.x0, ay + 60, this.trackW, this.floorY - ay - 60);
    ctx.fillStyle = '#ffd84d';
    ctx.font = 'bold 40px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CALCULATION ARENA', cx, ay + 20);
    this.drawFixedBodies(ctx, (b) => b.kind !== 'start-gate' || !this.started);
    // skill orbs with names
    const glow = 0.5 + 0.5 * Math.sin(t * 4);
    for (const f of this.forks) {
      for (const lane of f.lanes) {
        const s = lane.skill;
        const big = RARITY_RANK[s.rarity] >= 3;
        drawSkillIcon(ctx, s, lane.cx, f.orbY, this.r * 2.7 + 26, big ? glow : 0.3);
        const laneW = this.trackW / f.lanes.length;
        const fs = Math.min(30, Math.max(20, laneW / 9));
        ctx.font = `bold ${fs}px Arial, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const ly = f.mouthY - 2;
        const nm = s.name;
        const op = opText(s.op);
        ctx.lineWidth = 5;
        ctx.strokeStyle = 'rgba(0,0,0,0.75)';
        ctx.strokeText(nm, lane.cx, ly - fs * 1.05);
        ctx.fillStyle = RARITY_COLOR[s.rarity];
        ctx.fillText(nm, lane.cx, ly - fs * 1.05);
        ctx.strokeText(op, lane.cx, ly - fs * 0.05);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(op, lane.cx, ly - fs * 0.05);
      }
    }
    for (const bo of this.bonuses) {
      if (!bo.orb.alive) continue;
      drawSkillIcon(ctx, bo.skill, bo.x, bo.y, this.r * 3.2 + 10, glow);
      ctx.font = 'bold 22px Arial, sans-serif';
      ctx.fillStyle = '#ffd84d';
      ctx.textAlign = 'center';
      ctx.fillText('BONUS', bo.x, bo.y - this.r * 1.9 - 14);
    }
    void assets;
  }

  protected drawForeground(ctx: CanvasRenderingContext2D): void {
    const t = this.time;
    // name tags on the balls during the course
    if (this.ceremonyStart < 0 || t < this.ceremonyStart) {
      for (const h of this.heroes) {
        const b = h.body;
        ctx.font = 'bold 24px Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.lineWidth = 5;
        ctx.strokeStyle = 'rgba(0,0,0,0.7)';
        ctx.strokeText(h.comp.name, b.x, b.y - this.r * 1.35 - 6);
        ctx.fillStyle = h.comp.color;
        ctx.fillText(h.comp.name, b.x, b.y - this.r * 1.35 - 6);
      }
      // collection pop-ups next to the ball
      for (const pu of this.popups) {
        const age = t - pu.t;
        const dur = pu.big ? 2.2 : 1.4;
        if (age < 0 || age > dur) continue;
        this.drawPopup(ctx, pu, age, dur);
      }
    }
    // screen-space panels (the template camera has no zoom: one world unit = one design pixel)
    ctx.save();
    ctx.translate(this.camX - this.width / 2, this.camY - this.height / 2);
    if (this.ceremonyStart < 0 || t < this.ceremonyStart) {
      if (t > 0.05) {
        this.drawInventory(ctx, t);
        if (!this.drawPreview(ctx, t) && this.landscape) this.drawUpcoming(ctx);
      }
    } else if (this.ceremonyEnd < 0 || t < this.ceremonyEnd) this.drawCeremony(ctx, t);
    else this.drawCelebration(ctx, t);
    ctx.restore();
  }

  private drawPopup(ctx: CanvasRenderingContext2D, pu: Popup, age: number, dur: number): void {
    const h = this.heroes[pu.hero];
    const b = h.body;
    const k = Math.min(1, age / 0.18);
    const a = Math.min(1, (dur - age) / 0.3);
    const scale = pu.big ? 1.35 : 1;
    const w = 300 * scale;
    const hh = 84 * scale;
    let x = b.x + (b.x < (this.x0 + this.x1) / 2 ? 1 : -1) * (w / 2 + this.r + 16);
    x = Math.max(this.x0 + w / 2 - 20, Math.min(this.x1 - w / 2 + 20, x));
    const y = b.y - 60 - age * 26 - pu.hero * 6;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(x, y);
    ctx.scale(0.6 + 0.4 * k, 0.6 + 0.4 * k);
    const rc = RARITY_COLOR[pu.skill.rarity];
    ctx.fillStyle = 'rgba(10,8,24,0.88)';
    ctx.strokeStyle = h.comp.color;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.roundRect(-w / 2, -hh / 2, w, hh, 18);
    ctx.fill();
    ctx.stroke();
    drawSkillIcon(ctx, pu.skill, -w / 2 + hh / 2 + 4, 0, hh - 16, pu.big ? 1 : 0);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const tx = -w / 2 + hh + 6;
    ctx.font = `bold ${Math.round(26 * scale)}px Arial, sans-serif`;
    ctx.fillStyle = rc;
    fitText(ctx, pu.skill.name, tx, -hh * 0.18, w - hh - 16);
    ctx.font = `bold ${Math.round(26 * scale)}px Arial, sans-serif`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`${opText(pu.skill.op)} · ${RARITY_LABEL[pu.skill.rarity]}`, tx, hh * 0.22);
    ctx.restore();
  }

  /** collected-skill inventory: top strip (portrait) or left panel (landscape); power stays hidden (Mystery Power) */
  private drawInventory(ctx: CanvasRenderingContext2D, t: number): void {
    const n = this.heroes.length;
    const land = this.landscape;
    const icon = land ? 46 : 52;
    const gap = icon + 8;
    const rowH = land ? 66 : 70;
    const w = land ? 540 : 1000;
    const x0 = land ? 30 : (this.width - w) / 2;
    const y0 = land ? 150 : 140;
    ctx.fillStyle = 'rgba(8,6,20,0.62)';
    ctx.beginPath();
    ctx.roundRect(x0, y0 - 12, w, n * rowH + 24, 20);
    ctx.fill();
    for (const [i, h] of this.heroes.entries()) {
      const y = y0 + i * rowH + rowH / 2;
      ctx.fillStyle = h.comp.color;
      ctx.beginPath();
      ctx.arc(x0 + 34, y, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = 'bold 28px Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(h.comp.name, x0 + 62, y);
      const ix = x0 + (land ? 150 : 170);
      h.inv.forEach((q, k) => {
        const age = t - q.t;
        const pop = age < 0.3 ? 1 + 0.4 * Math.sin((age / 0.3) * Math.PI) : 1;
        drawSkillIcon(ctx, skill(q.id), ix + k * gap + icon / 2, y, icon * pop);
      });
      ctx.textAlign = 'right';
      ctx.font = 'bold 26px Arial, sans-serif';
      ctx.fillStyle = '#ffd84d';
      if (this.p.mysteryPower) ctx.fillText('???', x0 + w - 18, y);
      else ctx.fillText(String(calculate(h.inv.map((q) => q.id), this.p.startPower).final), x0 + w - 18, y);
    }
    ctx.textAlign = 'left';
    ctx.font = '600 22px Arial, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillText(this.p.mysteryPower ? 'MYSTERY POWER — revealed in the arena' : 'POWER', x0 + 16, y0 + n * rowH + 30);
  }

  /** landscape: the skills of the next fork, so viewers can predict the routes and combos */
  private drawUpcoming(ctx: CanvasRenderingContext2D): void {
    const lead = this.heroes.filter((h) => h.arrived < 0).sort((a, b) => b.body.y - a.body.y)[0];
    if (!lead) return;
    const f = this.forks.find((ff) => !lead.forks.has(ff.index) && ff.bottomY > lead.body.y);
    if (!f) return;
    const w = 520;
    const x = this.width - 30 - w;
    const y = 300;
    const rowH = 96;
    ctx.fillStyle = 'rgba(8,6,20,0.7)';
    ctx.beginPath();
    ctx.roundRect(x, y, w, 70 + f.lanes.length * rowH, 20);
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 28px Arial, sans-serif';
    ctx.fillStyle = ZONE_TINT[f.zone];
    ctx.fillText(`NEXT FORK · ${ZONE_LABEL[f.zone]}`, x + 20, y + 36);
    f.lanes.forEach((lane, i) => {
      const yy = y + 70 + i * rowH + rowH / 2;
      drawSkillIcon(ctx, lane.skill, x + 60, yy, 72, RARITY_RANK[lane.skill.rarity] >= 3 ? 0.6 : 0);
      ctx.textAlign = 'left';
      ctx.font = 'bold 32px Arial, sans-serif';
      ctx.fillStyle = RARITY_COLOR[lane.skill.rarity];
      fitText(ctx, lane.skill.name, x + 112, yy - 16, 270);
      ctx.font = '600 22px Arial, sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.fillText(RARITY_LABEL[lane.skill.rarity], x + 112, yy + 20);
      ctx.textAlign = 'right';
      ctx.font = 'bold 40px Arial, sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(opText(lane.skill.op), x + w - 22, yy);
    });
  }

  private drawPreview(ctx: CanvasRenderingContext2D, t: number): boolean {
    // a preview whose fork the ball has already passed is never shown (it would no longer be a possibility)
    const pv = this.previews.find((q) => t >= q.t && t < q.t + 2.6 && !this.heroes[q.hero].forks.has(q.fork));
    if (!pv) return false;
    const age = t - pv.t;
    const a = Math.min(1, age / 0.2, (2.6 - age) / 0.3);
    const h = this.heroes[pv.hero];
    const land = this.landscape;
    const w = land ? 540 : 940;
    const hh = 260;
    const cx = land ? this.width - 30 - w / 2 : this.width / 2;
    const cy = land ? 300 + hh / 2 : 140 + this.heroes.length * 70 + 60 + hh / 2;
    const combo = pv.kind === 'combo';
    const col = combo ? '#ffd84d' : '#c77dff';
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(cx, cy);
    const k = 0.85 + 0.15 * Math.min(1, age / 0.25);
    ctx.scale(k, k);
    ctx.fillStyle = 'rgba(10,6,24,0.9)';
    ctx.strokeStyle = col;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(-w / 2, -hh / 2, w, hh, 24);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 34px Arial, sans-serif';
    ctx.fillStyle = col;
    ctx.fillText(combo ? 'POSSIBLE COMBO!' : 'CONFLICT WARNING!', 0, -hh / 2 + 34);
    // partner + upcoming
    const iy = -10;
    const isz = 78;
    drawSkillIcon(ctx, pv.partner, -w * 0.32, iy, isz, 0.5);
    ctx.font = 'bold 54px Arial, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(combo ? '+' : 'vs', -w * 0.16, iy);
    drawSkillIcon(ctx, pv.skill, 0, iy, isz, 1);
    ctx.fillText('=', w * 0.14, iy);
    ctx.font = 'bold 56px Arial, sans-serif';
    ctx.fillStyle = col;
    ctx.fillText(opText(pv.op), w * 0.32, iy);
    ctx.font = 'bold 30px Arial, sans-serif';
    ctx.fillStyle = '#ffffff';
    const line = `${pv.partner.name} + ${pv.skill.name} = ${opText(pv.op)} instead of ${opText(pv.skill.op)}`;
    fitText(ctx, line, 0, hh / 2 - 74, w - 30);
    ctx.fillStyle = h.comp.color;
    ctx.font = 'bold 32px Arial, sans-serif';
    fitText(ctx, `if ${h.comp.name} takes ${pv.skill.name}`, 0, hh / 2 - 32, w - 30);
    ctx.restore();
    return true;
  }

  private drawCeremony(ctx: CanvasRenderingContext2D, t: number): void {
    const W = this.width;
    const H = this.height;
    const land = this.landscape;
    const fade = Math.min(1, (t - this.ceremonyStart) / 0.5);
    ctx.fillStyle = `rgba(6,4,16,${0.84 * fade})`;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = fade;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 50px Arial, sans-serif';
    ctx.fillStyle = '#ffd84d';
    ctx.fillText('FINAL POWER CALCULATION', W / 2, land ? 70 : 170);
    const cur = this.calc.find((c) => t < c.end) ?? this.calc[this.calc.length - 1];
    // calculation card
    const cardX = land ? 60 : 50;
    const cardW = land ? 1000 : W - 100;
    const cardY = land ? 120 : 230;
    const maxSteps = Math.max(5, ...this.calc.map((c) => c.steps.length));
    const head = land ? 150 : 180;
    // rows fill the screen: landscape down to the bottom, portrait leaving room for the leaderboard
    const rowH = Math.min(land ? 112 : 118, Math.floor(((land ? H - 40 : H - 600) - cardY - head - 30) / maxSteps));
    const fz = rowH / 92;
    const cardH = head + maxSteps * rowH + 30;
    const h = this.heroes[cur.ci];
    const ca = Math.min(1, (t - cur.t0) / 0.25, (cur.end - t) / 0.25 + 0.4);
    ctx.globalAlpha = fade * Math.max(0, Math.min(1, ca));
    ctx.fillStyle = 'rgba(16,12,34,0.94)';
    ctx.strokeStyle = h.comp.color;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, cardH, 26);
    ctx.fill();
    ctx.stroke();
    // header: ball, name, count, start → running power
    ctx.fillStyle = h.comp.color;
    ctx.beginPath();
    ctx.arc(cardX + 70, cardY + head / 2, 44, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath();
    ctx.arc(cardX + 56, cardY + head / 2 - 14, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.font = 'bold 56px Arial, sans-serif';
    ctx.fillStyle = h.comp.color;
    ctx.fillText(h.comp.name.toUpperCase(), cardX + 132, cardY + head / 2 - 24);
    ctx.font = '600 28px Arial, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`${cur.steps.length} skills · start power ${this.p.startPower}`, cardX + 134, cardY + head / 2 + 28);
    // running power
    let power = this.p.startPower;
    let pulse = 0;
    cur.steps.forEach((st, k) => {
      const s0 = cur.stepAt[k] + 0.35 * Math.min(1, cur.stepDur[k]);
      if (t >= s0 + 0.35) power = st.after;
      else if (t >= s0) {
        const u = (t - s0) / 0.35;
        power = Math.round(st.before + (st.after - st.before) * u);
        pulse = 1 - u;
      }
    });
    const final = t >= cur.finalAt;
    ctx.textAlign = 'right';
    ctx.font = '600 24px Arial, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.fillText(final ? 'FINAL POWER' : 'POWER', cardX + cardW - 34, cardY + 40);
    const ps = (final ? 88 : 72) * (1 + 0.12 * pulse);
    ctx.font = `bold ${Math.round(ps)}px Arial, sans-serif`;
    ctx.fillStyle = final ? '#ffd84d' : '#ffffff';
    ctx.fillText(power.toLocaleString('en-US'), cardX + cardW - 34, cardY + head / 2 + 18);
    // skill rows
    cur.steps.forEach((st, k) => {
      const at = cur.stepAt[k];
      if (t < at) return;
      const age = t - at;
      const y = cardY + head + k * rowH + rowH / 2;
      const slide = Math.max(0, 1 - age / 0.25);
      ctx.save();
      ctx.translate(slide * 60, 0);
      ctx.globalAlpha = ctx.globalAlpha * (1 - slide);
      const special = st.activation !== 'normal';
      const active = t < at + cur.stepDur[k];
      if (special || active) {
        ctx.fillStyle = st.activation === 'combo' ? 'rgba(255,216,77,0.16)' : st.activation === 'conflict' ? 'rgba(199,125,255,0.18)' : st.activation === 'warded' ? 'rgba(61,220,132,0.16)' : 'rgba(255,255,255,0.07)';
        ctx.beginPath();
        ctx.roundRect(cardX + 16, y - rowH / 2 + 4, cardW - 32, rowH - 8, 14);
        ctx.fill();
      }
      drawSkillIcon(ctx, st.skill, cardX + 24 + (rowH - 20) / 2, y, rowH - 20, isImportant(st) && active ? 1 : 0);
      ctx.textAlign = 'left';
      ctx.font = `bold ${Math.round(36 * fz)}px Arial, sans-serif`;
      ctx.fillStyle = RARITY_COLOR[st.skill.rarity];
      const nameY = special ? y - rowH * 0.18 : y - rowH * 0.12;
      fitText(ctx, st.skill.name, cardX + 40 + rowH, nameY, cardW * 0.5);
      ctx.font = `600 ${Math.round(22 * fz)}px Arial, sans-serif`;
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      let sub = RARITY_LABEL[st.skill.rarity];
      if (st.activation === 'combo') sub = `COMBO with ${st.partner!.name}: ${opText(st.op)} instead of ${opText(st.skill.op)}`;
      else if (st.activation === 'conflict') sub = `CONFLICT with ${st.partner!.name}: ${opText(st.op)} instead of ${opText(st.skill.op)}`;
      else if (st.activation === 'warded') sub = `conflict with ${st.partner!.name} blocked by Harmony Charm`;
      if (special) {
        ctx.font = `bold ${Math.round(23 * fz)}px Arial, sans-serif`;
        ctx.fillStyle = st.activation === 'combo' ? '#ffd84d' : st.activation === 'conflict' ? '#d9a6ff' : '#7dffb0';
      }
      fitText(ctx, sub, cardX + 40 + rowH, y + rowH * 0.22, special ? cardW - 80 - rowH : cardW - 300 - rowH);
      // operation and result
      ctx.textAlign = 'right';
      ctx.font = `bold ${Math.round(40 * fz)}px Arial, sans-serif`;
      ctx.fillStyle = st.activation === 'conflict' || st.after < st.before ? '#ff8080' : '#ffffff';
      ctx.fillText(opText(st.op), cardX + cardW - 200 * fz, special ? nameY : y);
      ctx.font = `600 ${Math.round(28 * fz)}px Arial, sans-serif`;
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      if (t >= at + 0.35 * Math.min(1, cur.stepDur[k]) + 0.35) ctx.fillText(`= ${st.after.toLocaleString('en-US')}`, cardX + cardW - 34, special ? nameY : y);
      ctx.restore();
    });
    if (final) {
      const age = t - cur.finalAt;
      const k = Math.min(1, age / 0.25);
      ctx.save();
      ctx.globalAlpha = Math.min(1, age / 0.2);
      ctx.translate(cardX + cardW / 2, cardY + cardH + (land ? -10 : 10));
      ctx.scale(0.8 + 0.2 * k, 0.8 + 0.2 * k);
      ctx.textAlign = 'center';
      ctx.font = 'bold 44px Arial, sans-serif';
      ctx.fillStyle = h.comp.color;
      if (!land) ctx.fillText(`${h.comp.name.toUpperCase()}: ${cur.final.toLocaleString('en-US')} POWER`, 0, 34);
      ctx.restore();
    }
    ctx.globalAlpha = fade;
    this.drawBoard(ctx, t, land ? 1100 : 90, land ? 140 : cardY + cardH + 115, land ? 760 : W - 180, false);
    ctx.globalAlpha = 1;
  }

  /** live leaderboard: only calculated competitors show a power; positions glide after each insertion */
  private drawBoard(ctx: CanvasRenderingContext2D, t: number, x: number, y: number, w: number, final: boolean): void {
    const n = this.heroes.length;
    const rowH = final ? 70 : 84;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 30px Arial, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText(final ? 'FINAL RANKING' : 'LEADERBOARD', x, y);
    const now = this.boardAt(t);
    const lastIns = [...this.calc].reverse().find((c) => t >= c.insertAt);
    const before = lastIns ? this.boardAt(lastIns.insertAt - 1e-6) : now;
    const u = lastIns ? easeOut(Math.min(1, (t - lastIns.insertAt) / 0.6)) : 1;
    for (const e of now) {
      const h = this.heroes[e.ci];
      const iNow = now.findIndex((q) => q.ci === e.ci);
      const iWas = before.findIndex((q) => q.ci === e.ci);
      const pos = iWas + (iNow - iWas) * u;
      const yy = y + 50 + pos * rowH;
      const fresh = lastIns?.ci === e.ci && t - lastIns.insertAt < 1;
      ctx.fillStyle = fresh ? withAlpha(h.comp.color, 0.3) : 'rgba(255,255,255,0.07)';
      ctx.beginPath();
      ctx.roundRect(x, yy - rowH / 2 + 5, w, rowH - 10, 16);
      ctx.fill();
      ctx.font = 'bold 34px Arial, sans-serif';
      ctx.fillStyle = e.rank === 1 ? '#ffd84d' : '#ffffff';
      ctx.textAlign = 'left';
      ctx.fillText(e.power === null ? '–' : `#${e.rank}`, x + 18, yy);
      ctx.fillStyle = h.comp.color;
      ctx.beginPath();
      ctx.arc(x + 112, yy, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = 'bold 32px Arial, sans-serif';
      ctx.fillText(h.comp.name, x + 144, yy);
      ctx.textAlign = 'right';
      ctx.fillStyle = e.power === null ? 'rgba(255,255,255,0.5)' : '#ffffff';
      ctx.font = e.power === null ? '600 26px Arial, sans-serif' : 'bold 34px Arial, sans-serif';
      ctx.fillText(e.power === null ? 'waiting…' : `${e.power.toLocaleString('en-US')}`, x + w - 20, yy);
    }
    void n;
  }

  private drawCelebration(ctx: CanvasRenderingContext2D, t: number): void {
    const W = this.width;
    const H = this.height;
    const land = this.landscape;
    const age = t - this.ceremonyEnd;
    ctx.fillStyle = 'rgba(6,4,16,0.86)';
    ctx.fillRect(0, 0, W, H);
    const champ = this.heroes[this.champion[0]];
    const top = this.calc.find((c) => c.ci === this.champion[0])!;
    const tie = this.champion.length > 1;
    const k = easeOutBack(Math.min(1, age / 0.5));
    const cx = land ? 480 : W / 2;
    // trophy + champion ball
    ctx.save();
    ctx.translate(cx, land ? 250 : 380);
    ctx.scale(k, k);
    const glowR = 150 + 14 * Math.sin(age * 5);
    const g = ctx.createRadialGradient(0, 0, 10, 0, 0, glowR);
    g.addColorStop(0, withAlpha(champ.comp.color, 0.6));
    g.addColorStop(1, withAlpha(champ.comp.color, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, glowR, 0, Math.PI * 2);
    ctx.fill();
    drawTrophy(ctx, 0, -40, 1.25);
    ctx.fillStyle = champ.comp.color;
    ctx.beginPath();
    ctx.arc(0, 62, 46, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.beginPath();
    ctx.arc(-14, 48, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 34px Arial, sans-serif';
    ctx.fillStyle = '#ffd84d';
    ctx.fillText(tie ? 'CO-CHAMPIONS' : 'CHAMPION', cx, land ? 70 : 170);
    ctx.font = 'bold 88px Arial, sans-serif';
    ctx.fillStyle = champ.comp.color;
    const title = tie ? this.champion.map((i) => this.heroes[i].comp.name.toUpperCase()).join(' & ') : `${champ.comp.name.toUpperCase()} WINS!`;
    fitText(ctx, title, cx, land ? 420 : 560, land ? 880 : W - 80);
    ctx.font = 'bold 50px Arial, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`${top.final.toLocaleString('en-US')} POWER`, cx, land ? 500 : 650);
    // MVP card
    const mx = land ? 1000 : 60;
    const mw = land ? 860 : W - 120;
    const my = land ? 80 : 1040;
    const mh = 290;
    ctx.fillStyle = 'rgba(20,14,40,0.95)';
    ctx.strokeStyle = this.mvp ? RARITY_COLOR[this.mvp.skill.rarity] : '#888';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(mx, my, mw, mh, 24);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.font = 'bold 30px Arial, sans-serif';
    ctx.fillStyle = '#ffd84d';
    ctx.fillText(tie ? `MVP SKILL (${champ.comp.name})` : 'MVP SKILL', mx + 30, my + 40);
    if (this.mvp) {
      const m = this.mvp;
      drawSkillIcon(ctx, m.skill, mx + 100, my + 150, 120, 0.8 + 0.2 * Math.sin(age * 6));
      ctx.font = 'bold 46px Arial, sans-serif';
      ctx.fillStyle = RARITY_COLOR[m.skill.rarity];
      fitText(ctx, m.skill.name, mx + 190, my + 100, mw - 220);
      ctx.font = '600 26px Arial, sans-serif';
      ctx.fillStyle = '#ffffff';
      let eff = `${RARITY_LABEL[m.skill.rarity]} · applied ${opText(m.op)}`;
      if (m.activation === 'combo') eff += ` (combo with ${m.partner!.name})`;
      else if (m.enables.length) eff += ` · unlocked the ${m.enables[0].name} combo`;
      else if (m.prevents.length) eff += ` · blocked the ${m.prevents[0].name} conflict`;
      fitText(ctx, eff, mx + 190, my + 148, mw - 220);
      ctx.font = 'bold 28px Arial, sans-serif';
      ctx.fillStyle = '#7dffb0';
      fitText(ctx, `+${m.immediate.toLocaleString('en-US')} power when applied`, mx + 190, my + 196, mw - 220);
      ctx.fillStyle = '#ffd84d';
      fitText(ctx, `+${m.contribution.toLocaleString('en-US')} of the final score (without it: ${(top.final - m.contribution).toLocaleString('en-US')})`, mx + 190, my + 240, mw - 220);
    } else {
      ctx.font = '600 30px Arial, sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText('No single skill added power — no MVP this time', mx + 30, my + 150);
    }
    // final ranking
    this.drawBoard(ctx, t, land ? 1000 : 90, land ? 650 : 1390, land ? 860 : W - 180, true);
    // engagement line (the presentation layer draws one under the result when enabled)
    if (!this.cinema.engagementMessage) {
      ctx.textAlign = 'center';
      ctx.font = 'bold 36px Arial, sans-serif';
      ctx.fillStyle = '#ffd84d';
      ctx.fillText(`Did you pick ${champ.comp.name}? Which skill would you take?`, cx, land ? 600 : 960);
    }
  }
}

function fitText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number): void {
  const w = ctx.measureText(text).width;
  if (w <= maxW || w <= 0) {
    ctx.fillText(text, x, y);
    return;
  }
  const m = /(\d+(?:\.\d+)?)px/.exec(ctx.font);
  const size = m ? parseFloat(m[1]) : 30;
  const font = ctx.font;
  ctx.font = font.replace(/(\d+(?:\.\d+)?)px/, `${Math.max(10, Math.floor((size * maxW) / w))}px`);
  ctx.fillText(text, x, y);
  ctx.font = font;
}

function drawTrophy(ctx: CanvasRenderingContext2D, x: number, y: number, k: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k, k);
  ctx.fillStyle = '#ffcf33';
  ctx.strokeStyle = '#ffcf33';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(-46, -70);
  ctx.lineTo(46, -70);
  ctx.quadraticCurveTo(44, -10, 0, 4);
  ctx.quadraticCurveTo(-44, -10, -46, -70);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(-50, -48, 18, Math.PI * 0.5, Math.PI * 1.5);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(50, -48, 18, -Math.PI * 0.5, Math.PI * 0.5);
  ctx.stroke();
  ctx.fillRect(-8, 2, 16, 18);
  ctx.fillRect(-30, 18, 60, 10);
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
