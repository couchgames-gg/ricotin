// The tanks with what an improvement changes: node tools/look/lit.mjs <assets folder> <jobs.json>   Needs "npx vite --port 5247" next to it.
// jobs.json: { name: look, ... }, a look as in draw() of lit.js. Writes <name>.png each, and lit.json with where the thread ends.
// The processor draws, so a picture takes a while: run it under "flock /tmp/morituri-render.lock".
import { chromium } from '@playwright/test';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const [out, file] = process.argv.slice(2), at = process.env.URL ?? 'http://localhost:5247';
const jobs = Object.entries(JSON.parse(readFileSync(file, 'utf8')));
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--render-node-override=/dev/null'] });
const page = await browser.newPage();
page.on('pageerror', (e) => { console.error(String(e)); process.exitCode = 1; });
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.error(m.text().slice(0, 900)); });
await page.goto(`${at}/look.html?none`, { waitUntil: 'commit' });
await page.setContent('<p>drawing</p>');
await page.addScriptTag({ type: 'module', content: "import { draw } from '/tools/look/lit.js'; window.draw = draw;" });
await page.waitForFunction(() => window.draw, null, { timeout: 60000 });
const known = `${out}/lit.json`, facts = existsSync(known) ? JSON.parse(readFileSync(known, 'utf8')) : {};
for (const [name, look] of jobs) {
  const { url, ...rest } = await page.evaluate((l) => window.draw(l), look);
  writeFileSync(`${out}/${name}.png`, Buffer.from(url.split(',')[1], 'base64'));
  facts[name] = rest;
}
writeFileSync(known, JSON.stringify(facts, null, 1));
await browser.close();
