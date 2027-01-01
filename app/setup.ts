/**
 * The page before a game, on the open map table: wooden tiles, dark-wood plinths with brass nameplates, pennants,
 * rating pegboards, mini-map selector and dashed free-seat slot for 1 to 8 tanks.
 */
import { ARENAS, arena } from '../core/arenas';
import { BOT_LEVELS, COATS, DIFFICULTIES, RATINGS, TANKS, ratingsOf, type Coat, type Difficulty } from '../core/content';
import { BOOK, COLS, INK, ROWS, SUGAR } from '../core/map';
import { TANK_IDS, TEAM_IDS, type TankId } from '../core/roster';
import { SHIELD_WAYS, type ShieldWay } from '../core/shield';
import { choose, coatsOf, dressUp, hasCoats } from './coats';
import { button, flag, h, hooks, lock, steps, type Child } from './dom';
import { held, holdKey, type Sign } from './hold';
import { icon, shieldIcon } from './icons';
import { brass, feltTray, initLook, keyCap, noticeBanner, pennant, pin, ratingBoard } from './parts';
import { card } from './preview';
import { isReady, waiting, waitsFor, wouldBegin } from './ready';
import { BATTLE_SEATS, CHOICES, WINS, botsOf, coatOf, problem, tankOf, teamOf, type BotSetup, type Choice, type Setup } from './setup-model';
import { colorOf, type Actions, type State } from './state';
import { TANK_NAMES, t } from './texts';

const cycle = <T>(of: readonly T[], now: T, by: 1 | -1): T => of[(of.indexOf(now) + by + of.length) % of.length]!;

interface SpinOpts { own?: number; css?: string; prefix?: Child; pinColor?: string; /** All it can say: it is as wide as the longest of them from the start, so that nothing beside it moves */ all?: readonly string[] }

