/**
 * The page before a game, on the open map table: wooden tiles, dark-wood plinths with brass nameplates, pennants,
 * rating pegboards, mini-map selector and dashed free-seat slot for 1 to 8 tanks.
 */
import { ARENAS, arena } from '../core/arenas';
import { BOT_LEVELS, DIFFICULTIES, RATINGS, TANKS, ratingsOf, type Difficulty } from '../core/content';
import { BOOK, COLS, INK, ROWS, SUGAR } from '../core/map';
import { TANK_IDS, TEAM_IDS, type TankId } from '../core/roster';
import { SHIELD_WAYS, type ShieldWay } from '../core/shield';
import { button, flag, h, hooks, lock, steps, type Child } from './dom';
import { held, type Sign } from './hold';
import { icon, shieldIcon } from './icons';
import { brass, feltTray, initLook, keyCap, noticeBanner, pennant, pin, ratingBoard } from './parts';
import { card } from './preview';
import { BATTLE_SEATS, CHOICES, WINS, botsOf, problem, tankOf, teamOf, type BotSetup, type Choice, type Setup } from './setup-model';
import { colorOf, type Actions, type State } from './state';
import { TANK_NAMES, t } from './texts';

const cycle = <T>(of: readonly T[], now: T, by: 1 | -1): T => of[(of.indexOf(now) + by + of.length) % of.length]!;

interface SpinOpts { own?: number; css?: string; prefix?: Child; pinColor?: string }

function mtSpin(id: string, label: string, onStep: (by: 1 | -1) => void, value: Child[], opts: SpinOpts = {}): HTMLButtonElement {
  const b = h('button', opts.css ?? 'mt-tile mt-spin',
    label ? h('small', '', label) : null,
    opts.prefix ?? null,
    h('i', 'mt-spin-arrow', icon('back')),
    h('span', 'mt-spin-val', ...value),
    h('i', 'mt-spin-arrow', icon('on')),
    opts.pinColor ? pin(opts.pinColor) : null);
  b.type = 'button';
  b.dataset.id = id;
  if (opts.own !== undefined) b.dataset.own = String(opts.own);
  steps.set(b, onStep);
  b.onclick = (e) => {
    hooks.press();
    b.blur();
    const at = b.getBoundingClientRect();
    onStep(e.detail && e.clientX < at.left + at.width * 0.3 ? -1 : 1);
  };
  return b;
}

function ratingsOfTank(id: TankId): HTMLElement {
  const values = ratingsOf(TANKS[id]);
  return ratingBoard(RATINGS.map((r) => ({ label: t.ratings[r], value: values[r] })));
}

/** Changes the list of bots, which from then on is what somebody wants and not what makes the sides even */
function bots(s: State, people: number, change: (list: BotSetup[]) => void, act: Actions): void {
  const list = botsOf(s.setup, people).map((b) => ({ ...b }));
  change(list);
  s.setup.bots = list;
  act.changed();
}

/** Somebody wants to give up their seat. Staying comes first, so a press too many changes nothing. */
function leaveCard(s: State, seat: number, id: string, act: Actions): HTMLElement {
  const color = colorOf(s, seat);
  const own = (b: HTMLButtonElement): HTMLButtonElement => { b.dataset.own = String(seat); return b; };
  const box = h('section', 'card mt-setup-card mt-leave-card',
    h('header', 'mt-setup-head', pennant(seat, t.player(seat + 1), color)),
    h('p', 'mt-leave-ask', t.leaveSeat),
    own(button(`stay${seat}`, () => { s.leaving.delete(id); }, 'mt-tile mt-btn mt-main', t.stay)),
    own(button(`up${seat}`, () => act.standUp(id), 'mt-tile mt-btn', t.standUp)));
  box.style.setProperty('--seat', color);
  box.dataset.seat = String(seat);
  return box;
}

