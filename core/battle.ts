/** A battle of teams: rounds on changing maps until one team has enough wins. Plain JSON like a run, people and bots alike at the seats. */
import { ARENAS, CLOSE, TEAM_MOST, arena, type Arena, type Place } from './arenas';
import { botInput } from './bot';
import { BATTLE, PICK, REWARDS, TANKS, TICK, WEAPONS, profileOf, type BotLevel, type Build, type Reward, type RewardId, type UpgradeId } from './content';
import { COLS, ROWS, flow } from './map';
import { next, pick } from './rng';
import { TEAM_IDS, type Crew, type TeamId } from './roster';
import { stepSeats, type Phase } from './run';
import { bear, withShield, type NewWay } from './shield';
import { botPick, open as raisable, picked, raised, startPicking, type Picking } from './upgrades';
import { buildOf, destroy, fit, sideOf, still, tank, type Event, type Input, type World } from './world';

export const BATTLE_LIMITS = { seats: [2, 8], teams: [2, 4] } as const;

export interface BattleSetup {
  /** level: bots only, normal if missing */
  seats: readonly (Crew & { team: TeamId; level?: BotLevel; build?: Build })[];
  wins?: number;
  /** false: shells and mines spare the own team */
  friendly?: boolean;
  /** Index into ARENAS, for every round. If missing, every round has another one from the deck. */
  map?: number;
  /** What the battle before has left of the deck, see deal() */
  deck?: Deck;
  /** Who chooses how much after a round, even if missing */
  reward?: RewardId;
  /** Seconds to choose */
  pickTime?: number;
  /** See shield.ts */
  shield?: NewWay;
}
export interface BattleSeat { crew: Crew; level: BotLevel; build: Build; /** Foes destroyed in the whole match */ kills: number; /** In this round */ now: number; input: Input; press: number }
/** The maps like a deck of cards: next are those to come, gone those that have been there since it was shuffled, both as indices into ARENAS */
export interface Deck { next: number[]; gone: number[] }
export interface Battle {
  rng: number;
  seats: BattleSeat[];
  /** The side of a tank is the index of its team in here */
  teams: TeamId[];
  wins: number[];
  need: number;
  friendly: boolean;
  round: number;
  phase: Phase;
  t: number;
  /** Index into ARENAS */
  map: number;
  /** Missing: the map has been chosen and stays. So does that of a battle from before there was a deck. */
  deck?: Deck;
  /** By team: the place where it has started this round, where that is, and in how many rounds it had a neighbour */
  places?: Place[];
  from?: { x: number; y: number }[];
  /** By team, of three: 0, 1 or 2 for the place of every round, the better ones count more. See `three` in arenas.ts. */
  luck?: number[];
  beside?: number[];
  /** The teams that are next to each other this round, as indices */
  next?: [number, number][];
  reward: RewardId;
  pickTime: number;
  pick?: Picking;
  /** An improvement the team that has won the last round has for this one */
  loan?: { team: TeamId; id: UpgradeId };
  world: World;
  /** Steps to the closest foe by side, and to the middle of the field */
  ways: number[][];
  middle: number[];
  taker: TeamId | null;
  winner: TeamId | null;
  /** What closed() said when the round was decided. It stays like that until the next one is set up. */
  shut?: number;
  /** Another way to have the shield, see shield.ts */
  shield?: NewWay;
  events: Event[];
}

/** Tiles the field has closed in, negative while there is time left */
export const closed = (b: Battle): number => (b.phase === 'play' ? (b.t - BATTLE.limit) * BATTLE.shrink : b.shut ?? -BATTLE.limit * BATTLE.shrink);
export const teamsUp = (b: Battle): number[] => [...new Set(b.world.tanks.filter((t) => t.alive).map(sideOf))];
export const isDecided = (b: Battle): boolean => b.phase === 'won';

