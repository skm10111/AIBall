import { useState } from 'react';
import { genApi } from '../export/genApi';
import { useGenStore } from '../store/useGenStore';
import { templateDef } from '../templates/catalog';
import type { RecordStatus } from '../types/generation';
import { Button } from '../components/ui';
import { act, todayStr, useData } from './common';

const DOT: Record<RecordStatus, string> = {
  planned: 'bg-sky-400',
  queued: 'bg-indigo-400',
  validating: 'bg-amber-400',
  rendering: 'bg-violet-400',
  rendered: 'bg-emerald-400',
  uploaded: 'bg-teal-300',
  failed: 'bg-rose-500',
  cancelled: 'bg-zinc-500',
  rejected: 'bg-zinc-600',
};

function ymd(d: Date): string {
  return todayStr(d);
}

export function CalendarView() {
  const now = new Date();
  const [month, setMonth] = useState(new Date(now.getFullYear(), now.getMonth(), 1));
  const [perDay, setPerDay] = useState(1);
  const [hideRejected, setHideRejected] = useState(true);
  const openRecord = useGenStore((s) => s.openRecord);
  // grid: Monday-first weeks covering the month
  const first = new Date(month);
  const offset = (first.getDay() + 6) % 7;
  const gridStart = new Date(first.getFullYear(), first.getMonth(), 1 - offset);
  const cells = Array.from({ length: 42 }, (_, i) => new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i));
  const from = ymd(cells[0]);
  const to = ymd(cells[41]);
  const { data } = useData(() => genApi.calendar(from, to), [from, to]);
  const today = todayStr();
  const label = month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

  return (
    <div className="mx-auto max-w-6xl p-6">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h2 className="mr-2 text-lg font-semibold">Generation Calendar</h2>
        <Button variant="ghost" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}>
          ←
        </Button>
        <span className="w-40 text-center font-medium">{label}</span>
        <Button variant="ghost" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>
          →
        </Button>
        <Button variant="ghost" onClick={() => setMonth(new Date(now.getFullYear(), now.getMonth(), 1))}>
          Today
        </Button>
        <div className="flex-1" />
        <label className="flex items-center gap-1 text-xs text-zinc-400">
          <input type="checkbox" checked={hideRejected} onChange={(e) => setHideRejected(e.target.checked)} /> Hide rejected / cancelled
        </label>
        <label className="text-xs text-zinc-400">
          “+ Plan” adds
          <select value={perDay} onChange={(e) => setPerDay(Number(e.target.value))} className="ml-1 rounded border border-white/10 bg-black/30 px-1 text-xs">
            {[1, 2, 3, 5].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>{' '}
          video(s)
        </label>
      </div>
      <div className="mb-2 flex flex-wrap gap-3 text-[11px] text-zinc-500">
        {(Object.keys(DOT) as RecordStatus[]).map((s) => (
          <span key={s} className="flex items-center gap-1 capitalize">
            <span className={`inline-block h-2 w-2 rounded-full ${DOT[s]}`} />
            {s}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1 text-xs">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
          <div key={d} className="px-1 pb-1 text-zinc-500">
            {d}
          </div>
        ))}
        {cells.map((c) => {
          const d = ymd(c);
          const items = (data?.days[d] ?? []).filter((x) => !hideRejected || (x.status !== 'rejected' && x.status !== 'cancelled'));
          const inMonth = c.getMonth() === month.getMonth();
          return (
            <div
              key={d}
              className={`group flex min-h-[110px] flex-col rounded-lg border p-1.5 ${d === today ? 'border-violet-500/60' : 'border-white/5'} ${inMonth ? 'bg-[#141823]' : 'bg-[#10131b] opacity-60'}`}
            >
              <div className="mb-1 flex items-center">
                <span className={d === today ? 'font-semibold text-violet-300' : 'text-zinc-400'}>{c.getDate()}</span>
                {d >= today && (
                  <button
                    className="ml-auto hidden text-[10px] text-zinc-500 hover:text-violet-300 group-hover:block"
                    title={`Plan ${perDay} unique video(s) for ${d}`}
                    onClick={() =>
                      void act(
                        () => genApi.createPlan({ name: `Day ${d}`, startDate: d, days: 1, perDay, mode: 'preplanned' }),
                        (r) => (r.shortfalls.length ? `${r.created} planned, ${r.shortfalls.length} shortfall(s)` : `${r.created} planned for ${d}`),
                      )
                    }
                  >
                    + Plan
                  </button>
                )}
              </div>
              <div className="flex flex-col gap-0.5">
                {items.slice(0, 5).map((x) => (
                  <button
                    key={x.id}
                    onClick={() => openRecord(x.id)}
                    className="flex items-center gap-1 truncate rounded px-1 text-left hover:bg-white/10"
                    title={`#${x.number} ${x.conceptName} — ${x.status}, novelty ${x.novelty}`}
                  >
                    <span className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${DOT[x.status]}`} />
                    <span className="truncate text-zinc-300">{templateDef(x.template)?.short ?? x.template}</span>
                  </button>
                ))}
                {items.length > 5 && <span className="px-1 text-zinc-500">+{items.length - 5} more</span>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
