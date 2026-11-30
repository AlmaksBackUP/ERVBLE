import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// U razvoju Vite (5173) prosleđuje /api na Node server (3001).
// U produkciji server sam servira client/dist, pa je sve na jednoj adresi.
export default defineConfig({
  plugins: [react()],
  base: process.env.VITE_BASE || '/',
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:3001' },
  },
});
