import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import type { SmartEpisodeSpec, SmartSettings } from '../../src/smart/types';
import { workerScript } from '../rendering/workerBundle';
import { simulateEpisode, type SimulatedEpisode } from './simulate';

/** Simulates a Smart Power Grid race in a worker thread (falls back to this thread if workers cannot start). */
export async function runEpisodeSimulation(spec: SmartEpisodeSpec, seed: number, aspect: SmartSettings['aspect'], duration: number): Promise<SimulatedEpisode> {
  let script: string;
  try {
    script = await workerScript(path.join(path.dirname(fileURLToPath(import.meta.url)), 'simWorker.ts'));
  } catch {
    return simulateEpisode(spec, seed, aspect, duration);
  }
  return new Promise<SimulatedEpisode>((resolve, reject) => {
    const w = new Worker(script, { workerData: { spec, seed, aspect, duration } });
    w.once('message', (m: { ok: boolean; result?: SimulatedEpisode; error?: string }) => {
      void w.terminate();
      if (m.ok && m.result) resolve(m.result);
      else reject(new Error(m.error ?? 'simulation failed'));
    });
    w.once('error', reject);
  });
}
