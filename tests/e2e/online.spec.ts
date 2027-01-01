/**
 * Playing online: a pretended lobby (lobby.html) gives two and three browsers of their own the mode and role "own", and they
 * play on the built server. What the server says is read along from the WebSocket of each page.
 */
import { execFileSync, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Browser, type BrowserContext, type Frame, type Page } from '@playwright/test';
import { MINE } from '../../core/content';
import { COLS, EMPTY, SUGAR, flow, stopsShell } from '../../core/map';
import type { TankFrame } from '../../core/frame';
import type { RoomNews } from '../../net/protocol';
import type { Slow, Snapshot } from '../../net/snapshot';
import { serveGame, startGameServer, type Served } from '../../scripts/online-serve.mjs';
import type { Group, Person, Seat } from '../../sdk/contract';

const PORT = Number(process.env.E2E_PORT) || 5330;
const GAME = `http://localhost:${PORT + 1}/`, LOBBY = `http://localhost:${PORT + 10}`, SERVER = PORT + 2;
const ROOT = join(import.meta.dirname, '../..');

let built = '', server: ChildProcess, web: Served;
test.beforeAll(async () => {
  test.setTimeout(120_000);
  built = mkdtempSync(join(tmpdir(), 'ricotin-online-'));
  const vite = (out: string, ...more: string[]) => execFileSync(process.execPath, [join(ROOT, 'node_modules/vite/bin/vite.js'), 'build', '--logLevel', 'warn', '--outDir', join(built, out), '--emptyOutDir', ...more], { cwd: ROOT, stdio: 'inherit' });
  vite('web');
  vite('server', '--config', 'vite.server.config.ts');
  server = await startGameServer(join(built, 'server/server.mjs'), SERVER, [GAME.slice(0, -1)]);
  web = await serveGame({ web: join(built, 'web'), port: PORT + 1, hosts: ['127.0.0.1', '::1'], upstream: SERVER, lobby: () => LOBBY });
});
test.afterAll(async () => {
  await web?.close();
  server?.kill();
  if (built) rmSync(built, { recursive: true, force: true });
});

// ---- devices

type Kind = 'keyboard' | 'touch' | 'pad';
const NAMES = ['Ada', 'Bruno', 'Cleo'], COLORS = ['#2463d6', '#d62f45', '#16834a'], KINDS: Kind[] = ['keyboard', 'touch', 'pad'];
const PHONE = { width: 844, height: 390 }, UPRIGHT = { width: 390, height: 844 };
const ADA = 0, BRUNO = 1, CLEO = 2;

const person = (who: number): Person => ({ id: `p${who + 1}`, name: NAMES[who]!, color: COLORS[who]!, figure: 'cat', picture: 'data:image/svg+xml,%3Csvg/%3E', here: true });
const seat = (who: number): Seat => ({ person: `p${who + 1}`, key: `key-of-${who}-0123456789abcdef`, input: KINDS[who] === 'pad' ? 'controller' : (KINDS[who] as 'keyboard' | 'touch'), ...(KINDS[who] === 'pad' && { pad: 0 }) });
const group = (revision: number, members: number[]): Group => ({ revision, host: `p${members[0]! + 1}`, people: members.map(person) });

interface OnlineView { room: RoomNews | null; slow: Slow | null; now: Snapshot | null; computes: 'server' | 'page' | 'me'; relayed: boolean; way: number | null }

interface Device {
  who: number;
  page: Page;
  context: BrowserContext;
  frame(): Promise<Frame>;
  game(): ReturnType<Page['frameLocator']>;
  /** A button of the game by its id, the same in every language */
  button(id: string): ReturnType<Page['locator']>;
  said(t: string): Promise<number>;
  view(): Promise<OnlineView | null>;
  room(): Promise<RoomNews | null>;
  slow(): Promise<Slow | null>;
  now(): Promise<Snapshot | null>;
  group(members: number[]): Promise<void>;
  errors: string[];
}

