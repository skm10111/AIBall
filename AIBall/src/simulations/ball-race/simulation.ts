import { RigidSimulation, type Competitor } from '../../engine/core/rigidSimulation';
import type { Body } from '../../engine/rigid/body';
import type { Manifold } from '../../engine/rigid/collide';
import { arc, box, circle } from '../../engine/rigid/shapes';
import { bumper, drawPortal, drawZone, funnel, gate, kick, oscillate, portalPair, roundZone, spinner, wall, zone } from '../../engine/environments/obstacles';
import { boost, slow, teleport } from '../../engine/mechanics/mechanics';
import { RigidWorld } from '../../engine/rigid/world';
import type { BallRaceParams } from '../../types/settings';
import type { HudData, RenderAssets, SimConfig } from '../../types/simulation';
import { rgba } from '../../utils/color';
import { Rng } from '../../utils/random';
import { gauntletSections, raceExtras, type GauntletSection, type RaceExtra } from './definition';

const RACER_CAT = 2;
/** start gate release (the pick-one countdown before it already says GO) */
const GO_TIME = 0.5;
const HAMMER_COLOR = '#ff9f1c';
const KICKER_COLOR = '#ffd166';
const TRAP_COLOR = '#ef476f';
const BELT_COLOR = '#b388ff';
const BELT_BRAKE_COLOR = '#f4a261';
/** trapdoors: open for TRAP_OPEN s every TRAP_PERIOD s */
const TRAP_PERIOD = 3.2;
const TRAP_OPEN = 1.1;
/** conveyors switch direction every BELT_SWITCH s */
const BELT_SWITCH = 2.2;
/** headlines for signature gauntlet sections ('' = a moment without a headline) */
const SECTION_HEADLINE: Record<GauntletSection, string> = {
  ramps: '',
  pegs: '',
  spinners: 'SPINNER ZONE!',
  split: 'PICK A LANE!',
  bumpers: 'BUMPER ALLEY!',
  bottleneck: 'BOTTLENECK!',
  gates: 'GATES CLOSING!',
  wind: 'WIND TUNNEL!',
  drum: 'INTO THE DRUM!',
  hammer: 'WATCH THE HAMMER!',
  slow: 'SLOW ZONE!',
};

interface Racer {
  body: Body;
  comp: Competitor;
  progress: number;
  /** best progress and when it was reached (anti-stuck) */
  best: number;
  bestAt: number;
  finished: boolean;
  out: boolean;
  place: number;
  /** circular track: unwrapped angle travelled */
  travelled: number;
  lastAngle: number;
  skill: number;
  phase: number;
  lap: number;
  /** y before the current step (sub-step finish-line crossing order) */
  prevY: number;
}

interface Ramp {
  y: number;
  /** +1 = rolls right, −1 = rolls left */
  dir: number;
  drop: number;
  gap: number;
}

/**
 * Ball Race: competitors race down a long track (zigzag ramps, a peg shaft, serpentine bumps or a stack
 * of spinning rings) followed by the camera, or race laps around a top-down circular track. Optional
 * spinners, bumpers, gates, funnels, booster / slow zones, shortcut portals, moving platforms, teams and
 * last-place elimination. A gentle catch-up assist guarantees the race resolves inside the video.
 */
export class BallRaceSimulation extends RigidSimulation<'ball-race'> {
  readonly template = 'ball-race' as const;
  racers: Racer[] = [];
  /** linear tracks */
  x0 = 0;
  x1 = 0;
  trackW = 0;
  startY = 0;
  finishY = 0;
  floorY = 0;
  ramps: Ramp[] = [];
  /** circular track */
  cx = 0;
  cy = 0;
  rIn = 0;
  rOut = 0;
  laps = 1;
  vBase = 0;
  places = 0;
  private startGate: Body | null = null;
  private started = false;
  private zones: Body[] = [];
  private portals: Body[] = [];
  private nextElimination = Infinity;
  private eliminationEvery = Infinity;
  private targetTime = 30;
  private finalLapShown = false;
  protected showTrack = true;
  private checkpointsHit = 0;
  private extras = new Set<RaceExtra>();
  /** gauntlet: the sections actually built, top to bottom */
  sections: GauntletSection[] = [];
  sectionEnds: number[] = [];
  /** gauntlet: sections the leader has entered (each entry is a visible change of scenery) */
  private sectionsSeen = 0;
  private headlined = new Set<GauntletSection>();
  /** sensor pads / hatches / belts of the extra obstacles (drawn by this template) */
  private kickers: Body[] = [];
  private traps: Body[] = [];
  private belts: Body[] = [];
  private hammerHeads: Body[] = [];
  private leaderIdx = -1;
  private lastLeadChange = 0;
  leadChanges = 0;

  constructor(config: SimConfig<'ball-race'>) {
    super(config);
    this.init();
  }

  get p(): BallRaceParams {
    return this.params;
  }

  /** the course is sized from the video length; the track length setting scales it ±20 % */
  get lengthScale(): number {
    return Math.max(0.8, Math.min(1.2, this.p.trackLength / 6000));
  }

  /** hammers, trapdoors and belts cost time: the course gets shorter so someone still crosses the line */
  get obstacleSlack(): number {
    const p = this.p;
    const hard = p.difficulty === 'hard' ? 0.05 : 0;
    const trap = this.extras.has('trapdoors') ? 0.07 : 0;
    return Math.max(0.62, 1 - 0.08 * this.extras.size - trap - hard - (p.slowZones ? 0.04 : 0) - (p.gates ? 0.03 : 0));
  }

  /** time over which the schedule runs (laps run a little longer: the leader is allowed ahead of it) */
  get paceSpan(): number {
    return this.circular ? this.targetTime * 1.1 : this.targetTime;
  }

  get circular(): boolean {
    return this.p.trackType === 'circular';
  }

  protected setup(): void {
    const p = this.p;
    const W = this.width;
    const H = this.height;
    this.extras = new Set(raceExtras(p));
    // pacing: the field is guided to finish at this share of the available time (older settings: 0.86)
    const pace = Math.max(0.7, Math.min(0.96, p.finishPace ?? 0.86));
    this.targetTime = Math.max(8, this.deadline * pace - GO_TIME);
    const n = Math.max(2, Math.min(8, Math.floor(p.initialBalls)));
    const teams = p.teamMode && n >= 4;
    const comps = this.makeCompetitors(teams ? 2 : n);
    const r = Math.max(8, Math.min(28, p.ballRadius));
    if (this.circular) this.buildCircular(r);
    else {
      this.world.gravityY = Math.max(300, p.gravity);
      this.trackW = Math.min(W * 0.9, H * 0.72);
      this.x0 = (W - this.trackW) / 2;
      this.x1 = this.x0 + this.trackW;
      this.startY = 300;
      let end: number;
      if (p.trackType === 'shaft') end = this.buildShaft(r);
      else if (p.trackType === 'spiral') end = this.buildRings();
      else if (p.trackType === 'gauntlet') end = this.buildGauntlet(r);
      else end = this.buildRamps(r, p.trackType === 'serpentine');
      this.finishY = end + 110;
      this.floorY = this.finishY + 240;
      // side walls and the catch basin
      wall(this, this.x0 - 8, -400, this.x0 - 8, this.floorY + 8, 16);
      wall(this, this.x1 + 8, -400, this.x1 + 8, this.floorY + 8, 16);
      wall(this, this.x0 - 16, this.floorY + 8, this.x1 + 16, this.floorY + 8, 16);
      this.camX = this.camTargetX = W / 2;
      this.camY = this.camTargetY = H / 2;
    }
    // racers. On the gauntlet the start slots are drawn per seed (from a stream of their own, so the
    // physics stream is untouched): no colour owns the best slot. Older tracks keep their fixed order.
    const slotOf = Array.from({ length: n }, (_, i) => i);
    if (p.trackType === 'gauntlet') {
      const srng = new Rng(((p.seed >>> 0) ^ 0x5f3759df) >>> 0);
      for (let i = n - 1; i > 0; i--) {
        const j = srng.int(0, i + 1);
        [slotOf[i], slotOf[j]] = [slotOf[j], slotOf[i]];
      }
    }
    for (let i = 0; i < n; i++) {
      const comp = teams ? comps[i % 2] : comps[i];
      const [x, y] = this.spawnPoint(slotOf[i], n, r);
      const b = this.spawnObject(p.objectType, r, x, y, {
        color: comp.color,
        team: comp.index,
        force: true,
        restitution: Math.min(0.85, p.bounciness),
        friction: Math.max(0.05, p.friction),
      });
      if (!b) continue;
      b.category = RACER_CAT;
      if (!p.ballCollisions) b.mask = 0xffff & ~RACER_CAT;
      comp.bodies.push(b);
      const a = Math.atan2(y - this.cy, x - this.cx);
      this.racers.push({
        body: b,
        comp,
        progress: 0,
        best: 0,
        bestAt: 0,
        finished: false,
        out: false,
        place: 0,
        travelled: 0,
        lastAngle: a,
        skill: 0.95 + this.rng.next() * 0.09,
        phase: this.rng.angle(),
        lap: 0,
        prevY: b.y,
      });
    }
    if (p.elimination && n > 2 && !teams) {
      this.eliminationEvery = (this.targetTime * 0.8) / (n - 1);
      this.nextElimination = GO_TIME + this.eliminationEvery;
    }
    this.status = this.circular ? `Lap 1/${this.laps}` : '';
    if (!this.circular) {
      // start framed with the racers below the top HUD, not hidden under it
      this.updateCamera();
      this.camY = this.camTargetY;
    }
  }

