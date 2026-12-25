import { RigidSimulation, type Competitor } from '../../engine/core/rigidSimulation';
import type { Body } from '../../engine/rigid/body';
import { Arena } from '../../engine/environments/arena';
import { drawZone, roundZone, spinner, zone } from '../../engine/environments/obstacles';
import { box } from '../../engine/rigid/shapes';
import { GravityController, attract, boost } from '../../engine/mechanics/mechanics';
import { glowStroke } from '../../engine/renderer/glow';
import type { GravitySwitchParams } from '../../types/settings';
import type { RenderAssets, SimConfig } from '../../types/simulation';
import { rgba } from '../../utils/color';

const BALL_CAT = 2;
const WARN = 0.9;

interface Well {
  x: number;
  y: number;
  r: number;
}

/**
 * Gravity Switch: teams of objects tumble in an arena whose gravity changes direction (rotate, random,
 * flip or zero-g phases). Objectives: collect pickups, escape through an exit gap, or score in team goals.
 */
export class GravitySwitchSimulation extends RigidSimulation<'gravity-switch'> {
  readonly template = 'gravity-switch' as const;
  arena!: Arena;
  gravity!: GravityController;
  wells: Well[] = [];
  pickups: Body[] = [];
  goals: Body[] = [];
  dirZones: Array<{ body: Body; dir: number }> = [];
  /** exit gap angle (escape objective) */
  exitAngle = -Math.PI / 2;
  goal = 1;
  cx = 0;
  cy = 0;
  R = 0;
  private lastChange = 0;
  /** pacing: stars are released one at a time, goals lock after a score, the exit opens later */
  private nextRelease = 0;
  private releaseEvery = 1;
  private goalLock = 1;
  private exitGate: Body | null = null;
  unlockTime = 0;

  constructor(config: SimConfig<'gravity-switch'>) {
    super(config);
    this.init();
  }

  get p(): GravitySwitchParams {
    return this.params;
  }

