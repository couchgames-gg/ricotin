// Pictures of the running game: node scripts/shots.mjs <folder> [mission ...]. Needs "npm run dev" next to it.
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const [out = 'shots', ...missions] = process.argv.slice(2), at = process.env.URL ?? 'http://localhost:5230';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } }), wrong = [];
page.on('pageerror', (e) => wrong.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') wrong.push(m.text()); });
await page.goto(at);
await page.waitForTimeout(5500);
await page.screenshot({ path: `${out}/title.png` });
for (const n of missions) {
  await page.goto(`${at}/?bot&seed=3&mission=${n}`);
  await page.waitForTimeout(6800);
  await page.screenshot({ path: `${out}/mission-${n}.png` });
}
await browser.close();
if (wrong.length) { console.error(wrong.join('\n')); process.exit(1); }
console.log('no errors');
