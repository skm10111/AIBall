import { RigidSimulation, type Competitor } from '../../engine/core/rigidSimulation';
import type { Body } from '../../engine/rigid/body';
import { box } from '../../engine/rigid/shapes';
import type { BlackHoleParams } from '../../types/settings';
import type { RenderAssets, SimConfig } from '../../types/simulation';
import { mixHex, rgba } from '../../utils/color';

interface Hole {
  comp: Competitor;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  /** absorbed mass */
  mass: number;
  /** motion parameters */
  ax: number;
  ay: number;
  phase: number;
  speed: number;
  alive: boolean;
  spin: number;
}

const BASE_R = 24;

/**
 * Black Hole Collector: one to four black holes pull a stream of objects in. Each absorbed object adds
 * mass (and, with growth, size). With mutual gravity the holes drift together and the bigger one
 * swallows the smaller. Most mass when the stream is gone (or at the deadline) wins.
 */
export class BlackHoleSimulation extends RigidSimulation<'black-hole'> {
  readonly template = 'black-hole' as const;
  holes: Hole[] = [];
  absorbed = 0;
  toSpawn = 0;
  spawnTimer = 0;
  spawnInterval = 0.05;
  /** burst stream: three waves at 0%, 30% and 60% of the deadline */
  private waveSize = 0;
  private waves = 0;
  private lastSwallow = -1e9;
  private cx = 0;
  private cy = 0;
  private wallInset = 0;

  constructor(config: SimConfig<'black-hole'>) {
    super(config);
    this.init();
  }

  get p(): BlackHoleParams {
    return this.params;
  }

  protected setup(): void {
    const p = this.p;
    this.world.gravityX = 0;
    this.world.gravityY = p.stream === 'rain' ? Math.max(0, p.gravity) : 0;
    this.cx = this.width / 2;
    this.cy = this.height / 2;
    // screen boundary so nothing leaves the frame
    const t = 60;
    this.wallInset = 18;
    const W = this.width;
    const H = this.height;
    const wallOpts = { kind: 'screen', restitution: 0.6, friction: 0.1 };
    this.addFixed(box(W + 2 * t, t), W / 2, -t / 2 + this.wallInset, wallOpts);
    this.addFixed(box(W + 2 * t, t), W / 2, H + t / 2 - this.wallInset, wallOpts);
    this.addFixed(box(t, H + 2 * t), -t / 2 + this.wallInset, H / 2, wallOpts);
    this.addFixed(box(t, H + 2 * t), W + t / 2 - this.wallInset, H / 2, wallOpts);

    const n = Math.max(1, Math.min(4, Math.floor(p.collectors)));
    const comps = this.makeCompetitors(n);
    const span = Math.min(W, H);
    for (const c of comps) {
      let x = this.cx;
      let y = this.cy;
      if (n > 1) {
        const a = (c.index / n) * Math.PI * 2 + (n === 2 ? 0 : -Math.PI / 2);
        const d = span * 0.27;
        x = this.cx + Math.cos(a) * d;
        y = this.cy + Math.sin(a) * d * (H > W ? 1.5 : 1);
      }
      this.holes.push({
        comp: c,
        x,
        y,
        vx: 0,
        vy: 0,
        r: BASE_R,
        mass: 0,
        ax: x,
        ay: y,
        phase: this.rng.angle(),
        speed: this.rng.range(0.25, 0.5),
        alive: true,
        spin: this.rng.pick([-1, 1]),
      });
    }
    this.toSpawn = Math.max(1, Math.min(this.maxObjects, Math.floor(p.initialBalls)));
    // the whole stream is released within ~65% of the video so the last objects fall in before the end
    this.spawnInterval = Math.max(0.01, (this.deadline * 0.65) / this.toSpawn);
    this.waveSize = Math.ceil(this.toSpawn / 3);
    if (p.stream === 'burst') this.spawnWave();
  }

