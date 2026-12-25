import { RigidSimulation, type Competitor } from '../../engine/core/rigidSimulation';
import type { Manifold } from '../../engine/rigid/collide';
import type { Body } from '../../engine/rigid/body';
import { box } from '../../engine/rigid/shapes';
import { RigidWorld } from '../../engine/rigid/world';
import { bumper, drawPortal, drawZone, kick, peg, portalPair, roundZone, spinner, wall, zone } from '../../engine/environments/obstacles';
import { boost, cloneObject, teleport } from '../../engine/mechanics/mechanics';
import type { PinballParams } from '../../types/settings';
import type { HudData, RenderAssets, SimConfig } from '../../types/simulation';
import { rgba } from '../../utils/color';

const FLIP_UP = 0.09;
const FLIP_HOLD = 0.16;
const FLIP_DOWN = 0.22;
const BUMPER_POINTS = 10;
const TARGET_POINTS = 50;
const SLING_POINTS = 5;
/** balls on the table at once (readability), independent of the object cap */
const ACTIVE_MAX = 26;
/** chance that an auto flipper reacts to an approaching ball */
const FLIP_CHANCE = 0.78;

interface Flipper {
  body: Body;
  px: number;
  py: number;
  len: number;
  side: 1 | -1;
  rest: number;
  up: number;
  /** physics time of the last trigger (−1 = idle) */
  t0: number;
  /** the flipper ignores balls until this physics time (a missed save) */
  skipUntil: number;
}

interface Popup {
  x: number;
  y: number;
  text: string;
  color: string;
  t: number;
}

/**
 * Pinball Multiplier: balls of several colours are launched into a table with bumpers, slingshots,
 * auto-flippers (or spinners), multiplier zones, multiball zones, portals and bonus targets.
 * Every hit scores for the ball's colour; the best colour at the end wins.
 */
export class PinballSimulation extends RigidSimulation<'pinball'> {
  readonly template = 'pinball' as const;
  paddles: Body[] = [];
  flippers: Flipper[] = [];
  launched = 0;
  multiballs = 0;
  private nextLaunch = 0.6;
  private popups: Popup[] = [];
  private zonesMult: Body[] = [];
  private zonesMulti: Body[] = [];
  private portals: Body[] = [];
  private targets: Body[] = [];
  private bumpers: Body[] = [];
  private occupied: Array<{ x: number; y: number; r: number }> = [];
  private L = 0;
  private R = 0;
  private T = 0;
  private B = 0;
  private yF = 0;
  private launchX = 0;
  private launchY = 0;
  private finalCall = false;

  constructor(config: SimConfig<'pinball'>) {
    super(config);
    this.init();
  }

  get p(): PinballParams {
    return this.params;
  }

