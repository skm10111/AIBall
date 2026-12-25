import { RigidSimulation, type Competitor } from '../../engine/core/rigidSimulation';
import type { Body } from '../../engine/rigid/body';
import { box } from '../../engine/rigid/shapes';
import { drawPortal, gate, roundZone, spinner } from '../../engine/environments/obstacles';
import { teleport } from '../../engine/mechanics/mechanics';
import type { PortalMazeParams } from '../../types/settings';
import type { HudData, RenderAssets, SimConfig } from '../../types/simulation';
import { rgba } from '../../utils/color';

const RACER_CAT = 2;
const GO_TIME = 1;
const PORTAL_COLORS = ['#c77dff', '#4cc9f0', '#ff9f1c'];

interface Runner {
  body: Body;
  comp: Competitor;
  cell: number;
  prev: number;
  target: number;
  finished: boolean;
  /** the exit cell this racer is heading out of */
  exitCell: number;
  confusion: number;
  skill: number;
  stillFor: number;
  ghostUntil: number;
  bestDist: number;
}

/**
 * Portal Maze: racers navigate a generated maze (deterministic depth-first maze with extra loops) to the
 * exit. Navigation follows a portal-aware distance field with occasional wrong turns; optional portal
 * pairs, sliding doors, rotating turnstiles, collectible stars and checkpoints. Steering is either precise
 * ("flow") or a marble-like tilt. A pace governor keeps the finish inside the video.
 */
export class PortalMazeSimulation extends RigidSimulation<'portal-maze'> {
  readonly template = 'portal-maze' as const;
  cols = 6;
  rows = 8;
  cell = 100;
  mx0 = 0;
  my0 = 0;
  wallT = 10;
  /** wall flags: vWall[j * (cols + 1) + i] = wall left of cell (i, j); hWall[j * cols + i] = wall above (i, j) */
  vWall: boolean[] = [];
  hWall: boolean[] = [];
  start = 0;
  exit = 0;
  /** every exit cell (exit is the first) */
  exits: number[] = [];
  /** one-way portals: the arrival holes (no teleport back) */
  private portalOut = new Set<number>();
  dist: number[] = [];
  /** portal cell → paired cell */
  portalOf = new Map<number, number>();
  runners: Runner[] = [];
  finishedCount = 0;
  private portals: Body[] = [];
  private stars: Body[] = [];
  private checkpointCells: number[] = [];
  private checkpointHit = new Set<number>();
  private spinnerCells = new Set<number>();
  private startGate: Body | null = null;
  private started = false;
  private ballR = 12;
  private baseSpeed = 200;
  private targetTime = 30;

  constructor(config: SimConfig<'portal-maze'>) {
    super(config);
    this.init();
  }

  get p(): PortalMazeParams {
    return this.params;
  }

  // ---- maze ------------------------------------------------------------------------------------------------
  private idx(i: number, j: number): number {
    return j * this.cols + i;
  }

  private ci(c: number): [number, number] {
    return [c % this.cols, Math.floor(c / this.cols)];
  }

  centre(c: number): [number, number] {
    const [i, j] = this.ci(c);
    return [this.mx0 + (i + 0.5) * this.cell, this.my0 + (j + 0.5) * this.cell];
  }

  /** open neighbours of a cell */
  neighbours(c: number): number[] {
    const [i, j] = this.ci(c);
    const out: number[] = [];
    if (i > 0 && !this.vWall[j * (this.cols + 1) + i]) out.push(c - 1);
    if (i < this.cols - 1 && !this.vWall[j * (this.cols + 1) + i + 1]) out.push(c + 1);
    if (j > 0 && !this.hWall[j * this.cols + i]) out.push(c - this.cols);
    if (j < this.rows - 1 && !this.hWall[(j + 1) * this.cols + i]) out.push(c + this.cols);
    return out;
  }

  private land(c: number): number {
    return this.portalOf.get(c) ?? c;
  }

