import { RigidSimulation, type Competitor } from '../../engine/core/rigidSimulation';
import type { Manifold } from '../../engine/rigid/collide';
import type { Body } from '../../engine/rigid/body';
import { Arena } from '../../engine/environments/arena';
import { bumper, kick } from '../../engine/environments/obstacles';
import { TerritoryGrid } from '../../engine/mechanics/mechanics';
import type { ColourTakeoverParams } from '../../types/settings';
import type { HudData, RenderAssets, SimConfig } from '../../types/simulation';
import { rgba } from '../../utils/color';
import { glowStroke } from '../../engine/renderer/glow';

const NEUTRAL = '#8d99ae';
const CELL = 24;

/**
 * Colour Takeover: teams of balls bounce in an arena; on contact one ball converts the other according to
 * the conversion rule. Optional territory painting, neutral balls, immunity and team abilities.
 */
export class ColourTakeoverSimulation extends RigidSimulation<'colour-takeover'> {
  readonly template = 'colour-takeover' as const;
  arena!: Arena;
  territory: TerritoryGrid | null = null;
  conversions = 0;
  private teamSpeed: number[] = [];
  private teamRadius: number[] = [];

  constructor(config: SimConfig<'colour-takeover'>) {
    super(config);
    this.init();
  }

  get p(): ColourTakeoverParams {
    return this.params;
  }

  protected setup(): void {
    const p = this.p;
    this.world.gravityY = p.gravity;
    const cx = this.width / 2;
    const cy = this.height * (this.height > this.width ? 0.56 : 0.52);
    const R = Math.min(this.width, this.height) * 0.44;
    this.arena = new Arena(this, p.arenaShape, cx, cy, R, { rotationSpeed: (p.arenaRotation * Math.PI) / 180, thickness: 12 });
    const teams = Math.max(2, Math.min(5, Math.floor(p.teams)));
    const comps = this.makeCompetitors(teams);
    for (const c of comps) {
      const i = c.index;
      this.teamSpeed[i] = p.ballSpeed * (p.abilities && i % 3 === 0 ? 1.18 : 1);
      this.teamRadius[i] = p.ballRadius * (p.abilities && i % 3 === 1 ? 1.25 : p.conversionRule === 'size' ? 0.85 + 0.15 * i : 1);
    }
    // obstacles (placed first so balls spawn around them)
    const nObs = Math.max(0, Math.min(8, Math.floor(p.obstacles)));
    for (let k = 0; k < nObs; k++) {
      const a = (k / Math.max(1, nObs)) * Math.PI * 2 + this.rng.range(-0.3, 0.3);
      const d = nObs === 1 ? 0 : R * this.rng.range(0.3, 0.55);
      bumper(this, cx + Math.cos(a) * d, cy + Math.sin(a) * d, this.rng.range(22, 40), this.appearance.boundaryColor);
    }
    const perTeam = Math.max(1, Math.floor(p.initialBalls));
    // each team starts in its own sector
    for (const c of comps) {
      const sector = (c.index / teams) * Math.PI * 2;
      for (let k = 0; k < perTeam; k++) {
        const a = sector + this.rng.range(-0.9, 0.9) * (Math.PI / teams);
        const d = R * Math.sqrt(this.rng.range(0.15, 0.8));
        this.spawnBall(cx + Math.cos(a) * d, cy + Math.sin(a) * d, c.index, c.color);
      }
    }
    for (let k = 0; k < Math.floor(p.neutrals); k++) {
      const [x, y] = this.arena.randomPoint(this.rng, p.ballRadius * 2);
      this.spawnBall(x, y, -1, NEUTRAL);
    }
    if (p.territory) {
      const x0 = cx - R - CELL;
      const y0 = cy - R - CELL;
      const n = Math.ceil((2 * R + 2 * CELL) / CELL);
      this.territory = new TerritoryGrid(x0, y0, n, n, CELL, teams, (x, y) => this.arena.contains(x, y, 2));
    }
    this.updateCounts();
  }

