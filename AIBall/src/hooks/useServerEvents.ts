import { useEffect } from 'react';
import { api } from '../export/api';
import { useJobStore, type RenderJob, type UploadJob } from '../store/useJobStore';
import { useGenStore } from '../store/useGenStore';
import { genApi } from '../export/genApi';
import type { GenerationRecord, QueueProgress } from '../types/generation';

/** Subscribes to server-sent progress events and loads initial system / Drive status. */
export function useServerEvents(): void {
  useEffect(() => {
    const store = useJobStore.getState();
    const refreshDrive = () =>
      api
        .driveStatus()
        .then((d) => useJobStore.getState().setDrive(d))
        .catch(() => undefined);
    api
      .system()
      .then((s) => store.setSystem(s))
      .catch((e: Error) => store.notify('error', `Cannot reach the local server: ${e.message}`));
    void refreshDrive();
    api
      .currentRender()
      .then((j) => j && useJobStore.getState().setRender(j))
      .catch(() => undefined);

    const es = new EventSource('/api/events');
    let prevStatus = '';
    es.addEventListener('render', (e) => {
      const j = JSON.parse((e as MessageEvent).data as string) as RenderJob;
      const s = useJobStore.getState();
      s.setRender(j);
      if (j.status !== prevStatus) {
        if (j.status === 'done') s.notify('info', `Video saved: ${j.fileName}`);
        if (j.status === 'error') s.notify('error', `Rendering failed: ${j.error}`);
        prevStatus = j.status;
      }
    });
    es.addEventListener('upload', (e) => {
      const u = JSON.parse((e as MessageEvent).data as string) as UploadJob;
      const s = useJobStore.getState();
      const before = s.uploads[u.id];
      s.setUpload(u);
      if (before?.status !== u.status) {
        if (u.status === 'done') s.notify('info', u.duplicate ? `${u.fileName} was already on Google Drive` : `Uploaded ${u.fileName} to Google Drive`);
        if (u.status === 'error') s.notify('error', `Upload failed: ${u.error}`);
      }
    });
    es.addEventListener('drive', () => void refreshDrive());
    es.addEventListener('smart', () => useGenStore.getState().bumpSmart());
    es.addEventListener('notice', (e) => {
      const n = JSON.parse((e as MessageEvent).data as string) as { level: 'info' | 'warn' | 'error'; message: string };
      useJobStore.getState().notify(n.level, n.message);
    });
    // ---- Auto Studio queue / history ----
    genApi
      .queue()
      .then((q) => useGenStore.getState().setQueue(q.progress))
      .catch(() => undefined);
    es.addEventListener('gen-queue', (e) => {
      useGenStore.getState().setQueue(JSON.parse((e as MessageEvent).data as string) as QueueProgress);
    });
    let bumpTimer: ReturnType<typeof setTimeout> | null = null;
    const lastStatus = new Map<string, string>();
    es.addEventListener('gen-record', (e) => {
      const r = JSON.parse((e as MessageEvent).data as string) as GenerationRecord;
      if (lastStatus.get(r.id) !== r.status) {
        const s = useJobStore.getState();
        if (r.status === 'rendered') s.notify('info', `#${r.number} rendered: ${r.conceptName}`);
        if (r.status === 'failed') s.notify('error', `#${r.number} failed: ${r.error}`);
        if (r.status === 'uploaded') s.notify('info', `#${r.number} uploaded to Google Drive`);
        lastStatus.set(r.id, r.status);
      }
      if (!bumpTimer)
        bumpTimer = setTimeout(() => {
          bumpTimer = null;
          useGenStore.getState().bump();
        }, 400);
    });
    return () => es.close();
  }, []);
}
