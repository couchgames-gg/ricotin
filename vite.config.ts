import { configDefaults, defineConfig } from 'vitest/config';
import { rulesNow } from './deploy/rules.mjs';

export default defineConfig({
  base: './',
  define: { __RULES__: JSON.stringify(rulesNow()) },
  // Playing online with `npm run dev`: `npm run server` next to it
  server: { port: 5230, proxy: { '/ws': { target: process.env.RICOTIN_SERVER ?? 'ws://localhost:5430', ws: true } } },
  build: { target: ['safari14', 'chrome87'] },
  // The browser tests belong to Playwright
  test: { exclude: [...configDefaults.exclude, '**/e2e/**'] },
});
