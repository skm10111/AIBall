import { useState } from 'react';
import { resolveCinema } from '../engine/presentation/profiles';
import { DURATION_PRESETS, SECTIONS, fieldsFor, type FieldDef, type SectionId } from '../settings/schema';
import { currentSettings, useStudioStore } from '../store/useStudioStore';
import { useJobStore } from '../store/useJobStore';
import { api } from '../export/api';
import { outputSize } from '../types/settings';
import { TEMPLATE_INFO } from '../settings/defaults';
import { SettingField } from './SettingField';

function Section({ title, open, onToggle, children }: { title: string; open: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <div className="border-b border-white/10">
      <button className="flex w-full items-center justify-between px-4 py-2.5 text-left text-sm font-semibold hover:bg-white/[0.03]" onClick={onToggle}>
        {title}
        <span className={`text-zinc-500 transition-transform ${open ? 'rotate-90' : ''}`}>›</span>
      </button>
      {open && <div className="space-y-3 px-4 pb-4">{children}</div>}
    </div>
  );
}

function OutputSettings() {
  const system = useJobStore((s) => s.system);
  const setSystem = useJobStore((s) => s.setSystem);
  const notify = useJobStore((s) => s.notify);
  const [dir, setDir] = useState<string | null>(null);
  if (!system) return null;
  const save = (patch: { outputDir?: string; autoUpload?: boolean }) =>
    api
      .setConfig(patch)
      .then((config) => {
        setSystem({ ...system, config });
        setDir(null);
        if (patch.outputDir) notify('info', `Output folder: ${config.outputDir}`);
      })
      .catch((e: Error) => notify('error', e.message));
  const value = dir ?? system.config.outputDir;
  return (
    <div className="space-y-3 border-t border-white/10 pt-3">
      <label className="block">
        <div className="mb-1 text-xs text-zinc-300">Output folder</div>
        <div className="flex gap-1">
          <input className="min-w-0 flex-1 rounded-md border border-white/10 bg-black/30 px-2 py-1 font-mono text-xs" value={value} onChange={(e) => setDir(e.target.value)} />
          <button
            className="rounded-md border border-white/10 bg-white/5 px-2 text-xs hover:bg-white/10 disabled:opacity-40"
            disabled={dir === null || dir === system.config.outputDir}
            onClick={() => void save({ outputDir: value })}
          >
            Save
          </button>
        </div>
      </label>
      <label className="flex cursor-pointer items-center justify-between">
        <span className="text-xs text-zinc-300">Automatically upload to Google Drive after rendering</span>
        <input type="checkbox" className="h-4 w-4 accent-violet-500" checked={system.config.autoUpload} onChange={(e) => void save({ autoUpload: e.target.checked })} />
      </label>
    </div>
  );
}

export function SettingsPanel() {
  const template = useStudioStore((s) => s.template);
  const settings = useStudioStore(currentSettings);
  const exportSettings = useStudioStore((s) => s.exportSettings);
  const setField = useStudioStore((s) => s.setField);
  const [open, setOpen] = useState<Record<SectionId, boolean>>({
    physics: true,
    balls: true,
    environment: false,
    template: true,
    profile: true,
    opening: false,
    camera: false,
    slowmo: false,
    entertainment: false,
    ending: false,
    appearance: false,
    overlay: false,
    audio: false,
    export: true,
  });
  const fields = fieldsFor(template);

  const groupValues = (f: FieldDef): Record<string, unknown> =>
    f.group === 'export'
      ? (exportSettings as unknown as Record<string, unknown>)
      : f.group === 'cinema'
        ? (resolveCinema(settings) as unknown as Record<string, unknown>)
        : (settings[f.group] as unknown as Record<string, unknown>);

  const out = outputSize(exportSettings.aspect, exportSettings.resolution);

  return (
    <aside className="flex w-[340px] shrink-0 flex-col border-l border-white/10 bg-[#11141c]">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
        <div>
          <div className="text-sm font-semibold">{TEMPLATE_INFO[template].name}</div>
          <div className="text-[11px] text-zinc-500">
            Changes apply live · <span className="text-amber-300">↻</span> = restarts the simulation
          </div>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto">
        {SECTIONS.map((sec) => {
          const fs = fields.filter((f) => f.section === sec.id && (!f.showIf || f.showIf(groupValues(f))));
          if (!fs.length) return null;
          return (
            <Section key={sec.id} title={sec.title} open={open[sec.id]} onToggle={() => setOpen({ ...open, [sec.id]: !open[sec.id] })}>
              {sec.id === 'export' && (
                <div className="rounded-md bg-white/[0.04] px-2 py-1.5 text-[11px] text-zinc-400">
                  Output: {out.width} × {out.height} · {exportSettings.fps} FPS · H.264 + AAC MP4 · {Math.round(exportSettings.duration * exportSettings.fps).toLocaleString()}{' '}
                  frames
                </div>
              )}
              {fs.map((f) => (
                <SettingField
                  key={f.key}
                  field={f}
                  value={groupValues(f)[f.key]}
                  extra={groupValues(f)}
                  onChange={(v, extra) => {
                    setField(f.group, f.key, v);
                    if (extra) for (const [k, x] of Object.entries(extra)) setField(f.group, k, x);
                  }}
                />
              ))}
              {sec.id === 'export' && (
                <>
                  <div className="flex flex-wrap gap-1">
                    {DURATION_PRESETS.map((d) => (
                      <button
                        key={d}
                        onClick={() => setField('export', 'duration', d)}
                        className={`rounded-md border px-2 py-0.5 text-xs ${exportSettings.duration === d ? 'border-violet-500 bg-violet-500/20' : 'border-white/10 hover:bg-white/5'}`}
                      >
                        {d}s
                      </button>
                    ))}
                    <span className="self-center pl-1 text-[11px] text-zinc-500">or type any custom duration above</span>
                  </div>
                  <OutputSettings />
                </>
              )}
            </Section>
          );
        })}
      </div>
    </aside>
  );
}
