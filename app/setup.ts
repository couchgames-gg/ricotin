/**
 * The page before a game, the same for both modes: a card for everybody who has joined, in a battle one for every bot as well,
 * and below what goes for the whole game.
 */
import { ARENAS, arena } from '../core/arenas';
import { BOT_LEVELS, DIFFICULTIES, RATINGS, TANKS, ratingsOf, type Difficulty } from '../core/content';
import { BOOK, COLS, INK, ROWS, SUGAR } from '../core/map';
import { TANK_IDS, TEAM_IDS, type TankId } from '../core/roster';
import { badge, button, flag, h, lock, spin, type Child } from './dom';
import { card } from './preview';
import { BATTLE_SEATS, CHOICES, WINS, botsOf, problem, tankOf, teamOf, type BotSetup, type Choice } from './setup-model';
import { colorOf, isCrowd, type Actions, type State } from './state';
import { TANK_NAMES, t } from './texts';

const cycle = <T>(of: readonly T[], now: T, by: 1 | -1): T => of[(of.indexOf(now) + by + of.length) % of.length]!;

function ratings(id: TankId): HTMLElement {
  const values = ratingsOf(TANKS[id]);
  return h('div', 'ratings', ...RATINGS.flatMap((r) => [h('span', '', t.ratings[r]), h('b', '', ...Array.from({ length: 5 }, (_, i) => h('i', i < values[r] ? 'full' : '')))]));
}
const head = (sign: HTMLElement, name: string, team: Child = null): HTMLElement => h('header', '', sign, h('em', '', name), team);

/** Changes the list of bots, which from then on is what somebody wants and not what makes the sides even */
function bots(s: State, people: number, change: (list: BotSetup[]) => void, act: Actions): void {
  const list = botsOf(s.setup, people).map((b) => ({ ...b }));
  change(list);
  s.setup.bots = list;
  act.changed();
}

function personCard(s: State, seat: number, lead: number, act: Actions): HTMLElement {
  const battle = s.mode === 'battle', id = tankOf(s.setup, s.mode, seat), team = battle ? teamOf(s.setup, seat) : null, color = colorOf(s, seat);
  const list = battle ? s.setup.battleTanks : s.setup.tanks;
  const set = <T>(into: T[], at: number, value: T, fallback: (i: number) => T): void => {
    for (let i = 0; i < at; i++) into[i] ??= fallback(i);
    into[at] = value;
    act.changed();
  };
  const name = s.visit?.people[seat]?.name ?? t.player(seat + 1);
  const box = h('section', 'card', head(badge(color, seat, battle && isCrowd(s)), name, team && flag(team)), card(id, team, color),
    spin(`tank${seat}`, '', (by) => set(list, seat, cycle(TANK_IDS, id, by), () => 'sherman'), [h('strong', '', TANK_NAMES[id])], seat),
    team && spin(`team${seat}`, t.team, (by) => set(s.setup.teams, seat, cycle(TEAM_IDS, team, by), (i) => teamOf(s.setup, i)), [t.teams[team]], seat),
    ratings(id));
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
  const color = colorOf(s, people + at), set = (change: Partial<BotSetup>) => bots(s, people, (l) => { Object.assign(l[at]!, change); }, act);
  const box = h('section', 'card bot', head(badge(color, people + at, isCrowd(s)), t.bot, flag(bot.team)),
    bot.tank === 'random' ? h('div', 'tank unknown', '?') : card(bot.tank, bot.team, color),
    spin(`btank${at}`, '', (by) => set({ tank: cycle<Choice>(CHOICES, bot.tank, by) }), [h('strong', '', bot.tank === 'random' ? t.chance : TANK_NAMES[bot.tank])]),
    spin(`bteam${at}`, t.team, (by) => set({ team: cycle(TEAM_IDS, bot.team, by) }), [t.teams[bot.team]]),
    spin(`blevel${at}`, t.level, (by) => set({ level: cycle(BOT_LEVELS, bot.level, by) }), [t.levels[bot.level]]),
    button(`bremove${at}`, () => bots(s, people, (l) => { l.splice(at, 1); }, act), 'small second', t.remove));
  box.style.setProperty('--seat', color);
  return box;
}

/** A small picture of a map */
function mapPicture(index: number): HTMLElement {
  if (index < 0) return h('div', 'map unknown', '?');
  const c = h('canvas', 'map'), k = 6;
  c.width = COLS * k; c.height = ROWS * k;
  const g = c.getContext('2d')!, grid = arena(index).grid, tints: Record<number, string> = { [BOOK]: '#6b3620', [SUGAR]: '#c99a55', [INK]: '#22335f' };
  g.fillStyle = '#e4d7b0';
  g.fillRect(0, 0, c.width, c.height);
  grid.forEach((cell, i) => {
    if (!cell) return;
    g.fillStyle = tints[cell]!;
    g.fillRect((i % COLS) * k, Math.floor(i / COLS) * k, k, k);
  });
  return c;
}