  private generate(): void {
    const { cols, rows } = this;
    this.vWall = new Array((cols + 1) * rows).fill(true);
    this.hWall = new Array(cols * (rows + 1)).fill(true);
    const seen = new Array(cols * rows).fill(false);
    const stack = [this.start];
    seen[this.start] = true;
    while (stack.length) {
      const c = stack[stack.length - 1];
      const [i, j] = this.ci(c);
      const opts: Array<[number, () => void]> = [];
      if (i > 0 && !seen[c - 1]) opts.push([c - 1, () => (this.vWall[j * (cols + 1) + i] = false)]);
      if (i < cols - 1 && !seen[c + 1]) opts.push([c + 1, () => (this.vWall[j * (cols + 1) + i + 1] = false)]);
      if (j > 0 && !seen[c - cols]) opts.push([c - cols, () => (this.hWall[j * cols + i] = false)]);
      if (j < rows - 1 && !seen[c + cols]) opts.push([c + cols, () => (this.hWall[(j + 1) * cols + i] = false)]);
      if (!opts.length) {
        stack.pop();
        continue;
      }
      const [n, open] = this.rng.pick(opts);
      open();
      seen[n] = true;
      stack.push(n);
    }
    // extra loops → alternative routes
    const loops = Math.floor(cols * rows * 0.09);
    for (let k = 0; k < loops; k++) {
      const i = this.rng.int(0, cols);
      const j = this.rng.int(0, rows);
      if (this.rng.next() < 0.5 && i > 0) this.vWall[j * (cols + 1) + i] = false;
      else if (j > 0) this.hWall[j * cols + i] = false;
    }
    // entrance (top) and exit (bottom) openings
    const [si] = this.ci(this.start);
    this.hWall[si] = false;
    for (const e of this.exits) this.hWall[rows * cols + this.ci(e)[0]] = false;
  }

  private computeDistances(): void {
    const n = this.cols * this.rows;
    const INF = 1e9;
    const d = new Array(n).fill(INF);
    for (const e of this.exits) d[e] = 0;
    for (let iter = 0; iter < n + 2; iter++) {
      let changed = false;
      for (let c = 0; c < n; c++) {
        if (d[c] === 0) continue;
        let best = d[c];
        for (const v of this.neighbours(c)) {
          const dv = d[this.land(v)] + 1;
          if (dv < best) best = dv;
        }
        if (best < d[c]) {
          d[c] = best;
          changed = true;
        }
      }
      if (!changed) break;
    }
    this.dist = d;
  }

  /** shortest route from the start (cells actually walked through) */
  private route(): number[] {
    const out: number[] = [this.start];
    let c = this.start;
    for (let k = 0; k < this.cols * this.rows && !this.exits.includes(c); k++) {
      let best = -1;
      let bd = Infinity;
      for (const v of this.neighbours(c)) {
        if (this.dist[this.land(v)] < bd) {
          bd = this.dist[this.land(v)];
          best = v;
        }
      }
      if (best < 0) break;
      out.push(best);
      c = this.land(best);
      if (c !== best) out.push(c);
    }
    return out;
  }

