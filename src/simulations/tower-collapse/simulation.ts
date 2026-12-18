import { RigidSimulation, type Competitor } from '../../engine/core/rigidSimulation';
import type { Manifold } from '../../engine/rigid/collide';
import type { Body } from '../../engine/rigid/body';
import { box, type Shape } from '../../engine/rigid/shapes';
import { RigidWorld } from '../../engine/rigid/world';
import { splitObject } from '../../engine/mechanics/mechanics';
import { drawObjects } from '../../engine/objects/draw';
import type { TowerCollapseParams } from '../../types/settings';
import type { HudData, RenderAssets, SimConfig } from '../../types/simulation';
import { MATERIAL } from '../../types/simulation';
import { mixHex, rgba } from '../../utils/color';

type Material = Exclude<TowerCollapseParams['material'], 'mixed'>;
type Structure = Exclude<TowerCollapseParams['structure'], 'mixed'>;

interface MaterialDef {
  density: number;
  friction: number;
  restitution: number;
  color: string;
  /** impact speed (px/s) that shatters a block; Infinity = unbreakable */
  breakAt: number;
  sound: number;
}

export const MATERIALS: Record<Material, MaterialDef> = {
  wood: { density: 0.8, friction: 0.65, restitution: 0.08, color: '#c8894a', breakAt: Infinity, sound: MATERIAL.wood },
  stone: { density: 2.0, friction: 0.75, restitution: 0.04, color: '#8d939c', breakAt: Infinity, sound: MATERIAL.metal },
  glass: { density: 1.0, friction: 0.35, restitution: 0.1, color: '#8fe3ff', breakAt: 340, sound: MATERIAL.glass },
  ice: { density: 0.9, friction: 0.08, restitution: 0.05, color: '#d4f3ff', breakAt: 480, sound: MATERIAL.crystal },
};
const MAT_IDS: Material[] = ['wood', 'stone', 'glass', 'ice'];

interface Tower {
  comp: Competitor;
  blocks: Body[];
  material: Material;
  structure: Structure;
  x: number;
  down: boolean;
}

/**
 * Tower Collapse: block towers of different structures and materials face waves of projectiles
 * (cannon balls, meteors, a heavy roller or an earthquake). Glass and ice shatter on hard impacts.
 * Towers that lose 70% of their blocks are out; the last tower standing wins.
 */
export class TowerCollapseSimulation extends RigidSimulation<'tower-collapse'> {
  readonly template = 'tower-collapse' as const;
  towers: Tower[] = [];
  ground!: Body;
  groundY = 0;
  fallen = 0;
  wave = 0;
  private waveTimes: number[] = [];
  private volley = 0;
  private shots = 0;
  private nextShot = 0;
  private fireUntil = 0;
  private crownAt = Infinity;
  /** physical but inactive pieces (intact tower blocks, settled debris) */
  scenery: Body[] = [];
  private quakeUntil = -1;
  private quakeAmp = 0;
  private slowWave = -1;
  private pendingBreaks: Array<{ b: Body; x: number; y: number; nx: number; ny: number }> = [];
  private unit = 40;
  /** blocks per tower (keeps big scenes fast) */
  private budget = 40;

  constructor(config: SimConfig<'tower-collapse'>) {
    super(config);
    this.init();
  }

  get p(): TowerCollapseParams {
    return this.params;
  }

  protected setup(): void {
    const p = this.p;
    this.world.gravityY = p.gravity;
    const W = this.width;
    const H = this.height;
    this.groundY = H * (H > W ? 0.86 : 0.9);
    this.ground = this.addKinematic(box(W * 3, 80), W / 2, this.groundY + 40, { kind: 'ground', friction: 0.9, restitution: 0.05, color: this.appearance.boundaryColor });
    this.addAnimator((t, h) => {
      let x = W / 2;
      if (t < this.quakeUntil) {
        const env = Math.min(1, (this.quakeUntil - t) / 0.6);
        x += Math.sin(t * Math.PI * 2 * 1.8) * this.quakeAmp * env;
      }
      RigidWorld.drive(this.ground, x, this.groundY + 40, 0, h);
    });
    const n = Math.max(1, Math.min(4, Math.floor(p.towerCount)));
    const comps = this.makeCompetitors(n);
    const slot = (W * 0.9) / n;
    this.unit = Math.max(26, Math.min(58, slot / 5.2, H * 0.045));
    this.budget = Math.floor(110 / n);
    for (const c of comps) {
      const x = W * 0.05 + slot * (c.index + 0.5);
      const material = p.material === 'mixed' ? MAT_IDS[(c.index + Math.floor(this.rng.next() * 4)) % 4] : p.material;
      const structure: Structure = p.structure === 'mixed' ? this.rng.pick(['pyramid', 'column', 'castle', 'wall'] as const) : p.structure;
      const t: Tower = { comp: c, blocks: [], material, structure, x, down: false };
      this.towers.push(t);
      this.build(t, slot);
      c.progress = 1;
    }
    const waves = Math.max(1, Math.min(6, Math.floor(p.waves)));
    // waves spread over ~80% of the video; the barrage keeps going between waves
    const gap = Math.max(2, (this.deadline * 0.8 - 2) / waves);
    for (let i = 0; i < waves; i++) this.waveTimes.push(2 + i * gap);
    this.fireUntil = this.deadline - 2.5;
    this.status = `Wave 0/${waves}`;
  }

