import { expect, test as base, type Page } from '@playwright/test';
import type { Run } from '../../core/run';

interface Saved { run: Run; open: boolean; owners: string[] }

/** Every test fails on an error in the page */
const test = base.extend<{ clean: void }>({
  clean: [async ({ page }, use) => {
    const wrong: string[] = [];
    page.on('pageerror', (e) => wrong.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') wrong.push(m.text()); });
    await use();
    expect(wrong).toEqual([]);
  }, { auto: true }],
});

const saved = (page: Page): Promise<Saved | null> => page.evaluate(() => JSON.parse(localStorage.getItem('ricotin.run') ?? 'null') as Saved | null);
const phase = async (page: Page) => (await saved(page))?.run.phase;
const me = async (page: Page, seat = 0) => (await saved(page))!.run.world.tanks.find((t) => t.seat === seat)!;
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const heading = (page: Page, name: string) => page.getByRole('heading', { name });
const playing = (page: Page) => expect.poll(() => phase(page), { timeout: 8000 }).toBe('play');
/** Puts a run into the storage, as if it had been left there */
async function leave(page: Page, seats: number, change: Partial<Run> = {}, owners: string[] = []): Promise<void> {
  await page.goto('/');
  await page.evaluate(async ({ seats, change, owners }) => {
    const path = '/core/run.ts', core = (await import(path)) as typeof import('../../core/run');
    localStorage.setItem('ricotin.run', JSON.stringify({ version: 1, open: true, owners, run: { ...core.createRun(3, seats), ...change } }));
  }, { seats, change, owners });
  await page.reload();
}

/** Controllers that the test holds in its hands */
async function controllers(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const pads: (null | { index: number; connected: boolean; axes: number[]; buttons: { pressed: boolean }[] })[] = [];
    Object.assign(window, {
      plug: (i: number) => { pads[i] = { index: i, connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false })) }; },
      unplug: (i: number) => { pads[i] = null; },
      button: (i: number, b: number, down: boolean) => { pads[i]!.buttons[b]!.pressed = down; },
      stick: (i: number, a: number, v: number) => { pads[i]!.axes[a] = v; },
    });
    navigator.getGamepads = () => pads.slice() as unknown as Gamepad[];
  });
}
type Hands = Window & { plug(i: number): void; unplug(i: number): void; button(i: number, b: number, down: boolean): void; stick(i: number, a: number, v: number): void };
const plug = (page: Page, i = 0) => page.evaluate((i) => (window as unknown as Hands).plug(i), i);
const unplug = (page: Page, i = 0) => page.evaluate((i) => (window as unknown as Hands).unplug(i), i);
const stick = (page: Page, axis: number, v: number, i = 0) => page.evaluate(([i, a, v]) => (window as unknown as Hands).stick(i!, a!, v!), [i, axis, v]);
async function tap(page: Page, b: number, i = 0): Promise<void> {
  for (const down of [true, false]) {
    await page.evaluate(([i, b, down]) => (window as unknown as Hands).button(i as number, b as number, down as boolean), [i, b, down] as const);
    await page.waitForTimeout(80);
  }
}
const A = 0, B = 1, RT = 7, START = 9, DOWN = 13;
/** A screen that has just come up does not take A at once */
const settle = (page: Page) => page.waitForTimeout(650);

test('start, drive, shoot and pause with keyboard and mouse', async ({ page }) => {
  await page.goto('/?seed=1');
  await button(page, 'New run').click();
  await expect(heading(page, 'Mission 1')).toBeVisible();
  await playing(page);
  expect((await saved(page))!.run.world.shells).toHaveLength(0);
  const before = await me(page);
  await page.keyboard.down('KeyS');
  await page.waitForTimeout(500);
  await page.keyboard.up('KeyS');
  await expect.poll(async () => (await me(page)).y).toBeGreaterThan(before.y + 0.5);
  // The horn follows the pointer while the beetle drives, although the pointer rests
  await page.mouse.move(900, 400);
  await page.waitForTimeout(400);
  const first = (await me(page)).horn;
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(700);
  await page.keyboard.up('KeyW');
  await expect.poll(async () => Math.abs((await me(page)).horn - first)).toBeGreaterThan(0.05);
  await page.mouse.down();
  await page.mouse.up();
  await expect.poll(async () => (await saved(page))!.run.world.shells.length, { intervals: [100] }).toBeGreaterThan(0);
  await page.keyboard.press('Escape');
  await expect(heading(page, 'Pause')).toBeVisible();
  const held = JSON.stringify((await saved(page))!.run);
  await page.waitForTimeout(700);
  expect(JSON.stringify((await saved(page))!.run)).toBe(held);
  await button(page, 'Go on').click();
  await expect(heading(page, 'Pause')).toBeHidden();
});

test('a reload brings the run back as it was, paused', async ({ page }) => {
  await page.goto('/?seed=1');
  await button(page, 'New run').click();
  await playing(page);
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(300);
  await page.reload();
  await expect(heading(page, 'Pause')).toBeVisible();
  const first = JSON.stringify((await saved(page))!.run);
  await page.reload();
  await expect(heading(page, 'Pause')).toBeVisible();
  expect(JSON.stringify((await saved(page))!.run)).toBe(first);
  await button(page, 'Go on').click();
  await expect.poll(async () => (await saved(page))!.run.t).toBeGreaterThan((JSON.parse(first) as Run).t);
});