  private spawnWave(): void {
    this.waves++;
    for (let i = 0; i < this.waveSize && this.toSpawn > 0; i++) this.spawnStream();
    if (this.waves > 1) this.showBanner(`Wave ${this.waves}`, '', '#ffffff', 1.2);
  }

  private spawnStream(): void {
    const p = this.p;
    if (this.toSpawn <= 0) return;
    const W = this.width;
    const H = this.height;
    const m = this.wallInset + p.ballRadius * 1.5 + 4;
    let x = 0;
    let y = 0;
    let vx = 0;
    let vy = 0;
    const sp = p.ballSpeed;
    switch (p.stream) {
      case 'ring': {
        const a = this.rng.angle();
        const R = Math.min(W, H) * 0.47;
        x = this.cx + Math.cos(a) * R;
        y = this.cy + Math.sin(a) * R * (H / W > 1.3 ? 1.6 : 1);
        // tangential launch → spiralling orbits
        vx = -Math.sin(a) * sp;
        vy = Math.cos(a) * sp;
        break;
      }
      case 'edges': {
        const side = this.rng.int(0, 3);
        if (side === 0) [x, y, vx, vy] = [this.rng.range(m, W - m), m, this.rng.range(-0.5, 0.5) * sp, sp * 0.5];
        else if (side === 1) [x, y, vx, vy] = [this.rng.range(m, W - m), H - m, this.rng.range(-0.5, 0.5) * sp, -sp * 0.5];
        else if (side === 2) [x, y, vx, vy] = [m, this.rng.range(m, H - m), sp * 0.5, this.rng.range(-0.5, 0.5) * sp];
        else [x, y, vx, vy] = [W - m, this.rng.range(m, H - m), -sp * 0.5, this.rng.range(-0.5, 0.5) * sp];
        break;
      }
      case 'burst': {
        const a = this.rng.angle();
        const d = Math.sqrt(this.rng.next()) * Math.min(W, H) * 0.45;
        x = this.cx + Math.cos(a) * d;
        y = this.cy + Math.sin(a) * d * (H / W > 1.3 ? 1.7 : 1);
        vx = -Math.sin(a) * sp * 0.6;
        vy = Math.cos(a) * sp * 0.6;
        break;
      }
      case 'rain':
        x = this.rng.range(m, W - m);
        y = m;
        vx = this.rng.range(-0.3, 0.3) * sp;
        vy = sp * 0.3;
        break;
    }
    x = Math.max(m, Math.min(W - m, x));
    y = Math.max(m, Math.min(H - m, y));
    if (this.holes.some((h) => h.alive && Math.hypot(h.x - x, h.y - y) < h.r * 3)) {
      // never spawn right on top of a hole
      x = W - x;
    }
    const r = p.ballRadius * this.rng.range(0.6, 1.3);
    const b = this.spawnObject(p.objectType, r, x, y, { vx, vy, linearDamping: 0.12, force: true });
    if (!b) return;
    if (!p.ballCollisions) b.mask = 0xffff & ~2;
    b.category = 2;
    b.data = { m: Math.round(((r * r) / (p.ballRadius * p.ballRadius)) * 10) / 10 };
    this.toSpawn--;
  }

  protected beforeStep(dt: number): void {
    const p = this.p;
    if (p.stream === 'burst' && this.toSpawn > 0 && this.time >= this.deadline * 0.3 * this.waves) this.spawnWave();
    if (this.toSpawn > 0 && p.stream !== 'burst') {
      this.spawnTimer += dt;
      let guard = 0;
      while (this.spawnTimer >= this.spawnInterval && this.toSpawn > 0 && guard++ < 8) {
        this.spawnTimer -= this.spawnInterval;
        if (this.objs.length >= this.maxObjects) break;
        this.spawnStream();
      }
    }
    this.moveHoles(dt);
    // attraction: softened 1/d falloff (bounded orbits) towards each live hole, stronger as it gains mass
    const G = p.attraction;
    for (const b of this.objs) {
      for (const h of this.holes) {
        if (!h.alive) continue;
        const dx = h.x - b.x;
        const dy = h.y - b.y;
        const d2 = dx * dx + dy * dy;
        const soft = h.r * 2.2;
        const k = (G * 1.6e5 * (1 + Math.min(2, h.mass * 0.01)) * b.mass) / Math.sqrt(d2 + soft * soft);
        const d = Math.sqrt(d2) || 1;
        b.fx += (dx / d) * k;
        b.fy += (dy / d) * k;
        // accretion drag near the hole lets orbits decay into the horizon
        if (d < h.r * 6) {
          const tangential = 0.6 * b.mass;
          b.fx -= b.vx * tangential;
          b.fy -= b.vy * tangential;
        }
      }
    }
  }

