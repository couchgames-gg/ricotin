/**
 * Nothing on the page for improvements, or on the one before a game, changes its place or its size because somebody moves, chooses,
 * is ready, pauses or leaves. Measured in pixels before and after every step, no pictures. Two orders of who chooses when, 1 to 8
 * people, both languages, the longest names, a screen and phones upright and lying.
 */
import { expect, test } from '@playwright/test';
import { openLobby, type TestLobby } from 'couchgames-sdk/playwright';
import type { Game } from '../../app/game';
import { UPGRADES, UPGRADE_IDS, type UpgradeId } from '../../core/content';
import { TEAM_IDS } from '../../core/roster';
import { NAMES, battleAt, campaignAt, kept, setupFor } from './fullest';

const PORT = Number(process.env.E2E_PORT) || 5330, GAME = `http://localhost:${PORT}/?blind&seed=1`;
const SIZES = [[1280, 720], [1920, 1080], [360, 740], [915, 412], [560, 360]] as const;
type Places = Record<string, [x: number, y: number, w: number, h: number]>;
type Seen = Record<string, Places>;

/** Where everything is that a person would see jump. What says who has chosen what (pin, ring, plate) may come and go. */
const places = (lobby: TestLobby): Promise<Places> => lobby.frame().then((f) => f.evaluate(async () => {
  for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
  // Whatever still moves is where it wants to be
  document.getAnimations().forEach((a) => a.finish());
  const out: Record<string, [number, number, number, number]> = {}, box = document.querySelector<HTMLElement>('#layer .box');
  if (!box) return out;
  const note = (key: string, e: Element | null | undefined): void => {
    const r = e?.getBoundingClientRect();
    // A phone scrolls to what is selected, only the way on stays where it is
    const by = e === box || e?.closest('.mt-setup-go') ? 0 : box.scrollTop;
    if (r?.width) out[key] = [r.left, r.top + by, r.width, r.height];
  };
  const inside = (key: string, e: Element, what: readonly string[]): void => { for (const w of what) e.querySelectorAll(w).forEach((x, i) => note(`${key} ${w}${i || ''}`, x)); };
  note('box', box);
  inside('page', box, ['h1', '.mt-top .mt-rim', '.mt-pegs', '.mt-watch', '.mt-hint-bar', '.mt-notice', '.rules', '.mt-rule-row > *', '.mt-shield-spin', '.mt-setup-go .mt-btn', '.mt-free-card']);
  box.querySelectorAll('.cards > *').forEach((card, i) => {
    const who = `card ${(card as HTMLElement).dataset.seat ?? `at ${i}`}`;
    note(who, card);
    inside(who, card, ['.mt-now', '.mt-more-btn', '.mt-pennant', '.mt-plinth', '.mt-stage .model', '.mt-setup-stage .model', '.mt-plinth-spin', '.mt-spin', '.mt-board', '.mt-remove', '.mt-leave-ask']);
    card.querySelectorAll('.mt-offers > :not(.mt-more), .mt-steps > *').forEach((tile, slot) => {
      note(`${who} tile ${slot}`, tile);
      inside(`${who} tile ${slot}`, tile, [':scope > .mt-icon, .mt-offer-body > .mt-icon', 'strong', '.mt-change', '.mt-pips']);
    });
  });
  return out;
}));

const at = async (lobby: TestLobby): Promise<Seen> => {
  const seen: Seen = {};
  for (const [width, height] of SIZES) {
    await lobby.page().setViewportSize({ width, height });
    seen[`${width} x ${height}`] = await places(lobby);
  }
  return seen;
};
const text = (p: Places[string] | undefined): string => (p ? p.map((v) => Math.round(v * 10) / 10).join(' ') : 'nothing');
/** What has moved, and in which step */
function moved(before: Seen, after: Seen, step: string, only: (key: string) => boolean = () => true): string[] {
  return Object.keys(before).flatMap((size) => {
    const a = before[size]!, b = after[size]!, keys = Array.from(new Set([...Object.keys(a), ...Object.keys(b)])).filter(only);
    const off = keys.filter((k) => !a[k] || !b[k] || a[k]!.some((v, i) => Math.abs(v - b[k]![i]!) > 0.6));
    return off.length ? [`${step}, ${size}: ${off.length} moved, ${off.slice(0, 4).map((k) => `${k} from ${text(a[k])} to ${text(b[k])}`).join('; ')}`] : [];
  });
}
/** Follows a page through its steps */
class Watch {
  readonly found: string[] = [];
  private last!: Seen;
  constructor(private readonly lobby: TestLobby) {}
  async begin(): Promise<void> { this.last = await at(this.lobby); expect(Object.keys(Object.values(this.last)[0]!).length).toBeGreaterThan(5); }
  async step(name: string, only?: (key: string) => boolean): Promise<void> {
    const now = await at(this.lobby);
    this.found.push(...moved(this.last, now, name, only));
    this.last = now;
  }
}

