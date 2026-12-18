import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { ROOT_DIR } from '../config/config';

/**
 * Render workers run plain JavaScript: the worker entry (and the shared simulation / renderer code it
 * imports) is bundled once per server start with esbuild. This avoids depending on a TypeScript loader
 * inside worker threads, so workers start the same way under `npm run dev`, the CLI and the test runner.
 */
const bundles = new Map<string, Promise<string>>();

export function frameWorkerScript(): Promise<string> {
  return workerScript(path.join(path.dirname(fileURLToPath(import.meta.url)), 'frameWorker.ts'));
}

/** Bundles a worker entry (absolute .ts path) once per process and returns the .mjs path. */
export function workerScript(entry: string): Promise<string> {
  let bundled = bundles.get(entry);
  if (!bundled) {
    bundled = (async () => {
      const name = path.basename(entry, '.ts');
      const outDir = path.join(ROOT_DIR, 'node_modules', '.cache', 'physics-studio');
      fs.mkdirSync(outDir, { recursive: true });
      const outfile = path.join(outDir, `${name}-${process.pid}.mjs`);
      await build({
        entryPoints: [entry],
        outfile,
        bundle: true,
        platform: 'node',
        format: 'esm',
        target: 'node20',
        external: ['@napi-rs/canvas'],
        logLevel: 'silent',
        // keep CommonJS deps (none expected) working inside the ESM bundle
        banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
      });
      process.once('exit', () => fs.rmSync(outfile, { force: true }));
      return outfile;
    })();
    bundles.set(entry, bundled);
    bundled.catch(() => bundles.delete(entry));
  }
  return bundled;
}
