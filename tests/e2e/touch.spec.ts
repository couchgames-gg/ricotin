/** Playing with nothing but fingers, on a phone held sideways. Several of them at once go through the debugger of the browser. */
import { expect, test, type Browser, type Page } from '@playwright/test';
import type { Run } from '../../core/run';

interface Saved { run: Run; owners: string[] }
interface Point { x: number; y: number }
const SIDEWAYS = { width: 844, height: 390 };

const saved = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('ricotin.run') ?? 'null') as Saved | null);
const run = async (page: Page) => (await saved(page))!.run;
const me = async (page: Page) => (await run(page)).world.tanks.find((x) => x.seat === 0)!;
/** Those of the own tank: the enemies shoot too */
const shells = async (page: Page) => {
  const { tanks, shells: all } = (await run(page)).world, own = tanks.find((x) => x.seat === 0)!.id;
  return all.filter((s) => s.owner === own).length;
};
const heading = (page: Page, name: string) => page.getByRole('heading', { name });

/** Two fingers of one hand or one of each */
class Hand {
  private readonly points = new Map<number, Point>();
  private constructor(private readonly send: (type: string, touchPoints: object[]) => Promise<unknown>) {}
  static async on(page: Page): Promise<Hand> {
    const cdp = await page.context().newCDPSession(page);
    return new Hand((type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints } as never));
  }
  private all(): object[] { return Array.from(this.points, ([id, p]) => ({ id, ...p })); }
  async down(id: number, x: number, y: number): Promise<void> {
    this.points.set(id, { x, y });
    await this.send('touchStart', this.all());
  }
  /** By this much from where it is */
  async drag(id: number, dx: number, dy: number): Promise<void> {
    const from = this.points.get(id)!;
    for (const k of [0.5, 1]) {
      this.points.set(id, { x: from.x + dx * k, y: from.y + dy * k });
      await this.send('touchMove', this.all());
    }
  }
  /** Only this one, the others stay */
  async up(id: number): Promise<void> {
    const p = this.points.get(id)!;
    await this.send('touchEnd', [{ id, ...p }]);
    this.points.delete(id);
  }
  async cancel(): Promise<void> {
    this.points.clear();
    await this.send('touchCancel', []);
  }
  async on(id: number, page: Page, selector: string): Promise<void> {
    const b = (await page.locator(selector).boundingBox())!;
    await this.down(id, b.x + b.width / 2, b.y + b.height / 2);
  }
}

let errors: string[] = [];
test.beforeEach(() => { errors = []; });
test.afterEach(() => expect(errors).toEqual([]));

async function phone(browser: Browser, viewport = SIDEWAYS, path = '/?blind&seed=1'): Promise<{ page: Page; hand: Hand }> {
  const context = await browser.newContext({ viewport, hasTouch: true, isMobile: true, deviceScaleFactor: 2, locale: 'en-US' });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(path);
  return { page, hand: await Hand.on(page) };
}
/** Title, the page for setting up, and off: all by tapping */
async function campaign(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^Campaign/ }).tap();
  await page.getByRole('button', { name: 'Start', exact: true }).tap();
  await expect.poll(async () => (await saved(page))?.run.phase, { timeout: 60_000 }).toBe('play');
}

test('the campaign is started, driven and paused by touch', async ({ browser }) => {
  const { page, hand } = await phone(browser);
  await expect(page.locator('#thumbs')).toBeHidden();
  await campaign(page);
  await expect(page.locator('body')).toHaveClass(/\btouch\b/);
  await expect(page.locator('#thumbs .fire')).toBeVisible();
  expect((await saved(page))!.owners[0]).toBe('touch');
  // No tap on the way was taken for a mouse shot
  expect(await shells(page)).toBe(0);
  for (const button of ['fire', 'second', 'pause']) {
    const box = (await page.locator(`#thumbs .${button}`).boundingBox())!;
    expect(Math.min(box.width, box.height), button).toBeGreaterThanOrEqual(48);
  }

  // Both thumbs: down with the left one, and the gun to the left with the right one
  const before = await me(page);
  await hand.down(1, 150, 250);
  await hand.drag(1, 0, 70);
  await hand.down(2, 600, 180);
  await hand.drag(2, -60, 0);
  await expect.poll(async () => (await me(page)).y).toBeGreaterThan(before.y + 0.4);
  await expect.poll(async () => Math.cos((await me(page)).horn)).toBeLessThan(-0.95);
  await expect(page.locator('#thumbs .walk')).toBeVisible();
  expect(await shells(page)).toBe(0);
  await hand.up(1);
  await hand.up(2);
  await expect(page.locator('#thumbs .walk')).toBeHidden();
  // The run is saved four times a second
  await page.waitForTimeout(400);
  const stopped = await me(page);
  await page.waitForTimeout(400);
  expect((await me(page)).y).toBeCloseTo(stopped.y, 1);

  await page.locator('#thumbs .pause').tap();
  await expect(heading(page, 'Pause')).toBeVisible();
  await expect(page.locator('#thumbs')).toBeHidden();
  await page.getByRole('button', { name: 'Go on' }).tap();
  await expect(page.locator('#thumbs .fire')).toBeVisible();

  // A key, and the controls are gone, the seat is the keyboard's
  await page.keyboard.press('KeyW');
  await expect(page.locator('#thumbs')).toBeHidden();
  await expect(page.locator('body')).not.toHaveClass(/\btouch\b/);
  await page.context().close();
});

