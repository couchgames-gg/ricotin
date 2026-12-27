import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  workers: 1,
  // Without a graphics card the 3D picture is slow, and the game with it
  timeout: 90_000,
  expect: { timeout: 15_000 },
  use: { baseURL: 'http://localhost:5330', channel: 'chrome', locale: 'en-US', viewport: { width: 1280, height: 800 },
    // WebGL without a graphics card, as scripts/lab.mjs
    launchOptions: { args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } },
  webServer: { command: 'npx vite --port 5330 --strictPort --bypass-lock', url: 'http://localhost:5330', reuseExistingServer: false },
});
