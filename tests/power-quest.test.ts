import { describe, expect, it } from 'vitest';
import { calculate, effectFor, mvpSkill, potential, RARITIES, skill, SKILLS } from '../src/simulations/power-quest/skills';
import { createSimulation } from '../src/simulations/registry';
import { defaultTemplateSettings } from '../src/settings/defaults';
import { cinemaPreset } from '../src/engine/presentation/profiles';
import { planPresentation } from '../src/engine/presentation/plan';
import type { PowerQuestSimulation } from '../src/simulations/power-quest/simulation';
import type { AspectRatio } from '../src/types/settings';

describe('power quest skills', () => {
  it('has 110 distinct skills in five rarities with valid combo / conflict partners', () => {
    expect(SKILLS.length).toBe(110);
    expect(new Set(SKILLS.map((s) => s.id)).size).toBe(110);
    expect(new Set(SKILLS.map((s) => s.name)).size).toBe(110);
    const count = (r: string) => SKILLS.filter((s) => s.rarity === r).length;
    expect(RARITIES.map(count)).toEqual([33, 26, 22, 20, 9]);
    for (const s of SKILLS) {
      if (s.combo) expect(() => skill(s.combo!.with)).not.toThrow();
      if (s.conflict) expect(() => skill(s.conflict!.with)).not.toThrow();
    }
  });

  it('applies skills in collection order, with combos, conflicts and the Harmony Charm ward', () => {
    // 50 +20 = 70; ×1.5 = 105; Phoenix Rebirth after Flame Spirit: ×4 = 420
    const a = calculate(['ember-spark', 'flame-spirit', 'phoenix-rebirth'], 50);
    expect(a.steps.map((s) => s.after)).toEqual([70, 105, 420]);
    expect(a.steps[2].activation).toBe('combo');
    // the order matters: Phoenix first is a plain ×2
    expect(calculate(['phoenix-rebirth', 'flame-spirit'], 50).steps[0].activation).toBe('normal');
    // conflict: Frozen Heart held → Phoenix Rebirth ×0.75
    const c = calculate(['frozen-heart', 'phoenix-rebirth'], 50);
    expect(c.steps[1].activation).toBe('conflict');
    expect(c.final).toBe(Math.round(Math.round(50 * 1.4) * 0.75));
    // ward: Harmony Charm blocks the conflict
    const w = calculate(['harmony-charm', 'frozen-heart', 'phoenix-rebirth'], 50);
    expect(w.steps[2].activation).toBe('warded');
    expect(w.final).toBe(Math.round(Math.round((50 + 8) * 1.4) * 2));
    // percentages and subtraction; power never goes negative
    expect(calculate(['thunder-clap'], 100).final).toBe(125);
    expect(calculate(['undertow', 'undertow'], 10).final).toBe(0);
  });

  it('previews only combinations that are possible with what is held', () => {
    expect(potential(skill('phoenix-rebirth'), new Set(['flame-spirit']))?.kind).toBe('combo');
    expect(potential(skill('phoenix-rebirth'), new Set(['frozen-heart']))?.kind).toBe('conflict');
    expect(potential(skill('phoenix-rebirth'), new Set(['ember-spark']))).toBeNull();
    expect(effectFor(skill('phoenix-rebirth'), new Set()).activation).toBe('normal');
  });

  it('picks the MVP by recalculating without each skill; a common skill can be MVP', () => {
    // Static Charge enables the Thunder God combo (×3.5 instead of ×2)
    const ids = ['static-charge', 'fire-fist', 'thunder-god'];
    const m = mvpSkill(ids, 50)!;
    const actual = calculate(ids, 50).final;
    for (let i = 0; i < ids.length; i++) {
      const without = calculate(ids.filter((_, j) => j !== i), 50).final;
      expect(m.contribution).toBeGreaterThanOrEqual(actual - without);
    }
    // Thunder God (×3.5 through its combo with Static Charge) adds the most here
    expect(m.skill.id).toBe('thunder-god');
    expect(m.activation).toBe('combo');
    expect(m.partner?.id).toBe('static-charge');
    expect(m.immediate).toBe(calculate(ids, 50).steps[2].after - calculate(ids, 50).steps[2].before);
    // a common skill is MVP when it matters most: Harmony Charm blocks Void Emperor's ×0.6 curse
    const wardIds = ['harmony-charm', 'holy-light', 'void-emperor'];
    const ward = mvpSkill(wardIds, 50)!;
    expect(ward.skill.id).toBe('harmony-charm');
    expect(ward.skill.rarity).toBe('common');
    expect(ward.prevents.map((s) => s.id)).toEqual(['void-emperor']);
    expect(ward.contribution).toBe(calculate(wardIds, 50).final - calculate(wardIds.slice(1), 50).final);
    // nothing positive → no MVP
    expect(mvpSkill(['undertow'], 10)).toBeNull();
    expect(mvpSkill([], 50)).toBeNull();
  });
});

function run(seed: number, aspect: AspectRatio, duration: number) {
  const st = defaultTemplateSettings('power-quest');
  st.params = { ...st.params, seed };
  st.cinema = cinemaPreset('cinematic');
  st.overlay.countdown = true;
  const sim = createSimulation('power-quest', st, aspect, duration) as unknown as { inner: PowerQuestSimulation; advanceToStep(n: number): void; result(): unknown };
  sim.advanceToStep(Math.round(duration * 240));
  return { sim, inner: sim.inner, st };
}

