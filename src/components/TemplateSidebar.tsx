import { TEMPLATE_INFO } from '../settings/defaults';
import { useStudioStore } from '../store/useStudioStore';
import { useState } from 'react';
import { TEMPLATE_IDS, type TemplateId } from '../types/settings';
import { templateDef, templatesByCategory } from '../templates/catalog';
import { CATEGORY_NAMES, type TemplateCategory } from '../templates/types';

function Thumb({ id }: { id: TemplateId }) {
  if (id === 'ball-multiplier')
    return (
      <svg viewBox="0 0 40 40" className="h-10 w-10">
        <circle cx="20" cy="20" r="16" fill="none" stroke="#fff" strokeWidth="2" />
        <circle cx="14" cy="16" r="3" fill="#ff4d6d" />
        <circle cx="24" cy="24" r="3" fill="#ffd166" />
        <circle cx="25" cy="13" r="3" fill="#06d6a0" />
        <circle cx="15" cy="27" r="3" fill="#4cc9f0" />
      </svg>
    );
  if (id === 'ball-escape')
    return (
      <svg viewBox="0 0 40 40" className="h-10 w-10" fill="none" strokeWidth="2" strokeLinecap="round">
        <path d="M20 6a14 14 0 1 1-12.1 7" stroke="#f72585" />
        <path d="M20 11a9 9 0 1 1-7.8 4.5" stroke="#7209b7" transform="rotate(140 20 20)" />
        <path d="M20 16a4 4 0 1 1-3.5 2" stroke="#4cc9f0" transform="rotate(260 20 20)" />
        <circle cx="20" cy="20" r="2" fill="#fff" />
      </svg>
    );
  return (
    <svg viewBox="0 0 40 40" className="h-10 w-10">
      <rect x="5" y="5" width="30" height="30" fill="none" stroke="#c7d2fe" strokeWidth="2" />
      <rect x="14" y="5" width="12" height="14" fill="#9aa4b8" />
      <circle cx="11" cy="31" r="3" fill="#ff4d6d" />
      <circle cx="18" cy="31" r="3" fill="#ffd166" />
      <circle cx="25" cy="31" r="3" fill="#06d6a0" />
    </svg>
  );
}

const CATEGORY_COLOR: Record<TemplateCategory, string> = {
  multiplication: '#ff4d6d',
  race: '#ffd166',
  escape: '#f72585',
  merge: '#06d6a0',
  competition: '#4cc9f0',
  destruction: '#fb8500',
  forces: '#a78bfa',
  survival: '#ef476f',
  puzzle: '#8ecae6',
  transformation: '#c77dff',
  chain: '#90be6d',
};

function CategoryGlyph({ id }: { id: TemplateId }) {
  const def = templateDef(id);
  const color = CATEGORY_COLOR[def.category];
  return (
    <svg viewBox="0 0 40 40" className="h-10 w-10">
      <rect x="4" y="4" width="32" height="32" rx="8" fill="none" stroke={color} strokeWidth="2" opacity="0.8" />
      <text x="20" y="25.5" textAnchor="middle" fontSize="14" fontWeight="700" fill={color} fontFamily="Arial">
        {def.short.slice(0, 2).toUpperCase()}
      </text>
    </svg>
  );
}

export function TemplateSidebar() {
  const template = useStudioStore((s) => s.template);
  const select = useStudioStore((s) => s.selectTemplate);
  const reset = useStudioStore((s) => s.resetTemplate);
  const [query, setQuery] = useState('');
  const groups = templatesByCategory();
  const q = query.trim().toLowerCase();

  return (
    <aside className="flex w-60 shrink-0 flex-col border-r border-white/10 bg-[#11141c]">
      <div className="flex items-center gap-2 px-3 pb-2 pt-3">
        <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">Templates</span>
        <span className="text-xs text-zinc-600">{TEMPLATE_IDS.length}</span>
      </div>
      <div className="px-2 pb-2">
        <input placeholder="Search templates…" value={query} onChange={(e) => setQuery(e.target.value)} className="w-full rounded-md border border-white/10 bg-black/30 px-2 py-1 text-xs text-zinc-100 outline-none focus:border-violet-500/60" />
      </div>
      <nav className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-2 pb-2">
        {groups.map(({ category: cat, templates: defs }) => {
          const list = defs.filter((d) => !q || `${d.name} ${d.description}`.toLowerCase().includes(q));
          if (!list.length) return null;
          return (
            <div key={cat} className="mb-1">
              <div className="px-1.5 pb-0.5 pt-2 text-[10px] font-semibold uppercase tracking-wider" style={{ color: CATEGORY_COLOR[cat] }}>
                {CATEGORY_NAMES[cat]}
              </div>
              {list.map((d) => {
                const active = d.id === template;
                return (
                  <button
                    key={d.id}
                    onClick={() => select(d.id)}
                    title={d.description}
                    className={`flex w-full items-center gap-2.5 rounded-lg border px-2 py-1.5 text-left transition-colors ${active ? 'border-violet-500/60 bg-violet-500/15' : 'border-transparent hover:bg-white/5'}`}
                  >
                    <div className="shrink-0 scale-90 rounded-md bg-black/40 p-0.5">{d.legacy ? <Thumb id={d.id} /> : <CategoryGlyph id={d.id} />}</div>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium">{d.name}</div>
                      <div className="truncate text-[11px] text-zinc-500">{d.description}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          );
        })}
      </nav>
      <div className="border-t border-white/10 p-3">
        <button
          className="w-full rounded-md border border-white/10 px-3 py-1.5 text-xs text-zinc-300 hover:bg-white/5"
          onClick={() => {
            if (confirm(`Reset all ${TEMPLATE_INFO[template].name} settings to defaults?`)) reset();
          }}
        >
          Reset {TEMPLATE_INFO[template].short} to defaults
        </button>
      </div>
    </aside>
  );
}
