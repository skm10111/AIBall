/**
 * Smart Power Grid: the Character Universe (character memory engine). Compact management of memories, promises,
 * story arcs, relationships, running jokes, hand-made story events and audience notes; export / import; and the
 * review of the memory changes an episode proposes (shown with the ending).
 */
import { useMemo, useState } from 'react';
import { Button } from '../../components/ui';
import { Card } from '../common';
import { smartApi, universeExportUrl, type Draft, type SmartOverview } from '../../export/smartApi';
import { useJobStore } from '../../store/useJobStore';
import { CHAR_KEYS, EMOTIONS, type CharKey, type Emotion } from '../../smart/types';
import {
  ALL_MEMORY_CATEGORIES,
  AUDIENCE_KINDS,
  MEMORY_STATUSES,
  memoryGroup,
  memoryLabel,
  type AudienceKind,
  type CharacterMemory,
  type EventKind,
  type MemoryCategory,
  type MemoryProposals,
  type MemoryStatus,
  type PromiseCondition,
} from '../../smart/memory/types';
import { conditionText } from '../../smart/memory/promises';
import { CHAR_COLOR, Name } from './SmartPanels';

const fail = (e: unknown) => useJobStore.getState().notify('error', (e as Error).message);
const ok = (m: string) => useJobStore.getState().notify('info', m);

type Tab = 'memories' | 'promises' | 'arcs' | 'relationships' | 'jokes' | 'events' | 'audience' | 'data';
const TABS: Array<[Tab, string]> = [
  ['memories', 'Memories'],
  ['promises', 'Promises'],
  ['arcs', 'Story arcs'],
  ['relationships', 'Relationships'],
  ['jokes', 'Running jokes'],
  ['events', 'Personal events'],
  ['audience', 'Audience'],
  ['data', 'Data'],
];

const STATUS_COLOR: Record<string, string> = {
  active: 'text-emerald-300',
  unresolved: 'text-amber-300',
  resolved: 'text-sky-300',
  archived: 'text-zinc-500',
  disabled: 'text-rose-400',
  pending: 'text-amber-300',
  'in-progress': 'text-violet-300',
  fulfilled: 'text-emerald-300',
  broken: 'text-rose-400',
  cancelled: 'text-zinc-500',
  planned: 'text-zinc-400',
  paused: 'text-zinc-400',
};

function CharPicker({
  value,
  onChange,
  profiles,
  allowNone,
}: {
  value: CharKey | '';
  onChange: (k: CharKey | '') => void;
  profiles: SmartOverview['profiles'];
  allowNone?: boolean;
}) {
  return (
    <select className="input" value={value} onChange={(e) => onChange(e.target.value as CharKey | '')}>
      {allowNone && <option value="">(anyone)</option>}
      {CHAR_KEYS.map((k) => (
        <option key={k} value={k}>
          {profiles[k].name}
        </option>
      ))}
    </select>
  );
}

function CharChecks({ value, onChange, profiles, except }: { value: CharKey[]; onChange: (v: CharKey[]) => void; profiles: SmartOverview['profiles']; except?: CharKey }) {
  return (
    <span className="inline-flex gap-2">
      {CHAR_KEYS.filter((k) => k !== except).map((k) => (
        <label key={k} className="flex items-center gap-1 text-xs">
          <input type="checkbox" checked={value.includes(k)} onChange={(e) => onChange(e.target.checked ? [...value, k] : value.filter((x) => x !== k))} />
          <span style={{ color: CHAR_COLOR[k] }}>{profiles[k].name}</span>
        </label>
      ))}
    </span>
  );
}

// ---- the panel ----------------------------------------------------------------------------------------------------

export function UniversePanel({ ov, onChange }: { ov: SmartOverview; onChange: () => void }) {
  const [tab, setTab] = useState<Tab>('memories');
  const m = ov.memory;
  const next = m.next;
  const chosen = next.memoryId || next.eventId || next.jokeId || next.arcId || next.promiseId;
  const run = (p: Promise<unknown>, msg?: string) =>
    p
      .then(() => {
        if (msg) ok(msg);
        onChange();
      })
      .catch(fail);
  return (
    <Card
      title="Character Universe"
      actions={
        <span className="text-xs text-zinc-500">
          {m.memories.length} memories · {m.promises.filter((p) => p.status === 'pending' || p.status === 'in-progress').length} open promises ·{' '}
          {m.arcs.filter((a) => a.status === 'active').length}/{m.settings.maxActiveArcs} active arcs
        </span>
      }
    >
      <div className="mb-3 flex flex-wrap gap-1">
        {TABS.map(([k, label]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`rounded px-2.5 py-1 text-xs ${tab === k ? 'bg-violet-600 text-white' : 'bg-white/5 text-zinc-300 hover:bg-white/10'}`}
          >
            {label}
          </button>
        ))}
      </div>
      {chosen && (
        <div className="mb-3 flex items-center gap-2 rounded-md border border-violet-500/30 bg-violet-500/10 px-3 py-1.5 text-xs text-violet-200">
          Chosen for the next episode&apos;s story: <b>{describeNext(ov)}</b>
          <button className="ml-auto underline" onClick={() => run(smartApi.setNext('', ''))}>
            clear
          </button>
        </div>
      )}
      {tab === 'memories' && <Memories ov={ov} run={run} />}
      {tab === 'promises' && <Promises ov={ov} run={run} />}
      {tab === 'arcs' && <Arcs ov={ov} run={run} />}
      {tab === 'relationships' && <Relationships ov={ov} run={run} />}
      {tab === 'jokes' && <Jokes ov={ov} run={run} />}
      {tab === 'events' && <Events ov={ov} run={run} />}
      {tab === 'audience' && <Audience ov={ov} run={run} />}
      {tab === 'data' && <DataTab ov={ov} run={run} />}
    </Card>
  );
}

