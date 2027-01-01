/**
 * Ricotin as a page of the Couchgames platform, in the frame of a pretended lobby on another origin (lobby.html).
 * Looks only at what the page shows, what it sends, and the run that it keeps in its storage.
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import { expect, test as base, type Frame, type Page } from '@playwright/test';
import type { Run } from '../../core/run';
import { checkDescription, fromGame, problemsOfResult, type Group, type Person, type Seat } from '../../sdk/contract';

const PORT = Number(process.env.E2E_PORT) || 5330;
const GAME = `http://localhost:${PORT}/`, LOBBY = `http://localhost:${PORT + 10}/?bare`, FOREIGN = `http://127.0.0.2:${PORT + 10}/?bare`;
const NAMES = ['Ada', 'Bruno', 'Cleo', 'Dora'], COLORS = ['#2463d6', '#d62f45', '#16834a', '#8a3fd1'];
const WAY_BACK = /lobby/i, NEW_RUN = /^(New run|Neuer Lauf)$/, CAMPAIGN = /^(Campaign|Kampagne)/, START_GAME = /^(Start|Los|Waiting|Wartet)/, GO_ON = /^(Go on|Weiter)/, PAUSE = /^Pause$/;
const JOIN = /take a seat|mitzuspielen/i, FULLSCREEN = /full ?screen|Vollbild/i;
const A = 0, B = 1, RT = 7, START = 9, UP = 12, DOWN = 13, LEFT = 14, RIGHT = 15;

/** Every test fails on an error in a page, and on a request to anybody but the game and the lobby */
const test = base.extend<{ clean: void }>({
  clean: [async ({ context }, use) => {
    const wrong: string[] = [];
    const own = new Set([GAME, LOBBY, FOREIGN].map((u) => new URL(u).host));
    context.on('page', (page) => {
      page.on('pageerror', (e) => wrong.push(String(e)));
      page.on('console', (m) => { if (m.type() === 'error') wrong.push(m.text()); });
    });
    context.on('request', (r) => {
      const url = new URL(r.url());
      // Built games are served from a port of their own that the test opens itself
      if (url.protocol.startsWith('http') && !own.has(url.host) && !url.pathname.startsWith('/deep/')) wrong.push(`request to ${url.href}`);
    });
    await use();
    expect(wrong).toEqual([]);
  }, { auto: true }],
});

type Kind = 'keyboard' | 'phone' | 'pad0' | 'pad1';
interface Member { who: number; input: Kind; here?: boolean }
const SEATS: Record<Kind, Pick<Seat, 'input'> & { pad?: number | null }> = {
  keyboard: { input: 'keyboard' }, phone: { input: 'controller', pad: null }, pad0: { input: 'controller', pad: 0 }, pad1: { input: 'controller', pad: 1 },
};
const person = ({ who, here = true }: Member): Person => ({ id: `p${who + 1}`, name: NAMES[who]!, color: COLORS[who]!, figure: 'cat', picture: 'data:image/svg+xml,%3Csvg/%3E', here });
const seat = ({ who, input }: Member): Seat => ({ person: `p${who + 1}`, key: `key-of-${who}-0123456789`, ...SEATS[input] });
const group = (revision: number, members: Member[]): Group => ({ revision, host: `p${members[0]!.who + 1}`, people: members.map(person) });
const ADA: Member = { who: 0, input: 'keyboard' }, BRUNO: Member = { who: 1, input: 'phone' };

interface Message { t: string; couchgames?: number; match?: string }
interface Pretended {
  said: Message[];
  open(url: string, first: object): void;
  close(): void;
  reopen(): void;
  group(group: Group, seats: Seat[]): void;
  pause(on: boolean): void;
  pad(person: string, buttons: number[], axes: number[]): void;
  ping(): void;
}
type Lobbied = Window & { lobby: Pretended };