  protected setup(): void {
    const p = this.p;
    const W = this.width;
    const H = this.height;
    this.world.gravityY = 0;
    this.cols = Math.max(3, Math.min(14, Math.floor(p.cols)));
    this.rows = Math.max(3, Math.min(18, Math.floor(p.rows)));
    const areaTop = H * (H > W ? 0.22 : 0.2);
    const areaW = W * 0.9;
    const areaH = H * 0.95 - areaTop;
    this.cell = Math.min(areaW / this.cols, (areaH - 120) / (this.rows + 1.4));
    this.wallT = Math.max(6, Math.min(14, this.cell * 0.12));
    this.mx0 = (W - this.cols * this.cell) / 2;
    this.my0 = areaTop + this.cell * 1.3;
    this.ballR = Math.max(5, Math.min(p.ballRadius, this.cell * 0.22));
    this.start = this.idx(Math.floor(this.cols / 2), 0);
    let ei = this.rng.int(0, this.cols);
    if (this.cols > 3 && Math.abs(ei - Math.floor(this.cols / 2)) < 1) ei = (ei + Math.floor(this.cols / 2)) % this.cols;
    this.exit = this.idx(ei, this.rows - 1);
    this.exits = [this.exit];
    // a second exit on the far side: two ways out, two different routes
    if ((p.exits ?? 1) >= 2 && this.cols >= 4) {
      const e2 = this.idx(ei < this.cols / 2 ? this.cols - 1 - this.rng.int(0, 2) : this.rng.int(0, 2), this.rows - 1);
      if (e2 !== this.exit) this.exits.push(e2);
    }
    this.generate();
    // portals
    const used = new Set([this.start, ...this.exits, this.start + this.cols]);
    const free = () => {
      for (let k = 0; k < 200; k++) {
        const c = this.rng.int(0, this.cols * this.rows);
        if (!used.has(c)) {
          used.add(c);
          return c;
        }
      }
      return -1;
    };
    const pairs = Math.max(0, Math.min(3, Math.floor(p.portalPairs)));
    const placed: Array<[number, number]> = [];
    for (let k = 0, tries = 0; k < pairs && tries < 12; tries++) {
      const a = free();
      const b = free();
      if (a < 0 || b < 0) break;
      this.portalOf.set(a, b);
      if (!p.oneWayPortals) this.portalOf.set(b, a);
      this.computeDistances();
      // a portal on a choke point would cut part of the maze off from the exit: try another spot
      if (this.dist.some((d) => d >= 1e9)) {
        this.portalOf.delete(a);
        this.portalOf.delete(b);
        continue;
      }
      if (p.oneWayPortals) this.portalOut.add(b);
      placed.push([a, b]);
      k++;
    }
    for (const [k, [a, b]] of placed.entries()) {
      const [ax, ay] = this.centre(a);
      const [bx, by] = this.centre(b);
      const color = PORTAL_COLORS[k % PORTAL_COLORS.length];
      for (const [c, x, y] of [
        [a, ax, ay],
        [b, bx, by],
      ] as const) {
        const z = roundZone(this, 'portal', x, y, this.cell * 0.24);
        z.color = color;
        z.tag = c;
        this.portals.push(z);
      }
    }
    this.computeDistances();
    this.buildWalls();
    const path = this.route();
    // sliding doors and turnstiles along the main route
    if (p.movingWalls) {
      for (let k = 2; k < path.length - 2; k += Math.max(4, Math.floor(path.length / 3))) {
        const a = path[k];
        const b = path[k + 1];
        if (this.portalOf.has(a) || this.land(a) !== a || (Math.abs(a - b) !== 1 && Math.abs(a - b) !== this.cols)) continue;
        this.addDoor(a, b);
      }
    }
    if (p.rotatingGates) {
      for (let k = 3; k < path.length - 2; k += Math.max(5, Math.floor(path.length / 3))) {
        const c = path[k];
        if (this.portalOf.has(c) || this.portalOut.has(c) || this.exits.includes(c)) continue;
        // the blade always leaves room for a racer between its tip and the walls
        const half = this.cell / 2 - this.wallT / 2 - this.ballR * 2.6;
        if (half < this.cell * 0.14) continue;
        const [x, y] = this.centre(c);
        spinner(this, x, y, half * 2, Math.max(4, this.wallT * 0.7), (k % 2 ? 1 : -1) * 2.2);
        this.spinnerCells.add(c);
      }
    }
    if (p.checkpoints && path.length > 6) {
      this.checkpointCells = [path[Math.floor(path.length / 3)], path[Math.floor((path.length * 2) / 3)]].filter((c) => !this.exits.includes(c));
    }
    if (p.collectibles) {
      const n = Math.max(4, Math.min(14, Math.floor((this.cols * this.rows) / 8)));
      for (let k = 0; k < n; k++) {
        const c = k % 2 === 0 && path.length > 4 ? path[this.rng.int(1, path.length - 1)] : free();
        if (c < 0 || this.portalOf.has(c) || this.spinnerCells.has(c)) continue;
        const [x, y] = this.centre(c);
        const s = roundZone(this, 'star', x + this.rng.range(-0.15, 0.15) * this.cell, y + this.rng.range(-0.15, 0.15) * this.cell, this.cell * 0.14);
        s.color = '#ffd166';
        this.stars.push(s);
      }
    }
    // pace: the shortest route should take ~80 % of the target time at the base speed
    // longer races for the cinematic profiles; classic keeps the original pace (historical concepts replay identically)
    this.targetTime = Math.max(8, this.deadline * (this.cinema.profile === 'classic' ? 0.76 : 0.86) - GO_TIME);
    const routeLen = (path.length + 1.5) * this.cell;
    const needed = routeLen / (this.targetTime * 0.8);
    this.baseSpeed = Math.max(40, Math.min(this.cell * 6, needed * Math.max(0.85, Math.min(1.2, p.ballSpeed / 300))));
    this.spawnRunners();
    this.status = 'Ready…';
  }

