import { defineConfig } from 'vite';

// Relative base so the build works at https://<user>.github.io/<repo>/ under any repo name.
export default defineConfig({
  base: './',
  build: { target: 'esnext', chunkSizeWarningLimit: 6000 },
  worker: { format: 'es' },
});
