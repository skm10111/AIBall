import { useEffect, useState } from 'react';
import { genApi, type RecordQuery } from '../export/genApi';
import { useGenStore } from '../store/useGenStore';
import { useStudioStore } from '../store/useStudioStore';
import { useJobStore } from '../store/useJobStore';
import { RECORD_STATUSES } from '../types/generation';
import { TEMPLATE_IDS } from '../types/settings';
import { Button } from '../components/ui';
import { EditRecordDialog } from './EditRecordDialog';
import { Card, ConfirmDelete, Empty, NoveltyBadge, StatusBadge, act, deleteMessage, fmtBytes, fmtDuration, templateName, useData } from './common';

const FEATURE_LABELS: Record<string, string> = {
  template: 'Template',
  objective: 'Objective',
  primaryMechanic: 'Main mechanic',
  secondaryMechanics: 'Other mechanics',
  objectFamily: 'Object family',
  objectType: 'Object',
  environment: 'Environment',
  obstacles: 'Obstacles',
  difficulty: 'Difficulty',
  progression: 'Progression',
  countBucket: 'Object count',
  theme: 'Theme',
};

function Detail({ id, onEdit, onDelete }: { id: string; onEdit: () => void; onDelete: () => void }) {
  const { data: r, error } = useData(() => genApi.record(id), [id]);
  const loadConfiguration = useStudioStore((s) => s.loadConfiguration);
  const setView = useGenStore((s) => s.setView);
  const openRecord = useGenStore((s) => s.openRecord);
  const drive = useJobStore((s) => s.drive);
  if (error) return <Empty>{error}</Empty>;
  if (!r) return <Empty>Loading…</Empty>;
  const hasVideo = !!r.output && (r.status === 'rendered' || r.status === 'uploaded');
  const editable = ['planned', 'queued', 'failed', 'cancelled', 'rejected'].includes(r.status);
  const small = '!px-2 !py-0.5 text-xs';
  return (
    <div className="flex flex-col gap-3 text-sm">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-xs text-zinc-500">
            #{r.number} · {templateName(r.template)} · {r.date} slot {r.slot}
          </div>
          <div className="text-base font-semibold">{r.conceptName}</div>
          <div className="text-xs text-zinc-400">“{r.hook}”</div>
        </div>
        <StatusBadge status={r.status} />
      </div>
      {hasVideo ? (
        <video key={r.output!.video} src={genApi.videoUrl(r.id)} poster={genApi.thumbUrl(r.id, r.updatedAt)} controls className="mx-auto max-h-[420px] rounded-lg bg-black" />
      ) : r.status === 'rendering' || r.status === 'validating' ? (
        <div className="rounded-lg bg-black/30 p-6 text-center text-zinc-400">{r.status === 'validating' ? 'Running the preflight check…' : 'Rendering…'}</div>
      ) : null}
      <div className="flex flex-wrap gap-1.5">
        <Button
          className={small}
          title="Load these exact settings into the Studio (reproduces the video)"
          onClick={() => {
            loadConfiguration(r.template, r.settings, r.export);
            setView('studio');
          }}
        >
          Use in Studio
        </Button>
        <Button
          className={small}
          onClick={() =>
            void act(
              () => genApi.action<{ record: { id: string; number: number }; warning: string }>(r.id, 'variation'),
              (x) => (x.warning ? `Variation #${x.record.number}: ${x.warning}` : `Variation #${x.record.number} planned`),
            ).then((x) => x && openRecord(x.record.id))
          }
        >
          Make a variation
        </Button>
        {editable && (
          <Button className={small} onClick={onEdit}>
            Edit
          </Button>
        )}
        {r.status === 'planned' && (
          <Button variant="primary" className={small} onClick={() => void act(() => genApi.action(r.id, 'approve'), 'Queued')}>
            Approve
          </Button>
        )}
        {['failed', 'cancelled', 'rendered', 'uploaded'].includes(r.status) && (
          <Button className={small} onClick={() => void act(() => genApi.action(r.id, 'retry'), 'Queued for rendering')}>
            {r.status === 'failed' || r.status === 'cancelled' ? 'Retry' : 'Re-render'}
          </Button>
        )}
        {hasVideo && r.upload.status !== 'uploading' && (
          <Button
            className={small}
            disabled={!drive?.connected}
            title={drive?.connected ? 'Upload to Google Drive' : 'Connect Google Drive first'}
            onClick={() => void act(() => genApi.action(r.id, 'upload'), 'Upload started')}
          >
            {r.upload.status === 'done' ? 'Upload again' : 'Upload to Drive'}
          </Button>
        )}
        <Button className={small} onClick={() => void act(() => genApi.action(r.id, 'favourite', { favourite: !r.favourite }))}>
          {r.favourite ? '★ Favourite' : '☆ Favourite'}
        </Button>
        {(r.status === 'planned' || r.status === 'queued') && (
          <Button variant="ghost" className={small} onClick={() => void act(() => genApi.action(r.id, 'reject'), 'Rejected')}>
            Reject
          </Button>
        )}
        <Button
          variant="ghost"
          className={`${small} text-rose-300`}
          disabled={r.status === 'rendering' || r.status === 'validating' || r.upload.status === 'uploading'}
          title={
            r.status === 'rendering' || r.status === 'validating'
              ? 'Cancel the render first'
              : r.upload.status === 'uploading'
                ? 'Wait for the upload to finish'
                : 'Delete this video from the history'
          }
          onClick={onDelete}
        >
          Delete
        </Button>
      </div>
      {hasVideo && (
        <div className="flex flex-wrap gap-3 text-xs">
          <a className="text-violet-300 hover:underline" href={genApi.videoUrl(r.id, true)}>
            Download MP4
          </a>
          <a className="text-violet-300 hover:underline" href={genApi.metadataUrl(r.id)}>
            Metadata JSON
          </a>
          {r.upload.link && (
            <a className="text-teal-300 hover:underline" href={r.upload.link} target="_blank" rel="noreferrer">
              Open on Google Drive
            </a>
          )}
          <span className="text-zinc-500">
            {r.output!.width}×{r.output!.height} · {r.output!.duration.toFixed(1)} s · {fmtBytes(r.output!.size)} · rendered in {fmtDuration(r.output!.renderSec)}
          </span>
        </div>
      )}
      {r.output && <div className="break-all font-mono text-[11px] text-zinc-500">{r.output.video}</div>}
      {r.error && <div className="rounded-md border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-xs text-rose-200">{r.error}</div>}
      {r.upload.status === 'error' && <div className="text-xs text-rose-300">Upload: {r.upload.error} (the local video is kept)</div>}

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-lg border border-white/10 p-2">
          <div className="mb-1 flex items-center justify-between text-xs font-semibold text-zinc-400">
            Novelty <NoveltyBadge score={r.novelty.score} />
          </div>
          <div className="text-[11px] text-zinc-500">
            Compared with {r.novelty.compared} video(s)
            {r.novelty.closestId ? (
              <>
                {' '}
                · closest{' '}
                <button className="text-violet-300 hover:underline" onClick={() => openRecord(r.novelty.closestId)}>
                  {r.novelty.closestId.slice(0, 6)}
                </button>{' '}
                ({Math.round(r.novelty.closestSimilarity * 100)}% weighted similarity)
              </>
            ) : (
              ''
            )}
          </div>
          {Object.entries(r.novelty.features).map(([k, v]) => (
            <div key={k} className="flex items-center gap-1 text-[11px]">
              <span className="w-24 truncate text-zinc-400">{FEATURE_LABELS[k] ?? k}</span>
              <div className="h-1.5 flex-1 rounded bg-white/5">
                <div className="h-1.5 rounded bg-amber-400/70" style={{ width: `${v * 100}%` }} />
              </div>
            </div>
          ))}
        </div>
        <div className="rounded-lg border border-white/10 p-2 text-[11px] text-zinc-400">
          <div className="mb-1 text-xs font-semibold">Preflight</div>
          {r.preflight ? (
            <>
              <div className={r.preflight.ok ? 'text-emerald-300' : 'text-rose-300'}>
                {r.preflight.ok ? `Passed · quality ${r.preflight.quality}` : r.preflight.reasons.join('; ')}
              </div>
              <div>
                Resolves at {r.preflight.finishTime > 0 ? `${r.preflight.finishTime.toFixed(1)} s` : '—'} · first event{' '}
                {r.preflight.firstEventTime >= 0 ? `${r.preflight.firstEventTime.toFixed(1)} s` : '—'}
              </div>
              <div>
                Moving {Math.round(r.preflight.movingShare * 100)}% · peak objects {r.preflight.maxCount} · {r.preflight.stepMsAvg} ms/step
              </div>
              {r.preflight.winner && <div>Winner: {r.preflight.winner}</div>}
              {r.preflight.presentation && (
                <div>
                  {r.preflight.presentation.profile} · {r.preflight.presentation.finalDuration.toFixed(1)} s video · {r.preflight.presentation.stats.leadChanges} lead changes
                  {r.preflight.presentation.closeFinish ? ` · close finish (${r.preflight.presentation.finishGap?.toFixed(2)} s)` : ''}
                  {r.preflight.presentation.slowMotionSeconds > 0 ? ` · +${r.preflight.presentation.slowMotionSeconds.toFixed(1)} s slow-mo` : ''}
                </div>
              )}
              {r.preflight.entertainment && (
                <div className="mt-1.5">
                  <div className="font-semibold text-zinc-300">Entertainment score {r.preflight.entertainment.score}</div>
                  {Object.entries(r.preflight.entertainment.breakdown)
                    .filter(([d]) => !r.preflight!.entertainment!.skipped.includes(d as never))
                    .map(([d, v]) => (
                      <div key={d} className="flex items-center gap-2" title={r.preflight!.entertainment!.explain[d as keyof typeof r.preflight.entertainment.explain]}>
                        <span className="w-20 capitalize text-zinc-400">{d}</span>
                        <div className="h-1.5 flex-1 rounded bg-white/5">
                          <div className="h-1.5 rounded bg-sky-400/70" style={{ width: `${v}%` }} />
                        </div>
                        <span className="w-6 text-right">{v}</span>
                      </div>
                    ))}
                  {r.preflight.entertainment.concerns.length > 0 && <div className="text-amber-300/80">⚠ {r.preflight.entertainment.concerns.join(' · ')}</div>}
                </div>
              )}
            </>
          ) : (
            <div>Runs automatically before rendering.</div>
          )}
          <div className="mt-2 text-xs font-semibold">Concept</div>
          <div>
            {r.structure.objective} · {r.structure.primaryMechanic}
            {r.structure.secondaryMechanics.length ? ` + ${r.structure.secondaryMechanics.join(', ')}` : ''}
          </div>
          <div>
            {r.structure.objectType} · {r.structure.environmentType} · {r.structure.difficulty} · theme {r.theme}
          </div>
          <div>
            Seed {r.seed} · engine {r.engineVersion}
          </div>
        </div>
      </div>
      <details className="text-xs text-zinc-400">
        <summary className="cursor-pointer select-none">Log ({r.log.length})</summary>
        <div className="mt-1 max-h-48 overflow-y-auto font-mono text-[11px]">
          {[...r.log].reverse().map((l, i) => (
            <div key={i}>
              <span className="text-zinc-600">{new Date(l.at).toLocaleString()}</span> {l.message}
            </div>
          ))}
        </div>
      </details>
      <div className="break-all font-mono text-[10px] text-zinc-600">
        exact {r.exactHash.slice(0, 16)}… · structure {r.structuralFingerprint.slice(0, 16)}…
      </div>
    </div>
  );
}

