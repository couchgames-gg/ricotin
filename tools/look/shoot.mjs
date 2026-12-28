// Pictures of the samples: node tools/look/shoot.mjs <data folder> <out folder> a-pick a-setup b-phone ...
// The data folder holds assets/ (real.mjs, tanks.mjs) and woff/ (the fonts, see README.md).
import { chromium } from '@playwright/test';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const [data, out, ...names] = process.argv.slice(2), here = dirname(fileURLToPath(import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2' };
const server = createServer(async (ask, answer) => {
  const path = normalize(new URL(ask.url, 'http://x').pathname), file = path.startsWith('/assets/') ? join(data, path) : path.startsWith('/fonts/') ? join(data, 'woff', path.slice(7)) : join(here, path);
  try { const body = await readFile(file); answer.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'text/plain' }).end(body); } catch { answer.writeHead(404).end(); }
}).listen(0, '127.0.0.1');
await new Promise((done) => server.once('listening', done));
const browser = await chromium.launch({ channel: 'chrome', args: ['--disable-gpu'] });
await Promise.all(names.map(async (name) => {
  const [look, what] = name.split('-'), phone = what === 'phone';
  const page = await browser.newPage({ viewport: phone ? { width: 915, height: 412 } : { width: 1920, height: 1080 }, deviceScaleFactor: phone ? 2 : 1 });
  page.on('pageerror', (e) => { console.error(name, String(e)); process.exitCode = 1; });
  page.on('console', (m) => { if (m.type() === 'error') console.error(name, m.text()); });
  await page.goto(`http://127.0.0.1:${server.address().port}/page.html?look=${look}&page=${what}`);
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
server.close();
