/**
 * Auto Studio from the command line (no UI, no scheduler — runs once and exits), e.g.
 *   npm run generate -- --count 3 --render                   3 unique videos for today, rendered now
 *   npm run generate -- --days 30 --per-day 2 --plan-only    a 30-day plan (draft, review it in the app)
 *   npm run generate -- --today --per-day 3                  plan + queue today's videos (no render)
 *   npm run generate -- --render-plan <planId>               approve a plan and render all of it
 *   npm run generate -- --resume                             continue the persistent render queue
 * Options: --template <id>  --min-novelty <0-100>  --start YYYY-MM-DD  --mode adaptive  --seed <n>
 */
import { generationStore, queueRunner } from '../server/generation/service';
import { createPlan, todayLocal } from '../server/generation/planner';
import { approvePlan } from '../server/generation/operations';
import { isConnected, getAccessToken } from '../server/google-drive/oauth';
import { DriveClient } from '../server/google-drive/driveClient';
import { UploadManager } from '../server/google-drive/uploads';
import { TEMPLATE_IDS, type TemplateId } from '../src/types/settings';
import type { GenerationRecord } from '../src/types/generation';

const argv = process.argv.slice(2);
const has = (n: string) => argv.includes(`--${n}`);
const val = (n: string) => {
  const i = argv.indexOf(`--${n}`);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : undefined;
};
const num = (n: string) => (val(n) !== undefined ? Number(val(n)) : undefined);

function fail(msg: string): never {
  console.error(`\n  ${msg}\n`);
  process.exit(1);
}

if (has('help') || argv.length === 0) {
  console.log(`
  Physics Studio — generate unique videos

  --count <n>          plan n videos for today (or --start) and queue them
  --days <d>           plan d days            --per-day <n>   videos per day (default 1)
  --today              plan today only        --start <date>  first day (YYYY-MM-DD, default today)
  --plan-only          create a draft plan only (approve it in the app)
  --render             render the queue after planning
  --render-plan <id>   approve the plan and render it
  --resume             render whatever is in the persistent queue
  --template <id>      restrict to one template (${TEMPLATE_IDS.length} available)
  --min-novelty <n>    minimum novelty for this run (default from settings, normally 75)
  --mode adaptive      adaptive plan (only the first day is generated now)
  --seed <n>           plan seed (reproducible plans)
`);
  process.exit(0);
}

const template = val('template') as TemplateId | undefined;
if (template && !TEMPLATE_IDS.includes(template)) fail(`--template must be one of: ${TEMPLATE_IDS.join(', ')}`);
const minNovelty = num('min-novelty');
if (minNovelty !== undefined && !(minNovelty >= 0 && minNovelty <= 100)) fail('--min-novelty must be 0–100');
const start = val('start') ?? todayLocal();
if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) fail('--start must be YYYY-MM-DD');

const store = generationStore();
let wantRender = has('render') || has('resume') || has('render-plan');

function row(r: GenerationRecord): string {
  return `  #${String(r.number).padStart(4)}  ${r.date}  ${r.template.padEnd(16)} ${r.conceptName.slice(0, 44).padEnd(44)} novelty ${r.novelty.score.toFixed(1)}`;
}

// ---- planning ---------------------------------------------------------------------------------------------
const count = num('count');
const days = has('today') ? 1 : (num('days') ?? (count !== undefined ? 1 : undefined));
if (days !== undefined) {
  const perDay = count ?? num('per-day') ?? 1;
  if (!(days >= 1 && perDay >= 1)) fail('--days / --per-day / --count must be positive');
  const planOnly = has('plan-only');
  const t0 = Date.now();
  const out = createPlan(store, {
    startDate: start,
    days,
    perDay,
    mode: val('mode') === 'adaptive' ? 'adaptive' : 'preplanned',
    template,
    minNovelty,
    approve: !planOnly,
    seed: num('seed'),
  });
  console.log(`\n  Plan ${out.plan.id} "${out.plan.name}" — ${out.records.length} concept(s) in ${((Date.now() - t0) / 1000).toFixed(1)} s${planOnly ? ' (draft: approve it in Auto Studio)' : ', queued'}\n`);
  for (const r of out.records) console.log(row(r));
  if (out.shortfalls.length) {
    console.log(`\n  ${out.shortfalls.length} slot(s) could not reach the minimum novelty (${out.plan.minNovelty}) — not lowered:`);
    for (const s of out.shortfalls.slice(0, 20)) console.log(`    ${s.date} slot ${s.slot}: ${s.reason}`);
  }
  if (planOnly) wantRender = false;
}

if (has('render-plan')) {
  const id = val('render-plan');
  if (!id) fail('--render-plan needs a plan id');
  console.log(`\n  Approved ${approvePlan(store, id)} video(s) of plan ${id}`);
}

// ---- rendering --------------------------------------------------------------------------------------------
if (wantRender) {
  const cfg = store.config();
  const uploads = new UploadManager(() => new DriveClient({ getToken: getAccessToken }), undefined, () => {});
  const runner = queueRunner({
    startUpload: cfg.autoUpload ? (file) => (isConnected() ? uploads.start(file) : null) : undefined,
    uploadStatus: (id) => uploads.get(id),
    onChange: (event, data) => {
      if (event === 'queue') {
        const p = data as { currentId: string; phase: string; progress: number; etaSec: number; remaining: number };
        if (p.currentId) process.stdout.write(`\r  ${p.phase.padEnd(10)} ${(p.progress * 100).toFixed(0).padStart(3)}%  ETA ${p.etaSec >= 0 ? `${Math.round(p.etaSec)} s` : '…'}  (${p.remaining} left)     `);
      } else {
        const r = data as GenerationRecord;
        const last = r.log[r.log.length - 1]?.message ?? '';
        if (['rendered', 'failed', 'cancelled', 'uploaded'].includes(r.status) || last.startsWith('Preflight') || last.startsWith('Regenerated')) {
          process.stdout.write(`\r${' '.repeat(70)}\r`);
          console.log(`  #${r.number} ${r.status.padEnd(9)} ${last}${r.output && r.status === 'rendered' ? `\n           → ${r.output.video}` : ''}`);
        }
      }
    },
  });
  const pending = store.read('queue').items.length;
  if (!pending) console.log('\n  The render queue is empty.');
  else {
    console.log(`\n  Rendering ${pending} queued video(s)… (Ctrl+C stops; the queue resumes with --resume)\n`);
    let stopping = false;
    process.on('SIGINT', () => {
      if (stopping) process.exit(130);
      stopping = true;
      console.log('\n  Stopping after cancelling the current video…');
      runner.pause();
      runner.cancelCurrent();
    });
    runner.start();
    await runner.idle();
    // wait for uploads started by this run
    for (;;) {
      const busy = store.records().filter((r) => r.upload.status === 'uploading' && uploads.get(r.upload.jobId)?.status === 'uploading');
      if (!busy.length) break;
      process.stdout.write(`\r  waiting for ${busy.length} upload(s)…   `);
      await new Promise((r) => setTimeout(r, 1500));
    }
    const recs = store.records();
    const c = (s: string) => recs.filter((r) => r.status === s).length;
    console.log(`\n  Done. rendered ${c('rendered')} · uploaded ${c('uploaded')} · failed ${c('failed')} · still queued ${store.read('queue').items.length}\n`);
  }
}
