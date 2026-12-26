import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  server: { port: 5230 },
  build: { target: ['safari14', 'chrome87'] },
  // The browser tests belong to Playwright
  test: { exclude: [...configDefaults.exclude, '**/e2e/**'] },
});