  private moveHoles(dt: number): void {
    const p = this.p;
    const t = this.time;
    const W = this.width;
    const H = this.height;
    const live = this.holes.filter((h) => h.alive);
    for (const h of live) {
      let tx = h.ax;
      let ty = h.ay;
      if (p.collectorMotion === 'orbit') {
        const a = Math.atan2(h.ay - this.cy, h.ax - this.cx) + t * h.speed * h.spin;
        const d = live.length === 1 ? Math.min(W, H) * 0.18 : Math.hypot(h.ax - this.cx, h.ay - this.cy);
        tx = this.cx + Math.cos(a) * d;
        ty = this.cy + Math.sin(a) * d;
      } else if (p.collectorMotion === 'wander') {
        tx = h.ax + Math.sin(t * h.speed * 1.3 + h.phase) * W * 0.16;
        ty = h.ay + Math.sin(t * h.speed * 0.9 + h.phase * 2) * H * 0.1;
      }
      // spring towards the scripted path
      // with mutual gravity the holes are released from their paths only after 30% of the video
      const kSpring = p.mutualGravity ? Math.max(0.4, 6 - Math.max(0, t - this.deadline * 0.3) * 0.35) : 6;
      h.vx += ((tx - h.x) * kSpring - h.vx * 2.2) * dt;
      h.vy += ((ty - h.y) * kSpring - h.vy * 2.2) * dt;
      if (p.mutualGravity) {
        for (const o of live) {
          if (o === h) continue;
          const dx = o.x - h.x;
          const dy = o.y - h.y;
          const d = Math.hypot(dx, dy) || 1;
          const f = (p.attraction * 4e4 * (1 + Math.min(3, o.mass * 0.03))) / Math.max(d, 80);
          h.vx += (dx / d) * f * dt;
          h.vy += (dy / d) * f * dt;
        }
      }
      h.x += h.vx * dt;
      h.y += h.vy * dt;
      const m = this.wallInset + h.r;
      h.x = Math.max(m, Math.min(W - m, h.x));
      h.y = Math.max(m, Math.min(H - m, h.y));
    }
  }