  protected setup(): void {
    const p = this.p;
    this.world.gravityY = p.gravity;
    const portrait = this.height > this.width;
    const top = this.height * (portrait ? 0.2 : 0.1);
    const bottom = this.height * (portrait ? 0.97 : 0.985);
    const tall = p.layout === 'tower';
    const tw = Math.min(this.width * 0.86, (bottom - top) * (tall ? 0.62 : 0.78));
    const cx = this.width / 2;
    this.L = cx - tw / 2;
    this.R = cx + tw / 2;
    this.T = top;
    this.B = bottom;
    const col = this.appearance.boundaryColor;
    const n = Math.max(2, Math.min(6, Math.floor(p.initialBalls)));
    this.makeCompetitors(n);

    // ---- outer walls with cut top corners ----
    const c = tw * 0.18;
    const L = this.L;
    const R = this.R;
    const T = this.T;
    const fl = tw * 0.21;
    const gap = p.ballRadius * 2 * 2.1;
    const rest = 0.5;
    this.yF = bottom - tw * 0.2;
    const yF = this.yF;
    const pivL = cx - gap / 2 - fl * Math.cos(rest);
    const pivR = cx + gap / 2 + fl * Math.cos(rest);
    const laneTop = yF - tw * 0.28;
    wall(this, L, T + c, L, laneTop, 18, 'wall', col);
    wall(this, R, T + c, R, laneTop, 18, 'wall', col);
    wall(this, L, T + c, L + c, T, 18, 'wall', col);
    wall(this, R, T + c, R - c, T, 18, 'wall', col);
    wall(this, L + c, T, R - c, T, 18, 'wall', col);
    // inlanes down to the flipper pivots
    wall(this, L, laneTop, pivL - 6, yF - 8, 18, 'wall', col);
    wall(this, R, laneTop, pivR + 6, yF - 8, 18, 'wall', col);
    // drain
    zone(this, 'drain', cx, bottom + 30, tw, 40);
    this.reserve(cx, yF, fl * 1.6);
    this.reserve(pivL, yF, fl * 0.8);
    this.reserve(pivR, yF, fl * 0.8);

    // ---- paddles ----
    if (p.paddles === 'flippers') {
      this.addFlipper(pivL, yF, fl, 1, rest);
      this.addFlipper(pivR, yF, fl, -1, rest);
    } else {
      const w = 5.5;
      this.paddles.push(spinner(this, cx - gap / 2 - fl * 0.55, yF + 10, fl * 0.95, 16, w, col));
      this.paddles.push(spinner(this, cx + gap / 2 + fl * 0.55, yF + 10, fl * 0.95, 16, -w, col));
    }
    // slingshots above the inlanes
    const slTop = laneTop - tw * 0.2;
    wall(this, L + tw * 0.13, slTop, L + tw * 0.2, laneTop - tw * 0.02, 14, 'sling', col);
    wall(this, R - tw * 0.13, slTop, R - tw * 0.2, laneTop - tw * 0.02, 14, 'sling', col);
    this.reserve(L + tw * 0.165, (slTop + laneTop) / 2, tw * 0.12);
    this.reserve(R - tw * 0.165, (slTop + laneTop) / 2, tw * 0.12);

    // launch point at the top centre
    this.launchX = cx;
    this.launchY = T + 46;
    this.reserve(cx, T + 60, 80);

    // ---- playfield elements ----
    const ymax = slTop - 30;
    const region = { x0: L + 50, x1: R - 50, y0: T + 90, y1: ymax };
    const sym = p.layout === 'symmetric';
    const bumpers = Math.max(0, Math.min(12, Math.floor(p.bumperCount)));
    if (p.layout === 'classic') {
      // triangle cluster in the upper middle
      const bx = cx;
      const by = region.y0 + (region.y1 - region.y0) * 0.3;
      const k = Math.min(bumpers, 3);
      for (let i = 0; i < k; i++) {
        const a = -Math.PI / 2 + (i * Math.PI * 2) / 3;
        this.placeBumper(bx + Math.cos(a) * tw * 0.13, by + Math.sin(a) * tw * 0.13 + tw * 0.05, tw * 0.055);
      }
      for (let i = k; i < bumpers; i++) this.tryPlace(region, tw * 0.05, false, (x, y, r) => this.placeBumper(x, y, r));
    } else if (p.layout === 'tower') {
      for (let i = 0; i < bumpers; i++) {
        const fy = region.y0 + ((i + 0.5) / Math.max(1, bumpers)) * (region.y1 - region.y0);
        const fx = cx + (i % 2 ? 1 : -1) * tw * (0.12 + this.rng.range(0, 0.12));
        this.placeBumper(fx, fy, tw * 0.05);
      }
      // spinners in the central column
      const sp = 1 + Math.floor(this.rng.next() * 2);
      for (let i = 0; i < sp; i++) {
        const y = region.y0 + ((i + 1) / (sp + 1)) * (region.y1 - region.y0);
        if (this.free(cx, y, tw * 0.13)) {
          this.reserve(cx, y, tw * 0.13);
          spinner(this, cx, y, tw * 0.24, 12, (i % 2 ? -1 : 1) * 3, col);
        }
      }
    } else {
      for (let i = 0; i < bumpers; i += sym ? 2 : 1) this.tryPlace(region, tw * this.rng.range(0.042, 0.06), sym, (x, y, r) => this.placeBumper(x, y, r));
      if (p.layout === 'chaos') {
        const pegs = 6 + Math.floor(this.rng.next() * 8);
        for (let i = 0; i < pegs; i++) this.tryPlace(region, 10, false, (x, y, r) => peg(this, x, y, r, this.rng.pick(['circle', 'diamond', 'hexagon'] as const), col));
      }
    }
    // multiplier zones
    for (let i = 0; i < Math.max(0, Math.min(4, Math.floor(p.multiplierZones))); i++) {
      this.tryPlace(region, tw * 0.07, sym && i % 2 === 0, (x, y, r) => {
        const z = roundZone(this, 'mult', x, y, r);
        z.tag = this.rng.next() < 0.6 ? 2 : 3;
        this.zonesMult.push(z);
      });
    }
    for (let i = 0; i < Math.max(0, Math.min(3, Math.floor(p.multiballZones))); i++) {
      this.tryPlace(region, tw * 0.06, false, (x, y, r) => {
        const z = roundZone(this, 'multi', x, y, r);
        this.zonesMulti.push(z);
      });
    }
    if (p.portals) {
      let a: [number, number] | null = null;
      let b: [number, number] | null = null;
      this.tryPlace({ ...region, y1: region.y0 + (region.y1 - region.y0) * 0.5 }, 30, false, (x, y) => (a = [x, y]));
      this.tryPlace({ ...region, y0: region.y0 + (region.y1 - region.y0) * 0.55 }, 30, false, (x, y) => (b = [x, y]));
      if (a && b) {
        const pp = portalPair(this, a[0], a[1], b[0], b[1], 30, '#b388ff');
        pp.a.data = { link: pp.b.id };
        pp.b.data = { link: pp.a.id };
        this.portals.push(pp.a, pp.b);
      }
    }
    // bonus drop targets on the side walls
    const nt = Math.max(0, Math.min(8, Math.floor(p.bonusTargets)));
    for (let i = 0; i < nt; i++) {
      const left = sym ? i % 2 === 0 : this.rng.next() < 0.5;
      const y = region.y0 + this.rng.range(0.1, 0.9) * (laneTop - 40 - region.y0);
      const x = left ? L + 16 : R - 16;
      if (!this.free(x, y, 34)) continue;
      this.reserve(x, y, 34);
      const t = this.addFixed(box(12, 56), x, y, { kind: 'target', color: '#ffd166', restitution: 0.6 });
      t.data = { offUntil: -1 };
      this.targets.push(t);
    }
    this.status = 'Ball 0';
  }

