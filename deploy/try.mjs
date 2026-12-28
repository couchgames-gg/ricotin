/**
 * node deploy/try.mjs: opens release/web in Chrome under the address and with the headers it will have online, on its own and in a
 * frame of the lobby. Fails if the headers forbid something, a file is missing, somebody else is asked or there is an error in a page.
 * Nothing goes over the network: every request is answered here.
 * With release/server.mjs it also starts the server as the home server does, lets two pretended devices play on it, and then
 * two pages in the lobby, each on a device of its own.
 */
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { get } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { WebSocket } from 'ws';
import { HEADERS } from './headers.mjs';
import { rulesNow } from './rules.mjs';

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

const sleep = (ms) => new Promise((done) => { setTimeout(done, ms); });

/** In a folder without node_modules around it, as in the container */
async function playing(server) {
  const folder = mkdtempSync(join(tmpdir(), 'ricotin-')), socket = join(folder, 'server.sock'), address = `ws+unix:${socket}:/ws`;
  const child = spawn(process.execPath, ['--input-type=module', '-'], { cwd: folder, env: { SOCKET: socket, ORIGINS: GAME }, stdio: ['pipe', 'ignore', 'inherit'] });
  child.stdin.end(readFileSync(server));
  const healthy = () => new Promise((done) => {
    get({ socketPath: socket, path: '/healthz' }, async (res) => done(JSON.parse(Buffer.concat(await res.toArray())))).on('error', () => done(null));
  });
  const check = (fine, what) => { if (!fine) wrong.add(`server: ${what}`); };
  let state = null;
  for (let i = 0; i < 50 && !state; i++) { await sleep(100); state = await healthy(); }
  const { build } = JSON.parse(readFileSync(join(WEB, 'version.json'), 'utf8'));
  check(state?.ok === true && state.build === build && state.playing === 0, `/healthz says ${JSON.stringify(state)} with the build ${build}`);
  const group = { revision: 1, host: 'a', people: [{ id: 'a', here: true }, { id: 'b', here: true }] };
  const device = (person, build = rulesNow(), origin = GAME) => {
    const d = { news: [], snapshots: 0, closed: '', ws: new WebSocket(address, { origin }) };
    const encode = (text) => {
      const body = new TextEncoder().encode(text), out = new Uint8Array(9 + body.length), view = new DataView(out.buffer);
      out[0] = 1; view.setUint32(1, 1); view.setUint32(5, 1); out.set(body, 9);
      return out;
    };
    d.send = (message) => d.ws.send(JSON.stringify(message));
    d.game = (message) => d.ws.send(encode(JSON.stringify(message)));
    d.ws.on('open', () => d.send({ t: 'enter', build, into: { name: 'try-0123456789abcdef' }, hello: { seats: [{ person, key: `key-${person}-0123456789abcdef` }], group }, about: { score: 0, hidden: false, direct: false }, by: { page: person, line: 1 } }));
    d.ws.on('message', (data, binary) => { if (binary) d.snapshots++; else d.news.push(JSON.parse(String(data))); });
    d.ws.on('error', (e) => { d.closed = e.message; });
    return d;
  };
  if (state) {
    const a = device('a'), b = device('b'), old = device('a', 'older'), stranger = device('b', rulesNow(), 'https://example.com');
    await sleep(500);
    check(old.news.some((m) => m.t === 'error' && m.code === 'version'), 'a page with other rules is not told so');
    check(stranger.closed.includes('403'), 'a page from elsewhere may connect');
    a.game({ t: 'start' });
    await sleep(1500);
    check(a.snapshots > 20 && b.snapshots > 20, `after 1.5 seconds the two have ${a.snapshots} and ${b.snapshots} snapshots`);
    state = await healthy();
    check(state?.playing === 1, `/healthz says that ${state?.playing} rooms play instead of 1`);
    for (const d of [a, b, old]) d.ws.close();
  }
  return { address, stop() { child.kill(); rmSync(folder, { recursive: true, force: true }); } };
}
const server = join(WEB, '../server.mjs');
const running = existsSync(server) ? await playing(server) : null;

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
/** A lobby that gives this device the person in its address, who has the whole game on it */
const ownLobby = `<!doctype html><iframe width="1200" height="700"></iframe><script>
const who = location.hash.slice(1), frame = document.querySelector('iframe');
const person = (id) => ({ id, name: id, color: '#2463d6', figure: 'cat', picture: 'data:image/svg+xml,%3Csvg/%3E', here: true });
addEventListener('message', (e) => { if (e.data?.t === 'hello') frame.contentWindow.postMessage({ couchgames: 1, t: 'start', enter: 'menu', mode: 'own', role: 'own', visit: 'try-own-0123456789abcdef', group: { revision: 1, host: 'a', people: [person('a'), person('b')] }, seats: [{ person: who, key: 'key-' + who + '-0123456789abcdef', input: 'keyboard' }], language: 'en', shared: 'en' }, '${GAME}'); });
frame.src = '${GAME}/?blind';
</script>`;

/** The built pages play with each other: the first one leads and starts, both get the game from the server */
async function together(address) {
  const devices = [];
  for (const who of ['a', 'b']) {
    const context = await browser.newContext(), seen = { snapshots: 0 };
    await context.route('**/*', (route) => (new URL(route.request().url()).origin === LOBBY ? route.fulfill({ contentType: 'text/html', body: ownLobby }) : answer(route)));
    // The line of the page goes on to the server that was started here
    await context.routeWebSocket(`${GAME.replace('https', 'wss')}/ws`, (page) => {
      const line = new WebSocket(address, { origin: GAME }), early = [];
      line.on('open', () => early.splice(0).forEach((m) => line.send(m)));
      line.on('message', (data, binary) => { if (binary) seen.snapshots++; page.send(binary ? data : String(data)); });
      line.on('error', (e) => wrong.add(`server: the line of a page: ${e.message}`));
      page.onMessage((m) => (line.readyState === WebSocket.OPEN ? line.send(m) : early.push(m)));
      page.onClose(() => line.close());
    });
    const page = await context.newPage();
    page.on('pageerror', (e) => wrong.add(`error (own ${who}): ${e}`));
    page.on('console', (m) => { if (m.type() === 'error') wrong.add(`console (own ${who}): ${m.text()}`); });
    devices.push({ context, page, seen, game: page.frameLocator('iframe') });
    await page.goto(`${LOBBY}/#${who}`);
  }
  try {
    const [first, second] = devices;
    await second.game.getByText(/a chooses/).waitFor(WAIT);
    await first.game.locator('button[data-id="campaign"]').click(WAIT);
    await first.game.locator('button[data-id="start"]').click(WAIT);
    const playing = async (d) => {
      const f = await (await d.page.locator('iframe').elementHandle())?.contentFrame();
      return f ? await f.evaluate(() => { const v = window.__online?.(); return v?.room?.stage === 'play' && !!v?.now; }) : false;
    };
    for (let i = 0; i < 600 && !(await Promise.all(devices.map(playing))).every(Boolean); i++) await sleep(100);
    if (!(await Promise.all(devices.map(playing))).every(Boolean)) wrong.add('own devices: did not receive game frames');
  } catch (error) {
    wrong.add(`failed (own devices): ${String(error).split('\n')[0]}`);
  }
  for (const d of devices) await d.context.close();
}
if (running) await together(running.address);
await browser.close();
running?.stop();

if (wrong.size) {
  console.log([...wrong].map((w) => `::error::${w}`).join('\n'));
  console.log('See docs/publishing.md');
  process.exit(1);
}
console.log('Nothing is forbidden, nothing is missing, and the lobby may show it.');
