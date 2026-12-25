import { useEffect, useState } from 'react';
import { genApi } from '../export/genApi';
import { THEMES } from '../engine/themes/themes';
import { OBJECTS } from '../engine/objects/objects';
import { OBJECT_KINDS, type ObjectKind } from '../types/settings';
import type { GenerationConfig, UniquenessWindow } from '../types/generation';
import { Button } from '../components/ui';
import { useJobStore } from '../store/useJobStore';
import { api } from '../export/api';
import { Card, ConfirmDelete, act, deleteMessage, useData } from './common';

const WINDOWS: Array<[UniquenessWindow, string]> = [
  [30, '30 days'],
  [90, '90 days'],
  [180, '180 days'],
  [365, '365 days'],
  ['lifetime', 'Lifetime'],
];

function Chips<T extends string>({ all, selected, label, onChange }: { all: Array<[T, string]>; selected: T[]; label: (v: T) => string; onChange: (v: T[]) => void }) {
  const none = selected.length === 0;
  return (
    <div className="flex flex-wrap gap-1">
      <button onClick={() => onChange([])} className={`rounded-full px-2 py-0.5 text-xs ${none ? 'bg-violet-600 text-white' : 'bg-white/5 text-zinc-400'}`}>
        All
      </button>
      {all.map(([v]) => {
        const on = selected.includes(v);
        return (
          <button
            key={v}
            onClick={() => onChange(on ? selected.filter((x) => x !== v) : [...selected, v])}
            className={`rounded-full px-2 py-0.5 text-xs ${on ? 'bg-violet-500/30 text-white ring-1 ring-violet-500/60' : 'bg-white/5 text-zinc-400'}`}
          >
            {label(v)}
          </button>
        );
      })}
    </div>
  );
}