let visits = 0;
let open: Device[] = [];
test.afterEach(async () => {
  const errors = open.flatMap((d) => d.errors.map((e) => `${NAMES[d.who]}: ${e}`));
  await Promise.all(open.map((d) => d.context.close()));
  open = [];
  web.mend();
  expect(errors).toEqual([]);
});

/** members: everybody in the group, this device has the seat of who */
async function device(browser: Browser, who: number, members: number[], visit: string, beside: number[] = []): Promise<Device> {
  const touch = KINDS[who] === 'touch';
  const context = await browser.newContext(touch ? { viewport: PHONE, hasTouch: true, isMobile: true, deviceScaleFactor: 2, locale: 'en-US' } : { viewport: { width: 1000, height: 700 }, locale: 'en-US' });
  const here = [who, ...beside];
  if (here.some((n) => KINDS[n] === 'pad')) await context.addInitScript(() => {
    const pad = { id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)', mapping: 'standard', index: 0, connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
    Object.assign(window, { pad });
    navigator.getGamepads = () => [pad] as unknown as Gamepad[];
  });
  const page = await context.newPage(), errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  // A line that cannot be opened is reported by the browser itself, the tests of that expect it. And Chrome refuses to
  // shake a phone before the first touch inside of the game.
  page.on('console', (m) => { if (m.type() === 'error' && !/WebSocket|navigator\.vibrate/.test(m.text())) errors.push(m.text()); });
  await page.goto(`${LOBBY}/?bare`);
  let revision = 1;
  const first = { visit, mode: 'own', role: 'own', group: group(revision, members), seats: here.map(seat), language: 'en', shared: 'en' };
  await page.evaluate(([url, first]) => (window as never as { lobby: { open(u: unknown, f: unknown): void } }).lobby.open(url, first), [`${GAME}?blind`, first] as const);
  const frame = async (): Promise<Frame> => (await (await page.locator('iframe').elementHandle())!.contentFrame())!;
  const view = async (): Promise<OnlineView | null> => {
    try { return await (await frame()).evaluate(() => (window as never as { __online?: () => OnlineView }).__online?.() ?? null); } catch { return null; }
  };
  const d: Device = {
    who, page, context, errors, frame, view,
    game: () => page.frameLocator('iframe'),
    button: (id) => page.frameLocator('iframe').locator(`#layer button[data-id="${id}"]`),
    said: (t) => page.evaluate((t) => (window as never as { lobby: { said: { t: string }[] } }).lobby.said.filter((m) => m.t === t).length, t),
    room: async () => (await view())?.room ?? null,
    slow: async () => (await view())?.slow ?? null,
    now: async () => (await view())?.now ?? null,
    group: (next) => page.evaluate(([g, s]) => (window as never as { lobby: { group(g: unknown, s: unknown): void } }).lobby.group(g, s), [group(++revision, next), here.map(seat)] as const),
  };
  open.push(d);
  await expect.poll(() => d.said('ready')).toBe(1);
  return d;
}

async function visitOf(browser: Browser, members: number[]): Promise<{ id: string; all: Device[] }> {
  const id = `visit-${Date.now()}-${++visits}-0123456789abcdef`, all: Device[] = [];
  for (const who of members) all.push(await device(browser, who, members, id));
  for (const d of all) await expect.poll(async () => (await d.room())?.people.filter((p) => p.here).length, { message: `${NAMES[d.who]} is in the room` }).toBe(members.length);
  return { id, all };
}

// ---- what is on the table

/** The tank of a person, as the host said it to this device */
async function tankOf(d: Device, who: number) {
  const v = await d.view();
  const at = v?.room?.owners.indexOf(`p${who + 1}`) ?? -1;
  return at < 0 ? undefined : v?.now?.tanks.find((t) => t[1] === -1 - at);
}
const way = (a: TankFrame, b: TankFrame) => Math.hypot(a[2] - b[2], a[3] - b[3]);
const phase = async (d: Device) => (await d.slow())?.phase;
const playing = (d: Device) => expect.poll(async () => [(await d.room())?.stage, await phase(d)], { timeout: 30_000, message: `${NAMES[d.who]} plays` }).toEqual(['play', 'play']);

