/** The menus and the line at the top on phones and tablets: everything can be read, reached and tapped with a finger. */
import { expect, test as base, type Page } from '@playwright/test';
import type { Battle } from '../../core/battle';
import type { Run } from '../../core/run';

const test = base.extend<{ clean: void }>({
  clean: [async ({ page }, use) => {
    const wrong: string[] = [];
    page.on('pageerror', (e) => wrong.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') wrong.push(m.text()); });
    await use();
    expect(wrong).toEqual([]);
  }, { auto: true }],
});

/** Phones lying and upright, a large and a small one of each, and a tablet */
const SIZES = [[844, 390], [640, 320], [390, 844], [360, 560], [1024, 768]] as const;
/** German has the longest texts */
const LANGUAGES = ['de-DE', 'en-US'] as const;

/** By their id: the same in every language */
const id = (page: Page, name: string) => page.locator(`#layer button[data-id="${name}"]`);
/** A screen that has just come up does not take a press at once */
const settle = (page: Page) => page.waitForTimeout(650);

/** With SHOTS=folder every screen is kept as a picture */
async function picture(page: Page, name: string): Promise<void> {
  const size = page.viewportSize()!, language = await page.evaluate(() => navigator.language);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${size.width}x${size.height}-${language.slice(0, 2)}-${name}.png` });
}

/** Every button of the screen can be brought into the window, is high enough for a finger and is what a tap there hits */
async function usable(page: Page, name: string): Promise<void> {
  await settle(page);
  await picture(page, name);
  const wrong = await page.evaluate(() => {
    const found: string[] = [], box = document.querySelector<HTMLElement>('#layer > .box');
    const inside = (r: DOMRect): boolean => r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1;
    if (box && !inside(box.getBoundingClientRect())) found.push('the box reaches out of the window');
    if (box && box.scrollWidth > box.clientWidth + 1) found.push(`the box is cut off at the side: ${box.scrollWidth} in ${box.clientWidth}`);
    for (const b of Array.from(document.querySelectorAll<HTMLButtonElement>('#layer button, #way:not([hidden])'))) {
      b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const r = b.getBoundingClientRect(), what = b.dataset.id ?? b.id;
      if (!inside(r)) found.push(`${what} is not in the window`);
      if (r.height < 43.5) found.push(`${what} is ${r.height} high`);
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (!b.contains(hit)) found.push(`${what} lies under ${hit?.className}`);
    }
    if (box) box.scrollTop = 0;
    if (document.body.scrollTop || document.documentElement.scrollTop || document.documentElement.scrollHeight > innerHeight + 1) found.push('the page scrolls');
    return found;
  });
  expect(wrong, name).toEqual([]);
}

/** Changes the kept game while it waits, and loads it again */
async function change(page: Page, key: 'ricotin.run' | 'ricotin.battle', how: 'round' | 'match' | 'over'): Promise<void> {
  await page.keyboard.press('Escape');
  await expect(id(page, 'go')).toBeVisible();
  await page.evaluate(([key, how]) => {
    const saved = JSON.parse(localStorage.getItem(key!)!) as { battle?: Battle; run?: Run };
    const world = (saved.battle ?? saved.run)!.world;
    // Whoever has to stay is brought back, and nothing that is on its way decides otherwise
    for (const tank of world.tanks) tank.alive = how === 'over' ? tank.id < 100 : tank.id === 100;
    if (how === 'over') for (const seat of saved.run!.seats) seat.out = true;
    world.shells = [];
    world.mines = [];
    if (how === 'match') saved.battle!.wins[0] = saved.battle!.need - 1;
    localStorage.setItem(key!, JSON.stringify(saved));
    // Leaving would write the game that is being replaced over this one
    addEventListener('pagehide', (e) => e.stopImmediatePropagation(), true);
  }, [key, how] as const);
  await page.reload();
  await id(page, 'go').tap();
}
const phase = (page: Page, key: string) => page.evaluate((key) => {
  const saved = JSON.parse(localStorage.getItem(key) ?? 'null') as { battle?: Battle; run?: Run } | null;
  return (saved?.battle ?? saved?.run)?.phase ?? '';
}, key);
const reach = (page: Page, key: string, what: string) => expect.poll(() => phase(page, key), { timeout: 30_000 }).toBe(what);

for (const locale of LANGUAGES) for (const [width, height] of SIZES) {
  test.describe(`${width} x ${height}, ${locale}`, () => {
    test.use({ locale, viewport: { width, height }, hasTouch: true, isMobile: true });

    test('title, campaign, card, pause and the end', async ({ page }) => {
      await page.goto('/?blind&seed=1');
      await expect(id(page, 'campaign')).toBeVisible();
      await usable(page, '1-title');
      await expect(page.locator('#layer .by-touch')).toBeVisible();
      await expect(page.locator('#layer .by-keys').first()).toBeHidden();
      await expect(page.locator('#layer .join')).toBeHidden();
      await id(page, 'campaign').tap();
      await usable(page, '2-setup-campaign');
      await id(page, 'difficulty').tap();
      await usable(page, '2-setup-campaign-hardcore');
      await id(page, 'shield').tap();
      await usable(page, '2-setup-campaign-shield');
      await id(page, 'start').tap();
      await expect(page.locator('.box.card')).toBeVisible();
      await usable(page, '3-card');
      await reach(page, 'ricotin.run', 'play');
      await picture(page, '4-play-campaign');
      await page.keyboard.press('Escape');
      await expect(id(page, 'go')).toBeVisible();
      await usable(page, '5-pause');
      // Two with controllers that are alike, and the page was loaded again
      await page.evaluate(() => {
        const saved = JSON.parse(localStorage.getItem('ricotin.run')!) as { run: Run; owners: string[]; kinds: string[]; page?: string };
        saved.run.seats.push(JSON.parse(JSON.stringify(saved.run.seats[0])) as Run['seats'][number]);
        Object.assign(saved, { owners: ['pad0', 'pad1'], kinds: ['x', 'x'], page: '' });
        localStorage.setItem('ricotin.run', JSON.stringify(saved));
        addEventListener('pagehide', (e) => e.stopImmediatePropagation(), true);
      });
      await page.reload();
      await expect(id(page, 'absent')).toBeVisible();
      await usable(page, '5-sort');
      for (let n = 0; n < 2; n++) { await id(page, 'absent').tap(); await page.waitForTimeout(100); }
      await expect(id(page, 'go')).toBeVisible();
      await id(page, 'quit').tap();
      await expect(id(page, 'resume-campaign')).toBeVisible();
      await usable(page, '6-title-kept');
      await id(page, 'campaign').tap();
      await settle(page);
      await id(page, 'start').tap();
      await expect(id(page, 'keep')).toBeVisible();
      await usable(page, '7-ask');
      await id(page, 'restart').tap();
      await reach(page, 'ricotin.run', 'play');
      await change(page, 'ricotin.run', 'over');
      await expect(id(page, 'again')).toBeVisible({ timeout: 30_000 });
      await usable(page, '8-end-campaign');
    });

    test('battle: teams, map, choosing between rounds and the end', async ({ page }) => {
      await page.goto('/?blind&seed=2');
      await id(page, 'battle').tap();
      await usable(page, '2-setup-battle');
      await id(page, 'map').tap();
      await id(page, 'shield').tap();
      await id(page, 'addbot').tap();
      await id(page, 'addbot').tap();
      await usable(page, '2-setup-battle-five');
      await id(page, 'start').tap();
      await expect(page.locator('.box.card')).toBeVisible();
      await usable(page, '3-card-battle');
      await reach(page, 'ricotin.battle', 'play');
      await picture(page, '4-play-battle');
      await change(page, 'ricotin.battle', 'round');
      await expect(page.locator('.box.pick')).toBeVisible({ timeout: 30_000 });
      await usable(page, '9-pick');
      await page.locator('#layer button.offer').first().tap();
      await reach(page, 'ricotin.battle', 'play');
      await change(page, 'ricotin.battle', 'match');
      await expect(id(page, 'change')).toBeVisible({ timeout: 30_000 });
      await usable(page, '8-end-battle');
      await id(page, 'quit').tap();
      await expect(id(page, 'campaign')).toBeVisible();
    });
  });
}
