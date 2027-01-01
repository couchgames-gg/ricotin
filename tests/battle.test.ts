import { expect, test } from 'vitest';
import { ARENAS, arena } from '../core/arenas';
import { closed, createBattle, deckOf, neighbours, setBuild, stepBattle, type Battle, type BattleSetup } from '../core/battle';
import { BATTLE, BUILD, MINE, PICK, TICK, type BotLevel } from '../core/content';
import { takeBattleFrame, takeFrame } from '../core/frame';
import { COLS, ROWS } from '../core/map';
import { TEAM_IDS, TANK_IDS, type TeamId } from '../core/roster';
import { createRun } from '../core/run';
import { still, stepWorld, type World } from '../core/world';

/** One seat per letter, a team per letter */
const setup = (teams: string, bot = true, level: BotLevel = 'normal'): BattleSetup => ({
  seats: [...teams].map((t, i) => ({ tank: TANK_IDS[i]!, team: TEAM_IDS['abcd'.indexOf(t)] as TeamId, bot, level })),
});
const until = (b: Battle, done: () => boolean, seconds = 400): void => {
  for (let i = 0; i < seconds / TICK && !done(); i++) stepBattle(b);
  expect(done()).toBe(true);
};
const playing = (b: Battle): Battle => { until(b, () => b.phase === 'play'); return b; };
/** An empty field with the tanks where a test wants them */
const field = (b: Battle, ...at: [number, number][]): World => {
  const w = playing(b).world;
  w.grid.fill(0);
  at.forEach(([x, y], i) => Object.assign(w.tanks[i]!, { x, y, cool: 0 }));
  return w;
};
const run = (w: World, seconds: number): void => { for (let i = 0; i < seconds / TICK; i++) stepWorld(w, []); };

test('takes 2 to 8 seats in 2 to 4 teams', () => {
  for (const bad of ['a', 'aa', 'abcdabcda']) expect(() => createBattle(1, setup(bad)), bad).toThrow();
  for (const good of ['ab', 'aabb', 'abcd', 'aaaaaaab', 'abc']) expect(createBattle(1, setup(good)).world.tanks).toHaveLength(good.length);
});

test.each(['ab', 'aabb', 'abc', 'abcd', 'aaaaaaab'])('bots alone fight a whole match: %s', (teams) => {
  const b = createBattle(5, { ...setup(teams), wins: 2 }), maps: number[] = [];
  let round = 0;
  until(b, () => {
    if (b.round !== round) { round = b.round; maps.push(b.map); }
    return b.phase === 'won';
  }, 1200);
  expect(Math.max(...b.wins)).toBe(2);
  expect(b.winner).toBe(b.teams[b.wins.indexOf(2)]);
  expect(maps.every((i) => ARENAS[i])).toBe(true);
  expect(new Set(maps).size).toBe(Math.min(maps.length, ARENAS.length));
}, 60_000);
test('two teams sit across from each other, of four everybody has one neighbour', () => {
  expect(drawn('ab', 30).every((r) => !r.near.length && Math.hypot(r.at[0]!.x - r.at[1]!.x, r.at[0]!.y - r.at[1]!.y) > 14)).toBe(true);
  expect(drawn('abcd', 30).every((r) => [...r.near.join('')].sort().join('') === '0123')).toBe(true);
});

/** Rounds in which the second seat loses at once */
const maps = (b: Battle, rounds: number): number[] => Array.from({ length: rounds }, () => {
  playing(b);
  const { map, round } = b;
  b.world.tanks[1]!.alive = false;
  until(b, () => b.round > round || b.phase === 'won', 5);
  return map;
});
const many = (more: Partial<BattleSetup>, seed = 4): Battle => createBattle(seed, { ...setup('ab', false), wins: 1000, reward: 'none', ...more });

test('every round has another map, and none comes again before all others have been there', () => {
  const n = ARENAS.length, all = maps(many({}), 4 * n);
  for (let i = 0; i < 4; i++) expect(new Set(all.slice(i * n, (i + 1) * n)).size).toBe(n);
  // Also where the deck is shuffled anew there is something in between
  all.forEach((map, i) => { const was = all.lastIndexOf(map, i - 1); if (i && was >= 0) expect(i - was).toBeGreaterThan(4); });
  expect(maps(many({}, 5), n)).not.toEqual(all.slice(0, n));
});
test('the next battle goes on with the same deck', () => {
  const n = ARENAS.length, one = many({}), first = maps(one, 5), deck = deckOf(JSON.parse(JSON.stringify(one.deck)));
  // The sixth has been dealt already
  const second = maps(many({ deck }, 77), n - 6);
  expect(new Set([...first, one.map, ...second]).size).toBe(n);
  expect(deck).toEqual(one.deck);
});
test('a map that has been chosen stays, and so does that of a battle saved before there was a deck', () => {
  const b = many({ map: 3 });
  expect(b.deck).toBeUndefined();
  expect(new Set(maps(b, 6))).toEqual(new Set([3]));
});
test('whatever was stored as a deck, every map is in it once', () => {
  expect(deckOf(null)).toEqual({ next: [], gone: [] });
  expect(deckOf({ next: 'x', gone: [99, -1, 1.5, '2'] })).toEqual({ next: [], gone: [] });
  const d = deckOf({ next: [3, 3, 4], gone: [4, 1, 400] });
  expect(d.gone).toEqual([4, 1]);
  expect(d.next[0]).toBe(3);
  expect([...d.next, ...d.gone].sort((a, z) => a - z)).toEqual(ARENAS.map((_, i) => i));
});