  // ---- track builders ----------------------------------------------------------------------------------------
  private rampLine(k: number, x: number): number {
    const rp = this.ramps[k];
    const len = this.trackW - rp.gap;
    const u = rp.dir > 0 ? (x - this.x0) / len : (this.x1 - x) / len;
    return rp.y + rp.drop * Math.max(0, Math.min(1, u));
  }

  private buildRamps(r: number, serpentine: boolean): number {
    const p = this.p;
    const S = serpentine ? 215 : 250;
    const perRamp = this.trackW / (serpentine ? 380 : 440) + 0.4;
    const n = Math.max(4, Math.min(40, Math.round((this.targetTime / perRamp) * this.lengthScale * 0.82 * this.obstacleSlack)));
    const baseGap = Math.max(r * 3.4, 90);
    for (let k = 0; k < n; k++) {
      const asym = p.asymmetric ? this.rng.range(0.85, 1.25) : 1;
      const rp: Ramp = {
        y: this.startY + k * S,
        dir: k % 2 === 0 ? 1 : -1,
        drop: this.trackW * (serpentine ? 0.1 : 0.13) * asym,
        gap: baseGap * (p.asymmetric ? this.rng.range(0.9, 1.3) : 1),
      };
      rp.drop = Math.min(rp.drop, S - 2 * r - 60);
      this.ramps.push(rp);
      const xa = rp.dir > 0 ? this.x0 : this.x1;
      const xb = rp.dir > 0 ? this.x1 - rp.gap : this.x0 + rp.gap;
      const moving = p.movingPlatforms && k % 4 === 2;
      const body = moving ? this.movingRamp(xa, rp.y, xb, rp.y + rp.drop) : wall(this, xa, rp.y, xb, rp.y + rp.drop, 16, 'ramp');
      void body;
      const slopeA = Math.atan2(rp.drop, xb - xa);
      const along = (u: number) => [xa + (xb - xa) * u, rp.y + rp.drop * u] as const;
      if (serpentine) {
        for (const u of [0.35, 0.68]) {
          const [hx, hy] = along(u);
          this.addFixed(circle(15), hx, hy, { kind: 'hump', friction: 0.3 });
        }
      }
      // obstacles: deterministic, spread along the course
      if (p.spinners && k % 3 === 1 && k < n - 1) {
        const gx = rp.dir > 0 ? this.x1 - rp.gap / 2 : this.x0 + rp.gap / 2;
        const gy = (rp.y + rp.drop + rp.y + S) / 2 - 8;
        spinner(this, gx, gy, rp.gap * 0.85, 12, (k % 2 ? 1 : -1) * 3.2);
      }
      if (p.bumpers && k % 3 === 2) {
        const [bx, by] = along(this.rng.range(0.3, 0.6));
        bumper(this, bx, by - 2 * r - 44, 16);
      }
      if (p.gates && k % 4 === 3) {
        const gx = rp.dir > 0 ? xb - 10 : xb + 10;
        const h = 3 * r;
        gate(this, gx, rp.y + rp.drop - 8 - h / 2, 14, h, 0, -(h + 12), 2.6, 1.3, this.rng.range(0, 2.6));
      }
      if (p.boosters && k % 3 === 0 && k > 0) {
        const [zx, zy] = along(0.55);
        const z = zone(this, 'boost', zx, zy - 22, this.trackW * 0.22, 30, slopeA);
        const l = Math.hypot(xb - xa, rp.drop);
        z.data = { dx: (xb - xa) / l, dy: rp.drop / l };
        this.zones.push(z);
      }
      if (p.slowZones && k % 4 === 1) {
        const [zx, zy] = along(0.45);
        const z = zone(this, 'slow', zx, zy - 22, this.trackW * 0.2, 30, slopeA);
        this.zones.push(z);
      }
      // extra obstacles: one on every ramp after the first, cycling through this concept's kinds
      const kinds = [...this.extras];
      if (kinds.length && k >= 1 && k < n - 1) {
        const kind = kinds[(k - 1) % kinds.length];
        const l = Math.hypot(xb - xa, rp.drop);
        const ux = (xb - xa) / l;
        const uy = rp.drop / l;
        // pads / hatches lie flat on the ramp with their top facing up, whichever way the ramp runs
        const flat = slopeA > Math.PI / 2 ? slopeA - Math.PI : slopeA < -Math.PI / 2 ? slopeA + Math.PI : slopeA;
        if (kind === 'hammers') {
          const [hx, hy] = along(0.72);
          const len = Math.min(S - 40, 150 + r);
          this.pendulum(hx, hy - 8 - r * 1.25 - 26 - len, len, 1.05, 2.4 + this.rng.range(-0.3, 0.3), this.rng.angle(), Math.max(20, r * 1.15));
        } else if (kind === 'kickers') {
          const [kx, ky] = along(0.62);
          const z = zone(this, 'kicker', kx, ky - 16, 84, 22, flat);
          z.data = { dx: ux, dy: uy };
          this.kickers.push(z);
        } else if (kind === 'trapdoors') {
          const [tx, ty] = along(0.8);
          const z = zone(this, 'trap', tx, ty - 10, Math.max(r * 3.6, 84), 20, flat);
          const [sx, sy] = along(0.06);
          z.data = { phase: this.rng.range(0, TRAP_PERIOD), backX: sx, backY: sy - 2 * r - 14 };
          this.traps.push(z);
        } else {
          const [cx, cy] = along(0.22);
          const z = zone(this, 'belt', cx, cy - 16, this.trackW * 0.24, 24, slopeA);
          z.data = { dx: ux, dy: uy, phase: this.rng.range(0, BELT_SWITCH * 2) };
          this.belts.push(z);
        }
      }
    }
    if (p.portals && n >= 6) {
      const k = this.rng.int(1, Math.max(2, Math.floor(n / 2)));
      const k2 = Math.min(n - 1, k + 3);
      const xa = this.x0 + this.trackW * 0.5;
      const pp = portalPair(this, xa, this.rampLine(k, xa) - 2 * r - 42, xa, this.rampLine(k2, xa) - r - 24, Math.max(24, r * 1.4), '#c77dff');
      pp.b.data = { oneway: 1 };
      this.portals.push(pp.a, pp.b);
    }
    const last = this.ramps[n - 1];
    return last.y + last.drop + 60;
  }