function personCard(s: State, seat: number, lead: number, act: Actions): HTMLElement {
  const device = s.seats[seat]?.id;
  if (device && s.leaving.has(device)) {
    const asks = leaveCard(s, seat, device, act);
    if (seat !== lead) for (const b of asks.querySelectorAll('button')) b.dataset.foreign = '';
    return asks;
  }
  const battle = s.mode === 'battle', id = tankOf(s.setup, s.mode, seat), team = battle ? teamOf(s.setup, seat) : null, color = colorOf(s, seat);
  const set = <T>(into: T[], at: number, value: T, fallback: (i: number) => T): void => {
    for (let i = 0; i < at; i++) into[i] ??= fallback(i);
    into[at] = value;
    act.changed();
  };
  const name = s.visit?.people[seat]?.name ?? t.player(seat + 1);
  const tankSpin = mtSpin(`tank${seat}`, '', (by) => set(battle ? s.setup.battleTanks : s.setup.tanks, seat, cycle(TANK_IDS, id, by), () => 'sherman'),
    [brass('mt-tank-plate', h('strong', '', TANK_NAMES[id]))], { own: seat, css: 'mt-plinth-spin', pinColor: color });
  const stage = h('div', 'mt-setup-stage',
    h('header', 'mt-setup-head', pennant(seat, name, color)),
    h('div', 'model', card(id, team, color)),
    tankSpin);
  const box = h('section', 'card mt-setup-card',
    stage,
    team ? mtSpin(`team${seat}`, '', (by) => set(s.setup.teams, seat, cycle(TEAM_IDS, team, by), (i) => teamOf(s.setup, i)),
      [flag(team), h('strong', '', t.teams[team])], { own: seat, pinColor: color }) : null,
    ratingsOfTank(id));
  box.style.setProperty('--seat', color);
  box.dataset.seat = String(seat);
  // The device that leads goes past the cards of the others
  if (seat !== lead) for (const b of box.querySelectorAll('button')) b.dataset.foreign = '';
  // Online everybody has their own card
  const person = s.visit?.people[seat]?.id;
  if (!s.online) return box;
  const own = !!person && s.online.local(person);
  box.classList.toggle('own', own);
  return own ? box : lock(box);
}

function botCard(s: State, people: number, at: number, bot: BotSetup, act: Actions): HTMLElement {
  const seat = people + at, color = colorOf(s, seat);
  const set = (change: Partial<BotSetup>) => bots(s, people, (l) => { Object.assign(l[at]!, change); }, act);
  const removeBtn = button(`bremove${at}`, () => bots(s, people, (l) => { l.splice(at, 1); }, act), 'mt-tile mt-remove', t.remove);
  const tankName = bot.tank === 'random' ? t.chance : TANK_NAMES[bot.tank];
  const tankSpin = mtSpin(`btank${at}`, '', (by) => set({ tank: cycle<Choice>(CHOICES, bot.tank, by) }),
    [brass('mt-tank-plate', h('strong', '', tankName))], { css: 'mt-plinth-spin', pinColor: color });
  const stage = h('div', 'mt-setup-stage',
    h('header', 'mt-setup-head', pennant(seat, t.bot, color), removeBtn),
    h('div', 'model', bot.tank === 'random' ? h('div', 'tank unknown mt-unknown', '?') : card(bot.tank, bot.team, color)),
    tankSpin);
  const box = h('section', 'card bot mt-setup-card',
    stage,
    mtSpin(`bteam${at}`, '', (by) => set({ team: cycle(TEAM_IDS, bot.team, by) }), [flag(bot.team), h('strong', '', t.teams[bot.team])], { pinColor: color }),
    bot.tank === 'random' ? null : ratingsOfTank(bot.tank),
    mtSpin(`blevel${at}`, t.level, (by) => set({ level: cycle(BOT_LEVELS, bot.level, by) }), [h('strong', '', t.levels[bot.level])], { pinColor: color }));
  box.style.setProperty('--seat', color);
  return box;
}