  private buildWalls(): void {
    const { cols, rows, cell, mx0, my0, wallT } = this;
    for (let j = 0; j <= rows; j++) {
      let i = 0;
      while (i < cols) {
        if (!this.hWall[j * cols + i]) {
          i++;
          continue;
        }
        const i0 = i;
        while (i < cols && this.hWall[j * cols + i]) i++;
        const len = (i - i0) * cell + wallT;
        this.addFixed(box(len, wallT), mx0 + ((i0 + i) / 2) * cell, my0 + j * cell, { kind: 'maze', restitution: 0.3, friction: 0.1 });
      }
    }
    for (let i = 0; i <= cols; i++) {
      let j = 0;
      while (j < rows) {
        if (!this.vWall[j * (cols + 1) + i]) {
          j++;
          continue;
        }
        const j0 = j;
        while (j < rows && this.vWall[j * (cols + 1) + i]) j++;
        const len = (j - j0) * cell + wallT;
        this.addFixed(box(wallT, len), mx0 + i * cell, my0 + ((j0 + j) / 2) * cell, { kind: 'maze', restitution: 0.3, friction: 0.1 });
      }
    }
    // start chamber above the entrance
    const [si] = this.ci(this.start);
    const w = Math.min(cols, 4) * cell;
    const cx = mx0 + (si + 0.5) * cell;
    const top = my0 - cell * 1.15;
    this.addFixed(box(w + wallT, wallT), cx, top, { kind: 'maze' });
    this.addFixed(box(wallT, cell * 1.15), cx - w / 2, top + cell * 0.575, { kind: 'maze' });
    this.addFixed(box(wallT, cell * 1.15), cx + w / 2, top + cell * 0.575, { kind: 'maze' });
    for (const s of [-1, 1]) {
      const segW = w / 2 - cell / 2;
      if (segW > 1) this.addFixed(box(segW + wallT, wallT), cx + s * (cell / 2 + segW / 2), my0, { kind: 'maze' });
    }
    this.startGate = this.addFixed(box(cell + wallT, wallT), cx, my0, { kind: 'start-gate', color: '#06d6a0' });
  }

  private addDoor(a: number, b: number): void {
    const [ai, aj] = this.ci(a);
    const [bi, bj] = this.ci(b);
    const ph = this.rng.range(0, 3.2);
    if (aj === bj) {
      const x = this.mx0 + Math.max(ai, bi) * this.cell;
      const y = this.my0 + (aj + 0.5) * this.cell;
      gate(this, x, y, this.wallT, this.cell - this.wallT, 0, this.cell * 0.9, 3.2, 1.9, ph, '#ef476f');
    } else {
      const x = this.mx0 + (ai + 0.5) * this.cell;
      const y = this.my0 + Math.max(aj, bj) * this.cell;
      gate(this, x, y, this.cell - this.wallT, this.wallT, this.cell * 0.9, 0, 3.2, 1.9, ph, '#ef476f');
    }
  }

  private spawnRunners(): void {
    const p = this.p;
    const n = Math.max(2, Math.min(6, Math.floor(p.initialBalls)));
    const comps = this.makeCompetitors(n);
    const [cx] = this.centre(this.start);
    const w = Math.min(this.cols, 4) * this.cell - this.wallT * 2;
    const y = this.my0 - this.cell * 0.55;
    comps.forEach((c, k) => {
      const x = cx - w / 2 + this.ballR * 1.5 + ((w - this.ballR * 3) * (k + 0.5)) / n;
      const b = this.spawnObject(p.objectType, this.ballR, x, y, { color: c.color, team: c.index, force: true, restitution: p.steering === 'tilt' ? 0.6 : 0.2, friction: 0.05 });
      if (!b) return;
      b.category = RACER_CAT;
      if (!p.ballCollisions) b.mask = 0xffff & ~RACER_CAT;
      c.bodies.push(b);
      this.runners.push({
        body: b,
        comp: c,
        cell: -1,
        prev: -1,
        target: this.start,
        finished: false,
        exitCell: this.exit,
        confusion: this.rng.range(0.12, 0.3),
        skill: this.rng.range(0.92, 1.06),
        stillFor: 0,
        ghostUntil: -1,
        bestDist: this.dist[this.start],
      });
    });
  }

