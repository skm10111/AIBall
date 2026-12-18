import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import type { ExportSettings, TemplateId, TemplateSettings } from '../../src/types/settings';
import type { PreflightReport } from '../../src/types/generation';
import { workerScript } from '../rendering/workerBundle';
import { preflight } from './preflightCore';

/** Preflight in a worker thread (falls back to this thread if workers cannot start). */
export async function runPreflight(template: TemplateId, settings: TemplateSettings, ex: ExportSettings, signal?: AbortSignal): Promise<PreflightReport> {
  let script: string;
  try {
    script = await workerScript(path.join(path.dirname(fileURLToPath(import.meta.url)), 'preflightWorker.ts'));
  } catch {
    return preflight(template, settings, ex);
  }
  return new Promise<PreflightReport>((resolve, reject) => {
    const w = new Worker(script, { workerData: { template, settings, export: ex } });
    const onAbort = () => {
      void w.terminate();
      reject(new Error('cancelled'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    w.once('message', (m: { ok: boolean; report?: PreflightReport; error?: string }) => {
      signal?.removeEventListener('abort', onAbort);
      void w.terminate();
      if (m.ok && m.report) resolve(m.report);
      else reject(new Error(m.error ?? 'preflight failed'));
    });
    w.once('error', (e) => {
      signal?.removeEventListener('abort', onAbort);
      reject(e);
    });
  });
}