describe('power quest episodes', () => {
  it.each([
    [11, '9:16' as AspectRatio, 125],
    [12, '16:9' as AspectRatio, 125],
  ])('seed %i %s %is: real collections, a correct ceremony, champion by power and an MVP', (seed, aspect, duration) => {
    const { inner } = run(seed, aspect, duration);
    expect(inner.forcedArrivals).toBe(0);
    for (const h of inner.heroes) {
      // books can move a skill (Theft) or add one (Twins)
      expect(h.inv.length, h.comp.name).toBeGreaterThanOrEqual(3);
      expect(h.inv.length, h.comp.name).toBeLessThanOrEqual(11);
      // one skill per fork at most
      expect(h.forks.size).toBeLessThanOrEqual(inner.forks.length);
    }
    // the ceremony recalculates exactly what was collected, in collection order
    // (plus the first-finish bonus, applied last, for the first ball into the arena)
    const first = [...inner.heroes.keys()].sort((a, b) => inner.heroes[a].arrived - inner.heroes[b].arrived)[0];
    expect(inner.firstFinish).toBe(first);
    for (const c of inner.calc) {
      const h = inner.heroes[c.ci];
      const ids = [...h.inv.map((q) => q.id), ...(c.ci === first ? ['first-finish'] : [])];
      expect(c.steps.map((s) => s.skill.id)).toEqual(ids);
      expect(c.final).toBe(calculate(ids, inner.p.startPower).final);
      if (c.ci === first) expect(c.steps[c.steps.length - 1].after - c.steps[c.steps.length - 1].before).toBe(100);
    }
    const best = Math.max(...inner.calc.map((c) => c.final));
    for (const ci of inner.champion) expect(inner.calc.find((c) => c.ci === ci)!.final).toBe(best);
    const champIds = inner.powerIds(inner.champion[0]);
    expect(inner.mvp?.skill.id ?? null).toBe(mvpSkill(champIds, inner.p.startPower)?.skill.id ?? null);
    // reveal timing stays readable: simple ≥ 0.8 s, important ≥ 1.5 s
    expect(inner.revealScale).toBeGreaterThanOrEqual(0.88);
    expect(inner.result()?.winner).toBeTruthy();
    // the result is declared as the champion is revealed (no dead time before the result banner)
    expect(Math.abs((inner.result() as { finishTime: number }).finishTime - inner.ceremonyEnd)).toBeLessThan(0.05);
  });

  it('places 3–5 different magic books, never at the last fork; books never enter the calculation', () => {
    for (const seed of [11, 12, 21]) {
      const { inner } = run(seed, '9:16', 125);
      const ids = inner.bookSpots.map((b) => b.book.id);
      expect(ids.length).toBeGreaterThanOrEqual(3);
      expect(ids.length).toBeLessThanOrEqual(5);
      expect(new Set(ids).size).toBe(ids.length);
      for (const b of inner.bookSpots) expect(b.fork).toBeLessThan(inner.forks.length - 1);
      // no Twins copy outlives the course, and only skills (and the first-finish bonus) are calculated
      expect(inner.clones.length).toBe(0);
      for (const c of inner.calc) for (const st of c.steps) expect(st.skill.id).not.toMatch(/^book/);
    }
  });

  it('varies the course; places Free Fall / theme orbs mid-stretch; keeps dialogs rare', () => {
    const flavours = new Set<string>();
    for (const seed of [11, 12, 21, 40]) {
      const { inner } = run(seed, '9:16', 125);
      flavours.add(inner.flavour);
      expect(inner.specials.filter((q) => q.kind === 'freefall').length).toBeLessThanOrEqual(1);
      const themes = inner.specials.filter((q) => q.kind === 'theme').length;
      expect(themes).toBeGreaterThanOrEqual(1);
      expect(themes).toBeLessThanOrEqual(2);
      // between two forks, never on the course before the first fork or in the final stretch
      for (const q of inner.specials) {
        expect(q.y).toBeGreaterThan(inner.forks[0].bottomY);
        expect(q.y).toBeLessThan(inner.forks[inner.forks.length - 1].topY);
      }
      // a free fall never leaves a ball stuck or skipping the arena
      expect(inner.forcedArrivals).toBe(0);
      // dialogs: at most 5, at least 6 s apart, each line kind once
      expect(inner.dialogs.length).toBeLessThanOrEqual(5);
      for (let i = 1; i < inner.dialogs.length; i++) expect(inner.dialogs[i].t - inner.dialogs[i - 1].t).toBeGreaterThanOrEqual(6);
    }
    expect(flavours.size).toBeGreaterThanOrEqual(2);
  });

  it('is deterministic', () => {
    const ra = run(21, '9:16', 125).inner;
    const rb = run(21, '9:16', 125).inner;
    expect(ra.collections()).toEqual(rb.collections());
    expect(ra.bookLog).toEqual(rb.bookLog);
    expect(ra.dialogs).toEqual(rb.dialogs);
    expect([ra.freeFallAt, ra.themeIdx]).toEqual([rb.freeFallAt, rb.themeIdx]);
  });

  it('exports close to the requested 2–3 minute length', () => {
    for (const [seed, d] of [
      [31, 125],
      [32, 150],
    ] as const) {
      const st = defaultTemplateSettings('power-quest');
      st.params = { ...st.params, seed, skillTarget: d >= 150 ? 7 : 6 };
      st.cinema = cinemaPreset('cinematic');
      st.overlay.countdown = true;
      const { plan } = planPresentation({ template: 'power-quest', settings: st, aspect: '9:16', duration: d });
      expect(plan.finalDuration, `seed ${seed}`).toBeGreaterThan(d - 3);
      expect(plan.finalDuration, `seed ${seed}`).toBeLessThanOrEqual(d + 0.01);
    }
  });
});