interface Visit {
  id: string;
  game: () => ReturnType<Page['frameLocator']>;
  frame: () => Promise<Frame>;
  said: (t?: string) => Promise<Message[]>;
  group: (members: Member[]) => Promise<void>;
}
let visits = 0;
async function enter(page: Page, members: Member[], { url = `${GAME}?blind&seed=1`, language = 'en', lobby = LOBBY, ready = true } = {}): Promise<Visit> {
  await page.goto(lobby);
  const id = `visit-${Date.now()}-${++visits}-0123456789`;
  let revision = 1;
  const first = { visit: id, group: group(revision, members), seats: members.map(seat), language, shared: language };
  await page.evaluate(([url, first]) => (window as unknown as Lobbied).lobby.open(url as string, first as object), [url, first] as const);
  const said = (t?: string) => page.evaluate((t) => (window as unknown as Lobbied).lobby.said.filter((m) => !t || m.t === t), t);
  if (ready) await expect.poll(async () => (await said('ready')).length).toBe(1);
  return {
    id, said,
    game: () => page.frameLocator('iframe'),
    frame: async () => (await (await page.locator('iframe').elementHandle())!.contentFrame())!,
    group: (next) => page.evaluate(([g, s]) => (window as unknown as Lobbied).lobby.group(g as Group, s as Seat[]), [group(++revision, next), next.map(seat)] as const),
  };
}

// ---- the run that the game keeps

interface Saved { run: Run; open?: boolean }
const OWN_RUN = 'ricotin.run';
/** Whatever the game calls the place of the run of a visit: the one stored run that is not the one of its own page */
const stored = async (v: Visit): Promise<{ key: string; saved: Saved } | null> => (await v.frame()).evaluate((own) => {
  const found = Object.keys(localStorage).filter((key) => key !== own && !key.includes('backup')).flatMap((key) => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? 'null') as { run?: { world?: unknown } } | null;
      return saved?.run?.world ? [{ key, saved: saved as never }] : [];
    } catch { return []; }
  });
  return found[0] ?? null;
}, OWN_RUN);
const run = async (v: Visit): Promise<Run> => {
  const found = await stored(v);
  expect(found, 'a run of the visit in the storage, apart from ricotin.run').not.toBeNull();
  return found!.saved.run;
};
const phase = async (v: Visit) => (await stored(v))?.saved.run.phase;
const playing = (v: Visit) => expect.poll(() => phase(v), { timeout: 30_000 }).toBe('play');
const mine = async (v: Visit) => (await run(v)).world.tanks.filter((t) => t.seat >= 0);
const shells = async (v: Visit, at: number) => (await run(v)).world.shells.filter((s) => s.owner === 100 + at).length;
/** Which of the players' tanks has moved since then */
async function moved(v: Visit, before: Awaited<ReturnType<typeof mine>>): Promise<number[]> {
  const now = await mine(v);
  return now.filter((t) => { const was = before.find((w) => w.seat === t.seat)!; return Math.hypot(t.x - was.x, t.y - was.y) > 0.25; }).map((t) => t.seat);
}
/** Changes the kept run and opens the frame again. Only while the game is paused: then it does not write over it. */
async function rewrite(page: Page, v: Visit, change: Partial<Run>): Promise<void> {
  const found = (await stored(v))!;
  await (await v.frame()).evaluate(([key, value]) => localStorage.setItem(key!, value!), [found.key, JSON.stringify({ ...found.saved, run: { ...found.saved.run, ...change } })]);
  const ready = (await v.said('ready')).length;
  await page.evaluate(() => (window as unknown as Lobbied).lobby.reopen());
  await expect.poll(async () => (await v.said('ready')).length).toBe(ready + 1);
}

async function begin(v: Visit): Promise<void> {
  await v.game().getByRole('button', { name: CAMPAIGN }).click();
  await v.game().getByRole('button', { name: START_GAME }).click();
  await playing(v);
}
async function pauseMenu(page: Page, v: Visit): Promise<void> {
  await (await v.frame()).locator('body').press('Escape');
  await expect(v.game().getByRole('heading', { name: PAUSE })).toBeVisible();
  await page.waitForTimeout(650);
}
async function goOn(v: Visit): Promise<void> {
  await v.game().getByRole('button', { name: GO_ON }).click();
  await playing(v);
}

// ---- devices