  protected setup(): void {
    const p = this.p;
    this.cx = this.width / 2;
    this.cy = this.height * (this.height > this.width ? 0.56 : 0.53);
    this.R = Math.min(this.width, this.height) * 0.42;
    const escape = p.objective === 'escape';
    // the exit is never where gravity points at the start (balls would fall straight out) but always
    // somewhere the gravity sequence of the chosen mode reaches
    if (escape) {
      if (p.gravityMode === 'flip') this.exitAngle = -Math.PI / 2 + this.rng.range(-0.25, 0.25);
      else if (p.gravityMode === 'rotate') this.exitAngle = this.rng.pick([0, Math.PI, -Math.PI / 2]) + this.rng.range(-0.25, 0.25);
      else this.exitAngle = -Math.PI / 2 + this.rng.range(-2, 2);
    }
    const shape = escape ? 'circle' : p.arenaShape;
    this.arena = new Arena(this, shape, this.cx, this.cy, this.R, {
      thickness: 12,
      restitution: Math.min(0.9, p.bounciness),
      friction: 0.2,
      gaps: escape ? [{ a: this.exitAngle, size: 0.5 }] : [],
    });
    this.gravity = new GravityController(p.gravityMode, Math.max(1, p.switchInterval), p.gravity, this.rng);
    this.world.gravityX = this.gravity.gx;
    this.world.gravityY = this.gravity.gy;

    const teams = Math.max(1, Math.min(4, Math.floor(p.teams)));
    const comps = this.makeCompetitors(teams);
    const perTeam = Math.max(1, Math.floor(p.initialBalls));
    // goals scale with the team size so bigger teams do not simply finish sooner
    this.goal = escape ? Math.min(perTeam, 4) : p.objective === 'compete' ? Math.max(6, Math.min(14, perTeam * 2 + 2)) : Math.max(4, Math.min(9, Math.round(3 + perTeam * 0.8)));

    // gravity wells (static attractors)
    const nWells = Math.max(0, Math.min(3, Math.floor(p.wells)));
    for (let k = 0; k < nWells; k++) {
      const a = (k / Math.max(1, nWells)) * Math.PI * 2 + this.rng.range(0, Math.PI);
      const d = nWells === 1 ? this.R * 0.25 : this.R * this.rng.range(0.35, 0.55);
      this.wells.push({ x: this.cx + Math.cos(a) * d, y: this.cy + Math.sin(a) * d, r: 26 });
    }
    // directional zones (push objects along a direction while inside)
    if (p.directionalZones) {
      const n = this.rng.int(2, 3);
      for (let k = 0; k < n; k++) {
        const [x, y] = this.arena.randomPoint(this.rng, this.R * 0.35);
        const dir = this.rng.angle();
        this.dirZones.push({ body: zone(this, 'dirzone', x, y, this.R * 0.42, this.R * 0.2, dir), dir });
      }
    }
    // moving obstacles (spinning bars)
    if (p.movingObstacles) {
      const n = this.rng.int(1, 2);
      for (let k = 0; k < n; k++) {
        const a = this.rng.angle();
        const d = n === 1 ? 0 : this.R * 0.45;
        spinner(this, this.cx + Math.cos(a) * d, this.cy + Math.sin(a) * d, this.R * 0.55, 14, this.rng.pick([-1, 1]) * this.rng.range(1, 2.2), this.appearance.boundaryColor);
      }
    }
    // team goals (compete)
    if (p.objective === 'compete') {
      for (const c of comps) {
        const a = (c.index / teams) * Math.PI * 2 + Math.PI / 4;
        const g = roundZone(this, 'goal', this.cx + Math.cos(a) * this.R * 0.82, this.cy + Math.sin(a) * this.R * 0.82, Math.max(34, this.R * 0.12));
        g.team = c.index;
        g.color = c.color;
        this.goals.push(g);
      }
    }
    // balls
    for (const c of comps) {
      for (let k = 0; k < perTeam; k++) {
        const [x, y] = this.arena.randomPoint(this.rng, p.ballRadius * 2 + 10);
        this.spawnBall(x, y, c);
      }
    }
    // paced so that even a team taking every star needs ~40% of the video to win
    this.releaseEvery = (this.deadline * 0.42) / this.goal;
    this.goalLock = (this.deadline * 0.42) / this.goal;
    if (escape) {
      // the exit is sealed by a gate that opens at 40% of the video
      this.unlockTime = this.deadline * 0.4;
      const gr = this.R + this.arena.thickness / 2;
      const chord = 2 * gr * Math.sin(0.25) + 40;
      this.exitGate = this.addFixed(box(chord, 16), this.cx + Math.cos(this.exitAngle) * gr, this.cy + Math.sin(this.exitAngle) * gr, {
        kind: 'gate',
        color: '#06d6a0',
        angle: this.exitAngle + Math.PI / 2,
        restitution: Math.min(0.9, p.bounciness),
      });
    }
    this.status = this.gravityLabel();
  }

  private spawnBall(x: number, y: number, c: Competitor): Body | null {
    const p = this.p;
    const a = this.rng.angle();
    const sp = p.ballSpeed * this.rng.range(0.4, 0.8);
    const b = this.spawnObject(p.objectType, p.ballRadius, x, y, { vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, team: c.index, color: c.color, force: true });
    if (b) {
      b.category = BALL_CAT;
      b.mask = p.ballCollisions ? 0xffff : 0xffff & ~BALL_CAT;
      c.bodies.push(b);
    }
    return b;
  }

  /** direction gravity will point after the next switch (where tumbling objects will slide) */
  private nextGravityAngle(): number {
    const a = Math.atan2(this.gravity.gy, this.gravity.gx);
    if (this.p.gravityMode === 'rotate') return a + Math.PI / 2;
    if (this.p.gravityMode === 'flip') return a + Math.PI;
    return a;
  }

