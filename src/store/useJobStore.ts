import { create } from 'zustand';

export interface RenderJob {
  id: string;
  template: string;
  status: 'rendering' | 'audio' | 'muxing' | 'done' | 'error' | 'cancelled';
  progress: number;
  frame: number;
  totalFrames: number;
  etaSec: number;
  elapsedSec: number;
  renderFps: number;
  fileName: string;
  filePath: string;
  fileSize: number;
  error: string;
  width: number;
  height: number;
  fps: number;
  duration: number;
}

export interface UploadJob {
  id: string;
  fileName: string;
  status: 'uploading' | 'done' | 'error' | 'cancelled';
  bytesSent: number;
  totalBytes: number;
  link: string;
  folderName: string;
  error: string;
  duplicate: boolean;
  startedAt: number;
}

export interface DriveStatus {
  configured: boolean;
  connected: boolean;
  folderId: string;
  folderName: string;
  email: string;
  error: string;
}

export interface SystemStatus {
  ffmpeg: { ok: boolean; ffmpeg: string | null; source: string; installHelp: string; version: string };
  config: { outputDir: string; autoUpload: boolean; driveFolderId: string; driveFolderName: string };
}

export interface Notice {
  id: number;
  level: 'info' | 'warn' | 'error';
  message: string;
}

/** Non-persisted UI state driven by the server (render / upload progress). */
interface JobState {
  render: RenderJob | null;
  uploads: Record<string, UploadJob>;
  drive: DriveStatus | null;
  system: SystemStatus | null;
  notices: Notice[];
  setRender: (j: RenderJob | null) => void;
  setUpload: (j: UploadJob) => void;
  setDrive: (d: DriveStatus) => void;
  setSystem: (s: SystemStatus) => void;
  notify: (level: Notice['level'], message: string) => void;
  dismiss: (id: number) => void;
}

let noticeId = 1;

export const useJobStore = create<JobState>()((set, get) => ({
  render: null,
  uploads: {},
  drive: null,
  system: null,
  notices: [],
  setRender: (j) => set({ render: j }),
  setUpload: (j) => set({ uploads: { ...get().uploads, [j.id]: j } }),
  setDrive: (d) => set({ drive: d }),
  setSystem: (s) => set({ system: s }),
  notify: (level, message) => {
    const id = noticeId++;
    set({ notices: [...get().notices.slice(-3), { id, level, message }] });
    setTimeout(() => get().dismiss(id), level === 'error' ? 10000 : 5000);
  },
  dismiss: (id) => set({ notices: get().notices.filter((n) => n.id !== id) }),
}));

/** Latest upload for a given file name. */
export function uploadFor(uploads: Record<string, UploadJob>, fileName: string | undefined): UploadJob | undefined {
  if (!fileName) return undefined;
  return Object.values(uploads)
    .filter((u) => u.fileName === fileName)
    .sort((a, b) => b.startedAt - a.startedAt)[0];
}
