/**
 * Smart Power Grid: the simultaneous calculation. All four characters' skills are applied side by side, one step
 * per slot: slot k applies every character's k-th step at once (same formulas, same per-character order as the
 * normal calculation, so the final powers are identical). A character with fewer skills simply holds its score.
 * The running leader may change between slots; the official ranking is revealed only after the last slot.
 */
import { isFinishBonus, isImportant, type CalcStep } from '../power-quest/skills';
import { T_FINAL, T_HEAD, T_IMPORTANT, T_INSERT, T_SIMPLE, type CalcPlan } from '../power-quest/simulation';

export const SMART_CALC_MIN = 10;
export const SMART_CALC_MAX = 15;
/** the short version: same steps and numbers, less waiting before, between and after them */
export const QUICK_CALC = { min: 5, max: 6.6, head: 0.6, final: 0.5, reveal: 1.4, scale: 0.45, certain: 0.42, lead: 0.4, turn: 1.5, hold: 0.7 };

/** the sprint: the first one home has won, there is nothing to count on screen */
export const SPRINT_CALC = { head: 0.05, instant: 0.01, bonus: 0.05, final: 0, reveal: 0.05 };

/** the last step that puts a new single leader on top (−1 = the lead never changes) */
export function decisiveSlot(rows: readonly (readonly number[])[]): number {
  let at = -1;
  let cur = -1;
  rows.forEach((row, k) => {
    const best = Math.max(...row);
    if (row.filter((v) => v === best).length !== 1) return;
    const who = row.indexOf(best);
    if (cur >= 0 && who !== cur) at = k;
    cur = who;
  });
  return at;
}

/**
 * The step from which nothing can change any more to a viewer: the same single leader until the end, always far ahead
 * (by QUICK_CALC.lead of their power). The steps after it are only shown quickly. Returns the step count if it stays open.
 */
export function certainFrom(rows: readonly (readonly number[])[]): number {
  let from = rows.length;
  let leader = -1;
  for (let k = rows.length - 1; k >= 0; k--) {
    const sorted = [...rows[k]].sort((a, b) => b - a);
    const who = rows[k].indexOf(sorted[0]);
    if (sorted.length < 2 || sorted[0] <= 0 || (sorted[0] - sorted[1]) / sorted[0] < QUICK_CALC.lead || (leader >= 0 && who !== leader)) break;
    leader = who;
    from = k;
  }
  return from;
}

export interface SimultaneousPlan {
  plans: CalcPlan[];
  /** start of each slot (shared by every character) and its length */
  slotAt: number[];
  slotDur: number[];
  /** the shared ranking reveal */
  revealAt: number;
  end: number;
  /** running power of each character (by calc index) after each slot */
  running: number[][];
  /** leader(s) after each slot (calc indexes) */
  leaders: number[][];
  scale: number;
}

/** seconds the simultaneous calculation needs for k skills per character (+ bonus / book steps) */
export function simultaneousBudget(k: number): number {
  return Math.max(SMART_CALC_MIN, Math.min(SMART_CALC_MAX, T_HEAD + (k + 1.4) * 1.25 + T_FINAL + T_INSERT * 1.5));
}

export function planSimultaneous(
  results: ReadonlyArray<{ ci: number; steps: CalcStep[]; final: number }>,
  at: number,
  avail: number,
  startPower: number,
  quick = false,
  sprint = false,
): SimultaneousPlan {
  if (sprint) return planSprint(results, at, startPower);
  const slots = Math.max(0, ...results.map((r) => r.steps.length));
  const base: number[] = [];
  for (let k = 0; k < slots; k++) base.push(results.some((r) => r.steps[k] && isImportant(r.steps[k])) ? T_IMPORTANT : T_SIMPLE);
  const rowAt = (k: number) => results.map((r) => (r.steps.length ? r.steps[Math.min(k, r.steps.length - 1)].after : startPower));
  // the step that decides the race gets time to be seen
  const turn = quick ? decisiveSlot(base.map((_, k) => rowAt(k))) : -1;
  if (turn >= 0) base[turn] *= QUICK_CALC.turn;
  const head = quick ? QUICK_CALC.head : T_HEAD;
  const hold = quick ? QUICK_CALC.final : T_FINAL;
  const reveal = quick ? QUICK_CALC.reveal : T_INSERT * 1.5;
  // everybody holds their breath before it
  const wait = turn > 0 ? QUICK_CALC.hold : 0;
  const fixed = head + hold + reveal + wait;
  const sum = base.reduce((a, b) => a + b, 0);
  const room = quick ? Math.max(QUICK_CALC.min, Math.min(QUICK_CALC.max, avail)) : Math.max(SMART_CALC_MIN, Math.min(SMART_CALC_MAX, avail));
  const scale = sum > 0 ? Math.max(quick ? QUICK_CALC.scale : 0.6, Math.min(1.5, (room - fixed) / sum)) : 1;
  const slotAt: number[] = [];
  const slotDur: number[] = [];
  const certain = quick ? certainFrom(base.map((_, k) => rowAt(k))) : slots;
  let t = at + head;
  base.forEach((d, k) => {
    const dur = k > certain ? Math.min(QUICK_CALC.certain, d * scale) : d * scale;
    if (wait && k === turn) t += wait;
    slotAt.push(t);
    slotDur.push(dur);
    t += dur;
  });
  const slotsEnd = t;
  const revealAt = slotsEnd + hold;
  const end = revealAt + reveal;
  const plans: CalcPlan[] = results.map((r) => {
    const n = r.steps.length;
    // a character's final power shows once its own last step is done (it then holds while the others go on)
    const finalAt = n ? slotAt[n - 1] + slotDur[n - 1] : at + head;
    return { ci: r.ci, steps: r.steps, final: r.final, t0: at, headEnd: at + head, stepAt: slotAt.slice(0, n), stepDur: slotDur.slice(0, n), finalAt, insertAt: revealAt, end };
  });
  const running: number[][] = [];
  const leaders: number[][] = [];
  for (let k = 0; k < slots; k++) {
    const row = rowAt(k);
    running.push(row);
    const best = Math.max(...row);
    leaders.push(results.filter((_, i) => row[i] === best).map((r) => r.ci));
  }
  return { plans, slotAt, slotDur, revealAt, end, running, leaders, scale };
}