  private spawnBall(x: number, y: number, team: number, color: string): Body | null {
    const r = team >= 0 ? this.teamRadius[team] : this.p.ballRadius;
    const a = this.rng.angle();
    const sp = team >= 0 ? this.teamSpeed[team] : this.p.ballSpeed * 0.8;
    const b = this.spawnObject(this.p.objectType, r, x, y, {
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      team,
      color,
      force: true,
      restitution: Math.min(1, this.p.bounciness),
      friction: 0.05,
    });
    if (b) b.data = { base: sp };
    return b;
  }

  private convert(b: Body, team: number): void {
    if (b.team === team) return;
    const c = this.competitors[team];
    b.team = team;
    b.color = c.color;
    b.shield = this.p.immunity;
    b.flash = 1;
    b.lastChange = this.stepIndex;
    if (this.p.abilities || this.p.conversionRule === 'size') {
      const r = this.teamRadius[team];
      if (Math.abs(r - (b.size || r)) > 0.5) {
        b.size = r;
        b.setShape(this.objectDef.shape(r));
      }
    }
    if (b.data) b.data.base = this.teamSpeed[team];
    this.conversions++;
    this.burst(b.x, b.y, c.color, 10, 300, 4);
    this.emit('score', 0.6, team * 2 + (this.conversions % 3));
  }

  /** Decides which of two touching balls converts the other; returns the winner or null. */
  private duel(a: Body, b: Body, m: Manifold): Body | null {
    const rule = this.p.conversionRule;
    if (a.team < 0 && b.team < 0) return null;
    if (a.team < 0) return b;
    if (b.team < 0) return a;
    const n = this.competitors.length;
    if (rule === 'rps' && n >= 3) {
      if ((a.team + 1) % n === b.team) return a;
      if ((b.team + 1) % n === a.team) return b;
      return null;
    }
    if (rule === 'size') {
      const ra = a.size || a.radius;
      const rb = b.size || b.radius;
      if (Math.abs(ra - rb) > 0.5) return ra > rb ? a : b;
    }
    if (rule === 'touch') {
      // the ball that ran into the other (larger velocity along the normal) converts it
      const va = a.vx * m.nx + a.vy * m.ny;
      const vb = -(b.vx * m.nx + b.vy * m.ny);
      return va >= vb ? a : b;
    }
    // momentum
    const ea = a.mass * (a.vx * a.vx + a.vy * a.vy);
    const eb = b.mass * (b.vx * b.vx + b.vy * b.vy);
    return ea >= eb ? a : b;
  }

  protected onContact(m: Manifold): void {
    const a = m.a;
    const b = m.b;
    if (a.kind === 'bumper' && b.type === 'dynamic') kick(b, a, this.p.ballSpeed * 1.3);
    else if (b.kind === 'bumper' && a.type === 'dynamic') kick(a, b, this.p.ballSpeed * 1.3);
    if (this.finished || a.type !== 'dynamic' || b.type !== 'dynamic') return;
    if (a.team === b.team) return;
    if (a.lastChange === this.stepIndex || b.lastChange === this.stepIndex) return;
    const winner = this.duel(a, b, m);
    if (!winner) return;
    const loser = winner === a ? b : a;
    if (loser.shield > 0 && loser.team >= 0) return;
    if (!this.onSchedule(winner.team)) return;
    this.convert(loser, winner.team);
  }

  /**
   * Pacing (comeback rule): a team far ahead of the expected takeover curve converts only rarely, so the
   * battle builds over the whole video and the final colour wins near the end instead of in 5 seconds.
   */
  private onSchedule(team: number): boolean {
    const n = Math.max(1, this.objs.length);
    const teams = this.competitors.length;
    const full = this.deadline * 0.82;
    if (this.time >= full) return true;
    const x = Math.min(1, this.time / full);
    const target = 1 / teams + (1 - 1 / teams) * Math.pow(x, 1.6);
    const share = this.competitors[team].score / n;
    if (share > target + 0.08) return this.rng.next() < 0.03;
    if (share > target) return this.rng.next() < 0.3;
    return true;
  }

