import { useState } from 'react';
import { genApi } from '../export/genApi';
import { fieldsFor } from '../settings/schema';
import { SettingField } from '../components/SettingField';
import { Button, Modal } from '../components/ui';
import { useJobStore } from '../store/useJobStore';
import { useGenStore } from '../store/useGenStore';
import type { GenerationRecord } from '../types/generation';
import { NoveltyBadge, useData } from './common';

/** Edit a planned / queued concept: hook, name, date, duration and the template's own settings. */
export function EditRecordDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const { data: rec } = useData(() => genApi.record(id), [id]);
  if (!rec) return null;
  return <EditForm rec={rec} onClose={onClose} />;
}

function EditForm({ rec, onClose }: { rec: GenerationRecord; onClose: () => void }) {
  const [params, setParams] = useState<Record<string, unknown>>({ ...(rec.settings.params as unknown as Record<string, unknown>) });
  const [hook, setHook] = useState(rec.hook);
  const [name, setName] = useState(rec.conceptName);
  const [date, setDate] = useState(rec.date);
  const [duration, setDuration] = useState(rec.export.duration);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const notify = useJobStore((s) => s.notify);
  const fields = fieldsFor(rec.template).filter((f) => f.group === 'params' && f.type !== 'seed' && (!f.showIf || f.showIf(params)));

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const r = await genApi.edit(rec.id, { params, hook, conceptName: name, date, export: { duration } });
      notify(r.warning ? 'warn' : 'info', r.warning || `Saved — novelty ${r.record.novelty.score}`);
      useGenStore.getState().bump();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={`Edit #${rec.number}`} onClose={onClose}>
      <div className="flex flex-col gap-3">
        <div className="text-xs text-zinc-400">
          Current novelty <NoveltyBadge score={rec.novelty.score} /> — fingerprints and novelty are recomputed when you save; duplicates are refused.
        </div>
        <label className="text-xs text-zinc-300">
          Concept name
          <input value={name} onChange={(e) => setName(e.target.value)} className="mt-1 block w-full rounded-md border border-white/10 bg-black/30 px-2 py-1 text-sm" />
        </label>
        <label className="text-xs text-zinc-300">
          Hook text (shown in the first seconds)
          <input value={hook} onChange={(e) => setHook(e.target.value)} className="mt-1 block w-full rounded-md border border-white/10 bg-black/30 px-2 py-1 text-sm" />
        </label>
        <div className="flex gap-3">
          <label className="text-xs text-zinc-300">
            Planning date
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="mt-1 block rounded-md border border-white/10 bg-black/30 px-2 py-1 text-sm" />
          </label>
          <label className="text-xs text-zinc-300">
            Duration (s)
            <input
              type="number"
              min={5}
              max={600}
              value={duration}
              onChange={(e) => setDuration(Number(e.target.value))}
              className="mt-1 block w-24 rounded-md border border-white/10 bg-black/30 px-2 py-1 text-sm"
            />
          </label>
        </div>
        <div className="mt-1 border-t border-white/10 pt-3 text-xs font-semibold uppercase tracking-wider text-zinc-500">Template settings</div>
        <div className="grid grid-cols-1 gap-3">
          {fields.map((f) => (
            <SettingField key={f.key} field={f} value={params[f.key]} onChange={(v) => setParams((p) => ({ ...p, [f.key]: v }))} />
          ))}
        </div>
        {error && <div className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">{error}</div>}
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={busy} onClick={() => void save()}>
            {busy ? 'Saving…' : 'Save changes'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