/** A phone that is a controller: what it holds at this moment goes to the game as a whole */
function phone(page: Page, who = 1) {
  const buttons = Array<number>(17).fill(0), axes = [0, 0, 0, 0];
  const send = () => page.evaluate(([p, b, a]) => (window as unknown as Lobbied).lobby.pad(p as string, b as number[], a as number[]), [`p${who + 1}`, buttons, axes] as const);
  return {
    async stick(first: 0 | 2, x: number, y: number) { axes[first] = x; axes[first + 1] = y; await send(); },
    async press(b: number, ms = 90) {
      buttons[b] = 1;
      await send();
      await page.waitForTimeout(ms);
      buttons[b] = 0;
      await send();
      await page.waitForTimeout(90);
    },
    /** Down and up before the game has drawn another picture */
    async flick(b: number) {
      await page.evaluate(([p, b]) => {
        const l = (window as unknown as Lobbied).lobby, down = Array<number>(17).fill(0);
        down[b as number] = 1;
        l.pad(p as string, down, [0, 0, 0, 0]);
        l.pad(p as string, Array<number>(17).fill(0), [0, 0, 0, 0]);
      }, [`p${who + 1}`, b] as const);
    },
  };
}
/** Real controllers that the test holds in its hands, in every frame */
async function controllers(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const pads = [0, 1].map((index) => ({ id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)', mapping: 'standard', index, connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }));
    Object.assign(window, {
      stick: (i: number, a: number, v: number) => { pads[i]!.axes[a] = v; },
      button: (i: number, b: number, down: boolean) => { pads[i]!.buttons[b] = { pressed: down, value: Number(down) }; },
    });
    navigator.getGamepads = () => pads.slice() as unknown as Gamepad[];
  });
}
const padStick = async (v: Visit, pad: number, axis: number, value: number) =>
  (await v.frame()).evaluate(([i, a, value]) => (window as unknown as { stick(i: number, a: number, v: number): void }).stick(i!, a!, value!), [pad, axis, value]);
async function padPress(page: Page, v: Visit, pad: number, button: number): Promise<void> {
  for (const down of [true, false]) {
    await (await v.frame()).evaluate(([i, b, d]) => (window as unknown as { button(i: number, b: number, down: boolean): void }).button(i as number, b as number, d as boolean), [pad, button, down] as const);
    await page.waitForTimeout(200);
  }
}
async function holdKey(page: Page, v: Visit, code: string, ms = 500): Promise<void> {
  await (await v.frame()).locator('body').focus();
  await page.keyboard.down(code);
  await page.waitForTimeout(ms);
  await page.keyboard.up(code);
}

// ---- tests

test('says hello and ready, answers a ping, and everybody is there with nobody asked to join', async ({ page }) => {
  const v = await enter(page, [ADA, BRUNO, { who: 2, input: 'phone' }]);
  await page.evaluate(() => (window as unknown as Lobbied).lobby.ping());
  await expect.poll(async () => (await v.said('pong')).length).toBe(1);
  const said = await v.said();
  expect(said[0]!.t).toBe('hello');
  for (const m of said) expect(fromGame(m), JSON.stringify(m)).not.toBeNull();
  for (const name of NAMES.slice(0, 3)) await expect(v.game().getByText(name).first()).toBeVisible();
  await expect(v.game().getByText(NAMES[3]!)).toHaveCount(0);
  await expect(v.game().getByText(JOIN)).toHaveCount(0);
  await expect(v.game().getByRole('button', { name: CAMPAIGN })).toBeVisible();
});

test('keyboard drives and shoots', async ({ page }) => {
  const v = await enter(page, [ADA]);
  await begin(v);
  const before = await mine(v);
  await holdKey(page, v, 'KeyS');
  await expect.poll(() => moved(v, before)).toEqual([0]);
  await page.keyboard.press('Space');
  await expect.poll(() => shells(v, 0), { intervals: [50] }).toBeGreaterThan(0);
});

