/**
 * Smart Power Grid dashboard: one episode at a time, every step on a button (no live preview, nothing scheduled).
 * Script → approve → simulate (result frozen) → ending → approve → background render → completed.
 */
import { useCallback, useEffect, useState } from 'react';
import { Button, Modal, ProgressBar } from '../../components/ui';
import { Card, fmtBytes, fmtDuration } from '../common';
import { smartApi, smartVideoUrl, type Draft, type SmartOverview } from '../../export/smartApi';
import { useGenStore } from '../../store/useGenStore';
import { useJobStore } from '../../store/useJobStore';
import {
  ACTIONS,
  CLASSIC_FORMAT,
  CHAR_KEYS,
  EMOTIONS,
  LINE_SOUNDS,
  STORY_CATEGORY_LABEL,
  type CharKey,
  type EpisodeEnding,
  type EpisodeScript,
  type ScriptLine,
  type StoryCategory,
} from '../../smart/types';
import { CHAR_COLOR, Name, ProfileEditor, SmartSettingsPanel } from './SmartPanels';
import { CharAvatar, EpisodeCards, NextHook, ResetPanel, Standings, Stepper, Tabs } from './SmartLayout';
import { Option, StoryFormat } from './StoryFormat';
import { RacePanel } from './RacePanel';
import { MemoryReview, UniversePanel } from './UniversePanel';

const notify = (level: 'info' | 'error', m: string) => useJobStore.getState().notify(level, m);
const fail = (e: unknown) => notify('error', (e as Error).message);

type Tab = 'create' | 'episodes' | 'characters' | 'settings';

function stepOf(d: Draft | null): number {
  if (!d || d.stage === 'completed') return d?.stage === 'completed' ? 4 : -1;
  if (d.stage === 'script') return d.scriptApproved ? 1 : 0;
  if (d.stage === 'ending') return 2;
  return 3;
}

