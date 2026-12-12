import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// SWC يدعم decorators و emitDecoratorMetadata التي يحتاجها NestJS
export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    setupFiles: ['test/setup.ts'],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