  protected afterStep(): void {
    const p = this.p;
    if (this.stepIndex === 72) {
      // start signal
      this.showBanner('GO!', '', '#ffffff', 0.9);
      this.emit('checkpoint', 0.9, 0);
    }
    // absorption
    for (const b of this.objs) {
      if (!b.alive) continue;
      for (const h of this.holes) {
        if (!h.alive) continue;
        const d = Math.hypot(h.x - b.x, h.y - b.y);
        if (d < h.r * 0.9 + b.radius * 0.3) {
          this.absorb(h, b);
          break;
        }
      }
    }
    // hole swallowing hole
    // pacing: swallowing starts at 40% of the video, at most one swallow per 12% of it
    if (p.mutualGravity && !this.finished && this.time >= Math.max(this.deadline * 0.4, this.lastSwallow + this.deadline * 0.12)) {
      for (const a of this.holes) {
        if (!a.alive) continue;
        for (const b of this.holes) {
          if (b === a || !b.alive || !a.alive || a.mass < b.mass * 1.15 + 1 || this.lastSwallow === this.time) continue;
          if (Math.hypot(a.x - b.x, a.y - b.y) < a.r + b.r * 0.2) {
            b.alive = false;
            this.lastSwallow = this.time;
            a.mass += b.mass;
            a.comp.score = a.mass;
            this.grow(a);
            this.eliminate(b.comp, b.x, b.y);
            this.showBanner(`${a.comp.name} swallowed ${b.comp.name}!`, '', a.comp.color, 1.6);
            this.emit('chain', 1, a.comp.index);
          }
        }
      }
    }
    if (this.finished) return;
    const live = this.holes.filter((h) => h.alive);
    const streamDone = this.toSpawn === 0 && this.objs.length === 0;
    if (live.length === 1 && this.holes.length > 1) {
      this.finish(live[0].comp, `swallowed every rival (${this.fmt(live[0].mass)} mass)`);
    } else if (streamDone || this.time >= this.deadline) {
      const best = [...live].sort((a, b) => b.mass - a.mass || a.comp.index - b.comp.index)[0] ?? this.holes[0];
      this.finish(best.comp, this.holes.length === 1 ? `absorbed ${this.absorbed} objects` : `${this.fmt(best.mass)} mass absorbed`);
    }
    if (this.stepIndex % 24 === 0) {
      const left = this.toSpawn + this.objs.length;
      this.status = left > 0 ? `${left} objects left` : '';
    }
  }

  private absorb(h: Hole, b: Body): void {
    const m = Number(b.data?.m ?? 1);
    this.removeObject(b);
    h.mass += m;
    h.comp.score = h.mass;
    this.absorbed++;
    this.grow(h);
    this.burst(h.x, h.y, b.color, 6, 160, 3);
    this.emit('merge', 0.45 + Math.min(0.5, m * 0.2), h.comp.index * 5 + (this.absorbed % 5));
    if (this.absorbed % 25 === 0) this.emit('score', 0.8, h.comp.index);
  }

  private grow(h: Hole): void {
    if (!this.p.growth) return;
    const maxR = Math.min(this.width, this.height) * 0.16;
    h.r = Math.min(maxR, BASE_R * Math.sqrt(1 + h.mass / 8));
  }

  private fmt(v: number): string {
    return String(Math.round(v));
  }

  protected competitorValue(c: Competitor): string {
    return this.fmt(c.score);
  }

  protected counter() {
    return { label: 'Absorbed', value: this.absorbed };
  }

  hud() {
    const h = super.hud() ?? {};
    if (this.holes.length > 1) {
      const total = this.holes.reduce((s, x) => s + x.mass, 0);
      if (total > 0) h.bar = this.holes.map((x) => ({ color: x.comp.color, fraction: x.mass / total }));
    }
    return h;
  }

  protected drawEnvironment(ctx: CanvasRenderingContext2D, assets: RenderAssets): void {
    void assets;
    const t = this.time;
    for (const h of this.holes) {
      if (!h.alive) continue;
      const c = h.comp.color;
      // accretion disc: rotating arcs
      for (let k = 0; k < 6; k++) {
        const rr = h.r * (1.25 + k * 0.32);
        ctx.strokeStyle = rgba(k % 2 ? mixHex(c, '#ffffff', 0.4) : c, 0.6 - k * 0.08);
        ctx.lineWidth = Math.max(2, h.r * 0.16 - k);
        const a0 = t * (2.4 - k * 0.25) * h.spin + k * 1.3;
        ctx.beginPath();
        ctx.arc(h.x, h.y, rr, a0, a0 + Math.PI * (0.9 + 0.15 * k));
        ctx.stroke();
      }
      const g = ctx.createRadialGradient(h.x, h.y, h.r * 0.4, h.x, h.y, h.r * 1.4);
      g.addColorStop(0, '#000000');
      g.addColorStop(0.7, '#000000');
      g.addColorStop(1, rgba(c, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(h.x, h.y, h.r * 1.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = rgba(c, 0.9);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(h.x, h.y, h.r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}