/** The leader opens the setup of a mode and starts it */
async function begin(all: Device[], mode: 'campaign' | 'battle', easy = false): Promise<void> {
  const lead = all[0]!;
  await lead.button(mode).click();
  await expect.poll(async () => (await lead.room())?.open).toBe(true);
  await expect(lead.button('start')).toBeVisible();
  // A press on the left edge of a field goes back: from medium to easy
  if (easy) await lead.button('difficulty').click({ position: { x: 6, y: 12 } });
  await lead.button('start').click();
  for (const d of all) await playing(d);
}

/** Holds a key of the keyboard */
async function hold(d: Device, code: string, ms: number): Promise<void> {
  await (await d.frame()).locator('body').focus();
  await d.page.keyboard.down(code);
  await d.page.waitForTimeout(ms);
  await d.page.keyboard.up(code);
}
/** A thumb that lands, is pushed by so much and stays for a while */
async function thumb(d: Device, from: [number, number], by: [number, number], ms: number): Promise<void> {
  const cdp = await d.context.newCDPSession(d.page), at = (x: number, y: number) => [{ id: 1, x, y }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(...from) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(from[0] + by[0], from[1] + by[1]) });
  await d.page.waitForTimeout(ms);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

/** Drives a controller towards the others and shoots them, by what the host says */
async function hunt(d: Device, until: () => Promise<boolean>): Promise<void> {
  const frame = await d.frame();
  const stick = (walk: [number, number], look: [number, number], fire: boolean, mine = false) => frame.evaluate(([walk, look, fire, mine]) => {
    const pad = (window as never as { pad: { axes: number[]; buttons: { pressed: boolean; value: number }[] } }).pad;
    pad.axes.splice(0, 4, ...(walk as number[]), ...(look as number[]));
    pad.buttons[7] = { pressed: !!fire, value: fire ? 1 : 0 };
    pad.buttons[6] = { pressed: !!mine, value: mine ? 1 : 0 };
  }, [walk, look, fire, mine] as const);
  // A door of cubes is opened with a mine: lay it, drive back, wait until it has gone off
  let shot = 0, laid = 0, back: [number, number] = [0, 0];
  while (!(await until())) {
    await d.page.waitForTimeout(60);
    const v = await d.view(), me = await tankOf(d, d.who), slow = v?.slow, now = v?.now;
    if (!me || !slow || !now || slow.phase !== 'play') { await stick([0, 0], [0, 0], false); continue; }
    const grid = Array.from(slow.grid, Number), enemies = now.tanks.filter((t) => (slow.battle ? t[1] !== me[1] : t[1] >= 0));
    if (!enemies.length) continue;
    const near = enemies.sort((a, b) => way(a, me) - way(b, me))[0]!;
    const angle = Math.atan2(near[3] - me[3], near[2] - me[2]), far = way(near, me);
    let clear = true;
    for (let s = 0.4; s < far && clear; s += 0.1) for (const off of [-0.12, 0.12]) {
      if (stopsShell(grid, me[2] + Math.cos(angle) * s - Math.sin(angle) * off, me[3] + Math.sin(angle) * s + Math.cos(angle) * off)) clear = false;
    }
    let walk: [number, number] = [0, 0];
    if (!clear) {
      const open = flow(grid, [{ x: near[2], y: near[3] }]), shut = open[Math.floor(me[3]) * COLS + Math.floor(me[2])]! < 0;
      const steps = shut ? flow(grid.map((c) => (c === SUGAR ? EMPTY : c)), [{ x: near[2], y: near[3] }]) : open, col = Math.floor(me[2]), row = Math.floor(me[3]);
      const next = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => ({ x: col + dx!, y: row + dy! }))
        .map((c) => ({ ...c, steps: steps[c.y * COLS + c.x] ?? -1 })).filter((c) => c.steps >= 0).sort((a, b) => a.steps - b.steps)[0];
      if (next) {
        const dx = next.x + 0.5 - me[2], dy = next.y + 0.5 - me[3], long = Math.hypot(dx, dy) || 1;
        walk = [dx / long, dy / long];
        const since = Date.now() - laid;
        if (since < MINE.fuse * 1000 + 800) walk = since < 1300 ? back : [0, 0];
        else if (shut && grid[next.y * COLS + next.x] === SUGAR) {
          laid = Date.now();
          back = [col - next.x, row - next.y];
          await stick(back, [Math.cos(angle), Math.sin(angle)], false, true);
          continue;
        }
      }
    }
    // A press for one turn of this loop is one shot, and the next one waits for the loader
    const fire = clear && Math.abs(Math.atan2(Math.sin(angle - me[5]), Math.cos(angle - me[5]))) < 0.08 && Date.now() - shot > 450;
    if (fire) shot = Date.now();
    await stick(walk, [Math.cos(angle), Math.sin(angle)], fire);
  }
  await stick([0, 0], [0, 0], false);
}

