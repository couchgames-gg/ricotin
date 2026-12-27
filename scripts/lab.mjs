// One picture of parts of the 3D scene: node scripts/lab.mjs <file.png> "part=beetles&mission=9&at=6&zoom=3". Needs "npm run dev" next to it.
import { chromium } from '@playwright/test';

const [out, query = ''] = process.argv.slice(2), browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', (e) => { console.error(String(e)); process.exitCode = 1; });
page.on('console', (m) => { if (m.type() !== 'debug') console.log(m.type(), m.text()); });
await page.goto(`${process.env.URL ?? 'http://localhost:5230'}/lab.html?${query}`);
await page.waitForSelector('body[data-ready]', { timeout: 60000 });
await page.waitForTimeout(600);
console.log('draw calls', await page.evaluate(() => document.body.dataset.ready));
await page.screenshot({ path: out });
await browser.close();