  private placePickup(): void {
    for (let k = 0; k < 20; k++) {
      let [x, y] = this.arena.randomPoint(this.rng, 40);
      if (this.rng.next() < 0.65) {
        // on the wall the objects will slide along next
        const a = this.nextGravityAngle() + this.rng.range(-0.35, 0.35);
        const d = this.R * this.rng.range(0.7, 0.86);
        x = this.cx + Math.cos(a) * d;
        y = this.cy + Math.sin(a) * d;
        if (!this.arena.contains(x, y, 28)) continue;
      }
      // stars sit in the outer band where tumbling objects actually roll and fall
      if (Math.hypot(x - this.cx, y - this.cy) < this.R * 0.45 && k < 15) continue;
      if (this.wells.some((w) => Math.hypot(w.x - x, w.y - y) < 80)) continue;
      const s = roundZone(this, 'pickup', x, y, 24);
      s.color = '#ffd166';
      s.data = { born: this.time };
      this.pickups.push(s);
      return;
    }
  }

  private gravityLabel(): string {
    if (this.gravity.strength < this.p.gravity * 0.2) return 'Zero gravity';
    const dirs = ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'];
    const a = ((Math.atan2(this.gravity.gy, this.gravity.gx) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    return `Gravity ${dirs[Math.round(a / (Math.PI / 4)) % 8]}`;
  }

  /** seconds until the next gravity change */
  get untilSwitch(): number {
    const iv = Math.max(1, this.p.switchInterval);
    return iv * (this.gravity.changes + 1) - this.time;
  }

  protected beforeStep(dt: number): void {
    if (this.gravity.update(this.time, dt)) {
      this.lastChange = this.time;
      this.emit('checkpoint', 0.8, this.gravity.changes);
      this.burst(this.cx, this.cy, '#ffffff', 14, 300, 4);
    }
    this.world.gravityX = this.gravity.gx;
    this.world.gravityY = this.gravity.gy;
    if (this.wells.length) {
      const s = this.p.gravity * 1.4;
      for (const b of this.objs) for (const w of this.wells) attract(b, w.x, w.y, s, 70);
    }
  }

  protected onSensorStay(sensor: Body, other: Body): void {
    if (sensor.kind === 'dirzone') {
      const z = this.dirZones.find((d) => d.body === sensor);
      if (z) boost(other, Math.cos(z.dir), Math.sin(z.dir), this.p.ballSpeed * 0.9);
    }
  }

  protected onSensorEnter(sensor: Body, other: Body): void {
    if (this.finished || other.team < 0) return;
    if (sensor.kind === 'dirzone') this.onSensorStay(sensor, other);
    else if (sensor.kind === 'pickup' && sensor.alive) {
      this.world.remove(sensor);
      this.pickups = this.pickups.filter((s) => s !== sensor);
      this.score(this.competitors[other.team], sensor.x, sensor.y);
    } else if (sensor.kind === 'goal' && sensor.team === other.team && other.cooldown <= 0 && this.time >= Number(sensor.data?.open ?? 0)) {
      sensor.data = { open: this.time + this.goalLock };
      this.score(this.competitors[other.team], other.x, other.y);
      // respawn the scorer near the centre
      const [x, y] = this.arena.randomPoint(this.rng, this.R * 0.6);
      other.x = x;
      other.y = y;
      other.vx = other.vy = 0;
      other.syncTransform();
      other.clearTrail();
      other.cooldown = 0.8;
      other.pop = 0.3;
    }
  }

  private score(c: Competitor, x: number, y: number): void {
    c.score++;
    this.burst(x, y, c.color, 16, 340, 5);
    this.emit('score', 0.7, c.index * 3 + c.score);
    if (c.score >= this.goal) this.finish(c, this.summary(c));
  }

  private summary(c: Competitor): string {
    const o = this.p.objective;
    if (o === 'escape') return c.score >= this.p.initialBalls ? 'whole team escaped first' : `${c.score} escaped first`;
    if (o === 'compete') return `${c.score} ${c.score === 1 ? 'goal' : 'goals'}`;
    return `${c.score} ${c.score === 1 ? 'star' : 'stars'} collected`;
  }

  protected afterStep(): void {
    const p = this.p;
    if (this.stepIndex === 72) {
      this.showBanner('GO!', '', '#ffffff', 0.9);
      this.emit('checkpoint', 0.9, 0);
    }
    if (p.objective === 'collect' && !this.finished && this.time >= this.nextRelease && this.pickups.length < Math.min(3, this.competitors.length)) {
      this.placePickup();
      this.nextRelease = this.time + this.releaseEvery;
    }
    // a star nobody reaches hops somewhere else after 5 s
    for (const s of this.pickups) {
      if (this.time - Number(s.data?.born ?? 0) > 5 && !this.finished) {
        this.world.remove(s);
        this.burst(s.x, s.y, s.color, 6, 160, 3);
        this.pickups = this.pickups.filter((q) => q !== s);
        this.placePickup();
        break;
      }
    }
    if (this.exitGate && this.time >= this.unlockTime) {
      this.world.remove(this.exitGate);
      this.burst(this.exitGate.x, this.exitGate.y, '#06d6a0', 24, 420, 5);
      this.exitGate = null;
      this.showBanner('EXIT OPEN!', '', '#06d6a0', 1.4);
      this.emit('checkpoint', 1, 3);
    }
    if (p.objective === 'escape') {
      const lim = this.R + this.arena.thickness + p.ballRadius;
      for (const b of this.objs) {
        if (!b.alive || b.team < 0) continue;
        if (Math.hypot(b.x - this.cx, b.y - this.cy) > lim) {
          this.removeObject(b);
          const c = this.competitors[b.team];
          this.burst(b.x, b.y, c.color, 18, 360, 5);
          if (!this.finished) {
            c.score++;
            this.emit('score', 0.8, c.index);
            if (c.score >= this.goal) {
              c.finishTime = this.time;
              this.finish(c, this.summary(c));
            } else this.showBanner(`${c.name} escaped!`, `${c.score}/${this.goal}`, c.color, 1.2);
          }
        }
      }
    }
    // zero-g phases: keep a little motion so nothing freezes in mid-air
    if (this.gravity.strength < p.gravity * 0.2) {
      for (const b of this.objs) {
        const s = b.speed;
        if (s < p.ballSpeed * 0.25) {
          const a = this.rng.angle();
          b.vx += Math.cos(a) * 30;
          b.vy += Math.sin(a) * 30;
        }
      }
    }
    if (this.stepIndex % 24 === 0) {
      const w = this.untilSwitch;
      this.status = w < WARN + 0.1 && !this.finished ? 'Gravity shift!' : this.gravityLabel();
      for (const c of this.competitors) c.progress = p.objective === 'escape' ? this.closeness(c) : 0;
    }
    if (!this.finished && this.time >= this.deadline) {
      const leader = this.ranking()[0];
      this.finish(leader, this.timeUpSummary(leader));
    }
  }

  private timeUpSummary(c: Competitor): string {
    const o = this.p.objective;
    if (o === 'escape') return c.score > 0 ? `${c.score} escaped before time ran out` : 'closest to the exit';
    if (o === 'compete') return `${c.score} ${c.score === 1 ? 'goal' : 'goals'} at the buzzer`;
    return `${c.score} ${c.score === 1 ? 'star' : 'stars'} at the buzzer`;
  }

  /** 0..1 how close a team's best ball is to the exit (escape tie-break) */
  private closeness(c: Competitor): number {
    let best = 0;
    const ex = this.cx + Math.cos(this.exitAngle) * this.R;
    const ey = this.cy + Math.sin(this.exitAngle) * this.R;
    for (const b of c.bodies) if (b.alive) best = Math.max(best, 1 - Math.hypot(b.x - ex, b.y - ey) / (2 * this.R));
    return best;
  }

  protected applyGravityParam(): void {
    this.gravity.baseStrength = this.params.gravity;
  }

  protected competitorValue(c: Competitor): string {
    return `${c.score}/${this.goal}`;
  }

  protected counter() {
    return { label: 'Gravity shifts', value: this.gravity.changes };
  }

  protected drawEnvironment(ctx: CanvasRenderingContext2D, assets: RenderAssets): void {
    const a = this.appearance;
    const glow = a.glow ? a.glowStrength : 0;
    const t = this.time;
    for (const z of this.dirZones) drawZone(ctx, z.body, '#4cc9f0', 'boost', t, z.dir);
    for (const w of this.wells) {
      for (let k = 0; k < 4; k++) {
        ctx.strokeStyle = rgba('#b5179e', 0.55 - k * 0.12);
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(w.x, w.y, w.r * (1 + k * 0.7), -t * (2 - k * 0.3) + k, -t * (2 - k * 0.3) + k + Math.PI * 1.3);
        ctx.stroke();
      }
      ctx.fillStyle = '#10002b';
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.r * 0.7, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const g of this.goals) {
      const locked = this.time < Number(g.data?.open ?? 0);
      ctx.globalAlpha = locked ? 0.35 : 1;
      ctx.fillStyle = rgba(g.color, 0.22);
      ctx.beginPath();
      ctx.arc(g.x, g.y, g.boundR, 0, Math.PI * 2);
      ctx.fill();
      glowStroke(ctx, g.color, 4, glow, () => {
        ctx.beginPath();
        ctx.arc(g.x, g.y, g.boundR, 0, Math.PI * 2);
      });
      ctx.globalAlpha = 1;
    }
    for (const s of this.pickups) {
      const r = s.boundR * (1 + Math.sin(t * 6 + s.id) * 0.12);
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(t * 1.5);
      ctx.fillStyle = s.color;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const rr = i % 2 ? r * 0.45 : r;
        const ang = (i * Math.PI) / 5 - Math.PI / 2;
        if (i === 0) ctx.moveTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
        else ctx.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    this.drawArrow(ctx);
    this.arena.draw(ctx, (path, w) => glowStroke(ctx, a.boundaryColor, w, glow, path));
    this.drawFixedBodies(ctx, (b) => !this.arena.isArenaBody(b) || this.arena.shape === 'circle');
    if (this.p.objective === 'escape') {
      const ex = this.cx + Math.cos(this.exitAngle) * (this.R + 40);
      const ey = this.cy + Math.sin(this.exitAngle) * (this.R + 40);
      ctx.fillStyle = rgba('#06d6a0', 0.5 + 0.3 * Math.sin(t * 5));
      ctx.beginPath();
      ctx.arc(ex, ey, 14, 0, Math.PI * 2);
      ctx.fill();
    }
    void assets;
  }

  /** Large translucent gravity arrow in the arena centre; flashes before a switch. */
  private drawArrow(ctx: CanvasRenderingContext2D): void {
    const g = this.gravity;
    const k = Math.min(1, g.strength / Math.max(1, this.p.gravity));
    const warn = this.untilSwitch < WARN && !this.finished;
    const recent = this.time - this.lastChange < 0.5;
    const alpha = warn ? 0.25 + 0.35 * (Math.sin(this.time * 18) > 0 ? 1 : 0) : recent ? 0.45 : 0.16;
    const len = this.R * 0.45;
    ctx.save();
    ctx.translate(this.cx, this.cy);
    if (k < 0.2) {
      ctx.strokeStyle = rgba('#ffffff', alpha);
      ctx.lineWidth = 6;
      ctx.setLineDash([14, 12]);
      ctx.beginPath();
      ctx.arc(0, 0, len * 0.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      return;
    }
    ctx.rotate(g.angle);
    ctx.fillStyle = rgba(warn ? '#ffd166' : '#ffffff', alpha);
    ctx.beginPath();
    ctx.moveTo(-len * 0.6, -len * 0.12);
    ctx.lineTo(len * 0.3, -len * 0.12);
    ctx.lineTo(len * 0.3, -len * 0.3);
    ctx.lineTo(len * 0.75, 0);
    ctx.lineTo(len * 0.3, len * 0.3);
    ctx.lineTo(len * 0.3, len * 0.12);
    ctx.lineTo(-len * 0.6, len * 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}