export function SmartDashboard() {
  const [ov, setOv] = useState<SmartOverview | null>(null);
  const [err, setErr] = useState('');
  const rev = useGenStore((s) => s.smartRevision);
  const job = useJobStore((s) => s.render);
  const [tab, setTab] = useState<Tab>('create');
  const load = useCallback(() => {
    smartApi
      .overview()
      .then((o) => {
        setOv(o);
        setErr('');
      })
      .catch((e: Error) => setErr(e.message));
  }, []);
  useEffect(load, [load, rev]);
  // the render ends → the server commits the episode; refresh when the job changes state
  useEffect(() => {
    if (job && ['done', 'error', 'cancelled'].includes(job.status)) {
      const t = setTimeout(load, 600);
      return () => clearTimeout(t);
    }
  }, [job?.status, job, load]);

  if (err) return <div className="p-6 text-rose-300">Smart Power Grid is unavailable: {err}</div>;
  if (!ov) return <div className="p-6 text-zinc-400">Loading…</div>;
  const d = ov.draft;
  const step = stepOf(d);
  const busyDraft = !!d && d.stage !== 'completed';
  // an episode that is rendering stays visible, whatever the switch says
  const story = ov.settings.storyMode || d?.stage === 'rendering';
  return (
    <div className="mx-auto max-w-7xl space-y-5 p-5">
      <header className="relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-violet-600/25 via-[#151a2a] to-[#10131c] px-6 py-5">
        <div className="pointer-events-none absolute -right-10 -top-16 h-56 w-56 rounded-full bg-violet-500/20 blur-3xl" />
        <div className="relative flex flex-wrap items-center gap-6">
          <div className="min-w-[16rem] flex-1">
            <div className="text-xs font-semibold uppercase tracking-[0.2em] text-violet-300">Power Quest</div>
            <h1 className="text-2xl font-bold text-white">Smart Power Grid</h1>
            <p className="mt-1 max-w-xl text-sm text-zinc-400">
              {story
                ? 'An episodic series: the story comes from the race history and the race result decides the ending.'
                : 'Pure races: a 3 s hook, four balls, the final calculation and the winner. No dialogue.'}
            </p>
          </div>
          <div className={story ? 'flex items-center gap-6' : 'hidden'}>
            <div className="text-right">
              <div className="text-[11px] uppercase tracking-wide text-zinc-400">{busyDraft ? 'In progress' : 'Up next'}</div>
              <div className="text-3xl font-black leading-none text-white">#{busyDraft ? d!.episode : ov.nextEpisode}</div>
            </div>
            <Stepper step={step} />
          </div>
        </div>
      </header>
      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'create', label: !story ? 'Create race' : busyDraft ? `Episode ${d!.episode}` : 'Create episode' },
          { id: 'episodes', label: 'Episodes', badge: ov.episodeCount || '' },
          { id: 'characters', label: 'Characters & memory' },
          { id: 'settings', label: 'Settings' },
        ]}
      />
      {tab === 'create' && (
        <div className="flex">
          <Option
            on={ov.settings.storyMode}
            title="Story mode"
            help="On: episodes with story, dialogue, character memory and race history. Off: pure race videos of about 53 s; nobody talks and nothing is remembered."
            onChange={(storyMode) => void smartApi.updateSettings({ storyMode }).then(load).catch(fail)}
          />
        </div>
      )}
      {tab === 'create' && !story && <RacePanel ov={ov} rev={rev} pausedEpisode={busyDraft ? d!.episode : 0} onSettings={load} />}
      {tab === 'create' && story && (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="min-w-0 space-y-4">
            <Workflow ov={ov} onChange={load} />
          </div>
          <aside className="space-y-4">
            <NextHook ov={ov} onChange={load} />
            <Standings ov={ov} />
          </aside>
        </div>
      )}
      {tab === 'episodes' && (
        <div className="space-y-5">
          <EpisodeCards ov={ov} onChange={load} />
          <ResetPanel ov={ov} onChange={load} />
        </div>
      )}
      {tab === 'characters' && (
        <div className="space-y-5">
          <ProfileEditor ov={ov} onChange={load} />
          <UniversePanel ov={ov} onChange={load} />
        </div>
      )}
      {tab === 'settings' && (
        <div className="space-y-5">
          <SmartSettingsPanel ov={ov} onChange={load} />
        </div>
      )}
    </div>
  );
}

// ---- workflow ---------------------------------------------------------------------------------------------------

function Workflow({ ov, onChange }: { ov: SmartOverview; onChange: () => void }) {
  const d = ov.draft;
  const run = (p: Promise<unknown>) => p.then(onChange).catch(fail);
  if (!d || d.stage === 'completed') return <Start ov={ov} run={run} completed={d?.stage === 'completed' ? d : null} onChange={onChange} />;
  if (d.stage === 'script') return <ScriptStage ov={ov} d={d} run={run} />;
  if (d.stage === 'ending') return <EndingStage ov={ov} d={d} run={run} />;
  return <RenderStage d={d} run={run} />;
}