  // ---- gauntlet: a course of mixed sections ----------------------------------------------------------------------
  /**
   * Stacks sections chosen from the concept's sequence until the course length (sized from the video
   * length) is reached, then a final sprint. Every section keeps at least a racer-and-a-half of clearance.
   */
  private buildGauntlet(r: number): number {
    const p = this.p;
    // slower racers (easy concepts have a lower ball speed) get a shorter course (cinematic; classic unchanged)
    const speedK = this.cinema.profile === 'classic' ? 1 : Math.max(0.74, Math.min(1, p.ballSpeed / 430));
    const L = Math.max(1800, this.targetTime * 205 * this.lengthScale * this.obstacleSlack * speedK);
    const seq = gauntletSections(p, 40);
    const SPRINT = 620;
    let y = this.startY;
    let extraIdx = 0;
    const kinds = [...this.extras];
    for (let i = 0; i < seq.length && y - this.startY < L - SPRINT; i++) {
      const k = seq[i];
      const extra = k === 'ramps' && i > 0 && kinds.length ? kinds[extraIdx++ % kinds.length] : undefined;
      y += this.buildSection(k, y, r, i, extra);
      this.sections.push(k);
      this.sectionEnds.push(y);
    }
    // final sprint: two long boost ramps — a fair run-in with room to overtake, the finish line in view
    const dir = this.sections.length % 2 ? -1 : 1;
    this.gauntletRamp(y + 40, dir, r, undefined, true);
    this.gauntletRamp(y + 300, -dir, r, undefined, true);
    return y + SPRINT;
  }

  private gauntletRamp(y: number, dir: number, r: number, extra?: RaceExtra, boost = false): void {
    const gap = Math.max(r * 3.4, 90);
    const drop = this.trackW * 0.13;
    const xa = dir > 0 ? this.x0 : this.x1;
    const xb = dir > 0 ? this.x1 - gap : this.x0 + gap;
    wall(this, xa, y, xb, y + drop, 16, 'ramp');
    const l = Math.hypot(xb - xa, drop);
    const ux = (xb - xa) / l;
    const uy = drop / l;
    const slopeA = Math.atan2(drop, xb - xa);
    const flat = slopeA > Math.PI / 2 ? slopeA - Math.PI : slopeA < -Math.PI / 2 ? slopeA + Math.PI : slopeA;
    const along = (u: number) => [xa + (xb - xa) * u, y + drop * u] as const;
    if (extra === 'hammers') {
      const [hx, hy] = along(0.7);
      const len = Math.min(210, 150 + r);
      this.pendulum(hx, hy - 8 - r * 1.25 - 26 - len, len, 1.05, 2.4 + this.rng.range(-0.3, 0.3), this.rng.angle(), Math.max(20, r * 1.15));
    } else if (extra === 'kickers') {
      const [kx, ky] = along(0.62);
      const z = zone(this, 'kicker', kx, ky - 16, 84, 22, flat);
      z.data = { dx: ux, dy: uy };
      this.kickers.push(z);
    } else if (extra === 'trapdoors') {
      const [tx, ty] = along(0.8);
      const z = zone(this, 'trap', tx, ty - 10, Math.max(r * 3.6, 84), 20, flat);
      // a short setback (back up the same ramp), not a loop back to its top
      const [sx, sy] = along(0.42);
      z.data = { phase: this.rng.range(0, TRAP_PERIOD), backX: sx, backY: sy - 2 * r - 14 };
      this.traps.push(z);
    } else if (extra === 'conveyors') {
      const [cx, cy] = along(0.25);
      const z = zone(this, 'belt', cx, cy - 16, this.trackW * 0.24, 24, slopeA);
      z.data = { dx: ux, dy: uy, phase: this.rng.range(0, BELT_SWITCH * 2) };
      this.belts.push(z);
    } else if (this.p.boosters || boost) {
      const [zx, zy] = along(0.55);
      const z = zone(this, 'boost', zx, zy - 22, this.trackW * 0.22, 30, slopeA);
      z.data = { dx: ux, dy: uy };
      this.zones.push(z);
    }
  }

  private pegRow(y: number, r: number, k: number, bumpers = false): void {
    const pegR = 9;
    const spacing = Math.max(r * 3.2 + pegR * 2, this.trackW / 8);
    const off = k % 2 ? spacing / 2 : 0;
    const lo = this.x0 + r * 2.5 + pegR;
    const hi = this.x1 - r * 2.5 - pegR;
    for (let x = this.x0 + spacing / 2 + off; x < this.x1; x += spacing) {
      let px = x + (this.p.asymmetric ? this.rng.range(-0.15, 0.15) * spacing : 0);
      if (px < lo) px = this.x0 + pegR;
      else if (px > hi) px = this.x1 - pegR;
      else if (bumpers && (k * 7 + Math.round(x)) % 9 === 0) {
        bumper(this, px, y, 16);
        continue;
      }
      if (px > this.x1 - pegR) continue;
      this.addFixed(circle(pegR), px, y, { kind: 'peg', restitution: 0.5, friction: 0.1 });
    }
  }

  /** Builds one section starting at y; returns its height. */
  private buildSection(kind: GauntletSection, y: number, r: number, i: number, extra?: RaceExtra): number {
    const cx = (this.x0 + this.x1) / 2;
    const W = this.trackW;
    switch (kind) {
      case 'ramps': {
        const dir = i % 2 ? -1 : 1;
        this.gauntletRamp(y + 40, dir, r, extra);
        this.gauntletRamp(y + 290, -dir, r);
        return 540;
      }
      case 'pegs': {
        for (let k = 0; k < 4; k++) this.pegRow(y + 60 + k * 120, r, k, this.p.bumpers);
        return 540;
      }
      case 'spinners': {
        spinner(this, this.x0 + W * 0.28, y + 150, W * 0.26, 12, 2.8);
        spinner(this, this.x0 + W * 0.72, y + 150, W * 0.26, 12, -2.8);
        this.pegRow(y + 300, r, i);
        return 360;
      }
      case 'split': {
        // a tent splits the field; the left lane has a booster, the right lane bumpers; they rejoin below
        wall(this, cx - 60, y + 90, cx, y + 40, 14, 'ramp');
        wall(this, cx, y + 40, cx + 60, y + 90, 14, 'ramp');
        wall(this, cx, y + 90, cx, y + 560, 16, 'divider');
        const lane = W / 2;
        const z = zone(this, 'boost', this.x0 + lane / 2, y + 320, lane - 30, 34);
        z.data = { dx: 0, dy: 1 };
        this.zones.push(z);
        bumper(this, cx + lane * 0.3, y + 230, 16);
        bumper(this, cx + lane * 0.7, y + 350, 16);
        bumper(this, cx + lane * 0.35, y + 470, 16);
        return 640;
      }
      case 'bumpers': {
        for (const [u, v] of [
          [0.2, 120],
          [0.5, 120],
          [0.8, 120],
          [0.35, 290],
          [0.65, 290],
        ] as const)
          bumper(this, this.x0 + W * u, y + v, 18);
        return 420;
      }
      case 'bottleneck': {
        funnel(this, cx + (this.p.asymmetric ? this.rng.range(-0.15, 0.15) * W : 0), y + 90, W, Math.max(r * 3.6, 100), 100, 14);
        return 300;
      }
      case 'gates': {
        this.pegRow(y + 50, r, i);
        gate(this, this.x0 + W / 4, y + 180, W / 2, 12, -W / 2, 0, 3, 1.6, this.rng.range(0, 3));
        gate(this, this.x1 - W / 4, y + 180, W / 2, 12, W / 2, 0, 3, 1.6, this.rng.range(0, 3));
        return 300;
      }
      case 'wind': {
        const z = zone(this, 'belt', cx, y + 140, W - 10, 70);
        z.data = { dx: 1, dy: 0, phase: this.rng.range(0, BELT_SWITCH * 2), wind: 1 };
        this.belts.push(z);
        this.pegRow(y + 270, r, i);
        return 340;
      }
      case 'drum': {
        const R = Math.min(W * 0.36, 220);
        const dcy = y + 170 + R;
        const gapA = 1.9;
        const ring = this.addKinematic(arc(R + 7, 14, [{ a: this.rng.angle(), size: gapA }]), cx, dcy, { kind: 'ring', pinned: true, friction: 0.3, restitution: 0.35 });
        ring.w = (i % 2 ? -1 : 1) * 1.15;
        const outer = R + 14;
        const half = Math.min(outer * Math.sin(gapA / 2) * 0.9, W / 2 - 30);
        const yEnd = dcy - Math.sqrt(outer * outer - half * half) - 3;
        wall(this, this.x0, dcy - outer - 150, cx - half, yEnd, 14, 'funnel');
        wall(this, this.x1, dcy - outer - 150, cx + half, yEnd, 14, 'funnel');
        return 2 * R + 250;
      }
      case 'hammer': {
        this.pendulum(cx, y + 30, 160, 1.15, 2.6 + this.rng.range(-0.3, 0.3), this.rng.angle(), Math.max(22, r * 1.2));
        this.pegRow(y + 300, r, i);
        return 360;
      }
      case 'slow': {
        this.zones.push(this.bandZone('slow', y + 90));
        this.pegRow(y + 210, r, i);
        return 280;
      }
    }
  }

