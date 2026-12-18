import fs from 'node:fs';
import path from 'node:path';

/**
 * Crash-safe JSON files plus a cross-process lock. The server and the CLI may run at the same time, so
 * every change is a short locked transaction: lock → read fresh → mutate → atomic write → unlock.
 *
 * Atomic write: write `<file>.tmp`, fsync, keep the previous version as `<file>.bak`, then rename over
 * the original. A crash at any point leaves either the old or the new file intact. When the
 * main file is unreadable on load, the backup is used.
 */

const sleepBuf = new Int32Array(new SharedArrayBuffer(4));
function sleepMs(ms: number): void {
  Atomics.wait(sleepBuf, 0, 0, ms);
}

function pidAlive(pid: number): boolean {
  if (!pid || pid === process.pid) return pid === process.pid;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
}

export class FileLock {
  private depth = 0;
  constructor(
    readonly file: string,
    private timeoutMs = 10_000,
  ) {}

  acquire(): void {
    if (this.depth > 0) {
      this.depth++;
      return;
    }
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const start = Date.now();
    for (;;) {
      try {
        const fd = fs.openSync(this.file, 'wx');
        fs.writeSync(fd, JSON.stringify({ pid: process.pid, at: Date.now() }));
        fs.closeSync(fd);
        this.depth = 1;
        return;
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
      }
      // stale lock: holder died, or a lock older than 60 s (a transaction takes milliseconds)
      try {
        const info = JSON.parse(fs.readFileSync(this.file, 'utf8')) as { pid: number; at: number };
        if (!pidAlive(info.pid) || Date.now() - info.at > 60_000) {
          fs.rmSync(this.file, { force: true });
          continue;
        }
      } catch {
        // half-written lock file: treat as stale after a short grace period
        try {
          if (Date.now() - fs.statSync(this.file).mtimeMs > 2000) fs.rmSync(this.file, { force: true });
        } catch {
          /* vanished */
        }
      }
      if (Date.now() - start > this.timeoutMs) throw new Error(`Generation data is locked by another process (${this.file})`);
      sleepMs(15);
    }
  }

  release(): void {
    if (this.depth === 0) return;
    this.depth--;
    if (this.depth === 0) fs.rmSync(this.file, { force: true, maxRetries: 5, retryDelay: 20 });
  }

  run<R>(fn: () => R): R {
    this.acquire();
    try {
      return fn();
    } finally {
      this.release();
    }
  }
}

export function readJson<T>(file: string, fallback: () => T, validate?: (v: unknown) => v is T): T {
  for (const f of [file, `${file}.bak`]) {
    try {
      const v = JSON.parse(fs.readFileSync(f, 'utf8')) as unknown;
      if (!validate || validate(v)) {
        if (f !== file) console.warn(`[generation] ${path.basename(file)} was unreadable; recovered from backup`);
        return v as T;
      }
    } catch {
      /* try the next one */
    }
  }
  return fallback();
}

export function writeJsonAtomic(file: string, value: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  const data = JSON.stringify(value, null, 2);
  const fd = fs.openSync(tmp, 'w');
  try {
    fs.writeSync(fd, data);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  if (fs.existsSync(file)) {
    try {
      fs.copyFileSync(file, `${file}.bak`);
    } catch {
      /* a missing backup is not fatal */
    }
  }
  renameRetry(tmp, file);
}

/** Windows: antivirus / indexers can hold a file for a moment → retry the rename briefly. */
function renameRetry(from: string, to: string): void {
  for (let i = 0; ; i++) {
    try {
      fs.renameSync(from, to);
      return;
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      if (i >= 20 || (code !== 'EPERM' && code !== 'EBUSY' && code !== 'EACCES')) throw e;
      sleepMs(25);
    }
  }
}

export { pidAlive };
