import { defineConfig } from 'vitest/config';

export default defineConfig({
  define: {
    __PITHY_TEST__: 'true',
  },
  test: {
    include: [
      'src/**/*.test.ts',
      'src/**/*.spec.ts',
      'tests/**/*.test.ts',
      'tests/**/*.spec.ts',
    ],
    exclude: ['node_modules', 'dist'],
  },
});