  private movingRamp(xa: number, ya: number, xb: number, yb: number): Body {
    const len = Math.hypot(xb - xa, yb - ya);
    const b = this.addKinematic(box(len, 16), (xa + xb) / 2, (ya + yb) / 2, { kind: 'platform', angle: Math.atan2(yb - ya, xb - xa), friction: 0.5 });
    oscillate(this, b, xb - xa, 0, Math.min(70, this.trackW * 0.07), 2.8, this.rng.angle());
    return b;
  }

  /** Pendulum hammer: a rod and a heavy head swinging around a pivot (kinematic, driven every substep). */
  private pendulum(px: number, py: number, len: number, amp: number, period: number, phase: number, headR: number): void {
    const rod = this.addKinematic(box(10, len), px, py + len / 2, { kind: 'hammer-rod', color: HAMMER_COLOR, friction: 0.2 });
    const head = this.addKinematic(circle(headR), px, py + len, { kind: 'hammer', color: HAMMER_COLOR, restitution: 0.6, friction: 0.2 });
    this.hammerHeads.push(head);
    this.addFixed(circle(7), px, py, { kind: 'pivot', color: HAMMER_COLOR });
    this.addAnimator((t, h) => {
      const th = amp * Math.sin(((t + h) / period) * Math.PI * 2 + phase);
      const sx = Math.sin(th);
      const cy = Math.cos(th);
      RigidWorld.drive(rod, px + (sx * len) / 2, py + (cy * len) / 2, -th, h);
      RigidWorld.drive(head, px + sx * len, py + cy * len, 0, h);
    });
  }

  private buildShaft(r: number): number {
    const p = this.p;
    const rowGap = 150;
    const L = Math.max(1200, this.targetTime * 200 * this.lengthScale * this.obstacleSlack);
    const rows = Math.floor(L / rowGap);
    const pegR = 9;
    const spacing = Math.max(r * 3.2 + pegR * 2, this.trackW / 9);
    for (let k = 0; k < rows; k++) {
      const y = this.startY + k * rowGap;
      if (p.funnels && k % 4 === 3) {
        funnel(this, (this.x0 + this.x1) / 2 + (p.asymmetric ? this.rng.range(-0.2, 0.2) * this.trackW : 0), y + 50, this.trackW, Math.max(r * 3.4, 90), 90, 14);
        continue;
      }
      if (p.movingPlatforms && k % 5 === 2) {
        const b = this.addKinematic(box(this.trackW * 0.35, 14), (this.x0 + this.x1) / 2, y, { kind: 'platform' });
        oscillate(this, b, 1, 0, this.trackW * 0.3, 3.2, this.rng.angle());
        continue;
      }
      if (p.spinners && k % 5 === 4) {
        spinner(this, this.x0 + this.trackW * 0.3, y, this.trackW * 0.24, 12, 2.6);
        spinner(this, this.x0 + this.trackW * 0.7, y, this.trackW * 0.24, 12, -2.6);
        continue;
      }
      if (this.extras.has('hammers') && k % 5 === 1 && k > 1) {
        // a hammer swinging across the shaft
        this.pendulum((this.x0 + this.x1) / 2, y - 60, 120, 1.15, 2.6 + this.rng.range(-0.3, 0.3), this.rng.angle(), Math.max(22, r * 1.2));
        continue;
      }
      if (this.extras.has('conveyors') && k % 6 === 3) {
        // a sideways wind belt that flips direction
        const z = zone(this, 'belt', (this.x0 + this.x1) / 2, y, this.trackW - 10, 40);
        z.data = { dx: 1, dy: 0, phase: this.rng.range(0, BELT_SWITCH * 2), wind: 1 };
        this.belts.push(z);
      }
      const off = k % 2 ? spacing / 2 : 0;
      // pegs never sit closer to a wall than a ball can pass (no wedging)
      const lo = this.x0 + r * 2.5 + pegR;
      const hi = this.x1 - r * 2.5 - pegR;
      for (let x = this.x0 + spacing / 2 + off; x < this.x1; x += spacing) {
        const jx = p.asymmetric ? this.rng.range(-0.18, 0.18) * spacing : 0;
        let px = x + jx;
        // a peg too close to a wall to pass is moved flush against it (a deflector, no wedge, no free lane)
        if (px < lo) px = this.x0 + pegR;
        else if (px > hi) px = this.x1 - pegR;
        else if (p.bumpers && (k * 7 + Math.round(x)) % 11 === 0) {
          bumper(this, px, y, 16);
          continue;
        }
        if (px > this.x1 - pegR) continue;
        this.addFixed(circle(pegR), px, y, { kind: 'peg', restitution: 0.5, friction: 0.1 });
      }
      if (p.boosters && k % 6 === 1) this.zones.push(this.bandZone('boost', y + rowGap / 2));
      if (p.slowZones && k % 7 === 5) this.zones.push(this.bandZone('slow', y + rowGap / 2));
      if (p.gates && k % 6 === 4) {
        gate(this, this.x0 + this.trackW / 4, y + rowGap / 2, this.trackW / 2, 12, -this.trackW / 2, 0, 3, 1.6, this.rng.range(0, 3));
        gate(this, this.x1 - this.trackW / 4, y + rowGap / 2, this.trackW / 2, 12, this.trackW / 2, 0, 3, 1.6, this.rng.range(0, 3));
      }
    }
    if (p.portals && rows >= 8) {
      const ka = this.rng.int(1, Math.floor(rows / 2));
      const kb = Math.min(rows - 1, ka + 4);
      const x = this.x0 + this.trackW * this.rng.range(0.25, 0.75);
      const pp = portalPair(this, x, this.startY + ka * rowGap + rowGap / 2, x, this.startY + kb * rowGap + rowGap / 2, Math.max(26, r * 1.5), '#c77dff');
      pp.b.data = { oneway: 1 };
      this.portals.push(pp.a, pp.b);
    }
    return this.startY + rows * rowGap;
  }

  private bandZone(kind: 'boost' | 'slow', y: number): Body {
    const z = zone(this, kind, (this.x0 + this.x1) / 2, y, this.trackW - 10, 34);
    z.data = { dx: 0, dy: 1 };
    return z;
  }

  private buildRings(): number {
    const p = this.p;
    const R = Math.min(this.trackW * 0.36, 220);
    const pitch = 2 * R + 170;
    const n = Math.max(3, Math.min(14, Math.round((this.targetTime / 4) * this.lengthScale)));
    const cx = this.width / 2;
    for (let k = 0; k < n; k++) {
      const cy = this.startY + 60 + R + k * pitch;
      // a revolving drum with one wide opening: balls drop in when it faces up and out when it faces down
      const gapA = p.asymmetric ? this.rng.range(1.7, 2.1) : 1.9;
      const w = (k % 2 ? -1 : 1) * (p.asymmetric ? this.rng.range(0.9, 1.4) : 1.15);
      const g0 = this.rng.angle();
      const ring = this.addKinematic(arc(R + 7, 14, [{ a: g0, size: gapA }]), cx, cy, { kind: 'ring', pinned: true, friction: 0.3, restitution: 0.35 });
      ring.w = w;
      // funnel guiding onto the top of this drum; its walls end flush with the drum surface
      const outer = R + 14;
      const half = Math.min(outer * Math.sin(gapA / 2) * 0.9, this.trackW / 2 - 30);
      const yEnd = cy - Math.sqrt(outer * outer - half * half) - 3;
      wall(this, this.x0, cy - outer - 150, cx - half, yEnd, 14, 'funnel');
      wall(this, this.x1, cy - outer - 150, cx + half, yEnd, 14, 'funnel');
      if (p.bumpers && k % 3 === 1) bumper(this, cx, cy, Math.min(28, R * 0.15));
      if (p.spinners && k % 3 === 2) spinner(this, cx, cy, R * 0.8, 12, -w * 3);
    }
    return this.startY + 60 + (n - 1) * pitch + 2 * R + 40;
  }

