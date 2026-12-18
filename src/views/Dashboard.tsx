import { useState } from 'react';
import { genApi, type RecordLite } from '../export/genApi';
import { useGenStore } from '../store/useGenStore';
import { useJobStore } from '../store/useJobStore';
import { TEMPLATE_IDS } from '../types/settings';
import { Button } from '../components/ui';
import { Card, Empty, NoveltyBadge, QueueControls, StatusBadge, act, templateName, useData } from './common';

function Tile({ label, value, tone = 'text-zinc-100' }: { label: string; value: number | string; tone?: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-[#141823] px-4 py-3">
      <div className={`text-2xl font-semibold ${tone}`}>{value}</div>
      <div className="text-xs text-zinc-500">{label}</div>
    </div>
  );
}

export function RecordLine({ r }: { r: RecordLite }) {
  const openRecord = useGenStore((s) => s.openRecord);
  return (
    <button onClick={() => openRecord(r.id)} className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-white/5">
      <span className="w-10 font-mono text-xs text-zinc-500">#{r.number}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm">{r.conceptName}</span>
        <span className="block truncate text-xs text-zinc-500">
          {templateName(r.template)} · {r.date} · slot {r.slot}
        </span>
      </span>
      <NoveltyBadge score={r.novelty.score} />
      <StatusBadge status={r.status} />
    </button>
  );
}

function GeneratePanel() {
  const [perDay, setPerDay] = useState(3);
  const [template, setTemplate] = useState('');
  const [render, setRender] = useState(true);
  const notify = useJobStore((s) => s.notify);
  const go = (when: 'now' | 'today' | 'tomorrow' | 'week') =>
    void act(
      () => genApi.generate({ when, perDay, template: template || undefined, render }),
      (r) => {
        if (r.shortfalls.length) notify('warn', `${r.shortfalls.length} slot(s) could not reach the minimum novelty — see Auto Studio`);
        return `Planned ${r.created} unique video${r.created === 1 ? '' : 's'}${render && r.created ? ' — rendering started' : ' and queued'}`;
      },
    );
  return (
    <Card title="Generate unique videos">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs text-zinc-400">
          Videos per day
          <input
            type="number"
            min={1}
            max={20}
            value={perDay}
            onChange={(e) => setPerDay(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
            className="mt-1 block w-24 rounded-md border border-white/10 bg-black/30 px-2 py-1 text-sm text-zinc-100"
          />
        </label>
        <label className="text-xs text-zinc-400">
          Template
          <select
            value={template}
            onChange={(e) => setTemplate(e.target.value)}
            className="mt-1 block w-52 rounded-md border border-white/10 bg-black/30 px-2 py-1 text-sm text-zinc-100"
          >
            <option value="">Any (smart mix)</option>
            {TEMPLATE_IDS.map((t) => (
              <option key={t} value={t}>
                {templateName(t)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 pb-1.5 text-sm text-zinc-300">
          <input type="checkbox" checked={render} onChange={(e) => setRender(e.target.checked)} /> Render right away
        </label>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => go('now')}>
          ⚡ Generate now
        </Button>
        <Button onClick={() => go('today')}>Generate today</Button>
        <Button onClick={() => go('tomorrow')}>Generate tomorrow</Button>
        <Button onClick={() => go('week')}>Generate next 7 days</Button>
      </div>
      <p className="mt-2 text-xs text-zinc-500">Nothing runs in the background on its own: rendering happens while the app is open and the queue is started.</p>
    </Card>
  );
}

export function Dashboard() {
  const { data, error } = useData(() => genApi.overview());
  const openRecord = useGenStore((s) => s.openRecord);
  const setView = useGenStore((s) => s.setView);
  if (error) return <div className="p-6 text-rose-300">{error}</div>;
  if (!data) return <div className="p-6 text-zinc-500">Loading…</div>;
  const c = data.counts;
  const stats = Object.entries(data.stats).sort((a, b) => (b[1]?.generated ?? 0) - (a[1]?.generated ?? 0));
  const maxGen = Math.max(1, ...stats.map(([, s]) => s?.generated ?? 0));
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4 p-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
        <Tile label="Planned" value={c.planned} tone="text-sky-300" />
        <Tile label="Queued" value={c.queued + c.validating + c.rendering} tone="text-indigo-300" />
        <Tile label="Rendered" value={c.rendered} tone="text-emerald-300" />
        <Tile label="Uploaded" value={c.uploaded} tone="text-teal-300" />
        <Tile label="Failed" value={c.failed} tone={c.failed ? 'text-rose-300' : 'text-zinc-100'} />
        <Tile label={`Min novelty · window ${data.config.window === 'lifetime' ? 'lifetime' : `${data.config.window} d`}`} value={data.config.minNovelty} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <GeneratePanel />
        <Card
          title="Render queue"
          actions={
            <Button variant="ghost" onClick={() => setView('auto')}>
              Open Auto Studio →
            </Button>
          }
        >
          <QueueControls />
        </Card>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={`Today (${data.today.length})`}>
          {data.today.length ? data.today.map((r) => <RecordLine key={r.id} r={r} />) : <Empty>No videos planned for today.</Empty>}
        </Card>
        <Card title="Latest renders">
          {data.recent.length ? (
            <div className="grid grid-cols-4 gap-2">
              {data.recent.map((r) => (
                <button key={r.id} onClick={() => openRecord(r.id)} className="group text-left" title={r.conceptName}>
                  <img src={genApi.thumbUrl(r.id, r.updatedAt)} alt="" className="w-full rounded-md bg-black object-cover" style={{ aspectRatio: '9 / 16' }} />
                  <div className="mt-1 truncate text-xs text-zinc-400 group-hover:text-zinc-200">
                    #{r.number} {r.conceptName}
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <Empty>No rendered videos yet.</Empty>
          )}
        </Card>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Needs attention">
          {data.failed.length === 0 && data.shortfalls.length === 0 ? <Empty>Nothing failed and every planned slot met the novelty minimum.</Empty> : null}
          {data.failed.map((r) => (
            <div key={r.id}>
              <RecordLine r={r} />
              <div className="mb-1 ml-14 flex items-center gap-2 text-xs text-rose-300/80">
                <span className="truncate">{r.error}</span>
                <Button variant="ghost" className="!px-2 !py-0.5 text-xs" onClick={() => void act(() => genApi.action(r.id, 'retry'), 'Queued again')}>
                  Retry
                </Button>
              </div>
            </div>
          ))}
          {data.shortfalls.slice(0, 8).map((s) => (
            <div key={`${s.planId}-${s.date}-${s.slot}`} className="px-2 py-1 text-xs text-amber-300/90">
              ⚠ {s.date} slot {s.slot} ({s.plan}): {s.reason}
            </div>
          ))}
        </Card>
        <Card title="Template usage">
          {stats.length ? (
            <div className="flex flex-col gap-1.5">
              {stats.slice(0, 12).map(([id, s]) => (
                <div key={id} className="flex items-center gap-2 text-xs">
                  <span className="w-36 truncate text-zinc-300">{templateName(id as (typeof TEMPLATE_IDS)[number])}</span>
                  <div className="h-2 flex-1 rounded-full bg-white/5">
                    <div className="h-2 rounded-full bg-violet-500/70" style={{ width: `${((s?.generated ?? 0) / maxGen) * 100}%` }} />
                  </div>
                  <span className="w-28 text-right text-zinc-500">
                    {s?.generated} planned · {s?.rendered} done
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <Empty>No statistics yet.</Empty>
          )}
        </Card>
      </div>
    </div>
  );
}
