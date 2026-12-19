import { createSimulation } from '../../src/simulations/registry';
import { templateDef } from '../../src/templates/catalog';
import { PHYSICS_HZ } from '../../src/engine/physics/world';
import { SOUND_TYPES, type SimMetrics } from '../../src/types/simulation';
import type { ExportSettings, TemplateId, TemplateSettings } from '../../src/types/settings';
import type { PreflightReport } from '../../src/types/generation';
import { planPresentation, summarizePlan } from '../../src/engine/presentation/plan';
import { capabilitiesOf } from '../../src/engine/presentation/capabilities';
import { resolveCinema } from '../../src/engine/presentation/profiles';
import { scoreEntertainment } from '../../src/engine/presentation/score';

/**
 * Preflight: runs the complete simulation headless (no drawing) before anything is rendered and checks
 * that the video will be worth watching:
 *  - physics stays valid (no NaN, no deep overlaps / tunnelling)
 *  - something happens within the first seconds (the hook)
 *  - the objective resolves — not absurdly early, and before the ending hold
 *  - objects keep moving (not a pile of stuck objects) and stay under the template's object limit
 *  - stepping is fast enough to render in reasonable time
 * Also produces the behaviour vector used for behaviour-level duplicate detection.
 */

const CURVE_POINTS = 8;

function curve(values: number[]): number[] {
  if (!values.length) return new Array<number>(CURVE_POINTS).fill(0);
  const max = Math.max(1e-9, ...values.map(Math.abs));
  const out: number[] = [];
  for (let i = 0; i < CURVE_POINTS; i++) {
    const idx = Math.min(values.length - 1, Math.round((i / (CURVE_POINTS - 1)) * (values.length - 1)));
    out.push(values[idx] / max);
  }
  return out;
}

export function behaviourVector(events: Record<string, number>, finishRatio: number, counts: number[], speeds: number[]): number[] {
  const types = [...SOUND_TYPES, 'finish'];
  const maxE = Math.max(1, ...types.map((t) => events[t] ?? 0));
  const ev = types.map((t) => Math.log1p(events[t] ?? 0) / Math.log1p(maxE));
  return [...ev, finishRatio, ...curve(counts), ...curve(speeds)].map((x) => Math.round(x * 1e4) / 1e4);
}

