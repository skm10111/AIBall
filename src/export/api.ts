import type { RenderRequest } from '../types/settings';
import type { DriveStatus, RenderJob, SystemStatus, UploadJob } from '../store/useJobStore';

async function req<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const text = await res.text();
  const data = text ? (JSON.parse(text) as T & { error?: string }) : ({} as T & { error?: string });
  if (!res.ok) throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  return data;
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

export const api = {
  system: () => req<SystemStatus>('/api/system'),
  recheckFfmpeg: () => req<SystemStatus['ffmpeg']>('/api/system/ffmpeg/recheck', { method: 'POST' }),
  setConfig: (patch: { outputDir?: string; autoUpload?: boolean }) => req<SystemStatus['config']>('/api/config', json('PUT', patch)),
  render: (r: RenderRequest) => req<RenderJob>('/api/render', json('POST', r)),
  cancelRender: (id: string) => req<{ cancelled: boolean }>(`/api/render/${id}/cancel`, { method: 'POST' }),
  currentRender: () => req<RenderJob | null>('/api/render/current'),
  videos: () => req<{ dir: string; files: { name: string; size: number; mtime: number }[] }>('/api/videos'),
  uploadAsset: async (file: File) => {
    const res = await fetch(`/api/assets?name=${encodeURIComponent(file.name)}`, { method: 'POST', body: file });
    const j = (await res.json()) as { id?: string; error?: string };
    if (!res.ok || !j.id) throw new Error(j.error || 'Upload failed');
    return j.id;
  },
  driveStatus: () => req<DriveStatus>('/api/drive/status'),
  driveDisconnect: () => req<{ connected: boolean }>('/api/drive/disconnect', { method: 'POST' }),
  driveFolders: () => req<{ folders: { id: string; name: string }[] }>('/api/drive/folders'),
  driveCreateFolder: (name: string) => req<SystemStatus['config']>('/api/drive/folders', json('POST', { name })),
  driveSelectFolder: (id: string, name: string) => req<SystemStatus['config']>('/api/drive/folder', json('PUT', { id, name })),
  driveUpload: (fileName: string, force = false) => req<UploadJob>('/api/drive/upload', json('POST', { fileName, force })),
  driveCancelUpload: (id: string) => req<{ cancelled: boolean }>(`/api/drive/upload/${id}/cancel`, { method: 'POST' }),
};

export const videoUrl = (name: string, download = false) => `/api/videos/${encodeURIComponent(name)}${download ? '?download=1' : ''}`;
