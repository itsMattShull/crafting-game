import { defineConfig } from 'vitest/config';

export default defineConfig({
  // GitHub Pages serves the game from /crafting-game/; the Pages workflow sets BASE_PATH. Everything else uses /.
  base: process.env.BASE_PATH || '/',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2500,
    rollupOptions: { input: { main: 'index.html', soundLab: 'sound-lab.html' } },
  },
  test: { include: ['tests/**/*.test.ts'] },
});
