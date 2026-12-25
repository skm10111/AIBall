import { parentPort, workerData } from 'node:worker_threads';
import type { SmartEpisodeSpec, SmartSettings } from '../../src/smart/types';
import { simulateEpisode } from './simulate';

/** Simulates one Smart Power Grid race off the main thread so the server stays responsive. */
const d = workerData as { spec: SmartEpisodeSpec; seed: number; aspect: SmartSettings['aspect']; duration: number };
try {
  parentPort!.postMessage({ ok: true, result: simulateEpisode(d.spec, d.seed, d.aspect, d.duration) });
} catch (e) {
  parentPort!.postMessage({ ok: false, error: e instanceof Error ? e.message : String(e) });
}