  private cellAt(x: number, y: number): number {
    const i = Math.floor((x - this.mx0) / this.cell);
    const j = Math.floor((y - this.my0) / this.cell);
    if (i < 0 || j < 0 || i >= this.cols || j >= this.rows) return -1;
    return this.idx(i, j);
  }

  private choose(r: Runner, from: number, lag: number): void {
    if (this.exits.includes(from)) {
      r.target = -2;
      r.exitCell = from;
      return;
    }
    const opts = this.neighbours(from);
    let best = opts[0] ?? from;
    let bd = Infinity;
    for (const v of opts) {
      const d = this.dist[this.land(v)];
      if (d < bd) {
        bd = d;
        best = v;
      }
    }
    const confusion = Math.max(0, r.confusion - Math.max(0, lag) * 2.5);
    const others = opts.filter((v) => v !== best && v !== r.prev);
    if (others.length && this.rng.next() < confusion) best = this.rng.pick(others);
    r.target = best;
  }

  // ---- logic -----------------------------------------------------------------------------------------
  protected onSensorEnter(s: Body, o: Body): void {
    if (o.type !== 'dynamic' || o.category !== RACER_CAT) return;
    const r = this.runners.find((x) => x.body === o);
    if (!r || r.finished) return;
    if (s.kind === 'portal') {
      const to = this.portalOf.get(s.tag);
      if (to === undefined) return;
      const [x, y] = this.centre(to);
      if (teleport(this, o, x, y, 0, 0, 0.8)) {
        o.vx *= 0.3;
        o.vy *= 0.3;
        // a portal jump is a real moment (the classic profile stays exactly as it was, sound included)
        if (this.cinema.profile !== 'classic') {
          this.emit('portal', 0.6, s.tag % 4);
          this.burst(s.x, s.y, s.color, 14, 300, 4);
          this.burst(x, y, s.color, 18, 360, 5);
          for (const z of this.portals) if (z.tag === to || z.tag === s.tag) z.flash = 1;
          this.entEvent({ type: 'shortcut', comps: [r.comp.index], intensity: 0.7, importance: 4, x, y });
        }
        r.prev = s.tag;
        r.cell = to;
        this.choose(r, to, 0);
      }
    } else if (s.kind === 'star' && s.alive) {
      r.comp.score++;
      this.burst(s.x, s.y, '#ffd166', 12, 260, 4);
      this.emit('score', 0.6, r.comp.score);
      this.world.remove(s);
    }
  }

