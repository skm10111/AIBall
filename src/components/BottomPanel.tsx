import { useState } from 'react';
import { api, videoUrl } from '../export/api';
import { uploadFor, useJobStore } from '../store/useJobStore';
import { formatBytes, formatDuration } from '../utils/format';
import { Button, ProgressBar, Icon } from './ui';
import { DriveDialog } from './DriveDialog';
import { startRender, uploadLatest } from './TopBar';

const STATUS_TEXT: Record<string, string> = {
  rendering: 'Rendering frames',
  audio: 'Mixing audio',
  muxing: 'Muxing MP4',
  done: 'Completed',
  error: 'Failed',
  cancelled: 'Cancelled',
};

export function BottomPanel() {
  const render = useJobStore((s) => s.render);
  const uploads = useJobStore((s) => s.uploads);
  const drive = useJobStore((s) => s.drive);
  const notify = useJobStore((s) => s.notify);
  const [driveOpen, setDriveOpen] = useState(false);
  const active = !!render && ['rendering', 'audio', 'muxing'].includes(render.status);
  const upload = uploadFor(uploads, render?.status === 'done' ? render.fileName : undefined);

  return (
    <footer className="flex h-[210px] shrink-0 gap-4 border-t border-white/10 bg-[#11141c] p-4">
      {/* render progress */}
      <div className="flex w-[34%] min-w-[280px] flex-col gap-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">Video rendering</h3>
          {active && (
            <Button variant="danger" className="px-2 py-0.5 text-xs" onClick={() => render && void api.cancelRender(render.id)}>
              Cancel
            </Button>
          )}
        </div>
        {!render ? (
          <div className="flex flex-1 flex-col items-start justify-center gap-2 text-sm text-zinc-500">
            No video rendered yet.
            <Button variant="primary" onClick={startRender}>
              {Icon.film} Render Video
            </Button>
          </div>
        ) : (
          <>
            <ProgressBar value={render.progress} tone={render.status === 'error' ? 'rose' : render.status === 'done' ? 'emerald' : 'violet'} />
            <div className="flex justify-between text-sm">
              <span className={render.status === 'error' ? 'text-rose-400' : render.status === 'done' ? 'text-emerald-400' : 'text-zinc-200'}>
                {STATUS_TEXT[render.status]} {active && `· ${Math.floor(render.progress * 100)}%`}
              </span>
              <span className="font-mono text-xs text-zinc-400">
                {render.frame.toLocaleString()} / {render.totalFrames.toLocaleString()} frames
              </span>
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-zinc-400">
              <span>
                Remaining: <b className="text-zinc-200">{active ? formatDuration(render.etaSec) : '—'}</b>
              </span>
              <span>
                Speed: <b className="text-zinc-200">{render.renderFps ? `${render.renderFps.toFixed(1)} fps` : '—'}</b>
              </span>
              <span>
                Elapsed: <b className="text-zinc-200">{formatDuration(render.elapsedSec)}</b>
              </span>
              {render.status === 'done' && (
                <span>
                  Size: <b className="text-zinc-200">{formatBytes(render.fileSize)}</b>
                </span>
              )}
            </div>
            <div className="truncate font-mono text-[11px] text-zinc-500" title={render.filePath}>
              {render.fileName}
            </div>
            {render.status === 'error' && <div className="line-clamp-2 text-xs text-rose-400">{render.error}</div>}
          </>
        )}
      </div>

      {/* rendered video preview */}
      <div className="flex w-[150px] shrink-0 items-center justify-center overflow-hidden rounded-md border border-white/10 bg-black">
        {render?.status === 'done' ? (
          <video key={render.fileName} src={videoUrl(render.fileName)} controls className="h-full w-full object-contain" />
        ) : (
          <span className="px-2 text-center text-[11px] text-zinc-600">Rendered video preview</span>
        )}
      </div>

      {/* download + drive upload */}
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">Export</h3>
        <div className="flex flex-wrap gap-2">
          <a
            className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm font-medium ${
              render?.status === 'done' ? 'border-white/10 bg-white/5 hover:bg-white/10' : 'pointer-events-none border-white/5 text-zinc-600'
            }`}
            href={render?.status === 'done' ? videoUrl(render.fileName, true) : undefined}
            download={render?.fileName}
          >
            ⬇ Download MP4
          </a>
          <Button
            disabled={render?.status !== 'done' || upload?.status === 'uploading'}
            onClick={() => {
              if (!uploadLatest()) setDriveOpen(true);
            }}
          >
            {Icon.drive} Upload to Google Drive
          </Button>
        </div>
        {render?.status === 'done' && <div className="truncate text-[11px] text-zinc-500">Saved to {render.filePath}</div>}
        {!drive?.connected && <div className="text-xs text-zinc-500">Google Drive is not connected — click Upload to set it up.</div>}
        {upload && (
          <div className="space-y-1.5 rounded-md border border-white/10 bg-white/[0.03] p-2">
            <div className="flex items-center justify-between text-xs">
              <span className={upload.status === 'error' ? 'text-rose-400' : upload.status === 'done' ? 'text-emerald-400' : 'text-zinc-200'}>
                {upload.status === 'uploading' && `Uploading to ${upload.folderName}… ${Math.floor((upload.bytesSent / Math.max(1, upload.totalBytes)) * 100)}%`}
                {upload.status === 'done' && (upload.duplicate ? 'Already uploaded (duplicate prevented)' : `Uploaded to ${upload.folderName}`)}
                {upload.status === 'error' && 'Upload failed — local file kept'}
                {upload.status === 'cancelled' && 'Upload cancelled'}
              </span>
              <span className="font-mono text-zinc-500">
                {formatBytes(upload.bytesSent)} / {formatBytes(upload.totalBytes)}
              </span>
            </div>
            <ProgressBar value={upload.bytesSent / Math.max(1, upload.totalBytes)} tone={upload.status === 'error' ? 'rose' : upload.status === 'done' ? 'emerald' : 'violet'} />
            <div className="flex items-center gap-3 text-xs">
              {upload.status === 'uploading' && (
                <button className="text-rose-300 hover:text-rose-200" onClick={() => void api.driveCancelUpload(upload.id)}>
                  Cancel upload
                </button>
              )}
              {(upload.status === 'error' || upload.status === 'cancelled') && (
                <button className="text-violet-300 hover:text-violet-200" onClick={() => uploadLatest()}>
                  Retry
                </button>
              )}
              {upload.status === 'done' && upload.duplicate && (
                <button
                  className="text-zinc-400 hover:text-zinc-200"
                  onClick={() => {
                    if (confirm('Upload another copy of this video?')) uploadLatest(true);
                  }}
                >
                  Upload again anyway
                </button>
              )}
              {upload.link && (
                <a className="truncate text-sky-400 underline hover:text-sky-300" href={upload.link} target="_blank" rel="noreferrer">
                  Open in Google Drive ↗
                </a>
              )}
            </div>
            {upload.status === 'error' && <div className="text-xs text-rose-400">{upload.error}</div>}
          </div>
        )}
      </div>
      {driveOpen && (
        <DriveDialog
          onClose={() => {
            setDriveOpen(false);
            if (useJobStore.getState().drive?.connected && render?.status === 'done' && !upload) notify('info', 'Drive connected — click Upload again.');
          }}
        />
      )}
    </footer>
  );
}