  private reserve(x: number, y: number, r: number): void {
    this.occupied.push({ x, y, r });
  }

  private free(x: number, y: number, r: number): boolean {
    for (const o of this.occupied) if (Math.hypot(o.x - x, o.y - y) < o.r + r + 18) return false;
    return true;
  }

  /** places r-sized item(s) in region; with `mirror` also at the mirrored x */
  private tryPlace(rg: { x0: number; x1: number; y0: number; y1: number }, r: number, mirror: boolean, place: (x: number, y: number, r: number) => void): void {
    const cx = (this.L + this.R) / 2;
    for (let k = 0; k < 40; k++) {
      const x = this.rng.range(rg.x0 + r, rg.x1 - r);
      const y = this.rng.range(rg.y0 + r, rg.y1 - r);
      if (!this.free(x, y, r)) continue;
      if (mirror) {
        const mx = 2 * cx - x;
        if (Math.abs(mx - x) < 2 * r + 30 || !this.free(mx, y, r)) continue;
        this.reserve(x, y, r);
        this.reserve(mx, y, r);
        place(x, y, r);
        place(mx, y, r);
      } else {
        this.reserve(x, y, r);
        place(x, y, r);
      }
      return;
    }
  }

  private placeBumper(x: number, y: number, r: number): void {
    this.reserve(x, y, r);
    const b = bumper(this, x, y, r, this.colorRng.pick(this.palette));
    b.restitution = 0.7;
    this.bumpers.push(b);
  }

