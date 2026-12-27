/**
 * node deploy/try.mjs: opens release/web in Chrome under the address and with the headers it will have online, on its own and in a
 * frame of the lobby. Fails if the headers forbid something, a file is missing, somebody else is asked or there is an error in a page.
 * Nothing goes over the network: every request is answered here.
 */
import { chromium } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { HEADERS } from './headers.mjs';

const GAME = 'https://ricotin.maxkroner.de', LOBBY = 'https://couchgames.maxkroner.de';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };
const WEB = join(import.meta.dirname, '../release/web'), wrong = new Set();
/** A lobby that only notes whether the game in its frame has said hello */
const FRAME = `<!doctype html><script>addEventListener('message', (e) => { if (e.data?.t === 'hello') document.title = 'hello'; })</script><iframe src="${GAME}/?3d" width="1200" height="700"></iframe>`;

async function answer(route) {
  const url = new URL(route.request().url());
  if (url.origin === LOBBY) return route.fulfill({ contentType: 'text/html', body: FRAME });
  if (url.origin !== GAME) { wrong.add(`request to somebody else: ${url.href}`); return route.abort(); }
  const file = url.pathname === '/' ? '/index.html' : url.pathname;
  const body = await readFile(join(WEB, file)).catch(() => null);
  if (body === null) { wrong.add(`missing: ${url.pathname}`); return route.fulfill({ status: 404, body: '' }); }
  return route.fulfill({ body, headers: { ...HEADERS, 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' } });
}

// WebGL without a graphics card, as playwright.config.ts
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

async function visit(name, address, more) {
  const context = await browser.newContext();
  await context.route('**/*', answer);
  await context.exposeFunction('forbidden', (what) => { wrong.add(`forbidden (${name}): ${what}`); });
  await context.addInitScript(() => addEventListener('securitypolicyviolation', (e) => window.forbidden(`${e.effectiveDirective} ${e.blockedURI} ${e.sourceFile}:${e.lineNumber}`)));
  const page = await context.newPage();
  page.on('pageerror', (e) => wrong.add(`error (${name}): ${e}`));
  page.on('console', (m) => { if (m.type() === 'error') wrong.add(`console (${name}): ${m.text()}`); });
  try {
    await page.goto(address);
    await more(page);
    // What comes a moment later: sound, pictures of the screens, the game that plays itself
    await page.waitForTimeout(3000);
  } catch (error) {
    wrong.add(`failed (${name}): ${String(error).split('\n')[0]}`);
  }
  await context.close();
}

const WAIT = { timeout: 60_000 };
/** A press unlocks the sound */
const view = (kind) => async (page) => { await page.waitForSelector(`body[data-view="${kind}"]`, WAIT); await page.mouse.click(5, 5); };
await visit('3D', `${GAME}/?3d`, view('3d'));
await visit('as it comes', `${GAME}/`, (page) => page.waitForSelector('body[data-view]', WAIT));
await visit('in the lobby', `${LOBBY}/`, async (page) => {
  await page.waitForFunction(() => document.title === 'hello', undefined, WAIT);
  await page.frameLocator('iframe').locator('body[data-view="3d"]').waitFor(WAIT);
});
await browser.close();

if (wrong.size) {
  console.log([...wrong].map((w) => `::error::${w}`).join('\n'));
  console.log('See docs/publishing.md');
  process.exit(1);
}
console.log('Nothing is forbidden, nothing is missing, and the lobby may show it.');
