import { PHYSICS_HZ } from '../physics/world';
import type { SlowWindow } from '../../types/presentation';

/**
 * Deterministic mapping between video (presentation) time and simulation time.
 *
 * The physics always runs at the fixed 240 Hz step; slow motion (and speeding up) only changes how many video seconds
 * each simulation step occupies. `pres[k]` is the video time (in 1/240 s units) at which simulation
 * step k is shown. Built from the plan's slow windows with the same float operations everywhere, so
 * the preview, every render worker and the audio mix agree exactly. With no windows the map is the
 * identity (pres[k] = k exactly).
 */
export class TimeMap {
  private readonly pres: Float64Array;
  readonly steps: number;

  constructor(windows: readonly SlowWindow[], simSeconds: number) {
    this.steps = Math.max(1, Math.ceil(simSeconds * PHYSICS_HZ));
    const pres = new Float64Array(this.steps + 1);
    const ws = windows.filter((w) => w.rate > 0 && w.rate !== 1 && w.s1 > w.s0);
    for (let k = 0; k < this.steps; k++) {
      const r = ws.length ? rateAt(ws, (k + 0.5) / PHYSICS_HZ) : 1;
      pres[k + 1] = pres[k] + (r === 1 ? 1 : 1 / r);
    }
    this.pres = pres;
  }

  /** video seconds covering the whole simulation */
  get presSeconds(): number {
    return this.pres[this.steps] / PHYSICS_HZ;
  }

  /** Simulation step to show at video time `p` (seconds): the last step whose video time ≤ p. */
  stepAt(p: number): number {
    const target = p * PHYSICS_HZ + 1e-6;
    const a = this.pres;
    if (target >= a[this.steps]) return this.steps + Math.floor(target - a[this.steps]);
    let lo = 0;
    let hi = this.steps;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (a[mid] <= target) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  /** Simulation seconds shown at video time `p`. */
  simAt(p: number): number {
    return this.stepAt(p) / PHYSICS_HZ;
  }

  /** Video seconds at which simulation time `s` is shown (linear between steps). */
  presAt(s: number): number {
    const x = s * PHYSICS_HZ;
    if (x <= 0) return x / PHYSICS_HZ;
    if (x >= this.steps) return (this.pres[this.steps] + (x - this.steps)) / PHYSICS_HZ;
    const k = Math.floor(x);
    const f = x - k;
    return (this.pres[k] + (this.pres[k + 1] - this.pres[k]) * f) / PHYSICS_HZ;
  }

  /** playback speed (sim s per video s) at simulation time `s` */
  rateAtSim(s: number): number {
    const k = Math.max(0, Math.min(this.steps - 1, Math.floor(s * PHYSICS_HZ)));
    return 1 / (this.pres[k + 1] - this.pres[k]);
  }
}

const smooth = (x: number) => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};

/** Playback speed at sim time s, with smooth ramps in and out: slow motion always wins, otherwise the fastest window. */
export function rateAt(ws: readonly SlowWindow[], s: number): number {
  let r = 1;
  let fast = 1;
  for (const w of ws) {
    let k: number;
    if (s < w.s0 - w.rampIn || s > w.s1 + w.rampOut) continue;
    if (s < w.s0) k = smooth((s - (w.s0 - w.rampIn)) / Math.max(1e-6, w.rampIn));
    else if (s <= w.s1) k = 1;
    else k = 1 - smooth((s - w.s1) / Math.max(1e-6, w.rampOut));
    const v = 1 + (w.rate - 1) * k;
    if (v < r) r = v;
    if (v > fast) fast = v;
  }
  return r < 1 ? r : fast;
}

/** Extra video seconds the windows add (∫ 1/rate − 1 ds). */
export function slowExtra(ws: readonly SlowWindow[]): number {
  let extra = 0;
  const dt = 1 / PHYSICS_HZ;
  for (const w of ws) {
    for (let s = w.s0 - w.rampIn; s < w.s1 + w.rampOut; s += dt) extra += (1 / rateAt([w], s) - 1) * dt;
  }
  return extra;
}
