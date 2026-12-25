/** Story mode off: one button makes a pure race video. */
import { useCallback, useEffect, useState } from 'react';
import { Button, ProgressBar } from '../../components/ui';
import { raceVideoUrl, smartApi, type RaceState, type SmartOverview } from '../../export/smartApi';
import { DEFAULT_TITLE, TITLE_MAX, type EpisodeFormat } from '../../smart/types';
import { useJobStore } from '../../store/useJobStore';
import { Card, fmtBytes, fmtDuration } from '../common';
import { Name } from './SmartPanels';
import { Option } from './StoryFormat';

const fail = (e: unknown) => useJobStore.getState().notify('error', (e as Error).message);

export function RacePanel({ ov, rev, pausedEpisode, onSettings }: { ov: SmartOverview; rev: number; pausedEpisode: number; onSettings: () => void }) {
  const [st, setSt] = useState<RaceState | null>(null);
  const job = useJobStore((s) => s.render);
  const uploads = useJobStore((s) => s.uploads);
  const load = useCallback(() => void smartApi.races().then(setSt).catch(fail), []);
  useEffect(load, [load, rev]);
  const run = (p: Promise<unknown>) => void p.then(load).catch(fail);
  const format = ov.settings.format;
  const [text, setText] = useState(format.titleText);
  useEffect(() => setText(format.titleText), [format.titleText]);
  const setFormat = (patch: Partial<EpisodeFormat>) =>
    void smartApi
      .updateSettings({ format: { ...format, ...patch } })
      .then(onSettings)
      .catch(fail);
  if (!st) return <div className="text-zinc-400">Loading…</div>;
  const c = st.current;
  const busy = !!c && c.stage !== 'failed';
  const live = c?.stage === 'rendering' && job?.id === c.jobId ? job : null;
  return (
    <div className="space-y-4">
      <Card title="Pure race video">
        <p className="mb-3 text-sm text-zinc-400">3 s hook → race with all four balls (about 40 s) → final calculation (5–8 s) → 2 s celebration.</p>
        {pausedEpisode > 0 && <p className="mb-3 text-xs text-amber-300">Episode {pausedEpisode} is unfinished. It is kept; switch Story mode on to continue it.</p>}
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <Option on={format.title} title="Opening title" help="Text over the first 2 seconds of the hook." onChange={(title) => setFormat({ title })} />
          {format.title && (
            <>
              <input
                className="input min-w-[16rem] flex-1"
                aria-label="Opening title text"
                value={text}
                maxLength={TITLE_MAX}
                placeholder={DEFAULT_TITLE}
                onChange={(e) => setText(e.target.value)}
              />
              <Button disabled={text === format.titleText} onClick={() => setFormat({ titleText: text })}>
                Save title
              </Button>
            </>
          )}
        </div>
        {busy ? (
          <div className="space-y-2 text-sm">
            <div className="flex items-center gap-3">
              <span className="text-zinc-300">{c.stage === 'simulating' ? 'Racing several times to find the most exciting race…' : 'Rendering the video'}</span>
              {live && (
                <span className="font-mono">
                  {Math.round(live.progress * 100)}%{live.etaSec >= 0 ? ` · ${fmtDuration(live.etaSec)} left` : ''}
                </span>
              )}
              <div className="flex-1" />
              <Button variant="danger" onClick={() => run(smartApi.cancelRace())}>
                Cancel
              </Button>
            </div>
            <ProgressBar value={live?.progress ?? 0} />
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" className="px-5 py-2 text-base" onClick={() => run(smartApi.makeRace())}>
              Make race video
            </Button>
            <Button onClick={() => void smartApi.openRaceFolder().catch(fail)}>Open folder</Button>
            {c && (
              <span className="flex items-center gap-2 text-sm text-rose-300">
                {c.error}
                {c.canRetry && <Button onClick={() => run(smartApi.retryRace())}>Retry the same race</Button>}
              </span>
            )}
          </div>
        )}
      </Card>
      {st.videos.length > 0 && (
        <Card title="Race videos">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {st.videos.map((v) => {
              const up = v.drive.jobId ? uploads[v.drive.jobId] : undefined;
              return (
                <div key={v.id} className="space-y-2 rounded-lg border border-white/10 bg-black/20 p-3 text-sm">
                  {v.exists ? (
                    <video className="h-64 w-full rounded bg-black" src={raceVideoUrl(v.id)} controls preload="metadata" />
                  ) : (
                    <div className="grid h-64 place-items-center rounded bg-black/40 text-zinc-500">File removed</div>
                  )}
                  <div>
                    Winner:{' '}
                    {v.winners.map((w, i) => (
                      <span key={w}>
                        {i > 0 && ' & '}
                        <Name k={w} profiles={ov.profiles} />
                      </span>
                    ))}
                  </div>
                  <div className="text-xs text-zinc-500">
                    {fmtDuration(v.seconds)} · {fmtBytes(v.bytes)} · {new Date(v.createdAt).toLocaleString()}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {v.exists && (
                      <a href={raceVideoUrl(v.id, true)}>
                        <Button>Download</Button>
                      </a>
                    )}
                    {v.drive.status === 'done' ? (
                      <a className="text-emerald-300 underline" href={v.drive.link} target="_blank" rel="noreferrer">
                        On Google Drive
                      </a>
                    ) : v.drive.status === 'uploading' ? (
                      <span className="text-violet-300">Uploading {up ? `${Math.round((up.bytesSent / Math.max(1, up.totalBytes)) * 100)}%` : '…'}</span>
                    ) : (
                      v.exists && (
                        <Button
                          disabled={!st.driveConnected}
                          title={st.driveConnected ? '' : 'Connect Google Drive in Settings first'}
                          onClick={() => run(smartApi.uploadRace(v.id))}
                        >
                          {v.drive.status === 'error' ? 'Retry upload' : 'Upload to Drive'}
                        </Button>
                      )
                    )}
                  </div>
                  {v.drive.status === 'error' && <div className="text-xs text-rose-300">{v.drive.error}</div>}
                </div>
              );
            })}
          </div>
        </Card>
      )}
    </div>
  );
}
