/** Building up a tank with each thing that somebody may have in their hands, and with nothing else: keys, a mouse, a controller, a finger */
import { expect, test, type Page } from '@playwright/test';
import { openLobby } from 'couchgames-sdk/playwright';
import type { Run } from '../../core/run';
import { NAMES, campaignAt, kept } from './fullest';

const PORT = Number(process.env.E2E_PORT) || 5330, GAME = `http://localhost:${PORT}/?blind&seed=1`;
const g = campaignAt('pick', 1);
/** A run that waits at the choice. The first tank has its gun complete, and nothing of the second weapon yet. */
async function open(page: Page): Promise<void> {
  await page.goto('/?blind&seed=1');
  await page.evaluate((saved) => {
    for (const type of ['pagehide', 'visibilitychange']) addEventListener(type, (e) => e.stopImmediatePropagation(), true);
    localStorage.setItem('ricotin.run', JSON.stringify(saved));
  }, kept(g, ['keys']) as object);
  await page.reload();
}
const now = (page: Page) => page.locator('.mt-now strong');
const parts = (page: Page) => page.evaluate(() => (JSON.parse(localStorage.getItem('ricotin.run')!) as { run: Run }).run.builds![0]!.parts!);
const at = (page: Page) => page.locator('.mt-step.at');

test('with the keys alone: go through it, look closer, build, take it back, build something else', async ({ page }) => {
  await open(page);
  // The first press takes the seat, as everywhere on the title
  await expect(async () => {
    if (!(await now(page).count())) await page.keyboard.press('Enter');
    await expect(now(page)).toHaveText('Titanium tracks', { timeout: 700 });
  }).toPass();
  await page.waitForTimeout(900);
  await page.keyboard.press('ArrowDown');
  await expect(now(page)).toHaveText('Two boxes');
  await expect(at(page)).toHaveAttribute('data-step', 'loader');
  await page.keyboard.press('ArrowRight');
  await expect(now(page)).toHaveText('Rocket');
  await page.keyboard.press('ArrowRight');
  await expect(now(page)).toHaveText('Grenade launcher');
  await page.keyboard.press('KeyR');
  await expect(page.locator('.mt-details li')).toHaveCount(3);
  await page.keyboard.press('KeyR');
  await expect(page.locator('.mt-details')).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect(page.locator('.mt-now .mt-ready')).toBeVisible();
  await page.keyboard.press('Backspace');
  await expect(page.locator('.mt-now .mt-ready')).toHaveCount(0);
  await page.keyboard.press('ArrowUp');
  await expect(now(page)).toHaveText('Double plate');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await parts(page)).hull).toBe(2);
});

test('with the mouse: being there shows it, a click builds it and another one takes it back', async ({ page }) => {
  await open(page);
  await page.locator('[data-id="resume"]').or(page.locator('#layer button').first()).first().click();
  await page.waitForTimeout(900);
  const armour = page.locator('[data-step="hull"]');
  await armour.hover();
  await expect(now(page)).toHaveText('Double plate');
  await page.locator('[data-id="details0"]').click();
  await expect(page.locator('.mt-details')).toBeVisible();
  await page.locator('[data-id="details0"]').click();
  await armour.click();
  await expect(page.locator('.mt-step.taken')).toBeVisible();
  await page.locator('.mt-step.taken').click();
  await expect(page.locator('.mt-step.taken')).toHaveCount(0);
});

test.describe('a finger', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 844, height: 390 } });
  test('looks with the first tap and builds with the second, or with the button', async ({ page }) => {
    await open(page);
    await page.locator('[data-id="resume"]').or(page.locator('#layer button').first()).first().tap();
    await page.waitForTimeout(900);
    await page.locator('[data-step="grenades"]').tap();
    await expect(now(page)).toHaveText('Grenade launcher');
    await expect(page.locator('.mt-step.taken')).toHaveCount(0);
    await page.locator('[data-step="grenades"]').tap();
    await expect(page.locator('.mt-step.taken')).toBeVisible();
    await page.locator('.mt-step.taken').tap();
    await page.locator('[data-step="loader"]').tap();
    await page.locator('[data-id="build0"]').tap();
    await expect(page.locator('.mt-step.taken')).toContainText('Ammo');
  });
});

test('with controllers: everybody on their own tank, and it says whom it waits for', async ({ browser }) => {
  const names = NAMES.slice(0, 2), lobby = await openLobby(browser, { game: GAME, shared: 'en', language: 'en', people: names.map((name) => ({ name, input: 'controller' as const })) });
  try {
    const two = campaignAt('pick', 2), game = lobby.game(), card = (i: number) => game.locator(`.card[data-seat="${i}"]`);
    await (await lobby.frame()).evaluate((saved) => {
      const visit = (JSON.parse(localStorage.getItem('ricotin.visits')!) as string[])[0]!;
      for (const type of ['pagehide', 'visibilitychange']) addEventListener(type, (e) => e.stopImmediatePropagation(), true);
      localStorage.setItem(`ricotin.visit.${visit}`, JSON.stringify(saved));
      Storage.prototype.setItem = () => {};
    }, kept(two, names.map((n) => lobby.idOf(n))) as object);
    await lobby.reload();
    await expect(game.locator('button[data-id="go"]')).toBeVisible();
    await lobby.page().waitForTimeout(550);
    await lobby.press(names[0]!, 'a');
    await expect(card(1)).toBeVisible();
    await lobby.page().waitForTimeout(900);
    await lobby.press(names[1]!, 'down');
    await expect(card(1).locator('.mt-now strong')).toHaveText('Heavy barrel');
    await expect(card(0).locator('.mt-now strong')).toHaveText('Titanium tracks');
    // The right stick, or on a phone its second button
    await lobby.press(names[1]!, 'lt');
    await expect(card(1).locator('.mt-details')).toBeVisible();
    await expect(card(0).locator('.mt-details')).toHaveCount(0);
    await lobby.press(names[1]!, 'lt');
    await lobby.press(names[1]!, 'a');
    await expect(card(1).locator('.mt-now .mt-ready')).toBeVisible();
    await expect(game.locator('.mt-waits')).toHaveText(`Waiting for ${names[0]}`);
    await lobby.press(names[1]!, 'b');
    await expect(game.locator('.mt-waits')).toHaveCount(0);
    lobby.check();
  } finally { await lobby.close(); }
});
