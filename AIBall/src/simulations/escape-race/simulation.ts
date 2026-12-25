import { RigidSimulation, type Competitor } from '../../engine/core/rigidSimulation';
import type { Body } from '../../engine/rigid/body';
import type { Manifold } from '../../engine/rigid/collide';
import { arc, box, type ArcShape } from '../../engine/rigid/shapes';
import { RigidWorld } from '../../engine/rigid/world';
import { drawZone, roundZone } from '../../engine/environments/obstacles';
import { boost } from '../../engine/mechanics/mechanics';
import type { EscapeRaceParams } from '../../types/settings';
import type { HudData, RenderAssets, SimConfig } from '../../types/simulation';
import { Rng } from '../../utils/random';

const T = 14;
const SEAL = '#ffd166';
export type RingChallenge = 'none' | 'fast' | 'multi' | 'pulse' | 'reverse';
const CHALLENGE_COLOR: Record<RingChallenge, string> = { none: '', fast: '#ff8a3d', multi: '#4dff9a', pulse: '#3dd6ff', reverse: '#c58bff' };
const CHALLENGE_LABEL: Record<RingChallenge, string> = { none: '', fast: 'FAST', multi: '3 EXITS', pulse: 'BREATHING GAP', reverse: 'REVERSES' };
const SIDES: Record<EscapeRaceParams['ringShape'], number> = { circle: 0, hexagon: 6, square: 4 };

interface Ring {
  index: number;
  /** inner radius (circle) or inradius (polygon) */
  r: number;
  angle: number;
  w: number;
  sealed: boolean;
  unlockAt: number;
  hp: number;
  maxHp: number;
  broken: boolean;
  /** circle rings */
  body: Body | null;
  baseGaps: Array<{ a: number; size: number }>;
  /** polygon rings: half-side segments, gapSeg is non-solid */
  segs: Body[];
  gapSeg: number;
  /** temporary extra opening */
  tempUntil: number;
  tempA: number;
  tempSeg: number;
  phase: number;
  challenge: RingChallenge;
  nextFlip: number;
}

interface Runner {
  body: Body;
  comp: Competitor;
  passed: number;
  escaped: boolean;
  out: boolean;
  /** last 'so close' moment (rate limit) */
  nearT: number;
}

/**
 * Escape Race: competitors start in the middle of concentric rotating rings with gaps; the first one to
 * break out of the outermost ring wins (or the innermost runner is eliminated periodically). The exit
 * ring is sealed until mid-video and the openings widen towards the end, so every race resolves on time.
 * Options: breakable rings, locked rings that unlock in sequence, moving gaps, temporary openings, boosters.
 */
export class EscapeRaceSimulation extends RigidSimulation<'escape-race'> {
  readonly template = 'escape-race' as const;
  rings: Ring[] = [];
  runners: Runner[] = [];
  cx = 0;
  cy = 0;
  sides = 0;
  escapes = 0;
  private zones: Body[] = [];
  private exitOpenAt = 0;
  private nextTemp = 3;
  private nextElimination = Infinity;
  private eliminationEvery = Infinity;
  private ballR = 16;
  private started = false;
  private firstThrough = new Set<number>();
  private nearAt = -100;
  private countdownSaid = false;

  constructor(config: SimConfig<'escape-race'>) {
    super(config);
    this.init();
  }

  get p(): EscapeRaceParams {
    return this.params;
  }

