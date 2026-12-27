// One picture of the look lab: node scripts/look.mjs <file.png> "look=table&view=game&mission=9&at=6". Needs "npm run dev" next to it.
// SIZE=1920x1080 for another size, KEYS=h,F3 to press keys before the picture, WAIT=ms to let it run.
import { chromium } from '@playwright/test';

const [out, query = ''] = process.argv.slice(2);
const [width, height] = (process.env.SIZE ?? '1280x720').split('x').map(Number);
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-angle=gl'] });
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: Number(process.env.DPR ?? 1) });
page.on('pageerror', (e) => { console.error(String(e)); process.exitCode = 1; });
// Each message once: a shader or WebGL warning comes with every picture
const heard = new Set();
page.on('console', (m) => {
  const line = `${m.type()} ${m.text().replace(/0x[0-9a-f]+/g, '')}`;
  if (m.type() === 'debug' || heard.has(line)) return;
  heard.add(line);
  console.log(line);
});
await page.goto(`${process.env.URL ?? 'http://localhost:5230'}/look.html?${query}`);
await page.waitForSelector('body[data-ready]', { timeout: 60000 });
for (const key of (process.env.KEYS ?? '').split(',').filter(Boolean)) await page.keyboard.press(key);
await page.waitForTimeout(Number(process.env.WAIT ?? 800));
console.log(await page.evaluate(() => document.body.dataset.info ?? ''));
await page.screenshot({ path: out });
await browser.close();
