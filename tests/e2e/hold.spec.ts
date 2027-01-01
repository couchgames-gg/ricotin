/** What begins for everybody is held on a controller and on the keyboard, so that nobody begins it by pressing twice */
import { expect, test, type Page } from '@playwright/test';
import { openLobby } from 'couchgames-sdk/playwright';
import { seen } from './pictures';

const PORT = Number(process.env.E2E_PORT) || 5330, A = 0, START = 9, DOWN = 13, RIGHT = 15;
/** Longer than a press has to be held, also on a slow machine */
const LONG_ENOUGH = 1200;
type Hands = Window & { buttons: { pressed: boolean; value: number }[] };

async function open(page: Page, id = 'Xbox 360 Controller (XInput STANDARD GAMEPAD)'): Promise<void> {
  await page.addInitScript((id) => {
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
    Object.assign(window, { buttons });
    navigator.getGamepads = () => [{ id, mapping: 'standard', index: 0, connected: true, axes: [0, 0, 0, 0], buttons }] as unknown as Gamepad[];
  }, id);
  await page.goto('/?blind&seed=1');
}
const down = (page: Page, b: number, on: boolean) => page.evaluate(([b, on]) => { (window as unknown as Hands).buttons[b as number]!.pressed = on as boolean; }, [b, on] as const);
async function tap(page: Page, b: number): Promise<void> { for (const on of [true, false]) { await down(page, b, on); await page.waitForTimeout(90); await seen(page); } }
const start = (page: Page) => page.locator('#layer button[data-id="start"]');
const filled = (page: Page) => start(page).locator('.mt-fill u').evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).a);
const begun = (page: Page) => page.evaluate(() => !!localStorage.getItem('ricotin.run'));
const settle = (page: Page) => page.waitForTimeout(650);

test('a controller: neither two quick presses nor one that goes on begins, a new one that is held does', async ({ page }) => {
  await open(page);
  await tap(page, A);
  await expect(page.getByText('1 player')).toBeVisible();
  await settle(page);
  // The press that opens the page stays down
  await down(page, A, true);
  await expect(start(page)).toBeVisible();
  await page.waitForTimeout(LONG_ENOUGH);
  await down(page, A, false);
  await expect(start(page).locator('.mt-hold')).toHaveText('Ahold');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ricotin-setup.png` });
  for (let i = 0; i < 2; i++) await tap(page, START);
  // On the button itself as well, wherever it is
  for (let i = 0; i < 2; i++) await tap(page, DOWN);
  for (let i = 0; i < 4 && !(await start(page).evaluate((b) => b.classList.contains('cur'))); i++) await tap(page, RIGHT);
  await expect(start(page)).toHaveClass(/\bcur\b/);
  for (let i = 0; i < 2; i++) await tap(page, A);
  await page.waitForTimeout(LONG_ENOUGH);
  expect(await begun(page)).toBe(false);
  expect(await filled(page)).toBe(0);
  await down(page, A, true);
  await expect.poll(() => filled(page), { intervals: [30] }).toBeGreaterThan(0.2);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ricotin-filling.png` });
  await expect.poll(() => begun(page)).toBe(true);
  await down(page, A, false);
});

test('the keyboard: Enter from the own card, and the page says how', async ({ page }) => {
  await page.goto('/?blind&seed=1');
  await page.getByRole('button', { name: /^Campaign/ }).click();
  await expect(start(page).locator('.mt-hold')).toHaveText('Enterhold');
  await settle(page);
  for (let i = 0; i < 2; i++) await page.keyboard.press('Enter');
  await page.waitForTimeout(LONG_ENOUGH);
  expect(await begun(page)).toBe(false);
  await page.keyboard.down('Enter');
  await expect.poll(() => begun(page)).toBe(true);
  await page.keyboard.up('Enter');
});

test('one click is enough, but not right after the page has come', async ({ page }) => {
  await page.goto('/?blind&seed=1');
  await page.getByRole('button', { name: /^Campaign/ }).evaluate((b) => new Promise<void>((done) => {
    (b as HTMLButtonElement).click();
    const look = (): void => {
      const start = document.querySelector<HTMLButtonElement>('#layer button[data-id="start"]');
      if (!start) { requestAnimationFrame(look); return; }
      start.click();
      done();
    };
    look();
  }));
  await page.waitForTimeout(LONG_ENOUGH);
  expect(await begun(page)).toBe(false);
  await start(page).click();
  await expect.poll(() => begun(page)).toBe(true);
});

test('a phone as a controller, in the frame of a lobby', async ({ browser }) => {
  const lobby = await openLobby(browser, { game: `http://localhost:${PORT}/?blind&seed=1`, shared: 'en', language: 'en', people: [{ name: 'Ada', input: 'controller' }] });
  try {
    const button = (id: string) => lobby.game().locator(`#layer button[data-id="${id}"]`);
    await button('campaign').click();
    await expect(button('start').locator('.mt-hold')).toBeVisible();
    await lobby.page().waitForTimeout(650);
    for (let i = 0; i < 2; i++) await lobby.press('Ada', 'start');
    await lobby.page().waitForTimeout(LONG_ENOUGH);
    await expect(button('start')).toBeVisible();
    lobby.hold('Ada', { buttons: ['start'] });
    await expect(button('start')).toHaveCount(0);
    lobby.hold('Ada');
    lobby.check();
  } finally { await lobby.close(); }
});

test('a click counts although the page says something else by the time the button is let go', async ({ browser }) => {
  const lobby = await openLobby(browser, { game: `http://localhost:${PORT}/?blind&seed=1`, shared: 'en', language: 'en', people: [{ name: 'Ada', input: 'controller' }] });
  try {
    // On the page of the tanks the button says what it is held with, so the page changes with the device
    const begin = lobby.game().locator('#layer button[data-id="start"]'), mouse = lobby.page().mouse;
    // Marks the button that is there now: one that was made anew has no mark
    const mark = () => begin.evaluate((b) => { b.dataset.mark = 'yes'; }), marked = () => begin.evaluate((b) => b.dataset.mark);
    await lobby.game().locator('#layer button[data-id="campaign"]').click();
    await expect(begin).toBeVisible();
    await settle(lobby.page());
    await lobby.press('Ada', 'right');
    await mark();
    const aim = async (by: number): Promise<void> => { const box = (await begin.boundingBox())!; await mouse.move(box.x + 30 + by, box.y + 20); };
    await aim(0);
    // The mouse is what counts now, and the page names its buttons
    await expect.poll(marked).toBeUndefined();
    await settle(lobby.page());
    await aim(5);
    await mark();
    await mouse.down();
    // The phone again, in the middle of the click
    await lobby.press('Ada', 'right');
    await lobby.page().waitForTimeout(300);
    expect(await marked()).toBe('yes');
    await mouse.up();
    await expect(begin).toHaveCount(0, { timeout: 5000 });
    lobby.check();
  } finally { await lobby.close(); }
});
