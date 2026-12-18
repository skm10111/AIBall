import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  worker: { format: 'es' },
  // a local app: one bundle with all 20 simulations is fine (no network cost)
  build: { outDir: 'dist', sourcemap: false, chunkSizeWarningLimit: 2000 },
});