  private buildCircular(r: number): void {
    const p = this.p;
    this.world.gravityY = 0;
    this.cx = this.width / 2;
    this.cy = this.height > this.width ? this.height * 0.56 : this.height * 0.53;
    this.rOut = Math.min(this.width, this.height) * 0.43;
    this.rIn = Math.max(this.rOut * 0.45, this.rOut - Math.max(8 * r, 150));
    this.addFixed(arc(this.rOut + 7, 14), this.cx, this.cy, { kind: 'track', restitution: 0.4, friction: 0.2 });
    this.addFixed(circle(this.rIn), this.cx, this.cy, { kind: 'infield', restitution: 0.4, friction: 0.2 });
    this.laps = Math.max(1, Math.min(6, Math.floor(p.laps)));
    const rm = (this.rIn + this.rOut) / 2;
    const width = this.rOut - this.rIn;
    const needed = (this.laps * Math.PI * 2 * rm) / (this.targetTime * 0.95);
    this.vBase = Math.min(950, needed * Math.max(0.9, Math.min(1.25, p.ballSpeed / 420)));
    const at = (a: number, d: number) => [this.cx + Math.cos(a) * d, this.cy + Math.sin(a) * d] as const;
    const slots = 6;
    for (let i = 1; i < slots; i++) {
      const a = -Math.PI / 2 + (i / slots) * Math.PI * 2 + (p.asymmetric ? this.rng.range(-0.25, 0.25) : 0);
      const kind = i % 5;
      if (p.bumpers && kind === 1) {
        const [x, y] = at(a, rm + this.rng.range(-0.2, 0.2) * width);
        const b = bumper(this, x, y, Math.min(22, width * 0.12));
        void b;
      }
      if (p.spinners && kind === 2) {
        const [x, y] = at(a, rm);
        spinner(this, x, y, width * 0.5, 12, 2.4);
      }
      if (p.gates && kind === 3) {
        const [x, y] = at(a, this.rOut - width * 0.3);
        const g = this.addKinematic(box(width * 0.55, 14), x, y, { kind: 'gate', angle: a });
        const ph = this.rng.range(0, 3);
        const ux = Math.cos(a) * width * 0.4;
        const uy = Math.sin(a) * width * 0.4;
        this.addAnimator((tt, h) => {
          const q = (tt + h + ph) % 3;
          const k = q < 0.3 ? q / 0.3 : q < 1.5 ? 1 : q < 1.8 ? 1 - (q - 1.5) / 0.3 : 0;
          RigidWorld.drive(g, x + ux * k, y + uy * k, a, h);
        });
      }
      if (p.boosters && kind === 4) {
        const [x, y] = at(a, rm);
        const z = roundZone(this, 'boost', x, y, width * 0.32);
        this.zones.push(z);
      }
      if (p.slowZones && kind === 0) {
        const [x, y] = at(a, rm);
        this.zones.push(roundZone(this, 'slow', x, y, width * 0.28));
      }
      if (p.movingPlatforms && kind === 2) {
        const [x, y] = at(a + 0.4, rm);
        const b = this.addKinematic(circle(Math.min(20, width * 0.11)), x, y, { kind: 'bumper' });
        oscillate(this, b, Math.cos(a + 0.4), Math.sin(a + 0.4), width * 0.3, 2.4, this.rng.angle());
      }
    }
    if (p.portals) {
      const a = -Math.PI / 2 + this.rng.range(0.8, 2.2);
      const [ax, ay] = at(a, this.rIn + width * 0.2);
      const [bx, by] = at(a + 1, this.rIn + width * 0.35);
      const pp = portalPair(this, ax, ay, bx, by, Math.max(22, r * 1.3), '#c77dff');
      pp.b.data = { oneway: 1 };
      this.portals.push(pp.a, pp.b);
    }
  }

  private spawnPoint(i: number, n: number, r: number): [number, number] {
    if (this.circular) {
      const width = this.rOut - this.rIn;
      const perRow = Math.max(1, Math.floor(width / (r * 2.6)));
      const row = Math.floor(i / perRow);
      const col = i % perRow;
      const d = this.rIn + r * 1.4 + col * r * 2.6;
      const a = -Math.PI / 2 - 0.05 - (row * r * 2.8) / ((this.rIn + this.rOut) / 2);
      return [this.cx + Math.cos(a) * d, this.cy + Math.sin(a) * d];
    }
    const spanStart = this.x0 + r * 1.6;
    const span = (this.p.trackType === 'spiral' ? this.trackW : this.trackW * 0.7) - r * 3.2;
    const x = spanStart + (n === 1 ? span / 2 : (span * i) / (n - 1));
    const y = this.startY - 2 * r - 70;
    if (!this.startGate) this.startGate = this.addFixed(box(this.trackW, 12), (this.x0 + this.x1) / 2, y + r + 8, { kind: 'start-gate' });
    return [Math.min(this.x1 - r * 1.5, x), y];
  }

  // ---- race logic -----------------------------------------------------------------------------------------
  protected onContact(m: Manifold): void {
    const a = m.a;
    const b = m.b;
    if (a.kind === 'bumper' && b.type === 'dynamic') {
      kick(b, a, 520);
      this.emit('score', 0.4, 3);
    } else if (b.kind === 'bumper' && a.type === 'dynamic') {
      kick(a, b, 520);
      this.emit('score', 0.4, 3);
    } else if ((a.kind === 'hammer' && b.type === 'dynamic') || (b.kind === 'hammer' && a.type === 'dynamic')) {
      const ball = a.type === 'dynamic' ? a : b;
      const head = a.type === 'dynamic' ? b : a;
      if (ball.cooldown <= 0) {
        kick(ball, head, 460);
        ball.cooldown = 0.4;
        this.emit('chain', 0.8, 2);
        this.burst(ball.x, ball.y, HAMMER_COLOR, 8, 260, 3);
      }
    }
  }

  protected onSensorEnter(s: Body, o: Body): void {
    if (o.type !== 'dynamic') return;
    if (s.kind === 'portal' && !s.data?.oneway) {
      const exit = this.portals[this.portals.indexOf(s) + 1];
      if (exit) {
        teleport(this, o, exit.x, exit.y, 0, 0, 1.2);
        const racer = this.racers.find((r) => r.body === o);
        if (racer) this.entEvent({ type: 'shortcut', comps: [racer.comp.index], intensity: 0.7, importance: 4, x: o.x, y: o.y });
      }
    } else if (s.kind === 'boost') {
      this.emit('checkpoint', 0.5, 2);
      const racer = this.racers.find((r) => r.body === o);
      if (racer) this.entEvent({ type: 'boost', comps: [racer.comp.index], intensity: 0.5, importance: 2, x: o.x, y: o.y });
    } else if (s.kind === 'kicker' && o.cooldown <= 0) {
      // spring pad: launch up and forward along the ramp
      const dx = Number(s.data?.dx ?? 0);
      o.vx = dx * 380 + o.vx * 0.3;
      o.vy = -560;
      o.cooldown = 0.5;
      s.flash = 1;
      this.emit('split', 0.6, 1);
      const racer = this.racers.find((r) => r.body === o);
      if (racer) this.entEvent({ type: 'boost', comps: [racer.comp.index], intensity: 0.85, importance: 3, x: o.x, y: o.y });
      this.burst(o.x, o.y + 10, KICKER_COLOR, 10, 300, 3);
    }
  }

  private trapOpen(s: Body): boolean {
    const ph = Number(s.data?.phase ?? 0);
    return (this.time + ph) % TRAP_PERIOD < TRAP_OPEN;
  }

