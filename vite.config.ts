import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    target: 'es2022',
    // three.js is the bulk of the download; report it honestly instead of hiding the warning.
    chunkSizeWarningLimit: 800,
  },
});
