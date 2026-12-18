import os from 'node:os';
import path from 'node:path';
import { defineConfig } from 'vitest/config';

const testRoot = path.join(os.tmpdir(), 'physics-studio-tests');

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    testTimeout: 300_000,
    hookTimeout: 60_000,
    pool: 'forks',
    fileParallelism: false,
    env: {
      // tests never touch the real data folder, output folder or stored Google token
      PHYSICS_STUDIO_DATA_DIR: path.join(testRoot, 'data'),
      PHYSICS_STUDIO_SECRETS_DIR: path.join(testRoot, 'secrets'),
      OUTPUT_DIR: path.join(testRoot, 'output'),
    },
  },
});
