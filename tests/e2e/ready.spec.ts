/**
 * Being ready, on the page before a game and on the one for improvements: the lower button takes what is chosen, the left one
 * takes that back, everybody sees whom it waits for, and the last press is held. With four controllers.
 */
import { expect, test } from '@playwright/test';
import { openLobby, type TestLobby } from 'couchgames-sdk/playwright';
import { battleAt, kept, setupFor } from './fullest';

const PORT = Number(process.env.E2E_PORT) || 5330, GAME = `http://localhost:${PORT}/?blind&seed=1`;
const NAMES = ['Ada', 'Ben', 'Cat', 'Dan'];
const open = (browser: Parameters<typeof openLobby>[0], names = NAMES) =>
  openLobby(browser, { game: GAME, shared: 'en', language: 'en', people: names.map((name) => ({ name, input: 'controller' as const })) });
const at = (lobby: TestLobby, css: string) => lobby.game().locator(`#layer ${css}`);
const ready = (lobby: TestLobby) => at(lobby, '.mt-setup-card.is-ready');
const start = (lobby: TestLobby) => at(lobby, 'button[data-id="start"]');
const tank = (lobby: TestLobby, seat: number) => at(lobby, `.mt-setup-card[data-seat="${seat}"] .mt-tank-plate`).textContent();
/** Longer than a page needs to take a press */
const settle = (lobby: TestLobby) => lobby.page().waitForTimeout(950);

async function setup(lobby: TestLobby, people: number, mode = 'campaign'): Promise<void> {
  await (await lobby.frame()).evaluate((s) => localStorage.setItem('ricotin.setup', JSON.stringify(s)), setupFor(people, 0));
  await lobby.reload();
  await expect(at(lobby, `button[data-id="${mode}"]`)).toBeVisible();
  await settle(lobby);
  await at(lobby, `button[data-id="${mode}"]`).click();
  await expect(at(lobby, '.mt-be-ready')).toHaveCount(people);
  await settle(lobby);
}

for (const mode of ['campaign', 'battle']) test(`${mode}: ready with the lower button, taken back with the left one, and anybody holds to begin when all are`, async ({ browser }) => {
  const lobby = await open(browser);
  try {
    await setup(lobby, 4, mode);
    const was = await tank(lobby, 1);
    await expect(start(lobby)).toContainText('Waiting for 4');
    await lobby.press('Ben', 'a');
    await expect(ready(lobby)).toHaveCount(1);
    expect(await tank(lobby, 1)).toBe(was);
    // What is taken does not change any more
    await lobby.press('Ben', 'right');
    await lobby.press('Ben', 'down');
    expect(await tank(lobby, 1)).toBe(was);
    await expect(at(lobby, '.is-ready button[data-id="tank1"]')).toBeDisabled();
    // Taken back, changed and taken again
    await lobby.press('Ben', 'b');
    await expect(ready(lobby)).toHaveCount(0);
    await lobby.press('Ben', 'right');
    await expect.poll(() => tank(lobby, 1)).not.toBe(was);
    await lobby.press('Ben', 'a');
    // Whoever leads: the same on their own card, and back is not the way out as long as they are ready
    await lobby.press('Ada', 'a');
    await expect(ready(lobby)).toHaveCount(2);
    await expect(start(lobby)).toContainText('Waiting for Cat and Dan');
    await lobby.press('Ada', 'b');
    await expect(ready(lobby)).toHaveCount(1);
    await lobby.press('Ada', 'a');
    await lobby.press('Cat', 'a');
    await expect(start(lobby)).toContainText('Waiting for Dan');
    // Nobody else begins by holding while one is missing
    lobby.hold('Ben', { buttons: ['a'] });
    await settle(lobby);
    await settle(lobby);
    lobby.hold('Ben', {});
    await expect(start(lobby)).toBeVisible();
    await lobby.press('Dan', 'a', 80);
    await expect(ready(lobby)).toHaveCount(4);
    await settle(lobby);
    // A short press begins nothing
    await expect(start(lobby)).toBeVisible();
    lobby.hold('Cat', { buttons: ['a'] });
    await expect(start(lobby)).toHaveCount(0);
    lobby.check();
  } finally { await lobby.close(); }
});

test('whoever is last just keeps holding, and alone one press is enough', async ({ browser }) => {
  for (const names of [['Ada', 'Ben'], ['Ada']]) {
    const lobby = await open(browser, names);
    try {
      await setup(lobby, names.length);
      if (names.length > 1) await lobby.press('Ada', 'a');
      lobby.hold(names[names.length - 1]!, { buttons: ['a'] });
      await expect(start(lobby)).toHaveCount(0);
      lobby.check();
    } finally { await lobby.close(); }
  }
});

test('whoever leads can begin without waiting', async ({ browser }) => {
  const lobby = await open(browser);
  try {
    await setup(lobby, 4);
    await expect(start(lobby)).toContainText('Without waiting');
    // Past the tank, being ready and the difficulty to the shield, and from there past the way back
    for (const way of ['down', 'down', 'down', 'right', 'right'] as const) await lobby.press('Ada', way);
    await expect(start(lobby)).toHaveClass(/cur/);
    lobby.hold('Ada', { buttons: ['a'] });
    await expect(start(lobby)).toHaveCount(0);
  } finally { await lobby.close(); }
});