// ---- tests

test('two devices reach the menu, only the leader starts, and each drives their own tank', async ({ browser }) => {
  const { all } = await visitOf(browser, [ADA, BRUNO]), [ada, bruno] = all as [Device, Device];
  await expect(ada.button('campaign')).toBeVisible();
  await expect(bruno.game().getByText(/Ada chooses/)).toBeVisible();
  await expect(bruno.button('campaign')).toHaveCount(0);
  await ada.button('campaign').click();
  await expect(bruno.button('start')).toContainText('Waiting for Ada and Bruno');
  await expect(bruno.button('start')).toBeDisabled();
  expect((await bruno.room())!.stage).toBe('setup');
  // Which way to have the shield is up to her, and he is told before it begins
  await expect(bruno.button('shield')).toBeDisabled();
  for (const name of ['Like a tank', 'Front and back']) {
    await ada.button('shield').click();
    for (const d of all) await expect(d.button('shield')).toContainText(name);
  }
  await ada.button('start').click();
  await expect(bruno.game().locator('.box.card')).toContainText('Front and back');
  for (const d of all) await playing(d);
  expect(await Promise.all(all.map(async (d) => (await d.slow())!.shield))).toEqual(['both', 'both']);
  for (const d of all) for (const who of [ADA, BRUNO]) await expect.poll(async () => !!(await tankOf(d, who)), { message: `${NAMES[d.who]} sees the tank of ${NAMES[who]}` }).toBe(true);

  // Ada with the keyboard, seen on the phone
  let before = (await tankOf(bruno, ADA))!;
  await hold(ada, 'KeyS', 500);
  await expect.poll(async () => way((await tankOf(bruno, ADA))!, before)).toBeGreaterThan(0.25);
  // Bruno with the left thumb, seen on the computer
  await expect(bruno.game().locator('body')).toHaveClass(/\btouch\b/);
  before = (await tankOf(ada, BRUNO))!;
  await thumb(bruno, [150, 250], [0, -60], 600);
  await expect.poll(async () => way((await tankOf(ada, BRUNO))!, before)).toBeGreaterThan(0.25);
  // The fire button under the right thumb
  const fire = (await bruno.game().locator('#thumbs .fire').boundingBox())!;
  const mag = async () => (await tankOf(ada, BRUNO))![7]!;
  const full = await mag();
  await bruno.page.touchscreen.tap(fire.x + fire.width / 2, fire.y + fire.height / 2);
  await expect.poll(mag, { intervals: [30] }).toBeLessThan(full);
  await ada.page.keyboard.press('Space');
  await expect.poll(async () => (await tankOf(bruno, ADA))?.[7] ?? full, { intervals: [30] }).toBeLessThan(full);

  // Held upright the controls are still there and drive
  await bruno.page.setViewportSize(UPRIGHT);
  await expect(bruno.game().locator('#thumbs .fire')).toBeVisible();
  const box = (await bruno.game().locator('#thumbs .fire').boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(UPRIGHT.width + 1);
  expect(box.y + box.height).toBeLessThanOrEqual(UPRIGHT.height + 1);
});

test('three play three missions: kills are counted, everybody chooses an improvement, and the next one begins', async ({ browser }) => {
  test.setTimeout(600_000);
  const { all } = await visitOf(browser, [ADA, BRUNO, CLEO]), [ada, , cleo] = all as [Device, Device, Device];
  await begin(all, 'campaign', true);
  for (const d of all) await expect.poll(async () => (await d.now())?.tanks.filter((t) => t[1] < 0).length).toBe(3);
  const foes = (await cleo.slow())!.foes;
  await hunt(cleo, async () => ((await cleo.slow())?.mission ?? 1) > 1);
  const mine = async () => (await ada.room())!.owners.indexOf('p3');
  // Counted for whoever shot, on every device and in the line at the top
  for (const d of all) await expect.poll(async () => (await d.slow())!.kills!.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(Math.min(1, foes));
  expect((await ada.slow())!.kills![await mine()]).toBeGreaterThan(0);

  // Something to choose comes after the third mission
  await hunt(cleo, async () => (await cleo.slow())?.phase === 'pick');
  for (const d of all) await expect(d.game().getByRole('heading', { name: 'Choose an improvement' })).toBeVisible({ timeout: 30_000 });
  for (const d of all) {
    const own = (await d.room())!.owners.indexOf(`p${d.who + 1}`), other = (own + 1) % 3;
    // Online only the own card is shown
    await expect(d.button(`offer${other}-0`)).toHaveCount(0);
    await d.page.waitForTimeout(600);
    while ((await d.slow())?.pick && (await d.slow())!.pick!.left[own]! > 0) {
      await d.button(`offer${own}-0`).click();
      await d.page.waitForTimeout(700);
    }
  }
  for (const d of all) await expect.poll(async () => (await d.slow())?.mission, { timeout: 30_000 }).toBe(4);
  for (const d of all) await playing(d);
});

test('two people at one device and one elsewhere, each with a tank of their own', async ({ browser }) => {
  const id = `visit-shared-${Date.now()}-0123456789abcdef`, members = [ADA, CLEO, BRUNO];
  const ada = await device(browser, ADA, members, id, [CLEO]), bruno = await device(browser, BRUNO, members, id);
  await expect.poll(async () => (await ada.room())?.people.filter((p) => p.here).length).toBe(3);
  await begin([ada, bruno], 'campaign', true);
  for (const who of members) await expect.poll(async () => !!(await tankOf(bruno, who))).toBe(true);
  // The keyboard moves Ada's tank, the stick of the controller Cleo's
  const first = (await tankOf(bruno, ADA))!, second = (await tankOf(bruno, CLEO))!;
  await hold(ada, 'KeyS', 500);
  await expect.poll(async () => way((await tankOf(bruno, ADA))!, first)).toBeGreaterThan(0.25);
  await (await ada.frame()).evaluate(() => { (window as never as { pad: { axes: number[] } }).pad.axes[1] = -1; });
  await expect.poll(async () => way((await tankOf(bruno, CLEO))!, second)).toBeGreaterThan(0.25);
});

test('a battle in two teams is played until a round is won', async ({ browser }) => {
  test.setTimeout(240_000);
  const { all } = await visitOf(browser, [ADA, CLEO]), [ada, cleo] = all as [Device, Device];
  await begin(all, 'battle');
  expect(new Set((await ada.slow())!.crew!.map((c) => c.team)).size).toBe(2);
  const wins = async (d: Device) => (await d.slow())?.battle?.teams.reduce((n, t) => n + t.wins, 0) ?? 0;
  await hunt(cleo, async () => (await wins(cleo)) > 0);
  await expect.poll(() => wins(ada)).toBeGreaterThan(0);
  expect((await ada.slow())!.battle!.teams.map((t) => [t.team, t.wins])).toEqual((await cleo.slow())!.battle!.teams.map((t) => [t.team, t.wins]));
});

test('a reload comes back to the same seat, and after somebody has left the game goes on', async ({ browser }) => {
  const { all } = await visitOf(browser, [ADA, BRUNO]), [ada, bruno] = all as [Device, Device];
  await begin(all, 'campaign', true);
  const owners = (await ada.room())!.owners.slice();
  await (await bruno.frame()).evaluate(() => location.reload());
  await expect.poll(() => bruno.said('ready')).toBe(2);
  await playing(bruno);
  expect((await bruno.room())!.owners).toEqual(owners);
  await expect.poll(async () => !!(await tankOf(ada, BRUNO))).toBe(true);
  const before = (await tankOf(ada, BRUNO))!;
  await thumb(bruno, [150, 250], [0, -60], 600);
  await expect.poll(async () => way((await tankOf(ada, BRUNO))!, before)).toBeGreaterThan(0.25);

  // Bruno goes back to the lobby: the phone says so, and the lobby tells the others
  await bruno.game().locator('#thumbs .pause').tap();
  await bruno.button('lobby').tap();
  await expect.poll(() => bruno.said('leave')).toBe(1);
  await bruno.page.evaluate(() => (window as never as { lobby: { close(): void } }).lobby.close());
  await ada.group([ADA]);
  await expect(ada.game().getByText(/Bruno has left/)).toBeVisible();
  await expect.poll(async () => (await ada.now())?.tanks.filter((t) => t[1] < 0).length, { timeout: 30_000 }).toBe(1);
  const alone = (await tankOf(ada, ADA))!;
  await hold(ada, 'KeyS', 500);
  await expect.poll(async () => way((await tankOf(ada, ADA))!, alone)).toBeGreaterThan(0.25);
});

test('a line that breaks is said, and comes back by itself', async ({ browser }) => {
  const { all } = await visitOf(browser, [ADA, BRUNO]), [ada, bruno] = all as [Device, Device];
  await begin(all, 'campaign', true);
  // Two devices with a line of their own do not need the server: only without it is anything gone
  await ada.page.keyboard.press('Escape');
  await ada.button('direct').click();
  await expect(ada.button('direct')).toHaveText(/Local host: off/);
  await ada.page.keyboard.press('Escape');
  for (const d of all) await playing(d);
  for (const d of all) await expect.poll(async () => (await d.view())?.computes, { timeout: 15_000 }).toBe('server');
  web.cut();
  // Said for some seconds, then it is something else: on all devices at the same time
  await Promise.all(all.map((d) => expect(d.game().getByText(/The connection is gone/)).toBeVisible()));
  web.mend();
  for (const d of all) await expect(d.game().getByText(/The connection is gone/)).toBeHidden({ timeout: 20_000 });
  for (const d of all) await playing(d);
  const before = (await tankOf(bruno, ADA))!;
  await hold(ada, 'KeyS', 500);
  await expect.poll(async () => way((await tankOf(bruno, ADA))!, before)).toBeGreaterThan(0.25);
});

test('without a server the page says so and has a way back to the lobby', async ({ browser }) => {
  web.cut();
  const d = await device(browser, BRUNO, [ADA, BRUNO], `visit-no-server-${Date.now()}-0123456789`);
  await expect(d.game().getByText(/cannot be reached/)).toBeVisible({ timeout: 20_000 });
  await d.button('lobby').tap();
  await expect.poll(() => d.said('leave')).toBe(1);
});

test('local host toggle in the pause menu switches hosting off and back on', async ({ browser }) => {
  const { all } = await visitOf(browser, [ADA, BRUNO]), [ada, bruno] = all as [Device, Device];
  await begin(all, 'campaign', true);
  await ada.page.keyboard.press('Escape');
  await expect(ada.button('direct')).toHaveText(/Local host: on/);
  await ada.button('direct').click();
  await expect(ada.button('direct')).toHaveText(/Local host: off/);
  await expect.poll(async () => [(await ada.view())?.computes, (await bruno.view())?.computes]).toEqual(['server', 'server']);
  await ada.button('direct').click();
  await expect(ada.button('direct')).toHaveText(/Local host: on/);
});
