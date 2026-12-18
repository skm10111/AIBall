import { describe, expect, it } from 'vitest';
import { V2_TEMPLATE_IDS, LEGACY_TEMPLATE_IDS } from '../src/types/settings';
import { Rng } from '../src/utils/random';
import { PlanningContext, buildCandidate } from '../server/generation/planner';
import { defaultGenerationConfig } from '../server/generation/store';
import { preflight } from '../server/generation/preflightCore';

/**
 * Concepts exactly as the planner generates them (random parameters, theme, duration) must pass the
 * preflight for every template within the queue's retry budget — otherwise generated plans would keep
 * failing in the queue — and most must pass on the first try.
 */
const PER_TEMPLATE = Number(process.env.SWEEP ?? 6);

describe.each([...V2_TEMPLATE_IDS, ...LEGACY_TEMPLATE_IDS].map((t) => [t]))('preflight sweep: %s', (t) => {
  it(`passes ${PER_TEMPLATE} generated concepts`, () => {
    const cfg = defaultGenerationConfig();
    const ctx = new PlanningContext([], cfg);
    const failures: string[] = [];
    let firstTry = 0;
    for (let i = 0; i < PER_TEMPLATE; i++) {
      // like the queue: a concept that fails the preflight (including the entertainment hard failures) is
      // replaced by a new one, at most cfg.maxRetries times
      const tried: string[] = [];
      for (let attempt = 0; attempt <= cfg.maxRetries; attempt++) {
        const rng = new Rng(9000 + i * 31 + attempt * 7919);
        const c = buildCandidate(t, rng, '2027-01-01', ctx, { difficulty: (['easy', 'medium', 'hard'] as const)[i % 3] });
        const r = preflight(t, c.settings, c.export);
        if (r.ok) {
          if (attempt === 0) firstTry++;
          tried.length = 0;
          break;
        }
        tried.push(`seed ${c.seed} ${c.export.duration}s: ${r.reasons.join('; ')} (finish ${r.finishTime})`);
      }
      if (tried.length) failures.push(...tried);
    }
    expect(failures).toEqual([]);
    // regeneration is a safety net, not the normal path
    expect(firstTry).toBeGreaterThanOrEqual(Math.ceil(PER_TEMPLATE / 2));
  }, 300_000);
});

describe('generated videos carry no title text', () => {
  it.each([...V2_TEMPLATE_IDS, ...LEGACY_TEMPLATE_IDS].map((t) => [t]))('%s', (t) => {
    const c = buildCandidate(t, new Rng(77), '2027-01-01', new PlanningContext([], defaultGenerationConfig()));
    expect(c.settings.overlay.title).toBe('');
    expect(c.settings.overlay.subtitle).toBe('');
    expect(c.hook.length).toBeGreaterThan(0);
  });
});