  // ---- building ---------------------------------------------------------------------------------------------
  private block(t: Tower, shape: Shape, x: number, y: number, kind = 'square'): void {
    const m = MATERIALS[t.material];
    const b = this.spawnObject(kind as 'square', 0, x, y, {
      shape,
      force: true,
      density: m.density,
      friction: m.friction,
      restitution: m.restitution,
      color: mixHex(m.color, t.comp.color, 0.3 + this.colorRng.range(-0.06, 0.06)),
      team: t.comp.index,
      linearDamping: 0.02,
    });
    if (!b) return;
    b.data = { x0: x, y0: y, mat: MAT_IDS.indexOf(t.material), h: Math.max(b.maxY - b.minY, b.maxX - b.minX) };
    b.tag = MAT_IDS.indexOf(t.material);
    t.blocks.push(b);
    this.objs.pop();
    this.settle(b);
  }

  private build(t: Tower, slot: number): void {
    const u = this.unit;
    const g = this.groundY;
    const x = t.x;
    switch (t.structure) {
      case 'pyramid': {
        let rows = Math.max(3, Math.min(Math.floor((slot * 0.85) / u), 4 + Math.floor(this.rng.next() * 4)));
        while (rows > 3 && (rows * (rows + 1)) / 2 > this.budget) rows--;
        for (let r = 0; r < rows; r++) {
          const cnt = rows - r;
          for (let i = 0; i < cnt; i++) this.block(t, box(u, u), x + (i - (cnt - 1) / 2) * (u + 0.5), g - u / 2 - r * u);
        }
        break;
      }
      case 'column': {
        const k = Math.min(this.budget - 1, 7 + Math.floor(this.rng.next() * 5));
        const bw = u * 1.4;
        const bh = u * 0.75;
        for (let i = 0; i < k; i++) this.block(t, box(bw, bh), x, g - bh / 2 - i * bh);
        this.block(t, box(bh, bh), x, g - k * bh - bh / 2);
        break;
      }
      case 'castle': {
        const levels = 3 + Math.floor(this.rng.next() * 2);
        const ph = u * 1.5;
        const pw = u * 0.4;
        const plank = u * 0.32;
        const span = u * 2.3;
        let y = g;
        for (let l = 0; l < levels; l++) {
          const w = span * (1 - l * 0.12);
          this.block(t, box(pw, ph), x - w / 2 + pw / 2, y - ph / 2);
          this.block(t, box(pw, ph), x + w / 2 - pw / 2, y - ph / 2);
          y -= ph;
          this.block(t, box(w + u * 0.3, plank), x, y - plank / 2);
          y -= plank;
        }
        this.block(t, box(u * 0.8, u * 0.8), x, y - u * 0.4);
        break;
      }
      case 'wall': {
        const cols = Math.max(2, Math.min(4, Math.floor((slot * 0.8) / (u * 1.2))));
        const rows = Math.max(4, Math.min(5 + Math.floor(this.rng.next() * 3), Math.floor(this.budget / (cols + 0.5))));
        const bw = u * 1.2;
        const bh = u * 0.6;
        const width = cols * bw;
        for (let r = 0; r < rows; r++) {
          const y = g - bh / 2 - r * bh;
          if (r % 2 === 0) {
            for (let i = 0; i < cols; i++) this.block(t, box(bw - 0.5, bh), x - width / 2 + bw / 2 + i * bw, y);
          } else {
            this.block(t, box(bw / 2 - 0.5, bh), x - width / 2 + bw / 4, y);
            for (let i = 0; i < cols - 1; i++) this.block(t, box(bw - 0.5, bh), x - width / 2 + bw + i * bw, y);
            this.block(t, box(bw / 2 - 0.5, bh), x + width / 2 - bw / 4, y);
          }
        }
        break;
      }
    }
  }