  protected setup(): void {
    const p = this.p;
    this.world.gravityY = p.gravity;
    this.sides = SIDES[p.ringShape] ?? 0;
    this.cx = this.width / 2;
    this.cy = this.height > this.width ? this.height * 0.55 : this.height * 0.52;
    const n = Math.max(1, Math.min(6, Math.floor(p.ringCount)));
    const rMax = Math.min(this.width, this.height) * 0.44;
    const spacing = Math.max(50, Math.min(p.ringSpacing, (rMax - 95) / Math.max(1, n - 1)));
    const r0 = rMax - (n - 1) * spacing;
    this.ballR = Math.max(8, Math.min(p.ballRadius, r0 / 4, spacing / 3.2));
    // the cinematic profiles open the exit later and unlock the rings in stages (a ring every few seconds
    // instead of a long wait at the sealed exit); classic keeps the original timing
    const classic = this.cinema.profile === 'classic';
    this.exitOpenAt = Math.max(2.5, this.deadline * (classic ? 0.5 : 0.76));
    // ring challenges: a seeded, varied assignment (own stream, so the rest of the setup is unchanged)
    const challenges: RingChallenge[] = [];
    if (p.ringChallenges) {
      const cr = new Rng(((p.seed >>> 0) ^ 0x51ed27) >>> 0);
      const pool: RingChallenge[] = ['fast', 'multi', 'pulse', 'reverse'];
      for (let i = pool.length - 1; i > 0; i--) {
        const j = cr.int(0, i + 1);
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      // the innermost ring stays plain when there are many rings (a clean start), the rest cycle the pool
      for (let k = 0; k < n; k++) challenges.push(n >= 4 && k === 0 ? 'none' : pool[(k - (n >= 4 ? 1 : 0)) % pool.length]);
    }
    for (let k = 0; k < n; k++) {
      const outer = k === n - 1;
      const challenge = challenges[k] ?? 'none';
      // cinematic: the first ring opens right after the start (a moment in the first seconds), the others
      // evenly up to the exit; classic: the original schedule
      const unlockAt = outer
        ? this.exitOpenAt
        : !classic
          ? 1.5 + ((this.exitOpenAt * 0.8 - 1.5) * k) / Math.max(1, n - 1)
          : p.lockedRings
            ? Math.max(1.5, (this.exitOpenAt * (k + 1)) / n)
            : 0;
      const sign = p.rotationMode === 'same' ? 1 : p.rotationMode === 'alternating' ? (k % 2 ? -1 : 1) : this.rng.pick([-1, 1]) * this.rng.range(0.6, 1.4);
      const w = ((p.rotationSpeed * Math.PI) / 180) * sign * (challenge === 'fast' ? 1.8 : 1);
      const ring: Ring = {
        index: k,
        r: r0 + k * spacing,
        angle: this.rng.angle(),
        w,
        sealed: unlockAt > 0,
        unlockAt,
        hp: 0,
        maxHp: 0,
        broken: false,
        body: null,
        baseGaps: [],
        segs: [],
        gapSeg: 0,
        tempUntil: -1,
        tempA: 0,
        tempSeg: -1,
        phase: this.rng.angle(),
        challenge,
        nextFlip: 2.5 + k * 0.7,
      };
      ring.maxHp = ring.hp = p.breakableRings ? 14 + k * 6 : 0;
      if (this.sides === 0) this.buildArcRing(ring);
      else this.buildPolyRing(ring);
      this.rings.push(ring);
    }
    if (p.boosters && n > 1) {
      for (let k = 0; k < n - 1; k++) {
        const a = this.rng.angle();
        const d = (this.rings[k].r + this.rings[k + 1].r) / 2;
        this.zones.push(roundZone(this, 'boost', this.cx + Math.cos(a) * d, this.cy + Math.sin(a) * d, Math.max(18, spacing * 0.28)));
      }
    }
    const comps = this.makeCompetitors(Math.max(2, Math.min(8, Math.floor(p.initialBalls))));
    for (const c of comps) {
      const a = (c.index / comps.length) * Math.PI * 2 + this.rng.range(-0.2, 0.2);
      const d = Math.max(0, r0 - this.ballR * 2.2) * this.rng.range(0.2, 0.8);
      const sp = p.ballSpeed;
      const va = this.rng.angle();
      const b = this.spawnObject(p.objectType, this.ballR, this.cx + Math.cos(a) * d, this.cy + Math.sin(a) * d, {
        vx: Math.cos(va) * sp,
        vy: Math.sin(va) * sp,
        color: c.color,
        team: c.index,
        force: true,
        restitution: Math.min(1, p.bounciness),
        friction: 0.05,
      });
      if (!b) continue;
      c.bodies.push(b);
      this.runners.push({ body: b, comp: c, passed: 0, escaped: false, out: false, nearT: -100 });
    }
    if (p.mode === 'last-elimination' && comps.length > 2) {
      this.eliminationEvery = (this.exitOpenAt * 0.9) / (comps.length - 1);
      this.nextElimination = Math.max(3, this.exitOpenAt * 0.35);
    }
    this.addAnimator((_t, h) => this.animateRings(h));
  }

  /** 0..1 pressure that widens the openings after the exit opens (the race resolves before the deadline) */
  private get widen(): number {
    const t = this.time;
    if (t <= this.exitOpenAt) return 0;
    return Math.min(1, (t - this.exitOpenAt) / Math.max(1, (this.deadline - this.exitOpenAt) * 0.8));
  }

  private gapSize(ring: Ring, base: number): number {
    const min = (this.ballR * 3) / ring.r;
    return Math.min(Math.PI * 1.1, Math.max(min, base) * (1 + this.widen * 3.5));
  }

  private buildArcRing(ring: Ring): void {
    const size = (this.p.gapSize * Math.PI) / 180;
    ring.baseGaps = [{ a: 0, size }];
    if (ring.challenge === 'multi') ring.baseGaps = [0, 1, 2].map((i) => ({ a: (i * Math.PI * 2) / 3, size: size * 0.75 }));
    else if (ring.index % 2 === 1 && this.p.gapSize < 40) ring.baseGaps.push({ a: Math.PI, size });
    const b = this.addKinematic(arc(ring.r + T / 2, T, []), this.cx, this.cy, { kind: 'ring', pinned: true, restitution: 0.9, friction: 0.05 });
    b.angle = ring.angle;
    b.w = ring.w;
    b.syncTransform();
    ring.body = b;
    this.applyArcGaps(ring);
  }

  private applyArcGaps(ring: Ring): void {
    const b = ring.body;
    if (!b || ring.broken) return;
    const s = b.shape as ArcShape;
    b.color = ring.sealed ? SEAL : CHALLENGE_COLOR[ring.challenge] || this.appearance.boundaryColor;
    if (ring.sealed) {
      s.gaps = [];
      return;
    }
    const wobble = this.p.movingGaps ? Math.sin(this.time * 1.3 + ring.phase) * 0.7 : 0;
    // breathing gap: opens and closes (never fully: the minimum still lets a racer through at its widest)
    const breathe = ring.challenge === 'pulse' ? 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(this.time * 2.2 + ring.phase)) : 1;
    s.gaps = ring.baseGaps.map((g) => ({ a: g.a + wobble, size: this.gapSize(ring, g.size) * breathe }));
    if (ring.tempUntil > this.time) s.gaps.push({ a: ring.tempA, size: this.gapSize(ring, (this.ballR * 3.4) / ring.r) });
  }