function rules(s: State, act: Actions): HTMLElement {
  const set = s.setup;
  if (s.mode === 'campaign') {
    const [name, line] = t.difficulties[set.difficulty], all = Object.keys(DIFFICULTIES) as Difficulty[];
    return h('div', 'rules',
      h('div', '', spin('difficulty', t.difficulty, (by) => { set.difficulty = cycle(all, set.difficulty, by); act.changed(); }, [h('strong', '', name)]), h('p', 'line', line)));
  }
  const maps = [-1, ...ARENAS.map((_, i) => i)];
  return h('div', 'rules',
    spin('wins', t.winsLabel, (by) => { set.wins = cycle<number>(WINS, set.wins, by); act.changed(); }, [t.wins(set.wins)]),
    h('div', 'mapbox', mapPicture(set.map), spin('map', t.map, (by) => { set.map = cycle(maps, set.map, by); act.changed(); }, [set.map < 0 ? t.chance : t.maps[set.map]!])),
    spin('friendly', t.friendly, () => { set.friendly = !set.friendly; act.changed(); }, [set.friendly ? t.on : t.off]));
}

/** Somebody has come while the campaign was being set up */
function tooMany(s: State, act: Actions): HTMLElement[] {
  const on = button('battle', () => act.openSetup('battle'), 'big', t.playBattle);
  on.dataset.first = '';
  const leads = !s.online || s.online.leads;
  return [
    h('h2', '', t.campaign), h('p', '', t.upToFour),
    ...(leads ? [h('div', 'row go', button('back', act.toTitle, 'second', t.back), on)]
      : [h('p', 'line', t.online.chooses(s.online!.leaderName)), button('lobby', act.leave, 'second', t.lobby)]),
  ];
}

export function setupScreen(s: State, act: Actions, okLabel: string, lead: number): HTMLElement[] {
  if (s.visit && !s.visit.fits(s.mode)) return tooMany(s, act);
  const people = s.seats.length, list = s.mode === 'battle' ? botsOf(s.setup, people) : [];
  const wrong = s.mode === 'battle' ? problem(s.setup, people) : null;
  const theirs = !!s.online && !s.online.leads, given = <T extends HTMLElement>(e: T): T => (theirs ? lock(e) : e);
  const cards = [
    ...s.seats.map((_, i) => personCard(s, i, lead, act)),
    ...list.map((b, i) => given(botCard(s, people, i, b, act))),
    ...(!theirs && s.mode === 'battle' && people + list.length < BATTLE_SEATS
      ? [button('addbot', () => bots(s, people, (l) => { l.push({ tank: 'random', team: l.length % 2 ? 'germany' : 'usa', level: 'normal' }); }, act), 'card add', h('strong', '', '+'), t.addBot)] : []),
  ];
  const start = button('start', () => act.start(), wrong || !people ? 'big off' : 'big', t.start);
  // The tank of one's own comes first: left and right change it right away
  const own = cards[lead]?.querySelector<HTMLElement>(`[data-own="${lead}"]`);
  if (own) own.dataset.first = '';
  else if (!theirs) start.dataset.first = '';
  return [
    h('h2', '', s.mode === 'campaign' ? t.campaign : t.battle),
    // With many cards what goes for everybody is beside them, below there is no height left
    ...(cards.length > 4 ? [h('div', 'beside', h('div', 'cards many', ...cards), given(rules(s, act)))] : [h('div', 'cards', ...cards), given(rules(s, act))]),
    ...(wrong ? [h('p', 'wrong', t.problem[wrong])] : []),
    ...(theirs ? [h('p', 'line', t.online.starts(s.online!.leaderName))] : [h('div', 'row go', button('back', act.toTitle, 'second', t.back), start)]),
    ...(theirs ? [button('lobby', act.leave, 'second', t.lobby)] : []),
    ...(s.visit ? (s.visit.has('phone') ? [h('p', 'dim', t.setupPhone)] : []) : [h('p', 'dim by-keys', t.setupHow(okLabel)), h('p', 'dim by-touch', t.setupTouch)]),
  ];
}

/** Everything that changes what the setup shows */
export const setupKey = (s: State): string => JSON.stringify([s.online?.key(), s.mode, s.setup, s.seats.map((d) => d?.id), s.visit?.revision]);