const orders = <T>(list: readonly T[]): T[][] => (list.length < 2 ? [list.slice()] : list.flatMap((one, i) => orders([...list.slice(0, i), ...list.slice(i + 1)]).map((rest) => [one, ...rest])));
/** Of three teams the two that are closest to each other, of four whoever shares a side of the field */
export function neighbours(at: readonly { x: number; y: number }[]): [number, number][] {
  const pairs = at.flatMap((p, i) => at.slice(i + 1).map((q, k) => ({ pair: [i, i + 1 + k] as [number, number], way: far(p, q) })));
  if (at.length !== 3) return pairs.filter((p) => p.way < CLOSE).map((p) => p.pair);
  // Where two pairs are equally close the place decides and not the order of the teams, otherwise the first one would count as a neighbour more often
  const where = ({ pair }: { pair: [number, number] }): number => pair.reduce((sum, i) => sum + at[i]!.y * COLS * 2 + at[i]!.x, 0);
  return [pairs.sort((a, b) => (Math.abs(a.way - b.way) > 0.01 ? a.way - b.way : where(a) - where(b)))[0]!.pair];
}
/**
 * Who starts where, by chance among what is fairest: nobody has the neighbour of the round before again, everybody has one
 * equally often, of three teams nobody has the better places more often, and nobody starts where they did before, on whichever map.
 */
const far = (p: { x: number; y: number }, q: { x: number; y: number }): number => Math.hypot(p.x - q.x, p.y - q.y), SAME = 5;
const spread = (list: readonly number[]): number => Math.max(...list) - Math.min(...list);
function draw(b: Battle, { starts, sets }: Arena): Place[] {
  const teams = b.teams.map((_, i) => i), was = b.next ?? [], beside = teams.map((i) => b.beside?.[i] ?? 0);
  const all = sets[teams.length]!.flatMap(orders).map((places) => {
    const at = places.map((p) => starts[p]![0]!), near = neighbours(at);
    const count = beside.map((n, i) => n + (near.some((pair) => pair.includes(i)) ? 1 : 0));
    const luck = places.map((p, i) => (b.luck?.[i] ?? 0) + Math.max(0, 'YZ'.indexOf(p[0]!) + 1));
    const again = near.filter(([i, j]) => was.some(([k, l]) => i === k && j === l)).length, stays = at.filter((p, i) => b.from?.[i] && far(p, b.from[i]!) < SAME).length;
    return { places, at, near, count, luck, cost: again * 1000 + spread(count) * 10 + spread(luck) * 5 + stays };
  });
  const least = Math.min(...all.map((o) => o.cost)), one = pick(b, all.filter((o) => o.cost === least));
  b.next = one.near;
  b.beside = one.count;
  b.luck = one.luck;
  b.from = one.at.map(({ x, y }) => ({ x, y }));
  return (b.places = one.places);
}
/** Everybody looks to the middle at first */
const facing = ({ x, y }: { x: number; y: number }): number => (Math.abs(x - COLS / 2) > 4 ? (x > COLS / 2 ? Math.PI : 0) : y > ROWS / 2 ? -Math.PI / 2 : Math.PI / 2);

/** So many maps have to be between two times of the same one, also when the deck has just been shuffled */
const BETWEEN = 8;
function shuffled<T>(b: Battle, list: readonly T[]): T[] {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(next(b) * (i + 1)); [out[i], out[j]] = [out[j]!, out[i]!]; }
  return out;
}
/** The next map: none comes again before all others have been there */
function deal(b: Battle, deck: Deck): number {
  if (!deck.next.length) {
    const late = deck.gone.slice(-BETWEEN), all = shuffled(b, ARENAS.map((_, i) => i));
    // Those that have just been there do not come first
    const first = all.filter((i) => !late.includes(i)).slice(0, BETWEEN);
    deck.next = [...first, ...all.filter((i) => !first.includes(i))];
    deck.gone = [];
  }
  const map = deck.next.shift()!;
  deck.gone.push(map);
  return map;
}
/** Whatever was stored: no map is in it twice, and one that is new comes last. Without anything it is shuffled when the first one is needed. */
export function deckOf(v: unknown): Deck {
  const { next: left, gone: done } = (v && typeof v === 'object' ? v : {}) as Partial<Record<keyof Deck, unknown>>, seen = new Set<number>();
  const list = (x: unknown): number[] => (Array.isArray(x) ? x : []).filter((i): i is number => Number.isInteger(i) && !!ARENAS[i as number] && !seen.has(i as number) && !!seen.add(i as number));
  const gone = list(done), to = list(left);
  return { gone, next: seen.size ? [...to, ...ARENAS.map((_, i) => i).filter((i) => !seen.has(i))] : [] };
}