function Start({ ov, run, completed, onChange }: { ov: SmartOverview; run: (p: Promise<unknown>) => void; completed: Draft | null; onChange: () => void }) {
  const [mode, setMode] = useState<'smart' | 'manual'>('smart');
  const [cat, setCat] = useState<StoryCategory | ''>('');
  return (
    <>
      <section className="rounded-xl border border-violet-400/25 bg-gradient-to-br from-violet-500/[0.12] to-[#141823] p-5">
        <div className="mb-4 flex items-center gap-3">
          <div className="flex -space-x-3">
            {CHAR_KEYS.map((k) => (
              <CharAvatar key={k} k={k} size={46} />
            ))}
          </div>
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wide text-violet-300">{completed ? 'Next up' : ov.episodeCount ? 'Next up' : 'Season start'}</div>
            <h2 className="text-lg font-bold text-white">Create episode {ov.nextEpisode}</h2>
          </div>
        </div>
        <div className="mb-4">
          <StoryFormat value={ov.settings.format} onChange={(patch) => run(smartApi.updateSettings({ format: { ...ov.settings.format, ...patch } }))} />
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex overflow-hidden rounded-md border border-white/10">
            {(['smart', 'manual'] as const).map((m) => (
              <button
                key={m}
                onClick={() => setMode(m)}
                className={`px-3 py-1.5 text-sm ${mode === m ? 'bg-violet-600 text-white' : 'bg-white/5 text-zinc-300 hover:bg-white/10'}`}
              >
                {m === 'smart' ? 'Smart story' : 'Manual story'}
              </button>
            ))}
          </div>
          {mode === 'smart' && (
            <label className="text-xs text-zinc-400">
              Story (optional)
              <select className="input ml-2" value={cat} onChange={(e) => setCat(e.target.value as StoryCategory | '')}>
                <option value="">Let the history decide</option>
                {(Object.keys(STORY_CATEGORY_LABEL) as StoryCategory[])
                  .filter((c) => c !== 'manual' && c !== 'cliffhanger')
                  .map((c) => (
                    <option key={c} value={c}>
                      {STORY_CATEGORY_LABEL[c]}
                    </option>
                  ))}
              </select>
            </label>
          )}
          <div className="flex-1" />
          <Button variant="primary" className="px-5 py-2 text-base" onClick={() => run(smartApi.generateScript(mode, cat || undefined))}>
            ✦ Generate episode {ov.nextEpisode} script
          </Button>
        </div>
        <p className="mt-2 text-xs text-zinc-500">
          {mode === 'smart'
            ? 'Smart: the engine picks the story (cliffhanger, milestones, birthdays, rivalries, recent results, personal events) and writes 3–5 lines for a 10–15 s opening. A chosen story is used when the history supports it.'
            : 'Manual: write the opening yourself; the race, the ending and the history work the same way.'}
        </p>
      </section>
      {completed && <Completed ov={ov} d={completed} onChange={onChange} />}
    </>
  );
}

// ---- script -----------------------------------------------------------------------------------------------------

const EMO_LABEL = (e: string) => e[0].toUpperCase() + e.slice(1);