test('a phone works the menu alone, drives, aims and shoots, also with a very short press', async ({ page }) => {
  const v = await enter(page, [{ who: 0, input: 'phone' }]), hand = phone(page, 0);
  await page.waitForTimeout(700);
  // A opens the page for setting up, Start begins if it is held
  await hand.flick(A);
  await expect(v.game().getByRole('heading', { name: 'Campaign' })).toBeVisible();
  await page.waitForTimeout(700);
  await hand.press(START, 1500);
  await playing(v);
  const before = await mine(v);
  await hand.stick(0, 0, 1);
  await expect.poll(() => moved(v, before)).toEqual([0]);
  await hand.stick(0, 0, 0);
  await hand.stick(2, -1, 0);
  await expect.poll(async () => Math.cos((await mine(v))[0]!.horn)).toBeLessThan(-0.95);
  await hand.flick(RT);
  await expect.poll(() => shells(v, 0), { intervals: [50] }).toBeGreaterThan(0);
  await hand.stick(2, 0, 0);

  await hand.press(START);
  await expect(v.game().getByRole('heading', { name: PAUSE })).toBeVisible();
  const selected = v.game().locator('button.cur');
  await expect(selected).toHaveText(GO_ON);
  await hand.press(DOWN);
  await expect(selected).not.toHaveText(GO_ON);
  await page.waitForTimeout(650);
  await hand.press(B);
  await expect(v.game().getByRole('heading', { name: PAUSE })).toBeHidden();
  await hand.press(START);
  await page.waitForTimeout(650);
  // The way back to the lobby, wherever it is in this menu
  for (const way of [DOWN, DOWN, DOWN, DOWN, DOWN, DOWN, RIGHT, UP, LEFT, UP, UP, UP, UP, UP]) {
    if (WAY_BACK.test((await selected.textContent()) ?? '')) break;
    await hand.press(way);
  }
  await expect(selected).toHaveText(WAY_BACK);
  expect(await v.said('leave')).toHaveLength(0);
  await hand.press(A);
  await expect.poll(async () => (await v.said('leave')).length).toBe(1);
});

test('keyboard, controller and phone each steer a tank of their own', async ({ page }) => {
  await controllers(page);
  const v = await enter(page, [ADA, BRUNO, { who: 2, input: 'pad0' }]), hand = phone(page);
  await begin(v);
  expect(await mine(v)).toHaveLength(3);
  const drive: Record<string, [start: () => Promise<void>, stop: () => Promise<void>]> = {
    keyboard: [async () => { await (await v.frame()).locator('body').focus(); await page.keyboard.down('KeyW'); }, () => page.keyboard.up('KeyW')],
    phone: [() => hand.stick(0, 0, -1), () => hand.stick(0, 0, 0)],
    controller: [() => padStick(v, 0, 1, -1), () => padStick(v, 0, 1, 0)],
  };
  const steered: number[] = [];
  for (const [name, [start, stop]] of Object.entries(drive)) {
    // Standing tanks may bump into each other, so only the one that went furthest counts
    const before = await mine(v);
    await start();
    await page.waitForTimeout(500);
    await stop();
    await page.waitForTimeout(400);
    const ways = (await mine(v)).map((t) => ({ seat: t.seat, way: Math.hypot(t.x - before.find((w) => w.seat === t.seat)!.x, t.y - before.find((w) => w.seat === t.seat)!.y) }));
    const far = ways.sort((a, b) => b.way - a.way)[0]!;
    expect(far.way, name).toBeGreaterThan(0.25);
    steered.push(far.seat);
  }
  expect(new Set(steered).size).toBe(3);
});

test('the controller of somebody who sits out in the lobby does nothing', async ({ page }) => {
  await controllers(page);
  // Nobody of the group has the second controller
  const v = await enter(page, [{ who: 0, input: 'pad0' }, BRUNO]), pause = v.game().getByRole('heading', { name: PAUSE });
  await v.game().getByRole('button', { name: CAMPAIGN }).click();
  await expect(v.game().getByRole('button', { name: START_GAME })).toBeVisible();
  await page.waitForTimeout(650);
  await padPress(page, v, 1, START);
  await expect(v.game().getByRole('button', { name: START_GAME })).toBeVisible();
  await v.game().getByRole('button', { name: START_GAME }).click();
  await playing(v);
  await padPress(page, v, 1, START);
  await expect(pause).toBeHidden();
  await padPress(page, v, 0, START);
  await expect(pause).toBeVisible();
  await page.waitForTimeout(650);
  for (const button of [A, B, START]) await padPress(page, v, 1, button);
  await expect(pause).toBeVisible();
  await padPress(page, v, 0, START);
  await expect(pause).toBeHidden();
});