function describeNext(ov: SmartOverview): string {
  const m = ov.memory;
  const n = m.next;
  if (n.memoryId) return `memory “${m.memories.find((x) => x.id === n.memoryId)?.title ?? '?'}”`;
  if (n.eventId) return `event “${m.events.find((x) => x.id === n.eventId)?.line ?? '?'}”`;
  if (n.jokeId) return `running joke “${m.jokes.find((x) => x.id === n.jokeId)?.title ?? '?'}”`;
  if (n.arcId) return `story arc “${m.arcs.find((x) => x.id === n.arcId)?.title ?? '?'}”`;
  const p = m.promises.find((x) => x.id === n.promiseId);
  return p ? `${ov.profiles[p.character].name}'s promise to ${p.recipient}` : '?';
}

type Run = (p: Promise<unknown>, msg?: string) => void;

// ---- memories -----------------------------------------------------------------------------------------------------

const blankMemory = (): Partial<CharacterMemory> => ({
  character: 'rex',
  category: 'shared-experience',
  title: '',
  phrase: '',
  description: '',
  importance: 50,
  related: [],
  permanent: false,
  autoReference: true,
});

function Memories({ ov, run }: { ov: SmartOverview; run: Run }) {
  const P = ov.profiles;
  const [q, setQ] = useState('');
  const [who, setWho] = useState<CharKey | ''>('');
  const [cat, setCat] = useState<'' | ReturnType<typeof memoryGroup>>('');
  const [status, setStatus] = useState<MemoryStatus | ''>('');
  const [form, setForm] = useState<Partial<CharacterMemory> | null>(null);
  const [editing, setEditing] = useState<string>('');
  const list = useMemo(
    () =>
      [...ov.memory.memories]
        .filter((x) => (!who || x.character === who || x.related.includes(who)) && (!cat || memoryGroup(x.category) === cat) && (!status || x.status === status))
        .filter((x) => !q || `${x.title} ${x.description} ${x.dialogue}`.toLowerCase().includes(q.toLowerCase()))
        .sort((a, b) => b.sourceEpisode - a.sourceEpisode || b.createdAt - a.createdAt),
    [ov.memory.memories, who, cat, status, q],
  );
  const save = () => {
    if (!form) return;
    run(editing ? smartApi.updateMemory(editing, form) : smartApi.addMemory(form), editing ? 'Memory saved' : 'Memory added');
    setForm(null);
    setEditing('');
  };
  return (
    <div className="space-y-2 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <input className="input w-48" placeholder="Search memories…" value={q} onChange={(e) => setQ(e.target.value)} />
        <CharPicker value={who} onChange={setWho} profiles={P} allowNone />
        <select className="input" value={cat} onChange={(e) => setCat(e.target.value as typeof cat)}>
          <option value="">all categories</option>
          {(['personal', 'emotional', 'relationship', 'competition', 'continuity'] as const).map((g) => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </select>
        <select className="input" value={status} onChange={(e) => setStatus(e.target.value as MemoryStatus | '')}>
          <option value="">any status</option>
          {MEMORY_STATUSES.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <div className="flex-1" />
        <Button
          onClick={() => {
            setEditing('');
            setForm(blankMemory());
          }}
        >
          + Add memory
        </Button>
      </div>
      {form && (
        <div className="space-y-2 rounded-lg border border-white/10 bg-white/[0.03] p-3">
          <div className="flex flex-wrap gap-2">
            <CharPicker value={form.character ?? 'rex'} onChange={(k) => setForm({ ...form, character: k as CharKey })} profiles={P} />
            <select className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as MemoryCategory })}>
              {ALL_MEMORY_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {memoryGroup(c)} · {memoryLabel(c)}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-1 text-xs text-zinc-400">
              importance{' '}
              <input
                type="number"
                min={0}
                max={100}
                className="input w-16"
                value={form.importance ?? 50}
                onChange={(e) => setForm({ ...form, importance: Number(e.target.value) })}
              />
            </label>
          </div>
          <input
            className="input w-full"
            placeholder="Title (e.g. Rocky steals Rex's lucky cap)"
            maxLength={120}
            value={form.title ?? ''}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
          />
          <input
            className="input w-full"
            placeholder="How the character says it in a sentence (e.g. the day Rocky stole my cap)"
            maxLength={80}
            value={form.phrase ?? ''}
            onChange={(e) => setForm({ ...form, phrase: e.target.value })}
          />
          <textarea className="input h-16 w-full" placeholder="Description" value={form.description ?? ''} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-400">
            Related: <CharChecks value={form.related ?? []} onChange={(related) => setForm({ ...form, related })} profiles={P} except={form.character as CharKey} />
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={form.autoReference !== false} onChange={(e) => setForm({ ...form, autoReference: e.target.checked })} /> stories may bring it back
            </label>
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={!!form.permanent} onChange={(e) => setForm({ ...form, permanent: e.target.checked })} /> permanent
            </label>
          </div>
          <div className="flex gap-2">
            <Button variant="primary" onClick={save}>
              {editing ? 'Save memory' : 'Add memory'}
            </Button>
            <Button variant="ghost" onClick={() => setForm(null)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
      <div className="max-h-96 overflow-y-auto">
        {!list.length && <div className="py-4 text-center text-zinc-500">No memories yet: they are proposed after each completed episode, or add one by hand.</div>}
        <table className="w-full text-left text-xs">
          <tbody>
            {list.map((x) => (
              <tr key={x.id} className="border-t border-white/5 align-top">
                <td className="py-1.5 pr-2 font-mono text-zinc-500">{x.sourceEpisode ? `#${x.sourceEpisode}` : 'manual'}</td>
                <td className="pr-2">
                  <div className="text-sm text-zinc-200">
                    {x.importance >= 80 && <span title="important">★ </span>}
                    {x.title}
                  </div>
                  <div className="text-zinc-500">
                    <Name k={x.character} profiles={P} />
                    {x.related.length > 0 && <> with {x.related.map((r) => P[r].name).join(', ')}</>} · {memoryLabel(x.category)} · {x.emotion} · importance {x.importance}
                  </div>
                  {x.dialogue && <div className="italic text-zinc-400">“{x.dialogue}”</div>}
                </td>
                <td className={`pr-2 ${STATUS_COLOR[x.status]}`}>{x.status}</td>
                <td className="pr-2 text-zinc-500">{x.references ? `used ${x.references}× (last #${x.lastReferenced})` : 'not used yet'}</td>
                <td className="whitespace-nowrap text-right">
                  <button
                    className="mr-2 text-violet-300 underline"
                    onClick={() => {
                      setEditing(x.id);
                      setForm({ ...x });
                    }}
                  >
                    edit
                  </button>
                  {x.status !== 'disabled' && (
                    <button
                      className="mr-2 text-violet-300 underline"
                      title="Use this memory in the next episode's story"
                      onClick={() => run(smartApi.setNext('memory', x.id), 'Chosen for the next episode')}
                    >
                      next
                    </button>
                  )}
                  {x.importance < 90 && (
                    <button className="mr-2 text-amber-300 underline" onClick={() => run(smartApi.updateMemory(x.id, { important: true }))}>
                      important
                    </button>
                  )}
                  {x.status !== 'archived' && x.status !== 'disabled' && (
                    <button className="mr-2 text-zinc-400 underline" onClick={() => run(smartApi.updateMemory(x.id, { status: 'archived' }))}>
                      archive
                    </button>
                  )}
                  {x.status === 'disabled' || x.status === 'archived' ? (
                    <button className="text-emerald-300 underline" onClick={() => run(smartApi.updateMemory(x.id, { status: 'active' }))}>
                      restore
                    </button>
                  ) : (
                    <button
                      className="text-rose-300 underline"
                      title="Never used in automatic stories (kept in the history)"
                      onClick={() => run(smartApi.updateMemory(x.id, { status: 'disabled' }))}
                    >
                      disable
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---- promises -----------------------------------------------------------------------------------------------------

function ConditionEditor({ value, onChange, profiles }: { value: PromiseCondition; onChange: (c: PromiseCondition) => void; profiles: SmartOverview['profiles'] }) {
  return (
    <span className="inline-flex items-center gap-1">
      <select className="input" value={value.kind} onChange={(e) => onChange({ kind: e.target.value as PromiseCondition['kind'] })}>
        <option value="win">kept by an official win</option>
        <option value="podium">kept by a top-three finish</option>
        <option value="beat">kept by finishing ahead of…</option>
        <option value="wins">kept by reaching N lifetime wins</option>
        <option value="manual">kept by hand only</option>
      </select>
      {value.kind === 'beat' && <CharPicker value={value.target ?? 'rex'} onChange={(k) => onChange({ ...value, target: k as CharKey })} profiles={profiles} />}
      {value.kind === 'wins' && (
        <input type="number" className="input w-16" min={1} value={value.count ?? 5} onChange={(e) => onChange({ ...value, count: Number(e.target.value) })} />
      )}
    </span>
  );
}

function Promises({ ov, run }: { ov: SmartOverview; run: Run }) {
  const P = ov.profiles;
  const names = Object.fromEntries(CHAR_KEYS.map((k) => [k, P[k].name])) as Record<CharKey, string>;
  const [form, setForm] = useState<{ character: CharKey; recipient: string; what: string; condition: PromiseCondition } | null>(null);
  const list = [...ov.memory.promises].sort(
    (a, b) => Number(b.status === 'pending' || b.status === 'in-progress') - Number(a.status === 'pending' || a.status === 'in-progress') || b.createdAt - a.createdAt,
  );
  return (
    <div className="space-y-2 text-sm">
      <div className="flex items-center text-xs text-zinc-500">
        A promise is kept only by a real race result that meets its condition; the race is never changed for it.
        <div className="flex-1" />
        <Button onClick={() => setForm({ character: 'carlos', recipient: '', what: 'a trophy', condition: { kind: 'win' } })}>+ Add promise</Button>
      </div>
      {form && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] p-3">
          <CharPicker value={form.character} onChange={(k) => setForm({ ...form, character: k as CharKey })} profiles={P} />
          promised
          <input className="input w-36" placeholder="recipient (Abuela Rosa)" value={form.recipient} onChange={(e) => setForm({ ...form, recipient: e.target.value })} />
          <input className="input w-32" placeholder="what (a trophy)" value={form.what} onChange={(e) => setForm({ ...form, what: e.target.value })} />
          <ConditionEditor value={form.condition} onChange={(condition) => setForm({ ...form, condition })} profiles={P} />
          <Button
            variant="primary"
            onClick={() => {
              run(smartApi.addPromise(form), 'Promise added');
              setForm(null);
            }}
          >
            Add
          </Button>
          <Button variant="ghost" onClick={() => setForm(null)}>
            Cancel
          </Button>
        </div>
      )}
      {!list.length && <div className="py-4 text-center text-zinc-500">No promises yet. Stories make them (“I promised Abuela…”), or add one.</div>}
      {list.map((p) => {
        const open = p.status === 'pending' || p.status === 'in-progress';
        return (
          <div key={p.id} className="flex flex-wrap items-center gap-2 border-t border-white/5 py-1.5 text-xs">
            <Name k={p.character} profiles={P} />
            <span className="text-zinc-200">
              → {p.recipient}: {p.what}
            </span>
            <span className={STATUS_COLOR[p.status]}>{p.status}</span>
            <span className="text-zinc-500">
              since #{p.sourceEpisode} · {conditionText(p.condition, names)}
              {p.fulfilledEpisode ? ` · kept in #${p.fulfilledEpisode}` : ''}
              {p.progress.length ? ` · ${p.progress[p.progress.length - 1].note}` : ''}
            </span>
            <div className="flex-1" />
            {open && (
              <>
                <button className="text-violet-300 underline" onClick={() => run(smartApi.setNext('promise', p.id), 'Chosen for the next episode')}>
                  next
                </button>
                {p.condition.kind === 'manual' && (
                  <button className="text-emerald-300 underline" onClick={() => run(smartApi.updatePromise(p.id, { status: 'fulfilled' }))}>
                    mark kept
                  </button>
                )}
                <button className="text-rose-300 underline" onClick={() => run(smartApi.updatePromise(p.id, { status: 'broken' }))}>
                  broken
                </button>
                <button className="text-zinc-400 underline" onClick={() => run(smartApi.updatePromise(p.id, { status: 'cancelled' }))}>
                  cancel
                </button>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ---- arcs ---------------------------------------------------------------------------------------------------------

function Arcs({ ov, run }: { ov: SmartOverview; run: Run }) {
  const P = ov.profiles;
  const m = ov.memory;
  const [form, setForm] = useState<{ character: CharKey; title: string; objective: string; supporting: CharKey[] } | null>(null);
  const list = [...m.arcs].sort(
    (a, b) =>
      ['active', 'planned', 'paused', 'resolved', 'cancelled'].indexOf(a.status) - ['active', 'planned', 'paused', 'resolved', 'cancelled'].indexOf(b.status) ||
      b.createdAt - a.createdAt,
  );
  return (
    <div className="space-y-2 text-sm">
      <div className="flex items-center gap-2 text-xs text-zinc-500">
        Arcs start from what really happened and end only when their condition is met. At most
        <input
          type="number"
          min={1}
          max={10}
          className="input w-14"
          value={m.settings.maxActiveArcs}
          onChange={(e) => run(smartApi.updateMemorySettings({ maxActiveArcs: Number(e.target.value) }))}
        />
        active at once.
        <div className="flex-1" />
        <Button onClick={() => setForm({ character: 'rex', title: '', objective: '', supporting: [] })}>+ Add arc</Button>
      </div>
      {form && (
        <div className="space-y-2 rounded-lg border border-white/10 bg-white/[0.03] p-3">
          <div className="flex flex-wrap items-center gap-2">
            <CharPicker value={form.character} onChange={(k) => setForm({ ...form, character: k as CharKey })} profiles={P} />
            <input
              className="input flex-1"
              placeholder="Arc title (Rex and Joye: the friendly bet)"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </div>
          <input className="input w-full" placeholder="Main objective" value={form.objective} onChange={(e) => setForm({ ...form, objective: e.target.value })} />
          <div className="text-xs text-zinc-400">
            Supporting: <CharChecks value={form.supporting} onChange={(supporting) => setForm({ ...form, supporting })} profiles={P} except={form.character} />
          </div>
          <div className="flex gap-2">
            <Button
              variant="primary"
              onClick={() => {
                run(smartApi.addArc(form), 'Arc added');
                setForm(null);
              }}
            >
              Add arc
            </Button>
            <Button variant="ghost" onClick={() => setForm(null)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
      {!list.length && (
        <div className="py-4 text-center text-zinc-500">No story arcs yet: they begin from promises, losing runs, close races to a milestone and helping hands.</div>
      )}
      {list.map((a) => (
        <div key={a.id} className="border-t border-white/5 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-zinc-200">{a.title}</span>
            <span className={STATUS_COLOR[a.status]}>{a.status}</span>
            <span className="text-zinc-500">
              from #{a.startEpisode} · stage: {a.stages[a.stage] ?? a.stage} ({a.stage + 1}/{a.stages.length}) · {a.memoryIds.length} memories
            </span>
            <div className="flex-1" />
            {(a.status === 'active' || a.status === 'planned') && (
              <button className="text-violet-300 underline" onClick={() => run(smartApi.setNext('arc', a.id), 'Chosen for the next episode')}>
                next
              </button>
            )}
            {a.status === 'active' && (
              <button className="text-zinc-300 underline" onClick={() => run(smartApi.setArcStatus(a.id, 'paused'))}>
                pause
              </button>
            )}
            {(a.status === 'paused' || a.status === 'planned') && (
              <button className="text-emerald-300 underline" onClick={() => run(smartApi.setArcStatus(a.id, 'active'))}>
                resume
              </button>
            )}
            {a.status !== 'resolved' && a.status !== 'cancelled' && (
              <>
                <button
                  className="text-sky-300 underline"
                  onClick={() => {
                    const note = window.prompt('How did it end?', '') ?? '';
                    run(smartApi.setArcStatus(a.id, 'resolved', note));
                  }}
                >
                  resolve
                </button>
                <button className="text-rose-300 underline" onClick={() => run(smartApi.setArcStatus(a.id, 'cancelled'))}>
                  cancel
                </button>
              </>
            )}
          </div>
          <div className="text-zinc-500">
            {a.objective}
            {a.supporting.length > 0 && <> · with {a.supporting.map((k) => P[k].name).join(', ')}</>} · ends: {a.completion}
          </div>
          {a.log.length > 1 && (
            <div className="text-zinc-500">
              Latest: #{a.log[a.log.length - 1].episode} {a.log[a.log.length - 1].note}
            </div>
          )}
          {a.outcome && <div className="text-sky-300">Outcome: {a.outcome}</div>}
        </div>
      ))}
    </div>
  );
}

// ---- relationships ------------------------------------------------------------------------------------------------

function Relationships({ ov, run }: { ov: SmartOverview; run: Run }) {
  const P = ov.profiles;
  return (
    <div className="space-y-1 text-sm">
      <div className="text-xs text-zinc-500">Relationships change a little after each episode and steer who answers whom; the numbers stay internal (never in a video).</div>
      {ov.relationshipSummaries.map((r) => {
        const rel = ov.memory.relationships[r.pair];
        return (
          <div key={r.pair} className="flex flex-wrap items-center gap-2 border-t border-white/5 py-1.5">
            <span className="w-32">
              <Name k={r.a} profiles={P} /> & <Name k={r.b} profiles={P} />
            </span>
            <span className="flex-1 text-zinc-300">{r.text}</span>
            <span className="text-xs text-zinc-500">
              {rel?.shared.length ? `${rel.shared.length} shared memories · ` : ''}
              {rel?.lastFeatured ? `featured #${rel.lastFeatured}` : 'not featured yet'}
            </span>
            <button
              className="text-xs text-zinc-400 underline"
              onClick={() => {
                const d = window.prompt('Current disagreement between them (empty = none):', rel?.disagreements[rel.disagreements.length - 1] ?? '');
                if (d !== null) run(smartApi.updateRelationship(r.pair, { disagreements: d.trim() ? [d.trim()] : [] }));
              }}
            >
              disagreement
            </button>
            <button
              className="text-xs text-zinc-500 underline"
              onClick={() => window.confirm('Reset this relationship to its starting values?') && run(smartApi.updateRelationship(r.pair, { reset: true }))}
            >
              reset
            </button>
          </div>
        );
      })}
    </div>
  );
}

// ---- running jokes ------------------------------------------------------------------------------------------------

/** one variation per block; lines "A: text" (the joke's owner) or "B: text" (another character); blank line between */
const toText = (v: Array<Array<{ by: string; text: string }>>) => v.map((x) => x.map((l) => `${l.by === 'owner' ? 'A' : 'B'}: ${l.text}`).join('\n')).join('\n\n');
const fromText = (t: string) =>
  t
    .split(/\n\s*\n/)
    .map((block) =>
      block
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .map((l) => ({ by: /^b\s*:/i.test(l) ? ('other' as const) : ('owner' as const), text: l.replace(/^[ab]\s*:\s*/i, '') })),
    )
    .filter((x) => x.length);

function Jokes({ ov, run }: { ov: SmartOverview; run: Run }) {
  const P = ov.profiles;
  const [edit, setEdit] = useState<{ id: string; title: string; text: string; cooldown: number; owner: CharKey } | null>(null);
  return (
    <div className="space-y-2 text-sm">
      <div className="flex items-center text-xs text-zinc-500">
        Each telling uses a different variation and waits for its cooldown. Lines: “A:” the joke&apos;s owner, “B:” a friend; {'{pet}'} / {'{sister}'} come from the profile.
        <div className="flex-1" />
        <Button onClick={() => setEdit({ id: '', title: '', text: 'A: \nB: \nA: ', cooldown: 12, owner: 'rex' })}>+ Add joke</Button>
      </div>
      {edit && (
        <div className="space-y-2 rounded-lg border border-white/10 bg-white/[0.03] p-3">
          <div className="flex flex-wrap gap-2">
            {!edit.id && <CharPicker value={edit.owner} onChange={(k) => setEdit({ ...edit, owner: k as CharKey })} profiles={P} />}
            <input className="input flex-1" placeholder="Title" value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} />
            <label className="flex items-center gap-1 text-xs text-zinc-400">
              cooldown <input type="number" min={1} className="input w-16" value={edit.cooldown} onChange={(e) => setEdit({ ...edit, cooldown: Number(e.target.value) })} />
            </label>
          </div>
          <textarea className="input h-40 w-full font-mono text-xs" value={edit.text} onChange={(e) => setEdit({ ...edit, text: e.target.value })} />
          <div className="flex gap-2">
            <Button
              variant="primary"
              onClick={() => {
                const body = { title: edit.title, cooldown: edit.cooldown, variations: fromText(edit.text) };
                run(edit.id ? smartApi.updateJoke(edit.id, body) : smartApi.addJoke({ ...body, owner: edit.owner }), 'Running joke saved');
                setEdit(null);
              }}
            >
              Save
            </Button>
            <Button variant="ghost" onClick={() => setEdit(null)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
      {ov.memory.jokes.map((j) => (
        <div key={j.id} className="flex flex-wrap items-center gap-2 border-t border-white/5 py-1.5 text-xs">
          <Name k={j.owner} profiles={P} />
          <span className="text-sm text-zinc-200">{j.title.replace('{pet}', P[j.owner].pets.find((x) => x.enabled)?.name ?? 'the pet')}</span>
          <span className="text-zinc-500">
            {j.variations.length} variations · told {j.uses}× {j.lastUsed ? `(last #${j.lastUsed})` : ''} {j.originalEpisode ? `· first in #${j.originalEpisode}` : ''} · every{' '}
            {j.cooldown}+ episodes
          </span>
          <div className="flex-1" />
          {j.active && (
            <button className="text-violet-300 underline" onClick={() => run(smartApi.setNext('joke', j.id), 'Chosen for the next episode')}>
              next
            </button>
          )}
          <button className="text-zinc-300 underline" onClick={() => setEdit({ id: j.id, title: j.title, text: toText(j.variations), cooldown: j.cooldown, owner: j.owner })}>
            edit
          </button>
          <button className={j.active ? 'text-rose-300 underline' : 'text-emerald-300 underline'} onClick={() => run(smartApi.updateJoke(j.id, { active: !j.active }))}>
            {j.active ? 'turn off' : 'turn on'}
          </button>
        </div>
      ))}
    </div>
  );
}

// ---- personal events (manual stories) -----------------------------------------------------------------------------

const KIND_LABEL: Record<EventKind, string> = {
  'one-time': 'One-time story',
  memory: 'Permanent memory',
  promise: 'New promise',
  arc: 'New story arc',
  joke: 'Running joke',
};

function Events({ ov, run }: { ov: SmartOverview; run: Run }) {
  const P = ov.profiles;
  const blank = {
    character: 'carlos' as CharKey,
    line: '',
    emotion: 'happy' as Emotion,
    responder: '' as CharKey | '',
    hook: '',
    stakes: '',
    kinds: ['one-time'] as EventKind[],
    memoryCategory: 'family-celebration' as MemoryCategory,
    promise: { recipient: '', what: 'a trophy', condition: { kind: 'win' } as PromiseCondition },
    scheduled: { episode: undefined as number | undefined, date: '' },
  };
  const [f, setF] = useState(blank);
  const queued = ov.memory.events.filter((e) => e.status === 'queued');
  const done = ov.memory.events
    .filter((e) => e.status !== 'queued')
    .slice(-8)
    .reverse();
  return (
    <div className="space-y-3 text-sm">
      <div className="space-y-2 rounded-lg border border-white/10 bg-white/[0.03] p-3">
        <div className="text-xs text-zinc-500">
          Write a personal event (“Today is Abuela Rosa’s birthday”, “Rex and Joye made a friendly bet”). The next suitable episode opens with it.
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <CharPicker value={f.character} onChange={(k) => setF({ ...f, character: k as CharKey })} profiles={P} />
          says
          <input
            className="input min-w-[16rem] flex-1"
            maxLength={90}
            placeholder="Today is Abuela Rosa's birthday."
            value={f.line}
            onChange={(e) => setF({ ...f, line: e.target.value })}
          />
          <select className="input" value={f.emotion} onChange={(e) => setF({ ...f, emotion: e.target.value as Emotion })}>
            {EMOTIONS.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
          answered by <CharPicker value={f.responder} onChange={(k) => setF({ ...f, responder: k })} profiles={P} allowNone />
          <input className="input w-48" placeholder="about (Abuela's birthday)" value={f.stakes} onChange={(e) => setF({ ...f, stakes: e.target.value })} />
          <input className="input w-56" placeholder="hook question (optional)" maxLength={70} value={f.hook} onChange={(e) => setF({ ...f, hook: e.target.value })} />
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-300">
          {(Object.keys(KIND_LABEL) as EventKind[]).map((k) => (
            <label key={k} className="flex items-center gap-1">
              <input type="checkbox" checked={f.kinds.includes(k)} onChange={(e) => setF({ ...f, kinds: e.target.checked ? [...f.kinds, k] : f.kinds.filter((x) => x !== k) })} />
              {KIND_LABEL[k]}
            </label>
          ))}
        </div>
        {f.kinds.includes('memory') && (
          <select className="input" value={f.memoryCategory} onChange={(e) => setF({ ...f, memoryCategory: e.target.value as MemoryCategory })}>
            {ALL_MEMORY_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {memoryLabel(c)}
              </option>
            ))}
          </select>
        )}
        {f.kinds.includes('promise') && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            promise to{' '}
            <input className="input w-36" value={f.promise.recipient} placeholder="Lucía" onChange={(e) => setF({ ...f, promise: { ...f.promise, recipient: e.target.value } })} />
            <input className="input w-28" value={f.promise.what} onChange={(e) => setF({ ...f, promise: { ...f.promise, what: e.target.value } })} />
            <ConditionEditor value={f.promise.condition} onChange={(condition) => setF({ ...f, promise: { ...f.promise, condition } })} profiles={P} />
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
          Scheduled (optional): episode
          <input
            type="number"
            className="input w-20"
            min={1}
            value={f.scheduled.episode ?? ''}
            onChange={(e) => setF({ ...f, scheduled: { ...f.scheduled, episode: e.target.value ? Number(e.target.value) : undefined } })}
          />
          or date <input type="date" className="input" value={f.scheduled.date} onChange={(e) => setF({ ...f, scheduled: { ...f.scheduled, date: e.target.value } })} />
          <div className="flex-1" />
          <Button
            variant="primary"
            disabled={!f.line.trim()}
            onClick={() => {
              run(
                smartApi.addEvent({
                  ...f,
                  scheduled: { ...(f.scheduled.episode ? { episode: f.scheduled.episode } : {}), ...(f.scheduled.date ? { date: f.scheduled.date } : {}) },
                } as never),
                'Event queued',
              );
              setF(blank);
            }}
          >
            Queue event
          </Button>
        </div>
      </div>
      {queued.map((e) => (
        <div key={e.id} className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-amber-300">queued</span>
          <Name k={e.character} profiles={P} />: “{e.line}”
          <span className="text-zinc-500">
            {e.kinds.map((k) => KIND_LABEL[k]).join(', ')}
            {e.scheduled.episode ? ` · episode ${e.scheduled.episode}` : ''}
            {e.scheduled.date ? ` · ${e.scheduled.date}` : ''}
          </span>
          <div className="flex-1" />
          <button className="text-violet-300 underline" onClick={() => run(smartApi.setNext('event', e.id), 'Chosen for the next episode')}>
            next
          </button>
          <button className="text-zinc-400 underline" onClick={() => run(smartApi.cancelEvent(e.id))}>
            cancel
          </button>
        </div>
      ))}
      {done.map((e) => (
        <div key={e.id} className="text-xs text-zinc-500">
          {e.status === 'used' ? `used in #${e.usedEpisode}` : 'cancelled'} · {P[e.character].name}: “{e.line}”
        </div>
      ))}
    </div>
  );
}

// ---- audience -----------------------------------------------------------------------------------------------------

function Audience({ ov, run }: { ov: SmartOverview; run: Run }) {
  const P = ov.profiles;
  const [kind, setKind] = useState<AudienceKind>('favourite');
  const [text, setText] = useState('');
  const [chars, setChars] = useState<CharKey[]>([]);
  return (
    <div className="space-y-2 text-sm">
      <div className="text-xs text-zinc-500">
        Notes you collect from comments (nothing is fetched automatically). Notes naming characters make their stories a little more likely; they never affect the race.
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <select className="input" value={kind} onChange={(e) => setKind(e.target.value as AudienceKind)}>
          {AUDIENCE_KINDS.map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
        <input className="input min-w-[14rem] flex-1" placeholder="“More Carlos and Robin episodes!”" value={text} onChange={(e) => setText(e.target.value)} />
        <CharChecks value={chars} onChange={setChars} profiles={P} />
        <Button
          variant="primary"
          disabled={!text.trim()}
          onClick={() => {
            run(smartApi.addAudience({ kind, text, chars }), 'Note added');
            setText('');
            setChars([]);
          }}
        >
          Add
        </Button>
      </div>
      {[...ov.memory.audience].reverse().map((a) => (
        <div key={a.id} className={`flex flex-wrap items-center gap-2 border-t border-white/5 py-1 text-xs ${a.status === 'dismissed' ? 'opacity-50' : ''}`}>
          <span className="text-zinc-500">{a.kind}</span>
          <span className="text-zinc-200">{a.text}</span>
          <span className="text-zinc-500">
            {a.chars.map((k) => P[k].name).join(', ')} {a.usedIn.length ? `· influenced #${a.usedIn.join(', #')}` : ''}
          </span>
          <div className="flex-1" />
          <button className="text-zinc-400 underline" onClick={() => run(smartApi.setAudienceStatus(a.id, a.status === 'open' ? 'dismissed' : 'open'))}>
            {a.status === 'open' ? 'dismiss' : 'reopen'}
          </button>
        </div>
      ))}
    </div>
  );
}

// ---- data ---------------------------------------------------------------------------------------------------------

function DataTab({ ov, run }: { ov: SmartOverview; run: Run }) {
  const s = ov.memory.settings;
  const busy = !!ov.draft && ov.draft.stage !== 'completed';
  return (
    <div className="space-y-3 text-sm">
      <div className="text-xs text-zinc-500">
        The character universe and race history live in <code>data/smart/universe.json</code> (versioned, written atomically, with a backup). Deleting old videos never removes
        them.
      </div>
      <div className="flex flex-wrap gap-2">
        <a className="inline-flex items-center rounded-md border border-white/10 bg-white/5 px-3 py-1.5 text-sm hover:bg-white/10" href={universeExportUrl} download>
          Export universe (JSON)
        </a>
        <label
          className={`inline-flex cursor-pointer items-center rounded-md border border-white/10 bg-white/5 px-3 py-1.5 text-sm hover:bg-white/10 ${busy ? 'pointer-events-none opacity-40' : ''}`}
        >
          Import universe…
          <input
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (!file) return;
              if (!window.confirm('Import replaces the whole character universe AND race history with the file. The current data is backed up first. Continue?')) return;
              void file
                .text()
                .then((t) => run(smartApi.importUniverse(JSON.parse(t)).then((r) => ok(`Imported. Previous data saved as ${r.backup || '(nothing to back up)'}`))))
                .catch(fail);
            }}
          />
        </label>
        {busy && <span className="self-center text-xs text-zinc-500">Finish or discard the episode in progress to import.</span>}
      </div>
      <div className="text-xs font-semibold text-zinc-400">Memory settings</div>
      <div className="flex flex-wrap gap-3 text-xs text-zinc-400">
        {(
          [
            ['promiseCooldown', 'Promise story every (episodes)'],
            ['arcCooldown', 'Arc story every'],
            ['relationshipCooldown', 'Same pair featured every'],
          ] as const
        ).map(([k, label]) => (
          <label key={k} className="block">
            <span className="mb-0.5 block">{label}</span>
            <input type="number" min={1} className="input w-20" defaultValue={s[k]} onBlur={(e) => run(smartApi.updateMemorySettings({ [k]: Number(e.target.value) }))} />
          </label>
        ))}
        {(Object.keys(s.cooldowns) as Array<keyof typeof s.cooldowns>).map((k) => (
          <label key={k} className="block">
            <span className="mb-0.5 block">Callback cooldown: {k}</span>
            <input
              type="number"
              min={1}
              className="input w-20"
              defaultValue={s.cooldowns[k]}
              onBlur={(e) => run(smartApi.updateMemorySettings({ cooldowns: { ...s.cooldowns, [k]: Number(e.target.value) } }))}
            />
          </label>
        ))}
        <label className="flex items-center gap-1 self-end">
          <input type="checkbox" checked={s.autoPropose} onChange={(e) => run(smartApi.updateMemorySettings({ autoPropose: e.target.checked }))} /> suggest memories after each
          episode
        </label>
      </div>
    </div>
  );
}

// ---- review of the episode's proposed memory changes (ending step) ------------------------------------------------

export function MemoryReview({ ov, d, run }: { ov: SmartOverview; d: Draft; run: (p: Promise<unknown>) => void }) {
  const p = d.proposals;
  const P = ov.profiles;
  const [local, setLocal] = useState<MemoryProposals | null>(null);
  const cur = local ?? p ?? null;
  if (!cur) return null;
  const m = ov.memory;
  const empty = !cur.memories.length && !cur.newPromises.length && !cur.promiseUpdates.length && !cur.newArcs.length && !cur.arcUpdates.length && !cur.newJokes.length;
  const set = (patch: Partial<MemoryProposals>) => setLocal({ ...cur, ...patch });
  const tick = <T extends { accept: boolean }>(key: keyof MemoryProposals, list: T[], i: number, v: boolean) =>
    set({ [key]: list.map((x, j) => (j === i ? { ...x, accept: v } : x)) } as Partial<MemoryProposals>);
  const relText = cur.relationships.filter((r) => r.kind !== 'drift');
  return (
    <div className="mt-4 rounded-lg border border-violet-500/20 bg-violet-500/5 p-3 text-sm">
      <div className="mb-1 flex items-center text-xs font-semibold uppercase tracking-wide text-violet-300">
        Character memory: what this episode adds
        <span className="ml-2 font-normal normal-case text-zinc-500">saved only after the video renders and validates</span>
        <div className="flex-1" />
        {local && (
          <Button
            variant="primary"
            onClick={() => {
              run(smartApi.updateProposals(local));
              setLocal(null);
            }}
          >
            Save memory choices
          </Button>
        )}
      </div>
      {empty && <div className="text-xs text-zinc-500">Nothing new worth remembering in this episode (that is normal for ordinary races).</div>}
      {cur.memories.map((x, i) => (
        <div key={x.memory.id} className="flex items-center gap-2 py-0.5 text-xs">
          <input type="checkbox" checked={x.accept} onChange={(e) => tick('memories', cur.memories, i, e.target.checked)} />
          <Name k={x.memory.character} profiles={P} />
          <input
            className="input flex-1 py-0.5 text-xs"
            value={x.memory.title}
            onChange={(e) => set({ memories: cur.memories.map((y, j) => (j === i ? { ...y, memory: { ...y.memory, title: e.target.value } } : y)) })}
          />
          <span className="text-zinc-500">
            {memoryLabel(x.memory.category)} · {x.memory.importance}
            {x.memory.permanent ? ' · permanent' : ''}
          </span>
        </div>
      ))}
      {cur.newPromises.map((x, i) => (
        <label key={x.promise.id} className="flex items-center gap-2 py-0.5 text-xs">
          <input type="checkbox" checked={x.accept} onChange={(e) => tick('newPromises', cur.newPromises, i, e.target.checked)} />
          New promise: <Name k={x.promise.character} profiles={P} /> → {x.promise.recipient}: {x.promise.what} <span className="text-zinc-500">({x.reason})</span>
        </label>
      ))}
      {cur.promiseUpdates.map((x, i) => {
        const pr = m.promises.find((y) => y.id === x.id);
        return (
          <label key={x.id} className="flex items-center gap-2 py-0.5 text-xs">
            <input type="checkbox" checked={x.accept} onChange={(e) => tick('promiseUpdates', cur.promiseUpdates, i, e.target.checked)} />
            Promise {pr ? `${P[pr.character].name} → ${pr.recipient}` : ''}: <span className={STATUS_COLOR[x.status]}>{x.status}</span>{' '}
            <span className="text-zinc-500">{x.note}</span>
          </label>
        );
      })}
      {cur.newArcs.map((x, i) => (
        <label key={x.arc.id} className="flex items-center gap-2 py-0.5 text-xs">
          <input type="checkbox" checked={x.accept} onChange={(e) => tick('newArcs', cur.newArcs, i, e.target.checked)} />
          New story arc: {x.arc.title}{' '}
          <span className="text-zinc-500">
            ({x.reason}
            {x.arc.status === 'planned' ? '; waits: arc limit reached' : ''})
          </span>
        </label>
      ))}
      {cur.arcUpdates.map((x, i) => {
        const a = m.arcs.find((y) => y.id === x.id);
        return (
          <label key={x.id} className="flex items-center gap-2 py-0.5 text-xs">
            <input type="checkbox" checked={x.accept} onChange={(e) => tick('arcUpdates', cur.arcUpdates, i, e.target.checked)} />
            Arc {a?.title ?? ''}: <span className={STATUS_COLOR[x.status]}>{x.status}</span> · {a?.stages[x.stage] ?? ''} <span className="text-zinc-500">{x.note}</span>
          </label>
        );
      })}
      {cur.newJokes.map((x, i) => (
        <label key={x.joke.id} className="flex items-center gap-2 py-0.5 text-xs">
          <input type="checkbox" checked={x.accept} onChange={(e) => tick('newJokes', cur.newJokes, i, e.target.checked)} />
          New running joke: {x.joke.title}
        </label>
      ))}
      {relText.length > 0 && (
        <div className="mt-1 text-xs text-zinc-500">
          Relationships:{' '}
          {relText.map((r) => {
            const [a, b] = r.pair.split('+') as [CharKey, CharKey];
            return (
              <span key={r.pair} className="mr-2">
                {P[a].name} & {P[b].name}: {r.note}
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}
