/**
 * Nothing is cut off, covered, outside of the picture or too pale, on any page: docs/surfaces.md of Couchgames. Shown is always the
 * worst there is, see fullest.ts. What is found and may stay is in known.ts.
 */
import { expect, test as base, type Frame, type Page } from '@playwright/test';
import { openLobby, surfaceText, Surfaces, type TestLobby } from 'couchgames-sdk/playwright';
import { rulesNow } from '../../deploy/rules.mjs';
import { startServer, type Running } from '../../server/server';
import type { Game } from '../../app/game';
import { NAMES, battleAt, campaignAt, kept, setupFor } from './fullest';
import { KNOWN, LETTERS, TARGETS } from './known';

const PORT = Number(process.env.E2E_PORT) || 5330, GAME = `http://localhost:${PORT}/?${process.env.SHOTS_3D ? '3d' : 'blind'}&seed=1`;
const SCREENS = [[1280, 720], [1920, 1080], [3840, 2160]] as const, PHONES = [[360, 560], [560, 360]] as const, LAPTOPS = [[1280, 720], [1920, 1080]] as const;
/** From the couch, in a hand, or by somebody who sits in front of it */
type Seen = keyof typeof LETTERS;
const LANGUAGES = ['de', 'en'] as const;

/** The exceptions of a test, checked at its end */
const test = base.extend<{ surfaces: Surfaces }>({
  surfaces: async ({}, use, info) => {
    const name = info.titlePath.slice(1).join(' ');
    const surfaces = new Surfaces(KNOWN.map(({ needed, ...e }) => ({ ...e, ...(!needed.some((part) => name.includes(part)) && { sometimes: true }) })));
    await use(surfaces);
    expect.soft(surfaceText(surfaces.unused())).toBe('');
  },
});

type Holding = Window & { real?: Window['requestAnimationFrame']; held?: FrameRequestCallback };
/**
 * Looks at a device at every size that counts for it. The game stands still meanwhile: its own loop waits, that of the check goes on.
 * With SHOTS=folder every page is kept as a picture. With SHOTS_3D=1 as well the table and the tanks are in it, which takes long, so only at the
 * first size.
 */
