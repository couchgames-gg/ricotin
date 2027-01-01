/** The two modes from title to end. Rounds are ended by taking a tank off the table in the kept game. */
import { expect, test as base, type Page } from '@playwright/test';
import type { Battle } from '../../core/battle';
import type { Run } from '../../core/run';
import { seen } from './pictures';

const test = base.extend<{ clean: void }>({
  clean: [async ({ page }, use) => {
    const wrong: string[] = [];
    page.on('pageerror', (e) => wrong.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') wrong.push(m.text()); });
    await page.addInitScript(() => {
      const pads: (null | { id: string; mapping: string; index: number; connected: boolean; axes: number[]; buttons: { pressed: boolean; value: number }[] })[] = [];
      Object.assign(window, {
        plug: (i: number) => { pads[i] = { id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)', mapping: 'standard', index: i, connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }; },
        button: (i: number, b: number, down: boolean) => { pads[i]!.buttons[b]!.pressed = down; },
      });
      navigator.getGamepads = () => pads.slice() as unknown as (Gamepad | null)[];
    });
    await use();
    expect(wrong).toEqual([]);
  }, { auto: true }],
});

const A = 0, START = 9, DOWN = 13, RIGHT = 15;
type Held = Window & { plug: (i: number) => void; button: (i: number, b: number, down: boolean) => void };
const plug = async (page: Page, i = 0) => { await page.evaluate((i) => (window as unknown as Held).plug(i), i); await page.waitForTimeout(150); };
async function tap(page: Page, b: number, i = 0): Promise<void> {
  await seen(page);
  for (const down of [true, false]) {
    await page.evaluate(([i, b, down]) => (window as unknown as Held).button(i as number, b as number, down as boolean), [i, b, down] as const);
    await page.waitForTimeout(100);
    await seen(page);
  }
}
/** What begins for everybody is held. Until this is there, because a slow page counts slowly. */
async function hold(page: Page, b: number, there: () => Promise<unknown>, i = 0): Promise<void> {
  const button = (down: boolean) => page.evaluate(([i, b, down]) => (window as unknown as Held).button(i as number, b as number, down as boolean), [i, b, down] as const);
  await button(true);
  await there();
  await button(false);
  await page.waitForTimeout(100);
}
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const heading = (page: Page, name: string | RegExp) => page.getByRole('heading', { name });
/** A screen that has just come up does not take a press at once, and one that has come by itself 0.8 seconds later */
const settle = (page: Page) => page.waitForTimeout(950);

const kept = <T>(page: Page, key: string) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? 'null') as unknown, key) as Promise<T>;
const battle = async (page: Page) => (await kept<{ battle: Battle } | null>(page, 'ricotin.battle'))?.battle;
const run = async (page: Page) => (await kept<{ run: Run } | null>(page, 'ricotin.run'))?.run;
const atBattle = (page: Page, phase: string) => expect.poll(async () => (await battle(page))?.phase, { timeout: 30000 }).toBe(phase);

/** Takes the tank of a seat off the table: the game is loaded again with it gone, and waits in the pause */
async function hit(page: Page, key: 'ricotin.battle' | 'ricotin.run', seat: number): Promise<void> {
  // A running game writes itself every moment: it is changed while it waits
  await page.keyboard.press('Escape');
  await expect(heading(page, 'Pause')).toBeVisible();
  await page.evaluate(([key, seat]) => {
    const saved = JSON.parse(localStorage.getItem(key as string)!) as { battle?: Battle; run?: Run };
    const world = (saved.battle ?? saved.run)!.world, tank = saved.battle ? world.tanks[seat as number]! : world.tanks.find((t) => t.seat === seat)!;
    tank.alive = false;
    localStorage.setItem(key as string, JSON.stringify(saved));
    // Leaving would write the game that is being replaced over this one
    addEventListener('pagehide', (e) => e.stopImmediatePropagation(), true);
  }, [key, seat] as const);
  await page.reload();
  await expect(heading(page, 'Pause')).toBeVisible();
}

const phaseOf = async (page: Page) => (await battle(page))?.phase ?? '';
/** Ends rounds by hitting the bot until somebody has won. A bot may win one before that, so they are not counted. */
async function fightItOut(page: Page, goOn: () => Promise<unknown>, choose: () => Promise<unknown>): Promise<number> {
  let choices = 0;
  for (let i = 0; i < 12; i++) {
    await expect.poll(() => phaseOf(page), { timeout: 30000 }).toMatch(/card|ready|play|clear|down/);
    await hit(page, 'ricotin.battle', 1);
    await goOn();
    await expect.poll(() => phaseOf(page), { timeout: 30000 }).toMatch(/^(pick|won|)$/);
    // A battle that is over is not kept any more
    if ((await phaseOf(page)) !== 'pick') return choices;
    await expect(heading(page, 'Choose an improvement')).toBeVisible();
    await settle(page);
    await choose();
    choices++;
    await expect.poll(() => phaseOf(page), { timeout: 30000 }).not.toBe('pick');
  }
  throw new Error('the battle never ends');
}

