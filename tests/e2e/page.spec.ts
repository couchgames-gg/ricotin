import { expect, test as base, type Page } from '@playwright/test';
import type { Run } from '../../core/run';
import { seen } from './pictures';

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
/** Title, the page for setting up, and off */
async function campaign(page: Page): Promise<void> {
  await button(page, /^Campaign/).click();
  await button(page, 'Start').click();
}
/** A slow picture slows the game down, so this waits long in 3D */
const playing = (page: Page, timeout = 30_000) => expect.poll(() => phase(page), { timeout }).toBe('play');
/** For tests that need 3D: without a graphics card it shows about one picture a second. All others play without a picture, see scene/blind.ts. */
const in3D = () => test.setTimeout(360_000);
/** Puts a run into the storage, as if it had been left there */
async function leave(page: Page, seats: number, change: Partial<Run> = {}, owners: string[] = []): Promise<void> {
  await page.goto('/?blind');
  await page.evaluate(async ({ seats, change, owners }) => {
    const path = '/core/run.ts', core = (await import(path)) as typeof import('../../core/run');
    localStorage.setItem('ricotin.run', JSON.stringify({ version: 1, open: true, owners, run: { ...core.createRun(3, seats), ...change } }));
  }, { seats, change, owners });
  await page.reload();
}

const XBOX = 'Xbox 360 Controller (XInput STANDARD GAMEPAD)';
const PLAYSTATION = 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)';
const NINTENDO = 'Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)';
/** Controllers that the test holds in its hands */
async function controllers(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const pads: (null | { id: string; mapping: string; index: number; connected: boolean; axes: number[]; buttons: { pressed: boolean; value: number }[] })[] = [];
    Object.assign(window, {
      plug: (i: number, id: string) => { pads[i] = { id, mapping: 'standard', index: i, connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }; },
      unplug: (i: number) => { pads[i] = null; },
      button: (i: number, b: number, down: boolean) => { pads[i]!.buttons[b]!.pressed = down; },
      stick: (i: number, a: number, v: number) => { pads[i]!.axes[a] = v; },
    });
    navigator.getGamepads = () => pads.slice() as unknown as Gamepad[];
  });
}
type Hands = Window & { plug(i: number, id: string): void; unplug(i: number): void; button(i: number, b: number, down: boolean): void; stick(i: number, a: number, v: number): void };
const plug = (page: Page, i = 0, id = XBOX) => page.evaluate(([i, id]) => (window as unknown as Hands).plug(i as number, id as string), [i, id] as const);
const unplug = (page: Page, i = 0) => page.evaluate((i) => (window as unknown as Hands).unplug(i), i);
const stick = (page: Page, axis: number, v: number, i = 0) => page.evaluate(([i, a, v]) => (window as unknown as Hands).stick(i!, a!, v!), [i, axis, v]);
async function tap(page: Page, b: number, i = 0): Promise<void> {
  await seen(page);
  for (const down of [true, false]) {
    await page.evaluate(([i, b, down]) => (window as unknown as Hands).button(i as number, b as number, down as boolean), [i, b, down] as const);
    await page.waitForTimeout(80);
    await seen(page);
  }
}
/** What begins for everybody is held. Until this is there, because a slow page counts slowly. */
async function hold(page: Page, b: number, there: () => Promise<unknown>, i = 0): Promise<void> {
  const button = (down: boolean) => page.evaluate(([i, b, down]) => (window as unknown as Hands).button(i as number, b as number, down as boolean), [i, b, down] as const);
  await button(true);
  await there();
  await button(false);
  await page.waitForTimeout(80);
}
/** Numbers of the buttons by their place: A is the lower one, B the right one */
const A = 0, B = 1, X = 2, RT = 7, START = 9, UP = 12, DOWN = 13, RIGHT = 15;
/** The button a controller has selected */
const selected = (page: Page, name: string | RegExp) => expect(button(page, name)).toHaveClass(/\bcur\b/);
/** A screen that has just come up does not take A at once, and one that has come by itself only after 0.8 seconds */
const settle = (page: Page) => page.waitForTimeout(950);