  private buildPolyRing(ring: Ring): void {
    const n = this.sides * 2;
    const half = ring.r * Math.tan(Math.PI / this.sides);
    for (let j = 0; j < n; j++) {
      const b = this.addKinematic(box(half + T * 0.6, T), this.cx, this.cy, { kind: 'ring', restitution: 0.9, friction: 0.05 });
      ring.segs.push(b);
    }
    ring.gapSeg = this.rng.int(0, n);
    this.placeSegments(ring, 1, true);
    this.applyPolyGaps(ring);
  }

  private segPose(ring: Ring, j: number, angle: number): [number, number, number] {
    const i = Math.floor(j / 2);
    const a = angle + (i * Math.PI * 2) / this.sides;
    const half = ring.r * Math.tan(Math.PI / this.sides);
    const d = ring.r + T / 2;
    const mx = this.cx + Math.cos(a) * d;
    const my = this.cy + Math.sin(a) * d;
    const off = (j % 2 ? 1 : -1) * (half / 2);
    return [mx - Math.sin(a) * off, my + Math.cos(a) * off, a + Math.PI / 2];
  }

  private placeSegments(ring: Ring, h: number, snap = false): void {
    const next = ring.angle + ring.w * h;
    ring.segs.forEach((b, j) => {
      const [x, y, a] = this.segPose(ring, j, snap ? ring.angle : next);
      if (snap) {
        b.x = x;
        b.y = y;
        b.angle = a;
        b.syncTransform();
        return;
      }
      let ta = a;
      while (ta - b.angle > Math.PI) ta -= Math.PI * 2;
      while (ta - b.angle < -Math.PI) ta += Math.PI * 2;
      RigidWorld.drive(b, x, y, ta, h);
    });
  }

  private applyPolyGaps(ring: Ring): void {
    if (ring.broken) return;
    ring.segs.forEach((b, j) => {
      const n = ring.segs.length;
      const extra = Math.floor(this.widen * 3.2);
      let open = !ring.sealed && (j === ring.gapSeg || (ring.tempUntil > this.time && j === ring.tempSeg));
      for (let e = 1; e <= extra && !ring.sealed; e++) if (j === (ring.gapSeg + Math.round((e * n) / 4)) % n) open = true;
      if (!ring.sealed && ring.challenge === 'multi' && (j === (ring.gapSeg + Math.round(n / 3)) % n || j === (ring.gapSeg + Math.round((2 * n) / 3)) % n)) open = true;
      if (ring.challenge === 'pulse' && j === ring.gapSeg && Math.sin(this.time * 2.2 + ring.phase) < -0.4 && this.widen < 0.3) open = false;
      b.mask = open ? 0 : 0xffff;
      b.color = ring.sealed ? SEAL : CHALLENGE_COLOR[ring.challenge] || this.appearance.boundaryColor;
    });
  }

