/**
 * Smart Power Grid page layout pieces: the episode stepper, character avatars (drawn with the video's own
 * character art), the season standings sidebar, episode cards and the episode reset panel.
 */
import { useEffect, useRef, useState } from 'react';
import { Button, Modal } from '../../components/ui';
import { fmtBytes, fmtDuration } from '../common';
import { smartApi, smartVideoUrl, type ResetPreview, type SmartOverview } from '../../export/smartApi';
import { CAST, drawCharacter } from '../../simulations/power-quest/characters';
import { CHAR_KEYS, STORY_CATEGORY_LABEL, type CharKey } from '../../smart/types';
import { useJobStore } from '../../store/useJobStore';
import { CHAR_COLOR } from './SmartPanels';

const notify = (level: 'info' | 'error', m: string) => useJobStore.getState().notify(level, m);
const fail = (e: unknown) => notify('error', (e as Error).message);

// ---- avatar ---------------------------------------------------------------------------------------------------------

/** the character as drawn in the video (canvas), so the dashboard and the video look the same */
export function CharAvatar({ k, size = 40, mood }: { k: CharKey; size?: number; mood?: 'normal' | 'happy' | 'angry' | 'shock' | 'smug' }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const ch = CAST.find((x) => x.key === k);
    if (!c || !ch) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = size * dpr;
    c.height = size * dpr;
    const ctx = c.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    drawCharacter(ctx as unknown as CanvasRenderingContext2D, ch, size / 2, size * 0.56, size * 0.36, { body: true, mood });
  }, [k, size, mood]);
  return <canvas ref={ref} style={{ width: size, height: size }} className="shrink-0" aria-label={k} />;
}

// ---- stepper --------------------------------------------------------------------------------------------------------

const STEPS = [
  { key: 'Script', hint: 'opening story' },
  { key: 'Race', hint: 'simulate, freeze result' },
  { key: 'Ending', hint: 'victory + cliffhanger' },
  { key: 'Render', hint: 'MP4 in background' },
  { key: 'Done', hint: 'download / Drive' },
] as const;