  private addFlipper(px: number, py: number, len: number, side: 1 | -1, rest: number): void {
    const up = -0.45;
    const dirA = side === 1 ? rest : Math.PI - rest;
    const body = this.addKinematic(box(len, 18), px + (Math.cos(dirA) * len) / 2, py + (Math.sin(dirA) * len) / 2, {
      kind: 'flipper',
      angle: dirA,
      restitution: 0.3,
      friction: 0.5,
      color: this.appearance.boundaryColor,
    });
    const f: Flipper = { body, px, py, len, side, rest, up, t0: -1, skipUntil: -1 };
    this.flippers.push(f);
    this.paddles.push(body);
    this.addAnimator((t, h) => {
      const a = this.flipperAngle(f, t + h);
      const da = side === 1 ? a : Math.PI - a;
      let ta = da;
      while (ta - body.angle > Math.PI) ta -= Math.PI * 2;
      while (ta - body.angle < -Math.PI) ta += Math.PI * 2;
      RigidWorld.drive(body, px + (Math.cos(da) * len) / 2, py + (Math.sin(da) * len) / 2, ta, h);
    });
  }

  private flipperAngle(f: Flipper, t: number): number {
    if (f.t0 < 0) return f.rest;
    const e = t - f.t0;
    if (e < 0) return f.rest;
    if (e < FLIP_UP) return f.rest + (f.up - f.rest) * (e / FLIP_UP);
    if (e < FLIP_UP + FLIP_HOLD) return f.up;
    if (e < FLIP_UP + FLIP_HOLD + FLIP_DOWN) return f.up + (f.rest - f.up) * ((e - FLIP_UP - FLIP_HOLD) / FLIP_DOWN);
    return f.rest;
  }

  private launch(): void {
    const p = this.p;
    if (this.objs.length >= Math.min(ACTIVE_MAX, this.maxObjects)) return;
    const comp = this.competitors[this.launched % this.competitors.length];
    const vx = this.rng.range(-320, 320);
    const b = this.spawnObject(p.objectType, p.ballRadius, this.launchX + this.rng.range(-20, 20), this.launchY, {
      vx,
      vy: this.rng.range(0, 120),
      team: comp.index,
      color: comp.color,
      density: 2,
      restitution: 0.45,
      friction: 0.2,
    });
    if (!b) return;
    b.data = { mult: 1, multUntil: -1 };
    this.launched++;
    this.status = `Ball ${this.launched}`;
    this.emit('press', 0.5, this.launched);
  }

  private award(b: Body, base: number, x: number, y: number): void {
    if (this.finished || b.team < 0) return;
    const c = this.competitors[b.team];
    const mult = b.data && Number(b.data.multUntil) > this.time ? Number(b.data.mult) : 1;
    const pts = base * mult;
    c.score += pts;
    if (this.popups.length > 40) this.popups.shift();
    this.popups.push({ x, y, text: mult > 1 ? `+${pts} ×${mult}` : `+${pts}`, color: c.color, t: this.time });
  }