  // ---- active / settled pieces ------------------------------------------------------------------------------
  /**
   * Untouched and settled blocks are part of the scenery: they stay in the physics world but are not in
   * `objs` (the active objects), so the quality metrics only see what is actually in play.
   */
  private settle(b: Body): void {
    b.data = { ...(b.data ?? {}), restT: 0 };
    this.scenery.push(b);
  }

  private updateActivity(dt: number): void {
    // wake scenery that started moving
    let w = 0;
    for (const b of this.scenery) {
      if (!b.alive) continue;
      if (b.speed > 30 || Math.abs(b.w) > 0.6) {
        if (b.data) b.data.restT = 0;
        this.objs.push(b);
      } else this.scenery[w++] = b;
    }
    this.scenery.length = w;
    // settle active pieces that came to rest
    let k = 0;
    for (const b of this.objs) {
      if (b.alive && b.speed < 10 && Math.abs(b.w) < 0.25) {
        const d = b.data ?? (b.data = {});
        d.restT = Number(d.restT ?? 0) + dt;
        if (Number(d.restT) > 0.8) {
          this.scenery.push(b);
          continue;
        }
      } else if (b.data) b.data.restT = 0;
      this.objs[k++] = b;
    }
    this.objs.length = k;
    // keep the number of resting cannon balls bounded
    let balls = 0;
    for (let i = this.scenery.length - 1; i >= 0; i--) {
      const b = this.scenery[i];
      if (b.data?.projectile && ++balls > 14) this.world.remove(b);
    }
    for (const b of this.scenery) if (b.flash > 0) b.flash = Math.max(0, b.flash - dt * 4);
  }

  // ---- attack -----------------------------------------------------------------------------------------------
  private startWave(): void {
    const p = this.p;
    this.wave++;
    this.status = `Wave ${this.wave}/${this.waveTimes.length}`;
    this.showBanner(`WAVE ${this.wave}`, '', '#ffffff', 1);
    this.emit('checkpoint', 0.8, this.wave);
    if (p.projectile === 'quake') {
      // peak acceleration A·ω² ≈ 0.4 g in wave 1, growing every wave
      this.quakeAmp = this.unit * (0.06 + 0.045 * (this.wave - 1));
      this.quakeUntil = this.physTime + 2.6;
      this.emit('chain', 0.7, this.wave);
    } else if (p.projectile !== 'roller') {
      this.volley = 2;
    }
    this.nextShot = this.time + 0.25;
  }

  private standingTowers(): Tower[] {
    return this.towers.filter((t) => !t.down);
  }

  /** seconds between shots in the current wave (the barrage tightens wave by wave) */
  private shotInterval(): number {
    const base = { cannon: 1.25, meteor: 0.8, roller: 2.6, quake: 1.1 }[this.p.projectile];
    return base * (1 - 0.07 * (this.wave - 1));
  }

  /** attack strength ramps up so the towers fall over the whole video, not in the first seconds */
  private strength(): number {
    return 0.55 + 0.5 * (this.wave / this.waveTimes.length);
  }

  private pickTarget(): Tower {
    const standing = this.standingTowers();
    const list = standing.length ? standing : this.towers;
    // mostly focus on the strongest tower (keeps the race close), sometimes a random one
    if (this.rng.next() < 0.35) return this.rng.pick(list);
    return [...list].sort((a, b) => b.comp.progress - a.comp.progress || a.comp.index - b.comp.index)[0];
  }

  private fire(): void {
    const p = this.p;
    const W = this.width;
    const tower = this.pickTarget();
    const top = this.towerTop(tower);
    const u = this.unit;
    const kind = p.objectType;
    const s = this.strength();
    if (p.projectile === 'cannon') {
      const fromLeft = this.rng.next() < 0.5;
      const sx = fromLeft ? -40 : W + 40;
      const sy = this.groundY - this.rng.range(0.2, 0.5) * Math.max(u * 3, this.groundY - top);
      const tx = tower.x + this.rng.range(-u, u);
      const ty = this.rng.range(top, this.groundY - u * 0.5);
      const T = this.rng.range(0.75, 1.15) / Math.sqrt(s);
      const vx = (tx - sx) / T;
      const vy = (ty - sy - 0.5 * p.gravity * T * T) / T;
      this.projectile(kind, u * (0.3 + 0.12 * s), sx, sy, vx, vy, 6);
      this.emit('press', 0.9, this.wave);
    } else if (p.projectile === 'meteor' || p.projectile === 'quake') {
      const x = tower.x + this.rng.range(-u * 1.6, u * 1.6);
      const r = u * this.rng.range(0.25, 0.4) * (p.projectile === 'quake' ? 0.8 : 1) * (0.7 + 0.3 * s);
      this.projectile(kind, r, x, -60, this.rng.range(-140, 140), 700 * s, 5);
    } else {
      const fromLeft = this.shots % 2 === 0;
      const r = u * (0.6 + 0.25 * s);
      this.projectile(kind, r, fromLeft ? -r : W + r, this.groundY - r - 2, (fromLeft ? 1 : -1) * 520 * s, 0, 6, fromLeft ? 8 : -8);
      this.emit('press', 0.9, this.wave);
    }
    this.shots++;
  }

