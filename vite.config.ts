import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Statisch hostbar (relative Pfade), alles läuft lokal im Browser.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1200,
  },
  optimizeDeps: {
    exclude: ['harfbuzzjs'],
  },
  server: { host: true },
  preview: { host: true },
});