export function preflight(template: TemplateId, settings: TemplateSettings, ex: ExportSettings): PreflightReport {
  const duration = ex.duration;
  const sim = createSimulation(template, settings, ex.aspect, duration);
  const def = templateDef(template);
  const withMetrics = sim as unknown as { measure?: boolean };
  if (typeof sim.metrics === 'function') withMetrics.measure = true;
  const totalSteps = Math.round(duration * PHYSICS_HZ);
  const legacyCounts: number[] = [];
  const legacyEvents: Record<string, number> = {};
  const t0 = performance.now();
  const half = PHYSICS_HZ / 2;
  for (let s = 0; s < totalSteps; s++) {
    sim.step();
    if (!sim.metrics) {
      for (const e of sim.drainSoundEvents()) legacyEvents[e.type] = (legacyEvents[e.type] ?? 0) + 1;
      if (sim.stepIndex % half === 0) legacyCounts.push(sim.stats().balls);
    } else if (sim.stepIndex % 240 === 0) sim.drainSoundEvents();
  }
  const wall = performance.now() - t0;
  const reasons: string[] = [];
  let quality = 100;
  const res = sim.result?.() ?? null;

  if (sim.metrics) {
    const m: SimMetrics = sim.metrics();
    const samples = m.samples;
    const moving = samples.length ? samples.reduce((a, s) => a + (s.count ? s.moving / s.count : 0), 0) / samples.length : 0;
    const stuck = samples.length ? m.stuckShare / samples.length : 0;
    const stepMs = m.steps ? m.stepMs / m.steps : wall / totalSteps;
    const deadline = Math.max(4, duration - 3.5);
    if (m.invalid) reasons.push('Physics became unstable (invalid numbers)');
    if (m.maxOverlap > 2.5) reasons.push(`Objects overlap too deeply (${m.maxOverlap.toFixed(1)}× radius)`);
    if (!res) reasons.push('The objective is not resolved before the video ends');
    else if (res.finishTime < duration * 0.25) reasons.push(`Resolves too early (${res.finishTime.toFixed(1)} s of ${duration} s)`);
    // Power Quest names its champion after the calculation ceremony, by design just before the celebration
    else if (res.finishTime > (template === 'power-quest' ? duration - 1 : deadline + 0.6)) reasons.push('Resolves too late for the winner announcement');
    // a chain stage that only completed through the fallback helper is not a real reaction
    const forced = (sim as unknown as { forcedStages?: number }).forcedStages ?? 0;
    if (forced > 0) reasons.push(`${forced} stage${forced === 1 ? '' : 's'} of the chain did not trigger on its own`);
    if (template === 'power-quest') reasons.push(...powerQuestChecks(sim));
    // a race decided by the clock, not at the line, is a weak result
    if (res && template === 'ball-race' && /at the buzzer|^0 team points/.test(res.summary)) reasons.push('Nobody reached the finish line: the race ended at the time limit');
    // a pre-start countdown is itself the hook: the first 5 s are counted from the start of the competition
    const firstEvent = m.firstEventTime < 0 ? -1 : m.firstEventTime - (m.startTime ?? 0);
    if (firstEvent < 0 || firstEvent > 5) reasons.push('Nothing happens in the first 5 seconds (weak hook)');
    if (stuck > 0.75) reasons.push(`Most objects get stuck (${Math.round(stuck * 100)}%)`);
    if (moving < 0.08) reasons.push('Too static: almost nothing moves');
    if (m.maxCount > def.limits.maxObjects) reasons.push(`Too many objects (${m.maxCount} > ${def.limits.maxObjects})`);
    if (stepMs > 8) reasons.push(`Too heavy to render smoothly (${stepMs.toFixed(1)} ms per physics step)`);
    const totalEvents = Object.entries(m.events).reduce((a, [k, v]) => a + (k === 'collision' ? 0 : v), 0);
    quality -= Math.min(30, stuck * 40) + Math.max(0, 0.3 - moving) * 60 + (firstEvent > 2 ? 8 : 0);
    quality += Math.min(10, totalEvents / Math.max(1, duration));
    quality -= reasons.length * 25;
    const finishRatio = res ? res.finishTime / duration : 1;
    // entertainment: what the director makes of this run (the same plan the renderer will use)
    const cinema = resolveCinema(settings);
    const { plan, recording } = planPresentation({ template, settings, aspect: ex.aspect, duration, endAfterResult: ex.endAfterResult });
    const entertainment = scoreEntertainment({
      plan,
      caps: capabilitiesOf(template),
      cinema,
      duration,
      competitors: recording.competitors.length,
      stepMs,
      maxOverlap: m.maxOverlap,
    });
    for (const h of entertainment.hard) if (!reasons.some((r) => r.startsWith(h.slice(0, 24)))) reasons.push(h);
    return {
      ok: reasons.length === 0,
      reasons,
      quality: Math.max(0, Math.min(100, Math.round(quality))),
      finishTime: res?.finishTime ?? -1,
      firstEventTime: m.firstEventTime,
      events: { ...m.events },
      maxCount: m.maxCount,
      stuckShare: Math.round(stuck * 1000) / 1000,
      movingShare: Math.round(moving * 1000) / 1000,
      stepMsAvg: Math.round(stepMs * 1000) / 1000,
      winner: res?.winner ?? null,
      summary: res?.summary ?? '',
      behaviour: behaviourVector(
        m.events,
        finishRatio,
        samples.map((s) => s.count),
        samples.map((s) => s.meanSpeed),
      ),
      ranAt: new Date().toISOString(),
      entertainment,
      presentation: summarizePlan(plan, duration),
    };
  }

  // V1 templates: no objective / metrics — check activity and performance
  const total = Object.values(legacyEvents).reduce((a, b) => a + b, 0);
  const stepMs = wall / totalSteps;
  if (total === 0) reasons.push('No collisions or events at all');
  if (stepMs > 8) reasons.push(`Too heavy to render smoothly (${stepMs.toFixed(1)} ms per physics step)`);
  quality -= reasons.length * 30;
  return {
    ok: reasons.length === 0,
    reasons,
    quality: Math.max(0, Math.min(100, Math.round(quality))),
    finishTime: -1,
    firstEventTime: -1,
    events: legacyEvents,
    maxCount: Math.max(0, ...legacyCounts),
    stuckShare: 0,
    movingShare: 1,
    stepMsAvg: Math.round(stepMs * 1000) / 1000,
    winner: null,
    summary: sim.stats().counterLabel ? `${sim.stats().counterLabel}: ${sim.stats().counterValue}` : '',
    behaviour: behaviourVector(legacyEvents, 1, legacyCounts, []),
    ranAt: new Date().toISOString(),
  };
}

/** Power Quest: every ball reached the arena on its own, collected 3–11 skills, and the reveal stays readable. */
function powerQuestChecks(sim: unknown): string[] {
  const inner = ((sim as { inner?: unknown }).inner ?? sim) as {
    forcedArrivals?: number;
    revealScale?: number;
    heroes?: Array<{ comp: { name: string }; inv: unknown[] }>;
    ceremonyStart?: number;
    bookSpots?: unknown[];
    bookLog?: unknown[];
  };
  const out: string[] = [];
  if ((inner.forcedArrivals ?? 0) > 0) out.push(`${inner.forcedArrivals} competitor(s) never reached the arena on their own`);
  if ((inner.ceremonyStart ?? -1) < 0) out.push('The final calculation never started');
  // books are part of the show: a course whose books nobody reads is a weak episode
  if ((inner.bookSpots?.length ?? 0) > 0 && (inner.bookLog?.length ?? 0) === 0) out.push('No ball read a magic book');
  // books can move skills (Theft) or add one (Twins)
  for (const h of inner.heroes ?? []) if (h.inv.length < 3 || h.inv.length > 11) out.push(`${h.comp.name} collected ${h.inv.length} skills (3–11 expected)`);
  // the routes must differ: identical collections for everyone make the ranking a formality
  const lists = (inner.heroes ?? []).map((h) => (h.inv as Array<{ id: string }>).map((q) => q.id).join(','));
  if (lists.length >= 2 && new Set(lists).size === 1) out.push('Every competitor collected exactly the same skills');
  // simple reveals at least 0.8 s, important ones at least 1.5 s
  if ((inner.revealScale ?? 1) < 0.885) out.push('Too many skills to reveal readably in the calculation time');
  return out;
}