async function look(lobby: TestLobby, surfaces: Surfaces, what: string, who = 'screen'): Promise<void> {
  const screen = who === 'screen';
  await lookAt(lobby.page(who), await lobby.frame(who), surfaces, what, screen ? 'screen' : 'phone', screen ? SCREENS : PHONES);
}
async function lookAt(page: Page, frame: Page | Frame, surfaces: Surfaces, what: string, as: Seen, sizes: readonly (readonly [number, number])[]): Promise<void> {
  for (const [width, height] of process.env.SHOTS_3D ? sizes.slice(0, 1) : sizes) {
    await page.setViewportSize({ width, height });
    // As it is once its buttons count, before that they are pale
    await expect(frame.locator('#layer [data-late][aria-disabled]')).toHaveCount(0);
    await frame.evaluate(async () => {
      const w = window as Holding, real = (w.real = window.requestAnimationFrame);
      const pictures = (n: number) => new Promise<void>((done) => { const next = (): void => { if (n--) real(next); else done(); }; next(); });
      await pictures(4);
      window.requestAnimationFrame = (f) => (f.name === 'loop' ? ((w.held = f), 0) : real(f));
      await pictures(2);
    });
    const { findings } = await surfaces.look(frame, { as: as === 'screen' ? as : 'phone', text: LETTERS[as], target: TARGETS[as], name: `${what}, ${width} x ${height}` });
    expect.soft(surfaceText(findings)).toBe('');
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${what.replace(/\W+/g, '-')}-${width}.png` });
    await frame.evaluate(() => {
      const { real, held } = window as Holding;
      window.requestAnimationFrame = real!;
      if (held) requestAnimationFrame(held);
    });
  }
}
const button = (lobby: TestLobby, id: string, who?: string) => lobby.game(who).locator(`#layer button[data-id="${id}"]`);
/** A page that has just come up does not take a press at once */
const press = async (lobby: TestLobby, id: string, who?: string): Promise<void> => {
  await expect(button(lobby, id, who)).toBeVisible();
  await lobby.page(who).waitForTimeout(550);
  await (who ? button(lobby, id, who).tap() : button(lobby, id).click());
};
const box = (lobby: TestLobby, name: string, who?: string) => expect(lobby.game(who).locator(`#layer .box.${name}`)).toBeVisible();

// ---- everybody at one screen, with their phones as controllers

for (const language of LANGUAGES) for (const people of [4, 5, 8]) {
  test.describe(`${people} people, ${language}`, () => {
    const all = NAMES.slice(0, people), what = (page: string): string => `${page}, ${people} people, ${language}`;
    let lobby: TestLobby;
    test.beforeEach(async ({ browser }) => { lobby = await openLobby(browser, { game: GAME, shared: language, language, people: all.map((name) => ({ name, input: 'controller' })) }); });
    test.afterEach(async () => { try { lobby.check(); } finally { await lobby.close(); } });
    /** Puts a game where the page keeps it, and loads the page again: it comes back paused, or at its end */
    async function show(...games: Game[]): Promise<void> {
      const frame = await lobby.frame(), ids = all.map((n) => lobby.idOf(n));
      await frame.evaluate((games) => {
        const visit = (JSON.parse(localStorage.getItem('ricotin.visits')!) as string[])[0]!;
        // Leaving would write the game that is being replaced over this one
        for (const type of ['pagehide', 'visibilitychange']) addEventListener(type, (e) => e.stopImmediatePropagation(), true);
        for (const mode of ['', '.battle']) localStorage.removeItem(`ricotin.visit.${visit}${mode}`);
        for (const g of games) localStorage.setItem(`ricotin.visit.${visit}${g.battle ? '.battle' : ''}`, JSON.stringify(g));
        // The page that is left would write its own game over these
        Storage.prototype.setItem = () => {};
      }, games.map((g) => kept(g, ids)));
      await lobby.reload();
    }

    test('at one screen: before a game', async ({ surfaces }) => {
      await look(lobby, surfaces, what('title'));
      if (people <= 4) {
        await press(lobby, 'campaign');
        await look(lobby, surfaces, what('setup of a campaign'));
        await press(lobby, 'back');
      }
      await (await lobby.frame()).evaluate((setup) => localStorage.setItem('ricotin.setup', JSON.stringify(setup)), setupFor(people));
      // With more than four a campaign was begun by fewer, and waits
      await show(battleAt('card', people), campaignAt('card', Math.min(people, 4)));
      await press(lobby, 'quit');
      await look(lobby, surfaces, what('title with games to go on with'));
      await press(lobby, 'battle');
      await look(lobby, surfaces, what('setup of a battle'));
      await press(lobby, 'start');
      await box(lobby, 'ask');
      await look(lobby, surfaces, what('start over'));
    });
    test('at one screen: a battle', async ({ surfaces }) => {
      await show(battleAt('card', people));
      await look(lobby, surfaces, what('pause of a battle'));
      await press(lobby, 'go');
      await box(lobby, 'card');
      await look(lobby, surfaces, what('card of a battle'));
      await show(battleAt('play', people));
      await press(lobby, 'go');
      await expect(lobby.game().locator('#hud .warning')).toBeVisible();
      await look(lobby, surfaces, what('playing a battle'));
      await show(battleAt('pick', people));
      await press(lobby, 'go');
      await box(lobby, 'pick');
      await look(lobby, surfaces, what('improvements in a battle'));
      await show(battleAt('clear', people));
      await press(lobby, 'go');
      await expect(lobby.game().locator('#layer .say')).toBeVisible();
      await look(lobby, surfaces, what('end of a round'));
      await show(battleAt('end', people));
      await box(lobby, 'end');
      await look(lobby, surfaces, what('end of a battle'));
    });
    if (people <= 4) test('at one screen: a campaign', async ({ surfaces }) => {
      await show(campaignAt('card', people));
      await press(lobby, 'go');
      await box(lobby, 'card');
      await look(lobby, surfaces, what('card of a campaign'));
      await show(campaignAt('play', people));
      await press(lobby, 'go');
      await expect(lobby.game().locator('#hud .seat')).toHaveCount(people);
      await look(lobby, surfaces, what('playing a campaign'));
      await show(campaignAt('pick', people));
      await press(lobby, 'go');
      await box(lobby, 'pick');
      await look(lobby, surfaces, what('improvements in a campaign'));
      await show(campaignAt('end', people));
      await box(lobby, 'end');
      await look(lobby, surfaces, what('end of a campaign'));
      // It only lasts seconds, so it is not looked at in every size
      await show(campaignAt('lap', people));
      await press(lobby, 'go');
      await box(lobby, 'lap');
      await lookAt(lobby.page('screen'), await lobby.frame('screen'), surfaces, what('the last lap'), 'screen', LAPTOPS.slice(0, 1));
      await show(campaignAt('medals', people));
      await press(lobby, 'go');
      await expect(lobby.game().locator('.mt-honour')).toHaveCount(people);
      await look(lobby, surfaces, what('the medals'));
      await press(lobby, 'endless');
      await box(lobby, 'card');
    });
  });
}

// ---- without a lobby

for (const language of LANGUAGES) test.describe(`alone, ${language}`, () => {
  test.use({ locale: language });
  const id = (page: Page, name: string) => page.locator(`#layer button[data-id="${name}"]`);
  async function through(page: Page, surfaces: Surfaces, as: Seen, sizes: readonly (readonly [number, number])[], press: 'click' | 'tap'): Promise<void> {
    const see = (what: string) => lookAt(page, page, surfaces, `${what}, alone, ${language}`, as, sizes), go = async (name: string) => { await page.waitForTimeout(550); await id(page, name)[press](); };
    await page.setViewportSize({ width: sizes[0]![0], height: sizes[0]![1] });
    await page.goto(GAME);
    await expect(id(page, 'battle')).toBeVisible();
    await see('title');
    await go('battle');
    await see('setup of a battle');
    await go('start');
    await expect(page.locator('.box.card')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(id(page, 'go')).toBeVisible();
    await see('pause');
  }
  test('without a lobby, at a laptop', async ({ page, surfaces }) => through(page, surfaces, 'laptop', LAPTOPS, 'click'));
  test.describe(() => {
    test.use({ hasTouch: true, isMobile: true });
    test('without a lobby, on a phone', async ({ page, surfaces }) => through(page, surfaces, 'phone', PHONES, 'tap'));
  });
  test('map table parts page', async ({ page, surfaces }) => {
    await page.setViewportSize({ width: LAPTOPS[0]![0], height: LAPTOPS[0]![1] });
    await page.goto(`http://localhost:${PORT}/parts.html?lang=${language}`);
    await expect(page.locator('#parts h1').first()).toBeVisible();
    await lookAt(page, page, surfaces, `map table parts, ${language}`, 'laptop', LAPTOPS);
  });
});

// ---- a device each

let server: Running;
test.describe('online', () => {
  test.beforeAll(async () => { server = await startServer({ at: PORT + 3, build: 'test', version: rulesNow(), origins: [`http://localhost:${PORT}`], watchdog: false }); });
  test.afterAll(async () => { await server?.close(); });

  for (const language of LANGUAGES) for (const people of [4, 5, 8]) {
    test(`${people} people, ${language}, a phone of somebody who leads and of somebody who does not`, async ({ browser, surfaces }) => {
      const all = NAMES.slice(0, people), [host, other, laptop] = all as [string, string, string], what = (page: string): string => `${page}, ${people} people, ${language}`;
      const lobby = await openLobby(browser, {
        game: GAME, mode: 'own', shared: language, language,
        // Two phones, and everybody else at a laptop, but with more than four the last one has a phone as well
        people: all.map((name, i) => (i < 2 || (people > 4 && i === people - 1) ? { name, input: 'touch' } : { name, input: 'controller', pad: i - 2, ...(i > 2 && { with: laptop }) })),
      });
      const both = async (page: string): Promise<void> => {
        await look(lobby, surfaces, what(`${page}, host`), host);
        await look(lobby, surfaces, what(`${page}, guest`), other);
        // Several at one device look at it like at the screen for all
        if (people > 5) await lookAt(lobby.page(laptop), await lobby.frame(laptop), surfaces, what(`${page}, one device for ${people - 3}`), 'screen', SCREENS);
      };
      const { visit } = (lobby as unknown as { running: { evening: { visit: string } } }).running.evening, room = () => server.room(visit)!;
      let onCard: { t: number } | null = null;
      // It would be over before every device was looked at
      const staying = setInterval(() => { if (onCard) onCard.t = 0; }, 200);
      /** The room goes on with this game. Who sits where comes a moment later, as it can on any line: then a picture is drawn without it. */
      const show = (g: Game): void => {
        const r = room() as unknown as { game: Game; stage: string; owners: string[]; world: unknown; dirty: boolean; announce?: () => void };
        r.announce = () => {};
        setTimeout(() => { delete r.announce; }, 300);
        Object.assign(r, { game: g, stage: 'play', owners: kept(g, all.map((n) => lobby.idOf(n))).owners, world: null, dirty: true });
        const core = g.mode === 'campaign' ? g.run : g.battle;
        onCard = core.phase === 'card' ? core : null;
      };
      try {
        // Otherwise the laptop makes the steps of the game, and the room could not be changed here
        for (const who of [host, other, laptop]) {
          await (await lobby.frame(who)).evaluate(() => localStorage.setItem('ricotin.direct', 'false'));
          await lobby.reload(who);
        }
        await both('title');
        if (people <= 4) {
          await press(lobby, 'campaign', host);
          await both('setup of a campaign');
          await press(lobby, 'back', host);
        }
        await press(lobby, 'battle', host);
        (room() as unknown as { setup: unknown }).setup = setupFor(people);
        await both('setup of a battle');
        show(battleAt('card', people));
        await both('card of a battle');
        show(battleAt('play', people));
        await both('playing a battle');
        show(battleAt('pick', people));
        await both('improvements in a battle');
        show(battleAt('end', people));
        await both('end of a battle');
        show(campaignAt('card', Math.min(people, 4)));
        // The third and the fourth play at the laptop, whoever else sits there looks on
        await expect(lobby.game(laptop).locator('#layer .box.card .mt-yours')).toHaveText(all.slice(2, 4).map((name) => new RegExp(name)));
        await both('card of a campaign');
        show(campaignAt('pick', Math.min(people, 4)));
        await both('building in a campaign');
        // The guest is one of the four, whoever comes later looks on
        show(campaignAt('play', Math.min(people, 4)));
        await both('playing a campaign');
        if (people > 4) await look(lobby, surfaces, what('looking on at a campaign'), all[people - 1]);
        await lobby.game(host).locator('#thumbs .pause').tap();
        await box(lobby, 'pause', other);
        await both('pause');
        await lobby.game(host).locator('button[data-id="go"]').tap();
        show(campaignAt('end', Math.min(people, 4)));
        await both('end of a campaign');
        show(campaignAt('medals', Math.min(people, 4)));
        await both('the medals');
        lobby.check();
      } finally { clearInterval(staying); await lobby.close(); }
    });
  }
});