test('start, drive, shoot and pause with keyboard and mouse', async ({ page }) => {
  await page.goto('/?blind&seed=1');
  await campaign(page);
  await expect(heading(page, 'Mission 1')).toBeVisible();
  await playing(page);
  expect((await saved(page))!.run.world.shells).toHaveLength(0);
  const before = await me(page);
  await page.keyboard.down('KeyS');
  await expect.poll(async () => (await me(page)).y).toBeGreaterThan(before.y + 0.5);
  await page.keyboard.up('KeyS');
  // The horn follows the pointer while the tank drives, although the pointer rests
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

test('an ordinary press is one shot, holding the left button or Space keeps shooting, holding what closed a menu does not', async ({ page }) => {
  await page.goto('/?blind&seed=1');
  await button(page, /^Campaign/).click();
  // Space presses the button and stays down
  await button(page, 'Start').focus();
  await page.waitForTimeout(700);
  await page.keyboard.down('Space');
  await playing(page);
  const fired = async () => (await saved(page))!.run.world.nextId;
  const shells = async () => (await saved(page))!.run.world.shells.filter((s) => s.owner >= 100).length;
  await page.waitForTimeout(700);
  expect(await shells()).toBe(0);
  await page.keyboard.up('Space');
  // An enemy that holds still, and an aim that does not bring the own shells back
  await page.evaluate(async () => {
    const path = '/core/run.ts', core = (await import(path)) as typeof import('../../core/run');
    const run = core.createRun(3, 1);
    run.phase = 'play';
    for (const t of run.world.tanks) if (t.seat < 0) { t.cool = t.mineIn = 1e9; }
    localStorage.setItem('ricotin.run', JSON.stringify({ version: 1, open: true, owners: ['keys'], run }));
    // What is played now must not be written over it on the way out
    Storage.prototype.setItem = () => undefined;
  });
  await page.reload();
  await button(page, 'Go on').click();
  await page.mouse.move(500, 400);
  await page.mouse.move(420, 200, { steps: 5 });
  // At the start of a mission the gun waits for half a second
  await page.waitForTimeout(900);
  for (const [press, release] of [[() => page.keyboard.down('Space'), () => page.keyboard.up('Space')], [() => page.mouse.down(), () => page.mouse.up()]] as const) {
    // Every shell gets a number, also one that is gone before the run is saved again. Longer than the gun takes to reload.
    const before = await fired();
    await press();
    await page.waitForTimeout(170);
    await release();
    await page.waitForTimeout(1500);
    expect(await fired() - before).toBe(1);
    await expect.poll(shells, { intervals: [60] }).toBe(0);
    await press();
    await expect.poll(shells, { intervals: [60] }).toBeGreaterThanOrEqual(2);
    await release();
    await expect.poll(shells, { intervals: [60] }).toBe(0);
  }
});

test('a reload brings the run back as it was, paused', async ({ page }) => {
  await page.goto('/?blind&seed=1');
  await campaign(page);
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
  await page.goto('/?blind&seed=1');
  await campaign(page);
  await playing(page);
  await page.keyboard.press('KeyP');
  await button(page, 'To the title').click();
  await page.reload();
  await expect(button(page, 'Go on: mission 1')).toBeVisible();
  const kept = JSON.stringify((await saved(page))!.run);
  await campaign(page);
  await expect(heading(page, 'Start over?')).toBeVisible();
  await button(page, 'Keep it').click();
  await button(page, 'Back').click();
  expect(JSON.stringify((await saved(page))!.run)).toBe(kept);
  await button(page, 'Go on: mission 1').click();
  await expect(page.locator('.box')).toBeHidden();
});

test('a saved run with more tanks than devices goes on', async ({ page }) => {
  await leave(page, 3);
  await expect(page.getByText('2 tanks have nobody')).toBeVisible();
  await button(page, 'Go on').click();
  await playing(page);
  const run = (await saved(page))!.run;
  expect(run.seats.map((s) => s.active)).toEqual([true, false, false]);
  expect(run.world.tanks.filter((t) => t.seat >= 0 && t.alive)).toHaveLength(1);
  expect(run.lives).toBe(3);
});

test('everything can be done with a controller', async ({ page }) => {
  await controllers(page);
  await page.goto('/?blind&seed=1');
  await plug(page);
  await page.waitForTimeout(100);
  await tap(page, A);
  await expect(page.getByText('1 player')).toBeVisible();
  await settle(page);
  await tap(page, A);
  await settle(page);
  await hold(page, START, () => playing(page));
  const before = await me(page);
  await stick(page, 1, 1);
  await expect.poll(async () => (await me(page)).y).toBeGreaterThan(before.y + 0.4);
  await stick(page, 1, 0);
  await tap(page, RT);
  await expect.poll(async () => (await saved(page))!.run.world.shells.length, { intervals: [100] }).toBeGreaterThan(0);
  await tap(page, START);
  await expect(heading(page, 'Pause')).toBeVisible();
  await selected(page, 'Go on');
  await tap(page, DOWN);
  await selected(page, /Sound/);
  await settle(page);
  await tap(page, A);
  await selected(page, 'Sound: off');
  await tap(page, B);
  await expect(heading(page, 'Pause')).toBeHidden();
  await tap(page, START);
  await settle(page);
  await tap(page, X);
  await expect(heading(page, 'Pause')).toBeHidden();
  await tap(page, START);
  for (let i = 0; i < 5; i++) await tap(page, DOWN);
  await selected(page, 'To the title');
  await settle(page);
  await tap(page, A);
  await selected(page, 'Go on: mission 1');
  // By place: the two modes lie below it, fullscreen below those
  await tap(page, DOWN);
  await selected(page, /^Campaign/);
  await tap(page, DOWN);
  await selected(page, 'Fullscreen');
  await tap(page, UP);
  await selected(page, /^Campaign/);
  await settle(page);
  await tap(page, A);
  await expect(heading(page, 'Campaign')).toBeVisible();
  await settle(page);
  await tap(page, START);
  await selected(page, 'Keep it');
  await tap(page, RIGHT);
  await settle(page);
  await tap(page, A);
  await expect(heading(page, 'Mission 1')).toBeVisible();
});

test('an unplugged controller pauses, and another one takes its tank', async ({ page }) => {
  await controllers(page);
  await page.goto('/?blind&seed=1');
  await plug(page);
  await page.waitForTimeout(100);
  await tap(page, START);
  await settle(page);
  await hold(page, START, () => playing(page));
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

/** Plugs in and presses something, as somebody does who has loaded the page again */
async function takes(page: Page, i: number, id: string, b = A): Promise<void> {
  await plug(page, i, id);
  await page.waitForTimeout(100);
  await settle(page);
  await tap(page, b, i);
}
const asked = (page: Page, seat: number) => expect(heading(page, `Player ${seat + 1}, press a button`)).toBeVisible();
/** A campaign of several, with the controllers they have joined with, and then the page is loaded again */
async function reloaded(page: Page, ...kinds: string[]): Promise<void> {
  await controllers(page);
  await leave(page, kinds.length, {}, kinds.map((_, i) => `pad${i}`));
  for (const [i, id] of kinds.entries()) await takes(page, i, id);
  await expect(page.getByText('nobody')).toBeHidden();
  await settle(page);
  await tap(page, START);
  await playing(page);
  await page.reload();
}
/**
 * Which tanks a controller drives. What is kept is up to a quarter of a second old, and a tank rolls on until it knows of a stick that
 * was let go: so it is measured from a game that was kept with nobody steering.
 */
async function drives(page: Page, i: number): Promise<number[]> {
  const run = async () => (await saved(page))!.run;
  const at = ({ world }: Run) => world.tanks.filter((t) => t.seat >= 0).sort((a, b) => a.seat - b.seat).map((t) => [t.x, t.y] as const);
  let before: ReturnType<typeof at> = [], moved: number[] = [];
  await expect.poll(async () => { const now = await run(); before = at(now); return now.seats.some(({ input }) => input.mx || input.my); }).toBe(false);
  await stick(page, 1, -1, i);
  await expect.poll(async () => {
    moved = at(await run()).flatMap(([x, y], seat) => (Math.hypot(x - before[seat]![0], y - before[seat]![1]) > 0.25 ? [seat] : []));
    return moved.length;
  }, { timeout: 20_000 }).toBeGreaterThan(0);
  await stick(page, 1, 0, i);
  return moved;
}

test('after a reload controllers of different kinds are recognised, also in another order', async ({ page }) => {
  await reloaded(page, NINTENDO, PLAYSTATION);
  await takes(page, 0, PLAYSTATION);
  await takes(page, 1, NINTENDO);
  await expect(heading(page, 'Pause')).toBeVisible();
  await settle(page);
  await tap(page, START);
  await expect(heading(page, 'Pause')).toBeHidden();
  await playing(page);
  expect((await saved(page))!.owners).toEqual(['pad1', 'pad0']);
  expect([await drives(page, 0), await drives(page, 1)]).toEqual([[1], [0]]);
});

test('after a reload people whose controllers are alike are asked one after the other, and nothing goes on before', async ({ page }) => {
  await reloaded(page, NINTENDO, XBOX, NINTENDO);
  await asked(page, 0);
  // Nobody gets past it, and the only one of its kind answers for nobody else
  await page.keyboard.press('Escape');
  await takes(page, 0, XBOX);
  await asked(page, 0);
  await takes(page, 2, NINTENDO, RT);
  await asked(page, 2);
  // Whoever has theirs already presses once more: that sends nobody away
  await settle(page);
  await tap(page, A, 2);
  await asked(page, 2);
  await takes(page, 1, NINTENDO);
  await expect(heading(page, 'Pause')).toBeVisible();
  await settle(page);
  await tap(page, START);
  await expect(heading(page, 'Pause')).toBeHidden();
  expect((await saved(page))!.owners).toEqual(['pad2', 'pad0', 'pad1']);
});

test('somebody who is asked for and not there can be left out, and the page loaded again while it asks asks again', async ({ page }) => {
  await reloaded(page, XBOX, XBOX);
  await takes(page, 1, XBOX);
  await asked(page, 1);
  await page.reload();
  await asked(page, 0);
  await takes(page, 0, XBOX, X);
  await asked(page, 1);
  await takes(page, 0, XBOX);
  await expect(page.getByText('One tank has nobody')).toBeVisible();
  await settle(page);
  await tap(page, START);
  await expect(heading(page, 'Pause')).toBeHidden();
  expect((await saved(page))!.owners[1]).toBe('pad0');
});

test('in the pause the controllers can be sorted anew, with a controller alone', async ({ page }) => {
  await reloaded(page, XBOX, PLAYSTATION);
  await takes(page, 0, XBOX);
  await takes(page, 1, PLAYSTATION);
  await settle(page);
  for (let n = 0; n < 12 && !(await page.locator('.cur[data-id="sort"]').count()); n++) await tap(page, DOWN);
  await selected(page, 'Sort the controllers');
  await tap(page, A);
  await asked(page, 0);
  await settle(page);
  await tap(page, A, 1);
  await asked(page, 1);
  await settle(page);
  await tap(page, A, 0);
  await expect(heading(page, 'Pause')).toBeVisible();
  await settle(page);
  await tap(page, START);
  await expect(heading(page, 'Pause')).toBeHidden();
  expect((await saved(page))!.owners).toEqual(['pad1', 'pad0']);
});

test('the end can be left with a controller', async ({ page }) => {
  await controllers(page);
  await leave(page, 1, { phase: 'down', lives: 0, t: 2 }, ['pad0']);
  await plug(page);
  await page.waitForTimeout(100);
  await tap(page, A);
  await tap(page, START);
  await expect(heading(page, 'Run over')).toBeVisible();
  await selected(page, 'New run');
  await expect.poll(() => saved(page)).toBeNull();
  await settle(page);
  await tap(page, A);
  await expect(heading(page, 'Mission 1')).toBeVisible();
});

test('hammering on the fire button while a run ends skips nothing, and one press afterwards is enough', async ({ page }) => {
  await controllers(page);
  // Again if the machine was too slow for it
  await expect(async () => {
    await leave(page, 1, { phase: 'down', lives: 0, t: 0 }, ['pad0']);
    await plug(page);
    await page.waitForTimeout(100);
    await tap(page, A);
    await tap(page, START);
    const seen = await page.evaluate(async (A) => {
      const w = window as unknown as Hands, picture = () => new Promise<void>((done) => { requestAnimationFrame(() => done()); });
      const again = () => document.querySelector<HTMLElement>('.box.end button[data-id="again"]'), place = () => JSON.stringify(again()!.getBoundingClientRect());
      let since = 0, early = '', pale = false;
      for (let on = true; !since || performance.now() - since < 600; on = !on) {
        w.button(0, A, on);
        // The mouse hammers as well
        if (on) again()?.click();
        for (let i = 0; i < 3; i++) await picture();
        if (!again()) continue;
        since ||= performance.now();
        // What is selected comes up a little at first
        if (!early && performance.now() - since > 300) { early = place(); pale = getComputedStyle(again()!).opacity !== '1'; }
      }
      w.button(0, A, false);
      const took = performance.now() - since, still = !!again();
      for (let i = 0; i < 200 && again()?.hasAttribute('aria-disabled'); i++) await picture();
      return { inTime: took < 750, still, pale, clear: !!again() && getComputedStyle(again()!).opacity === '1', moved: !!again() && place() !== early };
    }, A);
    expect(seen).toEqual({ inTime: true, still: true, pale: true, clear: true, moved: false });
  }).toPass({ timeout: 60_000 });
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
    await expect(button(page, /^Go on: /)).toBeVisible();
    await fits();
  });
}

/** Only the own ones, the enemy shoots too */
const shells = async (page: Page) => (await saved(page))!.run.world.shells.filter((s) => s.owner >= 100).length;
/** Headless Chrome enters fullscreen but keeps the size of its window: the test gives it the size of a screen itself */
const SCREEN = { width: 1600, height: 900 }, WINDOW = { width: 1280, height: 800 };
const full = (page: Page) => page.evaluate(() => !!document.fullscreenElement);
/** The canvas covers the window, one of its pixels for one of the screen, and nothing scrolls */
const filled = (page: Page) => expect.poll(() => page.evaluate(() => {
  const c = document.querySelector('canvas')!, b = c.getBoundingClientRect(), k = Math.min(2, devicePixelRatio);
  const all = document.documentElement;
  return b.x === 0 && b.y === 0 && b.width === innerWidth && b.height === innerHeight && c.width === Math.round(innerWidth * k) && c.height === Math.round(innerHeight * k)
    && all.scrollWidth === innerWidth && all.scrollHeight === innerHeight;
})).toBe(true);
/** Where a point of the desk is on the page in 3D: where a camera for this window shows it at the height of the shells */
const onPage = (page: Page, x: number, y: number) => page.evaluate(async ([x, y]) => {
  const path = '/scene/camera.ts', camera = (await import(path)) as typeof import('../../scene/camera');
  const view = camera.fitView(innerWidth, innerHeight, { left: 0, right: 0, top: 46, bottom: 0 });
  return camera.project(view, x!, camera.AIM_Y, y!);
}, [x, y]);
const newRun = async (page: Page, view: 'blind' | '3d' = 'blind') => {
  await page.goto(`/?${view}&seed=1`);
  await campaign(page);
  await playing(page, view === '3d' ? 150_000 : 30_000);
};

test('F goes in and out, the game goes on, and the mouse still aims where it points', async ({ page }) => {
  in3D();
  await newRun(page, '3d');
  await page.keyboard.press('KeyF');
  await expect.poll(() => full(page)).toBe(true);
  await page.setViewportSize(SCREEN);
  await filled(page);
  await expect(heading(page, 'Pause')).toBeHidden();
  const at = await me(page), to = { x: at.x + 2, y: at.y - 3 }, pointer = await onPage(page, to.x, to.y);
  // Two places, so that it is a movement
  await page.mouse.move(pointer.x - 100, pointer.y);
  await page.mouse.move(pointer.x, pointer.y, { steps: 4 });
  await expect.poll(async () => (await me(page)).horn).toBeCloseTo(Math.atan2(to.y - at.y, to.x - at.x), 1);
  await page.mouse.down();
  await page.mouse.up();
  await expect.poll(() => shells(page), { intervals: [50] }).toBeGreaterThan(0);
  const t = (await saved(page))!.run.t;
  await page.keyboard.press('KeyF');
  await expect.poll(() => full(page)).toBe(false);
  await page.setViewportSize(WINDOW);
  await filled(page);
  await expect(heading(page, 'Pause')).toBeHidden();
  await expect.poll(async () => (await saved(page))!.run.t).toBeGreaterThan(t);
});

test('the fullscreen buttons of title and pause work, and an end that nobody asked for pauses the run', async ({ page }) => {
  await page.goto('/?blind&seed=1');
  await button(page, 'Fullscreen').click();
  await expect.poll(() => full(page)).toBe(true);
  await button(page, 'Leave fullscreen').click();
  await expect.poll(() => full(page)).toBe(false);
  await campaign(page);
  await playing(page);
  await page.keyboard.press('Escape');
  await expect(heading(page, 'Pause')).toBeVisible();
  await button(page, 'Fullscreen').click();
  await expect.poll(() => full(page)).toBe(true);
  await expect(heading(page, 'Pause')).toBeVisible();
  await button(page, 'Go on').click();
  await expect(heading(page, 'Pause')).toBeHidden();
  // As Escape does where the browser keeps the key for itself
  await page.evaluate(() => document.exitFullscreen());
  await expect(heading(page, 'Pause')).toBeVisible();
  const held = JSON.stringify((await saved(page))!.run);
  await page.waitForTimeout(500);
  expect(JSON.stringify((await saved(page))!.run)).toBe(held);
});

test('a controller cannot open fullscreen by itself, and the page says so', async ({ page }) => {
  await controllers(page);
  await page.goto('/?blind&seed=1');
  // What a press on a controller does, long after the last click or key. The test's own calls into the page count as those, so it keeps still
  await page.evaluate(() => { setTimeout(() => (document.querySelector('[data-id="full"]') as HTMLButtonElement).click(), 6000); });
  await page.waitForTimeout(7000);
  await expect(page.getByRole('status')).toContainText('press F');
  expect(await full(page)).toBe(false);
});

test('WASD selects, Space, J and Enter confirm, and none of them fires', async ({ page }) => {
  await newRun(page);
  for (const key of ['Space', 'KeyJ', 'Enter']) {
    await page.keyboard.press('Escape');
    await selected(page, 'Go on');
    await settle(page);
    await page.keyboard.press(key);
    await expect(heading(page, 'Pause')).toBeHidden();
    await page.waitForTimeout(350);
    expect(await shells(page), key).toBe(0);
  }
  await page.keyboard.press('Escape');
  await settle(page);
  await page.keyboard.press('KeyS');
  await selected(page, /Sound/);
  await page.keyboard.press('Space');
  // Once: pressed a second time it would be on again
  await selected(page, 'Sound: off');
  await page.keyboard.press('KeyW');
  await selected(page, 'Go on');
  await page.keyboard.press('Space');
  await expect(heading(page, 'Pause')).toBeHidden();
  // And in the game Space is a shot
  await page.keyboard.press('Space');
  await expect.poll(() => shells(page), { intervals: [50] }).toBeGreaterThan(0);
});

test('the cursor shows while the mouse aims', async ({ page }) => {
  await newRun(page);
  const cursor = () => page.evaluate(() => getComputedStyle(document.querySelector('canvas')!).cursor);
  await expect.poll(cursor).toBe('none');
  await page.mouse.move(300, 300);
  await page.mouse.move(700, 500, { steps: 4 });
  await expect.poll(cursor).toBe('crosshair');
  await page.keyboard.press('ArrowLeft');
  await expect.poll(cursor).toBe('none');
});

for (const [name, id] of [['a Nintendo', NINTENDO], ['an Xbox', XBOX]] as const) test(`${name} controller: the lower button takes a seat and confirms, the left one goes back, and neither shoots`, async ({ page }) => {
  await controllers(page);
  await leave(page, 2);
  await expect(heading(page, 'Pause')).toBeVisible();
  await plug(page, 0, id);
  await settle(page);
  await tap(page, A);
  await expect.poll(async () => (await saved(page))!.run.seats[1]!.active).toBe(true);
  await expect(heading(page, 'Pause')).toBeVisible();
  const loaded = async () => { const { shells, mines } = (await saved(page))!.run.world; return [shells.filter((s) => s.owner >= 100).length, mines.filter((m) => m.owner >= 100).length]; };
  const menus: boolean[] = [];
  for (const button of [A, X, A]) {
    await settle(page);
    await tap(page, button);
    await expect(heading(page, 'Pause')).toBeHidden();
    await playing(page);
    await page.waitForTimeout(400);
    expect(await loaded(), `after ${button}`).toEqual([0, 0]);
    await tap(page, START);
    await expect(heading(page, 'Pause')).toBeVisible();
  }
  // Mines and shots that were meant for an enemy do nothing in a menu that has just come up. Again if the machine took longer than that.
  await expect(async () => {
    if (await heading(page, 'Pause').isVisible()) await tap(page, START);
    await expect(heading(page, 'Pause')).toBeHidden();
    const [inTime, still] = await page.evaluate(async ([A, X, START]) => {
      const w = window as unknown as Hands, picture = () => new Promise<void>((done) => { requestAnimationFrame(() => done()); }), shown = () => !!document.querySelector('.box.pause');
      w.button(0, START!, true);
      const since = performance.now();
      while (!shown()) await picture();
      for (const b of [A!, X!]) w.button(0, b, true);
      await picture(); await picture();
      const took = performance.now() - since, still = shown();
      for (const b of [A!, X!, START!]) w.button(0, b, false);
      return [took < 450, still];
    }, [A, X, START]);
    expect(inTime).toBe(true);
    menus.push(still!);
  }).toPass();
  expect(menus).toEqual([true]);
});

test('nobody loses their seat with one press: the card asks, and staying is selected', async ({ page }) => {
  await controllers(page);
  await page.goto('/?blind&seed=1');
  await plug(page, 0);
  await plug(page, 1, NINTENDO);
  await page.waitForTimeout(100);
  await tap(page, A, 0);
  await tap(page, A, 1);
  await expect(page.getByText('2 players')).toBeVisible();
  await settle(page);
  await tap(page, A, 0);
  await expect(heading(page, 'Campaign')).toBeVisible();
  await settle(page);
  const card = page.locator('.card[data-seat="1"]'), asks = card.getByText('Give up your seat?');
  await tap(page, X, 1);
  await expect(asks).toBeVisible();
  await expect(card.locator('.theirs')).toHaveText('Stay');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/leave.png` });
  for (const stays of [A, X]) {
    await tap(page, stays, 1);
    await expect(asks).toBeHidden();
    await expect(card).toBeVisible();
    await tap(page, X, 1);
    await expect(asks).toBeVisible();
  }
  await tap(page, DOWN, 1);
  await tap(page, A, 1);
  await expect(card).toHaveCount(0);
  // Whoever leads goes back a page, and nobody loses anything
  await tap(page, X, 0);
  await expect(page.getByText('1 player')).toBeVisible();
});

for (const [name, id, confirm, label] of [['an Xbox', XBOX, A, 'A'], ['a PlayStation', PLAYSTATION, A, '✕'], ['a Nintendo', NINTENDO, A, 'B']] as const) {
  test(`joining and confirming with ${name} controller`, async ({ page }) => {
    await controllers(page);
    await page.goto('/?blind&seed=1');
    await plug(page, 0, id);
    await expect(page.getByText(`press the lower button (${label}) on a controller`)).toBeVisible();
    await tap(page, confirm);
    await expect(page.getByText('1 player')).toBeVisible();
    await settle(page);
    // Start opens the page for setting up, and held it begins
    await tap(page, START);
    await settle(page);
    await hold(page, START, () => expect(heading(page, 'Mission 1')).toBeVisible());
  });
}

/** How many canvases there are, and what draws on the one */
const picture = (page: Page) => page.evaluate(() => `${document.querySelectorAll('canvas').length} ${document.body.dataset.view}`);

test('3D is drawn and plays', async ({ page }) => {
  in3D();
  await newRun(page, '3d');
  await expect.poll(() => picture(page)).toBe('1 3d');
});

test('without WebGL 2 the title says what is missing', async ({ page }) => {
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, options?: unknown) {
      return kind === 'webgl2' ? null : real.call(this, kind, options);
    } as typeof real;
  });
  await page.goto('/?seed=1');
  await expect(page.locator('.wrong')).toContainText('WebGL 2');
});

test('in 3D the mouse aims exactly where it points, near all four corners, also after another size', async ({ page }) => {
  in3D();
  // A run in which the enemy holds still
  await page.goto('/?3d');
  await page.evaluate(async () => {
    const path = '/core/run.ts', core = (await import(path)) as typeof import('../../core/run');
    const run = core.createRun(3, 1);
    run.phase = 'play';
    for (const t of run.world.tanks) if (t.seat < 0) { t.cool = t.mineIn = 1e9; }
    localStorage.setItem('ricotin.run', JSON.stringify({ version: 1, open: true, owners: ['keys'], run }));
  });
  await page.reload();
  await button(page, 'Go on').click();
  for (const size of [WINDOW, { width: 900, height: 900 }]) {
    await page.setViewportSize(size);
    for (const [x, y] of [[1, 1], [21, 1], [21, 14], [1, 14]] as const) {
      const at = await me(page), pointer = await onPage(page, x, y);
      // Moved again and again, as a hand does: what comes before the first picture does not count as aiming
      const aimed = async () => {
        await page.mouse.move(640, 400);
        await page.mouse.move(pointer.x, pointer.y, { steps: 4 });
        await page.waitForTimeout(1500);
        return (await me(page)).horn;
      };
      await expect.poll(aimed, { message: `${x},${y} at ${size.width}`, timeout: 40_000 }).toBeCloseTo(Math.atan2(y - at.y, x - at.x), 2);
    }
  }
});
