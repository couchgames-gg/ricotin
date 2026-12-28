// Real pictures of the game, for behind the samples and of how it looks today:
// node tools/look/real.mjs <assets folder> <states.json> <name ...>   Needs "npx vite --port 5247" next to it (or URL=...).
// The graphics chip is never used: the processor draws, so a picture takes a while.
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';

const [out, file, ...names] = process.argv.slice(2), at = process.env.URL ?? 'http://localhost:5247';
const states = JSON.parse(readFileSync(file, 'utf8'));
const TV = { width: 1920, height: 1080 }, PHONE = { width: 915, height: 412 };
const SETUP = { difficulty: 'medium', tanks: [], battleTanks: ['tiger', 'cromwell', 't34'], teams: ['germany', 'usa', 'germany'], bots: [{ tank: 'churchill', team: 'usa', level: 'normal' }], wins: 3, map: 6, friendly: true };
/** state: a kept battle. bare: only the table. run: go on and let everybody take their seat. */
const WHAT = {
  pick: { state: 'pick', bare: true, size: TV }, table: { state: 'table', bare: true, size: TV }, fight: { state: 'fight', bare: true, size: TV },
  'pick-phone': { state: 'pick', bare: true, size: PHONE, dpr: 2 }, 'table-phone': { state: 'table', bare: true, size: PHONE, dpr: 2 },
  'today-pick': { state: 'pick', run: true, size: TV }, 'today-setup': { setup: true, size: TV },
};

const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--render-node-override=/dev/null'] });
for (const name of names) {
  const w = WHAT[name], started = Date.now();
  const context = await browser.newContext({ viewport: w.size, deviceScaleFactor: w.dpr ?? 1, locale: 'de-DE' }), page = await context.newPage();
  page.on('pageerror', (e) => { console.error(String(e)); process.exitCode = 1; });
  await page.addInitScript(([battle, setup]) => {
    const pads = [];
    window.plug = (i) => { pads[i] = { id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)', mapping: 'standard', index: i, connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }; };
    window.press = (i, b, down) => { pads[i].buttons[b].pressed = down; };
    navigator.getGamepads = () => pads.slice();
    localStorage.setItem('ricotin.setup', JSON.stringify(setup));
    if (battle) localStorage.setItem('ricotin.battle', JSON.stringify({ version: 1, battle, open: true, owners: ['keys', 'pad0', 'pad1', 'pad2'] }));
  }, [w.state ? { ...states[w.state], ...(w.run && { pickTime: 60 }) } : null, SETUP]);
  await page.goto(at);
  if (w.bare) await page.addStyleTag({ content: '#layer, #hud, #toast, #way { visibility: hidden !important; }' });
  await page.waitForSelector('body[data-view="3d"]', { timeout: 90000 });
  const tap = async (i, b) => { for (const down of [true, false]) { await page.evaluate(([i, b, d]) => window.press(i, b, d), [i, b, down]); await page.waitForTimeout(900); } };
  if (w.run || w.setup) for (let i = 0; i < (w.setup ? 2 : 3); i++) { await page.evaluate((i) => window.plug(i), i); await page.waitForTimeout(500); }
  // One after the other, each until the page has noticed: it only draws a few pictures a second here
  const says = (x) => page.waitForFunction((x) => document.getElementById('layer').textContent.includes(x), x, { timeout: 5000 }).then(() => true, () => false);
  const sits = async (sit, sign) => { for (let i = 0; i < 4; i++) { await sit(); if (await says(sign)) break; } await page.waitForTimeout(1200); };
  const click = (id) => page.evaluate((id) => document.querySelector(`[data-id="${id}"]`).click(), id);
  if (w.run) {
    await sits(() => tap(0, 0), 'Bots steuern 2');
    await sits(() => tap(1, 0), 'Ein Bot steuert');
    await tap(2, 0);
    await page.waitForTimeout(1500);
    await click('go');
  }
  if (w.setup) {
    await sits(() => tap(0, 0), '1 Person');
    await sits(() => tap(1, 0), '2 Personen');
    await sits(() => page.keyboard.press('Space'), '3 Personen');
    await click('battle');
  }
  await page.waitForTimeout(w.setup ? 5000 : 2500);
  await page.screenshot({ path: `${out}/${name}.png`, timeout: 60000 });
  console.log(name, `${((Date.now() - started) / 1000).toFixed(0)} s`);
  await context.close();
}
await browser.close();
