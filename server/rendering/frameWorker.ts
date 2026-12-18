import { parentPort, workerData } from 'node:worker_threads';
import type { RenderRequest } from '../../src/types/settings';
import { FrameSource } from './frameSource';

/**
 * Render worker: runs its own copy of the (deterministic) simulation and renders frames
 * index, index + count, index + 2·count, … Flow control: it only renders while it holds credits
 * granted by the coordinator, so at most a couple of frames per worker are buffered in memory.
 */
interface Init {
  req: RenderRequest;
  index: number;
  count: number;
  collectEvents: boolean;
}

const data = workerData as Init;
const port = parentPort!;
let credits = 0;
let wake: (() => void) | null = null;

port.on('message', (m: { type: 'credit'; n: number }) => {
  if (m.type === 'credit') {
    credits += m.n;
    wake?.();
    wake = null;
  }
});

async function main(): Promise<void> {
  const src = new FrameSource(data.req);
  await src.loadAssets();
  for (let f = data.index; f < src.totalFrames; f += data.count) {
    while (credits <= 0) await new Promise<void>((r) => (wake = r));
    credits--;
    const buf = src.render(f);
    // Skia's buffer is external memory (not transferable): copy once into a transferable ArrayBuffer
    const ab = new ArrayBuffer(buf.byteLength);
    new Uint8Array(ab).set(buf);
    port.postMessage({ type: 'frame', index: f, data: ab }, [ab]);
  }
  const events = data.collectEvents ? src.finishEvents() : [];
  port.postMessage({ type: 'done', events });
}

main().catch((e: unknown) => {
  port.postMessage({ type: 'error', message: e instanceof Error ? (e.stack ?? e.message) : String(e) });
});