test('somebody changes input, sleeps, comes back and leaves', async ({ page }) => {
  const v = await enter(page, [ADA, BRUNO]), hand = phone(page);
  await begin(v);
  let before = await mine(v);
  await hand.stick(0, 0, 1);
  await expect.poll(() => moved(v, before)).toHaveLength(1);
  const bruno = (await moved(v, before))[0]!;
  // Asleep with the stick held: what was last held must not go on for ever
  await v.group([ADA, { ...BRUNO, here: false }]);
  await page.waitForTimeout(600);
  before = await mine(v);
  await page.waitForTimeout(600);
  expect(await moved(v, before), 'the tank of a sleeping phone stands still').not.toContain(bruno);
  await hand.stick(0, 0, 0);
  await v.group([ADA, BRUNO]);
  // The game may have paused for them
  if (await v.game().getByRole('heading', { name: PAUSE }).isVisible()) await goOn(v);
  await playing(v);
  before = await mine(v);
  await hand.stick(0, 0, -1);
  await expect.poll(() => moved(v, before)).toContain(bruno);
  await hand.stick(0, 0, 0);

  // Ada takes a phone instead of the keyboard and keeps their tank
  await v.group([{ ...ADA, input: 'phone' }, BRUNO]);
  if (await v.game().getByRole('heading', { name: PAUSE }).isVisible()) await goOn(v);
  await page.waitForTimeout(400);
  before = await mine(v);
  await phone(page, 0).stick(0, 0, 1);
  await expect.poll(() => moved(v, before)).toContain(1 - bruno);
  await phone(page, 0).stick(0, 0, 0);

  await v.group([{ ...ADA, input: 'phone' }]);
  if (await v.game().getByRole('heading', { name: PAUSE }).isVisible()) await goOn(v);
  await expect.poll(async () => (await mine(v)).filter((t) => t.alive).map((t) => t.seat)).toEqual([1 - bruno]);
  await expect(v.game().getByText(NAMES[1]!)).toHaveCount(0);
});

test('somebody who joins late is told, and plays from the next mission on', async ({ page }) => {
  const v = await enter(page, [ADA]), hand = phone(page);
  await begin(v);
  await v.group([ADA, BRUNO]);
  await expect(v.game().getByText(NAMES[1]!).first()).toBeVisible();
  if (!(await v.game().getByRole('heading', { name: PAUSE }).isVisible())) await pauseMenu(page, v);
  // The last enemy is gone: the next mission comes
  const now = await run(v);
  await rewrite(page, v, { world: { ...now.world, tanks: now.world.tanks.map((t) => ({ ...t, alive: t.seat >= 0 })), shells: [] } });
  await goOn(v);
  await expect.poll(async () => (await run(v)).mission, { timeout: 30_000 }).toBe(2);
  await playing(v);
  expect((await mine(v)).filter((t) => t.alive)).toHaveLength(2);
  const before = await mine(v);
  await hand.stick(0, 0, -1);
  await expect.poll(() => moved(v, before)).toHaveLength(1);
});

test('the pause of the lobby holds the game', async ({ page }) => {
  const v = await enter(page, [ADA]);
  await begin(v);
  await page.evaluate(() => (window as unknown as Lobbied).lobby.pause(true));
  await page.waitForTimeout(500);
  const held = (await run(v)).t;
  await page.waitForTimeout(900);
  expect((await run(v)).t).toBe(held);
  await page.evaluate(() => (window as unknown as Lobbied).lobby.pause(false));
  // A game may go on by itself or wait in its pause menu
  await page.waitForTimeout(600);
  if (await v.game().getByRole('button', { name: GO_ON }).isVisible()) await goOn(v);
  await expect.poll(async () => (await run(v)).t).not.toBe(held);
});

test('a reload of the frame, and closing and opening it again, go on with the same run', async ({ page }) => {
  const v = await enter(page, [ADA, BRUNO]);
  await begin(v);
  await pauseMenu(page, v);
  const held = JSON.stringify(await run(v));
  await (await v.frame()).evaluate(() => location.reload());
  await expect.poll(async () => (await v.said('ready')).length).toBe(2);
  expect((await v.said('hello')).length).toBe(2);
  await expect(v.game().getByRole('button', { name: GO_ON })).toBeVisible();
  expect(JSON.stringify(await run(v))).toBe(held);
  await page.evaluate(() => (window as unknown as Lobbied).lobby.close());
  await page.evaluate(() => (window as unknown as Lobbied).lobby.reopen());
  await expect.poll(async () => (await v.said('ready')).length).toBe(3);
  expect(JSON.stringify(await run(v))).toBe(held);
  await page.waitForTimeout(650);
  await goOn(v);
  expect((await run(v)).mission).toBe((JSON.parse(held) as Run).mission);
  await expect.poll(async () => (await run(v)).t).toBeGreaterThan(0);
});

