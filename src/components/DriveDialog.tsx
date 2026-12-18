import { useCallback, useEffect, useState } from 'react';
import { api } from '../export/api';
import { useJobStore } from '../store/useJobStore';
import { Button, Modal } from './ui';

export function DriveDialog({ onClose }: { onClose: () => void }) {
  const drive = useJobStore((s) => s.drive);
  const setDrive = useJobStore((s) => s.setDrive);
  const notify = useJobStore((s) => s.notify);
  const [folders, setFolders] = useState<{ id: string; name: string }[]>([]);
  const [newName, setNewName] = useState('Physics Studio Videos');
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const d = await api.driveStatus();
    setDrive(d);
    if (d.connected) {
      try {
        setFolders((await api.driveFolders()).folders);
      } catch (e) {
        notify('error', (e as Error).message);
      }
    }
  }, [setDrive, notify]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (drive?.connected) return;
    // poll while the user completes Google sign-in in the popup
    const t = setInterval(() => void refresh(), 3000);
    return () => clearInterval(t);
  }, [drive?.connected, refresh]);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      await refresh();
    } catch (e) {
      notify('error', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Google Drive" onClose={onClose}>
      {!drive ? (
        <p className="text-sm text-zinc-400">Loading…</p>
      ) : !drive.configured ? (
        <div className="space-y-3 text-sm text-zinc-300">
          <p>Google Drive is not configured yet. One-time setup:</p>
          <ol className="list-decimal space-y-1 pl-5 text-zinc-400">
            <li>Create a Google Cloud project and enable the Google Drive API.</li>
            <li>
              Create an OAuth client ID of type <b>Desktop app</b>.
            </li>
            <li>
              Copy <code>.env.example</code> to <code>.env</code> and set <code>GOOGLE_CLIENT_ID</code> and <code>GOOGLE_CLIENT_SECRET</code>.
            </li>
            <li>Restart Physics Studio (npm run dev).</li>
          </ol>
          <p className="text-zinc-500">Full step-by-step instructions are in README.md → “Google Drive setup”.</p>
        </div>
      ) : !drive.connected ? (
        <div className="space-y-4 text-sm">
          <p className="text-zinc-300">
            Connect your Google account to upload rendered videos. Physics Studio only requests the <b>drive.file</b> permission: it can only see
            files and folders it creates itself.
          </p>
          <Button variant="primary" onClick={() => window.open('/api/drive/oauth/start', 'google-auth', 'width=520,height=680')}>
            Connect Google Drive
          </Button>
          {drive.error && <p className="text-rose-400">{drive.error}</p>}
        </div>
      ) : (
        <div className="space-y-5 text-sm">
          <div className="flex items-center justify-between rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2">
            <span>
              Connected{drive.email ? ` as ${drive.email}` : ''}
              {drive.error && <span className="block text-xs text-amber-300">{drive.error}</span>}
            </span>
            <Button variant="ghost" disabled={busy} onClick={() => void run(() => api.driveDisconnect())}>
              Disconnect
            </Button>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wide text-zinc-400">Destination folder</div>
            <div className="text-zinc-200">{drive.folderName ? `📁 ${drive.folderName}` : 'My Drive (root) — choose a folder below'}</div>
            {folders.length > 0 && (
              <select
                className="w-full rounded-md border border-white/10 bg-black/30 px-2 py-1.5"
                value={drive.folderId}
                disabled={busy}
                onChange={(e) => {
                  const f = folders.find((x) => x.id === e.target.value);
                  void run(() => api.driveSelectFolder(f?.id ?? '', f?.name ?? ''));
                }}
              >
                <option value="">My Drive (root)</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            )}
            <div className="flex gap-2">
              <input
                className="flex-1 rounded-md border border-white/10 bg-black/30 px-2 py-1.5"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="New folder name"
              />
              <Button disabled={busy || !newName.trim()} onClick={() => void run(() => api.driveCreateFolder(newName.trim()))}>
                Create folder
              </Button>
            </div>
            <p className="text-xs text-zinc-500">
              With the minimal drive.file permission, only folders created by Physics Studio are listed. Uploaded videos stay private.
            </p>
          </div>
        </div>
      )}
    </Modal>
  );
}
