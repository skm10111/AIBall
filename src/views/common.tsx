import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createSimulation } from '../simulations/registry';
import { renderFrame } from '../engine/renderer/renderFrame';
import { defaultTemplateSettings } from '../settings/defaults';
import { PHYSICS_HZ } from '../engine/physics/world';
import { worldSize, type TemplateId } from '../types/settings';
import type { RecordStatus, QueueProgress } from '../types/generation';
import type { RenderAssets, Surface } from '../types/simulation';
import { templateDef } from '../templates/catalog';
import { genApi, type DeleteResult } from '../export/genApi';
import { useGenStore } from '../store/useGenStore';
import { useJobStore } from '../store/useJobStore';
import { Button, Modal, ProgressBar } from '../components/ui';

// ---- formatting ---------------------------------------------------------------------------------------------
export function fmtDuration(sec: number): string {
  if (!(sec >= 0)) return '—';
  if (sec < 60) return `${Math.round(sec)} s`;
  const m = Math.floor(sec / 60);
  if (m < 60) return `${m} min ${Math.round(sec % 60)} s`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}

export function fmtBytes(n: number): string {
  if (!n) return '—';
  return n > 1e9 ? `${(n / 1e9).toFixed(2)} GB` : `${(n / 1e6).toFixed(1)} MB`;
}