function ScriptStage({ ov, d, run }: { ov: SmartOverview; d: Draft; run: (p: Promise<unknown>) => void }) {
  const s = d.script!;
  const [local, setLocal] = useState<EpisodeScript>(s);
  useEffect(() => setLocal(s), [s]);
  const dirty = JSON.stringify(local) !== JSON.stringify(s);
  const setLine = (i: number, patch: Partial<ScriptLine>) => setLocal({ ...local, lines: local.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) });
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= local.lines.length) return;
    const lines = [...local.lines];
    [lines[i], lines[j]] = [lines[j], lines[i]];
    setLocal({ ...local, lines });
  };
  const save = () => smartApi.updateScript({ lines: local.lines, hook: local.hook, focus: local.focus, mode: local.mode, stakes: local.stakes });
  const secs = s.seconds;
  const format = d.format ?? CLASSIC_FORMAT;
  const tone = secs >= 10 && secs <= 15 ? 'text-emerald-300' : secs <= 20 ? 'text-amber-300' : 'text-rose-300';
  return (
    <Card
      title={
        <span>
          Episode {d.episode} · {s.mode === 'smart' ? STORY_CATEGORY_LABEL[s.category] : 'Manual story'}{' '}
          <span className="text-xs font-normal text-zinc-500">
            about <Name k={s.focus} profiles={ov.profiles} />
            {s.cliffhangerId ? ' · continues the cliffhanger' : ''}
          </span>
        </span>
      }
      actions={
        <div className="flex items-center gap-2 text-xs">
          <span className={tone}>
            {secs.toFixed(1)} s · {s.lines.length} lines
          </span>
          <span className="text-zinc-500">(target 10–15 s, 3–5 lines)</span>
        </div>
      }
    >
      <div className="mb-4">
        <StoryFormat value={format} onChange={(patch) => run(smartApi.updateFormat(patch))} />
        {!format.startStory && format.midStory && (
          <p className="mt-2 text-xs text-zinc-400">
            This story is told in the break room, in the middle of the race. After the simulation you get the version that fits the 10 seconds and can edit it.
          </p>
        )}
        {format.startStory && format.midStory && (
          <p className="mt-2 text-xs text-zinc-400">The break room gets its own lines about the race so far. You can edit them after the simulation.</p>
        )}
      </div>
      <div className="space-y-2">
        {local.lines.map((l, i) => (
          <div key={l.id} className="flex flex-wrap items-center gap-1.5 rounded-lg border border-white/5 bg-black/20 p-2">
            <span className="w-5 text-center font-mono text-xs text-zinc-500">{i + 1}</span>
            <select className="input" value={l.speaker} style={{ color: CHAR_COLOR[l.speaker] }} onChange={(e) => setLine(i, { speaker: e.target.value as CharKey })}>
              {CHAR_KEYS.map((k) => (
                <option key={k} value={k}>
                  {ov.profiles[k].name}
                </option>
              ))}
            </select>
            <input className="input min-w-[16rem] flex-1" value={l.text} maxLength={90} placeholder="What do they say?" onChange={(e) => setLine(i, { text: e.target.value })} />
            <select className="input" value={l.emotion} title="Emotion (face)" onChange={(e) => setLine(i, { emotion: e.target.value as ScriptLine['emotion'] })}>
              {EMOTIONS.map((e) => (
                <option key={e} value={e}>
                  {EMO_LABEL(e)}
                </option>
              ))}
            </select>
            <select className="input" value={l.action} title="Movement" onChange={(e) => setLine(i, { action: e.target.value as ScriptLine['action'] })}>
              {ACTIONS.map((a) => (
                <option key={a} value={a}>
                  {a === 'none' ? 'still' : a}
                </option>
              ))}
            </select>
            <select className="input" value={l.sound} title="Sound" onChange={(e) => setLine(i, { sound: e.target.value as ScriptLine['sound'] })}>
              {LINE_SOUNDS.map((x) => (
                <option key={x} value={x}>
                  {x || 'no sound'}
                </option>
              ))}
            </select>
            <span className="w-12 text-right font-mono text-xs text-zinc-500" title="Seconds on screen">
              {l.duration.toFixed(1)} s
            </span>
            <button className="px-1 text-zinc-400 hover:text-white" title="Move up" onClick={() => move(i, -1)}>
              ↑
            </button>
            <button className="px-1 text-zinc-400 hover:text-white" title="Move down" onClick={() => move(i, 1)}>
              ↓
            </button>
            {s.mode === 'smart' && (
              <button
                className="px-1 text-violet-300 hover:text-white disabled:opacity-30"
                title="Regenerate this line"
                disabled={dirty}
                onClick={() => run(smartApi.regenerateLine(i))}
              >
                ↻
              </button>
            )}
            <button className="px-1 text-zinc-500 hover:text-rose-300" title="Remove line" onClick={() => setLocal({ ...local, lines: local.lines.filter((_, j) => j !== i) })}>
              ✕
            </button>
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="ghost"
            disabled={local.lines.length >= 8}
            onClick={() =>
              setLocal({
                ...local,
                lines: [
                  ...local.lines,
                  {
                    id: `new-${Date.now()}`,
                    seq: local.lines.length + 1,
                    speaker: local.focus,
                    text: '',
                    emotion: 'neutral',
                    expression: 'normal',
                    action: 'none',
                    duration: 0,
                    sound: '',
                    dialogueId: '',
                  },
                ],
              })
            }
          >
            + Add line
          </Button>
          <label className="flex flex-1 items-center gap-2 text-xs text-zinc-400">
            Hook card
            <input
              className="input flex-1"
              value={local.hook}
              maxLength={80}
              placeholder="Question shown at the end of the opening"
              onChange={(e) => setLocal({ ...local, hook: e.target.value })}
            />
          </label>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
        <Button variant={dirty ? 'primary' : 'secondary'} disabled={!dirty} onClick={() => run(save())}>
          Save edits
        </Button>
        {s.mode === 'smart' && (
          <Button disabled={dirty} onClick={() => run(smartApi.generateScript('smart'))}>
            Regenerate all
          </Button>
        )}
        <Button disabled={dirty} onClick={() => run(smartApi.generateScript(s.mode === 'smart' ? 'manual' : 'smart'))}>
          Switch to {s.mode === 'smart' ? 'manual' : 'smart'}
        </Button>
        <Button variant="ghost" onClick={() => window.confirm('Discard this episode draft?') && run(smartApi.discardDraft())}>
          Discard
        </Button>
        <div className="flex-1" />
        {!d.scriptApproved ? (
          <Button variant="primary" disabled={dirty} onClick={() => run(smartApi.approveScript())}>
            Approve script
          </Button>
        ) : (
          <>
            <span className="text-xs text-emerald-300">Script approved</span>
            <Button variant="primary" disabled={!!ov.busy} onClick={() => run(smartApi.simulate())}>
              {ov.busy ? 'Simulating…' : 'Simulate race'}
            </Button>
          </>
        )}
      </div>
      <p className="mt-2 text-xs text-zinc-500">The race is simulated once and its result is frozen. Changing the story or its place later means Regenerate Race.</p>
    </Card>
  );
}

// ---- ending -----------------------------------------------------------------------------------------------------

function LinesEditor({ ov, lines, sounds = false, onChange }: { ov: SmartOverview; lines: ScriptLine[]; sounds?: boolean; onChange: (l: ScriptLine[]) => void }) {
  return (
    <div className="space-y-1.5">
      {lines.map((l, i) => (
        <div key={l.id} className="flex items-center gap-1.5">
          <select
            className="input"
            value={l.speaker}
            style={{ color: CHAR_COLOR[l.speaker] }}
            onChange={(e) => onChange(lines.map((x, j) => (j === i ? { ...x, speaker: e.target.value as CharKey } : x)))}
          >
            {CHAR_KEYS.map((k) => (
              <option key={k} value={k}>
                {ov.profiles[k].name}
              </option>
            ))}
          </select>
          <input className="input flex-1" value={l.text} maxLength={90} onChange={(e) => onChange(lines.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} />
          <select className="input" value={l.emotion} onChange={(e) => onChange(lines.map((x, j) => (j === i ? { ...x, emotion: e.target.value as ScriptLine['emotion'] } : x)))}>
            {EMOTIONS.map((e) => (
              <option key={e} value={e}>
                {EMO_LABEL(e)}
              </option>
            ))}
          </select>
          {sounds && (
            <>
              <select
                className="input"
                title="Sound"
                value={l.sound}
                onChange={(e) => onChange(lines.map((x, j) => (j === i ? { ...x, sound: e.target.value as ScriptLine['sound'] } : x)))}
              >
                {LINE_SOUNDS.map((x) => (
                  <option key={x} value={x}>
                    {x || 'no sound'}
                  </option>
                ))}
              </select>
              <button className="px-1 text-zinc-500 hover:text-rose-300" title="Remove line" onClick={() => onChange(lines.filter((_, j) => j !== i))}>
                ✕
              </button>
            </>
          )}
        </div>
      ))}
    </div>
  );
}

function EndingStage({ ov, d, run }: { ov: SmartOverview; d: Draft; run: (p: Promise<unknown>) => void }) {
  const o = d.outcome!;
  const e = d.ending!;
  const [local, setLocal] = useState<EpisodeEnding>(e);
  const [confirmRace, setConfirmRace] = useState(false);
  useEffect(() => setLocal(e), [e]);
  const dirty = JSON.stringify(local) !== JSON.stringify(e);
  const P = ov.profiles;
  const next = ov.retention.nextToDelete;
  const format = d.format ?? CLASSIC_FORMAT;
  return (
    <Card title={`Episode ${d.episode}: result (frozen) and ending`}>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2 text-sm">
          <div className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Official result (final power)</div>
          {o.powerRanking.map((r) => (
            <div key={r.who} className="flex items-center gap-2">
              <span className={`w-8 font-mono ${r.rank === 1 ? 'text-amber-300' : 'text-zinc-400'}`}>#{r.rank}</span>
              <Name k={r.who} profiles={P} />
              <span className="ml-auto font-mono">{r.power.toLocaleString('en-US')}</span>
            </div>
          ))}
          <div className="text-xs text-zinc-400">
            Physical finish: {o.finishOrder.map((k) => P[k].name).join(' → ')}
            {o.firstFinisher && !o.winners.includes(o.firstFinisher) && <span className="text-amber-300"> · first to finish, but not the winner</span>}
          </div>
          {o.mvp && (
            <div className="text-xs text-zinc-400">
              MVP skill: {o.mvp.skill} ({o.mvp.rarity})
            </div>
          )}
          {(o.combos.length > 0 || o.conflicts.length > 0) && (
            <div className="text-xs text-zinc-500">
              {o.combos.map((c) => `${P[c.who].name}: combo ${c.skill}`).join(' · ')} {o.conflicts.map((c) => `${P[c.who].name}: conflict ${c.skill}`).join(' · ')}
            </div>
          )}
          <div className="text-xs text-zinc-500">
            Video ≈ {fmtDuration(d.race?.videoSeconds ?? 0)} · seed {d.seed}
          </div>
          <Button variant="ghost" onClick={() => setConfirmRace(true)}>
            Regenerate race…
          </Button>
        </div>
        <div className="space-y-3 text-sm">
          {format.midStory && (
            <div>
              <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-zinc-500">Break room (10 s, middle of the race)</div>
              {o.breakRoom && <div className="mb-1 text-xs text-zinc-500">On the track when the black hole came: {o.breakRoom.order.map((k) => P[k].name).join(' → ')}</div>}
              <LinesEditor ov={ov} lines={local.breakRoom ?? []} sounds onChange={(breakRoom) => setLocal({ ...local, breakRoom })} />
            </div>
          )}
          <div>
            <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-zinc-500">Victory</div>
            <LinesEditor ov={ov} lines={local.victory} onChange={(victory) => setLocal({ ...local, victory })} />
          </div>
          <div>
            <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-zinc-500">Reaction</div>
            <LinesEditor ov={ov} lines={local.reaction} onChange={(reaction) => setLocal({ ...local, reaction })} />
          </div>
          <div>
            <div className="mb-1 flex items-center text-xs font-semibold uppercase tracking-wide text-zinc-500">
              Cliffhanger (Next Episode)
              <button className="ml-auto text-violet-300 normal-case underline disabled:opacity-30" disabled={dirty} onClick={() => run(smartApi.regenerateCliffhanger())}>
                another one
              </button>
            </div>
            <input
              className="input w-full"
              maxLength={110}
              value={local.cliffhanger.text}
              onChange={(ev) => setLocal({ ...local, cliffhanger: { ...local.cliffhanger, text: ev.target.value } })}
            />
            <div className="mt-0.5 text-xs text-zinc-500">
              {local.cliffhanger.key.startsWith('custom') ? 'Hand-written: not checked against the statistics.' : 'Built from the updated statistics and checked against them.'}
            </div>
          </div>
        </div>
      </div>
      <div className="mt-4 space-y-2 border-t border-white/10 pt-3 text-sm">
        <div className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Title (not shown in the video)</div>
        {local.titles.map((t, i) => (
          <label key={i} className="flex items-center gap-2">
            <input type="radio" checked={local.title === t} onChange={() => setLocal({ ...local, title: t })} />
            <input
              className="input flex-1"
              value={t}
              maxLength={100}
              onChange={(ev) => {
                const titles = local.titles.map((x, j) => (j === i ? ev.target.value : x));
                setLocal({ ...local, titles, title: local.title === t ? ev.target.value : local.title });
              }}
            />
          </label>
        ))}
        <textarea className="input h-24 w-full" value={local.description} onChange={(ev) => setLocal({ ...local, description: ev.target.value })} />
        <input className="input w-full" value={local.hashtags.join(' ')} onChange={(ev) => setLocal({ ...local, hashtags: ev.target.value.split(/\s+/).filter(Boolean) })} />
      </div>
      <div className="mt-4">
        <StoryFormat value={format} locked onChange={(patch) => run(smartApi.updateFormat(patch))} />
      </div>
      <MemoryReview key={JSON.stringify(d.proposals ?? null)} ov={ov} d={d} run={run} />
      {next && (
        <div className={`mt-3 rounded-md border px-3 py-2 text-xs ${next.uploaded ? 'border-white/10 text-zinc-400' : 'border-amber-500/30 bg-amber-500/10 text-amber-200'}`}>
          Keeping {ov.retention.keep} videos: when this episode is done, the local file of episode #{next.number} ({next.file}) will be deleted
          {next.uploaded ? ' (it is on Google Drive).' : '. It has NOT been uploaded to Google Drive: upload it first if you want to keep a copy.'} The history stays.
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
        <Button variant={dirty ? 'primary' : 'secondary'} disabled={!dirty} onClick={() => run(smartApi.updateEnding(local))}>
          Save edits
        </Button>
        <Button disabled={dirty} onClick={() => run(smartApi.regenerateEnding())}>
          Regenerate ending
        </Button>
        <div className="flex-1" />
        {!d.endingApproved ? (
          <Button variant="primary" disabled={dirty} onClick={() => run(smartApi.approveEnding())}>
            Approve ending
          </Button>
        ) : (
          <>
            <span className="text-xs text-emerald-300">Ending approved</span>
            <Button variant="primary" onClick={() => run(smartApi.render())}>
              Render episode
            </Button>
          </>
        )}
      </div>
      {confirmRace && (
        <Modal title="Regenerate race?" onClose={() => setConfirmRace(false)}>
          <p className="text-sm text-zinc-300">
            The frozen result and this ending are discarded. The race is simulated again with a new seed after you approve the script, so the winner may change.
          </p>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirmRace(false)}>
              Keep this result
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setConfirmRace(false);
                run(smartApi.regenerateRace());
              }}
            >
              Regenerate race
            </Button>
          </div>
        </Modal>
      )}
    </Card>
  );
}

// ---- render -------------------------------------------------------------------------------------------------------

function RenderStage({ d, run }: { d: Draft; run: (p: Promise<unknown>) => void }) {
  const job = useJobStore((s) => s.render);
  const live = job && d.render && job.id === d.render.jobId ? job : null;
  const r = d.render;
  const failed = d.stage === 'failed';
  const progress = live?.progress ?? r?.progress ?? 0;
  const phase = live?.status ?? r?.status ?? '';
  return (
    <Card title={`Episode ${d.episode}: ${failed ? 'render failed' : 'rendering in the background'}`}>
      {!failed ? (
        <div className="space-y-2 text-sm">
          <div className="flex items-center gap-3">
            <span className="capitalize text-zinc-300">
              {phase === 'rendering' ? 'Rendering frames' : phase === 'audio' ? 'Mixing audio' : phase === 'muxing' ? 'Writing MP4' : phase}
            </span>
            <span className="font-mono">{Math.round(progress * 100)}%</span>
            <span className="text-zinc-500">elapsed {fmtDuration(live?.elapsedSec ?? 0)}</span>
            <span className="text-zinc-500">ETA {live && live.etaSec >= 0 ? fmtDuration(live.etaSec) : '—'}</span>
            <div className="flex-1" />
            <Button variant="danger" onClick={() => run(smartApi.cancelRender())}>
              Cancel
            </Button>
          </div>
          <ProgressBar value={progress} />
          <div className="text-xs text-zinc-500">{r?.fileName} · you can leave this page; the episode is validated and saved to the history when the render finishes.</div>
        </div>
      ) : (
        <div className="space-y-2 text-sm">
          <div className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-rose-200">{r?.error || 'The render did not finish.'}</div>
          <div className="text-xs text-zinc-500">Nothing was added to the history and the cliffhanger is still pending. Retry renders the exact same episode.</div>
          <div className="flex gap-2">
            <Button variant="primary" onClick={() => run(smartApi.retry())}>
              Retry render
            </Button>
            <Button onClick={() => run(smartApi.backToEnding())}>Back to the ending</Button>
          </div>
        </div>
      )}
    </Card>
  );
}

// ---- completed ------------------------------------------------------------------------------------------------------

function Completed({ ov, d, onChange }: { ov: SmartOverview; d: Draft; onChange: () => void }) {
  const ep = ov.episodes.find((e) => e.id === d.completedEpisodeId);
  const uploads = useJobStore((s) => s.uploads);
  if (!ep) return null;
  const P = ov.profiles;
  const top = ep.powerRanking[0];
  const up = ep.drive.jobId ? uploads[ep.drive.jobId] : undefined;
  const copy = (text: string, what: string) =>
    void navigator.clipboard
      .writeText(text)
      .then(() => notify('info', `${what} copied`))
      .catch(fail);
  return (
    <Card title={`Latest: episode ${ep.number} is ready`}>
      <div className="flex flex-wrap gap-4">
        {!ep.videoDeleted && <video className="h-64 rounded-lg bg-black" src={smartVideoUrl(ep.id)} controls preload="metadata" />}
        <div className="min-w-[18rem] flex-1 space-y-1.5 text-sm">
          <div className="text-base font-semibold">{ep.title}</div>
          <div className="text-zinc-400">
            {fmtDuration(ep.videoSeconds)} · {fmtBytes(ep.videoBytes)} · {ep.videoFile}
          </div>
          <div>
            Winner:{' '}
            {ep.winners.map((w, i) => (
              <span key={w}>
                {i > 0 && ' & '}
                <Name k={w} profiles={P} />
              </span>
            ))}{' '}
            · {top?.power.toLocaleString('en-US')} power
          </div>
          <div className="text-zinc-400">Next episode: “{ep.cliffhanger}”</div>
          <div className="flex flex-wrap gap-2 pt-2">
            {!ep.videoDeleted && (
              <a href={smartVideoUrl(ep.id, true)}>
                <Button>Download</Button>
              </a>
            )}
            <Button onClick={() => void smartApi.openFolder().catch(fail)}>Open folder</Button>
            <Button onClick={() => copy(ep.title, 'Title')}>Copy title</Button>
            <Button
              onClick={() =>
                void smartApi
                  .episode(ep.id)
                  .then((full) => copy(`${full.ending.description}\n\n${full.ending.hashtags.join(' ')}`, 'Description'))
                  .catch(fail)
              }
            >
              Copy description
            </Button>
            {ep.drive.status === 'done' ? (
              <a className="self-center text-sm text-emerald-300 underline" href={ep.drive.link} target="_blank" rel="noreferrer">
                Open on Google Drive
              </a>
            ) : ep.drive.status === 'uploading' ? (
              <span className="self-center text-sm text-violet-300">Uploading {up ? `${Math.round((up.bytesSent / Math.max(1, up.totalBytes)) * 100)}%` : '…'}</span>
            ) : (
              <Button
                variant="primary"
                disabled={!ov.driveConnected || ep.videoDeleted}
                title={ov.driveConnected ? '' : 'Connect Google Drive in Settings first'}
                onClick={() => void smartApi.upload(ep.id).then(onChange).catch(fail)}
              >
                {ep.drive.status === 'error' ? 'Retry Drive upload' : 'Upload to Google Drive'}
              </Button>
            )}
          </div>
          {ep.drive.status === 'error' && <div className="text-xs text-rose-300">{ep.drive.error}</div>}
        </div>
      </div>
    </Card>
  );
}
