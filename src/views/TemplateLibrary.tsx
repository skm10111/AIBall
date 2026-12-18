import { useState } from 'react';
import { allTemplates } from '../templates/catalog';
import { CATEGORY_NAMES, type TemplateCategory } from '../templates/types';
import { MECHANICS } from '../engine/mechanics/registry';
import { genApi } from '../export/genApi';
import { useStudioStore } from '../store/useStudioStore';
import { useGenStore } from '../store/useGenStore';
import type { GenerationConfig, TemplatePreference } from '../types/generation';
import type { TemplateId } from '../types/settings';
import { Button } from '../components/ui';
import { TemplateThumb, act, useData } from './common';

function pref(cfg: GenerationConfig | null, id: TemplateId): TemplatePreference {
  return { enabled: true, favourite: false, weight: 1, ...(cfg?.templates[id] ?? {}) };
}

export function TemplateLibrary() {
  const { data: cfg } = useData(() => genApi.config());
  const { data: stats } = useData(() => genApi.overview().then((o) => o.stats));
  const [category, setCategory] = useState<TemplateCategory | ''>('');
  const [query, setQuery] = useState('');
  const select = useStudioStore((s) => s.selectTemplate);
  const setView = useGenStore((s) => s.setView);
  const defs = allTemplates().filter((d) => (!category || d.category === category) && `${d.name} ${d.description}`.toLowerCase().includes(query.toLowerCase()));
  const categories = [...new Set(allTemplates().map((d) => d.category))];

  const savePref = (id: TemplateId, patch: Partial<TemplatePreference>) => void act(() => genApi.saveConfig({ templates: { [id]: { ...pref(cfg, id), ...patch } } }));

  return (
    <div className="mx-auto max-w-6xl p-6">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h2 className="mr-3 text-lg font-semibold">Template Library</h2>
        <input placeholder="Search…" value={query} onChange={(e) => setQuery(e.target.value)} className="w-48 rounded-md border border-white/10 bg-black/30 px-2 py-1 text-sm" />
        <button onClick={() => setCategory('')} className={`rounded-full px-2.5 py-0.5 text-xs ${!category ? 'bg-violet-600 text-white' : 'bg-white/5 text-zinc-400'}`}>
          All ({allTemplates().length})
        </button>
        {categories.map((c) => (
          <button
            key={c}
            onClick={() => setCategory(c)}
            className={`rounded-full px-2.5 py-0.5 text-xs ${category === c ? 'bg-violet-600 text-white' : 'bg-white/5 text-zinc-400'}`}
          >
            {CATEGORY_NAMES[c]}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {defs.map((d) => {
          const p = pref(cfg, d.id);
          const st = stats?.[d.id];
          return (
            <div key={d.id} className={`flex gap-3 rounded-xl border bg-[#141823] p-3 ${p.enabled ? 'border-white/10' : 'border-white/5 opacity-60'}`}>
              <TemplateThumb id={d.id} width={110} className="w-[92px] shrink-0" />
              <div className="flex min-w-0 flex-1 flex-col">
                <div className="flex items-center gap-1">
                  <span className="truncate font-medium">{d.name}</span>
                  {d.legacy && <span className="rounded bg-white/10 px-1 text-[10px] text-zinc-400">V1</span>}
                  <button
                    className="ml-auto text-lg leading-none"
                    title={p.favourite ? 'Favourite (picked 1.5× as often)' : 'Mark as favourite'}
                    onClick={() => savePref(d.id, { favourite: !p.favourite })}
                  >
                    {p.favourite ? '★' : '☆'}
                  </button>
                </div>
                <div className="text-xs text-violet-300/80">{CATEGORY_NAMES[d.category]}</div>
                <p className="mt-1 line-clamp-2 text-xs text-zinc-400">{d.description}</p>
                <div className="mt-1 flex flex-wrap gap-1">
                  {d.mechanics.slice(0, 4).map((m) => (
                    <span key={m} className="rounded bg-white/5 px-1.5 text-[10px] text-zinc-400">
                      {MECHANICS[m]?.name ?? m}
                    </span>
                  ))}
                </div>
                <div className="mt-1 text-[11px] text-zinc-500">
                  {st ? `${st.generated} planned · ${st.rendered} rendered${st.lastUsed ? ` · last ${st.lastUsed}` : ''}` : 'Not used yet'} · {d.durationRange[0]}–
                  {d.durationRange[1]} s
                </div>
                <div className="mt-auto flex items-center gap-2 pt-2">
                  <Button
                    className="!px-2 !py-0.5 text-xs"
                    onClick={() => {
                      select(d.id);
                      setView('studio');
                    }}
                  >
                    Open in Studio
                  </Button>
                  <label className="flex items-center gap-1 text-xs text-zinc-400" title="Include in automatic generation">
                    <input type="checkbox" checked={p.enabled} onChange={(e) => savePref(d.id, { enabled: e.target.checked })} /> Auto
                  </label>
                  <label className="flex items-center gap-1 text-xs text-zinc-400" title="How often the generator picks this template (1 = normal)">
                    Weight
                    <select
                      value={p.weight}
                      onChange={(e) => savePref(d.id, { weight: Number(e.target.value) })}
                      className="rounded border border-white/10 bg-black/30 px-1 text-xs"
                    >
                      {[0.5, 1, 1.5, 2, 3].map((w) => (
                        <option key={w} value={w}>
                          {w}×
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
