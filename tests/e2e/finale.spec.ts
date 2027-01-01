/** The end of the campaign, with nothing but a controller in the hand, and what this device keeps of it */
import { expect, test, type Page } from '@playwright/test';
import type { Run } from '../../core/run';
import { campaignAt } from './fullest';

type Held = Window & { button: (b: number, down: boolean) => void };
const A = 0, DOWN = 13, RIGHT = 15;
const press = async (page: Page, b: number): Promise<void> => {
  await page.evaluate((b) => (window as unknown as Held).button(b, true), b);
  await page.waitForTimeout(120);
  await page.evaluate((b) => (window as unknown as Held).button(b, false), b);
  await page.waitForTimeout(120);
};
const at = (page: Page, id: string) => expect(page.locator('#layer .cur')).toHaveAttribute('data-id', id);
const run = (page: Page) => page.evaluate(() => (JSON.parse(localStorage.getItem('ricotin.run') ?? 'null') as { run: Run } | null)?.run.mission ?? null);

async function open(page: Page, moment: 'lap' | 'medals'): Promise<void> {
  const g = campaignAt(moment, 1);
  await page.addInitScript(() => {
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), pad = { id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)', mapping: 'standard', index: 0, connected: true, axes: [0, 0, 0, 0], buttons };
    Object.assign(window, { button: (b: number, down: boolean) => { buttons[b]!.pressed = down; } });
    navigator.getGamepads = () => [pad] as unknown as Gamepad[];
  });
  await page.goto('/?blind');
  await page.evaluate((run) => {
    addEventListener('pagehide', (e) => e.stopImmediatePropagation(), true);
    localStorage.setItem('ricotin.run', JSON.stringify({ version: 1, open: true, owners: ['pad0'], run }));
  }, g.mode === 'campaign' ? g.run : null);
  await page.reload();
  await page.waitForTimeout(700);
  // It comes back paused, and the tank is taken with the button that confirms
  for (let i = 0; i < 3 && await page.locator('#layer .box.pause').count(); i++) { await press(page, A); await page.waitForTimeout(600); }
}

test('the lap is skipped, the medals come, and it goes on without an end', async ({ page }) => {
  await open(page, 'lap');
  await expect(page.locator('.mt-lap-title')).toBeVisible();
  await page.waitForTimeout(900);
  await press(page, A);
  await expect(page.locator('.mt-honour')).toHaveCount(1);
  await at(page, 'endless');
  await page.waitForTimeout(900);
  await press(page, A);
  await expect(page.locator('#layer .box.card')).toContainText('Endless 1');
  await expect(page.locator('#hud')).toContainText('Endless');
  await expect.poll(() => run(page)).toBe(41);
});

test('back to the title: the run is over, and the tank that has won shines from then on', async ({ page }) => {
  await open(page, 'medals');
  await expect(page.locator('.mt-earned')).toContainText('gold');
  await page.waitForTimeout(900);
  await press(page, RIGHT);
  await at(page, 'quit');
  await press(page, A);
  await expect(page.locator('#layer .box.title')).toBeVisible();
  expect(await run(page)).toBeNull();
  // Another evening
  await page.evaluate(() => localStorage.setItem('ricotin.setup', JSON.stringify({ tanks: ['t34'], battleTanks: ['t34'] })));
  await page.reload();
  await page.waitForTimeout(700);
  await press(page, A);
  await expect(page.locator('#layer .box.title')).toContainText('1 player');
  await press(page, A);
  const row = page.locator('button[data-id="coat0"]');
  await expect(row).toContainText('Gold');
  await expect(page.locator('#layer canvas.tank')).toHaveAttribute('data-coat', 'gold');
  await page.waitForTimeout(600);
  await press(page, DOWN);
  await at(page, 'coat0');
  await press(page, RIGHT);
  await expect(row).toContainText('Own paint');
  await expect(page.locator('#layer canvas.tank')).not.toHaveAttribute('data-coat', /./);
});
