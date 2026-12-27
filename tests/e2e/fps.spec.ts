import { expect, test, type Page } from '@playwright/test';

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });

test('the frame rate is shown when it is turned on in the pause, and is remembered', async ({ page }) => {
  await page.goto('/?blind');
  await expect(page.locator('#fps')).toHaveCount(0);
  await button(page, /^Campaign/).click();
  await button(page, 'Start').click();
  await page.waitForTimeout(700);
  await page.keyboard.press('Escape');
  await button(page, 'Frame rate: off').click();
  await expect(page.locator('#fps')).toHaveText(/^[1-9]\d* FPS$/);
  await button(page, 'Go on').click();
  await expect(page.locator('#fps')).toBeVisible();
  await page.reload();
  await expect(page.locator('#fps')).toHaveText(/^[1-9]\d* FPS$/);
  await button(page, 'Go on').click();
  await page.keyboard.press('Escape');
  await button(page, 'Frame rate: on').click();
  await expect(page.locator('#fps')).toHaveCount(0);
});