test('a whole battle against a bot, with choices between the rounds', async ({ page }) => {
  test.slow();
  await page.goto('/?blind&seed=2');
  await button(page, /^Battle/).click();
  await button(page, 'Start').click();
  const builds: string[] = [];
  const choices = await fightItOut(page, () => button(page, 'Go on').click(), async () => {
    builds.push(JSON.stringify((await battle(page))!.seats[0]!.build));
    await page.keyboard.down('Space');
    await expect.poll(async () => JSON.stringify((await battle(page))!.seats[0]!.build)).not.toBe(builds[builds.length - 1]);
    await page.keyboard.up('Space');
  });
  expect(choices).toBeGreaterThanOrEqual(2);
  await expect(heading(page, / wins$/)).toBeVisible();
  await button(page, 'Again').click();
  await expect.poll(async () => (await battle(page))?.round).toBe(1);
});

test('a reload in the middle of a battle brings it back as it was, paused', async ({ page }) => {
  await page.goto('/?blind&seed=3');
  await button(page, /^Battle/).click();
  await button(page, 'Start').click();
  await atBattle(page, 'play');
  await page.reload();
  await expect(heading(page, 'Pause')).toBeVisible();
  const held = JSON.stringify(await battle(page));
  await page.reload();
  await expect(heading(page, 'Pause')).toBeVisible();
  expect(JSON.stringify(await battle(page))).toBe(held);
  await button(page, 'Go on').click();
  await expect.poll(async () => (await battle(page))!.t).not.toBe((JSON.parse(held) as Battle).t);
});

test('two devices choose at the same time, each on their own card', async ({ page }) => {
  await page.goto('/?blind&seed=4');
  await button(page, /^Battle/).click();
  await plug(page);
  await tap(page, A);
  await expect(page.locator('.card[data-seat]')).toHaveCount(2);
  await button(page, /^(Start|Waiting)/).click();
  await expect.poll(async () => (await battle(page))?.round).toBe(1);
  await hit(page, 'ricotin.battle', 1);
  await plug(page);
  await button(page, 'Go on').click();
  await tap(page, A);
  await expect(heading(page, 'Choose an improvement')).toBeVisible({ timeout: 30000 });
  await expect(page.locator('.card.pick')).toHaveCount(2);
  const builds = async () => (await battle(page))!.seats.map((s) => JSON.stringify(s.build));
  const before = await builds();
  await settle(page);
  await tap(page, DOWN);
  await tap(page, A);
  await expect.poll(async () => (await builds())[1]).not.toBe(before[1]);
  expect((await builds())[0]).toBe(before[0]);
  // One press takes the last one as well. The bar runs, and it goes on by itself.
  const phase = async () => (await battle(page))!.phase;
  expect(await phase()).toBe('pick');
  await page.keyboard.press('Space', { delay: 60 });
  await expect(page.getByText('It goes on')).toBeVisible();
  await expect.poll(async () => (await builds())[0]).not.toBe(before[0]);
  await expect.poll(phase).not.toBe('pick');
  await expect(page.locator('.card.pick')).toHaveCount(0);
});

test('a controller alone, from the title to the end of a battle and back', async ({ page }) => {
  test.slow();
  await page.goto('/?blind&seed=5');
  await plug(page);
  await tap(page, A);
  await expect(page.getByText('1 player')).toBeVisible();
  await tap(page, RIGHT);
  await settle(page);
  await tap(page, A);
  await expect(heading(page, 'Battle')).toBeVisible();
  await settle(page);
  await hold(page, START, () => expect.poll(async () => (await battle(page))?.round).toBe(1));
  const choices = await fightItOut(page, async () => { await plug(page); await tap(page, START); }, () => tap(page, A));
  expect(choices).toBeGreaterThanOrEqual(2);
  await expect(heading(page, / wins$/)).toBeVisible();
  await settle(page);
  await tap(page, RIGHT);
  await tap(page, RIGHT);
  await tap(page, A);
  await expect(button(page, /^Campaign/)).toBeVisible();
  await expect(button(page, /^Go on/)).toHaveCount(0);
});

test('on easy the campaign goes on after many losses', async ({ page }) => {
  test.slow();
  await page.goto('/?blind&seed=6');
  await button(page, /^Campaign/).click();
  await button(page, /Difficulty/).click({ position: { x: 20, y: 10 } });
  await button(page, 'Start').click();
  await expect.poll(async () => (await run(page))?.difficulty).toBe('easy');
  for (let i = 1; i <= 5; i++) {
    await expect.poll(async () => ['card', 'ready', 'play'].includes((await run(page))!.phase), { timeout: 30000 }).toBe(true);
    await hit(page, 'ricotin.run', 0);
    await button(page, 'Go on').click();
    await expect.poll(async () => (await run(page))?.lost, { timeout: 30000 }).toBe(i);
  }
  await expect.poll(async () => (await run(page))!.phase, { timeout: 30000 }).toBe('play');
  expect((await run(page))!.lives).toBeGreaterThan(0);
});
