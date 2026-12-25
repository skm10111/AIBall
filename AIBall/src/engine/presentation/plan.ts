import { createSimulation } from '../../simulations/registry';
import type { AspectRatio, TemplateId, TemplateSettings } from '../../types/settings';
import type { Announcement, CamKey, HookCandidate, PaceRequest, PresentationPlan } from '../../types/presentation';
import type { PresentationSummary } from '../../types/generation';
import { capabilitiesOf } from './capabilities';
import { directPlan } from './director';
import { recordSimulation, type Recording } from './recorder';
import { resolveCinema } from './profiles';
import { TimeMap } from './timeMap';

export interface PlanInput {
  template: TemplateId;
  settings: TemplateSettings;
  aspect: AspectRatio;
  /** requested simulation duration (s) */
  duration: number;
  endAfterResult?: boolean;
}

/** Runs the pre-pass and directs the plan (used by the renderer, the preview and the preflight). */
export function planPresentation(input: PlanInput): { plan: PresentationPlan; recording: Recording } {
  const cinema = resolveCinema(input.settings);
  const sim = createSimulation(input.template, input.settings, input.aspect, input.duration);
  const recording = recordSimulation(sim, input.duration, { tailAfterResult: cinema.celebrationSeconds + 1.5 });
  // quiet stretches the template wants to play faster (Smart Power Grid)
  const pace = (sim as unknown as { pacing?: () => PaceRequest | null }).pacing?.() ?? null;
  const plan = directPlan(recording, cinema, capabilitiesOf(input.template), {
    endAfterResult: input.endAfterResult !== false,
    seed: Number((input.settings.params as { seed?: number }).seed ?? 0),
    ...(pace ? { fast: pace.fast, headlinesFrom: pace.headlinesFrom, headlinesTo: pace.headlinesTo, trackHeadlines: pace.trackHeadlines, mute: pace.mute } : {}),
  });
  // the opening hook (Smart Power Grid): a clip of the race's best moment, placed in video time
  const cand = (sim as unknown as { hookMoment?: () => HookCandidate | null }).hookMoment?.() ?? null;
  if (cand && plan.finalDuration > cand.seconds + 1) {
    const at = new Presenter(plan, input.duration).presAt(cand.t);
    const from = Math.max(0, Math.min(plan.finalDuration - cand.seconds, at - cand.lead));
    plan.hook = {
      from: Math.round(from * 1000) / 1000,
      seconds: cand.seconds,
      kind: cand.kind,
      type: cand.type,
      hero: cand.hero,
      caption: cand.caption,
      sub: cand.sub,
      color: cand.color,
    };
  }
  return { plan, recording };
}

/**
 * Runtime view of a plan: video time ↔ simulation step, camera and on-screen announcements at a given
 * moment. Stateless per frame, so any render worker can render any frame.
 */
export class Presenter {
  readonly map: TimeMap;

  constructor(
    readonly plan: PresentationPlan,
    duration: number,
  ) {
    this.map = new TimeMap(plan.windows, Math.max(duration, plan.simEnd) + 1);
  }

  /** simulation step shown at video time p */
  stepAt(p: number): number {
    return this.map.stepAt(p);
  }

  presAt(s: number): number {
    return this.map.presAt(s);
  }

  /** camera (draw-space focus + zoom) at sim time s, or null for the fixed full view */
  cameraAt(s: number): CamKey | null {
    const keys = this.plan.camera;
    if (!keys || !keys.length) return null;
    const x = s / this.plan.camDt;
    const i = Math.max(0, Math.min(keys.length - 1, Math.floor(x)));
    const j = Math.min(keys.length - 1, i + 1);
    const f = Math.max(0, Math.min(1, x - i));
    const a = keys[i];
    const b = keys[j];
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f };
  }

  /** announcements visible at video time p with their age (s) */
  announcementsAt(p: number): Array<{ a: Announcement; age: number }> {
    const out: Array<{ a: Announcement; age: number }> = [];
    for (const a of this.plan.announcements) {
      const t0 = this.map.presAt(a.s);
      if (p >= t0 && p < t0 + a.dur) out.push({ a, age: p - t0 });
    }
    return out;
  }

  /** playback speed at video time p (1 = real time) */
  speedAt(p: number): number {
    return this.map.rateAtSim(this.map.simAt(p));
  }

  /** inside the close-finish presentation (for overlays) */
  closeFinishActive(s: number): boolean {
    const c = this.plan.closeFinish;
    return !!c?.detected && s >= c.t - 1.5 && s <= c.t + 0.6;
  }
}

/** Frame count of a video at `fps` (frame aligned). */
export function frameCount(plan: PresentationPlan, fps: number): number {
  return hookFrames(plan, fps) + Math.max(1, Math.ceil(plan.finalDuration * fps - 1e-6));
}

/** frames of the opening hook clip (0 = none); the main video starts after them */
export function hookFrames(plan: PresentationPlan, fps: number): number {
  return plan.hook ? Math.round(plan.hook.seconds * fps) : 0;
}

/** length of the whole video (hook clip + main video) before frame alignment */
export function videoSeconds(plan: PresentationPlan): number {
  return plan.finalDuration + (plan.hook ? plan.hook.seconds : 0);
}

/** Compact, serialisable summary of a plan (preflight reports and sidecar metadata). */
export function summarizePlan(plan: PresentationPlan, requestedDuration: number): PresentationSummary {
  const r2 = (v: number) => Math.round(v * 100) / 100;
  const resultAt = plan.resultTime >= 0 ? new TimeMap(plan.windows, Math.max(plan.simEnd, plan.resultTime) + 1).presAt(plan.resultTime) : -1;
  return {
    planVersion: plan.version,
    profile: plan.profile,
    finalDuration: r2(plan.finalDuration),
    requestedDuration,
    resultTime: r2(plan.resultTime),
    introSeconds: r2(plan.stats.introSeconds),
    slowMotionSeconds: plan.stats.slowMotionSeconds,
    celebrationSeconds: resultAt >= 0 ? r2(Math.max(0, plan.finalDuration - resultAt)) : 0,
    closeFinish: !!plan.closeFinish?.detected,
    finishGap: plan.closeFinish ? plan.closeFinish.timeGap : null,
    winner: plan.winner?.name ?? null,
    stats: plan.stats,
  };
}
