/** The trial of core/shield.ts on the page: chosen with every device, seen before it begins, changed in the pause, and it does what it says */
import { expect, test, type Page } from '@playwright/test';
import type { Run } from '../../core/run';
import { seen } from './pictures';

const id = (page: Page, name: string) => page.locator(`#layer button[data-id="${name}"]`);
const saved = (page: Page) => page.evaluate(() => (JSON.parse(localStorage.getItem('ricotin.run') ?? 'null') as { run: Run } | null)?.run ?? null);
const me = async (page: Page) => (await saved(page))!.world.tanks.find((t) => t.seat === 0)!;
const playing = (page: Page) => expect.poll(async () => (await saved(page))?.phase, { timeout: 30_000 }).toBe('play');
/** A screen that has just come up does not take a press at once */
const settle = (page: Page) => page.waitForTimeout(650);

let errors: string[] = [];
test.beforeEach(({ page }) => { errors = []; page.on('pageerror', (e) => errors.push(String(e))); });
test.afterEach(() => expect(errors).toEqual([]));

type Held = Window & { pad: { axes: number[]; buttons: { pressed: boolean; value: number }[] } };
const A = 0, START = 9, DOWN = 13;
const press = (page: Page, b: number, down: boolean) => page.evaluate(([b, down]) => { (window as unknown as Held).pad.buttons[b as number] = { pressed: !!down, value: Number(down) }; }, [b, down] as const);
const tap = async (page: Page, b: number): Promise<void> => { for (const down of [true, false]) { await press(page, b, down); await page.waitForTimeout(100); await seen(page); } };
const stick = (page: Page, x: number, y: number) => page.evaluate(([x, y]) => { (window as unknown as Held).pad.axes.splice(0, 2, x!, y!); }, [x, y]);

test('with a controller alone: chosen, shown, driven like a tank, changed in the pause and remembered', async ({ page }) => {
  await page.addInitScript(() => {
    const pad = { id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)', mapping: 'standard', index: 0, connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
    Object.assign(window, { pad });
    navigator.getGamepads = () => [pad] as unknown as Gamepad[];
  });
  await page.goto('/?blind&seed=1');
  await page.waitForTimeout(200);
  await tap(page, A);
  await settle(page);
  await tap(page, A);
  await expect(id(page, 'shield')).toContainText('Classic');
  await settle(page);
  for (let i = 0; i < 8 && !(await id(page, 'shield').evaluate((b) => b.classList.contains('cur'))); i++) await tap(page, DOWN);
  await expect(id(page, 'shield')).toHaveClass(/\bcur\b/);
  await tap(page, A);
  await expect(id(page, 'shield')).toContainText('Like a tank');
  await press(page, START, true);
  await expect(page.locator('.box.card')).toContainText('Like a tank');
  await press(page, START, false);
  await playing(page);
  const from = await me(page);
  expect(from.armoured).toBe(true);
  // To the right it turns on the spot, and the gun with it
  await stick(page, 1, 0);
  await expect.poll(async () => Math.abs((await me(page)).hull - from.hull)).toBeGreaterThan(0.5);
  await stick(page, 0, 0);
  await page.waitForTimeout(500);
  const turned = await me(page);
  expect(Math.hypot(turned.x - from.x, turned.y - from.y)).toBeLessThan(0.05);
  expect(Math.cos(turned.horn - turned.hull)).toBeGreaterThan(0.95);
  await tap(page, START);
  await expect(id(page, 'go')).toBeVisible();
  await settle(page);
  for (let i = 0; i < 8 && !(await id(page, 'shield').evaluate((b) => b.classList.contains('cur'))); i++) await tap(page, DOWN);
  await tap(page, A);
  await expect(id(page, 'shield')).toContainText('Front and back');
  await expect.poll(async () => (await saved(page))!.world.shield).toBe('both');
  await page.reload();
  await expect(id(page, 'shield')).toContainText('Front and back');
  await id(page, 'quit').click();
  await id(page, 'battle').click();
  await expect(id(page, 'shield')).toContainText('Front and back');
});

test('with keys and mouse: as ever when nothing is chosen, and back to it', async ({ page }) => {
  await page.goto('/?blind&seed=1');
  await id(page, 'campaign').click();
  await settle(page);
  await id(page, 'start').click();
  await expect(page.locator('.box.card')).toBeVisible();
  await expect(page.locator('.mt-shield-line')).toHaveCount(0);
  await playing(page);
  expect([(await saved(page))!.shield, (await me(page)).armoured]).toEqual([undefined, false]);
  await page.keyboard.press('Escape');
  await settle(page);
  // Its left edge goes back, over the end of the list
  await id(page, 'shield').click({ position: { x: 6, y: 12 } });
  await expect(id(page, 'shield')).toContainText('On the turret');
  await expect.poll(async () => (await me(page)).armoured).toBe(true);
  await id(page, 'shield').click();
  await expect(id(page, 'shield')).toContainText('Classic');
  await expect.poll(async () => [(await saved(page))!.shield, (await me(page)).armoured]).toEqual([undefined, false]);
});

test.describe('with fingers', () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  test('chosen by tapping, and the left thumb steers like a tank', async ({ page }) => {
    await page.goto('/?blind&seed=1');
    await id(page, 'campaign').tap();
    await settle(page);
    await id(page, 'shield').tap();
    await expect(id(page, 'shield')).toContainText('Like a tank');
    await id(page, 'start').tap();
    await expect(page.locator('.box.card')).toContainText('Like a tank');
    await playing(page);
    const from = await me(page), cdp = await page.context().newCDPSession(page);
    const touch = (type: string, ...touchPoints: object[]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints } as never);
    await touch('touchStart', { id: 1, x: 150, y: 250 });
    await touch('touchMove', { id: 1, x: 215, y: 250 });
    await expect.poll(async () => Math.abs((await me(page)).hull - from.hull)).toBeGreaterThan(0.5);
    await touch('touchEnd');
    await page.waitForTimeout(500);
    const now = await me(page);
    expect(Math.hypot(now.x - from.x, now.y - from.y)).toBeLessThan(0.05);
  });
});
