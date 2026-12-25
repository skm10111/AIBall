import { RigidSimulation, type Competitor } from '../../engine/core/rigidSimulation';
import type { Manifold } from '../../engine/rigid/collide';
import type { Body } from '../../engine/rigid/body';
import { circle } from '../../engine/rigid/shapes';
import { RigidWorld } from '../../engine/rigid/world';
import { Arena } from '../../engine/environments/arena';
import { drawZone, roundZone } from '../../engine/environments/obstacles';
import { glowStroke } from '../../engine/renderer/glow';
import type { MagnetArenaParams } from '../../types/settings';
import type { HudData, RenderAssets, SimConfig } from '../../types/simulation';
import { mixHex, rgba } from '../../utils/color';

const METAL = '#aab4c3';
const MAGNET_R = 34;
const SOFT = 70;

interface Magnet {
  body: Body;
  comp: Competitor;
  polarity: 1 | -1;
  /** visual radius (grows with collected objects in 'collect') */
  r: number;
}

/**
 * Magnet Arena: moving magnets with flipping polarity pull metal objects around the arena.
 *  - collect: an object touching a magnet is absorbed (+1); most collected wins
 *  - cluster: objects stick to the magnet that touched them last; biggest cluster at the end wins
 *  - teams:   objects belong to teams; each magnet pulls its own team and repels the rest; first to absorb its whole team wins
 */
export class MagnetArenaSimulation extends RigidSimulation<'magnet-arena'> {
  readonly template = 'magnet-arena' as const;
  arena!: Arena;
  magnets: Magnet[] = [];
  zones: Body[] = [];
  flips = 0;
  collected = 0;
  private nextFlip = Infinity;
  private teamTotals: number[] = [];
  /** objects still waiting to drop in (collect mode releases them in waves) */
  pending = 0;
  private releaseEvery = 1;
  private nextRelease = 0;

  constructor(config: SimConfig<'magnet-arena'>) {
    super(config);
    this.init();
  }

  get p(): MagnetArenaParams {
    return this.params;
  }

  protected setup(): void {
    const p = this.p;
    this.world.gravityY = p.gravity;
    const cx = this.width / 2;
    const cy = this.height * (this.height > this.width ? 0.57 : 0.53);
    const R = Math.min(this.width, this.height) * (this.height > this.width ? 0.44 : 0.41);
    this.arena = new Arena(this, p.arenaShape, cx, cy, R, { thickness: 12, restitution: 0.8 });
    const n = Math.max(2, Math.min(6, Math.floor(p.magnets)));
    const comps = this.makeCompetitors(n);
    for (const c of comps) {
      const a = (c.index / n) * Math.PI * 2 - Math.PI / 2 + this.rng.range(-0.2, 0.2);
      const d = R * (n === 2 ? 0.5 : 0.55);
      const body = this.addKinematic(circle(MAGNET_R), cx + Math.cos(a) * d, cy + Math.sin(a) * d, { kind: 'magnet', color: c.color, restitution: 0.6, friction: 0.6 });
      const mg: Magnet = { body, comp: c, polarity: 1, r: MAGNET_R };
      this.magnets.push(mg);
      this.animateMagnet(mg, a, d, cx, cy, R, c.index);
    }
    if (p.zones) {
      const k = 2 + Math.floor(this.rng.next() * 2);
      for (let i = 0; i < k; i++) {
        const [x, y] = this.arena.randomPoint(this.rng, R * 0.3);
        const z = roundZone(this, 'storm', x, y, this.rng.range(55, 85));
        z.tag = this.rng.next() < 0.5 ? 1 : -1;
        this.zones.push(z);
      }
    }
    const count = Math.max(4, Math.floor(p.initialBalls));
    this.teamTotals = new Array(n).fill(0);
    let now = count;
    if (p.objective === 'collect') {
      // a third starts in the arena, the rest pours in over 60% of the video so the race lasts
      now = Math.max(3, Math.round(count * 0.35));
      this.pending = count - now;
      this.releaseEvery = this.pending > 0 ? (this.deadline * 0.6) / this.pending : 1;
      this.nextRelease = 1.5;
    }
    for (let i = 0; i < now; i++) {
      const [x, y] = this.arena.randomPoint(this.rng, p.ballRadius * 2);
      const team = p.objective === 'teams' ? i % n : -1;
      const color = team >= 0 ? comps[team].color : METAL;
      const a = this.rng.angle();
      const sp = p.ballSpeed * this.rng.range(0.3, 1);
      const b = this.spawnObject(p.objectType, p.ballRadius * this.rng.range(0.85, 1.15), x, y, {
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        team,
        color,
        force: true,
        linearDamping: Math.max(p.airDrag, 0.15),
      });
      if (b && team >= 0) this.teamTotals[team]++;
    }
    if (p.polarityFlip > 0) this.nextFlip = p.polarityFlip;
    this.status = p.objective === 'collect' ? 'Collect the most!' : p.objective === 'cluster' ? 'Biggest cluster wins' : 'Pull in your whole team!';
  }

