import { PHYSICS_HZ } from '../physics/world';
import type { Simulation, SimResult } from '../../types/simulation';
import type { EntEvent, RecFrame } from '../../types/presentation';

/** one recorded sample every REC_STEPS physics steps (60 Hz) */
export const REC_STEPS = 4;
export const REC_DT = REC_STEPS / PHYSICS_HZ;

export interface Recording {
  /** sim seconds the recording covers */
  seconds: number;
  /** requested simulation duration */
  duration: number;
  frames: RecFrame[];
  events: EntEvent[];
  /** times of visible non-collision happenings (merges, splits, breaks, checkpoints…), thinned to ≥ 0.25 s apart */
  happenings: number[];
  result: SimResult | null;
  competitors: Array<{ name: string; color: string }>;
  counterLabel: string;
  width: number;
  height: number;
  /** sim time the competition starts (end of the pick-one countdown), 0 without one */
  startTime: number;
  /** median physical radius of the competitors (draw-space px; 0 without competitors) */
  racerR: number;
}

export interface RecordOptions {
  /** stop this many sim seconds after the result (enough for any celebration); Infinity = full duration */
  tailAfterResult?: number;
  /** called after every step (preflight measurements) */
  onStep?: (sim: Simulation) => void;
}

/**
 * The pre-pass: steps a fresh simulation headless (no drawing) and records what the presentation
 * director needs — competitor positions / progress / ranking, the finish line, entertainment events,
 * visible happenings and the result. Deterministic: the same simulation always gives the same recording.
 */
export function recordSimulation(sim: Simulation, duration: number, opts: RecordOptions = {}): Recording {
  const total = Math.round(duration * PHYSICS_HZ);
  const tail = opts.tailAfterResult ?? 6;
  const frames: RecFrame[] = [];
  const events: EntEvent[] = [];
  const happenings: number[] = [];
  let lastHappening = -1;
  let result: SimResult | null = null;
  let stopAt = total;
  let startTime = -1;
  const first = sim.presentState?.() ?? null;
  const competitors = (first?.competitors ?? []).map((c) => ({ name: c.name, color: c.color }));
  const counterLabel = sim.stats().counterLabel;
  const radii = (first?.competitors ?? [])
    .map((c) => c.r)
    .filter((r) => r > 0)
    .sort((a, b) => a - b);
  const racerR = radii.length ? radii[Math.floor(radii.length / 2)] : 0;
  const capture = () => {
    const st = sim.presentState?.() ?? null;
    const c: number[] = [];
    if (st) {
      for (const p of st.competitors) {
        c.push(round1(p.x), round1(p.y), Math.round(p.progress * 1e5) / 1e5, (p.done ? 1 : 0) | (p.out ? 2 : 0) | (p.visible ? 4 : 0));
      }
      if (st.started && startTime < 0) startTime = sim.time;
    }
    frames.push({
      t: sim.time,
      c,
      order: st ? [...st.order] : [],
      finish: st?.finish ? [round1(st.finish.x0), round1(st.finish.y0), round1(st.finish.x1), round1(st.finish.y1)] : undefined,
      counter: sim.stats().counterValue,
      started: st ? st.started : true,
    });
  };
  capture();
  while (sim.stepIndex < stopAt) {
    sim.step();
    opts.onStep?.(sim);
    for (const e of sim.drainSoundEvents()) {
      if (e.type === 'collision' || e.type === 'cue' || e.type === 'type') continue;
      if (e.time - lastHappening >= 0.25) {
        happenings.push(e.time);
        lastHappening = e.time;
      }
    }
    const ev = sim.drainEntEvents?.();
    if (ev?.length) events.push(...ev);
    if (sim.stepIndex % REC_STEPS === 0) capture();
    if (!result) {
      const r = sim.result?.() ?? null;
      if (r) {
        result = r;
        if (Number.isFinite(tail)) stopAt = Math.min(total, sim.stepIndex + Math.round(tail * PHYSICS_HZ));
      }
    }
  }
  return {
    seconds: sim.time,
    duration,
    frames,
    events,
    happenings,
    result,
    competitors,
    racerR,
    counterLabel,
    width: first?.width ?? 0,
    height: first?.height ?? 0,
    startTime: Math.max(0, startTime),
  };
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}
