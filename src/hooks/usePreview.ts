import { useEffect, useRef, useState } from 'react';
import { LiveAudio } from '../engine/audio/liveAudio';
import { restartKeys } from '../settings/schema';
import { currentSettings, useStudioStore } from '../store/useStudioStore';
import type { TemplateSettings } from '../types/settings';
import type { FromWorker, PreviewStats, ToWorker } from '../workers/protocol';

/**
 * Owns the preview worker + live audio. Settings changes are pushed to the worker through a store
 * subscription (not React renders); only the small stats object (≈5×/s) goes through React state.
 */
export function usePreview(canvasRef: React.RefObject<HTMLCanvasElement | null>, boxRef: React.RefObject<HTMLDivElement | null>) {
  const [stats, setStats] = useState<PreviewStats>({ time: 0, balls: 0, counterLabel: 'Balls', counterValue: 0, fps: 0, slow: false });
  const [error, setError] = useState('');
  const workerRef = useRef<Worker | null>(null);
  const audioRef = useRef<LiveAudio | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const box = boxRef.current;
    if (!canvas || !box || workerRef.current) return;
    const worker = new Worker(new URL('../workers/preview.worker.ts', import.meta.url), { type: 'module' });
    workerRef.current = worker;
    const audio = new LiveAudio();
    audioRef.current = audio;
    const send = (m: ToWorker, transfer: Transferable[] = []) => worker.postMessage(m, transfer);

    worker.onmessage = (e: MessageEvent<FromWorker>) => {
      const m = e.data;
      if (m.type === 'stats') setStats(m.stats);
      else if (m.type === 'sounds') audio.play(m.events);
      else if (m.type === 'error') setError(m.message);
    };

    const size = () => {
      const r = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      return { width: Math.round(r.width * dpr), height: Math.round(r.height * dpr) };
    };

    const s0 = useStudioStore.getState();
    const offscreen = canvas.transferControlToOffscreen();
    send(
      {
        type: 'init',
        canvas: offscreen,
        ...size(),
        template: s0.template,
        settings: currentSettings(s0),
        aspect: s0.exportSettings.aspect,
        playing: s0.playing,
        duration: s0.exportSettings.duration,
        endAfterResult: s0.exportSettings.endAfterResult,
      },
      [offscreen],
    );
    audio.setSettings(currentSettings(s0).audio);

    const ro = new ResizeObserver(() => send({ type: 'resize', ...size() }));
    ro.observe(canvas);

    let prev = s0;
    const unsub = useStudioStore.subscribe((s) => {
      const settings = currentSettings(s);
      const prevSettings = currentSettings(prev) as TemplateSettings;
      if (s.restartToken !== prev.restartToken) {
        send({
          type: 'update',
          template: s.template,
          settings,
          aspect: s.exportSettings.aspect,
          restart: true,
          duration: s.exportSettings.duration,
          endAfterResult: s.exportSettings.endAfterResult,
        });
        audio.restartMusic();
      } else if (settings !== prevSettings || s.exportSettings !== prev.exportSettings || s.template !== prev.template) {
        const keys = restartKeys(s.template);
        const p = settings.params as unknown as Record<string, unknown>;
        const q = prevSettings.params as unknown as Record<string, unknown>;
        const restart = s.template !== prev.template || [...keys].some((k) => p[k] !== q[k]);
        send({
          type: 'update',
          template: s.template,
          settings,
          aspect: s.exportSettings.aspect,
          restart,
          duration: s.exportSettings.duration,
          endAfterResult: s.exportSettings.endAfterResult,
        });
        if (restart) audio.restartMusic();
      }
      if (s.playing !== prev.playing) {
        send({ type: 'play', playing: s.playing });
        if (s.playing) void audio.resume();
        else void audio.suspend();
      }
      if (settings.audio !== prevSettings.audio) audio.setSettings(settings.audio);
      prev = s;
    });

    // browsers only allow audio after a user gesture
    const unlock = () => {
      if (useStudioStore.getState().playing) void audio.resume();
    };
    window.addEventListener('pointerdown', unlock);

    return () => {
      unsub();
      ro.disconnect();
      window.removeEventListener('pointerdown', unlock);
      worker.terminate();
      audio.dispose();
      workerRef.current = null;
    };
  }, [canvasRef, boxRef]);

  return { stats, error };
}
