import { useState } from 'react';
import { TopBar } from './components/TopBar';
import { TemplateSidebar } from './components/TemplateSidebar';
import { PreviewPanel } from './components/PreviewPanel';
import { SettingsPanel } from './components/SettingsPanel';
import { BottomPanel } from './components/BottomPanel';
import { useServerEvents } from './hooks/useServerEvents';
import { useJobStore } from './store/useJobStore';
import { api } from './export/api';
import { useGenStore } from './store/useGenStore';
import { Dashboard } from './views/Dashboard';
import { TemplateLibrary } from './views/TemplateLibrary';
import { AutoStudio } from './views/AutoStudio';
import { CalendarView } from './views/CalendarView';
import { HistoryView } from './views/HistoryView';
import { GenerationSettings } from './views/GenerationSettings';
import { SmartDashboard } from './views/smart/SmartDashboard';

function MainView() {
  const view = useGenStore((s) => s.view);
  if (view === 'studio')
    return (
      <>
        <div className="flex min-h-0 flex-1">
          <TemplateSidebar />
          <PreviewPanel />
          <SettingsPanel />
        </div>
        <BottomPanel />
      </>
    );
  const page = {
    dashboard: <Dashboard />,
    library: <TemplateLibrary />,
    auto: <AutoStudio />,
    calendar: <CalendarView />,
    history: <HistoryView />,
    smart: <SmartDashboard />,
    settings: <GenerationSettings />,
  }[view];
  return <main className="min-h-0 flex-1 overflow-y-auto">{page}</main>;
}

function FfmpegBanner() {
  const system = useJobStore((s) => s.system);
  const setSystem = useJobStore((s) => s.setSystem);
  const [show, setShow] = useState(false);
  if (!system || system.ffmpeg.ok) return null;
  return (
    <div className="border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-sm text-amber-200">
      <div className="flex items-center gap-3">
        <b>FFmpeg not found — video rendering is unavailable.</b>
        <button className="underline" onClick={() => setShow(!show)}>
          {show ? 'Hide' : 'Show'} installation steps
        </button>
        <button
          className="underline"
          onClick={() =>
            void api.recheckFfmpeg().then((ffmpeg) => {
              setSystem({ ...system, ffmpeg });
            })
          }
        >
          Check again
        </button>
      </div>
      {show && <pre className="mt-2 whitespace-pre-wrap font-mono text-xs text-amber-100/90">{system.ffmpeg.installHelp}</pre>}
    </div>
  );
}

function Notices() {
  const notices = useJobStore((s) => s.notices);
  const dismiss = useJobStore((s) => s.dismiss);
  return (
    <div className="pointer-events-none fixed right-4 top-14 z-40 flex w-80 flex-col gap-2">
      {notices.map((n) => (
        <div
          key={n.id}
          onClick={() => dismiss(n.id)}
          className={`pointer-events-auto cursor-pointer rounded-lg border px-3 py-2 text-sm shadow-xl ${
            n.level === 'error' ? 'border-rose-500/40 bg-rose-950/90' : n.level === 'warn' ? 'border-amber-500/40 bg-amber-950/90' : 'border-emerald-500/40 bg-emerald-950/90'
          }`}
        >
          {n.message}
        </div>
      ))}
    </div>
  );
}

export default function App() {
  useServerEvents();
  return (
    <div className="flex h-screen flex-col bg-[#0d0f16] text-zinc-100">
      <TopBar />
      <FfmpegBanner />
      <MainView />
      <Notices />
    </div>
  );
}
