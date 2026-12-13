import { defineConfig } from 'vitest/config';

export default defineConfig({
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2500,
    rollupOptions: { input: { main: 'index.html', soundLab: 'sound-lab.html' } },
  },
  test: { include: ['tests/**/*.test.ts'] },
});