  private projectile(kind: TowerCollapseParams['objectType'], r: number, x: number, y: number, vx: number, vy: number, density: number, w = 0): void {
    const b = this.spawnObject(kind, r, x, y, { vx, vy, w, density, force: true, color: '#2b2d42', restitution: 0.2, friction: 0.5 });
    if (b) b.data = { projectile: 1, restT: 0 };
  }

  private towerTop(t: Tower): number {
    let top = this.groundY;
    for (const b of t.blocks) if (b.alive && b.minY < top) top = b.minY;
    return top;
  }

  // ---- events ------------------------------------------------------------------------------------------------
  protected onContact(m: Manifold): void {
    // stacks settle with small impacts; shattering only starts with the attack
    if (m.impact < 200 || this.wave === 0) return;
    for (const b of [m.a, m.b]) {
      if (b.type !== 'dynamic' || !b.data || b.data.projectile || b.data.queued || b.cooldown > 0) continue;
      const mat = MATERIALS[MAT_IDS[b.tag] ?? 'wood'];
      if (m.impact >= mat.breakAt && b.level === 0 && b.shape.kind === 'poly' && this.pendingBreaks.length < 8 && this.objs.length < 170) {
        b.data.queued = 1;
        const ang = this.rng.angle();
        this.pendingBreaks.push({ b, x: b.x, y: b.y, nx: Math.cos(ang), ny: Math.sin(ang) });
      }
    }
    if (m.impact > 650 && this.p.slowMotion && this.slowWave !== this.wave && this.wave > 0) {
      const other = m.a.data?.projectile ? m.b : m.b.data?.projectile ? m.a : null;
      if (other && other.team >= 0) {
        this.slowWave = this.wave;
        this.slowMotion(1.1, 0.28);
      }
    }
  }

  protected beforeStep(): void {
    if (this.finished) return;
    if (this.wave < this.waveTimes.length && this.time >= this.waveTimes[this.wave]) this.startWave();
    if (this.wave > 0 && this.time < this.fireUntil && this.time >= this.nextShot) {
      if (this.volley > 0) {
        this.volley--;
        this.nextShot = this.time + this.rng.range(0.3, 0.5);
      } else this.nextShot = this.time + this.shotInterval() * this.rng.range(0.8, 1.2);
      this.fire();
    }
  }

  protected afterStep(dt: number): void {
    // shatter queued glass / ice blocks
    if (this.pendingBreaks.length) {
      const list = this.pendingBreaks;
      this.pendingBreaks = [];
      for (const q of list) {
        if (!q.b.alive) continue;
        const wasOriginal = q.b.level === 0;
        if (!this.objs.includes(q.b)) this.objs.push(q.b);
        const parts = splitObject(this, q.b, q.b.x, q.b.y, q.nx, q.ny, 'halves', this.unit * 0.28, this.palette, this.rng, 0.25);
        if (parts.length) {
          for (const s of parts) {
            s.tag = q.b.tag;
            s.data = { shard: 1, mat: q.b.tag, restT: 0 };
          }
          if (wasOriginal) q.b.data = { ...(q.b.data ?? {}), broken: 1 };
          this.burst(q.x, q.y, q.b.color, 10, 340, 3);
          this.emit('break', 0.8, this.stepIndex, MATERIALS[MAT_IDS[q.b.tag] ?? 'glass'].sound);
        }
      }
    }
    // remove what fell off the world
    for (const b of this.objs) {
      if (b.y > this.height + 300 || b.x < -500 || b.x > this.width + 500) this.removeObject(b);
    }
    this.updateActivity(dt);
    if (this.stepIndex % 12 === 0) this.count();
    if (this.finished) return;
    const standing = this.standingTowers();
    if (standing.length === 0) {
      // everything is down: let the debris fly a little, but never end in the first third of the video
      if (this.crownAt === Infinity) this.crownAt = Math.max(this.time + 1.5, this.duration * 0.35);
    } else if (this.towers.length > 1 && standing.length === 1 && this.time >= this.fireUntil + 1) this.crownAt = Math.min(this.crownAt, this.time);
    if (this.time >= Math.min(this.crownAt, this.deadline)) this.crown();
  }