const open = (browser: Parameters<typeof openLobby>[0], names: readonly string[], language: string) =>
  openLobby(browser, { game: GAME, shared: language as 'de', language: language as 'de', people: names.map((name) => ({ name, input: 'controller' as const })) });
/** The page comes back paused with this game, and goes on with it */
async function show(lobby: TestLobby, names: readonly string[], g: Game): Promise<void> {
  const ids = names.map((n) => lobby.idOf(n));
  await (await lobby.frame()).evaluate((g) => {
    const visit = (JSON.parse(localStorage.getItem('ricotin.visits')!) as string[])[0]!;
    for (const type of ['pagehide', 'visibilitychange']) addEventListener(type, (e) => e.stopImmediatePropagation(), true);
    for (const mode of ['', '.battle']) localStorage.removeItem(`ricotin.visit.${visit}${mode}`);
    localStorage.setItem(`ricotin.visit.${visit}${g.battle ? '.battle' : ''}`, JSON.stringify(g));
    Storage.prototype.setItem = () => {};
  }, kept(g, ids));
  await lobby.reload();
  await goOn(lobby);
}
async function goOn(lobby: TestLobby): Promise<void> {
  const go = lobby.game().locator('#layer button[data-id="go"]');
  await expect(go).toBeVisible();
  await lobby.page().waitForTimeout(550);
  await go.click();
  await expect(lobby.game().locator('#layer .box.pick')).toBeVisible();
  await lobby.page().waitForTimeout(900);
}

type Kind = 'campaign' | 'battle';
/** Everybody is offered something else, so that every text comes up. In a battle some choose twice, and some out of five. In a campaign everybody builds, see fullest.ts. */
function choosing(kind: Kind, people: number): Game {
  const g = kind === 'battle' ? battleAt('pick', people) : campaignAt('pick', people);
  if (g.mode !== 'battle') return g;
  const core = g.battle, n = core.seats.length;
  const offers = core.seats.map((seat, i): UpgradeId[] => {
    if (i >= people) return [];
    const can = [...UPGRADE_IDS.slice((i * 3) % UPGRADE_IDS.length), ...UPGRADE_IDS.slice(0, (i * 3) % UPGRADE_IDS.length)].filter((id) => UPGRADES[id].up(seat.build));
    return can.slice(0, i % 4 === 2 ? 5 : 3);
  });
  core.pickTime = 99;
  core.pick = { offers, left: offers.map((o, i) => (!o.length ? 0 : i % 4 === 1 ? 2 : 1)), taken: Array.from({ length: n }, () => []), size: offers.map((o) => Math.max(3, o.length)) };
  return g;
}
/** Who has two choices to make */
const hasTwo = (kind: Kind, seat: number): boolean => seat % 4 === (kind === 'battle' ? 1 : 2);

for (const language of ['de', 'en'] as const) for (const [kind, crowds] of [['battle', [1, 2, 3, 4, 5, 6, 8]], ['campaign', [1, 2, 3, 4]]] as const) for (const people of crowds) {
  test(`${kind} improvements, ${people} people, ${language}: whoever moves, chooses, pauses or leaves moves nothing`, async ({ browser }) => {
    test.setTimeout(240_000);
    const names = NAMES.slice(0, people), lobby = await open(browser, names, language), watch = new Watch(lobby);
    try {
      const orders = people < 3 ? [names] : [names, [...names].reverse()];
      for (const order of orders) {
        await show(lobby, names, choosing(kind, people));
        await watch.begin();
        for (const [nth, name] of order.entries()) {
          const last = nth === order.length - 1, twice = hasTwo(kind, names.indexOf(name));
          // To the first, the second or the last of the offers
          for (let i = 0; i < 1 + (nth % 3); i++) { await lobby.press(name, 'down'); await watch.step(`${name} moves`); }
          if (kind === 'campaign') for (const how of ['opens', 'closes']) { await lobby.press(name, 'lt'); await watch.step(`${name} ${how} the details`); }
          for (let n = twice ? 2 : 1; n > 0; n--) {
            if (last && n === 1) break;
            await lobby.page().waitForTimeout(450);
            await lobby.press(name, 'a');
            // The second time other improvements are offered, only their texts may be of another length
            await watch.step(`${name} chooses, ${order.length - nth - 1} to go`, n > 1 ? (key) => !new RegExp(`^card ${names.indexOf(name)} (tile \\d .*(strong|icon|change)|what .*)`).test(key) : undefined);
          }
          if (nth === 1 && order === names) {
            await lobby.press(name, 'start');
            await goOn(lobby);
            await watch.step('a pause is over');
          }
        }
        if (people > 2 && order === names) {
          lobby.leave(order[1]!);
          await lobby.page().waitForTimeout(200);
          await watch.step(`${order[1]} leaves`);
        }
        // The last choice, taken back before it goes on
        const last = order[order.length - 1]!;
        await lobby.press(last, 'a');
        await lobby.press(last, 'b');
        await watch.step(`${last} takes the last one back`);
        if (order !== orders[orders.length - 1] && people > 2) await lobby.enter(order[1]!);
      }
      expect(watch.found.join('\n')).toBe('');
      lobby.check();
    } finally { await lobby.close(); }
  });
}