  /** conveyors: +1 = pushing forward, −1 = braking */
  private beltDir(s: Body): number {
    const ph = Number(s.data?.phase ?? 0);
    return Math.floor((this.time + ph) / BELT_SWITCH) % 2 === 0 ? 1 : -1;
  }

  protected onSensorStay(s: Body, o: Body): void {
    if (o.type !== 'dynamic') return;
    if (s.kind === 'boost') {
      if (this.circular) {
        const a = Math.atan2(o.y - this.cy, o.x - this.cx);
        boost(o, -Math.sin(a), Math.cos(a), this.vBase * 1.6);
      } else boost(o, Number(s.data?.dx ?? 0), Number(s.data?.dy ?? 1), this.p.trackType === 'shaft' ? 480 : 700);
    } else if (s.kind === 'slow') slow(o, 0.2, 1 / 240);
    else if (s.kind === 'trap' && this.trapOpen(s) && o.cooldown <= 0) {
      // trapdoor open: the racer drops back to the start of this ramp
      const racer = this.racers.find((r) => r.body === o);
      if (racer && !racer.finished && !racer.out) {
        const bx = Number(s.data?.backX ?? o.x);
        let by = Number(s.data?.backY ?? o.y);
        const rr = o.boundR;
        for (let tries = 0; tries < 8 && this.racers.some((q) => q.body !== o && !q.out && Math.hypot(q.body.x - bx, q.body.y - by) < rr * 2.3); tries++) by -= rr * 2.4;
        teleport(this, o, bx, by, 0, 0, 1.2);
        this.entEvent({ type: 'setback', comps: [racer.comp.index], intensity: 0.7, importance: 4, x: o.x, y: o.y });
        this.burst(s.x, s.y, TRAP_COLOR, 14, 320, 4);
        this.emit('portal', 0.7, 1);
        this.updateProgress(racer);
        racer.best = racer.progress;
        racer.bestAt = this.time;
      }
    } else if (s.kind === 'belt') {
      const dir = this.beltDir(s);
      const dx = Number(s.data?.dx ?? 1);
      const dy = Number(s.data?.dy ?? 0);
      if (s.data?.wind) {
        o.vx += (dir * 900) / 240;
      } else if (dir > 0) boost(o, dx, dy, 620);
      else {
        // braking belt: bleeds speed along the slope but never stops a racer
        const along = o.vx * dx + o.vy * dy;
        if (along > 110) {
          const cut = Math.min(along - 110, 1100 / 240);
          o.vx -= dx * cut;
          o.vy -= dy * cut;
        }
      }
    }
  }

  protected raceStarted(): boolean {
    return this.started;
  }

  protected finishLine(): [number, number, number, number] | null {
    return this.circular ? null : [this.x0, this.finishY, this.x1, this.finishY];
  }

  protected beforeStep(dt: number): void {
    for (const r of this.racers) r.prevY = r.body.y;
    if (this.time >= GO_TIME && !this.started) {
      this.started = true;
      if (this.startGate) this.world.remove(this.startGate);
      this.startGate = null;
      this.emit('checkpoint', 0.6, 0);
      this.status = '';
    }
    if (!this.circular || this.time < GO_TIME) return;
    // top-down propulsion: each racer steers along the track at its own (varying) pace
    const rm = (this.rIn + this.rOut) / 2;
    const expected = Math.min(1, (this.time - GO_TIME) / this.paceSpan);
    for (const r of this.racers) {
      if (r.out || r.finished) continue;
      const b = r.body;
      const dx = b.x - this.cx;
      const dy = b.y - this.cy;
      const d = Math.hypot(dx, dy) || 1;
      const tx = -dy / d;
      const ty = dx / d;
      const lag = Math.max(0, expected - r.progress);
      // how far ahead of the schedule this racer may run drifts over time → racers surge in turn (overtakes)
      const cap = 0.015 + 0.06 * (0.5 + 0.5 * Math.sin(this.time * 0.33 + r.phase * 2));
      const v =
        this.vBase *
        r.skill *
        (1 + 0.15 * Math.sin(this.time * (0.55 + 0.1 * (r.comp.index % 4)) + r.phase)) *
        (1 + Math.min(0.6, lag * 2.5)) *
        (expected - r.progress < -cap ? Math.max(0.55, 1 + (expected - r.progress + cap) * 3) : 1);
      // every racer drifts between inside and outside lines, so they can pass each other
      const lane = rm + (this.rOut - this.rIn) * 0.26 * Math.sin(this.time * 0.45 + r.phase);
      const radial = (lane - d) * 1.2;
      const wantX = tx * v + (dx / d) * radial;
      const wantY = ty * v + (dy / d) * radial;
      const k = Math.min(1, dt * 2.2);
      b.vx += (wantX - b.vx) * k;
      b.vy += (wantY - b.vy) * k;
    }
  }

  protected afterStep(): void {
    if (this.time < GO_TIME) return;
    if (this.sections.length && this.cinema.profile !== 'classic') this.sectionEntry();
    const expected = Math.min(1, (this.time - GO_TIME) / this.paceSpan);
    const crossing: Array<{ r: Racer; frac: number }> = [];
    // final stretch (cinematic): when the whole field is behind the schedule, every racer gets the same
    // extra pull — the order stays the racers' own, only the pace is kept so the line is reached in time
    let leadP = 0;
    for (const r of this.racers) if (!r.out && !r.finished) leadP = Math.max(leadP, r.progress);
    const fieldLag = this.cinema.profile === 'classic' || leadP < 0.8 ? 0 : Math.max(0, expected - leadP);
    for (const r of this.racers) {
      if (r.out || r.finished) continue;
      const b = r.body;
      this.updateProgress(r);
      if (r.progress > r.best + 0.004) {
        r.best = r.progress;
        r.bestAt = this.time;
      }
      if (!this.circular) {
        // catch-up assist (stronger gravity + push along the course) and anti-stuck hop. In the final
        // stretch there is no catch-up (the finish is decided by the racers alone); only the brake on
        // racers far ahead of the schedule stays, the same for every racer, so the race keeps its length.
        const raw = expected - r.progress;
        // (the classic profile keeps the original behaviour, so historical concepts replay identically)
        const lag = r.progress >= 0.8 ? (this.cinema.profile === 'classic' ? 0 : Math.min(0, raw)) : raw;
        // pace governor: catch-up for laggards, braking for racers far ahead of the schedule
        b.gravityScale = lag > 0.04 ? 1 + Math.min(1.6, lag * 4) : lag < -0.05 ? Math.max(0.3, 1 + (lag + 0.05) * 5) : 1;
        if (r.progress >= 0.8 && fieldLag > 0.02) b.gravityScale = Math.max(b.gravityScale, 1 + Math.min(1.4, fieldLag * 6));
        if (lag < -0.08) slow(b, Math.max(0.25, 1 + (lag + 0.08) * 4), 1 / 240);
        const [fx, fy] = this.flow(b.x, b.y);
        const pull = r.progress >= 0.8 && fieldLag > 0.02 ? fieldLag : lag;
        if (pull > 0.04 || (r.progress >= 0.8 && fieldLag > 0.02)) {
          const push = Math.min(260, Math.max(pull, 0.02) * 900) / 240;
          b.vx += fx * push;
          b.vy += Math.max(0, fy) * push;
        }
        const stuckFor = this.p.trackType === 'spiral' ? 4 : 1.8;
        if (this.time - r.bestAt > stuckFor) {
          r.bestAt = this.time;
          const toCentre = Math.sign((this.x0 + this.x1) / 2 - b.x);
          b.vx += fx * 260 + toCentre * 140 + (this.rng.next() - 0.5) * 120;
          b.vy -= 260;
        }
        if (b.y > this.finishY) crossing.push({ r, frac: (this.finishY - r.prevY) / Math.max(1e-9, b.y - r.prevY) });
      } else if (this.time - r.bestAt > 2) {
        r.bestAt = this.time;
        const a = Math.atan2(b.y - this.cy, b.x - this.cx);
        b.vx += -Math.sin(a) * 300;
        b.vy += Math.cos(a) * 300;
      }
    }
    // racers crossing in the same step finish in the order they reached the line within the step
    // (sub-step interpolation); an exact tie keeps the lower competitor number — documented tie rule
    crossing.sort((a, b) => a.frac - b.frac || a.r.comp.index - b.r.comp.index);
    for (const x of crossing) this.finishRacer(x.r);
    for (const c of this.competitors) {
      const mine = this.racers.filter((r) => r.comp === c);
      c.progress = Math.max(0, ...mine.map((r) => (r.finished ? 1 : r.out ? 0 : r.progress)));
    }
    this.checkpoints();
    this.leadChange();
    if (this.time >= this.nextElimination && !this.finished) this.eliminateLast();
    this.updateCamera();
    if (this.circular) {
      const lead = Math.max(...this.racers.filter((r) => !r.out).map((r) => r.lap), 0);
      this.status = this.finished ? '' : `Lap ${Math.min(this.laps, lead + 1)}/${this.laps}`;
      if (!this.finalLapShown && this.laps > 1 && lead === this.laps - 1) {
        this.finalLapShown = true;
        this.showBanner('FINAL LAP', '', '#ffd166', 1.4);
        this.emit('checkpoint', 0.9, 4);
      }
    }
    this.resolve();
  }

