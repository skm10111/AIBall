import { RigidSimulation, type Competitor } from '../../engine/core/rigidSimulation';
import type { Manifold } from '../../engine/rigid/collide';
import type { Body } from '../../engine/rigid/body';
import { Arena } from '../../engine/environments/arena';
import { drawZone, roundZone, zone } from '../../engine/environments/obstacles';
import { transformShape } from '../../engine/mechanics/mechanics';
import { OBJECTS, SHAPE_SEQUENCES } from '../../engine/objects/objects';
import { glowStroke } from '../../engine/renderer/glow';
import type { ObjectKind, ShapeEvolutionParams } from '../../types/settings';
import type { HudData, RenderAssets, SimConfig } from '../../types/simulation';
import { FIXED_DT } from '../../engine/physics/world';

const HIT_COOLDOWN = 0.25;
const ZONE_TICK = 0.35;

/**
 * Shape Evolution: every competitor is one object that evolves through a shape sequence each time its
 * trigger fires `hitsPerStage` times (wall hits, collisions, gates, zones, collectibles, rotations or
 * speed boosts). Progress per trigger adapts to the video length so the race resolves late in the video.
 */
export class ShapeEvolutionSimulation extends RigidSimulation<'shape-evolution'> {
  readonly template = 'shape-evolution' as const;
  arena!: Arena;
  sequence: ObjectKind[] = [];
  stage: number[] = [];
  progress: number[] = [];
  evolutions = 0;
  /** adaptive progress per trigger (pacing) */
  paceK = 1;
  sensors: Body[] = [];
  private cx = 0;
  private cy = 0;
  private R = 0;
  private gateColor = '#ffd166';

  constructor(config: SimConfig<'shape-evolution'>) {
    super(config);
    this.init();
  }

  get p(): ShapeEvolutionParams {
    return this.params;
  }

  get finalStage(): number {
    return this.sequence.length - 1;
  }

  protected setup(): void {
    const p = this.p;
    this.world.gravityY = p.gravity;
    this.sequence = SHAPE_SEQUENCES[p.sequence] ?? SHAPE_SEQUENCES.polygon;
    this.cx = this.width / 2;
    this.cy = this.height * (this.height > this.width ? 0.56 : 0.52);
    this.R = Math.min(this.width, this.height) * 0.44;
    const wallFriction = p.trigger === 'rotation' ? 0.9 : 0.3;
    this.arena = new Arena(this, p.arenaShape, this.cx, this.cy, this.R, { thickness: 12, friction: wallFriction });
    this.gateColor = this.pickColor();
    this.buildTriggers();
    const n = Math.max(2, Math.min(6, Math.floor(p.initialBalls)));
    const comps = this.makeCompetitors(n);
    for (const c of comps) {
      const a = (c.index / n) * Math.PI * 2 + this.rng.range(-0.3, 0.3);
      const d = this.R * this.rng.range(0.25, 0.55);
      const va = this.rng.angle();
      const b = this.spawnObject(this.sequence[0], p.ballRadius, this.cx + Math.cos(a) * d, this.cy + Math.sin(a) * d, {
        vx: Math.cos(va) * p.ballSpeed,
        vy: Math.sin(va) * p.ballSpeed,
        w: this.rng.range(-4, 4),
        color: c.color,
        team: c.index,
        force: true,
        restitution: Math.min(1, p.bounciness),
        friction: wallFriction,
      });
      if (b) {
        b.data = { zone: 0, rot: 0 };
        c.bodies.push(b);
      }
      this.stage.push(0);
      this.progress.push(0);
    }
    this.aimOpening();
  }