/**
 * The sprint: the board already stands at what the track showed; the finish bonus is the only thing left to add. Two
 * slots: everything known (before the board opens), then the bonus and whatever it changes.
 */
function planSprint(results: ReadonlyArray<{ ci: number; steps: CalcStep[]; final: number }>, at: number, startPower: number): SimultaneousPlan {
  const S = SPRINT_CALC;
  const add = at + S.head;
  const revealAt = add + S.bonus + S.final;
  const end = revealAt + S.reveal;
  const plans: CalcPlan[] = results.map((r) => {
    const b = r.steps.findIndex((st) => isFinishBonus(st.skill.id));
    const known = (k: number) => b < 0 || k < b;
    const stepAt = r.steps.map((_, k) => (known(k) ? at - 1 + k * S.instant : add + (k - b) * S.instant));
    const stepDur = r.steps.map((_, k) => (known(k) || k > b ? S.instant : S.bonus));
    return { ci: r.ci, steps: r.steps, final: r.final, t0: at, headEnd: add, stepAt, stepDur, finalAt: b < 0 ? at : add + S.bonus, insertAt: revealAt, end };
  });
  const before = results.map((r) => {
    const b = r.steps.findIndex((st) => isFinishBonus(st.skill.id));
    return b < 0 ? r.final : b > 0 ? r.steps[b - 1].after : startPower;
  });
  const running = [before, results.map((r) => r.final)];
  const leaders = running.map((row) => results.filter((_, i) => row[i] === Math.max(...row)).map((r) => r.ci));
  return { plans, slotAt: [at - 1, add], slotDur: [S.instant, S.bonus], revealAt, end, running, leaders, scale: 1 };
}

// ---- what the arena shows at a moment (pure; every number comes from the plan's CalcSteps) --------------------------

/** a step's value starts to count this long after its slot begins, and takes POWER_ANIM seconds to count up */
export const stepApplyAt = (c: CalcPlan, k: number) => c.stepAt[k] + 0.3 * Math.min(1, c.stepDur[k]);
export const POWER_ANIM = 0.35;

export interface ArenaFighter {
  ci: number;
  /** the number on screen (counts between a step's before and after) */
  shown: number;
  /** the power after every step applied so far (used for ranks and the gap) */
  settled: number;
  /** the step on screen now (from its slot until the next one starts), with its age */
  step: CalcStep | null;
  stepIndex: number;
  stepAge: number;
  /** 0–1 right after a change (for a pulse) */
  pulse: number;
  /** current rank by settled power (ties share a rank) */
  rank: number;
  leader: boolean;
  /** all of this character's steps are applied */
  done: boolean;
}

export interface ArenaState {
  phase: 'intro' | 'calc' | 'final' | 'reveal';
  fighters: ArenaFighter[];
  /** calc indexes that lead now (several = tied) */
  leaders: number[];
  /** the leader just changed to a single new character (seconds since, or -1) */
  leaderChangeAge: number;
  /** the top two by settled power and the gap between them */
  first: number;
  second: number;
  gap: number;
  tied: boolean;
  /** nothing left to apply: the final scores stand */
  decided: boolean;
}

/** ranks with shared places for ties: [500, 400, 400, 300] → 1, 2, 2, 4 */
export function shareRanks(values: number[]): number[] {
  return values.map((v) => 1 + values.filter((w) => w > v).length);
}

