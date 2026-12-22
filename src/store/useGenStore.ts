import { create } from 'zustand';
import type { QueueProgress } from '../types/generation';

export type View = 'studio' | 'dashboard' | 'library' | 'auto' | 'calendar' | 'history' | 'smart' | 'settings';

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
  /** bumps when the Smart Power Grid server state changes */
  smartRevision: number;
  bumpSmart: () => void;
  openRecord: (id: string) => void;
}

const VIEWS: readonly View[] = ['studio', 'dashboard', 'library', 'auto', 'calendar', 'history', 'smart', 'settings'];

/** a page can be opened directly with #<view> (e.g. http://localhost:5180/#smart) */
function initialView(): View {
  const h = typeof location === 'undefined' ? '' : location.hash.replace(/^#\/?/, '');
  return (VIEWS as readonly string[]).includes(h) ? (h as View) : 'studio';
}

export const useGenStore = create<GenState>((set) => ({
  view: initialView(),
  queue: null,
  revision: 0,
  focusRecord: '',
  setView: (view) => set({ view }),
  setQueue: (queue) => set({ queue }),
  bump: () => set((s) => ({ revision: s.revision + 1 })),
  smartRevision: 0,
  bumpSmart: () => set((s) => ({ smartRevision: s.smartRevision + 1 })),
  openRecord: (id) => set({ view: 'history', focusRecord: id }),
}));
