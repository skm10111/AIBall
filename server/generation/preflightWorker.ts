import { parentPort, workerData } from 'node:worker_threads';
import type { ExportSettings, TemplateId, TemplateSettings } from '../../src/types/settings';
import { preflight } from './preflightCore';

/** Runs one preflight off the main thread so the server stays responsive. */
const d = workerData as { template: TemplateId; settings: TemplateSettings; export: ExportSettings };
try {
  parentPort!.postMessage({ ok: true, report: preflight(d.template, d.settings, d.export) });
} catch (e) {
  parentPort!.postMessage({ ok: false, error: e instanceof Error ? (e.stack ?? e.message) : String(e) });
}