function open(b: Battle): void {
  b.round++;
  delete b.pick;
  delete b.shut;
  if (b.deck) b.map = deal(b, b.deck);
  const field = arena(b.map), { grid, starts } = field, where = draw(b, field), taken = b.teams.map(() => 0);
  const tanks = b.seats.map((s, i) => {
    const side = b.teams.indexOf(s.crew.team!), at = starts[where[side]!]![taken[side]!++]!;
    const build = b.loan?.team === s.crew.team ? raised(s.build, b.loan!.id) : s.build;
    return { ...fit(tank(100 + i, i, null, at.x, at.y, facing(starts[where[side]!]![0]!)), build), side };
  });
  b.world = { rng: Math.floor(next(b) * 4294967296), time: 0, nextId: 1000, grid, tanks, shells: [], mines: [], blasts: [], flow: [], kills: [], events: [], friendly: b.friendly };
  if (b.shield) bear(b.world, b.shield);
  b.ways = [];
  b.middle = flow(grid, [-1.5, -0.5, 0.5, 1.5].flatMap((x) => [-1, 0, 1].map((y) => ({ x: COLS / 2 + x, y: ROWS / 2 + y }))));
  b.taker = null;
  for (const s of b.seats) { s.input = still(); s.press = 0; s.now = 0; }
  enter(b, 'card');
}

/** One improvement that everybody of the team can still take */
function lend(b: Battle, team: TeamId): void {
  const builds = b.seats.filter((s) => s.crew.team === team).map((s) => s.build);
  const [first = [], ...rest] = builds.map((x) => raisable(withShield(x, b.shield)));
  // A rocket in the place of another one is no gift
  const miners = builds.every((x) => x.second === 'mine');
  const common = first.filter((id) => rest.every((ids) => ids.includes(id)) && (miners || !WEAPONS.includes(id)));
  if (common.length) b.loan = { team, id: common[Math.floor(next(b) * common.length)]! };
}

/** After a round: who chooses how much, after the rule of the match */
function reward(b: Battle): void {
  const rule: Reward = REWARDS[b.reward], most = Math.max(0, ...b.seats.map((s) => s.now));
  delete b.loan;
  const won = b.seats.map((s) => s.crew.team === b.taker);
  const count = b.seats.map((s, i) => (!b.taker ? rule.draw : won[i] ? rule.win : rule.lose) + (rule.best && most && s.now === most ? 1 : 0));
  if (rule.loan && b.taker) lend(b, b.taker);
  b.pick = startPicking(b, count, won.map((w) => (b.taker && !w ? rule.more ?? 0 : 0)));
  if (b.pick.left.every((n) => !n)) { open(b); return; }
  enter(b, 'pick');
  b.seats.forEach((s, i) => { if (s.crew.bot) botPick(b, i, s.level === 'easy'); });
}
function enter(b: Battle, phase: Phase): void { b.phase = phase; b.t = 0; }