export function Stepper({ step }: { step: number }) {
  return (
    <ol className="flex items-center gap-0">
      {STEPS.map((s, i) => {
        const done = i < step;
        const cur = i === step;
        return (
          <li key={s.key} className="flex items-center">
            <div className="flex items-center gap-2">
              <span
                className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ring-2 ${
                  cur ? 'bg-violet-500 text-white ring-violet-300/50' : done ? 'bg-emerald-500/90 text-white ring-emerald-400/30' : 'bg-white/5 text-zinc-500 ring-white/10'
                }`}
              >
                {done ? '✓' : i + 1}
              </span>
              <span className="hidden leading-tight lg:block">
                <span className={`block text-xs font-semibold ${cur ? 'text-white' : done ? 'text-emerald-200' : 'text-zinc-500'}`}>{s.key}</span>
                <span className="block text-[10px] text-zinc-500">{s.hint}</span>
              </span>
            </div>
            {i < STEPS.length - 1 && <span className={`mx-2 h-0.5 w-6 rounded lg:w-10 ${done ? 'bg-emerald-500/60' : 'bg-white/10'}`} />}
          </li>
        );
      })}
    </ol>
  );
}

// ---- tabs ---------------------------------------------------------------------------------------------------------

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: Array<{ id: T; label: string; badge?: string | number }>; value: T; onChange: (t: T) => void }) {
  return (
    <div className="flex gap-1 border-b border-white/10">
      {tabs.map((t) => (
        <button
          key={t.id}
          onClick={() => onChange(t.id)}
          className={`-mb-px flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition ${
            value === t.id ? 'border-violet-400 text-white' : 'border-transparent text-zinc-400 hover:text-zinc-200'
          }`}
        >
          {t.label}
          {t.badge !== undefined && t.badge !== '' && <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] text-zinc-300">{t.badge}</span>}
        </button>
      ))}
    </div>
  );
}

// ---- season standings (sidebar) --------------------------------------------------------------------------------------

export function Standings({ ov }: { ov: SmartOverview }) {
  const s = ov.stats;
  const P = ov.profiles;
  const order = [...CHAR_KEYS].sort((a, b) => s.chars[b].wins - s.chars[a].wins || s.chars[b].averagePower - s.chars[a].averagePower);
  const maxWins = Math.max(1, ...CHAR_KEYS.map((k) => s.chars[k].wins));
  return (
    <section className="rounded-xl border border-white/10 bg-[#141823]">
      <div className="flex items-center border-b border-white/10 px-4 py-2.5">
        <h3 className="text-sm font-semibold text-zinc-200">Season standings</h3>
        <span className="ml-auto text-xs text-zinc-500">{ov.episodeCount} episodes</span>
      </div>
      <div className="space-y-1 p-2">
        {order.map((k, i) => {
          const c = s.chars[k];
          const streak = c.winStreak
            ? { t: `${c.winStreak}W streak`, cl: 'bg-emerald-500/15 text-emerald-300' }
            : c.lossStreak >= 2
              ? { t: `${c.lossStreak} without a win`, cl: 'bg-rose-500/10 text-rose-300' }
              : null;
          return (
            <div key={k} className={`flex items-center gap-3 rounded-lg px-2 py-2 ${i === 0 && c.wins > 0 ? 'bg-amber-400/[0.07] ring-1 ring-amber-300/20' : ''}`}>
              <span className={`w-4 text-center text-xs font-bold ${i === 0 && c.wins > 0 ? 'text-amber-300' : 'text-zinc-500'}`}>{i + 1}</span>
              <CharAvatar k={k} size={40} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate text-sm font-semibold" style={{ color: CHAR_COLOR[k] }}>
                    {P[k].name}
                  </span>
                  {streak && <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${streak.cl}`}>{streak.t}</span>}
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/5">
                  <div className="h-full rounded-full" style={{ width: `${(c.wins / maxWins) * 100}%`, background: CHAR_COLOR[k] }} />
                </div>
                <div className="mt-0.5 text-[11px] text-zinc-500">
                  {c.podiums} podiums · avg {c.averagePower.toLocaleString('en-US')} · best {c.highestPower.toLocaleString('en-US')}
                </div>
              </div>
              <div className="text-right">
                <div className="text-xl font-bold leading-none text-zinc-100">{c.wins}</div>
                <div className="text-[10px] uppercase tracking-wide text-zinc-500">wins</div>
              </div>
            </div>
          );
        })}
      </div>
      {s.last5.length > 0 && (
        <div className="border-t border-white/10 px-4 py-3">
          <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-zinc-500">Recent winners</div>
          <div className="flex gap-2">
            {[...s.last5].reverse().map((e) => (
              <div key={e.number} className="flex flex-col items-center gap-0.5" title={`Episode ${e.number}: ${e.winners.map((w) => P[w].name).join(' & ')}`}>
                <div className="flex -space-x-2">
                  {e.winners.map((w) => (
                    <CharAvatar key={w} k={w} size={30} mood="happy" />
                  ))}
                </div>
                <span className="font-mono text-[10px] text-zinc-500">#{e.number}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {s.highest && (
        <div className="border-t border-white/10 px-4 py-2.5 text-xs text-zinc-400">
          Power record: <b style={{ color: CHAR_COLOR[s.highest.who] }}>{P[s.highest.who].name}</b> {s.highest.power.toLocaleString('en-US')} (ep {s.highest.episode})
        </div>
      )}
    </section>
  );
}

/** the open question the next episode will continue */
export function NextHook({ ov, onChange }: { ov: SmartOverview; onChange: () => void }) {
  const c = ov.pendingCliffhanger;
  const [edit, setEdit] = useState<string | null>(null);
  return (
    <section className="rounded-xl border border-amber-400/20 bg-gradient-to-br from-amber-400/[0.08] to-transparent p-4">
      <div className="mb-1.5 flex items-center text-[11px] font-semibold uppercase tracking-wide text-amber-300">
        Next episode continues
        {c && c.status === 'pending' && edit === null && (
          <button className="ml-auto normal-case text-amber-200/80 underline hover:text-amber-100" onClick={() => setEdit(c.text)}>
            edit
          </button>
        )}
      </div>
      {!c ? (
        <div className="text-sm text-zinc-400">No open question: the story comes from the history.</div>
      ) : edit === null ? (
        <div className="text-base font-semibold leading-snug text-zinc-100">“{c.text}”</div>
      ) : (
        <div className="space-y-2">
          <input className="input w-full" value={edit} maxLength={110} onChange={(e) => setEdit(e.target.value)} />
          <div className="flex gap-2">
            <Button
              variant="primary"
              onClick={() =>
                void smartApi
                  .editCliffhanger(c.id, edit)
                  .then(() => {
                    setEdit(null);
                    onChange();
                  })
                  .catch(fail)
              }
            >
              Save
            </Button>
            <Button variant="ghost" onClick={() => setEdit(null)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}

// ---- episode cards -----------------------------------------------------------------------------------------------------

export function EpisodeCards({ ov, onChange }: { ov: SmartOverview; onChange: () => void }) {
  const P = ov.profiles;
  const uploads = useJobStore((s) => s.uploads);
  if (!ov.episodes.length)
    return <div className="rounded-xl border border-dashed border-white/10 p-10 text-center text-sm text-zinc-500">No episodes yet. Create the first one in the Create tab.</div>;
  return (
    <div className="space-y-2">
      {ov.episodes.map((e) => {
        const top = e.powerRanking[0];
        const up = e.drive.jobId ? uploads[e.drive.jobId] : undefined;
        return (
          <div key={e.id} className="flex items-center gap-4 rounded-xl border border-white/10 bg-[#141823] px-4 py-3 hover:border-white/20">
            <div className="flex w-14 flex-col items-center">
              <span className="text-[10px] uppercase tracking-wide text-zinc-500">Ep</span>
              <span className="font-mono text-lg font-bold text-zinc-200">{e.number}</span>
            </div>
            <div className="flex -space-x-2">
              {e.winners.map((w) => (
                <CharAvatar key={w} k={w} size={44} mood="happy" />
              ))}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold text-zinc-100">{e.title.replace(/\s*\|\s*Power Quest #\d+$/, '')}</div>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400">
                <span className="rounded bg-white/5 px-1.5 py-0.5 text-zinc-300">{STORY_CATEGORY_LABEL[e.category]}</span>
                <span>
                  Winner{' '}
                  {e.winners.map((w, i) => (
                    <b key={w} style={{ color: CHAR_COLOR[w] }}>
                      {i > 0 && ' & '}
                      {P[w].name}
                    </b>
                  ))}{' '}
                  · {top?.power.toLocaleString('en-US')} power
                </span>
                <span className="truncate text-zinc-500">→ “{e.cliffhanger}”</span>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2 text-xs">
              {e.videoDeleted ? (
                <span className="rounded-full bg-white/5 px-2 py-1 text-zinc-500" title="The local file was removed by the 'videos kept' setting; the history stays.">
                  video removed
                </span>
              ) : (
                <a className="rounded-full bg-violet-500/15 px-2.5 py-1 text-violet-200 hover:bg-violet-500/25" href={smartVideoUrl(e.id, true)}>
                  ⬇ {fmtDuration(e.videoSeconds)} · {fmtBytes(e.videoBytes)}
                </a>
              )}
              {e.drive.status === 'done' ? (
                <a className="rounded-full bg-emerald-500/15 px-2.5 py-1 text-emerald-300 hover:bg-emerald-500/25" href={e.drive.link} target="_blank" rel="noreferrer">
                  On Drive ↗
                </a>
              ) : e.drive.status === 'uploading' ? (
                <span className="rounded-full bg-violet-500/15 px-2.5 py-1 text-violet-300">
                  Uploading {up ? `${Math.round((up.bytesSent / Math.max(1, up.totalBytes)) * 100)}%` : '…'}
                </span>
              ) : !e.videoDeleted ? (
                <button
                  className="rounded-full border border-white/10 px-2.5 py-1 text-zinc-300 hover:bg-white/5 disabled:opacity-40"
                  disabled={!ov.driveConnected}
                  title={ov.driveConnected ? 'Upload to Google Drive' : 'Connect Google Drive in Settings first'}
                  onClick={() => void smartApi.upload(e.id).then(onChange).catch(fail)}
                >
                  {e.drive.status === 'error' ? 'Retry upload' : 'Upload'}
                </button>
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ---- episode reset ---------------------------------------------------------------------------------------------------------

/**
 * Reset all episodes, or keep 1…N and remove the rest. Shows exactly what goes, then asks for a typed confirmation.
 * Everything removed is copied to data/smart/reset-backup-<time>/ first; Drive copies are not touched.
 */
export function ResetPanel({ ov, onChange }: { ov: SmartOverview; onChange: () => void }) {
  const last = ov.nextEpisode - 1;
  const [mode, setMode] = useState<'keep' | 'all'>('keep');
  const [keep, setKeep] = useState(Math.max(0, last - 1));
  const [preview, setPreview] = useState<ResetPreview | null>(null);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const target = mode === 'all' ? 0 : Math.max(0, Math.min(last, Math.round(keep)));
  const word = target === 0 ? 'RESET' : `KEEP ${target}`;
  const hasDraft = !!ov.draft && ov.draft.stage !== 'completed';
  if (last === 0 && !hasDraft)
    return (
      <section className="rounded-xl border border-white/10 bg-[#141823] p-4 text-sm text-zinc-500">
        <b className="text-zinc-300">Reset episodes</b> — nothing to reset yet.
      </section>
    );
  const open = () => {
    setTyped('');
    void smartApi.resetPreview(target).then(setPreview).catch(fail);
  };
  const confirm = () => {
    setBusy(true);
    void smartApi
      .reset(target)
      .then((r) => {
        notify('info', r.removed ? `Reset done: ${r.removed} episode${r.removed === 1 ? '' : 's'} removed. Next is episode ${r.nextEpisode}.` : (r.notes[0] ?? 'Reset done.'));
        setPreview(null);
        onChange();
      })
      .catch(fail)
      .finally(() => setBusy(false));
  };
  return (
    <section className="rounded-xl border border-rose-500/20 bg-rose-500/[0.03]">
      <div className="border-b border-rose-500/15 px-4 py-2.5">
        <h3 className="text-sm font-semibold text-rose-200">Reset episodes</h3>
        <p className="text-xs text-zinc-400">Go back to an earlier point in the season. Stats, cliffhangers, dialogue history and character memories return to how they were.</p>
      </div>
      <div className="flex flex-wrap items-end gap-4 p-4">
        <div className="flex overflow-hidden rounded-md border border-white/10 text-sm">
          <button className={`px-3 py-1.5 ${mode === 'keep' ? 'bg-white/10 text-white' : 'text-zinc-400 hover:bg-white/5'}`} onClick={() => setMode('keep')} disabled={last === 0}>
            Keep up to an episode
          </button>
          <button className={`px-3 py-1.5 ${mode === 'all' ? 'bg-rose-500/20 text-rose-100' : 'text-zinc-400 hover:bg-white/5'}`} onClick={() => setMode('all')}>
            Reset everything
          </button>
        </div>
        {mode === 'keep' && (
          <label className="text-xs text-zinc-400">
            Keep episodes 1 to
            <input type="number" className="input ml-2 w-20" min={0} max={last} value={keep} onChange={(e) => setKeep(Number(e.target.value))} />
            <span className="ml-2 text-zinc-500">of {last}</span>
          </label>
        )}
        <div className="text-xs text-zinc-400">
          {target < last ? (
            <>
              Removes episode{last - target === 1 ? '' : 's'} <b className="text-rose-200">{target + 1 === last ? target + 1 : `${target + 1}–${last}`}</b>; the next one made is{' '}
              <b className="text-zinc-200">episode {target + 1}</b>.
            </>
          ) : (
            'Only the unfinished episode in progress is discarded.'
          )}
        </div>
        <div className="flex-1" />
        <Button variant="danger" disabled={target > last || (target === last && !hasDraft)} onClick={open}>
          Review reset…
        </Button>
      </div>
      {preview && (
        <Modal title={preview.keep === 0 ? 'Reset the whole season?' : `Keep episodes 1–${preview.keep}?`} onClose={() => setPreview(null)}>
          <div className="space-y-3 text-sm text-zinc-300">
            {preview.rendering && <div className="rounded-md bg-amber-500/10 px-3 py-2 text-amber-200">An episode is rendering. Cancel the render first.</div>}
            {preview.remove.length > 0 ? (
              <div>
                <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-zinc-500">Will be removed</div>
                <div className="max-h-48 space-y-1 overflow-y-auto">
                  {preview.remove.map((r) => (
                    <div key={r.number} className="flex items-center gap-2 rounded bg-white/[0.03] px-2 py-1 text-xs">
                      <span className="font-mono text-zinc-400">#{r.number}</span>
                      <span className="flex-1 truncate">{r.title}</span>
                      {r.videoKept && <span className="text-zinc-500">video → backup</span>}
                      {r.uploaded && <span className="text-emerald-300">stays on Drive</span>}
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
            {preview.draftEpisode !== null && <div className="text-xs text-zinc-400">The unfinished episode {preview.draftEpisode} is discarded too.</div>}
            <ul className="list-disc space-y-0.5 pl-5 text-xs text-zinc-400">
              <li>A backup of everything is saved first (data/smart/reset-backup-…), and removed videos are moved there, not deleted.</li>
              <li>Videos already on Google Drive are not touched.</li>
              <li>Character profiles, settings and anything you added by hand stay.</li>
              {!preview.exact && (
                <li className="text-amber-300">These episodes were made before reset snapshots existed: relationship scores and joke counts cannot be wound back exactly.</li>
              )}
            </ul>
            <label className="block text-xs text-zinc-400">
              Type <b className="font-mono text-rose-200">{word}</b> to confirm
              <input className="input mt-1 w-full font-mono" value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus />
            </label>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setPreview(null)}>
              Cancel
            </Button>
            <Button variant="danger" disabled={busy || preview.rendering || typed.trim().toUpperCase() !== word} onClick={confirm}>
              {busy ? 'Resetting…' : preview.keep === 0 ? 'Reset everything' : `Keep 1–${preview.keep}`}
            </Button>
          </div>
        </Modal>
      )}
    </section>
  );
}
