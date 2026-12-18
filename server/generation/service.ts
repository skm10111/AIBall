import { DATA_DIR, outputDir } from '../config/config';
import { GenerationStore } from './store';
import { QueueRunner, type QueueDeps } from './queue';

/** One store + queue runner per process (server or CLI). */
let store: GenerationStore | null = null;
let runner: QueueRunner | null = null;

export function generationStore(): GenerationStore {
  if (!store) {
    store = new GenerationStore(DATA_DIR);
    const { requeued } = store.recover();
    if (requeued.length) console.log(`[generation] ${requeued.length} interrupted video(s) returned to the queue`);
  }
  return store;
}

export function queueRunner(deps: Partial<QueueDeps> = {}): QueueRunner {
  if (!runner) runner = new QueueRunner(generationStore(), { outputRoot: outputDir, ...deps });
  return runner;
}