  protected afterStep(dt: number): void {
    if (!this.started) {
      if (this.time >= GO_TIME) {
        this.started = true;
        if (this.startGate) this.world.remove(this.startGate);
        this.showBanner('GO!', '', '#06d6a0', 1);
        this.emit('checkpoint', 1, 0);
        this.status = '';
      } else return;
    }
    for (const z of this.portals) if (z.flash > 0) z.flash = Math.max(0, z.flash - dt * 2.5);
    const expected = Math.min(1, (this.time - GO_TIME) / this.targetTime);
    const d0 = Math.max(1, this.dist[this.start]);
    for (const r of this.runners) {
      if (r.finished) continue;
      const b = r.body;
      const c = this.cellAt(b.x, b.y);
      const lag = expected - r.comp.progress;
      if (c >= 0 && c !== r.cell) {
        const from = r.cell;
        r.cell = c;
        if (from >= 0) r.prev = from;
        if (c !== r.target && r.target !== -2) this.choose(r, c, lag);
        if (this.checkpointCells.includes(c)) this.passCheckpoint(r, c);
      }
      // arrival at the target cell's centre → pick the next cell
      if (r.target >= 0 && c === r.target) {
        const [tx, ty] = this.centre(c);
        const near = this.spinnerCells.has(c) ? 0.75 : 0.28;
        if (Math.hypot(b.x - tx, b.y - ty) < this.cell * near) this.choose(r, c, lag);
      }
      // steering
      let tx: number;
      let ty: number;
      if (r.target === -2) {
        const [ex, ey] = this.centre(r.exitCell);
        tx = ex;
        ty = ey + this.cell * 1.5;
      } else [tx, ty] = this.centre(r.target >= 0 ? r.target : this.start);
      const dx = tx - b.x;
      const dy = ty - b.y;
      const l = Math.hypot(dx, dy) || 1;
      const pace = Math.max(0.4, Math.min(2, 1 + lag * 2.5));
      const v = this.baseSpeed * r.skill * pace;
      if (this.p.steering === 'tilt') {
        b.vx += (dx / l) * v * 2.6 * dt;
        b.vy += (dy / l) * v * 2.6 * dt;
        const s = b.speed;
        if (s > v * 1.3) {
          b.vx *= (v * 1.3) / s;
          b.vy *= (v * 1.3) / s;
        }
      } else {
        const k = Math.min(1, dt * 7);
        b.vx += ((dx / l) * v - b.vx) * k;
        b.vy += ((dy / l) * v - b.vy) * k;
      }
      // progress
      const dc = c >= 0 ? this.dist[c] : r.target === -2 ? 0 : d0 + 1;
      if (dc < r.bestDist) r.bestDist = dc;
      // cinematic: progress along the route, continuous within a cell (who is really ahead, not just lower on screen)
      let frac = 0;
      if (this.cinema.profile !== 'classic' && c >= 0 && r.target >= 0 && this.dist[this.land(r.target)] < dc) {
        const [qx, qy] = this.centre(r.target);
        frac = Math.max(0, Math.min(0.95, 1 - Math.hypot(b.x - qx, b.y - qy) / this.cell));
      } else if (this.cinema.profile !== 'classic' && r.target === -2) frac = Math.max(0, Math.min(0.95, (b.y - this.centre(r.exitCell)[1]) / this.cell + 0.5));
      r.comp.progress = Math.max(0, Math.min(0.99, 1 - (dc - frac) / (d0 + 1)));
      // anti-jam: pass through other racers briefly when stuck
      if (b.speed < 12) r.stillFor += dt;
      else r.stillFor = 0;
      if (r.stillFor > 1.2) {
        r.stillFor = 0;
        r.ghostUntil = this.time + 1;
        b.mask = 0xffff & ~RACER_CAT;
        if (c >= 0) this.choose(r, c, 1);
      }
      if (r.ghostUntil > 0 && this.time > r.ghostUntil) {
        r.ghostUntil = -1;
        b.mask = this.p.ballCollisions ? 0xffff : 0xffff & ~RACER_CAT;
      }
      if (b.y > this.my0 + this.rows * this.cell + this.ballR) this.finishRunner(r);
    }
    if (!this.finished && this.time >= this.deadline) {
      const lead = this.ranking()[0];
      this.finish(lead, 'closest to the exit');
    }
  }

  private passCheckpoint(r: Runner, c: number): void {
    const first = !this.checkpointHit.has(c);
    this.checkpointHit.add(c);
    this.emit('checkpoint', first ? 1 : 0.5, this.checkpointCells.indexOf(c));
    if (first) this.showBanner('CHECKPOINT', r.comp.name, r.comp.color, 1);
    if (first) this.entEvent({ type: 'milestone', comps: [r.comp.index], intensity: 0.6, importance: 3, x: r.body.x, y: r.body.y, label: 'checkpoint' });
  }

  private finishRunner(r: Runner): void {
    r.finished = true;
    this.finishedCount++;
    r.comp.progress = 1;
    r.comp.finishTime = this.time;
    this.burst(r.body.x, r.body.y, r.comp.color, 26, 460, 5);
    this.emit('escape', 1, this.finishedCount);
    this.removeObject(r.body);
    if (this.finishedCount === 1) {
      this.finish(r.comp, `solved the maze in ${this.time.toFixed(1)}s`);
      this.slowMotion(0.8, 0.4);
    }
  }

