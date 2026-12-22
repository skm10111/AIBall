/**
 * Development check: run many Power Quest races (the physics Smart Power Grid shares) under the physics
 * probe and report direction reversals by cause and other anomalies. Nothing is rendered or saved.
 *
 *   npx tsx scripts/physics-check.ts [races=100] [firstSeed=1] [--details]
 */
import { createSimulation } from '../src/simulations/registry';
import { defaultTemplateSettings } from '../src/settings/defaults';
import { cinemaPreset } from '../src/engine/presentation/profiles';
import { probeRace, type Reversal } from '../src/simulations/power-quest/physicsProbe';
import type { PowerQuestSimulation } from '../src/simulations/power-quest/simulation';

const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const races = Number(args[0] ?? 100);
const first = Number(args[1] ?? 1);
const details = process.argv.includes('--details');
const aspects = ['9:16', '16:9', '1:1'] as const;

const total = { attempted: 0, completed: 0, invalid: 0, outOfBounds: 0, kicks: 0, kicksUphill: 0, maxSpeed: 0, maxPenetration: 0 };
const byCause: Record<string, number> = {};
const unexplained: Reversal[] = [];
const started = Date.now();
for (let seed = first; seed < first + races; seed++) {
  const st = defaultTemplateSettings('power-quest');
  st.params = { ...st.params, seed, initialBalls: 4 };
  st.cinema = cinemaPreset('cinematic');
  const sim = createSimulation('power-quest', st, aspects[seed % 3], 125) as unknown as { inner: PowerQuestSimulation; advanceToStep(n: number): void };
  const s = probeRace(sim);
  total.attempted++;
  if (s.completed) total.completed++;
  if (s.invalid) total.invalid++;
  total.outOfBounds += s.outOfBounds;
  total.kicks += s.kicks;
  total.kicksUphill += s.kicksUphill;
  total.maxSpeed = Math.max(total.maxSpeed, Math.round(s.maxSpeed));
  total.maxPenetration = Math.max(total.maxPenetration, Math.round(s.maxPenetration * 10) / 10);
  for (const [k, v] of Object.entries(s.byCause)) byCause[k] = (byCause[k] ?? 0) + (v ?? 0);
  unexplained.push(...s.reversals.filter((r) => r.cause === 'unexplained'));
  if (details) console.log(`seed ${seed}: ${s.completed ? 'completed' : 'INCOMPLETE'} reversals ${JSON.stringify(s.byCause)} kicks ${s.kicks}`);
}
const legit = Object.entries(byCause)
  .filter(([k]) => k !== 'unexplained' && k !== 'anti-stuck rule')
  .reduce((a, [, v]) => a + v, 0);
console.log(
  JSON.stringify(
    {
      ...total,
      legitimateReversals: legit,
      antiStuckReversals: byCause['anti-stuck rule'] ?? 0,
      unexplainedReversals: byCause.unexplained ?? 0,
      byCause,
      seconds: Math.round((Date.now() - started) / 1000),
    },
    null,
    2,
  ),
);
for (const r of unexplained.slice(0, 10)) console.log('UNEXPLAINED', JSON.stringify(r));
process.exit((byCause.unexplained ?? 0) + (byCause['anti-stuck rule'] ?? 0) + total.invalid > 0 ? 1 : 0);