test('after quitting to the title the run waits there, and is not thrown away by one click', async ({ page }) => {
  await page.goto('/?seed=1');
  await button(page, 'New run').click();
  await playing(page);
  await page.keyboard.press('KeyP');
  await button(page, 'To the title').click();
  await page.reload();
  await expect(button(page, 'Go on with mission 1')).toBeVisible();
  const kept = JSON.stringify((await saved(page))!.run);
  await button(page, 'New run').click();
  await expect(heading(page, 'Start over?')).toBeVisible();
  await button(page, 'Keep it').click();
  expect(JSON.stringify((await saved(page))!.run)).toBe(kept);
  await button(page, 'Go on with mission 1').click();
  await expect(page.locator('.box')).toBeHidden();
});

test('a saved run with more beetles than devices goes on', async ({ page }) => {
  await leave(page, 3);
  await expect(page.getByText('2 beetles have nobody')).toBeVisible();
  await button(page, 'Go on').click();
  await playing(page);
  const run = (await saved(page))!.run;
  expect(run.seats.map((s) => s.active)).toEqual([true, false, false]);
  expect(run.world.tanks.filter((t) => t.seat >= 0 && t.alive)).toHaveLength(1);
  expect(run.lives).toBe(3);
});

test('everything can be done with a controller', async ({ page }) => {
  await controllers(page);
  await page.goto('/?seed=1');
  await plug(page);
  await page.waitForTimeout(100);
  await tap(page, A);
  await expect(page.getByText('1 player')).toBeVisible();
  await settle(page);
  await tap(page, A);
  await playing(page);
  const before = await me(page);
  await stick(page, 1, 1);
  await page.waitForTimeout(400);
  await stick(page, 1, 0);
  await expect.poll(async () => (await me(page)).y).toBeGreaterThan(before.y + 0.4);
  await tap(page, RT);
  await expect.poll(async () => (await saved(page))!.run.world.shells.length, { intervals: [100] }).toBeGreaterThan(0);
  await tap(page, START);
  await expect(heading(page, 'Pause')).toBeVisible();
  await expect(button(page, 'Go on')).toBeFocused();
  await tap(page, DOWN);
  await expect(button(page, /Sound/)).toBeFocused();
  await settle(page);
  await tap(page, A);
  await expect(button(page, 'Sound: off')).toBeFocused();
  await tap(page, B);
  await expect(heading(page, 'Pause')).toBeHidden();
  await tap(page, START);
  await tap(page, DOWN);
  await tap(page, DOWN);
  await settle(page);
  await tap(page, A);
  await expect(button(page, 'Go on with mission 1')).toBeFocused();
  // Start over: ask, keep, ask again, really
  await tap(page, DOWN);
  await settle(page);
  await tap(page, A);
  await expect(button(page, 'Keep it')).toBeFocused();
  await tap(page, DOWN);
  await settle(page);
  await tap(page, A);
  await expect(heading(page, 'Mission 1')).toBeVisible();
});

test('an unplugged controller pauses, and another one takes its beetle', async ({ page }) => {
  await controllers(page);
  await page.goto('/?seed=1');
  await plug(page);
  await page.waitForTimeout(100);
  await tap(page, START);
  await playing(page);
  await unplug(page);
  await expect(page.getByText('A controller is gone.')).toBeVisible();
  await plug(page, 1);
  await page.waitForTimeout(100);
  await tap(page, A, 1);
  await expect(page.getByText('A controller is gone.')).toBeVisible();
  await expect(page.getByText('nobody')).toBeHidden();
  await settle(page);
  await tap(page, A, 1);
  await expect(heading(page, 'Pause')).toBeHidden();
  expect((await saved(page))!.owners).toEqual(['pad1']);
});

test('after a reload every controller gets its own beetle back', async ({ page }) => {
  await controllers(page);
  await leave(page, 2, {}, ['pad0', 'pad1']);
  await plug(page, 1);
  await page.waitForTimeout(100);
  await tap(page, A, 1);
  await plug(page, 0);
  await page.waitForTimeout(100);
  await tap(page, A, 0);
  await expect(page.getByText('nobody')).toBeHidden();
  await tap(page, START);
  await expect(heading(page, 'Pause')).toBeHidden();
  expect((await saved(page))!.owners).toEqual(['pad0', 'pad1']);
});

test('the end can be left with a controller', async ({ page }) => {
  await controllers(page);
  await leave(page, 1, { phase: 'down', lives: 0, t: 2 }, ['pad0']);
  await plug(page);
  await page.waitForTimeout(100);
  await tap(page, A);
  await tap(page, START);
  await expect(heading(page, 'Run over')).toBeVisible();
  await expect(button(page, 'New run')).toBeFocused();
  expect(await saved(page)).toBeNull();
  await settle(page);
  await tap(page, A);
  await expect(heading(page, 'Mission 1')).toBeVisible();
});

for (const [width, height] of [[1024, 640], [2560, 1080]] as const) {
  test(`everything fits ${width} x ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const fits = async () => {
      const box = (await page.locator('.box').boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(box.y + box.height).toBeLessThanOrEqual(height);
      expect(await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight])).toEqual([width, height]);
    };
    await leave(page, 4);
    await expect(heading(page, 'Pause')).toBeVisible();
    await fits();
    await button(page, 'To the title').click();
    await expect(button(page, /Go on with/)).toBeVisible();
    await fits();
  });
}