export function HistoryView() {
  const focus = useGenStore((s) => s.focusRecord);
  const [selected, setSelected] = useState(focus);
  const [editing, setEditing] = useState('');
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState<null | { kind: 'one'; id: string; number: number } | { kind: 'selected' } | { kind: 'matching' }>(null);
  const [q, setQ] = useState<RecordQuery>({ sort: 'newest' });
  const [page, setPage] = useState(0);
  const PAGE = 50;
  useEffect(() => {
    if (focus) setSelected(focus);
  }, [focus]);
  const query = { ...q, limit: String(PAGE), offset: String(page * PAGE) };
  const { data } = useData(() => genApi.records(query), [JSON.stringify(query)]);
  const set = (k: keyof RecordQuery, v: string) => {
    setPage(0);
    setChecked(new Set());
    setQ((x) => ({ ...x, [k]: v }));
  };
  const input = 'rounded-md border border-white/10 bg-black/30 px-2 py-1 text-sm';
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE)) : 1;
  const pageIds = data?.records.map((r) => r.id) ?? [];
  const allOnPage = pageIds.length > 0 && pageIds.every((id) => checked.has(id));
  const toggle = (id: string) =>
    setChecked((c) => {
      const n = new Set(c);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const filtered = Object.entries(q).some(([k, v]) => k !== 'sort' && v);
  const doDelete = async (files: boolean) => {
    if (!confirm) return;
    const ids = confirm.kind === 'one' ? [confirm.id] : confirm.kind === 'selected' ? [...checked] : null;
    const { sort, ...filter } = q;
    void sort;
    const res = await act(() => (ids ? genApi.deleteRecords(ids, files) : genApi.deleteMatching(filter, files)), deleteMessage);
    if (res) {
      setChecked(new Set());
      if (selected && (!ids || ids.includes(selected))) setSelected('');
    }
  };

  return (
    <div className="mx-auto grid max-w-[1400px] gap-4 p-6 lg:grid-cols-[1fr_480px]">
      <Card
        title={`Video History (${data?.total ?? 0})`}
        actions={
          <div className="flex gap-2 text-xs">
            <a className="text-violet-300 hover:underline" href={genApi.exportUrl('json', q)}>
              Export JSON
            </a>
            <a className="text-violet-300 hover:underline" href={genApi.exportUrl('csv', q)}>
              Export CSV
            </a>
          </div>
        }
      >
        <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
          <label className="flex items-center gap-1 text-zinc-400">
            <input
              type="checkbox"
              checked={allOnPage}
              onChange={() => setChecked((c) => (allOnPage ? new Set([...c].filter((id) => !pageIds.includes(id))) : new Set([...c, ...pageIds])))}
            />{' '}
            Select page
          </label>
          <Button variant="ghost" className="!px-2 !py-0.5 text-xs text-rose-300" disabled={!checked.size} onClick={() => setConfirm({ kind: 'selected' })}>
            Delete selected ({checked.size})
          </Button>
          <Button
            variant="ghost"
            className="!px-2 !py-0.5 text-xs text-rose-300"
            disabled={!data?.total}
            onClick={() => setConfirm({ kind: 'matching' })}
            title={filtered ? 'Delete every video that matches the current filters' : 'Delete every video in the history'}
          >
            Delete all {filtered ? 'matching' : ''} ({data?.total ?? 0})
          </Button>
          {checked.size > 0 && (
            <button className="text-zinc-500 hover:underline" onClick={() => setChecked(new Set())}>
              clear selection
            </button>
          )}
        </div>
        <div className="mb-3 flex flex-wrap gap-2">
          <input placeholder="Search name, hook, seed, winner…" value={q.q ?? ''} onChange={(e) => set('q', e.target.value)} className={`${input} w-56`} />
          <select value={q.status ?? ''} onChange={(e) => set('status', e.target.value)} className={input}>
            <option value="">All statuses</option>
            {RECORD_STATUSES.map((s) => (
              <option key={s} value={s} className="capitalize">
                {s}
              </option>
            ))}
          </select>
          <select value={q.template ?? ''} onChange={(e) => set('template', e.target.value)} className={input}>
            <option value="">All templates</option>
            {TEMPLATE_IDS.map((t) => (
              <option key={t} value={t}>
                {templateName(t)}
              </option>
            ))}
          </select>
          <input type="date" value={q.from ?? ''} onChange={(e) => set('from', e.target.value)} className={input} title="From planning date" />
          <input type="date" value={q.to ?? ''} onChange={(e) => set('to', e.target.value)} className={input} title="To planning date" />
          <select value={q.sort ?? 'newest'} onChange={(e) => set('sort', e.target.value)} className={input}>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="date">By planning date</option>
            <option value="novelty">Highest novelty</option>
            <option value="quality">Highest quality</option>
            <option value="template">By template</option>
          </select>
          <label className="flex items-center gap-1 text-xs text-zinc-400">
            <input type="checkbox" checked={q.favourite === '1'} onChange={(e) => set('favourite', e.target.checked ? '1' : '')} /> Favourites
          </label>
        </div>
        {data?.records.length ? (
          <div className="flex flex-col">
            {data.records.map((r) => (
              <div
                key={r.id}
                className={`flex items-center gap-2 rounded-lg pl-2 ${selected === r.id ? 'bg-violet-500/15' : checked.has(r.id) ? 'bg-rose-500/10' : 'hover:bg-white/5'}`}
              >
                <input type="checkbox" checked={checked.has(r.id)} onChange={() => toggle(r.id)} aria-label={`Select #${r.number}`} />
                <button onClick={() => setSelected(r.id)} className="flex min-w-0 flex-1 items-center gap-3 px-1 py-1.5 text-left">
                  {r.output ? (
                    <img src={genApi.thumbUrl(r.id, r.updatedAt)} alt="" className="h-12 w-[27px] rounded bg-black object-cover" />
                  ) : (
                    <div className="h-12 w-[27px] rounded bg-white/5" />
                  )}
                  <span className="w-12 font-mono text-xs text-zinc-500">#{r.number}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm">
                      {r.favourite ? '★ ' : ''}
                      {r.conceptName}
                    </span>
                    <span className="block truncate text-xs text-zinc-500">
                      {templateName(r.template)} · {r.date} · {r.theme}
                      {r.result?.winner ? ` · winner ${r.result.winner}` : ''}
                    </span>
                  </span>
                  <NoveltyBadge score={r.novelty.score} />
                  <StatusBadge status={r.status} />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <Empty>No videos match.</Empty>
        )}
        {pages > 1 && (
          <div className="mt-3 flex items-center justify-center gap-2 text-xs">
            <Button variant="ghost" disabled={page === 0} onClick={() => setPage(page - 1)}>
              ← Prev
            </Button>
            <span className="text-zinc-400">
              Page {page + 1} / {pages}
            </span>
            <Button variant="ghost" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>
              Next →
            </Button>
          </div>
        )}
      </Card>
      <Card title="Details" className="lg:sticky lg:top-4 lg:self-start">
        {selected ? (
          <Detail
            id={selected}
            onEdit={() => setEditing(selected)}
            onDelete={() => setConfirm({ kind: 'one', id: selected, number: data?.records.find((x) => x.id === selected)?.number ?? 0 })}
          />
        ) : (
          <Empty>Select a video.</Empty>
        )}
      </Card>
      {editing && <EditRecordDialog id={editing} onClose={() => setEditing('')} />}
      {confirm && (
        <ConfirmDelete
          title={
            confirm.kind === 'one'
              ? `Delete video${confirm.number ? ` #${confirm.number}` : ''}?`
              : confirm.kind === 'selected'
                ? `Delete ${checked.size} selected video(s)?`
                : `Delete all ${data?.total ?? 0} ${filtered ? 'matching ' : ''}video(s)?`
          }
          message={
            confirm.kind === 'matching' && !filtered
              ? 'This removes every video from the history. Plans that end up empty are removed too.'
              : 'The selected history entries are removed. Plans that end up empty are removed too.'
          }
          typed={confirm.kind === 'matching'}
          onConfirm={doDelete}
          onClose={() => setConfirm(null)}
        />
      )}
    </div>
  );
}