test('a battle is set up, paused and left by tapping', async ({ browser }) => {
  const { page } = await phone(browser);
  await page.getByRole('button', { name: /^Battle/ }).tap();
  await page.getByRole('button', { name: 'Start', exact: true }).tap();
  await expect(page.locator('#thumbs .fire')).toBeVisible({ timeout: 60_000 });
  await page.locator('#thumbs .pause').tap();
  await expect(heading(page, 'Pause')).toBeVisible();
  // Nothing is marked as selected, there is no key that would press it
  await expect(page.locator('body')).not.toHaveClass(/\bsteer\b/);
  await page.getByRole('button', { name: 'To the title' }).tap();
  await expect(page.getByRole('button', { name: /^Go on: battle/ })).toBeVisible();
  await page.context().close();
});

/** Puts a run into the storage, as if it had been left there by somebody with a keyboard. Its enemies never shoot. */
async function left(page: Page, second?: 'rocket' | 'launcher'): Promise<void> {
  await page.evaluate(async (second) => {
    const path = '/core/run.ts', core = (await import(path)) as typeof import('../../core/run');
    const made = core.createRun(3, 1);
    made.phase = 'play';
    for (const x of made.world.tanks) if (x.seat < 0) { x.cool = x.mineIn = 1e9; }
    const own = made.world.tanks.find((x) => x.seat === 0)!;
    if (second) made.builds = [own.build = { ...own.build!, second }];
    localStorage.setItem('ricotin.run', JSON.stringify({ version: 1, open: true, owners: ['keys'], run: made }));
    // What is played now must not be written over it on the way out
    Storage.prototype.setItem = () => undefined;
  }, second);
  await page.reload();
}

test('one tap is one shot, holding keeps shooting, and the second button lays a mine', async ({ browser }) => {
  const { page, hand } = await phone(browser);
  await left(page);
  await page.getByRole('button', { name: 'Go on' }).tap();
  await expect(page.locator('#thumbs .second')).toHaveText('Mines');
  expect(await shells(page)).toBe(0);
  // Aim aslant without a shot: a shell that goes straight at a wall comes back to where it was fired
  await hand.down(2, 600, 180);
  await hand.drag(2, -45, -40);
  await hand.up(2);
  await expect.poll(async () => Math.cos((await me(page)).horn)).toBeLessThan(-0.6);
  expect(await shells(page)).toBe(0);
  // One tap, one shell. At the start of a mission the gun waits for half a second.
  await expect.poll(async () => (await me(page)).cool).toBeLessThanOrEqual(0);
  await hand.on(3, page, '#thumbs .fire');
  await hand.up(3);
  await expect.poll(() => shells(page), { intervals: [60] }).toBe(1);
  await page.waitForTimeout(150);
  expect(await shells(page)).toBeLessThanOrEqual(1);
  await expect.poll(() => shells(page), { intervals: [100] }).toBe(0);
  // Held, it goes on up to the two that a tank of the campaign begins with, and stops when the finger is taken away by the browser
  await hand.on(3, page, '#thumbs .fire');
  await expect.poll(() => shells(page), { intervals: [60] }).toBeGreaterThanOrEqual(2);
  await hand.cancel();
  await expect.poll(() => shells(page), { intervals: [100] }).toBe(0);
  await page.waitForTimeout(500);
  expect(await shells(page)).toBe(0);

  await hand.on(4, page, '#thumbs .second');
  await hand.up(4);
  await expect.poll(async () => (await run(page)).world.mines.length).toBe(1);

  // Back to the keyboard: it has the seat again and shoots
  await page.keyboard.press('Space');
  await expect(page.locator('#thumbs')).toBeHidden();
  await page.keyboard.press('Space');
  await expect.poll(() => shells(page), { intervals: [60] }).toBeGreaterThan(0);
  await page.context().close();
});

test('a game of the keyboard goes on by touch, and the right thumb steers the guided missile', async ({ browser }) => {
  const { page, hand } = await phone(browser);
  await left(page, 'rocket');
  await page.getByRole('button', { name: 'Go on' }).tap();
  await expect(page.locator('#thumbs .second')).toHaveText('Guided missile');
  await expect.poll(async () => (await saved(page))!.owners).toEqual(['touch']);
  // Away from the own tank first
  const rockets = async () => (await run(page)).world.rockets ?? [];
  await hand.down(2, 600, 180);
  await hand.drag(2, 0, -60);
  await expect.poll(async () => Math.sin((await me(page)).horn)).toBeLessThan(-0.95);
  await hand.up(2);
  await hand.on(3, page, '#thumbs .second');
  await hand.up(3);
  await expect.poll(async () => (await rockets()).length, { intervals: [50] }).toBe(1);
  await hand.down(2, 600, 180);
  await hand.drag(2, -60, 0);
  await expect.poll(async () => { const r = (await rockets())[0]; return r ? Math.cos(r.angle) : 0; }, { intervals: [50] }).toBeLessThan(-0.7);
  await page.context().close();
});

test('the grenade flies as far as its button has been held, and goes when the finger lets go', async ({ browser }) => {
  const { page, hand } = await phone(browser);
  await left(page, 'launcher');
  await page.getByRole('button', { name: 'Go on' }).tap();
  const button = page.locator('#thumbs .second');
  await expect(button).toHaveText('Grenade');
  const lobs = async () => (await run(page)).world.lobs ?? [];
  await hand.on(3, page, '#thumbs .second');
  await expect.poll(async () => (await me(page)).hold ?? 0, { intervals: [50] }).toBeGreaterThan(0.5);
  expect(await lobs()).toHaveLength(0);
  await hand.up(3);
  await expect.poll(async () => (await lobs()).length, { intervals: [50] }).toBe(1);
  const [lob] = await lobs(), own = await me(page);
  // A tap would be 1.6 tiles
  expect(Math.hypot(lob!.x - own.x, lob!.y - own.y)).toBeGreaterThan(2);
  expect(own.rocketIn).toBeGreaterThan(5);
  await page.context().close();
});