test('a run that was played alone before is untouched by a visit', async ({ page }) => {
  await page.goto(`${GAME}?blind&seed=7`);
  await page.getByRole('button', { name: CAMPAIGN }).click();
  await page.getByRole('button', { name: START_GAME }).click();
  await expect.poll(() => page.evaluate((k) => localStorage.getItem(k), OWN_RUN)).not.toBeNull();
  await page.keyboard.press('Escape');
  // Leaving the page writes the last time
  await page.goto('about:blank');
  await page.goto(`${GAME}?blind`);
  const alone = await page.evaluate((k) => localStorage.getItem(k), OWN_RUN);
  const v = await enter(page, [ADA]);
  // In a visit nothing of the run alone is offered
  await expect(v.game().getByRole('button', { name: /mission/i })).toHaveCount(0);
  await begin(v);
  await holdKey(page, v, 'KeyS');
  await pauseMenu(page, v);
  expect(await (await v.frame()).evaluate((k) => localStorage.getItem(k), OWN_RUN)).toBe(alone);
  await page.goto(`${GAME}?blind`);
  expect(await page.evaluate((k) => localStorage.getItem(k), OWN_RUN)).toBe(alone);
});

test('every run reports its result once, and there is a way back', async ({ page }) => {
  const v = await enter(page, [ADA, BRUNO]);
  await begin(v);
  const matches: string[] = [];
  for (const nth of [1, 2]) {
    await pauseMenu(page, v);
    await expect(v.game().getByRole('button', { name: WAY_BACK })).toBeVisible();
    expect(await v.said('result')).toHaveLength(nth - 1);
    await rewrite(page, v, { phase: 'down', lives: 0, t: 5 });
    await page.waitForTimeout(650);
    await v.game().getByRole('button', { name: GO_ON }).click();
    await expect.poll(async () => (await v.said('result')).length).toBe(nth);
    const result = (await v.said('result'))[nth - 1]!;
    expect(problemsOfResult(result)).toEqual([]);
    expect(result).toMatchObject({ couchgames: 1, together: true });
    matches.push(result.match!);
    await expect(v.game().getByRole('button', { name: WAY_BACK })).toBeVisible();
    await page.waitForTimeout(800);
    expect(await v.said('result')).toHaveLength(nth);
    if (nth === 2) break;
    // The end stays the end after a reload, without a second word about it
    await (await v.frame()).evaluate(() => location.reload());
    await expect.poll(async () => (await v.said('hello')).length).toBeGreaterThan(2);
    await page.waitForTimeout(1500);
    expect(await v.said('result')).toHaveLength(nth);
    await v.game().getByRole('button', { name: NEW_RUN }).click();
    await playing(v);
  }
  expect(new Set(matches).size).toBe(2);
  expect(await v.said('leave')).toHaveLength(0);
  await v.game().getByRole('button', { name: WAY_BACK }).click();
  await expect.poll(async () => (await v.said('leave')).length).toBe(1);
});