  /** Opening hook: shapes launch towards their first trigger (a sensor, or each other for collisions). */
  private aimOpening(): void {
    const p = this.p;
    const objs = this.objs;
    for (let i = 0; i < objs.length; i++) {
      const b = objs[i];
      let tx: number | null = null;
      let ty = 0;
      if (p.trigger === 'collision') {
        const o = objs[i % 2 === 0 ? (i + 1) % objs.length : i - 1];
        if (o !== b) {
          tx = o.x;
          ty = o.y;
        }
      } else if (this.sensors.length) {
        let best = Infinity;
        for (const s of this.sensors) {
          const d = (s.x - b.x) ** 2 + (s.y - b.y) ** 2;
          if (d < best) {
            best = d;
            tx = s.x;
            ty = s.y;
          }
        }
      }
      if (tx === null) continue;
      const a = Math.atan2(ty - b.y, tx - b.x);
      b.vx = Math.cos(a) * p.ballSpeed;
      b.vy = Math.sin(a) * p.ballSpeed;
    }
  }

  private buildTriggers(): void {
    const p = this.p;
    const { cx, cy, R } = this;
    if (p.trigger === 'gate') {
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI + this.rng.range(-0.2, 0.2);
        const g = zone(this, 'gate', cx + Math.cos(a + Math.PI / 2) * R * 0.15 * (i - 1), cy + Math.sin(a + Math.PI / 2) * R * 0.15 * (i - 1), R * 0.9, 14, a);
        this.sensors.push(g);
      }
    } else if (p.trigger === 'zone') {
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + this.rng.range(-0.3, 0.3);
        this.sensors.push(roundZone(this, 'zone', cx + Math.cos(a) * R * 0.5, cy + Math.sin(a) * R * 0.5, R * 0.22));
      }
    } else if (p.trigger === 'collect') {
      for (let i = 0; i < 5; i++) {
        const [x, y] = this.arena.randomPoint(this.rng, 40);
        this.sensors.push(roundZone(this, 'orb', x, y, 16));
      }
    } else if (p.trigger === 'speed') {
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
        this.sensors.push(roundZone(this, 'boost', cx + Math.cos(a) * R * 0.45, cy + Math.sin(a) * R * 0.45, R * 0.13));
      }
    }
  }

  /** Evolution level (stage + fraction) of the competitor that sets the pace for the objective. */
  private reference(): number {
    if (this.p.objective === 'all-evolve') return Math.min(...this.stage.map((s, i) => s + this.progress[i] / this.p.hitsPerStage));
    return Math.max(...this.stage.map((s, i) => s + this.progress[i] / this.p.hitsPerStage));
  }

  private hit(b: Body, amount = 1, useCooldown = true): void {
    if (this.finished || b.team < 0 || !b.alive) return;
    if (useCooldown) {
      if (b.cooldown > 0) return;
      b.cooldown = HIT_COOLDOWN;
    }
    const i = b.team;
    if (this.stage[i] >= this.finalStage) return;
    const need = Math.max(1, this.p.hitsPerStage);
    this.progress[i] += amount * this.paceK;
    b.flash = Math.max(b.flash, 0.5);
    // the final evolution that would end the video waits for the second half
    if (this.stage[i] === this.finalStage - 1 && this.progress[i] >= need && this.endsOnFinal(i) && this.time < this.deadline * 0.45) {
      this.progress[i] = need - 0.01;
      return;
    }
    while (this.progress[i] >= need && this.stage[i] < this.finalStage) {
      this.progress[i] -= need;
      this.evolve(b, i);
    }
    if (this.stage[i] >= this.finalStage) this.progress[i] = 0;
    this.emit('score', 0.35, i);
  }

  private endsOnFinal(i: number): boolean {
    const o = this.p.objective;
    if (o === 'first-final' || o === 'most-evolved') return true;
    return this.stage.every((s, k) => k === i || s >= this.finalStage);
  }

  private evolve(b: Body, i: number): void {
    this.stage[i]++;
    this.evolutions++;
    const s = this.stage[i];
    const kind = this.sequence[s];
    transformShape(b, kind, this.p.ballRadius * (1 + s * 0.05));
    b.flash = 1;
    const c = this.competitors[i];
    this.burst(b.x, b.y, c.color, 14 + s * 2, 340, 5);
    this.emit('evolve', 0.6 + s * 0.05, s);
    if (s === this.finalStage) {
      c.finishTime = this.time;
      this.showBanner(`${c.name}: ${OBJECTS[kind].name}!`, 'final form', c.color, 1.4);
    }
    this.updateScores();
  }

  private updateScores(): void {
    for (const c of this.competitors) {
      c.score = this.stage[c.index] * 1000 + Math.round(this.progress[c.index] * 10);
      c.progress = this.stage[c.index] / Math.max(1, this.finalStage);
    }
  }

  protected onContact(m: Manifold): void {
    const t = this.p.trigger;
    const a = m.a;
    const b = m.b;
    if (t === 'wall') {
      if (a.kind === 'arena' && b.type === 'dynamic') this.hit(b);
      else if (b.kind === 'arena' && a.type === 'dynamic') this.hit(a);
    } else if (t === 'collision' && a.type === 'dynamic' && b.type === 'dynamic' && m.impact > 30) {
      this.hit(a);
      this.hit(b);
    }
  }

  protected onSensorEnter(s: Body, o: Body): void {
    if (o.type !== 'dynamic') return;
    const t = this.p.trigger;
    if (t === 'gate' && s.kind === 'gate') {
      s.flash = 1;
      this.hit(o);
    } else if (t === 'collect' && s.kind === 'orb') {
      this.hit(o, 1, false);
      this.burst(s.x, s.y, this.gateColor, 8, 220, 3);
      const [x, y] = this.arena.randomPoint(this.rng, 40);
      s.x = x;
      s.y = y;
      s.syncTransform();
      this.world.markStaticDirty();
    } else if (t === 'speed' && s.kind === 'boost') {
      const sp = o.speed || 1;
      const k = (this.p.ballSpeed * 1.7) / sp;
      if (k > 1) {
        o.vx *= k;
        o.vy *= k;
      }
      s.flash = 1;
      this.hit(o);
    }
  }

  protected onSensorStay(s: Body, o: Body): void {
    if (this.p.trigger !== 'zone' || s.kind !== 'zone' || o.type !== 'dynamic' || !o.data) return;
    const z = Number(o.data.zone) + FIXED_DT * this.timeScale;
    if (z >= ZONE_TICK) {
      o.data.zone = z - ZONE_TICK;
      this.hit(o, 1, false);
    } else o.data.zone = z;
  }

  protected afterStep(dt: number): void {
    const p = this.p;
    for (const b of this.objs) {
      // constant-energy motion
      const s = b.speed;
      if (s < 1) {
        const a = this.rng.angle();
        b.vx = Math.cos(a) * p.ballSpeed * 0.5;
        b.vy = Math.sin(a) * p.ballSpeed * 0.5;
      } else if (Math.abs(s - p.ballSpeed) > p.ballSpeed * 0.15) {
        const k = 1 + ((p.ballSpeed - s) / s) * Math.min(1, dt * 2);
        b.vx *= k;
        b.vy *= k;
      }
      if (p.trigger === 'rotation' && b.data) {
        // spin relaxes towards a base spin so every shape keeps turning; wall friction changes it
        const base = 3 * (b.w >= 0 ? 1 : -1);
        b.w += (base - b.w) * Math.min(1, dt * 0.5);
        const rot = Number(b.data.rot) + Math.abs(b.w) * dt;
        if (rot >= Math.PI * 2) {
          b.data.rot = rot - Math.PI * 2;
          this.hit(b, 1, false);
        } else b.data.rot = rot;
      }
    }
    for (const s of this.sensors) if (s.flash > 0) s.flash -= FIXED_DT * 3;
    if (this.stepIndex % 120 === 0) this.updatePace();
    if (this.stepIndex % 24 === 0) this.updateScores();
    if (this.finished) return;
    this.checkEnd();
  }

  /** Adaptive pacing: the reference competitor should reach the final stage at ~80 % of the deadline. */
  private updatePace(): void {
    const targetT = this.deadline * (this.p.objective === 'most-evolved' ? 1.0 : 0.8);
    const expected = (this.finalStage * this.time) / targetT;
    const ref = this.reference();
    if (ref > expected + 0.3) this.paceK = Math.max(0.15, this.paceK * 0.85);
    else if (ref < expected - 0.3) this.paceK = Math.min(4, this.paceK * 1.15);
  }

  private checkEnd(): void {
    const o = this.p.objective;
    const finals = this.competitors.filter((c) => this.stage[c.index] >= this.finalStage);
    if ((o === 'first-final' || o === 'most-evolved') && finals.length) {
      const w = [...finals].sort((a, b) => a.finishTime - b.finishTime || a.index - b.index)[0];
      this.slowMotion(1.2, 0.35);
      this.finish(w, `first to reach ${OBJECTS[this.sequence[this.finalStage]].name}`);
      return;
    }
    if (o === 'all-evolve' && finals.length === this.competitors.length) {
      this.slowMotion(1.2, 0.35);
      this.finish('All evolved!', `${this.evolutions} evolutions`, this.competitors[0].color);
      return;
    }
    if (this.time >= this.deadline) {
      if (o === 'all-evolve') {
        this.finish(`${finals.length} of ${this.competitors.length} evolved`, 'time is up', this.competitors[0].color);
      } else {
        const w = this.leader();
        this.finish(w, `evolved to ${OBJECTS[this.sequence[this.stage[w.index]]].name}`);
      }
    }
  }

  private leader(): Competitor {
    return [...this.competitors].sort((a, b) => this.stage[b.index] - this.stage[a.index] || this.progress[b.index] - this.progress[a.index] || a.index - b.index)[0];
  }

  protected competitorValue(c: Competitor): string {
    const s = this.stage[c.index] ?? 0;
    return `${OBJECTS[this.sequence[s]].name} ${s + 1}/${this.sequence.length}`;
  }

  protected counter() {
    return { label: 'Evolutions', value: this.evolutions };
  }

  hud(): HudData | null {
    const h = super.hud() ?? {};
    const names: Record<ShapeEvolutionParams['trigger'], string> = {
      wall: 'wall hits',
      collision: 'collisions',
      gate: 'gates',
      zone: 'zone time',
      collect: 'orbs',
      rotation: 'spins',
      speed: 'boosts',
    };
    h.status = `Evolve by ${names[this.p.trigger]}`;
    return h;
  }

  protected drawEnvironment(ctx: CanvasRenderingContext2D, _assets: RenderAssets): void {
    const a = this.appearance;
    const glow = a.glow ? a.glowStrength : 0;
    const t = this.time;
    for (const s of this.sensors) {
      if (s.kind === 'zone') drawZone(ctx, s, this.gateColor, 'plain', t);
      else if (s.kind === 'boost') drawZone(ctx, s, '#4cc9f0', 'boost', t, t * 2);
      else if (s.kind === 'gate') {
        const path = () => {
          ctx.beginPath();
          ctx.moveTo((s.wv[0] + s.wv[6]) / 2, (s.wv[1] + s.wv[7]) / 2);
          ctx.lineTo((s.wv[2] + s.wv[4]) / 2, (s.wv[3] + s.wv[5]) / 2);
        };
        ctx.save();
        ctx.setLineDash([18, 14]);
        ctx.globalAlpha = 0.5 + 0.5 * Math.max(0, s.flash);
        glowStroke(ctx, this.gateColor, 5, glow, path);
        ctx.restore();
      } else if (s.kind === 'orb') {
        const pulse = 1 + 0.15 * Math.sin(t * 6 + s.id);
        ctx.fillStyle = this.gateColor;
        ctx.beginPath();
        ctx.arc(s.x, s.y, 12 * pulse, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
    this.arena.draw(ctx, (path, w) => glowStroke(ctx, a.boundaryColor, w, glow, path));
    this.drawFixedBodies(ctx, (b) => !this.arena.isArenaBody(b) || this.arena.shape === 'circle');
  }
}
