import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['src/**/*.spec.ts', 'test/unit/**/*.spec.ts'],
    exclude: ['node_modules', 'dist', 'src/generated'],
    setupFiles: ['./test/setup-unit.ts'],
    environment: 'node',
  },
});