  private animateMagnet(mg: Magnet, a0: number, d: number, cx: number, cy: number, R: number, i: number): void {
    const motion = this.p.magnetMotion;
    if (motion === 'static') return;
    const dir = i % 2 ? -1 : 1;
    const speed = this.rng.range(0.25, 0.45) * dir;
    const phase = this.rng.angle();
    const b = mg.body;
    this.addAnimator((t, h) => {
      const tt = t + h;
      let x: number;
      let y: number;
      if (motion === 'orbit') {
        const ang = a0 + tt * speed;
        const rr = d * (0.85 + 0.15 * Math.sin(tt * 0.7 + phase));
        x = cx + Math.cos(ang) * rr;
        y = cy + Math.sin(ang) * rr;
      } else {
        // patrol: lissajous inside the arena
        x = cx + Math.cos(a0) * d * 0.6 + Math.sin(tt * 0.6 * Math.abs(speed) * 3 + phase) * R * 0.35;
        y = cy + Math.sin(a0) * d * 0.6 + Math.sin(tt * 0.45 * Math.abs(speed) * 3 + phase * 1.7) * R * 0.35;
      }
      RigidWorld.drive(b, x, y, b.angle + h * 1.5 * dir, h);
    });
  }

  private release(): void {
    const p = this.p;
    const a = this.rng.angle();
    const R = this.arena.radius * 0.82;
    const x = this.arena.cx + Math.cos(a) * R;
    const y = this.arena.cy + Math.sin(a) * R;
    const sp = p.ballSpeed * this.rng.range(0.6, 1.1);
    const dir = a + Math.PI + this.rng.range(-0.5, 0.5);
    const b = this.spawnObject(p.objectType, p.ballRadius * this.rng.range(0.85, 1.15), x, y, {
      vx: Math.cos(dir) * sp,
      vy: Math.sin(dir) * sp,
      color: METAL,
      linearDamping: Math.max(p.airDrag, 0.15),
    });
    if (b) {
      this.pending--;
      this.burst(x, y, METAL, 6, 200, 3);
    }
  }