  private animateRings(h: number): void {
    for (const ring of this.rings) {
      if (ring.broken) continue;
      if (ring.challenge === 'reverse' && this.time >= ring.nextFlip) {
        ring.nextFlip = this.time + 3.2;
        ring.w = -ring.w;
        if (ring.body) ring.body.w = ring.w;
        this.emit('press', 0.3, ring.index);
      }
      if (this.sides === 0) {
        ring.angle += ring.w * h;
      } else {
        this.placeSegments(ring, h);
        ring.angle += ring.w * h;
      }
    }
  }

  private breakRing(ring: Ring): void {
    if (ring.broken) return;
    ring.broken = true;
    const bodies = ring.body ? [ring.body] : ring.segs;
    for (const b of bodies) this.world.remove(b);
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      this.burst(this.cx + Math.cos(a) * ring.r, this.cy + Math.sin(a) * ring.r, this.appearance.boundaryColor, 6, 360, 4);
    }
    this.emit('break', 1, ring.index);
    this.showBanner(ring.index === this.rings.length - 1 ? 'THE WALL BROKE!' : 'Ring shattered!', '', this.appearance.boundaryColor, 1.2);
  }

  /** index of the innermost ring that still contains the point (rings.length = escaped) */
  private ringsPassed(x: number, y: number): number {
    const dx = x - this.cx;
    const dy = y - this.cy;
    for (let k = 0; k < this.rings.length; k++) {
      const ring = this.rings[k];
      const lim = ring.r + T + this.ballR * 0.5;
      if (this.sides === 0) {
        if (Math.hypot(dx, dy) < lim) return k;
      } else {
        let inside = true;
        for (let i = 0; i < this.sides; i++) {
          const a = ring.angle + (i * Math.PI * 2) / this.sides;
          if (dx * Math.cos(a) + dy * Math.sin(a) > lim) {
            inside = false;
            break;
          }
        }
        if (inside) return k;
      }
    }
    return this.rings.length;
  }

  // ---- logic -----------------------------------------------------------------------------------------
  protected onContact(m: Manifold): void {
    const ringBody = m.a.kind === 'ring' ? m.a : m.b.kind === 'ring' ? m.b : null;
    const other = ringBody === m.a ? m.b : m.a;
    if (!ringBody || other.type !== 'dynamic') return;
    this.nearEscape(ringBody, other);
    if (!this.p.breakableRings || m.impact < 120) return;
    const ring = this.rings.find((r) => r.body === ringBody || r.segs.includes(ringBody));
    if (!ring || ring.broken || ring.sealed) return;
    ring.hp -= 1;
    ringBody.flash = 1;
    if (ring.hp <= 0) this.breakRing(ring);
  }

  /** a racer bounces off the open exit ring right next to an opening: a genuine near-escape */
  private nearEscape(ringBody: Body, o: Body): void {
    const outer = this.rings[this.rings.length - 1];
    if (!outer || outer.sealed || outer.broken || outer.body !== ringBody || ringBody.shape.kind !== 'arc' || this.finished) return;
    const r = this.runners.find((x) => x.body === o);
    if (!r || r.escaped || r.out || this.time - r.nearT < 6 || this.time - this.nearAt < 3) return;
    const gaps = (ringBody.shape as ArcShape).gaps;
    if (!gaps.length) return;
    const rel = Math.atan2(o.y - this.cy, o.x - this.cx) - ringBody.angle;
    const margin = (this.ballR * 2.2) / outer.r;
    const close = gaps.some((g) => {
      let d = (rel - g.a) % (Math.PI * 2);
      if (d > Math.PI) d -= Math.PI * 2;
      if (d < -Math.PI) d += Math.PI * 2;
      return Math.abs(d) < g.size / 2 + margin && Math.abs(d) > g.size / 2 - this.ballR / outer.r;
    });
    if (!close) return;
    r.nearT = this.time;
    this.nearAt = this.time;
    this.entEvent({ type: 'milestone', comps: [r.comp.index], intensity: 0.7, importance: 5, label: `say:SO CLOSE!|${r.comp.name} hits the edge of the exit`, x: o.x, y: o.y });
  }

  protected onSensorStay(s: Body, o: Body): void {
    if (s.kind === 'boost' && o.type === 'dynamic') boost(o, o.x - this.cx, o.y - this.cy, this.p.ballSpeed * 1.6);
  }

  protected onSensorEnter(s: Body, o: Body): void {
    if (s.kind === 'boost' && o.type === 'dynamic') this.emit('checkpoint', 0.4, 6);
  }

  protected afterStep(dt: number): void {
    const p = this.p;
    if (!this.started && this.time >= 0.6) {
      this.started = true;
      this.emit('checkpoint', 0.8, 0);
      this.showBanner('ESCAPE!', '', '#ffffff', 1);
    }
    // unlock rings
    for (const ring of this.rings) {
      if (ring.sealed && this.time >= ring.unlockAt) {
        ring.sealed = false;
        this.emit('checkpoint', 1, ring.index);
        if (ring.index === this.rings.length - 1) this.showBanner('EXIT OPEN!', 'first one out wins', SEAL, 1.6);
        else if (ring.index > 0 && this.cinema.profile !== 'classic')
          this.entEvent({ type: 'milestone', intensity: 0.5, importance: 3, label: `say:RING ${ring.index + 1} UNLOCKED!` });
        if (this.sides) this.applyPolyGaps(ring);
      }
    }
    // the sealed exit builds suspense: a real countdown to the moment it opens
    if (!this.countdownSaid && this.cinema.profile !== 'classic' && this.time >= this.exitOpenAt - 5 && this.exitOpenAt > 8) {
      this.countdownSaid = true;
      this.entEvent({ type: 'milestone', intensity: 0.6, importance: 5, label: 'say:EXIT OPENS IN 5…|get ready' });
    }
    // temporary openings / moving gaps (polygon gaps hop between segments)
    if (p.temporaryOpenings && this.time >= this.nextTemp) {
      this.nextTemp = this.time + this.rng.range(2, 3.5);
      const candidates = this.rings.filter((r) => !r.broken && !r.sealed);
      if (candidates.length) {
        const ring = this.rng.pick(candidates);
        ring.tempUntil = this.time + 1.3;
        ring.tempA = this.rng.angle();
        ring.tempSeg = this.rng.int(0, Math.max(1, this.sides * 2));
        this.emit('press', 0.4, ring.index);
      }
    }
    if (this.sides && p.movingGaps && this.stepIndex % 480 === 0) {
      for (const ring of this.rings) ring.gapSeg = (ring.gapSeg + 1) % (this.sides * 2);
    }
    for (const ring of this.rings) {
      if (this.sides === 0) this.applyArcGaps(ring);
      else if (this.stepIndex % 24 === 0) this.applyPolyGaps(ring);
    }
    // runners: keep them lively, track ring progress, escapes
    const base = p.ballSpeed;
    for (const r of this.runners) {
      if (r.escaped || r.out) continue;
      const b = r.body;
      const s = b.speed;
      if (s < base * 0.7) {
        const k = s < 1 ? 0 : 1 + ((base * 0.7 - s) / s) * Math.min(1, dt * 3);
        if (k === 0) {
          const a = this.rng.angle();
          b.vx = Math.cos(a) * base * 0.6;
          b.vy = Math.sin(a) * base * 0.6;
        } else {
          b.vx *= k;
          b.vy *= k;
        }
      } else if (s > base * 2) {
        // hard cap: squeezes between moving walls and balls must never fling a racer through a ring
        const k = (base * 2) / s;
        b.vx *= k;
        b.vy *= k;
      } else if (s > base * 1.4) {
        b.vx *= 0.997;
        b.vy *= 0.997;
      }
      const passed = this.ringsPassed(b.x, b.y);
      if (passed > r.passed) {
        r.passed = passed;
        if (passed < this.rings.length) {
          this.emit('checkpoint', 0.6, passed);
          this.burst(b.x, b.y, r.comp.color, 8, 220, 3);
          // the first racer through each ring is a real milestone (the last ring before the exit is the big one)
          if (!this.firstThrough.has(passed)) {
            this.firstThrough.add(passed);
            const last = passed === this.rings.length - 1;
            const who = r.comp.name.toUpperCase();
            this.entEvent({
              type: 'milestone',
              comps: [r.comp.index],
              intensity: last ? 0.8 : 0.5,
              importance: last ? 6 : 4,
              label: last ? `say:${who} REACHES THE LAST RING!` : `say:${who} BREAKS RING ${passed}!`,
              x: b.x,
              y: b.y,
            });
          }
        }
      }
      r.comp.progress = r.passed / this.rings.length + Math.min(0.99, Math.hypot(b.x - this.cx, b.y - this.cy) / (this.rings[this.rings.length - 1].r + 60)) * 0.001;
      if (passed >= this.rings.length && Math.hypot(b.x - this.cx, b.y - this.cy) > this.outerReach()) this.escape(r);
    }
    if (this.time >= this.nextElimination && !this.finished) this.eliminateInnermost();
    const left = Math.max(0, this.exitOpenAt - this.time);
    this.status = this.finished ? '' : left > 0 ? `Exit opens in ${Math.ceil(left)}s` : `${this.escapes} escaped`;
    if (!this.finished && this.time >= this.deadline) {
      const lead = this.ranking().find((c) => c.outTime < 0) ?? this.competitors[0];
      this.finish(lead, 'closest to freedom');
    }
  }

  private outerReach(): number {
    const ring = this.rings[this.rings.length - 1];
    const R = this.sides ? ring.r / Math.cos(Math.PI / this.sides) : ring.r;
    return R + T + this.ballR * 2;
  }

  private escape(r: Runner): void {
    r.escaped = true;
    this.escapes++;
    r.comp.progress = 1;
    r.comp.finishTime = this.time;
    this.burst(r.body.x, r.body.y, r.comp.color, 30, 520, 6);
    this.emit('escape', 1, this.escapes);
    this.removeObject(r.body);
    if (this.escapes === 1) {
      this.finish(r.comp, `escaped in ${this.time.toFixed(1)}s`);
      this.slowMotion(1, 0.35);
    }
  }

  private eliminateInnermost(): void {
    const alive = this.runners.filter((r) => !r.out && !r.escaped);
    if (alive.length <= 2) {
      this.nextElimination = Infinity;
      return;
    }
    this.nextElimination += this.eliminationEvery;
    const last = [...alive].sort((a, b) => a.comp.progress - b.comp.progress || b.comp.index - a.comp.index)[0];
    last.out = true;
    this.eliminate(last.comp, last.body.x, last.body.y);
    this.removeObject(last.body);
  }

  protected competitorValue(c: Competitor): string {
    if (c.outTime >= 0) return 'OUT';
    if (c.finishTime >= 0) return `${c.finishTime.toFixed(1)}s`;
    const r = this.runners.find((x) => x.comp === c);
    return `Ring ${Math.min(this.rings.length, (r?.passed ?? 0) + 1)}/${this.rings.length}`;
  }

  protected counter() {
    return { label: 'Escaped', value: this.escapes };
  }

  hud(): HudData | null {
    const h = super.hud() ?? {};
    h.rowsTitle = 'Escape';
    return h;
  }

  protected drawEnvironment(ctx: CanvasRenderingContext2D, assets: RenderAssets): void {
    void assets;
    for (const z of this.zones) drawZone(ctx, z, '#06d6a0', 'boost', this.time, Math.atan2(z.y - this.cy, z.x - this.cx));
    this.drawFixedBodies(ctx, (b) => b.mask !== 0);
    // ring challenge tags, on the band between a ring and the next one out (readable, never on the gap)
    if (this.p.ringChallenges) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const ring of this.rings) {
        if (ring.challenge === 'none' || ring.broken) continue;
        const px = Math.max(18, Math.min(30, (this.rings[1]?.r ?? ring.r + 90) - this.rings[0].r) * 0.36);
        ctx.font = `bold ${Math.round(px)}px Arial, sans-serif`;
        const y = this.cy + ring.r + T + px * 0.75;
        ctx.lineWidth = 5;
        ctx.strokeStyle = 'rgba(0,0,0,0.7)';
        ctx.strokeText(CHALLENGE_LABEL[ring.challenge], this.cx, y);
        ctx.fillStyle = CHALLENGE_COLOR[ring.challenge];
        ctx.fillText(CHALLENGE_LABEL[ring.challenge], this.cx, y);
      }
      ctx.restore();
    }
    if (this.p.breakableRings) {
      ctx.save();
      ctx.lineWidth = 4;
      for (const ring of this.rings) {
        if (ring.broken || ring.maxHp <= 0) continue;
        ctx.strokeStyle = 'rgba(255,255,255,0.55)';
        ctx.beginPath();
        ctx.arc(this.cx, this.cy, ring.r - 6, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * ring.hp) / ring.maxHp);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}