test('a round ends even if nobody does anything, and nobody takes it if all go at once', () => {
  const b = createBattle(2, { ...setup('ab', false), map: 0 });
  playing(b);
  // The same distance from the edge
  const [a, c] = b.world.tanks as [World['tanks'][number], World['tanks'][number]];
  Object.assign(a, { x: 7.5, y: 7.5 }); Object.assign(c, { x: 14.5, y: 7.5 });
  until(b, () => b.phase !== 'play', BATTLE.limit + ROWS / 2 / BATTLE.shrink + 1);
  expect([b.phase, b.taker, b.wins]).toEqual(['down', null, [0, 0]]);
  until(b, () => b.phase === 'pick', 5);
  until(b, () => b.round === 2, PICK.time + 1);
});

test('the closing field takes whoever is further out first', () => {
  const b = createBattle(2, setup('ab', false));
  playing(b);
  Object.assign(b.world.tanks[0]!, { x: 1.5, y: 7.5 }); Object.assign(b.world.tanks[1]!, { x: COLS / 2, y: 7.5 });
  b.t = BATTLE.limit - TICK;
  until(b, () => b.phase !== 'play', 20);
  expect([b.phase, b.taker]).toEqual(['clear', b.teams[1]]);
  // It stays as it is while everybody sees who has won and chooses, and is open again on the next field
  const shut = closed(b);
  expect(shut).toBeGreaterThan(0);
  until(b, () => { if (b.round === 1) expect(closed(b)).toBe(shut); return b.round === 2; }, 30);
  expect(closed(b)).toBe(-BATTLE.limit * BATTLE.shrink);
});

test('a battle is plain JSON and goes on the same after a reload', () => {
  const a = createBattle(9, setup('abcd', true, 'hard'));
  for (let i = 0; i < 900; i++) stepBattle(a);
  const c = JSON.parse(JSON.stringify(a)) as Battle;
  for (let i = 0; i < 900; i++) { stepBattle(a); stepBattle(c); }
  expect(JSON.stringify(c)).toBe(JSON.stringify(a));
});

test.each([[true, false], [false, true]])('friendly fire %s: the team mate lives %s', (friendly, lives) => {
  const b = createBattle(1, { ...setup('aab', false), friendly }), w = field(b, [3.5, 3.5], [7.5, 3.5], [18.5, 12.5]);
  b.seats[0]!.input = { ...still(), aim: 0, fire: true };
  for (let i = 0; i < 90; i++) stepBattle(b);
  expect(w.tanks[1]!.alive).toBe(lives);
});

test('the own ricochet is deadly without friendly fire too', () => {
  const w = field(createBattle(1, { ...setup('ab', false), friendly: false }), [3.5, 3.5], [18.5, 12.5]);
  stepWorld(w, [{ ...still(), aim: Math.PI, fire: true }]);
  run(w, 2);
  expect(w.tanks[0]!.alive).toBe(false);
});

test('a seat drives what it is built to, from the next round on', () => {
  const b = createBattle(1, { ...setup('ab', false), reward: 'none' });
  setBuild(b, 0, { ...BUILD, magazine: 2, mines: 1, mineRadius: 3.5, shellSpeed: 8, bounces: 3, cooldown: 0, armour: true });
  expect(b.world.tanks[0]!.build!.magazine).toBe(BUILD.magazine);
  playing(b);
  Object.assign(b.world.tanks[1]!, { alive: false });
  until(b, () => b.round === 2);
  const w = field(b, [3.5, 3.5], [18.5, 12.5]);
  // Apart in time, or the shells meet and cancel each other out
  for (let i = 0; i < 5; i++) { stepWorld(w, [{ ...still(), aim: Math.PI / 2, fire: true, mine: true }]); run(w, 0.05); }
  expect(w.shells).toHaveLength(2);
  expect([w.mines.length, w.mines[0]!.reach, w.shells[0]!.left]).toEqual([1, 3.5, 3]);
  expect(Math.hypot(w.shells[0]!.vx, w.shells[0]!.vy)).toBeCloseTo(8);
  const f = takeBattleFrame(b);
  expect(f.kit![0]).toEqual({ shots: 2, mines: 1, blast: 3.5, second: 'mine' });
  expect(f.tanks[0]!.slice(7)).toEqual([0, 0]);
  expect(f.armoured).toEqual([100]);
});