  protected beforeStep(): void {
    const p = this.p;
    if (this.pending > 0 && this.time >= this.nextRelease) {
      this.nextRelease += this.releaseEvery;
      this.release();
    }
    const strength = p.objective === 'collect' ? p.strength * 0.55 : p.strength;
    const reach = Math.min(this.width, this.height) * (p.objective === 'collect' ? 0.4 : 0.6);
    const reach2 = reach * reach;
    for (const b of this.objs) {
      for (const mg of this.magnets) {
        if (!mg.body.alive) continue;
        let pol: number = mg.polarity;
        if (p.objective === 'teams' && b.team >= 0) pol = b.team === mg.comp.index ? mg.polarity : -0.6 * mg.polarity;
        else if (p.objective === 'cluster' && b.team === mg.comp.index) pol = Math.max(pol, 0.4) * 1.6;
        const dx = mg.body.x - b.x;
        const dy = mg.body.y - b.y;
        const d2 = dx * dx + dy * dy;
        if (d2 > reach2) continue;
        const d = Math.sqrt(d2) || 1;
        const f = (pol * strength * b.mass * 1e4) / (d2 + SOFT * SOFT);
        b.fx += (dx / d) * f;
        b.fy += (dy / d) * f;
      }
      for (const z of this.zones) {
        const dx = b.x - z.x;
        const dy = b.y - z.y;
        const r = z.boundR;
        const d2 = dx * dx + dy * dy;
        if (d2 > r * r) continue;
        // swirl: tangential push
        const d = Math.sqrt(d2) || 1;
        const f = b.mass * 900 * z.tag;
        b.fx += (-dy / d) * f;
        b.fy += (dx / d) * f;
      }
    }
  }

  protected onContact(m: Manifold): void {
    if (this.finished) return;
    const mgA = m.a.kind === 'magnet' ? m.a : m.b.kind === 'magnet' ? m.b : null;
    if (!mgA) return;
    const obj = mgA === m.a ? m.b : m.a;
    if (obj.type !== 'dynamic' || !obj.alive || obj.lastChange === this.stepIndex) return;
    const mg = this.magnets.find((g) => g.body === mgA);
    if (!mg) return;
    const p = this.p;
    if (p.objective === 'collect' || (p.objective === 'teams' && obj.team === mg.comp.index)) {
      if (mg.polarity < 0 && p.objective === 'collect') return;
      obj.lastChange = this.stepIndex;
      this.removeObject(obj);
      mg.comp.score++;
      this.collected++;
      mg.body.flash = 1;
      if (p.objective === 'collect' && mg.r < MAGNET_R * 1.9) {
        mg.r += 0.9;
        mg.body.setShape(circle(mg.r));
      }
      this.burst(obj.x, obj.y, mg.comp.color, 8, 260, 4);
      this.emit('score', 0.55, mg.comp.index * 3 + (this.collected % 5));
    } else if (p.objective === 'cluster' && obj.team !== mg.comp.index) {
      const prev = obj.team;
      obj.team = mg.comp.index;
      obj.color = mixHex(mg.comp.color, '#ffffff', 0.15);
      obj.flash = 1;
      obj.lastChange = this.stepIndex;
      this.emit(prev >= 0 ? 'chain' : 'score', 0.5, mg.comp.index * 2 + (this.stepIndex % 3));
    }
  }

  protected afterStep(dt: number): void {
    const p = this.p;
    for (const mg of this.magnets) if (mg.body.flash > 0) mg.body.flash = Math.max(0, mg.body.flash - dt * 3);
    if (this.time >= this.nextFlip && !this.finished) {
      this.nextFlip += Math.max(0.5, p.polarityFlip);
      this.flips++;
      // magnets flip in turns so one side is usually pulling
      for (const mg of this.magnets) if ((mg.comp.index + this.flips) % 2 === 0) mg.polarity = mg.polarity > 0 ? -1 : 1;
      for (const mg of this.magnets) mg.body.flash = mg.polarity < 0 ? 1 : 0.4;
      this.showBanner('POLARITY FLIP!', '', '#ffffff', 1);
      this.emit('checkpoint', 0.8, this.flips);
    }
    if (p.objective === 'cluster' && this.stepIndex % 12 === 0) {
      for (const c of this.competitors) c.score = 0;
      for (const b of this.objs) {
        if (b.team < 0) continue;
        const mg = this.magnets[b.team];
        const dx = b.x - mg.body.x;
        const dy = b.y - mg.body.y;
        if (dx * dx + dy * dy < (mg.r * 6) ** 2) mg.comp.score++;
      }
    }
    if (this.finished) return;
    if (p.objective === 'teams') {
      for (const c of this.competitors) c.progress = this.teamTotals[c.index] ? c.score / this.teamTotals[c.index] : 0;
      const done = this.competitors.find((c) => c.score >= this.teamTotals[c.index] && this.teamTotals[c.index] > 0);
      if (done) {
        this.finish(done, `pulled in all ${done.score}`);
        return;
      }
    }
    if (p.objective === 'collect' && this.objs.length === 0 && this.pending === 0) {
      const w = this.leader();
      this.finish(w, `collected ${w.score}`);
      return;
    }
    if (this.time >= this.deadline) {
      const w = this.leader();
      const what =
        p.objective === 'cluster' ? `holds ${w.score} in its cluster` : p.objective === 'teams' ? `pulled in ${w.score}/${this.teamTotals[w.index]}` : `collected ${w.score}`;
      this.finish(w, what);
    }
  }