test('somebody leaves and is not waited for, somebody joins and is', async ({ browser }) => {
  const lobby = await open(browser, NAMES.slice(0, 3));
  try {
    await setup(lobby, 3);
    await lobby.press('Ada', 'a');
    await lobby.press('Ben', 'a');
    await expect(start(lobby)).toContainText('Waiting for Cat');
    lobby.leave('Cat');
    await expect(at(lobby, '.mt-be-ready')).toHaveCount(2);
    await expect(start(lobby)).not.toHaveClass(/is-waiting/);
    await lobby.join({ name: 'Dan', input: 'controller' });
    await expect(start(lobby)).toContainText('Waiting for Dan');
    await expect(ready(lobby)).toHaveCount(2);
    // The page is left and opened again: nobody is ready
    await lobby.press('Ada', 'b');
    await settle(lobby);
    await lobby.press('Ada', 'b');
    await at(lobby, 'button[data-id="campaign"]').click();
    await expect(at(lobby, '.mt-be-ready')).toHaveCount(3);
    await expect(ready(lobby)).toHaveCount(0);
  } finally { await lobby.close(); }
});

test('three people, the first one leaves: the other two keep tank, team and being ready', async ({ browser }) => {
  const lobby = await open(browser, NAMES.slice(0, 3));
  try {
    await setup(lobby, 3, 'battle');
    const team = (seat: number) => at(lobby, `button[data-id="team${seat}"] strong`).textContent();
    await lobby.press('Ben', 'right');
    await lobby.press('Ben', 'right');
    await lobby.press('Cat', 'down');
    await lobby.press('Cat', 'right');
    await lobby.press('Ben', 'a');
    await expect(ready(lobby)).toHaveCount(1);
    const was = [await tank(lobby, 1), await team(1), await tank(lobby, 2), await team(2)];
    expect(new Set(was).size).toBe(4);
    lobby.leave('Ada');
    await expect(at(lobby, '.mt-be-ready')).toHaveCount(2);
    expect([await tank(lobby, 0), await team(0), await tank(lobby, 1), await team(1)]).toEqual(was);
    await expect(at(lobby, '.is-ready[data-seat="0"]')).toHaveCount(1);
    await expect(ready(lobby)).toHaveCount(1);
  } finally { await lobby.close(); }
});

test('improvements: a choice is taken back with the left button, and it says whom it waits for', async ({ browser }) => {
  const lobby = await open(browser), g = battleAt('pick', 4);
  try {
    if (g.mode === 'battle') {
      const n = g.battle.seats.length, each = <T>(of: () => T): T[] => Array.from({ length: n }, of);
      g.battle.pickTime = 99;
      g.battle.pick = { offers: each(() => ['homing', 'armour']), left: g.battle.seats.map((x) => (x.crew.bot ? 0 : 1)), taken: each(() => []), size: each(() => 3) };
    }
    const ids = NAMES.map((n) => lobby.idOf(n));
    await (await lobby.frame()).evaluate((g) => {
      const visit = (JSON.parse(localStorage.getItem('ricotin.visits')!) as string[])[0]!;
      for (const type of ['pagehide', 'visibilitychange']) addEventListener(type, (e) => e.stopImmediatePropagation(), true);
      localStorage.setItem(`ricotin.visit.${visit}.battle`, JSON.stringify(g));
      Storage.prototype.setItem = () => {};
    }, kept(g, ids));
    await lobby.reload();
    await expect(at(lobby, 'button[data-id="go"]')).toBeVisible();
    await settle(lobby);
    await at(lobby, 'button[data-id="go"]').click();
    await expect(at(lobby, '.box.pick')).toBeVisible();
    await settle(lobby);
    await lobby.press('Ben', 'a');
    await expect(at(lobby, '.taken')).toHaveCount(1);
    await expect(at(lobby, '.mt-waits')).toHaveText('Waiting for 3');
    await lobby.press('Ben', 'b');
    await expect(at(lobby, '.taken')).toHaveCount(0);
    await expect(at(lobby, 'button.offer')).toHaveCount(8);
    for (const name of ['Ben', 'Ada', 'Cat']) await lobby.press(name, 'a');
    await expect(at(lobby, '.mt-waits')).toHaveText('Waiting for Dan');
    // One press, a bar, and until it is full the last choice can be taken back
    await lobby.press('Dan', 'a');
    await expect(at(lobby, '.mt-goes-on')).toBeVisible();
    await lobby.press('Dan', 'b');
    await expect(at(lobby, '.mt-waits')).toHaveText('Waiting for Dan');
    await lobby.page().waitForTimeout(1500);
    await expect(at(lobby, '.taken')).toHaveCount(3);
    await lobby.press('Dan', 'a');
    await expect(at(lobby, '.box.pick')).toHaveCount(0);
    lobby.check();
  } finally { await lobby.close(); }
});

test('a click on ready counts although somebody else gets ready while the button is down', async ({ browser }) => {
  const lobby = await open(browser, NAMES.slice(0, 3));
  try {
    await setup(lobby, 3);
    const mouse = lobby.page().mouse, own = at(lobby, 'button[data-id="ready0"]'), box = (await own.boundingBox())!;
    await mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await settle(lobby);
    await mouse.down();
    await lobby.press('Ben', 'a');
    await settle(lobby);
    // The page waits for the button that is down, and says it after that
    await expect(ready(lobby)).toHaveCount(0);
    await mouse.up();
    await expect(ready(lobby)).toHaveCount(2);
    await expect(start(lobby)).toContainText('Waiting for Cat');
    lobby.check();
  } finally { await lobby.close(); }
});