// ---- the page before a game

const button = (lobby: TestLobby, id: string) => lobby.game().locator(`#layer button[data-id="${id}"]`);
async function openSetup(lobby: TestLobby, mode: 'battle' | 'campaign', setup: object): Promise<void> {
  await (await lobby.frame()).evaluate((setup) => localStorage.setItem('ricotin.setup', JSON.stringify(setup)), setup);
  await lobby.reload();
  await expect(button(lobby, mode)).toBeVisible();
  await lobby.page().waitForTimeout(550);
  await button(lobby, mode).click();
  await expect(lobby.game().locator('#layer .box.setup')).toBeVisible();
  await lobby.page().waitForTimeout(550);
}

for (const language of ['de', 'en'] as const) for (const people of [1, 2, 3, 4, 5, 8]) {
  test(`before a game, ${people} people, ${language}: whoever moves or changes something moves nothing`, async ({ browser }) => {
    test.setTimeout(240_000);
    const names = NAMES.slice(0, people), lobby = await open(browser, names, language), watch = new Watch(lobby);
    /** Clicked so often, with a look after every time */
    const click = async (id: string, times = 1): Promise<void> => {
      for (let i = 0; i < times; i++) {
        await button(lobby, id).evaluate((b) => (b as HTMLButtonElement).click());
        await watch.step(`${id} for the ${i + 1}. time`);
      }
    };
    try {
      for (const mode of people <= 4 ? ['battle', 'campaign'] as const : ['battle'] as const) {
        const { bots, ...setup } = setupFor(people, Math.min(2, 8 - people));
        await openSetup(lobby, mode, { ...setup, bots: bots!.map((b) => ({ ...b, tank: 'tiger' })) });
        await watch.begin();
        // Everybody on their own card, all the ways a card can change
        for (const name of names.slice(0, 3)) for (const way of ['right', 'down', 'right', 'up'] as const) { await lobby.press(name, way); await watch.step(`${name} presses ${way}`); }
        // Whoever leads goes over everything there is
        for (let i = 0; i < 6; i++) { await lobby.press(names[0]!, 'down'); await watch.step(`${names[0]} goes down`); }
        await click('shield', 4);
        if (mode === 'campaign') { await click('difficulty', 3); continue; }
        await click('wins', 3);
        await click('friendly', 2);
        await click('map', 14);
        if (people < 8) { await click('btank0', 3); await click('blevel0', 3); }
      }
      expect(watch.found.join('\n')).toBe('');
      lobby.check();
    } finally { await lobby.close(); }
  });
}

test('before a game: what is wrong with the teams is said without moving anything, and whoever joins moves the others once', async ({ browser }) => {
  test.setTimeout(240_000);
  const names = NAMES.slice(0, 2), lobby = await open(browser, names, 'de'), watch = new Watch(lobby);
  try {
    await openSetup(lobby, 'battle', { ...setupFor(2, 0), teams: ['germany', 'usa'] });
    await watch.begin();
    await lobby.press(names[1]!, 'down');
    await watch.step('the second goes to the team');
    // One of all teams is that of the first
    let wrong = 0;
    for (let i = 0; i < TEAM_IDS.length; i++) {
      await lobby.press(names[1]!, 'right');
      await watch.step(`another team for the second, ${i}`);
      wrong += await lobby.game().locator('.mt-notice.wrong').count();
    }
    expect(wrong).toBe(1);
    expect(watch.found.join('\n')).toBe('');
    // The page is at its new place at once, and stays there
    await lobby.join({ name: NAMES[2]!, input: 'controller' });
    await expect(lobby.game().locator('.box.setup section.card')).toHaveCount(3);
    await watch.begin();
    for (let i = 0; i < 4; i++) { await lobby.page().waitForTimeout(200); await watch.step('somebody has joined'); }
    expect(watch.found.join('\n')).toBe('');
    lobby.check();
  } finally { await lobby.close(); }
});

test('the seconds of the clock move nothing', async ({ browser }) => {
  const names = NAMES.slice(0, 2), lobby = await open(browser, names, 'en'), g = choosing('battle', 2);
  try {
    if (g.mode === 'battle') g.battle.pickTime = 14;
    await show(lobby, names, g);
    const seen = new Set<string>();
    while (await lobby.game().locator('.box.pick').isVisible()) {
      const now = await places(lobby);
      if (Object.keys(now).some((k) => k.includes('tile'))) seen.add(JSON.stringify(now));
      await lobby.page().waitForTimeout(400);
    }
    expect(seen.size).toBe(1);
    lobby.check();
  } finally { await lobby.close(); }
});