test('a battle in a visit: the people are in their teams, bots fill up, and the result names the winners', async ({ page }) => {
  test.slow();
  const v = await enter(page, [ADA, BRUNO]);
  await v.game().getByRole('button', { name: /^Battle/ }).click();
  await v.game().getByRole('button', { name: START_GAME }).click();
  const key = async () => (await v.frame()).evaluate(() => Object.keys(localStorage).find((k) => k.endsWith('.battle') && !k.includes('backup')) ?? null);
  await expect.poll(key).not.toBeNull();
  await pauseMenu(page, v);
  const name = (await key())!;
  // One round short of the end, and the other side is off the table
  await (await v.frame()).evaluate((name) => {
    const saved = JSON.parse(localStorage.getItem(name)!) as { battle: { need: number; round: number; wins: number[]; world: { tanks: { alive: boolean }[] } } };
    saved.battle.wins[0] = saved.battle.need - 1;
    saved.battle.round = saved.battle.need;
    saved.battle.world.tanks[1]!.alive = false;
    localStorage.setItem(name, JSON.stringify(saved));
    addEventListener('pagehide', (e) => e.stopImmediatePropagation(), true);
  }, name);
  await page.evaluate(() => (window as unknown as Lobbied).lobby.reopen());
  await expect.poll(async () => (await v.said('ready')).length).toBe(2);
  await page.waitForTimeout(650);
  await v.game().getByRole('button', { name: GO_ON }).click();
  await expect.poll(async () => (await v.said('result')).length, { timeout: 30_000 }).toBe(1);
  const result = (await v.said('result'))[0]! as Message & { together: boolean; winners: string[]; points: Record<string, number> };
  expect(problemsOfResult(result)).toEqual([]);
  expect(result.together).toBe(false);
  expect(result.winners).toEqual(['p1']);
  expect(result.points.p1).toBeGreaterThan(result.points.p2!);
  await expect(v.game().getByRole('heading', { name: 'Germany wins' })).toBeVisible();
});

test('while a mission runs a small button opens the menu, and a click on it is no shot', async ({ page }) => {
  const v = await enter(page, [ADA]);
  const menu = v.game().getByRole('button', { name: 'Menu' });
  await expect(menu).toBeHidden();
  await begin(v);
  await expect(menu).toBeVisible();
  // No key reaches it: it is not one of the buttons of a menu
  await expect(menu).toHaveAttribute('tabindex', '-1');
  await menu.click();
  await expect(v.game().getByRole('heading', { name: PAUSE })).toBeVisible();
  await expect(menu).toBeHidden();
  await expect(v.game().getByRole('button', { name: WAY_BACK })).toBeVisible();
  expect(await shells(v, 0)).toBe(0);
});

test('in a frame that no lobby answers, the title is there while it waits', async ({ page }) => {
  await page.goto(FOREIGN);
  await page.evaluate((url) => (window as unknown as Lobbied).lobby.open(url, {}), `${GAME}?blind`);
  const game = page.frameLocator('iframe');
  await expect(game.getByText('Waiting for the lobby')).toBeVisible({ timeout: 5000 });
  await expect(game.getByRole('button')).toHaveCount(0);
  // Then it goes on on its own
  await expect(game.getByRole('button', { name: CAMPAIGN })).toBeVisible({ timeout: 15_000 });
});

test('no fullscreen in the frame, neither as a button nor in a text', async ({ page }) => {
  const v = await enter(page, [ADA]);
  await expect(v.game().getByText(FULLSCREEN)).toHaveCount(0);
  await begin(v);
  await pauseMenu(page, v);
  await expect(v.game().getByText(FULLSCREEN)).toHaveCount(0);
  await (await v.frame()).locator('body').press('KeyF');
  await page.waitForTimeout(300);
  expect(await (await v.frame()).evaluate(() => !!document.fullscreenElement)).toBe(false);
});

for (const [language, locale, start] of [['de', 'en-US', /^Kampagne/], ['en', 'de-DE', /^Campaign/]] as const) {
  test.describe(`a browser in ${locale}`, () => {
    test.use({ locale });
    test(`speaks the language of the group (${language})`, async ({ page }) => {
      const v = await enter(page, [ADA], { language });
      await expect(v.game().getByRole('button', { name: start })).toBeVisible();
    });
  });
}

/** What of the page reaches into the corner that belongs to the lobby, at 1280 x 720 */
const inCorner = async (v: Visit): Promise<string[]> => (await v.frame()).evaluate(() =>
  Array.from(document.querySelectorAll('#hud > *, #way, #layer > *, #toast'))
    .filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > innerWidth * 0.75 && r.top < innerHeight * 0.09; })
    .map((e) => `${e.tagName} ${e.textContent}`));