  private updateProgress(r: Racer): void {
    const b = r.body;
    if (this.circular) {
      const a = Math.atan2(b.y - this.cy, b.x - this.cx);
      let d = a - r.lastAngle;
      if (d > Math.PI) d -= Math.PI * 2;
      if (d < -Math.PI) d += Math.PI * 2;
      r.lastAngle = a;
      r.travelled += d;
      const total = Math.PI * 2 * this.laps;
      r.progress = Math.max(0, Math.min(1, r.travelled / total));
      const lap = Math.floor(r.travelled / (Math.PI * 2));
      if (lap > r.lap && lap < this.laps) {
        r.lap = lap;
        this.emit('checkpoint', 0.6, lap);
        this.burst(b.x, b.y, r.comp.color, 8, 220, 3);
      }
      if (r.travelled >= total) this.finishRacer(r);
      return;
    }
    r.progress = Math.max(0, Math.min(1, (b.y - this.startY) / (this.finishY - this.startY)));
  }

  /** intended direction of travel at a point (linear tracks) */
  private flow(x: number, y: number): [number, number] {
    if (this.p.trackType !== 'zigzag' && this.p.trackType !== 'serpentine') return [0, 1];
    const S = this.ramps.length > 1 ? this.ramps[1].y - this.ramps[0].y : 250;
    const k0 = Math.max(0, Math.floor((y - this.startY) / S) - 1);
    for (let k = k0; k < Math.min(this.ramps.length, k0 + 4); k++) {
      if (this.rampLine(k, x) > y) {
        const rp = this.ramps[k];
        const l = Math.hypot(this.trackW - rp.gap, rp.drop);
        return [(rp.dir * (this.trackW - rp.gap)) / l, rp.drop / l];
      }
    }
    return [0, 1];
  }

  private checkpoints(): void {
    if (this.circular) return;
    const lead = Math.max(0, ...this.racers.map((r) => (r.out ? 0 : r.progress)));
    const n = Math.floor(lead * 5);
    if (n > this.checkpointsHit && n < 5) {
      this.checkpointsHit = n;
      if (n === 4 && !this.finished) {
        // the last fifth: announce it so viewers stay for the finish (the presentation director does it
        // when announcements are on)
        const leader = this.racers.filter((r) => !r.out).reduce((a, b) => (b.progress > a.progress ? b : a), this.racers[0]);
        this.entEvent({ type: 'final-stretch', comps: leader ? [leader.comp.index] : [], intensity: 0.8, importance: 7 });
        if (!this.cinema.announcements) {
          this.showBanner('FINAL STRETCH!', leader ? `${leader.comp.name} leads` : '', leader?.comp.color ?? '#ffd166', 1.5);
          this.emit('cue', 0.75, 6);
        }
        this.status = 'Who will win?';
        return;
      }
      this.emit('checkpoint', 0.7, n);
      this.status = `${n * 20}% of the course`;
    }
  }

  /**
   * The leader enters the next gauntlet section: a new obstacle on screen. Signature sections get a
   * headline (the director spaces them against overtakes); every entry counts as a moment.
   */
  private sectionEntry(): void {
    let lead: Racer | null = null;
    for (const r of this.racers) if (!r.out && !r.finished && (!lead || r.body.y > lead.body.y)) lead = r;
    if (!lead) return;
    while (this.sectionsSeen < this.sections.length && lead.body.y > (this.sectionsSeen ? this.sectionEnds[this.sectionsSeen - 1] : this.startY) + 20) {
      const k = this.sections[this.sectionsSeen];
      // each signature section is announced once (a repeat is just a moment)
      const text = this.sectionsSeen > 0 && !this.headlined.has(k) ? SECTION_HEADLINE[k] : '';
      if (text) this.headlined.add(k);
      this.entEvent({
        type: 'milestone',
        comps: [lead.comp.index],
        intensity: 0.4,
        importance: 3,
        label: text ? `say:${text}|${lead.comp.name} leads in` : `section-${k}`,
        x: lead.body.x,
        y: lead.body.y,
      });
      this.sectionsSeen++;
    }
  }

  /** "Blue takes the lead!" — overtakes are the moments viewers wait for */
  private leadChange(): void {
    if (this.finished || this.time < GO_TIME + 2.5) return;
    let lead: Racer | null = null;
    for (const r of this.racers) if (!r.out && !r.finished && (!lead || r.progress > lead.progress + 0.002)) lead = r;
    if (!lead) return;
    const idx = lead.comp.index;
    if (idx === this.leaderIdx) return;
    const first = this.leaderIdx < 0;
    if (!first && this.time - this.lastLeadChange < 1.6) return;
    this.leaderIdx = idx;
    this.lastLeadChange = this.time;
    if (first || this.competitors.length < 2 || this.p.teamMode) return;
    this.leadChanges++;
    if (!this.cinema.announcements) this.status = `${lead.comp.name} takes the lead!`;
    this.emit('score', 0.55, 5 + (this.leadChanges % 4));
    this.burst(lead.body.x, lead.body.y, lead.comp.color, 8, 240, 3);
  }

  private finishRacer(r: Racer): void {
    if (r.finished || r.out) return;
    r.finished = true;
    r.progress = 1;
    r.place = ++this.places;
    const b = r.body;
    this.burst(b.x, b.y, r.comp.color, 24, 420, 5);
    this.emit('checkpoint', 1, r.place);
    const teams = this.competitors.length === 2 && this.racers.length >= 4 && this.p.teamMode;
    if (teams) r.comp.score += Math.max(1, this.racers.length - r.place + 1);
    else if (r.comp.finishTime < 0) r.comp.finishTime = this.time;
    if (this.circular) this.removeObject(b);
    if (!teams && r.place === 1) {
      this.finish(r.comp, `finished in ${this.time.toFixed(1)}s`);
      if (this.p.trackType !== 'circular') this.slowMotion(1.2, 0.35);
    }
  }

  private eliminateLast(): void {
    const alive = this.racers.filter((r) => !r.out && !r.finished);
    if (alive.length <= 2 || this.racers.filter((r) => !r.out).length <= 2) {
      this.nextElimination = Infinity;
      return;
    }
    this.nextElimination += this.eliminationEvery;
    const last = [...alive].sort((a, b) => a.progress - b.progress || b.comp.index - a.comp.index)[0];
    last.out = true;
    this.eliminate(last.comp, last.body.x, last.body.y);
    this.removeObject(last.body);
  }

  private resolve(): void {
    if (this.finished) return;
    const teams = this.p.teamMode && this.competitors.length === 2 && this.racers.length >= 4;
    const pending = this.racers.filter((r) => !r.out && !r.finished);
    if (teams && pending.length === 0) {
      const w = [...this.competitors].sort((a, b) => b.score - a.score || b.progress - a.progress)[0];
      this.finish(w, `${w.score} team points`);
      return;
    }
    if (this.time >= this.deadline) {
      const w = teams
        ? [...this.competitors].sort((a, b) => b.score + b.progress - (a.score + a.progress) || a.index - b.index)[0]
        : (this.ranking().find((c) => c.outTime < 0) ?? this.competitors[0]);
      this.finish(w, teams ? `${w.score} team points` : 'led the race at the buzzer');
    }
  }

