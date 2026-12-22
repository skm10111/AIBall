import { useState } from 'react';
import { api } from '../export/api';
import { currentSettings, useStudioStore } from '../store/useStudioStore';
import { uploadFor, useJobStore } from '../store/useJobStore';
import { Button, Icon } from './ui';
import { DriveDialog } from './DriveDialog';
import { useGenStore, type View } from '../store/useGenStore';

const TABS: Array<[View, string]> = [
  ['studio', 'Studio'],
  ['dashboard', 'Dashboard'],
  ['library', 'Templates'],
  ['auto', 'Auto Studio'],
  ['calendar', 'Calendar'],
  ['history', 'History'],
  ['smart', 'Smart Power Grid'],
  ['settings', 'Settings'],
];

function QueuePill() {
  const q = useGenStore((s) => s.queue);
  const setView = useGenStore((s) => s.setView);
  if (!q?.running) return null;
  return (
    <button onClick={() => setView('auto')} className="rounded-full border border-violet-500/40 bg-violet-500/15 px-2.5 py-0.5 text-xs text-violet-200" title="Auto Studio queue">
      ● Queue {Math.round(q.progress * 100)}% · {q.remaining} left
    </button>
  );
}

export function startRender(): void {
  const s = useStudioStore.getState();
  const jobs = useJobStore.getState();
  if (jobs.system && !jobs.system.ffmpeg.ok) {
    jobs.notify('error', 'FFmpeg is not available. See the warning banner for installation steps.');
    return;
  }
  api
    .render({
      template: s.template,
      settings: currentSettings(s),
      export: s.exportSettings,
    })
    .then((j) => jobs.setRender(j))
    .catch((e: Error) => jobs.notify('error', e.message));
}

export function uploadLatest(force = false): boolean {
  const jobs = useJobStore.getState();
  const r = jobs.render;
  if (!jobs.drive?.connected) return false;
  if (!r || r.status !== 'done') {
    jobs.notify('warn', 'Render a video first, then upload it.');
    return true;
  }
  api
    .driveUpload(r.fileName, force)
    .then((u) => jobs.setUpload(u))
    .catch((e: Error) => jobs.notify('error', e.message));
  return true;
}

export function TopBar() {
  const newSimulation = useStudioStore((s) => s.newSimulation);
  const render = useJobStore((s) => s.render);
  const drive = useJobStore((s) => s.drive);
  const uploads = useJobStore((s) => s.uploads);
  const [driveOpen, setDriveOpen] = useState(false);
  const view = useGenStore((s) => s.view);
  const setView = useGenStore((s) => s.setView);
  const rendering = !!render && ['rendering', 'audio', 'muxing'].includes(render.status);
  const upload = uploadFor(uploads, render?.fileName);
  const uploading = upload?.status === 'uploading';
  const canUpload = render?.status === 'done' && !uploading;

  return (
    <header className="flex h-12 shrink-0 items-center gap-3 border-b border-white/10 bg-[#11141c] px-4">
      <div className="flex items-center gap-2">
        <div className="grid h-7 w-7 place-items-center rounded-full bg-gradient-to-br from-violet-500 to-fuchsia-500">
          <div className="h-2.5 w-2.5 rounded-full bg-white" />
        </div>
        <span className="text-[15px] font-semibold tracking-tight">Physics Studio</span>
      </div>
      <div className="mx-2 h-5 w-px bg-white/10" />
      <nav className="flex items-center gap-0.5">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            onClick={() => setView(id)}
            className={`rounded-md px-2.5 py-1 text-sm ${view === id ? 'bg-white/10 text-white' : 'text-zinc-400 hover:bg-white/5 hover:text-zinc-200'}`}
          >
            {label}
          </button>
        ))}
      </nav>
      <QueuePill />
      <div className="flex-1" />
      {view === 'studio' && (
        <Button variant="ghost" onClick={newSimulation} title="Restart the current template with a new random seed">
          ＋ New simulation
        </Button>
      )}
      <Button variant="secondary" onClick={() => setDriveOpen(true)} title="Google Drive connection and destination folder">
        {Icon.drive}
        {drive?.connected ? (drive.folderName ? `Drive: ${drive.folderName}` : 'Drive connected') : 'Connect Drive'}
      </Button>
      {view === 'studio' && (
        <>
          <Button
            variant="secondary"
            disabled={!canUpload}
            onClick={() => {
              if (!uploadLatest()) setDriveOpen(true);
            }}
            title={render?.status === 'done' ? `Upload ${render.fileName}` : 'Render a video first'}
          >
            {Icon.drive} Upload to Google Drive
          </Button>
          <Button variant="primary" disabled={rendering} onClick={startRender}>
            {Icon.film} {rendering ? 'Rendering…' : 'Render Video'}
          </Button>
        </>
      )}
      {driveOpen && <DriveDialog onClose={() => setDriveOpen(false)} />}
    </header>
  );
}