/** A small picture of a battle arena map inside the wooden map selector */
function mapPicture(index: number): HTMLElement {
  if (index < 0) return h('span', 'mt-mini-map unknown', '?');
  const c = h('canvas', 'mt-mini-map'), k = 3;
  c.width = COLS * k; c.height = ROWS * k;
  const g = c.getContext('2d')!, grid = arena(index).grid, tints: Record<number, string> = { [BOOK]: '#4d2412', [SUGAR]: '#a96e35', [INK]: '#22335f' };
  g.fillStyle = '#e4d3a7';
  g.fillRect(0, 0, c.width, c.height);
  grid.forEach((cell, i) => {
    if (!cell) return;
    g.fillStyle = tints[cell]!;
    g.fillRect((i % COLS) * k, Math.floor(i / COLS) * k, k, k);
  });
  return c;
}

/** Which way to have the shield, on this page and in the pause */
export const shieldSpin = (now: ShieldWay, onChange: (way: ShieldWay) => void): HTMLButtonElement =>
  mtSpin('shield', t.shield, (by) => onChange(cycle(SHIELD_WAYS, now, by)), [shieldIcon(now), h('span', 'mt-shield-words', h('strong', '', t.shields[now][0]), h('em', '', t.shields[now][1]))],
    { css: 'mt-tile mt-spin mt-rule-spin mt-shield-spin' });
/** The same for whoever only has to know it */
export const shieldLine = (way: ShieldWay): HTMLElement =>
  h('p', 'mt-shield-line', shieldIcon(way), h('span', 'mt-shield-words', h('strong', '', t.shields[way][0]), h('em', '', t.shields[way][1])));

function rules(s: State, act: Actions): HTMLElement {
  // Online the answer of the room puts another setup there, without this page being made anew
  const change = (to: Partial<Setup>): void => { Object.assign(s.setup, to); act.changed(); };
  const set = s.setup, shield = shieldSpin(set.shield, (way) => change({ shield: way }));
  if (s.mode === 'campaign') {
    const [name, line] = t.difficulties[set.difficulty], all = Object.keys(DIFFICULTIES) as Difficulty[];
    return h('div', 'rules mt-rules-campaign', h('div', 'mt-rule-row',
      mtSpin('difficulty', t.difficulty, (by) => change({ difficulty: cycle(all, set.difficulty, by) }), [h('strong', '', name)], { css: 'mt-tile mt-spin mt-rule-spin' }),
      h('p', 'mt-rule-note', line)), shield);
  }
  const maps = [-1, ...ARENAS.map((_, i) => i)];
  return h('div', 'rules mt-rules-battle', h('div', 'mt-rule-row',
    mtSpin('wins', t.winsLabel, (by) => change({ wins: cycle<number>(WINS, set.wins, by) }), [h('strong', '', t.wins(set.wins))], { css: 'mt-tile mt-spin mt-rule-spin' }),
    mtSpin('map', t.map, (by) => change({ map: cycle(maps, set.map, by) }), [h('strong', '', set.map < 0 ? t.chance : t.maps[set.map]!)],
      { css: 'mt-tile mt-spin mt-rule-spin mt-map-spin', prefix: mapPicture(set.map) }),
    mtSpin('friendly', t.friendly, () => change({ friendly: !set.friendly }), [h('strong', '', set.friendly ? t.on : t.off)], { css: 'mt-tile mt-spin mt-rule-spin' })), shield);
}

function freeSlot(s: State, people: number, okLabel: string, act: Actions): HTMLElement {
  const add = button('addbot', () => bots(s, people, (l) => { l.push({ tank: 'random', team: l.length % 2 ? 'germany' : 'usa', level: 'normal' }); }, act),
    'mt-tile mt-btn mt-add-btn', icon('plus'), h('span', '', t.addBot));
  const joinHint = !s.visit ? h('p', 'mt-free-join by-keys', keyCap(icon('lower'), okLabel), h('span', '', t.toJoin)) : null;
  return h('div', 'mt-free-card',
    h('div', 'mt-free-panel', h('strong', '', t.freeSeat), joinHint, add));
}