export function todayStr(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function addDaysStr(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return todayStr(new Date(y, m - 1, d + n));
}

export const templateName = (t: TemplateId) => templateDef(t)?.name ?? t;

// ---- badges -------------------------------------------------------------------------------------------------
const STATUS_STYLE: Record<RecordStatus, string> = {
  planned: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  queued: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  validating: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  rendering: 'bg-violet-500/20 text-violet-200 border-violet-500/40',
  rendered: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  uploaded: 'bg-teal-500/20 text-teal-200 border-teal-500/40',
  failed: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  cancelled: 'bg-zinc-500/15 text-zinc-400 border-zinc-500/30',
  rejected: 'bg-zinc-600/20 text-zinc-500 border-zinc-600/30',
};

export function StatusBadge({ status }: { status: RecordStatus }) {
  return <span className={`inline-block rounded border px-1.5 py-0.5 text-[11px] font-medium capitalize ${STATUS_STYLE[status]}`}>{status}</span>;
}

export function NoveltyBadge({ score, min }: { score: number; min?: number }) {
  const tone = min !== undefined && score < min ? 'text-rose-300' : score >= 90 ? 'text-emerald-300' : score >= 75 ? 'text-lime-300' : 'text-amber-300';
  return (
    <span className={`font-mono text-xs ${tone}`} title="Novelty: 0–100, how different this concept is from every video in the uniqueness window">
      ◆ {score.toFixed(1)}
    </span>
  );
}

export function Card({ title, actions, children, className = '' }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-white/10 bg-[#141823] ${className}`}>
      {(title || actions) && (
        <div className="flex items-center gap-2 border-b border-white/10 px-4 py-2.5">
          <h3 className="text-sm font-semibold text-zinc-200">{title}</h3>
          <div className="flex-1" />
          {actions}
        </div>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="py-6 text-center text-sm text-zinc-500">{children}</div>;
}

// ---- data hook ----------------------------------------------------------------------------------------------
/** Fetches on mount, whenever `deps` change and whenever the server reports a record change. */
export function useData<T>(load: () => Promise<T>, deps: unknown[] = []): { data: T | null; error: string; reload: () => void; loading: boolean } {
  const revision = useGenStore((s) => s.revision);
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const loadRef = useRef(load);
  loadRef.current = load;
  useEffect(() => {
    let alive = true;
    setLoading(true);
    loadRef
      .current()
      .then((d) => {
        if (!alive) return;
        setData(d);
        setError('');
      })
      .catch((e: Error) => alive && setError(e.message))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revision, tick, ...deps]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data, error, reload, loading };
}

/** Runs an action, reports errors / messages as notices and refreshes the views. */
export async function act<T>(fn: () => Promise<T>, success?: string | ((r: T) => string)): Promise<T | null> {
  try {
    const r = await fn();
    const msg = typeof success === 'function' ? success(r) : success;
    if (msg) useJobStore.getState().notify('info', msg);
    useGenStore.getState().bump();
    return r;
  } catch (e) {
    useJobStore.getState().notify('error', (e as Error).message);
    return null;
  }
}

// ---- live template thumbnails ---------------------------------------------------------------------------------
const thumbCache = new Map<string, string>();
const pending: Array<() => void> = [];
let pumping = false;
function pump(): void {
  if (pumping) return;
  pumping = true;
  const next = () => {
    const job = pending.shift();
    if (!job) {
      pumping = false;
      return;
    }
    job();
    setTimeout(next, 16);
  };
  setTimeout(next, 0);
}

function renderThumb(t: TemplateId, w: number): string {
  const settings = defaultTemplateSettings(t);
  settings.overlay = { ...settings.overlay, introText: '', showTimer: false, showStats: false };
  const sim = createSimulation(t, settings, '9:16', 40);
  sim.advanceToStep(Math.round(6 * PHYSICS_HZ));
  sim.drainSoundEvents();
  const world = worldSize('9:16');
  const h = Math.round((w * world.height) / world.width);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const assets: RenderAssets = {
    createSurface: (sw, sh): Surface => {
      const k = document.createElement('canvas');
      k.width = Math.max(1, sw);
      k.height = Math.max(1, sh);
      return { canvas: k, ctx: k.getContext('2d')! };
    },
    cache: new Map(),
  };
  renderFrame(c.getContext('2d')!, sim, settings, { width: w, height: h, worldWidth: world.width, worldHeight: world.height }, assets);
  return c.toDataURL('image/jpeg', 0.82);
}

/** A real frame of the template (default settings, 6 s in), rendered once in the browser and cached. */
export function TemplateThumb({ id, width = 120, className = '' }: { id: TemplateId; width?: number; className?: string }) {
  const key = `${id}@${width}`;
  const [src, setSrc] = useState(() => thumbCache.get(key) ?? '');
  useEffect(() => {
    if (thumbCache.has(key)) {
      setSrc(thumbCache.get(key)!);
      return;
    }
    let alive = true;
    pending.push(() => {
      try {
        if (!thumbCache.has(key)) thumbCache.set(key, renderThumb(id, width));
        if (alive) setSrc(thumbCache.get(key)!);
      } catch {
        /* leave the placeholder */
      }
    });
    pump();
    return () => {
      alive = false;
    };
  }, [id, key, width]);
  return src ? (
    <img src={src} alt={templateName(id)} className={`rounded-md bg-black object-cover ${className}`} style={{ aspectRatio: '9 / 16' }} />
  ) : (
    <div className={`animate-pulse rounded-md bg-white/5 ${className}`} style={{ aspectRatio: '9 / 16' }} />
  );
}

// ---- queue panel ----------------------------------------------------------------------------------------------
export function QueueControls({ compact = false }: { compact?: boolean }) {
  const q = useGenStore((s) => s.queue);
  const running = !!q?.running;
  const phase = q?.phase || (running ? 'starting' : '');
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {running && !q?.paused ? (
          <Button onClick={() => void act(() => genApi.queueAction('pause'), 'The queue will pause after the current video')}>⏸ Pause after current</Button>
        ) : (
          <Button
            variant="primary"
            onClick={() =>
              void act(
                () => genApi.queueAction('start'),
                (r) => (r.progress.running ? 'Rendering the queue' : 'The queue is empty'),
              )
            }
          >
            ▶ {q?.paused ? 'Resume queue' : 'Start queue'}
          </Button>
        )}
        {running && q?.currentId && (
          <Button variant="danger" onClick={() => void act(() => genApi.queueAction('cancel-current'), 'Cancelling the current video')}>
            ✕ Cancel current
          </Button>
        )}
        {!compact && (
          <span className="text-xs text-zinc-400">
            {q ? `${q.remaining} waiting` : ''}
            {q && q.queueEtaSec > 0 ? ` · queue ≈ ${fmtDuration(q.queueEtaSec)}` : ''}
            {q?.paused && !running ? ' · paused' : ''}
          </span>
        )}
      </div>
      {running && q?.currentId && <QueueProgressBar q={q} phase={phase} />}
    </div>
  );
}

function QueueProgressBar({ q, phase }: { q: QueueProgress; phase: string }) {
  const openRecord = useGenStore((s) => s.openRecord);
  return (
    <div className="rounded-lg border border-white/10 bg-black/20 p-2">
      <div className="mb-1 flex items-center justify-between text-xs text-zinc-300">
        <button className="hover:underline" onClick={() => openRecord(q.currentId)}>
          Current: <span className="capitalize">{phase}</span>
        </button>
        <span>
          {Math.round(q.progress * 100)}%{q.etaSec > 0 ? ` · ETA ${fmtDuration(q.etaSec)}` : ''}
        </span>
      </div>
      <ProgressBar value={phase === 'validating' ? 0.03 : q.progress} />
    </div>
  );
}

// ---- deleting -------------------------------------------------------------------------------------------------
export function deleteMessage(r: DeleteResult): string {
  const parts = [`Deleted ${r.deleted} video record${r.deleted === 1 ? '' : 's'}`];
  if (r.files) parts.push(`${r.files} file${r.files === 1 ? '' : 's'} removed from disk`);
  if (r.plans) parts.push(`${r.plans} empty plan${r.plans === 1 ? '' : 's'} removed`);
  let msg = parts.join(' · ');
  if (r.skipped.length)
    msg += `. Skipped ${r.skipped.length}: ${r.skipped
      .slice(0, 3)
      .map((s) => `#${s.number} (${s.reason})`)
      .join(', ')}${r.skipped.length > 3 ? '…' : ''}`;
  return msg;
}

/**
 * Confirmation for deleting history. Files on disk are kept unless the box is ticked.
 * With `typed`, the user has to type DELETE (clearing everything).
 */
export function ConfirmDelete({
  title,
  message,
  onConfirm,
  onClose,
  typed = false,
}: {
  title: string;
  message: ReactNode;
  onConfirm: (files: boolean) => Promise<unknown>;
  onClose: () => void;
  typed?: boolean;
}) {
  const [files, setFiles] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Modal title={title} onClose={onClose}>
      <div className="flex flex-col gap-3 text-sm">
        <div className="text-zinc-300">{message}</div>
        <div className="text-xs text-zinc-500">Videos that are rendering or uploading right now are skipped. Deleted videos no longer count for the duplicate check.</div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={files} onChange={(e) => setFiles(e.target.checked)} />
          Also delete the video files (MP4, JSON, thumbnail) from disk
        </label>
        {typed && (
          <label className="flex flex-col gap-1 text-xs text-zinc-400">
            Type DELETE to confirm
            <input value={text} onChange={(e) => setText(e.target.value)} className="rounded-md border border-white/10 bg-black/30 px-2 py-1 text-sm text-zinc-100" autoFocus />
          </label>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="danger"
            disabled={busy || (typed && text !== 'DELETE')}
            onClick={() => {
              setBusy(true);
              void onConfirm(files).finally(() => {
                setBusy(false);
                onClose();
              });
            }}
          >
            {busy ? 'Deleting…' : 'Delete'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