test('armour takes one hit, the whole of a blast counting as one', () => {
  const b = createBattle(1, { seats: setup('ab', false).seats.map((s) => ({ ...s, build: { ...BUILD, armour: true } })) });
  const w = field(b, [3.5, 3.5], [18.5, 12.5]), me = w.tanks[0]!;
  me.hull = 0;
  const boom = () => { w.mines.push({ id: 1, owner: 101, x: me.x, y: me.y, t: TICK, age: 0 }); run(w, MINE.lasts + 0.2); };
  boom();
  expect([me.alive, me.armoured]).toEqual([true, false]);
  boom();
  expect(me.alive).toBe(false);
});

test('the frame tells both modes apart', () => {
  const b = createBattle(3, setup('abc')), f = takeBattleFrame(b);
  expect(f.crew!.map((c) => [c.tank, c.team, c.bot])).toEqual(b.seats.map((s) => [s.crew.tank, s.crew.team, true]));
  expect(f.battle).toMatchObject({ round: 1, need: BATTLE.wins, taker: null, winner: null, left: BATTLE.limit, close: 0 });
  expect(f.battle!.teams.map((t) => t.up)).toEqual([1, 1, 1]);
  expect(f.tanks.map((t) => t[1])).toEqual([-1, -2, -3]);
  const g = takeFrame(createRun(1, 2, 100, 1, ['tiger']));
  expect(g.battle).toBeUndefined();
  expect(g.crew).toEqual([{ tank: 'tiger', team: null, bot: false }, { tank: 'sherman', team: null, bot: false }]);
});

/** Where the teams start in so many rounds, and which of them are neighbours then. Every round is decided at once. */
function drawn(teams: string, rounds: number, seed = 3): { at: { x: number; y: number }[]; near: string[]; places: string[] }[] {
  const b = createBattle(seed, { ...setup(teams, false), wins: 1000, reward: 'none' });
  return Array.from({ length: rounds }, () => {
    const { round } = b, { starts } = arena(b.map), places = b.places!, at = places.map((p) => starts[p]![0]!), near = neighbours(at).map((pair) => pair.join(''));
    // The tanks are where it says
    b.world.tanks.forEach((tank) => expect(starts[places[tank.side!]!]!.some((s) => s.x === tank.x && s.y === tank.y)).toBe(true));
    playing(b);
    for (const tank of b.world.tanks) if (tank.side) tank.alive = false;
    until(b, () => b.round > round, 5);
    return { at, near, places };
  });
}
test.each([['ab', 2], ['aabb', 2], ['abc', 3], ['abcd', 4]] as const)('the starts of %s are drawn anew every round, never with the same neighbours twice in a row', (teams, n) => {
  const all = drawn(teams, 240), beside = Array.from({ length: n }, () => 0);
  all.forEach(({ near, at }, i) => {
    near.forEach((pair) => { for (const team of pair) beside[+team]!++; });
    if (!i) return;
    expect(near.filter((pair) => all[i - 1]!.near.includes(pair)), `round ${i + 1}`).toEqual([]);
    if (n === 2) expect(at).not.toEqual(all[i - 1]!.at);
  });
  // Over a battle everybody has a neighbour equally often
  expect(Math.max(...beside) - Math.min(...beside)).toBeLessThanOrEqual(1);
  if (n === 3) {
    const luck = [0, 0, 0];
    all.forEach(({ places }) => places.forEach((p, i) => { luck[i]! += Math.max(0, 'YZ'.indexOf(p[0]!) + 1); }));
    expect(Math.max(...luck) - Math.min(...luck)).toBeLessThanOrEqual(3);
  }
  // By chance: another battle has another order, and no team has a side of its own
  expect(drawn(teams, 12, 4).map((r) => r.places)).not.toEqual(all.slice(0, 12).map((r) => r.places));
  for (let team = 0; team < n; team++) {
    const left = all.filter(({ at }) => at[team]!.x < COLS / 2).length / all.length, top = all.filter(({ at }) => at[team]!.y < ROWS / 2).length / all.length;
    for (const share of [left, top]) { expect(share).toBeGreaterThan(0.35); expect(share).toBeLessThan(0.65); }
  }
});
test('with three teams nobody is always in a corner', () => {
  const corner = ({ x, y }: { x: number; y: number }): boolean => Math.min(x, COLS - x) < 3 && Math.min(y, ROWS - y) < 3;
  const all = drawn('abc', 48).flatMap((r) => r.at), share = all.filter(corner).length / all.length;
  expect(share).toBeLessThan(0.8);
});
test('a battle that was saved before the starts were drawn goes on', () => {
  const b = many({}), old = JSON.parse(JSON.stringify(b)) as Battle & { turn?: number };
  for (const key of ['deck', 'places', 'from', 'beside', 'luck', 'next'] as const) delete old[key];
  old.turn = 2;
  expect(new Set(maps(old, 4)).size).toBe(1);
  expect(old.places).toHaveLength(2);
});