export function GenerationSettings() {
  const { data } = useData(() => genApi.config());
  const [c, setC] = useState<GenerationConfig | null>(null);
  const system = useJobStore((s) => s.system);
  const setSystem = useJobStore((s) => s.setSystem);
  const [outDir, setOutDir] = useState('');
  useEffect(() => {
    if (data && !c) setC(data);
  }, [data, c]);
  useEffect(() => {
    if (system) setOutDir(system.config.outputDir);
  }, [system]);
  if (!c) return <div className="p-6 text-zinc-500">Loading…</div>;
  const up = (patch: Partial<GenerationConfig>) => setC({ ...c, ...patch });
  const input = 'mt-1 block rounded-md border border-white/10 bg-black/30 px-2 py-1 text-sm text-zinc-100';
  const dirty = JSON.stringify(c) !== JSON.stringify(data);

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4 p-6">
      <div className="flex items-center gap-3">
        <h2 className="text-lg font-semibold">Generation settings</h2>
        <div className="flex-1" />
        <Button variant="ghost" disabled={!dirty} onClick={() => setC(data)}>
          Discard
        </Button>
        <Button variant="primary" disabled={!dirty} onClick={() => void act(() => genApi.saveConfig(c), 'Settings saved').then((r) => r && setC(r))}>
          Save
        </Button>
      </div>
      <Card title="Uniqueness">
        <div className="flex flex-wrap gap-6 text-xs text-zinc-400">
          <label>
            Minimum novelty (0–100)
            <input type="number" min={0} max={100} value={c.minNovelty} onChange={(e) => up({ minNovelty: Number(e.target.value) })} className={`${input} w-24`} />
          </label>
          <label>
            Uniqueness window
            <select
              value={String(c.window)}
              onChange={(e) => up({ window: (e.target.value === 'lifetime' ? 'lifetime' : Number(e.target.value)) as UniquenessWindow })}
              className={input}
            >
              {WINDOWS.map(([v, l]) => (
                <option key={String(v)} value={String(v)}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <label>
            Candidates per slot
            <input type="number" min={5} max={400} value={c.attemptsPerSlot} onChange={(e) => up({ attemptsPerSlot: Number(e.target.value) })} className={`${input} w-24`} />
          </label>
          <label>
            Preflight retries
            <input type="number" min={0} max={10} value={c.maxRetries} onChange={(e) => up({ maxRetries: Number(e.target.value) })} className={`${input} w-24`} />
          </label>
          <label title="Concepts scoring below this are regenerated (0 = off). The score is a heuristic of hook, pacing, variety, competition, progression, finish, readability and technical quality — not a view prediction.">
            Minimum entertainment score
            <input
              type="number"
              min={0}
              max={95}
              value={c.minEntertainmentScore ?? 55}
              onChange={(e) => up({ minEntertainmentScore: Number(e.target.value) })}
              className={`${input} w-24`}
            />
          </label>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-zinc-500">
          Every concept is checked against all planned, queued and rendered videos inside the window: identical settings (exact hash) and identical concept structures are never
          repeated, and the weighted novelty score must reach the minimum. Recent videos count fully, older ones progressively less. When no candidate reaches the minimum the slot
          is reported as a shortfall — the minimum is never lowered silently. After the preflight run, behaviour is compared too.
        </p>
      </Card>
      <Card title="Video format">
        <div className="flex flex-wrap gap-4 text-xs text-zinc-400">
          <label>
            Aspect
            <select value={c.aspect} onChange={(e) => up({ aspect: e.target.value as GenerationConfig['aspect'] })} className={input}>
              <option value="9:16">9:16 (Shorts / Reels)</option>
              <option value="1:1">1:1</option>
              <option value="16:9">16:9</option>
            </select>
          </label>
          <label>
            Resolution
            <select value={c.resolution} onChange={(e) => up({ resolution: Number(e.target.value) as GenerationConfig['resolution'] })} className={input}>
              {[720, 1080, 1440, 2160].map((r) => (
                <option key={r} value={r}>
                  {r}p
                </option>
              ))}
            </select>
          </label>
          <label>
            FPS
            <select value={c.fps} onChange={(e) => up({ fps: Number(e.target.value) as GenerationConfig['fps'] })} className={input}>
              <option value={30}>30</option>
              <option value={60}>60</option>
            </select>
          </label>
          <label>
            Quality
            <select value={c.quality} onChange={(e) => up({ quality: e.target.value as GenerationConfig['quality'] })} className={input}>
              <option value="standard">Standard</option>
              <option value="high">High</option>
              <option value="maximum">Maximum</option>
            </select>
          </label>
          <label>
            Duration min (s)
            <input type="number" min={10} max={180} value={c.durationMin} onChange={(e) => up({ durationMin: Number(e.target.value) })} className={`${input} w-20`} />
          </label>
          <label>
            Duration max (s)
            <input type="number" min={10} max={600} value={c.durationMax} onChange={(e) => up({ durationMax: Number(e.target.value) })} className={`${input} w-20`} />
          </label>
        </div>
        <p className="mt-2 text-xs text-zinc-500">Each template has its own recommended length; the generator picks a duration inside both ranges.</p>
      </Card>
      <Card title="Variety">
        <div className="flex flex-col gap-4 text-xs text-zinc-400">
          <div>
            Difficulty mix
            <div className="mt-1 flex gap-4">
              {(['easy', 'medium', 'hard'] as const).map((d) => (
                <label key={d} className="capitalize">
                  {d}
                  <input
                    type="number"
                    min={0}
                    max={10}
                    value={c.difficultyMix[d]}
                    onChange={(e) => up({ difficultyMix: { ...c.difficultyMix, [d]: Number(e.target.value) } })}
                    className={`${input} w-16`}
                  />
                </label>
              ))}
            </div>
          </div>
          <div>
            Themes the generator may use
            <div className="mt-1">
              <Chips
                all={THEMES.map((t) => [t.id, t.name] as [string, string])}
                selected={c.themes}
                label={(v) => THEMES.find((t) => t.id === v)?.name ?? v}
                onChange={(themes) => up({ themes })}
              />
            </div>
          </div>
          <div>
            Objects the generator may use
            <div className="mt-1">
              <Chips<ObjectKind>
                all={OBJECT_KINDS.map((k) => [k, OBJECTS[k].name] as [ObjectKind, string])}
                selected={c.objects}
                label={(v) => OBJECTS[v].name}
                onChange={(objects) => up({ objects })}
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm text-zinc-300">
            <input type="checkbox" checked={c.includeLegacy} onChange={(e) => up({ includeLegacy: e.target.checked })} /> Include the 3 original templates (Ball Multiplier, Ball
            Escape, Crush & Double)
          </label>
          <p className="text-zinc-500">Enable / disable individual templates, favourites and weights in the Template Library.</p>
        </div>
      </Card>
      <Card title="Output & upload">
        <div className="flex flex-col gap-3 text-xs text-zinc-400">
          <label>
            Output folder (videos go to &lt;folder&gt;/&lt;planning date&gt;/ with a .json metadata file and a .jpg thumbnail)
            <div className="mt-1 flex gap-2">
              <input
                value={outDir}
                onChange={(e) => setOutDir(e.target.value)}
                className="flex-1 rounded-md border border-white/10 bg-black/30 px-2 py-1 font-mono text-sm text-zinc-100"
              />
              <Button
                disabled={!system || outDir === system.config.outputDir}
                onClick={() => void act(() => api.setConfig({ outputDir: outDir }), 'Output folder saved').then((cfg) => cfg && system && setSystem({ ...system, config: cfg }))}
              >
                Save folder
              </Button>
            </div>
          </label>
          <label className="flex items-center gap-2 text-sm text-zinc-300">
            <input type="checkbox" checked={c.autoUpload} onChange={(e) => up({ autoUpload: e.target.checked })} /> Upload each generated video to Google Drive after it renders
          </label>
          <p className="text-zinc-500">Uploads stay private in your Drive (never made public). If an upload fails the local video is kept and you can retry from History.</p>
        </div>
      </Card>
      <ClearHistoryCard />
    </div>
  );
}

/** Start over: removes every video record, plan and queue entry (generator settings stay). */
function ClearHistoryCard() {
  const [open, setOpen] = useState(false);
  return (
    <Card title="Clear history">
      <div className="flex flex-col gap-2 text-xs text-zinc-400">
        <p>
          Removes every video record, every plan and the queue, so planning starts fresh. The settings on this page are kept. Video files on disk are kept unless you choose to
          delete them too.
        </p>
        <div>
          <Button variant="danger" onClick={() => setOpen(true)}>
            Clear all history…
          </Button>
        </div>
      </div>
      {open && (
        <ConfirmDelete
          title="Clear all generation history?"
          message="Every video record, plan and queue entry is deleted. This cannot be undone."
          typed
          onConfirm={(files) => act(() => genApi.clearHistory(files), deleteMessage)}
          onClose={() => setOpen(false)}
        />
      )}
    </Card>
  );
}