  private knocked(b: Body): boolean {
    if (!b.alive || b.data?.broken) return true;
    const d = b.data!;
    const h = Number(d.h);
    const dx = b.x - Number(d.x0);
    const dy = b.y - Number(d.y0);
    return dx * dx + dy * dy > h * h * 1.1 || Math.abs(Math.sin(b.angle)) > 0.5;
  }

  private count(): void {
    let fallen = 0;
    for (const t of this.towers) {
      let k = 0;
      for (const b of t.blocks) if (this.knocked(b)) k++;
      fallen += k;
      const standing = t.blocks.length ? 1 - k / t.blocks.length : 0;
      t.comp.progress = standing;
      t.comp.score = Math.round(standing * 100);
      if (!t.down && standing < 0.3 && !this.finished) {
        t.down = true;
        this.burst(t.x, this.groundY - this.unit * 2, t.comp.color, 30, 520, 6);
        this.emit('chain', 0.9, t.comp.index);
        if (this.towers.length > 1) this.eliminate(t.comp);
        else this.showBanner('TIMBER!', '', t.comp.color, 1.2);
      }
    }
    this.fallen = fallen;
  }

  private crown(): void {
    this.count();
    const total = this.towers.reduce((s, t) => s + t.blocks.length, 0);
    const pct = Math.round((this.fallen / Math.max(1, total)) * 100);
    if (this.towers.length === 1) {
      const t = this.towers[0];
      if (t.down) this.finish('COLLAPSE!', `${pct}% knocked down`, t.comp.color);
      else this.finish('THE TOWER STANDS!', `${t.comp.score}% still standing`, t.comp.color);
      return;
    }
    const standing = this.standingTowers();
    let winner: Competitor;
    if (standing.length) winner = [...standing].sort((a, b) => b.comp.progress - a.comp.progress || a.comp.index - b.comp.index)[0].comp;
    else winner = [...this.towers].sort((a, b) => b.comp.outTime - a.comp.outTime || b.comp.progress - a.comp.progress || a.comp.index - b.comp.index)[0].comp;
    this.finish(winner, standing.length ? `${winner.score}% still standing` : 'fell last');
  }

  protected competitorValue(c: Competitor): string {
    return `${c.score}%`;
  }

  protected counter() {
    return { label: 'Knocked down', value: this.fallen };
  }

  hud(): HudData | null {
    const h = super.hud() ?? {};
    if (this.towers.length === 1) {
      const c = this.towers[0].comp;
      h.bar = [
        { color: c.color, fraction: c.progress },
        { color: '#3d4452', fraction: 1 - c.progress },
      ];
    }
    return h;
  }

  protected drawEnvironment(ctx: CanvasRenderingContext2D, assets: RenderAssets): void {
    const glow = this.appearance.glow ? this.appearance.glowStrength : 0;
    // ground slab
    ctx.fillStyle = rgba(this.appearance.boundaryColor, 0.18);
    ctx.fillRect(this.ground.minX, this.ground.minY, this.ground.maxX - this.ground.minX, this.height - this.ground.minY + 400);
    this.drawFixed(ctx, this.ground, glow);
    // tower bases
    for (const t of this.towers) {
      ctx.fillStyle = rgba(t.comp.color, t.down ? 0.15 : 0.45);
      ctx.fillRect(t.x - this.unit * 2, this.ground.minY + 6, this.unit * 4, 10);
    }
    // quake shake lines
    if (this.physTime < this.quakeUntil) {
      ctx.strokeStyle = rgba('#ffffff', 0.35);
      ctx.lineWidth = 3;
      for (let i = 0; i < 6; i++) {
        const x = ((i + 0.5) / 6) * this.width;
        ctx.beginPath();
        ctx.moveTo(x - 20, this.groundY + 20);
        ctx.lineTo(x, this.groundY + 34);
        ctx.lineTo(x + 20, this.groundY + 20);
        ctx.stroke();
      }
    }
    drawObjects(ctx, this.scenery, this.appearance, assets);
  }
}
