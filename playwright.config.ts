import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  workers: 1,
  use: { baseURL: 'http://localhost:5330', channel: 'chrome', locale: 'en-US', viewport: { width: 1280, height: 800 } },
  webServer: { command: 'npx vite --port 5330 --strictPort --bypass-lock', url: 'http://localhost:5330', reuseExistingServer: false },
});