export function arenaState(plan: SimultaneousPlan, t: number, startPower: number): ArenaState {
  const fighters: ArenaFighter[] = plan.plans.map((c) => {
    let shown = startPower;
    let settled = startPower;
    let pulse = 0;
    let stepIndex = -1;
    c.steps.forEach((st, k) => {
      const s0 = stepApplyAt(c, k);
      if (t < s0) return;
      settled = st.after;
      stepIndex = k;
      if (t >= s0 + POWER_ANIM) shown = st.after;
      else {
        const u = (t - s0) / POWER_ANIM;
        shown = Math.round(st.before + (st.after - st.before) * u);
        pulse = 1 - u;
      }
    });
    // the step on screen: from its slot start until the next slot starts (or its own end)
    let step: CalcStep | null = null;
    let stepAge = 0;
    c.steps.forEach((st, k) => {
      if (t >= c.stepAt[k] && t < c.stepAt[k] + c.stepDur[k]) {
        step = st;
        stepAge = t - c.stepAt[k];
      }
    });
    const done = c.steps.length === 0 ? t >= c.headEnd : t >= stepApplyAt(c, c.steps.length - 1) + POWER_ANIM;
    return { ci: c.ci, shown, settled, step, stepIndex, stepAge, pulse, rank: 0, leader: false, done };
  });
  const ranks = shareRanks(fighters.map((f) => f.settled));
  fighters.forEach((f, i) => (f.rank = ranks[i]));
  const best = Math.max(...fighters.map((f) => f.settled));
  const leaders = fighters.filter((f) => f.settled === best).map((f) => f.ci);
  for (const f of fighters) f.leader = leaders.length === 1 && f.settled === best;
  const sorted = [...fighters].sort((a, b) => b.settled - a.settled || a.ci - b.ci);
  const first = sorted[0];
  const second = sorted[1] ?? sorted[0];
  // the last time the single leader changed (each slot's apply moment)
  let leaderChangeAge = -1;
  let prev: number[] = [];
  plan.slotAt.forEach((s, k) => {
    const at = s + 0.3 * Math.min(1, plan.slotDur[k]);
    if (t < at) return;
    const cur = plan.leaders[k];
    if (k > 0 && cur.length === 1 && !(prev.length === 1 && prev[0] === cur[0])) leaderChangeAge = t - at;
    prev = cur;
  });
  const decided = fighters.every((f) => f.done);
  const phase = t >= plan.revealAt ? 'reveal' : decided && t >= (plan.slotAt.length ? plan.slotAt[0] : 0) ? 'final' : t < (plan.slotAt[0] ?? plan.revealAt) ? 'intro' : 'calc';
  return { phase, fighters, leaders, leaderChangeAge, first: first.ci, second: second.ci, gap: first.settled - second.settled, tied: first.settled === second.settled, decided };
}

/** "8 POWER APART!" style line from the real gap, or null when it is not close */
export function gapLine(gap: number, leaderPower: number, decided: boolean): { text: string; close: boolean } {
  if (gap === 0) return { text: decided ? 'DEAD HEAT!' : 'TIED AT THE TOP!', close: true };
  const close = gap <= Math.max(15, Math.abs(leaderPower) * 0.08);
  if (close) return { text: `${gap.toLocaleString('en-US')} POWER APART!`, close: true };
  return { text: `LEADS BY ${gap.toLocaleString('en-US')}`, close: false };
}

// ---- the moving board: cards take their place by the running power ------------------------------------------------

/** seconds a card takes to slide to its new place */
export const REORDER_ANIM = 0.6;

/** calc indexes ordered by settled power at time t, highest first (ties keep the calc order) */
export function powerOrder(plan: SimultaneousPlan, t: number, startPower: number): number[] {
  const st = arenaState(plan, t, startPower);
  return [...st.fighters].sort((a, b) => b.settled - a.settled || a.ci - b.ci).map((f) => f.ci);
}

const ease = (u: number) => (u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2);

/**
 * Where each card stands at time t (calc index → place 0 = top, fractional while sliding). The order changes only
 * when a step's value lands, so a card slides from its old place to its new one over REORDER_ANIM seconds.
 * `moving`: +1 climbing, −1 dropping, 0 still (for a moment after the slide).
 */
export function boardPlaces(plan: SimultaneousPlan, t: number, startPower: number): Map<number, { place: number; moving: number }> {
  const moments = [...new Set(plan.plans.flatMap((c) => c.steps.map((_, k) => stepApplyAt(c, k))))].filter((s) => s <= t).sort((a, b) => a - b);
  let order = powerOrder(plan, (plan.slotAt[0] ?? plan.revealAt) - 1e-6, startPower);
  let prev = order;
  let changedAt = -Infinity;
  for (const s of moments) {
    const next = powerOrder(plan, s, startPower);
    if (next.join() !== order.join()) {
      prev = order;
      order = next;
      changedAt = s;
    }
  }
  const u = ease(Math.min(1, Math.max(0, (t - changedAt) / REORDER_ANIM)));
  const out = new Map<number, { place: number; moving: number }>();
  for (const ci of order) {
    const a = prev.indexOf(ci);
    const b = order.indexOf(ci);
    // the climb / drop arrow stays a little longer than the slide itself
    out.set(ci, { place: a + (b - a) * u, moving: t - changedAt < REORDER_ANIM + 0.9 ? Math.sign(a - b) : 0 });
  }
  return out;
}
