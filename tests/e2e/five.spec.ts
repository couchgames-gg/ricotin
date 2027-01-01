/** More than four people at one screen, each with a phone as their controller: a battle of five, and a fifth who comes into a campaign */
import { expect, test } from '@playwright/test';
import { openLobby, type TestLobby } from 'couchgames-sdk/playwright';
import type { Battle } from '../../core/battle';
import type { Run } from '../../core/run';

const PORT = Number(process.env.E2E_PORT) || 5330, GAME = `http://localhost:${PORT}/?blind&seed=1`;
const FIVE = ['Ada', 'Bruno', 'Cleo', 'Dora', 'Emil'], phone = (name: string) => ({ name, input: 'controller' as const });
const open = (browser: Parameters<typeof openLobby>[0], names: string[]) => openLobby(browser, { game: GAME, shared: 'en', language: 'en', people: names.map(phone) });
const button = (lobby: TestLobby, id: string) => lobby.game().locator(`#layer button[data-id="${id}"]`);
/** The button that is selected, pressed by the phone of the host. A page that has just come up does not take a press at once. */
async function press(lobby: TestLobby, id: string): Promise<void> {
  await expect(button(lobby, id)).toBeVisible();
  await lobby.page().waitForTimeout(550);
  if (!(await button(lobby, id).evaluate((b) => b.classList.contains('cur')))) await button(lobby, id).hover();
  await button(lobby, id).click();
}
interface Kept { battle?: Battle; run?: Run; owners: string[] }
/** The game as the page keeps it, four times a second */
const kept = async (lobby: TestLobby, mode: '' | '.battle'): Promise<Kept> => (await lobby.frame()).evaluate((mode) => {
  const visit = (JSON.parse(localStorage.getItem('ricotin.visits')!) as string[])[0]!;
  return JSON.parse(localStorage.getItem(`ricotin.visit.${visit}${mode}`)!) as never;
}, mode);
const battle = async (lobby: TestLobby): Promise<Battle> => (await kept(lobby, '.battle')).battle!;

test('no name lies half under the card of a mission: those wait until it is gone', async ({ browser }) => {
  const lobby = await open(browser, FIVE.slice(0, 4)), names = lobby.game().locator('#names span:visible'), card = lobby.game().locator('#layer .box.card .mt-tray');
  try {
    await press(lobby, 'campaign');
    await expect(button(lobby, 'start')).toBeVisible();
    await lobby.page().waitForTimeout(550);
    lobby.hold('Ada', { buttons: ['start'] });
    // Two of the first mission start in the middle, behind the card
    await expect(card).toBeVisible();
    lobby.hold('Ada');
    const seen = await (await lobby.frame()).evaluate(() => {
      const edges = (e: Element) => e.getBoundingClientRect(), c = edges(document.querySelector('#layer .box.card .mt-tray')!);
      return Array.from(document.querySelectorAll<HTMLElement>('#names span')).map((e) => {
        const r = edges(e);
        return { under: r.right > c.left && r.left < c.right && r.bottom > c.top && r.top < c.bottom, visible: getComputedStyle(e).visibility === 'visible' };
      });
    });
    expect(seen).toHaveLength(4);
    expect(seen.some((n) => n.under)).toBe(true);
    expect(seen.filter((n) => n.under && n.visible)).toEqual([]);
    await expect(card).toBeHidden();
    await expect(names).toHaveCount(4);
  } finally { await lobby.close(); }
});