/** Somebody has come while the campaign was being set up */
function tooMany(s: State, act: Actions): HTMLElement[] {
  initLook();
  const on = button('battle', () => act.openSetup('battle'), 'mt-tile mt-btn mt-main', t.playBattle);
  on.dataset.first = '';
  const leads = !s.online || s.online.leads;
  return [
    feltTray(
      h('h1', '', t.campaign),
      h('p', 'mt-tray-line', t.upToFour),
      ...(leads ? [h('div', 'row go mt-tray-actions', button('back', act.toTitle, 'mt-tile mt-btn', t.back), on)]
        : [h('p', 'mt-tray-line', t.online.chooses(s.online!.leaderName)), h('div', 'row go mt-tray-actions', button('lobby', act.leave, 'mt-tile mt-btn', t.lobby))]),
    ),
  ];
}

/** sign: what is printed on the button that begins */
export function setupScreen(s: State, act: Actions, okLabel: string, lead: number, sign: Sign): HTMLElement[] {
  if (s.visit && !s.visit.fits(s.mode)) return tooMany(s, act);
  initLook();
  const people = s.seats.length, list = s.mode === 'battle' ? botsOf(s.setup, people) : [];
  const wrong = s.mode === 'battle' ? problem(s.setup, people) : null;
  const theirs = !!s.online && !s.online.leads, given = <T extends HTMLElement>(e: T): T => (theirs ? lock(e) : e);
  const tankCards = [
    ...s.seats.map((_, i) => personCard(s, i, lead, act)),
    ...list.map((b, i) => given(botCard(s, people, i, b, act))),
  ];
  const hasFree = !theirs && s.mode === 'battle' && people + list.length < BATTLE_SEATS;
  const cards = [...tankCards, ...(hasFree ? [freeSlot(s, people, okLabel, act)] : [])];
  const many = tankCards.length > 4;
  const start = button('start', () => act.start(), wrong || !people ? 'mt-tile mt-btn mt-main off' : 'mt-tile mt-btn mt-main', t.start);
  if (wouldBegin(s)) held(start, sign);
  // The tank of one's own comes first: left and right change it right away
  const own = cards[lead]?.querySelector<HTMLElement>(`[data-own="${lead}"]`);
  if (own) own.dataset.first = '';
  else if (!theirs) start.dataset.first = '';

  const hint = s.visit
    ? (s.visit.has('phone') ? h('div', 'mt-hint-bar', h('span', '', t.setupPhone))
      : h('div', 'mt-hint-bar', keyCap(icon('back')), keyCap(icon('on')), h('span', '', t.change)))
    : h('div', 'mt-hint-wrap',
      h('div', 'mt-hint-bar by-keys', keyCap(icon('back')), keyCap(icon('on')), h('span', '', t.change)),
      h('div', 'mt-hint-bar by-touch', h('span', '', t.setupTouch)));

  const top = h('header', 'mt-setup-top', h('h1', '', s.mode === 'campaign' ? t.campaign : t.battle), hint);
  const cardsCss = many ? 'cards many' : cards.length === 5 ? 'cards five' : 'cards';
  const actions = theirs
    ? h('div', 'row go mt-setup-go', h('span', 'mt-rule-note', t.online.starts(s.online!.leaderName)), button('lobby', act.leave, 'mt-tile mt-btn', t.lobby))
    : h('div', 'row go mt-setup-go', button('back', act.toTitle, 'mt-tile mt-btn', t.back), start);
  const problemBar = wrong ? (() => {
    const bar = noticeBanner(t.problem[wrong]);
    bar.classList.add('wrong');
    return bar;
  })() : null;
  const bottom = h('div', 'mt-setup-bar', given(rules(s, act)), actions);

  return [top, h('div', cardsCss, ...cards), ...(problemBar ? [problemBar] : []), bottom];
}

/** The button would really begin: nothing is missing, and no kept game has to be asked about first */
export const wouldBegin = (s: State): boolean => !!s.seats.length && !s.old[s.mode] && !(s.mode === 'battle' && problem(s.setup, s.seats.length));

/** Everything that changes what the setup shows */
export const setupKey = (s: State): string => JSON.stringify([s.online?.key(), s.mode, s.setup, s.seats.map((d) => d?.id), s.visit?.revision, !!s.old[s.mode], Array.from(s.leaving)]);
