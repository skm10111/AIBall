import { create } from 'zustand';
import type { QueueProgress } from '../types/generation';

export type View = 'studio' | 'dashboard' | 'library' | 'auto' | 'calendar' | 'history' | 'settings';

interface GenState {
  view: View;
  queue: QueueProgress | null;
  /** bumps whenever the server reports a record change (views refetch on change) */
  revision: number;
  /** record to open in History (deep link from other views) */
  focusRecord: string;
  setView: (v: View) => void;
  setQueue: (q: QueueProgress) => void;
  bump: () => void;
  openRecord: (id: string) => void;
}

export const useGenStore = create<GenState>((set) => ({
  view: 'studio',
  queue: null,
  revision: 0,
  focusRecord: '',
  setView: (view) => set({ view }),
  setQueue: (queue) => set({ queue }),
  bump: () => set((s) => ({ revision: s.revision + 1 })),
  openRecord: (id) => set({ view: 'history', focusRecord: id }),
}));