  private leader(): Competitor {
    return [...this.competitors].sort((a, b) => b.score - a.score || b.progress - a.progress || a.index - b.index)[0];
  }

  protected competitorValue(c: Competitor): string {
    return this.p.objective === 'teams' ? `${c.score}/${this.teamTotals[c.index]}` : String(c.score);
  }

  protected counter() {
    return { label: this.p.objective === 'collect' ? 'Collected' : 'Objects', value: this.p.objective === 'collect' ? this.collected : this.objs.length };
  }

  hud(): HudData | null {
    const h = super.hud() ?? {};
    const total = this.competitors.reduce((s, c) => s + c.score, 0);
    if (total > 0) h.bar = this.competitors.map((c) => ({ color: c.color, fraction: c.score / total }));
    return h;
  }

  protected drawEnvironment(ctx: CanvasRenderingContext2D, _assets: RenderAssets): void {
    const a = this.appearance;
    const glow = a.glow ? a.glowStrength : 0;
    for (const z of this.zones) drawZone(ctx, z, z.tag > 0 ? '#7df9ff' : '#ff7df0', 'plain', this.time);
    this.arena.draw(ctx, (path, w) => glowStroke(ctx, a.boundaryColor, w, glow, path));
    this.drawFixedBodies(ctx, (b) => b.kind !== 'magnet' && (!this.arena.isArenaBody(b) || this.arena.shape === 'circle'));
    // field lines
    for (const mg of this.magnets) {
      const b = mg.body;
      const pulse = (this.time * (mg.polarity > 0 ? -1 : 1) * 0.8) % 1;
      for (let k = 0; k < 3; k++) {
        const f = (((k / 3 + pulse) % 1) + 1) % 1;
        ctx.strokeStyle = rgba(mg.comp.color, 0.35 * (1 - f));
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(b.x, b.y, mg.r + 12 + f * 120, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  protected drawForeground(ctx: CanvasRenderingContext2D): void {
    const a = this.appearance;
    const glow = a.glow ? a.glowStrength : 0;
    for (const mg of this.magnets) {
      const b = mg.body;
      const r = mg.r;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.angle);
      // horseshoe-style two-tone disc: red / blue halves show polarity
      const north = mg.polarity > 0 ? mg.comp.color : '#e8ecf4';
      const south = mg.polarity > 0 ? '#e8ecf4' : mg.comp.color;
      ctx.fillStyle = north;
      ctx.beginPath();
      ctx.arc(0, 0, r, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = south;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI);
      ctx.fill();
      ctx.restore();
      glowStroke(ctx, mg.comp.color, 4, glow, () => {
        ctx.beginPath();
        ctx.arc(b.x, b.y, r, 0, Math.PI * 2);
      });
      ctx.fillStyle = '#10131a';
      ctx.font = `bold ${Math.round(r * 0.8)}px Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(mg.polarity > 0 ? '+' : '−', b.x, b.y + 1);
      if (b.flash > 0.01) {
        ctx.globalAlpha = Math.min(1, b.flash) * 0.5;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(b.x, b.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
  }
}