test('five people play a battle at one screen: everybody chooses, finds and drives their own tank, and is back after a reload', async ({ browser }) => {
  const lobby = await open(browser, FIVE), ids = FIVE.map((n) => lobby.idOf(n));
  try {
    // The campaign has no room for five and says so, the battle is what is selected
    await expect(button(lobby, 'campaign')).toBeDisabled();
    await expect(button(lobby, 'campaign')).toContainText('The campaign is for up to four.');
    await lobby.page().waitForTimeout(550);
    await lobby.press('Ada', 'a');
    const cards = lobby.game().locator('#layer section.card');
    await expect(cards).toHaveCount(6);
    for (const [i, name] of FIVE.entries()) await expect(cards.nth(i).locator('header')).toContainText(name);
    // The fifth changes the own tank, on the own card
    await lobby.page().waitForTimeout(550);
    await expect(cards.nth(4)).toContainText('Sherman');
    await lobby.press('Emil', 'right');
    await expect(cards.nth(4)).toContainText('T-34');
    await expect(cards.nth(3)).toContainText('Sherman');
    // Held, everybody goes on with it
    lobby.hold('Ada', { buttons: ['start'] });
    await expect(lobby.game().locator('#names span:visible')).toHaveCount(5);
    lobby.hold('Ada');

    // Before anything happens every name is beside its tank
    await expect(lobby.game().locator('#names span:visible')).toHaveCount(5);
    await expect(lobby.game().locator('#crew .seat')).toHaveCount(5);
    await expect.poll(async () => (await battle(lobby)).phase, { timeout: 20_000 }).toBe('play');
    const before = await battle(lobby);
    expect(before.seats.map((s) => !!s.crew.bot)).toEqual([false, false, false, false, false, true]);
    expect(before.seats[4]!.crew.tank).toBe('t34');
    for (const [i, name] of FIVE.entries()) lobby.hold(name, { left: [before.world.tanks[i]!.x < 11 ? 1 : -1, 0] });
    await expect.poll(async () => {
      const { round, world } = await battle(lobby);
      return round === before.round && world.tanks.slice(0, 5).filter((t, i) => Math.abs(t.x - before.world.tanks[i]!.x) > 0.2).length;
    }).toBe(5);
    for (const name of FIVE) lobby.hold(name);

    // A phone that sleeps ends nothing, and a reload finds everybody on their seat
    await lobby.sleep('Emil');
    await lobby.wake('Emil');
    await lobby.press('Ada', 'start');
    await expect(button(lobby, 'go')).toBeVisible();
    const round = (await battle(lobby)).round;
    await lobby.reload();
    await expect(button(lobby, 'go')).toBeVisible();
    expect((await kept(lobby, '.battle')).owners.slice(0, 5)).toEqual(ids);
    expect((await battle(lobby)).round).toBe(round);

    // Somebody leaves: a bot drives on in their place
    lobby.leave('Cleo');
    await expect.poll(async () => (await kept(lobby, '.battle')).owners[2]).toBe('');
    expect((await battle(lobby)).seats[2]!.crew.bot).toBe(true);
    await press(lobby, 'go');
    await expect(lobby.game().locator('#hud .seat')).toHaveCount(4);
    lobby.check();
  } finally { await lobby.close(); }
});

test('a fifth who comes into a campaign of four looks on, is told why, and plays the next battle', async ({ browser }) => {
  const four = FIVE.slice(0, 4), lobby = await open(browser, four), ids = four.map((n) => lobby.idOf(n));
  try {
    await press(lobby, 'campaign');
    await press(lobby, 'start');
    await expect.poll(async () => (await kept(lobby, '')).run?.phase, { timeout: 20_000 }).toBe('play');
    const { mission } = (await kept(lobby, '')).run!;
    expect(await lobby.join(phone('Emil'))).toBe(true);
    // For as long as it is like that, and the run goes on
    await expect(lobby.game().locator('#watch')).toHaveText(/Emil.*up to four/);
    const now = await kept(lobby, '');
    expect(now.owners).toEqual(ids);
    expect(now.run!.mission).toBe(mission);
    expect(now.run!.seats.filter((s) => s.active)).toHaveLength(4);

    await lobby.press('Ada', 'start');
    await press(lobby, 'quit');
    await expect(button(lobby, 'campaign')).toBeDisabled();
    await expect(button(lobby, 'campaign')).toContainText(`Mission ${mission}`);
    await press(lobby, 'battle');
    await press(lobby, 'start');
    await expect(lobby.game().locator('#crew .seat')).toHaveCount(5);
    // Four again: the campaign waits where it was left
    lobby.leave('Emil');
    await lobby.press('Ada', 'start');
    await press(lobby, 'quit');
    await press(lobby, 'resume-campaign');
    await expect.poll(async () => (await kept(lobby, '')).owners).toEqual(ids);
    lobby.check();
  } finally { await lobby.close(); }
});