  private updateCamera(): void {
    if (this.circular) return;
    const active = this.racers.filter((r) => !r.out && !r.finished);
    let y: number;
    if (this.cinema.dynamicCamera && this.cinema.cameraTracking === 'group' && active.length > 1) {
      // group framing: the leading pack (leader weighted most), so viewers following a racer behind still see it
      const pack = [...active].sort((a, b) => b.body.y - a.body.y).slice(0, 3);
      const w = [3, 2, 1.5];
      let sy = 0;
      let sw = 0;
      pack.forEach((r, i) => {
        sy += r.body.y * w[i];
        sw += w[i];
      });
      y = Math.min(sy / sw, pack[0].body.y - this.height * 0.05);
    } else {
      const follow = active.length ? active.reduce((a, b) => (b.body.y > a.body.y ? b : a)) : null;
      y = follow ? follow.body.y : this.floorY;
    }
    // the lower bound lets the start gate sit at ~40% of the frame (the walls reach above the course top)
    this.camTargetY = Math.max(this.height * 0.25, Math.min(this.floorY + 80 - this.height / 2, y + this.height * 0.1));
  }

  protected competitorValue(c: Competitor): string {
    if (c.outTime >= 0) return 'OUT';
    if (this.p.teamMode && this.competitors.length === 2 && this.racers.length >= 4) return `${c.score} pts`;
    if (c.finishTime >= 0) return `${c.finishTime.toFixed(1)}s`;
    return `${Math.round(c.progress * 100)}%`;
  }

  protected counter() {
    return { label: 'Finished', value: this.places };
  }

  hud(): HudData | null {
    const h = super.hud() ?? {};
    h.rowsTitle = this.circular ? 'Standings' : 'Positions';
    if (this.finished) delete h.status;
    return h;
  }

  // ---- drawing --------------------------------------------------------------------------------------------
  private zonePath(ctx: CanvasRenderingContext2D, z: Body): void {
    ctx.beginPath();
    ctx.moveTo(z.wv[0], z.wv[1]);
    for (let i = 2; i < z.wv.length; i += 2) ctx.lineTo(z.wv[i], z.wv[i + 1]);
    ctx.closePath();
  }

  private drawBelt(ctx: CanvasRenderingContext2D, z: Body, t: number): void {
    const dir = this.beltDir(z);
    const col = dir > 0 ? BELT_COLOR : BELT_BRAKE_COLOR;
    const ang = Math.atan2(Number(z.data?.dy ?? 0), Number(z.data?.dx ?? 1)) + (dir > 0 ? 0 : Math.PI);
    drawZone(ctx, z, col, 'boost', t * (dir > 0 ? 1.6 : 1), ang);
  }

  private drawTrap(ctx: CanvasRenderingContext2D, z: Body): void {
    const open = this.trapOpen(z);
    const ph = (this.time + Number(z.data?.phase ?? 0)) % TRAP_PERIOD;
    const warn = !open && ph > TRAP_PERIOD - 0.6;
    ctx.save();
    this.zonePath(ctx, z);
    if (open) {
      ctx.fillStyle = '#05050a';
      ctx.fill();
      ctx.shadowColor = TRAP_COLOR;
      ctx.shadowBlur = 18;
      ctx.strokeStyle = TRAP_COLOR;
      ctx.lineWidth = 4;
      ctx.stroke();
    } else {
      ctx.fillStyle = rgba(TRAP_COLOR, warn && Math.floor(this.time * 8) % 2 ? 0.75 : 0.4);
      ctx.shadowColor = TRAP_COLOR;
      ctx.shadowBlur = warn ? 16 : 6;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.clip();
      // hazard stripes
      ctx.strokeStyle = rgba('#ffd166', 0.85);
      ctx.lineWidth = 5;
      const R = z.boundR;
      for (let d = -R * 2; d < R * 2; d += 16) {
        ctx.beginPath();
        ctx.moveTo(z.x + d, z.y - R);
        ctx.lineTo(z.x + d + R, z.y + R);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private drawKicker(ctx: CanvasRenderingContext2D, z: Body): void {
    const squash = z.flash > 0 ? 0.6 + 0.4 * (1 - z.flash) : 1;
    ctx.save();
    ctx.translate(z.x, z.y);
    ctx.rotate(z.angle);
    const w = 84;
    // spring coil
    ctx.strokeStyle = rgba(KICKER_COLOR, 0.9);
    ctx.lineWidth = 4;
    ctx.beginPath();
    const coils = 6;
    for (let i = 0; i <= coils * 2; i++) {
      const x = -w / 2 + 8 + ((w - 16) * i) / (coils * 2);
      const y = 9 - (i % 2 ? 14 : 0) * squash;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    // pad
    ctx.shadowColor = KICKER_COLOR;
    ctx.shadowBlur = 18;
    ctx.fillStyle = KICKER_COLOR;
    ctx.fillRect(-w / 2, -8 - 8 * squash, w, 9);
    // up arrow
    ctx.shadowBlur = 0;
    ctx.fillStyle = rgba(KICKER_COLOR, 0.85);
    ctx.beginPath();
    ctx.moveTo(0, -46 - 6 * squash);
    ctx.lineTo(-12, -28 - 6 * squash);
    ctx.lineTo(12, -28 - 6 * squash);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawHammerHead(ctx: CanvasRenderingContext2D, hd: Body): void {
    const r = hd.shape.kind === 'circle' ? hd.shape.r : hd.boundR;
    ctx.save();
    ctx.translate(hd.x, hd.y);
    const g = ctx.createRadialGradient(-r * 0.35, -r * 0.35, r * 0.1, 0, 0, r);
    g.addColorStop(0, '#fff3d6');
    g.addColorStop(0.4, HAMMER_COLOR);
    g.addColorStop(1, '#9c4a00');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  }

  protected drawEnvironment(ctx: CanvasRenderingContext2D, assets: RenderAssets): void {
    void assets;
    const t = this.time;
    for (const z of this.zones) {
      if (z.kind === 'boost')
        drawZone(
          ctx,
          z,
          '#06d6a0',
          'boost',
          t,
          this.circular ? Math.atan2(z.y - this.cy, z.x - this.cx) + Math.PI / 2 : Math.atan2(Number(z.data?.dy ?? 1), Number(z.data?.dx ?? 0)),
        );
      else drawZone(ctx, z, '#ef476f', 'slow', t);
    }
    for (const pb of this.portals) drawPortal(ctx, pb, t);
    for (const z of this.belts) this.drawBelt(ctx, z, t);
    for (const z of this.traps) this.drawTrap(ctx, z);
    for (const z of this.kickers) this.drawKicker(ctx, z);
    this.drawFixedBodies(ctx);
    for (const hd of this.hammerHeads) this.drawHammerHead(ctx, hd);
    // finish line (checkered)
    const sq = 20;
    if (this.circular) {
      ctx.save();
      ctx.translate(this.cx, this.cy);
      ctx.rotate(-Math.PI / 2);
      for (let d = this.rIn, i = 0; d < this.rOut; d += sq, i++) {
        for (let j = 0; j < 2; j++) {
          ctx.fillStyle = (i + j) % 2 ? '#ffffff' : '#111111';
          ctx.fillRect(d, -sq + j * sq, Math.min(sq, this.rOut - d), sq);
        }
      }
      ctx.restore();
    } else {
      for (let x = this.x0, i = 0; x < this.x1; x += sq, i++) {
        for (let j = 0; j < 2; j++) {
          ctx.fillStyle = (i + j) % 2 ? '#ffffff' : '#111111';
          ctx.fillRect(x, this.finishY - sq + j * sq, Math.min(sq, this.x1 - x), sq);
        }
      }
      ctx.fillStyle = rgba(this.appearance.boundaryColor, 0.12);
      ctx.fillRect(this.x0, this.finishY + sq, this.trackW, this.floorY - this.finishY - sq);
    }
  }
}