  protected onContact(m: Manifold): void {
    const a = m.a;
    const b = m.b;
    const ball = a.type === 'dynamic' ? a : b.type === 'dynamic' ? b : null;
    if (!ball) return;
    const other = ball === a ? b : a;
    if (other.type === 'dynamic') return;
    const sgn = ball === b ? 1 : -1;
    if (other.kind === 'bumper') {
      if (ball.cooldown > 0) return;
      kick(ball, other, 760);
      ball.cooldown = 0.05;
      this.award(ball, BUMPER_POINTS, other.x, other.y - other.boundR);
      this.emit('score', 0.7, (this.noteCounter += 1));
      this.burst(m.p[0].x, m.p[0].y, other.color, 6, 260, 3);
    } else if (other.kind === 'sling') {
      if (ball.cooldown > 0) return;
      boost(ball, m.nx * sgn, m.ny * sgn - 0.3, 650);
      ball.cooldown = 0.08;
      other.flash = 1;
      this.award(ball, SLING_POINTS, m.p[0].x, m.p[0].y);
      this.emit('collision', 0.6, this.noteCounter++, 2);
    } else if (other.kind === 'target' && other.data) {
      if (Number(other.data.offUntil) > this.time) return;
      other.data.offUntil = this.time + 5;
      other.flash = 1;
      this.award(ball, TARGET_POINTS, other.x, other.y);
      this.emit('checkpoint', 0.8, this.noteCounter++);
      this.burst(other.x, other.y, '#ffd166', 12, 320, 4);
    }
  }

  protected onSensorEnter(s: Body, o: Body): void {
    if (o.type !== 'dynamic') return;
    if (s.kind === 'drain') {
      this.removeObject(o);
      this.emit('eliminate', 0.35, o.team);
    } else if (s.kind === 'mult' && o.data) {
      o.data.mult = Math.max(Number(o.data.mult) || 1, s.tag);
      o.data.multUntil = this.time + 6;
      o.flash = 1;
      s.flash = 1;
      this.emit('evolve', 0.6, s.tag);
    } else if (s.kind === 'multi') {
      if (o.cooldown > 0 || this.finished || this.objs.length > ACTIVE_MAX - 2) return;
      const clones = cloneObject(this, o, 2, this.rng, 1.2);
      for (const c of clones) c.data = { mult: 1, multUntil: -1 };
      if (clones.length) {
        this.multiballs++;
        s.flash = 1;
        this.showBanner('MULTIBALL!', '', this.competitors[o.team]?.color ?? '#ffffff', 0.9);
        this.emit('multiply', 0.8, this.multiballs);
      }
    } else if (s.kind === 'portal' && s.data) {
      const link = this.portals.find((q) => q.id === Number(s.data!.link));
      if (link) teleport(this, o, link.x, link.y + link.boundR + o.radius + 4, 0, 1, 0.8);
    }
  }

  protected beforeStep(): void {
    if (!this.finished && this.time >= this.nextLaunch && this.time < this.deadline - 2) {
      this.nextLaunch += Math.max(0.3, this.p.launchInterval);
      this.launch();
    }
  }

  protected afterStep(dt: number): void {
    // auto flippers: swing when a ball is about to reach them
    for (const f of this.flippers) {
      const busy = f.t0 >= 0 && this.physTime - f.t0 < FLIP_UP + FLIP_HOLD + FLIP_DOWN + 0.05;
      if (busy || this.physTime < f.skipUntil) continue;
      const mx = f.px + f.side * f.len * 0.55;
      for (const b of this.objs) {
        if (Math.abs(b.x - mx) < f.len * 0.5 && b.y > f.py - f.len * 0.55 && b.y < f.py + f.len * 0.25 && b.vy > -40) {
          if (this.rng.next() > FLIP_CHANCE) {
            f.skipUntil = this.physTime + 0.6;
            break;
          }
          f.t0 = this.physTime + this.rng.range(0, 0.04);
          this.emit('press', 0.4, f.side > 0 ? 1 : 2);
          break;
        }
      }
    }
    for (const t of [...this.targets, ...this.bumpers]) if (t.flash > 0) t.flash = Math.max(0, t.flash - dt * 3);
    for (const z of [...this.zonesMult, ...this.zonesMulti]) if (z.flash > 0) z.flash = Math.max(0, z.flash - dt * 2);
    // unstick resting balls
    if (this.stepIndex % 60 === 0) {
      for (const b of this.objs) {
        if (b.speed < 25 && b.y < this.yF - 40) {
          b.hits++;
          if (b.hits > 3) {
            b.vx += this.rng.range(-250, 250);
            b.vy -= 200;
            b.hits = 0;
          }
        } else b.hits = 0;
      }
    }
    if (this.finished) return;
    if (!this.finalCall && this.time >= this.deadline - 10 && this.deadline > 15) {
      this.finalCall = true;
      this.showBanner('FINAL 10 SECONDS', '', '#ffffff', 1.4);
      this.emit('checkpoint', 0.9, 7);
    }
    if (this.time >= this.deadline) {
      const w = this.leader();
      this.finish(w, `${w.score} points`);
    }
  }

