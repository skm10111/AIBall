/** Reads the frozen race result out of a finished Power Quest / Smart Power Grid simulation. */
import { skill, isFinishBonus } from '../../simulations/power-quest/skills';
import type { PowerQuestSimulation } from '../../simulations/power-quest/simulation';
import type { CharKey, RaceOutcome } from '../types';
import { hashString } from './text';

export function extractOutcome(sim: PowerQuestSimulation, seed: number, videoSeconds: number): RaceOutcome {
  const key = (ci: number) => sim.cast[ci].key as CharKey;
  const n = sim.heroes.length;
  const arrived = [...Array(n).keys()].filter((i) => sim.heroes[i].arrived >= 0).sort((a, b) => sim.heroes[a].arrived - sim.heroes[b].arrived || a - b);
  const sorted = [...sim.calc].sort((a, b) => b.final - a.final || a.ci - b.ci);
  const powerRanking: RaceOutcome['powerRanking'] = [];
  sorted.forEach((c, i) => powerRanking.push({ who: key(c.ci), power: c.final, rank: i > 0 && c.final === sorted[i - 1].final ? powerRanking[i - 1].rank : i + 1 }));
  const finalPower: RaceOutcome['finalPower'] = {};
  const skills: RaceOutcome['skills'] = {};
  const legendary: RaceOutcome['legendary'] = {};
  const combos: RaceOutcome['combos'] = [];
  const conflicts: RaceOutcome['conflicts'] = [];
  const bonuses: RaceOutcome['bonuses'] = [];
  for (const c of sim.calc) {
    const k = key(c.ci);
    finalPower[k] = c.final;
    for (const st of c.steps) {
      if (isFinishBonus(st.skill.id)) bonuses.push({ who: k, name: 'First finish bonus' });
      if (st.activation === 'combo') combos.push({ who: k, skill: st.skill.name, partner: st.partner?.name ?? '' });
      if (st.activation === 'conflict') conflicts.push({ who: k, skill: st.skill.name, partner: st.partner?.name ?? '' });
    }
  }
  sim.heroes.forEach((h, i) => {
    const k = key(i);
    skills[k] = h.inv.map((q) => {
      const s = skill(q.id);
      return { id: s.id, name: s.name, rarity: s.rarity };
    });
    legendary[k] = skills[k]!.filter((s) => s.rarity === 'legendary' || s.rarity === 'mythical').length;
  });
  const events: RaceOutcome['events'] = [];
  for (const b of sim.bookLog)
    events.push({ t: Math.round(b.t * 10) / 10, text: `${sim.cast[b.hero].name} read ${b.book}${b.target !== undefined ? ` on ${sim.cast[b.target].name}` : ''}` });
  if (sim.firstFinish >= 0) events.push({ t: Math.round(sim.heroes[sim.firstFinish].arrived * 10) / 10, text: `${sim.cast[sim.firstFinish].name} reached the arena first` });
  const winners = sim.champion.map(key);
  // the standings when the black hole came (Smart Power Grid): what the break room talks about
  const br = (sim as { breakState?: { t: number; order: number[]; power: number[] } | null }).breakState;
  // the latest theft before it: somebody has a reason to complain in there
  const theft = br ? [...sim.bookLog].reverse().find((b) => b.book === 'theft' && b.outcome === 'done' && b.target !== undefined && b.t <= br.t) : undefined;
  const twins = [...new Set(sim.bookLog.filter((b) => b.book === 'twins' && b.outcome === 'done').map((b) => key(b.hero)))];
  const out: RaceOutcome = {
    seed,
    participants: sim.cast.map((c) => c.key as CharKey),
    finishOrder: arrived.map(key),
    firstFinisher: sim.firstFinish >= 0 ? key(sim.firstFinish) : null,
    powerRanking,
    winners,
    finalPower,
    skills,
    combos,
    conflicts,
    bonuses,
    mvp: sim.mvp && winners.length ? { who: winners[0], skill: sim.mvp.skill.name, rarity: sim.mvp.skill.rarity } : null,
    legendary,
    events,
    ...(br
      ? {
          breakRoom: {
            t: Math.round(br.t * 100) / 100,
            order: br.order.map(key),
            power: Object.fromEntries(br.power.map((p, i) => [key(i), p])),
            ...(theft ? { theft: { by: key(theft.hero), from: key(theft.target!) } } : {}),
          },
        }
      : {}),
    ...(twins.length ? { twins } : {}),
    videoSeconds: Math.round(videoSeconds * 100) / 100,
    fingerprint: '',
  };
  out.fingerprint = outcomeFingerprint(out);
  return out;
}

/** a short hash of everything that makes the result (same race = same fingerprint) */
export function outcomeFingerprint(o: RaceOutcome): string {
  const core = JSON.stringify([o.seed, o.finishOrder, o.powerRanking, o.winners, Object.entries(o.skills).map(([k, v]) => [k, v!.map((s) => s.id)])]);
  return hashString(core).toString(16).padStart(8, '0');
}
