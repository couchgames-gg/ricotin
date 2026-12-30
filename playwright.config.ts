import { defineConfig } from '@playwright/test';

// Other ports with E2E_PORT: the game there, servers next to it, the pretended lobby ten higher
const port = Number(process.env.E2E_PORT) || 5330;

export default defineConfig({
  testDir: 'tests/e2e',
  workers: 1,
  // Without a graphics card the 3D picture is slow, and the game with it
  timeout: 90_000,
  expect: { timeout: 15_000 },
  use: { baseURL: `http://localhost:${port}`, channel: 'chrome', locale: 'en-US', viewport: { width: 1280, height: 800 },
    // WebGL without a graphics card, as scripts/lab.mjs
    launchOptions: { args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } },
  webServer: [
    { command: `npx vite --port ${port} --strictPort --bypass-lock`, url: `http://localhost:${port}`, reuseExistingServer: false,
      // Where surface.spec.ts has its server
      env: { RICOTIN_SERVER: `ws://localhost:${port + 3}` } },
    // The pretended lobby of lobby.spec.ts, an origin of its own
    { command: `node tests/e2e/lobby-serve.mjs --only ${port + 10}`, url: `http://localhost:${port + 10}`, reuseExistingServer: false },
  ],
});
