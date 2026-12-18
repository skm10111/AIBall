import { useRef } from 'react';
import { usePreview } from '../hooks/usePreview';
import { useStudioStore } from '../store/useStudioStore';
import { formatTimePrecise } from '../utils/format';
import { IconButton, Icon } from './ui';

const RATIO: Record<string, string> = { '9:16': '9 / 16', '16:9': '16 / 9', '1:1': '1 / 1' };

export function PreviewPanel() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const { stats, error } = usePreview(canvasRef, boxRef);
  const playing = useStudioStore((s) => s.playing);
  const setPlaying = useStudioStore((s) => s.setPlaying);
  const restart = useStudioStore((s) => s.restart);
  const aspect = useStudioStore((s) => s.exportSettings.aspect);
  const duration = useStudioStore((s) => s.exportSettings.duration);

  const fullscreen = () => {
    const el = boxRef.current;
    if (!el) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void el.requestFullscreen();
  };

  return (
    <section className="flex min-w-0 flex-1 flex-col items-center gap-3 overflow-hidden bg-[#0b0d13] p-4">
      <div className="flex w-full max-w-[560px] items-center gap-4 text-xs text-zinc-400">
        <span>
          Time <b className="font-mono text-zinc-100">{formatTimePrecise(stats.time)}</b>
          <span className="text-zinc-600"> / {formatTimePrecise(duration)}</span>
        </span>
        <span>
          Balls <b className="font-mono text-zinc-100">{stats.balls.toLocaleString()}</b>
        </span>
        {stats.counterLabel !== 'Balls' && (
          <span>
            {stats.counterLabel} <b className="font-mono text-zinc-100">{stats.counterValue}</b>
          </span>
        )}
        <span className="ml-auto">
          FPS <b className={`font-mono ${stats.fps < 50 ? 'text-amber-400' : 'text-emerald-400'}`}>{Math.round(stats.fps)}</b>
        </span>
      </div>

      <div ref={boxRef} className="flex min-h-0 w-full flex-1 items-center justify-center bg-[#0b0d13]">
        <canvas
          ref={canvasRef}
          className="max-h-full max-w-full rounded-md shadow-[0_0_0_1px_rgba(255,255,255,0.08),0_20px_60px_rgba(0,0,0,0.6)]"
          style={{ aspectRatio: RATIO[aspect], height: aspect === '16:9' ? 'auto' : '100%', width: aspect === '16:9' ? '100%' : 'auto' }}
        />
      </div>

      <div className="flex items-center gap-2">
        <IconButton title={playing ? 'Pause' : 'Play'} onClick={() => setPlaying(!playing)}>
          {playing ? Icon.pause : Icon.play}
        </IconButton>
        <IconButton title="Restart" onClick={restart}>
          {Icon.restart}
        </IconButton>
        <IconButton title="Fullscreen preview" onClick={fullscreen}>
          {Icon.fullscreen}
        </IconButton>
        <span className="ml-2 text-xs text-zinc-500">
          {stats.slow ? 'Preview running slower than real time — the exported video is unaffected.' : 'Live preview · same physics as the export'}
        </span>
      </div>
      {error && <div className="text-xs text-rose-400">Preview error: {error}</div>}
    </section>
  );
}
