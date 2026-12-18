import { describe, expect, it } from 'vitest';
import { createSimulation } from '../src/simulations/registry';
import { PHYSICS_HZ } from '../src/engine/physics/world';
import { Rng } from '../src/utils/random';
import { PlanningContext, buildCandidate, chooseDuration } from '../server/generation/planner';
import { defaultGenerationConfig } from '../server/generation/store';
import { templateDef } from '../src/templates/catalog';
import { parseRounds } from '../src/simulations/tournament/rounds';

describe('tournament rounds', () => {
  it('generated tournaments have 2–3 rounds, long rounds, an animated card per round and a champion', () => {
    for (const seed of [99, 4242, 7]) {
      const c = buildCandidate('tournament', new Rng(seed), '2027-01-01', new PlanningContext([], defaultGenerationConfig()));
      const rounds = parseRounds((c.settings.params as { roundSequence: string }).roundSequence);
      expect(rounds.length).toBeGreaterThanOrEqual(2);
      expect(rounds.length).toBeLessThanOrEqual(3);
      const sim = createSimulation('tournament', c.settings, c.export.aspect, c.export.duration);
      const plays: number[] = [];
      let playStart = -1;
      const kinds = new Set<string>();
      for (let s = 0; s < c.export.duration * PHYSICS_HZ; s++) {
        sim.step();
        if (s % 240 === 0) sim.drainSoundEvents();
        const h = sim.hud?.();
        if (h?.roundCard) kinds.add(h.roundCard.kind);
        const playing = !h?.pick && !h?.roundCard;
        if (playing && playStart < 0) playStart = sim.time;
        if (!playing && playStart >= 0) {
          plays.push(sim.time - playStart);
          playStart = -1;
        }
        if (sim.result?.()) break;
      }
      if (playStart >= 0) plays.push(sim.time - playStart);
      expect(sim.result?.(), `seed ${seed}`).toBeTruthy();
      expect(kinds.has('intro')).toBe(true);
      expect(kinds.has('result')).toBe(true);
      expect(plays.length).toBe(rounds.length);
      for (const p of plays) expect(p, `seed ${seed} rounds ${plays.map((x) => x.toFixed(1)).join(', ')}`).toBeGreaterThan(22);
    }
  });

  it('video length follows the number of rounds, and a template minimum beats the generator maximum', () => {
    const cfg = defaultGenerationConfig();
    const def = templateDef('tournament');
    const two = def.durationFor!({ ...def.defaults, roundSequence: 'race,plinko', roundTime: 34 } as never);
    const three = def.durationFor!({ ...def.defaults, roundSequence: 'race,plinko,maze', roundTime: 34 } as never);
    expect(three[0]).toBeGreaterThan(two[0] + 30);
    const d = chooseDuration(new Rng(1), 'tournament', cfg, { ...def.defaults, roundSequence: 'race,plinko', roundTime: 34 });
    expect(d).toBeGreaterThanOrEqual(two[0]);
    expect(d).toBeLessThanOrEqual(two[1]);
    expect(cfg.durationMax).toBeLessThan(two[0]);
  });
});
