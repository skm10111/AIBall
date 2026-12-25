/**
 * Capacity check: plans N consecutive days (default 1,825 = five years, one video a day) with the real
 * planner, a lifetime uniqueness window and the configured novelty minimum, and reports how many
 * distinct concepts it actually found — measured, not a theoretical count of parameter combinations.
 *
 *   npm run capacity                       # 1825 days, lifetime window, default novelty minimum
 *   npm run capacity -- --days 365 --novelty 80
 *
 * Planning only (no preflight / rendering): it shows how many structurally different concepts exist
 * before any physics check. Nothing is written to data/.
 */
import { Rng } from '../src/utils/random';
import { PlanningContext, addDays, pickForSlot, recordFromCandidate } from '../server/generation/planner';
import { defaultGenerationConfig } from '../server/generation/store';
import type { TemplateId } from '../src/types/settings';

function arg(name: string, def: number): number {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? Number(process.argv[i + 1]) : def;
}

const days = arg('days', 1825);
const cfg = { ...defaultGenerationConfig(), window: 'lifetime' as const };
cfg.minNovelty = arg('novelty', cfg.minNovelty);
const ctx = new PlanningContext([], cfg);
const rng = new Rng(arg('seed', 20270101));
const start = '2027-01-01';
const fps = new Set<string>();
const exact = new Set<string>();
const perTemplate = new Map<TemplateId, number>();
const shortfalls: string[] = [];
const t0 = Date.now();
for (let d = 0; d < days; d++) {
  const date = addDays(start, d);
  const r = pickForSlot(date, 0, rng, ctx, { minNovelty: cfg.minNovelty });
  if (!r.candidate) {
    shortfalls.push(`${date}: ${r.shortfall?.reason}`);
    continue;
  }
  const rec = recordFromCandidate(r.candidate, d + 1, date, 0, 'capacity', 'planned');
  ctx.add(rec);
  fps.add(rec.structuralFingerprint);
  exact.add(rec.exactHash);
  perTemplate.set(rec.template, (perTemplate.get(rec.template) ?? 0) + 1);
  if ((d + 1) % 250 === 0) console.log(`  ${d + 1} days planned, ${fps.size} distinct structures, ${shortfalls.length} shortfalls (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
}
console.log(`\nDays requested:            ${days}`);
console.log(`Concepts planned:          ${days - shortfalls.length}`);
console.log(`Distinct structures:       ${fps.size} (lifetime window: no structural duplicate allowed)`);
console.log(`Distinct exact concepts:   ${exact.size}`);
console.log(`Novelty minimum:           ${cfg.minNovelty} (never lowered)`);
console.log(`Shortfalls:                ${shortfalls.length}${shortfalls.length ? ` (first: ${shortfalls[0]})` : ''}`);
console.log('Per template:', [...perTemplate.entries()].sort((a, b) => b[1] - a[1]).map(([t, n]) => `${t} ${n}`).join(', '));
process.exitCode = shortfalls.length ? 1 : 0;