export function createBattle(seed: number, setup: BattleSetup): Battle {
  const teams = [...new Set(setup.seats.map((s) => s.team))];
  const within = (n: number, [least, most]: readonly [number, number]): boolean => n >= least && n <= most;
  if (!within(setup.seats.length, BATTLE_LIMITS.seats) || !within(teams.length, BATTLE_LIMITS.teams) || teams.some((t) => !TEAM_IDS.includes(t)))
    throw new Error('a battle takes 2 to 8 seats in 2 to 4 teams');
  if (teams.some((t) => setup.seats.filter((s) => s.team === t).length > TEAM_MOST)) throw new Error('a team is too large');
  const b: Battle = {
    rng: seed >>> 0,
    seats: setup.seats.map((s) => ({ crew: { tank: s.tank, team: s.team, bot: s.bot, ...(s.coat && { coat: s.coat }) }, level: s.level ?? 'normal', build: { ...(s.build ?? TANKS[s.tank]) }, kills: 0, now: 0, input: still(), press: 0 })),
    teams, wins: teams.map(() => 0), need: setup.wins ?? BATTLE.wins, friendly: setup.friendly ?? true,
    reward: setup.reward ?? 'even', pickTime: setup.pickTime ?? PICK.time,
    round: 0, phase: 'card', t: 0, map: setup.map ?? 0, ...(setup.map === undefined && { deck: deckOf(setup.deck) }), world: undefined as unknown as World, ways: [], middle: [], taker: null, winner: null, events: [], ...(setup.shield && { shield: setup.shield }),
  };
  if (!ARENAS[b.map]) throw new Error('there is no such map');
  open(b);
  return b;
}

/** Counts from the next round on */
export function setBuild(b: Battle, seat: number, build: Build): void { b.seats[seat]!.build = { ...build }; }

function botInputs(b: Battle): (Input | undefined)[] {
  const w = b.world;
  // Once for every side, a few times a second
  if (!b.ways.length || Math.round(w.time / TICK) % 20 === 0)
    b.ways = b.teams.map((_, side) => flow(w.grid, w.tanks.filter((t) => t.alive && sideOf(t) !== side)));
  return b.seats.map((s, i) => {
    const t = w.tanks[i]!;
    return s.crew.bot && t.alive ? botInput(w, t, s.level, b.ways[sideOf(t)]!, b.middle, closed(b)) : undefined;
  });
}

function play(b: Battle): void {
  const w = b.world;
  stepSeats(w, b.seats, botInputs(b));
  for (const [name, , , id] of w.events) {
    const s = b.seats[id - 100];
    // Their pause comes on top of the reload, and a reload that has been improved shortens it as it does the hurry of a person
    if (s?.crew.bot && name === 'shot') { const t = w.tanks[id - 100]!; t.cool += profileOf(s.level).rest * Math.min(1, buildOf(t).cooldown / TANKS[s.crew.tank].cooldown); }
  }
  const close = closed(b);
  for (const t of w.tanks) if (close > 0 && Math.min(t.x, COLS - t.x, t.y, ROWS - t.y) < close) destroy(w, t, t.id);
  for (const [by, id] of w.kills) {
    const s = b.seats[by];
    if (s && sideOf(w.tanks[by]!) !== sideOf(w.tanks[id - 100]!)) { s.kills++; s.now++; }
  }
  w.kills = [];
  const up = teamsUp(b);
  if (up.length > 1) return;
  const side = up[0];
  b.shut = close;
  b.taker = side === undefined ? null : b.teams[side]!;
  if (side !== undefined && ++b.wins[side]! >= b.need) b.winner = b.taker;
  b.events.push([side === undefined ? 'down' : 'clear', 0, 0, -1]);
  enter(b, side === undefined ? 'down' : 'clear');
}

function after(b: Battle): void {
  if (b.t < BATTLE.end) return;
  if (b.winner) { enter(b, 'won'); return; }
  reward(b);
}

const NEXT: Partial<Record<Phase, (b: Battle) => void>> = {
  card: (b) => { if (b.t >= BATTLE.card) enter(b, 'ready'); },
  ready: (b) => { if (b.t >= BATTLE.ready) { enter(b, 'play'); b.events.push(['go', 0, 0, -1]); } },
  play,
  clear: after,
  down: after,
  pick: (b) => { if (picked(b, b.t, b.pickTime)) open(b); },
};

export function stepBattle(b: Battle): void {
  b.t += TICK;
  NEXT[b.phase]?.(b);
  if (b.world.events.length) { b.events.push(...b.world.events); b.world.events = []; }
}
