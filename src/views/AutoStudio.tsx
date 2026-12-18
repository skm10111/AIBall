import { useState } from 'react';
import { genApi, type RecordLite } from '../export/genApi';
import { useGenStore } from '../store/useGenStore';
import { useJobStore } from '../store/useJobStore';
import { TEMPLATE_IDS } from '../types/settings';
import type { GenerationPlan } from '../types/generation';
import { Button } from '../components/ui';
import { EditRecordDialog } from './EditRecordDialog';
import { Card, ConfirmDelete, Empty, NoveltyBadge, QueueControls, StatusBadge, act, addDaysStr, deleteMessage, templateName, todayStr, useData } from './common';

const DAY_PRESETS = [7, 30, 90, 180, 365];
const PER_DAY_PRESETS = [1, 2, 3, 5];

function PlanCreator({ onCreated }: { onCreated: (id: string) => void }) {
  const [start, setStart] = useState(addDaysStr(todayStr(), 1));
  const [days, setDays] = useState(7);
  const [perDay, setPerDay] = useState(1);
  const [mode, setMode] = useState<'preplanned' | 'adaptive'>('preplanned');
  const [template, setTemplate] = useState('');
  const [minNovelty, setMinNovelty] = useState<number | ''>('');
  const [name, setName] = useState('');
  const [approveNow, setApproveNow] = useState(false);
  const [busy, setBusy] = useState(false);
  const notify = useJobStore((s) => s.notify);
  const chip = (active: boolean) =>
    `rounded-md border px-2 py-0.5 text-xs ${active ? 'border-violet-500/60 bg-violet-500/20 text-white' : 'border-white/10 bg-white/5 text-zinc-400 hover:text-zinc-200'}`;
  const input = 'mt-1 block rounded-md border border-white/10 bg-black/30 px-2 py-1 text-sm text-zinc-100';

  const create = async () => {
    setBusy(true);
    const r = await act(
      () =>
        genApi.createPlan({
          name,
          startDate: start,
          days,
          perDay,
          mode,
          template: template || undefined,
          minNovelty: minNovelty === '' ? undefined : minNovelty,
          approve: approveNow,
        }),
      (r) => `Planned ${r.created} concept${r.created === 1 ? '' : 's'}${mode === 'adaptive' ? ' (first day — later days are generated when you press “Generate next”)' : ''}`,
    );
    setBusy(false);
    if (r) {
      if (r.shortfalls.length) notify('warn', `${r.shortfalls.length} slot(s) could not reach the minimum novelty; they are listed with the plan (the threshold was not lowered).`);
      onCreated(r.plan.id);
    }
  };

  return (
    <Card title="New plan">
      <div className="flex flex-col gap-3 text-xs text-zinc-400">
        <div>
          Days
          <div className="mt-1 flex flex-wrap items-center gap-1">
            {DAY_PRESETS.map((d) => (
              <button key={d} className={chip(days === d)} onClick={() => setDays(d)}>
                {d}
              </button>
            ))}
            <input
              type="number"
              min={1}
              max={3650}
              value={days}
              onChange={(e) => setDays(Math.max(1, Number(e.target.value) || 1))}
              className="w-20 rounded-md border border-white/10 bg-black/30 px-2 py-0.5 text-sm text-zinc-100"
              title="Custom"
            />
          </div>
        </div>
        <div>
          Videos per day
          <div className="mt-1 flex flex-wrap items-center gap-1">
            {PER_DAY_PRESETS.map((d) => (
              <button key={d} className={chip(perDay === d)} onClick={() => setPerDay(d)}>
                {d}
              </button>
            ))}
            <input
              type="number"
              min={1}
              max={50}
              value={perDay}
              onChange={(e) => setPerDay(Math.max(1, Number(e.target.value) || 1))}
              className="w-16 rounded-md border border-white/10 bg-black/30 px-2 py-0.5 text-sm text-zinc-100"
              title="Custom"
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-3">
          <label>
            Start date
            <input type="date" value={start} onChange={(e) => setStart(e.target.value)} className={input} />
          </label>
          <label>
            Mode
            <select value={mode} onChange={(e) => setMode(e.target.value as 'preplanned' | 'adaptive')} className={input}>
              <option value="preplanned">Pre-planned (all now)</option>
              <option value="adaptive">Adaptive (day by day)</option>
            </select>
          </label>
          <label>
            Min novelty
            <input
              type="number"
              min={0}
              max={100}
              placeholder="default"
              value={minNovelty}
              onChange={(e) => setMinNovelty(e.target.value === '' ? '' : Number(e.target.value))}
              className={`${input} w-24`}
            />
          </label>
        </div>
        <div className="flex flex-wrap gap-3">
          <label>
            Template
            <select value={template} onChange={(e) => setTemplate(e.target.value)} className={`${input} w-48`}>
              <option value="">Any (smart mix)</option>
              {TEMPLATE_IDS.map((t) => (
                <option key={t} value={t}>
                  {templateName(t)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex-1">
            Name (optional)
            <input value={name} onChange={(e) => setName(e.target.value)} className={`${input} w-full`} />
          </label>
        </div>
        <label className="flex items-center gap-2 text-sm text-zinc-300">
          <input type="checkbox" checked={approveNow} onChange={(e) => setApproveNow(e.target.checked)} /> Approve and queue immediately (skip review)
        </label>
        <div className="flex items-center gap-3">
          <Button variant="primary" disabled={busy} onClick={() => void create()}>
            {busy ? 'Planning…' : `Plan ${days * perDay} video${days * perDay === 1 ? '' : 's'}`}
          </Button>
          <span className="text-zinc-500">
            {start} → {addDaysStr(start, days - 1)}
          </span>
        </div>
      </div>
    </Card>
  );
}

function PlanRow({ p, selected, onSelect }: { p: GenerationPlan; selected: boolean; onSelect: () => void }) {
  const end = addDaysStr(p.startDate, p.days - 1);
  const adaptivePending = p.mode === 'adaptive' && p.generatedThrough < end && p.status !== 'cancelled';
  const [deleting, setDeleting] = useState(false);
  return (
    <div onClick={onSelect} className={`cursor-pointer rounded-lg border px-3 py-2 ${selected ? 'border-violet-500/50 bg-violet-500/10' : 'border-white/5 hover:bg-white/5'}`}>
      <div className="flex items-center gap-2">
        <span className="truncate text-sm font-medium">{p.name}</span>
        <span className="rounded bg-white/5 px-1.5 text-[10px] capitalize text-zinc-400">{p.status}</span>
        <span className="rounded bg-white/5 px-1.5 text-[10px] text-zinc-400">{p.mode}</span>
      </div>
      <div className="text-xs text-zinc-500">
        {p.recordIds.length} concepts · {p.startDate} → {end} · min novelty {p.minNovelty}
        {p.shortfalls.length ? <span className="text-amber-300"> · {p.shortfalls.length} shortfall(s)</span> : null}
      </div>
      {selected && (
        <div className="mt-2 flex flex-wrap gap-1.5" onClick={(e) => e.stopPropagation()}>
          {p.status === 'draft' && (
            <Button
              variant="primary"
              className="!px-2 !py-0.5 text-xs"
              onClick={() =>
                void act(
                  () => genApi.planAction<{ queued: number }>(p.id, 'approve'),
                  (r) => `Queued ${r.queued} video(s)`,
                )
              }
            >
              Approve all & queue
            </Button>
          )}
          {adaptivePending && (
            <>
              <Button
                className="!px-2 !py-0.5 text-xs"
                onClick={() =>
                  void act(
                    () => genApi.planAction<{ created: number }>(p.id, 'advance', { days: 1 }),
                    (r) => `Generated ${r.created} concept(s)`,
                  )
                }
              >
                Generate next day
              </Button>
              <Button
                className="!px-2 !py-0.5 text-xs"
                onClick={() =>
                  void act(
                    () => genApi.planAction<{ created: number }>(p.id, 'advance', { days: 7 }),
                    (r) => `Generated ${r.created} concept(s)`,
                  )
                }
              >
                Next 7 days
              </Button>
            </>
          )}
          {p.status !== 'cancelled' && (
            <Button
              variant="ghost"
              className="!px-2 !py-0.5 text-xs"
              onClick={() => {
                if (confirm('Cancel this plan? Planned and queued videos are cancelled; rendered videos are kept.'))
                  void act(
                    () => genApi.planAction<{ cancelled: number }>(p.id, 'cancel'),
                    (r) => `Cancelled ${r.cancelled} video(s)`,
                  );
              }}
            >
              Cancel plan
            </Button>
          )}
          <Button variant="ghost" className="!px-2 !py-0.5 text-xs text-rose-300" onClick={() => setDeleting(true)}>
            Delete plan
          </Button>
        </div>
      )}
      {deleting && (
        <div onClick={(e) => e.stopPropagation()}>
          <ConfirmDelete
            title={`Delete plan “${p.name}”?`}
            message={`The plan and its ${p.recordIds.length} video record(s) are removed from the history and the queue, including rendered ones.`}
            onConfirm={(files) => act(() => genApi.deletePlan(p.id, files), deleteMessage)}
            onClose={() => setDeleting(false)}
          />
        </div>
      )}
    </div>
  );
}

function ConceptRow({ r, onEdit }: { r: RecordLite; onEdit: () => void }) {
  const openRecord = useGenStore((s) => s.openRecord);
  const editable = ['planned', 'queued', 'failed', 'cancelled', 'rejected'].includes(r.status);
  return (
    <tr className="border-t border-white/5 align-top text-sm">
      <td className="py-1.5 pr-2 font-mono text-xs text-zinc-500">#{r.number}</td>
      <td className="py-1.5 pr-2 text-xs text-zinc-400">
        {r.date}
        <div className="text-zinc-600">slot {r.slot}</div>
      </td>
      <td className="max-w-[320px] py-1.5 pr-2">
        <button className="block max-w-full truncate text-left hover:underline" onClick={() => openRecord(r.id)}>
          {r.conceptName}
        </button>
        <div className="truncate text-xs text-zinc-500">
          {templateName(r.template)} · {r.theme} · “{r.hook}”
        </div>
      </td>
      <td className="py-1.5 pr-2">
        <NoveltyBadge score={r.novelty.score} />
      </td>
      <td className="py-1.5 pr-2">
        <StatusBadge status={r.status} />
      </td>
      <td className="py-1.5 text-right">
        <div className="flex flex-wrap justify-end gap-1">
          {r.status === 'planned' && (
            <Button variant="primary" className="!px-2 !py-0.5 text-xs" onClick={() => void act(() => genApi.action(r.id, 'approve'), 'Queued')}>
              Approve
            </Button>
          )}
          {editable && (
            <>
              <Button className="!px-2 !py-0.5 text-xs" onClick={onEdit}>
                Edit
              </Button>
              <Button
                className="!px-2 !py-0.5 text-xs"
                onClick={() =>
                  void act(
                    () => genApi.action<{ shortfall: string }>(r.id, 'regenerate'),
                    (x) => x.shortfall || 'New concept generated',
                  )
                }
              >
                Regenerate
              </Button>
            </>
          )}
          {(r.status === 'planned' || r.status === 'queued') && (
            <Button variant="ghost" className="!px-2 !py-0.5 text-xs" onClick={() => void act(() => genApi.action(r.id, 'reject'), 'Rejected')}>
              Reject
            </Button>
          )}
          {(r.status === 'failed' || r.status === 'cancelled') && (
            <Button className="!px-2 !py-0.5 text-xs" onClick={() => void act(() => genApi.action(r.id, 'retry'), 'Queued again')}>
              Retry
            </Button>
          )}
        </div>
      </td>
    </tr>
  );
}

function QueueList() {
  const { data } = useData(() => genApi.queue());
  const openRecord = useGenStore((s) => s.openRecord);
  if (!data) return null;
  return (
    <div className="mt-3 flex max-h-[360px] flex-col gap-1 overflow-y-auto">
      {data.items.length === 0 && <Empty>The queue is empty. Approve concepts to add them.</Empty>}
      {data.items.map((r, i) => (
        <div key={r.id} className="flex items-center gap-2 rounded-md px-1 py-1 text-sm hover:bg-white/5">
          <span className="w-6 text-right text-xs text-zinc-600">{i + 1}</span>
          <button className="min-w-0 flex-1 truncate text-left" onClick={() => openRecord(r.id)}>
            #{r.number} {r.conceptName} <span className="text-xs text-zinc-500">· {r.export.duration}s</span>
          </button>
          <button
            className="px-1 text-zinc-500 hover:text-white disabled:opacity-20"
            disabled={i === 0}
            title="Move up"
            onClick={() => void act(() => genApi.queueAction('move', { id: r.id, index: i - 1 }))}
          >
            ▲
          </button>
          <button
            className="px-1 text-zinc-500 hover:text-white disabled:opacity-20"
            disabled={i === data.items.length - 1}
            title="Move down"
            onClick={() => void act(() => genApi.queueAction('move', { id: r.id, index: i + 1 }))}
          >
            ▼
          </button>
          <button className="px-1 text-zinc-500 hover:text-white" title="Render next" onClick={() => void act(() => genApi.queueAction('move', { id: r.id, index: 0 }))}>
            ⤒
          </button>
          <button className="px-1 text-zinc-500 hover:text-rose-300" title="Remove from queue (cancel)" onClick={() => void act(() => genApi.action(r.id, 'cancel'))}>
            ✕
          </button>
        </div>
      ))}
    </div>
  );
}

export function AutoStudio() {
  const { data: plans } = useData(() => genApi.plans());
  const [selected, setSelected] = useState('');
  const [editing, setEditing] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const planId = selected || plans?.[0]?.id || '';
  const plan = plans?.find((p) => p.id === planId);
  const { data: recs } = useData(
    () => (planId ? genApi.records({ planId, sort: 'date', limit: '1000', status: statusFilter }) : Promise.resolve({ total: 0, records: [] })),
    [planId, statusFilter],
  );

  return (
    <div className="mx-auto grid max-w-[1400px] gap-4 p-6 xl:grid-cols-[380px_1fr_340px]">
      <div className="flex flex-col gap-4">
        <PlanCreator onCreated={setSelected} />
        <Card title={`Plans (${plans?.length ?? 0})`}>
          <div className="flex max-h-[420px] flex-col gap-1.5 overflow-y-auto">
            {plans?.length ? plans.map((p) => <PlanRow key={p.id} p={p} selected={p.id === planId} onSelect={() => setSelected(p.id)} />) : <Empty>No plans yet.</Empty>}
          </div>
        </Card>
      </div>
      <Card
        title={plan ? `Review: ${plan.name}` : 'Review'}
        actions={
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded border border-white/10 bg-black/30 px-1.5 py-0.5 text-xs">
            <option value="">All statuses</option>
            <option value="planned">Planned</option>
            <option value="queued">Queued</option>
            <option value="rendered,uploaded">Done</option>
            <option value="failed">Failed</option>
            <option value="rejected,cancelled">Rejected / cancelled</option>
          </select>
        }
      >
        {plan && plan.shortfalls.length > 0 && (
          <div className="mb-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2 text-xs text-amber-200">
            <b>{plan.shortfalls.length} slot(s) without a concept</b> — no candidate reached novelty {plan.minNovelty}; the threshold was not lowered. Enable more templates, widen
            themes / objects, or plan fewer videos per day.
            <ul className="mt-1 max-h-24 overflow-y-auto">
              {plan.shortfalls.slice(0, 30).map((s) => (
                <li key={`${s.date}-${s.slot}`}>
                  {s.date} slot {s.slot}: best {s.bestScore}
                </li>
              ))}
            </ul>
          </div>
        )}
        {recs?.records.length ? (
          <div className="max-h-[calc(100vh-220px)] overflow-y-auto">
            <table className="w-full">
              <tbody>
                {recs.records.map((r) => (
                  <ConceptRow key={r.id} r={r} onEdit={() => setEditing(r.id)} />
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>{plan ? 'No concepts match.' : 'Create a plan to review its concepts here.'}</Empty>
        )}
      </Card>
      <Card title="Render queue">
        <QueueControls />
        <QueueList />
      </Card>
      {editing && <EditRecordDialog id={editing} onClose={() => setEditing('')} />}
    </div>
  );
}