  protected competitorValue(c: Competitor): string {
    const stars = this.p.collectibles ? ` ★${c.score}` : '';
    if (c.finishTime >= 0) return `${c.finishTime.toFixed(1)}s${stars}`;
    return `${Math.round(c.progress * 100)}%${stars}`;
  }

  ranking(): Competitor[] {
    // finishers first, then by progress (stars only break ties)
    return [...this.competitors].sort((a, b) => {
      const fa = a.finishTime >= 0;
      const fb = b.finishTime >= 0;
      if (fa !== fb) return fa ? -1 : 1;
      if (fa && fb) return a.finishTime - b.finishTime || a.index - b.index;
      return b.progress - a.progress || b.score - a.score || a.index - b.index;
    });
  }

  protected counter() {
    return { label: 'Out', value: this.finishedCount };
  }

  hud(): HudData | null {
    const h = super.hud() ?? {};
    h.rowsTitle = 'Maze';
    return h;
  }

  protected drawEnvironment(ctx: CanvasRenderingContext2D, assets: RenderAssets): void {
    void assets;
    const t = this.time;
    // exit glow (cinematic: a bigger pulsing EXIT with an arrow, readable on a phone)
    const big = this.cinema.profile !== 'classic';
    for (const e of this.exits) {
      const [ex, ey] = this.centre(e);
      ctx.fillStyle = rgba('#06d6a0', (big ? 0.32 : 0.25) + 0.1 * Math.sin(t * 4));
      ctx.fillRect(ex - this.cell / 2, ey - this.cell / 2, this.cell, this.cell * 1.4);
      ctx.fillStyle = '#06d6a0';
      const px = Math.round(this.cell * (big ? 0.4 * (1 + 0.06 * Math.sin(t * 5)) : 0.3));
      ctx.font = `bold ${px}px Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (big) {
        ctx.lineWidth = 5;
        ctx.strokeStyle = 'rgba(0,0,0,0.75)';
        ctx.strokeText('EXIT', ex, ey + this.cell * 0.9);
      }
      ctx.fillText('EXIT', ex, ey + this.cell * 0.9);
      if (big) {
        const ay = ey + this.cell * 0.15 + Math.sin(t * 5) * this.cell * 0.06;
        const aw = this.cell * 0.16;
        ctx.beginPath();
        ctx.moveTo(ex - aw, ay - aw * 0.6);
        ctx.lineTo(ex + aw, ay - aw * 0.6);
        ctx.lineTo(ex, ay + aw * 0.7);
        ctx.closePath();
        ctx.fill();
      }
    }
    for (const c of this.checkpointCells) {
      const [x, y] = this.centre(c);
      ctx.fillStyle = rgba(this.checkpointHit.has(c) ? '#ffd166' : '#ffffff', 0.18);
      ctx.fillRect(x - this.cell / 2, y - this.cell / 2, this.cell, this.cell);
      ctx.strokeStyle = this.checkpointHit.has(c) ? '#ffd166' : '#ffffff';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x - this.cell * 0.1, y + this.cell * 0.3);
      ctx.lineTo(x - this.cell * 0.1, y - this.cell * 0.3);
      ctx.lineTo(x + this.cell * 0.22, y - this.cell * 0.18);
      ctx.lineTo(x - this.cell * 0.1, y - this.cell * 0.06);
      ctx.stroke();
    }
    for (const pb of this.portals) {
      drawPortal(ctx, pb, t);
      // one-way: the arrival hole is marked OUT (nothing goes back through it)
      if (this.portalOut.has(pb.tag)) {
        ctx.fillStyle = '#ffffff';
        ctx.font = `bold ${Math.round(this.cell * 0.17)}px Arial, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('OUT', pb.x, pb.y);
      }
    }
    for (const s of this.stars) {
      if (!s.alive) continue;
      const r = (s.shape as { r: number }).r * (1 + 0.1 * Math.sin(t * 5 + s.x));
      ctx.fillStyle = '#ffd166';
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const rr = i % 2 ? r * 0.45 : r;
        if (i === 0) ctx.moveTo(s.x + Math.cos(a) * rr, s.y + Math.sin(a) * rr);
        else ctx.lineTo(s.x + Math.cos(a) * rr, s.y + Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.fill();
    }
    this.drawFixedBodies(ctx);
  }
}