test.describe('at 1280 x 720', () => {
  test.use({ viewport: { width: 1280, height: 720 } });
  test('the corner of the lobby stays free, with four people in four teams with long names', async ({ page }) => {
    const four: Member[] = [ADA, BRUNO, { who: 2, input: 'phone' }, { who: 3, input: 'phone' }];
    const long = NAMES.slice();
    NAMES.splice(0, 4, ...long.map((name) => `${name} Maximiliane`));
    try {
      const v = await enter(page, four, { language: 'de' });
      expect(await inCorner(v)).toEqual([]);
      await v.game().getByRole('button', { name: /^Gefecht/ }).click();
      expect(await inCorner(v)).toEqual([]);
      // Every person in a team of their own
      for (const [seat, times] of [0, 0, 2, 2].entries()) for (let i = 0; i < times; i++) await v.game().locator(`[data-id="team${seat}"]`).click();
      await v.game().getByRole('button', { name: START_GAME }).click();
      await expect(v.game().locator('#hud .team')).toHaveCount(4);
      await expect(v.game().locator('#hud .seat')).toHaveCount(4);
      expect(await inCorner(v)).toEqual([]);
      await page.screenshot({ path: test.info().outputPath('hud.png') });
      await pauseMenu(page, v);
      expect(await inCorner(v)).toEqual([]);
    } finally { NAMES.splice(0, 4, ...long); }
  });
});

test('the sound is tried again without anybody touching the game', async ({ page }) => {
  await page.addInitScript(() => {
    const counted = window as unknown as { resumed: number };
    counted.resumed = 0;
    // A browser that never lets the sound run
    AudioContext.prototype.resume = () => { counted.resumed++; return Promise.resolve(); };
    Object.defineProperty(AudioContext.prototype, 'state', { get: () => 'suspended' });
  });
  const v = await enter(page, [ADA]);
  await expect.poll(async () => (await v.frame()).evaluate(() => (window as unknown as { resumed: number }).resumed), { timeout: 10_000 }).toBeGreaterThanOrEqual(3);
});

test('without a lobby the game runs on its own', async ({ page }) => {
  await page.goto(`${GAME}?blind`);
  await expect(page.getByText(JOIN)).toBeVisible();
  await expect(page.getByRole('button', { name: FULLSCREEN })).toBeVisible();
  await expect(page.getByRole('button', { name: WAY_BACK })).toHaveCount(0);
});

test('in the frame of somebody else the game runs on its own', async ({ page }) => {
  const v = await enter(page, [ADA], { lobby: FOREIGN, ready: false });
  await expect(v.game().getByText(JOIN)).toBeVisible({ timeout: 25_000 });
  await expect(v.game().getByRole('button', { name: WAY_BACK })).toHaveCount(0);
  await expect(v.game().getByText(NAMES[0]!)).toHaveCount(0);
  expect((await v.said()).map((m) => m.t)).toEqual(['hello']);
});

test('the build has the description and the icon next to the page, and works under a sub path', async ({ page }, info) => {
  test.slow();
  const dist = info.outputPath('dist');
  execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', dist, '--emptyOutDir', '--logLevel', 'error'], { stdio: 'inherit' });
  expect(existsSync(join(dist, 'index.html'))).toBe(true);
  const { description, problems } = checkDescription(JSON.parse(await readFile(join(dist, 'couchgame.json'), 'utf8')));
  expect(problems).toEqual([]);
  expect(existsSync(join(dist, description!.icon))).toBe(true);
  expect((await readdir(dist, { recursive: true })).filter((f) => /lobby/i.test(f))).toEqual([]);
  const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };
  const server = createServer((req, res) => {
    const path = new URL(req.url!, 'http://x').pathname;
    const name = path.replace('/deep/ricotin/', '') || 'index.html';
    if (!path.startsWith('/deep/ricotin/') || name.includes('..')) return void res.writeHead(404).end();
    readFile(join(dist, name)).then((data) => res.writeHead(200, { 'content-type': types[extname(name)] ?? 'application/octet-stream' }).end(data), () => res.writeHead(404).end());
  });
  await new Promise<void>((done) => { server.listen(0, 'localhost', done); });
  try {
    const at = `http://localhost:${(server.address() as { port: number }).port}/deep/ricotin/`;
    const v = await enter(page, [ADA], { url: `${at}?blind` });
    await expect(v.game().getByText(NAMES[0]!).first()).toBeVisible();
    const icon = await page.request.get(`${at}icon.svg`);
    expect(icon.headers()['content-type']).toBe('image/svg+xml');
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