  protected afterStep(dt: number): void {
    // keep the arena lively: balls relax towards their team speed (constant-energy style)
    for (const b of this.objs) {
      const target = Number(b.data?.base ?? this.p.ballSpeed);
      const s = b.speed;
      if (s < 1) {
        const a = this.rng.angle();
        b.vx = Math.cos(a) * target * 0.5;
        b.vy = Math.sin(a) * target * 0.5;
      } else if (Math.abs(s - target) > target * 0.15) {
        const k = 1 + ((target - s) / s) * Math.min(1, dt * 2);
        b.vx *= k;
        b.vy *= k;
      }
      if (this.territory && b.team >= 0 && this.stepIndex % 2 === 0) this.territory.paint(b.x, b.y, (b.size || b.radius) * 1.3, b.team);
    }
    if (this.stepIndex % 12 === 0) this.updateCounts();
    if (this.finished) return;
    const alive = this.competitors.filter((c) => c.score > 0);
    const neutralLeft = this.objs.some((b) => b.team < 0);
    for (const c of this.competitors) {
      if (c.score === 0 && c.outTime < 0 && this.time > 0.5) this.eliminate(c);
    }
    if (this.p.winCondition === 'last-standing' && alive.length === 1 && !neutralLeft) {
      this.finish(alive[0], `took over all ${this.objs.length} balls`);
      return;
    }
    if (this.time >= this.deadline) {
      const leader = this.leader();
      const share = this.p.winCondition === 'majority-territory' && this.territory ? this.territory.share(leader.index) : leader.score / Math.max(1, this.objs.length);
      this.finish(leader, this.p.winCondition === 'majority-territory' ? `owns ${Math.round(share * 100)}% of the arena` : `controls ${Math.round(share * 100)}%`);
    }
  }

  private leader(): Competitor {
    const byTerritory = this.p.winCondition === 'majority-territory' && this.territory;
    return [...this.competitors].sort((a, b) => (byTerritory ? this.territory!.counts[b.index] - this.territory!.counts[a.index] : b.score - a.score) || a.index - b.index)[0];
  }

  private updateCounts(): void {
    for (const c of this.competitors) c.score = 0;
    for (const b of this.objs) if (b.team >= 0) this.competitors[b.team].score++;
    for (const c of this.competitors) c.progress = this.territory ? this.territory.share(c.index) : 0;
  }

  protected competitorValue(c: Competitor): string {
    if (this.territory && this.p.winCondition === 'majority-territory') return `${Math.round(this.territory.share(c.index) * 100)}%`;
    return String(c.score);
  }

  protected counter() {
    return { label: 'Colours left', value: this.competitors.filter((c) => c.score > 0).length };
  }

  hud(): HudData | null {
    const h = super.hud() ?? {};
    const total = this.territory && this.p.winCondition === 'majority-territory' ? this.territory.total : this.objs.length;
    if (total > 0) {
      h.bar = this.competitors.map((c) => ({
        color: c.color,
        fraction: this.territory && this.p.winCondition === 'majority-territory' ? this.territory.counts[c.index] / total : c.score / total,
      }));
    }
    return h;
  }

  protected drawEnvironment(ctx: CanvasRenderingContext2D, assets: RenderAssets): void {
    const t = this.territory;
    if (t) {
      for (const c of this.competitors) {
        ctx.fillStyle = rgba(c.color, 0.28);
        ctx.beginPath();
        for (let j = 0; j < t.rows; j++) {
          for (let i = 0; i < t.cols; i++) {
            if (t.cells[j * t.cols + i] === c.index) ctx.rect(t.x0 + i * t.cell, t.y0 + j * t.cell, t.cell + 0.5, t.cell + 0.5);
          }
        }
        ctx.fill();
      }
    }
    const glow = this.appearance.glow ? this.appearance.glowStrength : 0;
    this.arena.draw(ctx, (path, w) => glowStroke(ctx, this.appearance.boundaryColor, w, glow, path));
    this.drawFixedBodies(ctx, (b) => !this.arena.isArenaBody(b) || this.arena.shape === 'circle');
    void assets;
  }
}
