import { useRef, useState } from 'react';
import type { FieldDef } from '../settings/schema';
import { api } from '../export/api';
import { useJobStore } from '../store/useJobStore';
import { Icon } from './ui';

const inputCls = 'rounded-md border border-white/10 bg-black/30 px-2 py-1 text-sm text-zinc-100 outline-none focus:border-violet-500/70';

function RestartBadge() {
  return (
    <span title="Changing this restarts the preview simulation" className="ml-1 rounded bg-amber-500/15 px-1 text-[10px] font-semibold text-amber-300">
      ↻ restart
    </span>
  );
}

export function SettingField({
  field,
  value,
  onChange,
  extra,
}: {
  field: FieldDef;
  value: unknown;
  onChange: (v: unknown, extra?: Record<string, unknown>) => void;
  extra?: Record<string, unknown>;
}) {
  const label = (
    <span className="text-xs text-zinc-300">
      {field.label}
      {field.restart && <RestartBadge />}
    </span>
  );

  switch (field.type) {
    case 'number': {
      const v = Number(value);
      return (
        <label className="block" title={field.help}>
          <div className="mb-1 flex items-center justify-between">
            {label}
            <span className="flex items-center gap-1">
              <input
                type="number"
                className={`${inputCls} w-20 py-0.5 text-right font-mono text-xs`}
                value={Number.isFinite(v) ? v : 0}
                min={field.min}
                max={field.max}
                step={field.step}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  if (Number.isFinite(n)) onChange(n);
                }}
              />
              {field.unit && <span className="w-8 text-[10px] text-zinc-500">{field.unit}</span>}
            </span>
          </div>
          <input type="range" className="w-full accent-violet-500" min={field.min} max={field.max} step={field.step} value={v} onChange={(e) => onChange(Number(e.target.value))} />
        </label>
      );
    }
    case 'toggle':
      return (
        <label className="flex cursor-pointer items-center justify-between py-0.5">
          {label}
          <input type="checkbox" className="h-4 w-4 accent-violet-500" checked={!!value} onChange={(e) => onChange(e.target.checked)} />
        </label>
      );
    case 'select':
      return (
        <label className="flex items-center justify-between gap-2">
          {label}
          <select
            className={`${inputCls} max-w-[60%]`}
            value={String(value)}
            onChange={(e) => {
              const opt = field.options.find((o) => String(o.value) === e.target.value);
              onChange(opt ? opt.value : e.target.value);
            }}
          >
            {field.options.map((o) => (
              <option key={String(o.value)} value={String(o.value)}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      );
    case 'color':
      return (
        <label className="flex items-center justify-between gap-2">
          {label}
          <span className="flex items-center gap-1.5">
            <input type="color" className="h-7 w-9 cursor-pointer rounded border border-white/10 bg-transparent" value={String(value)} onChange={(e) => onChange(e.target.value)} />
            <input
              className={`${inputCls} w-20 font-mono text-xs`}
              defaultValue={String(value)}
              key={String(value)}
              onBlur={(e) => {
                if (/^#[0-9a-f]{6}$/i.test(e.target.value)) onChange(e.target.value.toLowerCase());
              }}
            />
          </span>
        </label>
      );
    case 'text':
      return (
        <label className="block">
          <div className="mb-1" title={field.help}>
            {label}
          </div>
          {field.multiline ? (
            <textarea
              className={`${inputCls} min-h-[96px] w-full resize-y font-mono text-xs`}
              rows={5}
              value={String(value ?? '')}
              placeholder={field.placeholder}
              onChange={(e) => onChange(e.target.value)}
            />
          ) : (
            <input className={`${inputCls} w-full`} value={String(value ?? '')} placeholder={field.placeholder} onChange={(e) => onChange(e.target.value)} />
          )}
        </label>
      );
    case 'seed':
      return (
        <label className="flex items-center justify-between gap-2" title={field.help}>
          {label}
          <span className="flex items-center gap-1">
            <input type="number" className={`${inputCls} w-24 font-mono text-xs`} value={Number(value)} onChange={(e) => onChange(Math.floor(Number(e.target.value) || 0))} />
            <button
              type="button"
              title="Random seed"
              className="grid h-7 w-7 place-items-center rounded-md border border-white/10 hover:bg-white/10"
              onClick={() => onChange(Math.floor(Math.random() * 1_000_000))}
            >
              {Icon.dice}
            </button>
          </span>
        </label>
      );
    case 'asset':
      return <AssetField field={field} value={String(value ?? '')} name={field.nameKey ? String(extra?.[field.nameKey] ?? '') : ''} onChange={onChange} label={label} />;
  }
}

function AssetField({
  field,
  value,
  name,
  onChange,
  label,
}: {
  field: Extract<FieldDef, { type: 'asset' }>;
  value: string;
  name: string;
  onChange: (v: unknown, extra?: Record<string, unknown>) => void;
  label: React.ReactNode;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const notify = useJobStore((s) => s.notify);
  return (
    <div>
      <div className="mb-1">{label}</div>
      <div className="flex items-center gap-2">
        <button type="button" disabled={busy} className="rounded-md border border-white/10 bg-white/5 px-2 py-1 text-xs hover:bg-white/10" onClick={() => ref.current?.click()}>
          {busy ? 'Importing…' : value ? 'Replace…' : 'Choose file…'}
        </button>
        <span className="min-w-0 flex-1 truncate text-xs text-zinc-400">{value ? name || value : 'None'}</span>
        {value && (
          <button type="button" className="text-xs text-zinc-400 hover:text-rose-400" onClick={() => onChange('', field.nameKey ? { [field.nameKey]: '' } : undefined)}>
            Remove
          </button>
        )}
      </div>
      <input
        ref={ref}
        type="file"
        accept={field.accept}
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          setBusy(true);
          try {
            const id = await api.uploadAsset(f);
            onChange(id, field.nameKey ? { [field.nameKey]: f.name } : undefined);
          } catch (err) {
            notify('error', (err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      />
    </div>
  );
}