  private leader(): Competitor {
    return [...this.competitors].sort((a, b) => b.score - a.score || a.index - b.index)[0];
  }

  protected counter() {
    return { label: 'Balls', value: this.objs.length };
  }

  hud(): HudData | null {
    const h = super.hud() ?? {};
    const total = this.competitors.reduce((s, c) => s + c.score, 0);
    if (total > 0) h.bar = this.competitors.map((c) => ({ color: c.color, fraction: c.score / total }));
    return h;
  }

  protected drawEnvironment(ctx: CanvasRenderingContext2D, _assets: RenderAssets): void {
    const t = this.time;
    // table felt
    ctx.fillStyle = rgba(this.appearance.boundaryColor, 0.06);
    ctx.fillRect(this.L, this.T, this.R - this.L, this.B - this.T);
    for (const z of this.zonesMult) {
      drawZone(ctx, z, z.tag === 3 ? '#ff4d6d' : '#ffd166', 'plain', t);
      ctx.fillStyle = z.flash > 0.05 ? '#ffffff' : z.tag === 3 ? '#ff4d6d' : '#ffd166';
      ctx.font = `bold ${Math.round(z.boundR * 0.7)}px Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`×${z.tag}`, z.x, z.y);
    }
    for (const z of this.zonesMulti) {
      drawZone(ctx, z, '#4dd8ff', 'boost', t, -Math.PI / 2);
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold ${Math.round(z.boundR * 0.45)}px Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('MULTI', z.x, z.y);
    }
    for (const pz of this.portals) drawPortal(ctx, pz, t);
    const glow = this.appearance.glow ? this.appearance.glowStrength : 0;
    for (const b of this.world.bodies) {
      if (b.type === 'dynamic' || b.sensor || !b.alive) continue;
      if (b.kind === 'target') {
        const off = Number(b.data?.offUntil ?? -1) > t;
        this.drawFixed(ctx, b, glow, off ? rgba('#ffd166', 0.25) : b.flash > 0.05 ? '#ffffff' : b.color);
      } else if (b.kind === 'bumper') {
        this.drawFixed(ctx, b, glow, b.flash > 0.05 ? '#ffffff' : b.color);
        ctx.strokeStyle = rgba('#ffffff', 0.7);
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.boundR * 0.6, 0, Math.PI * 2);
        ctx.stroke();
      } else this.drawFixed(ctx, b, glow);
    }
  }

  protected drawForeground(ctx: CanvasRenderingContext2D): void {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const pu of this.popups) {
      const age = this.time - pu.t;
      if (age > 0.9 || age < 0) continue;
      ctx.globalAlpha = 1 - age / 0.9;
      ctx.font = `bold 26px Arial, sans-serif`;
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.strokeText(pu.text, pu.x, pu.y - age * 60);
      ctx.fillStyle = pu.color;
      ctx.fillText(pu.text, pu.x, pu.y - age * 60);
    }
    ctx.globalAlpha = 1;
  }
}