function mtSpin(id: string, label: string, onStep: (by: 1 | -1) => void, value: Child[], opts: SpinOpts = {}): HTMLButtonElement {
  const b = h('button', opts.css ?? 'mt-tile mt-spin',
    label ? h('small', '', label) : null,
    opts.prefix ?? null,
    h('i', 'mt-spin-arrow', icon('back')),
    h('span', 'mt-spin-val', ...value),
    h('i', 'mt-spin-arrow', icon('on')),
    opts.pinColor ? pin(opts.pinColor) : null);
  if (opts.all) b.querySelector<HTMLElement>('.mt-spin-val')!.dataset.widest = opts.all.join('\n');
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

/** Somebody wants to give up their seat. Staying comes first, so a press too many changes nothing. The card is as large as it was: what was on it is below, unseen. */
function leaveCard(s: State, seat: number, id: string, act: Actions, below: HTMLElement): HTMLElement {
  const own = (b: HTMLButtonElement): HTMLButtonElement => { b.dataset.own = String(seat); return b; };
  lock(below).classList.add('mt-leaving');
  below.append(h('div', 'mt-below', ...Array.from(below.childNodes)), h('div', 'mt-leave-card',
    pennant(seat, t.player(seat + 1), colorOf(s, seat)),
    h('p', 'mt-leave-ask', t.leaveSeat),
    own(button(`stay${seat}`, () => { s.leaving.delete(id); }, 'mt-tile mt-btn mt-main', t.stay)),
    own(button(`up${seat}`, () => act.standUp(id), 'mt-tile mt-btn', t.standUp))));
  return below;
}

function personCard(s: State, seat: number, lead: number, act: Actions, sign: Sign): HTMLElement {
  const battle = s.mode === 'battle', id = tankOf(s.setup, s.mode, seat), team = battle ? teamOf(s.setup, seat) : null, color = colorOf(s, seat);
  const set = <T>(into: T[], at: number, value: T, fallback: (i: number) => T): void => {
    for (let i = 0; i < at; i++) into[i] ??= fallback(i);
    into[at] = value;
    act.changed();
  };
  const name = s.visit?.people[seat]?.name ?? t.player(seat + 1);
  const coat = coatOf(s.setup, seat), coats: (Coat | null)[] = [null, ...coatsOf(id)];
  const tankSpin = mtSpin(`tank${seat}`, '', (by) => {
    const into = battle ? s.setup.battleTanks : s.setup.tanks, next = cycle(TANK_IDS, id, by);
    for (let i = 0; i < seat; i++) into[i] ??= 'sherman';
    into[seat] = next;
    dressUp(s.setup, s.mode, [seat]);
    act.changed();
  },
    [brass('mt-tank-plate', h('strong', '', TANK_NAMES[id]))], { own: seat, css: 'mt-plinth-spin', pinColor: color });
  const stage = h('div', 'mt-setup-stage',
    h('header', 'mt-setup-head', pennant(seat, name, color)),
    h('div', 'model', card(id, team, color, { coat })),
    tankSpin);
  const ready = isReady(s, seat), row = button(`ready${seat}`, () => act.ready(seat, !isReady(s, seat)), 'mt-tile mt-spin mt-be-ready',
    h('span', 'mt-ready-mark', h('span', 'by-keys', keyCap(sign.lower ? icon('lower') : null, sign.text)), icon('tick')), h('strong', '', t.ready), pin(color));
  row.dataset.own = String(seat);
  row.setAttribute('aria-pressed', String(ready));
  const box = h('section', ready ? 'card mt-setup-card is-ready' : 'card mt-setup-card',
    stage,
    team ? mtSpin(`team${seat}`, '', (by) => set(s.setup.teams, seat, cycle(TEAM_IDS, team, by), (i) => teamOf(s.setup, i)),
      [flag(team), h('strong', '', t.teams[team])], { own: seat, pinColor: color }) : null,
    // Only once there is something to choose at this device, and then on every card
    hasCoats() ? mtSpin(`coat${seat}`, t.finish, (by) => { choose(s.setup, seat, id, cycle(coats, coat, by)); act.changed(); },
      [h('span', 'mt-coat-name', h('i', `mt-coat ${coat ?? 'own'}`), h('strong', '', coat ? t.coats[coat] : t.ownPaint))], { own: seat, css: coats.length > 1 ? 'mt-tile mt-spin mt-finish' : 'mt-tile mt-spin mt-finish is-only', pinColor: color, all: [t.ownPaint, ...COATS.map((c) => t.coats[c])] }) : null,
    row,
    ratingsOfTank(id));
  // What is taken does not change any more, until it is taken back
  if (ready) for (const b of box.querySelectorAll<HTMLButtonElement>('.mt-spin:not(.mt-be-ready), .mt-plinth-spin')) { lock(b); delete b.dataset.first; }
  box.style.setProperty('--seat', color);
  box.dataset.seat = String(seat);
  const device = s.seats[seat]?.id;
  if (device && s.leaving.has(device)) leaveCard(s, seat, device, act, box);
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
    const [name, line] = t.difficulties[set.difficulty], all = Object.keys(DIFFICULTIES) as Difficulty[], note = h('p', 'mt-rule-note', line);
    note.dataset.widest = all.map((d) => t.difficulties[d][1]).join('\n');
    return h('div', 'rules mt-rules-campaign', h('div', 'mt-rule-row',
      mtSpin('difficulty', t.difficulty, (by) => change({ difficulty: cycle(all, set.difficulty, by) }), [h('strong', '', name)], { css: 'mt-tile mt-spin mt-rule-spin', all: all.map((d) => t.difficulties[d][0]) }),
      note), shield);
  }
  const maps = [-1, ...ARENAS.map((_, i) => i)];
  return h('div', 'rules mt-rules-battle', h('div', 'mt-rule-row',
    mtSpin('wins', t.winsLabel, (by) => change({ wins: cycle<number>(WINS, set.wins, by) }), [h('strong', '', t.wins(set.wins))], { css: 'mt-tile mt-spin mt-rule-spin', all: WINS.map(t.wins) }),
    mtSpin('map', t.map, (by) => change({ map: cycle(maps, set.map, by) }), [h('strong', '', set.map < 0 ? t.newMaps : t.maps[set.map]!)],
      { css: 'mt-tile mt-spin mt-rule-spin mt-map-spin', prefix: mapPicture(set.map), all: [t.newMaps, ...t.maps] }),
    mtSpin('friendly', t.friendly, () => change({ friendly: !set.friendly }), [h('strong', '', set.friendly ? t.on : t.off)], { css: 'mt-tile mt-spin mt-rule-spin', all: [t.on, t.off] })), shield);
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

/** The button that begins says whom it waits for. Both things it can say have their room from the start, so it stays as large as it is. */
function startButton(s: State, act: Actions, sign: Sign, wrong: boolean): HTMLButtonElement {
  const people = s.seats.map((_, i) => i), nameOf = (i: number): string => s.visit?.people[i]?.name ?? t.player(i + 1), leads = !s.online || s.online.leads;
  // Whoever is alone waits for nobody: one press makes them ready, and held on it begins
  const late = people.length > 1 ? waiting(s) : [], waits = late.length > 0 || (!leads && !!s.old[s.mode]), can = !waits || leads;
  const names = late.length ? late.map(nameOf) : [s.online?.leaderName ?? ''];
  const says = h('span', 'mt-start-waits', h('span', 'mt-start-who', waitsFor(names)), leads ? h('small', '', t.anyway) : null);
  const go = h('span', 'mt-start-go', h('strong', '', t.start));
  (waits ? go : says).setAttribute('aria-hidden', 'true');
  const b = button('start', () => act.start(), wrong || !people.length || !can ? 'mt-tile mt-btn mt-main off' : 'mt-tile mt-btn mt-main', h('span', 'mt-start', go, people.length > 1 ? says : null));
  b.classList.toggle('is-waiting', waits);
  if (can && wouldBegin(s)) {
    held(b, sign);
    // Whoever leads can begin all the same
    if (people.length > 1 && leads) b.querySelector('.mt-hold')!.prepend(h('small', 'mt-anyway', t.anyway));
    return b;
  }
  if (!can) b.disabled = true;
  // Nothing begins, but the room for the key stays
  if (!s.old[s.mode] || !can) { b.append(holdKey(sign)); b.classList.add('waits'); }
  return b;
}

/** sign: what is printed on the button that begins */
export function setupScreen(s: State, act: Actions, okLabel: string, lead: number, sign: Sign): HTMLElement[] {
  if (s.visit && !s.visit.fits(s.mode)) return tooMany(s, act);
  initLook();
  const people = s.seats.length, list = s.mode === 'battle' ? botsOf(s.setup, people) : [];
  const wrong = s.mode === 'battle' ? problem(s.setup, people) : null;
  const theirs = !!s.online && !s.online.leads, given = <T extends HTMLElement>(e: T): T => (theirs ? lock(e) : e);
  const tankCards = [
    ...s.seats.map((_, i) => personCard(s, i, lead, act, sign)),
    ...list.map((b, i) => given(botCard(s, people, i, b, act))),
  ];
  const hasFree = !theirs && s.mode === 'battle' && people + list.length < BATTLE_SEATS;
  const cards = [...tankCards, ...(hasFree ? [freeSlot(s, people, okLabel, act)] : [])];
  const many = tankCards.length > 4;
  const start = startButton(s, act, sign, !!wrong);
  // The tank of one's own comes first: left and right change it right away
  const own = cards[lead]?.querySelector<HTMLElement>(`[data-own="${lead}"]`);
  if (own) own.dataset.first = '';
  else if (!theirs) start.dataset.first = '';

  const keys = [keyCap(icon('back')), keyCap(icon('on')), h('span', '', t.change), keyCap(sign.lower ? icon('lower') : null, sign.text), h('span', '', t.ready)];
  const hint = s.visit
    ? (s.visit.has('phone') ? h('div', 'mt-hint-bar', h('span', '', t.setupPhone))
      : h('div', 'mt-hint-bar', ...keys))
    : h('div', 'mt-hint-wrap',
      h('div', 'mt-hint-bar by-keys', ...keys),
      h('div', 'mt-hint-bar by-touch', h('span', '', t.setupTouch)));

  // What is wrong stands in the place of the hint. All that can be wrong has its room there from the start.
  const spot = h('div', 'mt-hint-spot', hint);
  if (s.mode === 'battle' && !theirs) {
    for (const id of ['teams', 'seats', 'large'] as const) {
      const bar = noticeBanner(id === wrong ? t.problem[id] : '');
      if (id === wrong) bar.classList.add('wrong');
      else { bar.dataset.widest = t.problem[id]; bar.setAttribute('aria-hidden', 'true'); }
      spot.append(bar);
    }
  } else if (wrong) { const bar = noticeBanner(t.problem[wrong]); bar.classList.add('wrong'); spot.append(bar); }
  spot.classList.toggle('is-wrong', !!wrong);
  const top = h('header', 'mt-setup-top', h('h1', '', s.mode === 'campaign' ? t.campaign : t.battle), spot);
  const cardsCss = many ? 'cards many' : cards.length === 5 ? 'cards five' : 'cards';
  const actions = theirs
    ? h('div', 'row go mt-setup-go', button('lobby', act.leave, 'mt-tile mt-btn', t.lobby), start)
    : h('div', 'row go mt-setup-go', button('back', act.toTitle, 'mt-tile mt-btn', t.back), start);
  const bottom = h('div', 'mt-setup-bar', given(rules(s, act)), actions);

  return [top, h('div', cardsCss, ...cards), bottom];
}

/** Everything that changes what the setup shows */
export const setupKey = (s: State): string => JSON.stringify([s.online?.key(), s.mode, s.setup, s.seats.map((d) => d?.id), s.seats.map((_, i) => isReady(s, i)), waiting(s), s.visit?.revision, !!s.old[s.mode], Array.from(s.leaving)]);
