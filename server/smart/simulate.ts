/** Simulates a Smart Power Grid episode (no frames): the frozen race result and the video timing. */
import { planPresentation, videoSeconds as planSeconds } from '../../src/engine/presentation/plan';
import { createSimulation } from '../../src/simulations/registry';
import type { SmartPowerGridSimulation } from '../../src/simulations/smart-power-grid/simulation';
import { extractOutcome } from '../../src/smart/engine/outcome';
import { episodeSettings } from '../../src/smart/engine/render';
import type { RaceOutcome, SmartEpisodeSpec, SmartSettings } from '../../src/smart/types';
import { PHYSICS_HZ } from '../../src/engine/physics/world';
import { COUNTDOWN_SECONDS } from '../../src/engine/core/countdownIntro';

export interface SimulatedEpisode {
  outcome: RaceOutcome;
  resultTime: number;
  videoSeconds: number;
  duration: number;
  /** opening lines that fit (all of them, normally) */
  sceneLines: number;
  forcedArrivals: number;
  /** the opening hook clip (null = none) */
  hook?: { type: string; caption: string } | null;
}

export function simulateEpisode(spec: SmartEpisodeSpec, seed: number, aspect: SmartSettings['aspect'], duration: number): SimulatedEpisode {
  const settings = episodeSettings(spec, seed);
  const { plan } = planPresentation({ template: 'power-quest', settings, aspect, duration });
  const wrapper = createSimulation('power-quest', settings, aspect, duration) as unknown as { inner: SmartPowerGridSimulation; advanceToStep(n: number): void };
  wrapper.advanceToStep(Math.round((duration + COUNTDOWN_SECONDS + 2) * PHYSICS_HZ));
  const inner = wrapper.inner;
  if (inner.ceremonyEnd < 0 || !inner.champion.length) throw new Error('The race did not finish in time. Try Regenerate Race.');
  // the opening hook clip (if any) comes on top of the episode itself
  const videoSeconds = Math.min(duration, plan.finalDuration) + (planSeconds(plan) - plan.finalDuration);
  return {
    outcome: extractOutcome(inner, seed, videoSeconds),
    resultTime: plan.resultTime,
    videoSeconds,
    duration,
    sceneLines: inner.prelude?.lines.length ?? 0,
    forcedArrivals: inner.forcedArrivals,
    hook: plan.hook ? { type: plan.hook.type, caption: plan.hook.caption } : null,
  };
}
