// Pictures of the samples: node tools/look/shoot.mjs <data folder> <out folder> a-pick a-setup b-phone ...
// The data folder holds assets/ (real.mjs, tanks.mjs) and woff/ (the fonts, see README.md).
import { chromium } from '@playwright/test';
import { serve } from './serve.mjs';

const [data, out, ...names] = process.argv.slice(2);
const { at, close } = await serve(data);
const browser = await chromium.launch({ channel: 'chrome', args: ['--disable-gpu'] });
await Promise.all(names.map(async (name) => {
  const look = name.split('-')[0], what = name.slice(look.length + 1), phone = what === 'phone';
  const page = await browser.newPage({ viewport: phone ? { width: 915, height: 412 } : { width: 1920, height: 1080 }, deviceScaleFactor: phone ? 2 : 1 });
  page.on('pageerror', (e) => { console.error(name, String(e)); process.exitCode = 1; });
  page.on('console', (m) => { if (m.type() === 'error') console.error(name, m.text()); });
  await page.goto(`${at}/page.html?look=${look}&page=${what}`);
  await page.waitForSelector('body[data-ready]', { timeout: 20000 });
  // What is wider or higher than its own box, and writing that is too small
  const wrong = await page.evaluate((least) => {
    const list = [], seen = new Set();
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const e = walk.currentNode.parentElement, text = walk.currentNode.textContent.trim();
      if (!text || seen.has(e) || e.closest('svg')) continue;
      seen.add(e);
      const r = document.createRange(); r.selectNodeContents(e);
      const b = r.getBoundingClientRect(), size = parseFloat(getComputedStyle(e).fontSize);
      if (size < least) list.push(`${size}px: ${text}`);
      if (b.left < 0 || b.top < 0 || b.right > innerWidth || b.bottom > innerHeight) list.push(`outside: ${text}`);
      if (e.scrollWidth > e.clientWidth + 1 && e.clientWidth) list.push(`too wide: ${text}`);
    }
    for (const b of document.querySelectorAll('button')) { const r = b.getBoundingClientRect(); if (least < 16 && (r.height < 44 || r.width < 44)) list.push(`small button ${r.width}x${r.height}: ${b.textContent}`); }
    return list;
  }, phone ? 14 : 18);
  for (const w of wrong) console.log(name, w);
  await page.screenshot({ path: `${out}/ricotin-${name}.png` });
}));
await browser.close();
close();
