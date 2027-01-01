import { describe, expect, it } from 'vitest';
import { destroy, still } from '../core/world';
import { fresh } from '../app/setup-model';
import { MOST_STATE, Room } from '../net/room';
import type { Battle } from '../core/battle';
import type { Run } from '../core/run';
import { built } from '../core/content';
import { pick, startBuilding } from '../core/upgrades';
import { Net, OTHER, VISIT, claim, groupOfAll, keyFor, type Line } from './net-harness';

const BOTS = { ...fresh(), teams: ['germany' as const, 'usa' as const], bots: [{ tank: 'sherman' as const, team: 'usa' as const, level: 'normal' as const }, { tank: 'sherman' as const, team: 'germany' as const, level: 'normal' as const }] };
const room = (net: Net, visit = VISIT): Room => net.rooms.room(visit)!;
const run = (net: Net): Run => (room(net).game as { run: Run }).run;
const battle = (net: Net): Battle => (room(net).game as { battle: Battle }).battle;
/** Two people, each on a device of their own, in the campaign or in a battle */
function two(mode: 'campaign' | 'battle' = 'campaign', setup = fresh()): { net: Net; a: Line; b: Line } {
  const net = new Net(), group = groupOfAll(['p1', 'p2']);
  const a = net.join(['p1'], group), b = net.join(['p2'], group);
  net.run(50);
  a.client.settings(mode, setup);
  a.client.start();
  net.run(200);
  return { net, a, b };
}
/** Destroys all enemies, as if the players had */
const winMission = (net: Net): void => { const r = run(net); for (const t of r.world.tanks) if (t.seat < 0) destroy(r.world, t, 100); };
const lose = (net: Net, ...seats: number[]): void => { const w = room(net).game!.mode === 'campaign' ? run(net).world : battle(net).world; for (const t of w.tanks) if (seats.includes(t.seat)) destroy(w, t, 0); };

describe('a room', () => {
  it('shows everybody the end of the campaign, and its leader says how it goes on', () => {
    const { net, a, b } = two('campaign', { ...fresh(), coats: ['gold'] });
    run(net).mission = 40;
    net.until(() => run(net).phase === 'play', 20_000);
    winMission(net);
    expect(net.until(() => a.client.table?.phase === 'finale' && b.client.table?.phase === 'finale', 20_000)).toBe(true);
    expect(a.client.frame()?.crew?.[0]?.coat).toBe('gold');
    expect(room(net).playing).toBe(false);
    net.run(1500);
    b.client.after('skip');
    net.run(200);
    expect(b.client.frame()?.honours).toBeUndefined();
    a.client.after('skip');
    net.run(300);
    expect(b.client.frame()?.honours?.map((h) => h.seat)).toEqual([0, 1]);
    a.client.after('endless');
    net.run(300);
    expect([b.client.table?.mission, b.client.table?.phase]).toEqual([41, 'card']);
    expect(room(net).playing).toBe(true);
  });
  it('a run that is left at its end is won', () => {
    const { net, a } = two(), got: unknown[] = [];
    a.client.onResult = (r) => got.push(r);
    run(net).mission = 40;
    net.until(() => run(net).phase === 'play', 20_000);
    winMission(net);
    net.until(() => run(net).phase === 'finale', 20_000);
    a.client.stop();
    net.run(300);
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ winners: ['p1', 'p2'] });
    expect(room(net).news().kept.campaign).toBe(false);
  });

  it('takes two devices, gives each a seat and lets only the host lead', () => {
    const net = new Net(), group = groupOfAll(['p1', 'p2']);
    const a = net.join(['p1'], group), b = net.join(['p2'], group);
    net.run(50);
    expect([a.client.state, b.client.state]).toEqual(['playing', 'playing']);
    expect([a.client.leads, b.client.leads]).toEqual([true, false]);
    b.client.start();
    net.run(50);
    expect(room(net).game).toBeNull();
    expect(a.client.frame()).toBeNull();
    a.client.start();
    net.run(100);
    expect(a.client.seats).toEqual([{ person: 'p1', seat: 0 }]);
    expect(b.client.seats).toEqual([{ person: 'p2', seat: 1 }]);
    expect(b.client.frame()?.tanks.filter((t) => t[1] < 0).map((t) => t[0])).toEqual([100, 101]);
  });

  it('gives a reloaded page its seat again, and nobody with another key', () => {
    const { net, b } = two();
    b.cut(true);
    b.client.close();
    net.run(1000);
    const thief = net.join(['p2'], groupOfAll(['p1', 'p2']), VISIT, [{ person: 'p2', key: keyFor('somebody-else') }]);
    net.run(100);
    expect([thief.client.state, thief.client.why]).toEqual(['lost', 'key']);
    const again = net.join(['p2'], groupOfAll(['p1', 'p2']));
    net.run(200);
    expect(again.client.seats).toEqual([{ person: 'p2', seat: 1 }]);
    expect(again.client.frame()?.tanks.some((t) => t[0] === 101)).toBe(true);
    // Opened once more without closing: the newest page counts
    const newest = net.join(['p2'], groupOfAll(['p1', 'p2']));
    net.run(100);
    expect([again.client.state, again.client.why]).toEqual(['lost', 'moved']);
    expect(newest.client.seats).toHaveLength(1);
  });

  it('shows the own tank on an even way between two steps, and lets it rest while the game does', () => {
    const { net, a } = two();
    a.client.allowDirect(false);
    expect(net.until(() => a.client.table?.phase === 'play')).toBe(true);
    let x = NaN, y = NaN;
    // More pictures than steps, as on a quick screen: how far it goes in each of them, in tiles per second
    const looks = (ms: number, my: number): number[] => {
      const ways: number[] = [];
      for (let t = 0; t < ms; t += 7) {
        a.client.input(0, { ...still(), my });
        net.run(7);
        const own = a.client.frame()!.tanks.find((k) => k[0] === 100)!;
        ways.push(Math.hypot(own[2] - x, own[3] - y) / 0.007);
        [x, y] = [own[2], own[3]];
      }
      return ways.slice(1);
    };
    looks(400, 1);
    const ways = looks(300, 1);
    expect(a.client.computes).toBe('server');
    expect(Math.min(...ways)).toBeGreaterThan(0.5);
    expect(Math.max(...ways) / Math.min(...ways)).toBeLessThan(1.2);
    a.client.pause(true);
    net.run(300);
    looks(50, 0);
    expect(Math.max(...looks(300, 0))).toBeLessThan(1e-6);
  });

  it('comes back by itself after the connection was gone', () => {
    const { net, b } = two();
    b.cut(true);
    net.run(100);
    expect(b.client.state).toBe('lost');
    b.mend();
    net.run(5000);
    expect(b.client.state).toBe('playing');
    expect(b.client.frame()).not.toBeNull();
  });

  it('refuses another version, a device too many and a room too many', () => {
    const net = new Net(0, 0, 1), ids = Array.from({ length: 14 }, (_, i) => `p${i}`), group = groupOfAll(ids);
    const old = net.join(['p0'], group, VISIT, claim('p0'), 'older');
    const all = ids.slice(0, 13).map((id) => net.join([id], group));
    net.run(100);
    expect(old.client.state).toBe('version');
    expect(all.map((l) => l.client.state)).toEqual([...Array(12).fill('playing'), 'full']);
    const other = net.join(['p1'], groupOfAll(['p1']), OTHER);
    net.run(100);
    expect(other.client.state).toBe('full');
  });

  it('keeps two visits apart', () => {
    const { net, a } = two();
    const c = net.join(['p1'], groupOfAll(['p1']), OTHER, [{ person: 'p1', key: keyFor('another') }]);
    net.run(100);
    expect(c.client.state).toBe('playing');
    expect(c.client.room?.stage).toBe('setup');
    c.client.settings('battle', BOTS);
    c.client.start();
    net.run(200);
    expect(room(net, OTHER).game?.mode).toBe('battle');
    expect(room(net).game?.mode).toBe('campaign');
    expect(a.client.frame()?.battle).toBeUndefined();
  });

  it('takes a choice only for the own seat', () => {
    const { net, a, b } = two();
    winMission(net);
    for (const n of [2, 3]) {
      net.until(() => run(net).phase === 'play' && run(net).mission === n, 20_000);
      winMission(net);
    }
    expect(net.until(() => run(net).phase === 'pick', 20_000)).toBe(true);
    b.client.pick(0, 0);
    net.run(100);
    expect(run(net).pick!.left).toEqual([1, 1]);
    const offered = a.client.frame()!.pick!.offers[0]![1]!;
    a.client.pick(0, 1);
    net.run(100);
    expect(run(net).pick!.taken[0]).toEqual([offered]);
    b.client.pick(1, 0);
    expect(net.until(() => run(net).mission === 4, 20_000)).toBe(true);
  });

  it('takes a choice back as long as the other one is still choosing', () => {
    const { net, a, b } = two('battle', BOTS);
    const g = battle(net);
    g.phase = 'pick'; g.t = 0; g.pickTime = 60;
    g.pick = { offers: g.seats.map((_, i) => (i < 2 ? ['drive', 'armour'] : [])), left: g.seats.map((_, i) => (i < 2 ? 1 : 0)), taken: g.seats.map(() => []), size: g.seats.map(() => 3) };
    const was = JSON.stringify(g.seats[0]!.build);
    a.client.pick(0, 1);
    net.run(200);
    expect(battle(net).pick).toMatchObject({ left: [0, 1, 0, 0], taken: [['armour'], [], [], []] });
    b.client.unpick(0);
    net.run(200);
    expect(battle(net).pick!.taken[0]).toEqual(['armour']);
    a.client.unpick(0);
    a.client.unpick(0);
    net.run(200);
    expect(battle(net).pick).toMatchObject({ left: [1, 1, 0, 0], taken: [[], [], [], []] });
    expect(battle(net).pick!.offers[0]).toEqual(['drive', 'armour']);
    expect(JSON.stringify(battle(net).seats[0]!.build)).toBe(was);
  });

  it('knows who is ready, and lets anybody begin once all are', () => {
    const net = new Net(), group = groupOfAll(['p1', 'p2', 'p3']);
    const [a, b, c] = ['p1', 'p2', 'p3'].map((p) => net.join([p], group)) as [Line, Line, Line];
    net.run(50);
    a.client.settings('battle', { ...fresh(), battleTanks: ['tiger', 't34', 'panther'], teams: ['germany', 'france', 'usa'] }, true);
    net.run(50);
    b.client.choose('p2', 'churchill', 'france');
    c.client.choose('p3', 'panther', 'usa');
    b.client.ready('p2', true);
    b.client.ready('p3', true);
    net.run(50);
    expect(a.client.room?.ready).toEqual(['p2']);
    b.client.start();
    net.run(50);
    expect(room(net).stage).toBe('setup');
    // The first one leaves: the others keep their tank, their team and being ready, also in a room that moves
    const two = groupOfAll(['p2', 'p3'], 2);
    a.client.close();
    b.client.group(two, claim('p2'));
    c.client.group(two, claim('p3'));
    net.run(100);
    const r = room(net), moved = new Room({ send: () => undefined, backlog: () => 0 } as never, { seed: () => 1 });
    moved.load(r.save());
    for (const x of [r, moved]) {
      expect(x.setup.battleTanks.slice(0, 2)).toEqual(['churchill', 'panther']);
      expect(x.setup.teams.slice(0, 2)).toEqual(['france', 'usa']);
      expect(x.news().ready).toEqual(['p2']);
    }
    c.client.ready('p3', true);
    net.run(50);
    // p2 leads now
    c.client.start();
    net.run(100);
    expect(r.game?.mode).toBe('battle');
    expect(battle(net).seats.slice(0, 2).map((s) => [s.crew.tank, s.crew.team])).toEqual([['churchill', 'france'], ['panther', 'usa']]);
    expect(r.news().ready).toEqual([]);
  });

  it('goes on with the same deck of maps in the next battle, also in a room that has moved', () => {
    const { net, a } = two('battle', { ...BOTS, map: -1 });
    const first = battle(net).map, r = room(net), left = battle(net).deck!.next.slice();
    a.client.stop();
    net.run(100);
    r.load(r.save());
    a.client.start();
    net.run(100);
    expect(battle(net).map).toBe(left[0]);
    expect(battle(net).deck).toEqual({ next: left.slice(1), gone: [first, left[0]] });
  });

  it('pauses for the leader, and stands still when nobody is there', () => {
    const { net, a, b } = two();
    net.run(5000);
    b.client.pause(true);
    net.run(100);
    expect(room(net).stage).toBe('play');
    a.client.pause(true);
    net.run(100);
    const t = run(net).t;
    net.run(3000);
    expect(run(net).t).toBe(t);
    expect(b.client.room?.stage).toBe('pause');
    expect(b.client.frame()).not.toBeNull();
    a.client.pause(false);
    net.run(500);
    expect(run(net).t).toBeGreaterThan(t);
    a.cut(true);
    b.cut(true);
    const later = run(net).t;
    net.run(20_000);
    expect(run(net).t).toBe(later);
    expect(run(net).lives).toBe(3);
  });

  it('goes back to the setup and on with the kept game', () => {
    const { net, a } = two();
    net.run(5000);
    const game = room(net).game;
    a.client.stop();
    net.run(100);
    expect(a.client.room).toMatchObject({ stage: 'setup', kept: { campaign: true, battle: false } });
    expect(a.client.frame()).toBeNull();
    a.client.resume('campaign');
    net.run(100);
    expect(room(net).game).toBe(game);
    expect(a.client.seats).toEqual([{ person: 'p1', seat: 0 }]);
  });

  it('keeps in a room that moves how far everybody has built their tank, also in the middle of a choice', () => {
    const { net } = two(), r = run(net);
    r.builds = [built('sherman', { tracks: 2, gun: 1, loader: 0, second: 2, way: 'grenades', hull: 1 }), built('sherman', { tracks: 0, gun: 3, loader: 3, second: 0, hull: 2 })];
    r.mission = 23;
    r.pick = startBuilding(r, [true, true]);
    r.phase = 'pick';
    r.t = 0;
    expect(pick(r, 0, r.pick.offers[0]!.indexOf('tracks'))).toBe(true);
    const moved = new Room({ send: () => undefined, backlog: () => 0 } as never, { seed: () => 1 });
    moved.load(room(net).save());
    const now = (moved.game as { run: Run }).run;
    expect([now.builds, now.pick, now.phase]).toEqual([r.builds, r.pick, 'pick']);
    expect(now.builds!.map((b) => b!.parts)).toMatchObject([{ second: 2, way: 'grenades' }, { gun: 3, hull: 2 }]);
  });

  it('takes what people pick for themselves in the setup', () => {
    const net = new Net(), group = groupOfAll(['p1', 'p2']), a = net.join(['p1'], group), b = net.join(['p2'], group);
    net.run(50);
    b.client.choose('p2', 'tiger');
    b.client.choose('p1', 'kv1');
    net.run(50);
    expect(a.client.room!.setup.tanks).toEqual(['sherman', 'tiger']);
    a.client.start();
    net.run(100);
    expect(run(net).tanks).toEqual(['sherman', 'tiger']);
  });

  it('says why a battle cannot start', () => {
    const net = new Net(), a = net.join(['p1'], groupOfAll(['p1']));
    let refused = 0;
    a.client.onRefused = () => refused++;
    net.run(50);
    a.client.settings('battle', { ...fresh(), bots: [] });
    a.client.start();
    net.run(50);
    expect(refused).toBe(1);
    expect(a.client.room?.stage).toBe('setup');
  });
});

describe('a campaign online', () => {
  it('goes on when one is destroyed, and costs a life only when all are', () => {
    const { net } = two();
    net.until(() => run(net).phase === 'play', 10_000);
    lose(net, 0);
    net.run(500);
    expect([run(net).phase, run(net).lives]).toEqual(['play', 3]);
    lose(net, 1);
    expect(net.until(() => run(net).phase === 'card', 10_000)).toBe(true);
    expect([run(net).lives, run(net).mission]).toEqual([2, 1]);
    expect(run(net).world.tanks.filter((t) => t.seat >= 0 && t.alive)).toHaveLength(2);
  });

  it('keeps somebody out in hardcore, ends with the last one and starts again', () => {
    const { net, a, b } = two('campaign', { ...fresh(), difficulty: 'hardcore' });
    net.until(() => run(net).phase === 'play', 10_000);
    lose(net, 1);
    net.run(100);
    winMission(net);
    net.until(() => run(net).mission === 2 && run(net).phase === 'play', 20_000);
    expect(run(net).seats[1]!.out).toBe(true);
    expect(b.client.frame()!.out).toEqual([1]);
    lose(net, 0);
    expect(net.until(() => run(net).phase === 'over', 20_000)).toBe(true);
    expect(a.results).toHaveLength(1);
    expect(b.results).toEqual(a.results);
    // Whoever loads the page anew hears of the end as well, the lobby counts a match once
    const again = net.join(['p2'], groupOfAll(['p1', 'p2']));
    net.run(100);
    expect(again.results).toEqual(a.results);
    a.client.again();
    net.run(200);
    expect(run(net)).toMatchObject({ mission: 1, lives: 1, difficulty: 'hardcore' });
    expect(run(net).seats.some((s) => s.out)).toBe(false);
  });

  it('lets the tank of somebody who is gone wait, and takes it away once it is the last one', () => {
    const { net, b } = two();
    net.until(() => run(net).phase === 'play', 10_000);
    b.cut(true);
    b.client.close();
    net.run(8000);
    const tank = () => run(net).world.tanks.find((t) => t.seat === 1)!;
    // It may have been shot while it stood there, but nothing steers it
    expect(run(net).seats[1]!.input).toEqual(still());
    if (run(net).phase === 'play' && tank().alive) {
      lose(net, 0);
      net.run(500);
      expect(tank().alive).toBe(false);
      expect(net.until(() => run(net).phase === 'card', 10_000)).toBe(true);
    }
  });

  it('takes who comes late from the next mission on, and drops who leaves the group', () => {
    const net = new Net(), a = net.join(['p1'], groupOfAll(['p1']));
    net.run(50);
    a.client.start();
    net.run(200);
    const both = groupOfAll(['p1', 'p2'], 2);
    a.client.group(both);
    const b = net.join(['p2'], both);
    net.run(200);
    expect(b.client.seats).toEqual([{ person: 'p2', seat: 1 }]);
    expect(run(net).world.tanks.filter((t) => t.seat >= 0)).toHaveLength(1);
    net.until(() => run(net).phase === 'play', 10_000);
    winMission(net);
    net.until(() => run(net).mission === 2 && run(net).phase === 'play', 20_000);
    expect(run(net).world.tanks.filter((t) => t.seat >= 0 && t.alive)).toHaveLength(2);
    const one = groupOfAll(['p1'], 3);
    a.client.group(one);
    net.run(200);
    expect(run(net).seats[1]!.active).toBe(false);
    expect(run(net).world.tanks.filter((t) => t.seat >= 0 && t.alive)).toHaveLength(1);
  });

  it('plays with four people on four devices', () => {
    const net = new Net(), ids = ['p1', 'p2', 'p3', 'p4'], lines = ids.map((id) => net.join([id], groupOfAll(ids)));
    net.run(50);
    lines[0]!.client.start();
    net.run(6000, () => lines.forEach((l, i) => l.client.input(i, { mx: 0, my: i % 2 ? 1 : -1, aim: 1, fire: false, mine: false })));
    expect(lines.map((l) => l.client.seats[0]?.seat)).toEqual([0, 1, 2, 3]);
    expect(run(net).world.tanks.filter((t) => t.seat >= 0)).toHaveLength(4);
  });
});

describe('more than four people online', () => {
  const EIGHT = Array.from({ length: 8 }, (_, i) => `p${i + 1}`);
  const devices = (count: number, revision = 1) => { const net = new Net(), ids = EIGHT.slice(0, count), lines = ids.map((id) => net.join([id], groupOfAll(ids, revision))); net.run(100); return { net, ids, lines }; };
  const known = (net: Net) => (room(net) as unknown as { played: string[] }).played;

  it.each([5, 6, 7, 8])('gives every one of %i people a tank of their own in a battle', (count) => {
    const { net, ids, lines } = devices(count);
    lines[0]!.client.settings('battle', fresh());
    lines[0]!.client.start();
    net.run(200);
    expect(lines.map((l) => l.client.seats)).toEqual(ids.map((person, seat) => [{ person, seat }]));
    // Bots make the sides even
    expect(battle(net).seats).toHaveLength(count + (count % 2));
    net.until(() => battle(net).phase === 'play', 10_000);
    const before = battle(net).world.tanks.map((t) => [t.x, t.y]);
    net.run(500, () => lines.forEach((l, i) => l.client.input(i, { mx: battle(net).world.tanks[i]!.x < 11 ? 1 : -1, my: 0, aim: 0, fire: false, mine: false })));
    battle(net).world.tanks.slice(0, count).forEach((t, i) => expect(Math.hypot(t.x - before[i]![0]!, t.y - before[i]![1]!), ids[i]).toBeGreaterThan(0.1));
  });
  it('takes eight people from one device', () => {
    const net = new Net(), a = net.join(EIGHT, groupOfAll(EIGHT));
    net.run(100);
    a.client.settings('battle', fresh());
    a.client.start();
    net.run(200);
    expect(a.client.seats).toHaveLength(8);
    net.until(() => battle(net).phase === 'play', 10_000);
    net.run(300, () => EIGHT.forEach((_, i) => a.client.input(i, { mx: 0, my: 0, aim: 2, fire: false, mine: false })));
    for (const t of battle(net).world.tanks) expect(t.horn).toBeCloseTo(2, 1);
  });
  it('does not begin a campaign that leaves somebody out, and says why', () => {
    const { net, lines } = devices(5), said: string[] = [];
    lines[0]!.client.onRefused = (why) => said.push(why);
    lines[0]!.client.settings('campaign', fresh());
    lines[0]!.client.start();
    net.run(200);
    expect(said).toEqual(['many']);
    expect(room(net).stage).toBe('setup');
  });
  it('goes on with a campaign when a fifth comes, who plays in the next battle', () => {
    const { net, ids, lines } = devices(4), all = [...ids, 'p5'];
    lines[0]!.client.start();
    net.run(100);
    net.until(() => run(net).phase === 'play', 10_000);
    const world = run(net).world, five = groupOfAll(all, 2);
    lines[0]!.client.group(five);
    const e = net.join(['p5'], five);
    net.run(300);
    expect(run(net).world).toBe(world);
    expect(room(net).owners).toEqual(ids);
    expect(e.client.seats).toEqual([]);
    // They see it all the same
    expect(e.client.frame()!.tanks.length).toBeGreaterThan(4);
    expect(known(net)).toEqual(ids);
    // The four fall asleep: the one who looks on cannot play it for them, so it waits
    lines.forEach((l) => l.cut(true));
    net.run(200);
    const t = run(net).world.time;
    net.run(8000);
    expect(run(net).world.time - t).toBeLessThan(0.1);
    lines.forEach((l) => l.mend());
    expect(net.until(() => lines.every((l) => l.client.state === 'playing'), 20_000)).toBe(true);
    expect(room(net).owners).toEqual(ids);
    lines[0]!.client.stop();
    lines[0]!.client.settings('battle', fresh(), true);
    lines[0]!.client.start();
    net.run(300);
    expect(e.client.seats).toEqual([{ person: 'p5', seat: 4 }]);
    // The campaign is kept, and cannot be gone on with by five
    lines[0]!.client.stop();
    net.run(100);
    expect(lines[0]!.client.room!.kept.campaign).toBe(true);
    lines[0]!.client.resume('campaign');
    net.run(100);
    expect(room(net).stage).toBe('setup');
    lines[0]!.client.group(groupOfAll(ids, 3));
    lines[0]!.client.resume('campaign');
    net.run(100);
    expect(room(net).owners).toEqual(ids);
  });
  it('gives the seat in a campaign to who has looked on when somebody leaves', () => {
    const { net, ids, lines } = devices(4), five = groupOfAll([...ids, 'p5'], 2);
    lines[0]!.client.start();
    net.run(200);
    lines[0]!.client.group(five);
    const e = net.join(['p5'], five);
    net.run(200);
    lines[0]!.client.group(groupOfAll(['p1', 'p3', 'p4', 'p5'], 3));
    net.run(200);
    expect(e.client.seats).toEqual([{ person: 'p5', seat: 1 }]);
  });
  it('fills a battle of four with four more, one round later, and everybody finds their seat again after a reload', () => {
    const { net, ids, lines } = devices(4);
    lines[0]!.client.settings('battle', fresh());
    lines[0]!.client.start();
    net.run(200);
    const group = groupOfAll(EIGHT, 2);
    lines[0]!.client.group(group);
    const late = EIGHT.slice(4).map((id) => net.join([id], group));
    net.until(() => battle(net).phase === 'play', 10_000);
    expect(late.map((l) => l.client.seats)).toEqual([[], [], [], []]);
    lose(net, ...battle(net).seats.flatMap((s, i) => (s.crew.team === 'usa' ? [i] : [])));
    expect(net.until(() => late.every((l) => l.client.seats.length === 1), 10_000)).toBe(true);
    expect([...battle(net).teams.map((team) => battle(net).seats.filter((s) => s.crew.team === team).length)]).toEqual([4, 4]);
    expect(ids.every((id, i) => room(net).owners[i] === id)).toBe(true);
    const seat = late[2]!.client.seats[0]!.seat;
    late[2]!.cut(true);
    const again = net.join(['p7'], group);
    net.run(300);
    expect(again.client.seats).toEqual([{ person: 'p7', seat }]);
  });
  it('is saved and loaded with eight, well below what may be handed over', () => {
    const { net, lines } = devices(8);
    lines[0]!.client.settings('battle', { ...fresh(), teams: ['germany', 'usa', 'britain', 'france', 'germany', 'usa', 'britain', 'france'] });
    lines[0]!.client.start();
    net.run(6000);
    const state = room(net).save();
    expect(state.length).toBeLessThan(MOST_STATE / 4);
    const other = new Room({ send: () => {}, backlog: () => 0 } as never);
    other.load(state);
    expect(other.owners).toEqual(EIGHT);
  });
});

describe('a battle online', () => {
  it('gives the tank of somebody who is gone to a bot after a moment, and back', () => {
    const { net, b } = two('battle', BOTS);
    b.cut(true);
    net.run(3000);
    expect(battle(net).seats[1]!.crew.bot).toBe(false);
    net.run(3000);
    expect(battle(net).seats[1]!.crew.bot).toBe(true);
    b.mend();
    net.run(6000);
    expect(battle(net).seats[1]!.crew.bot).toBe(false);
    expect(b.client.seats).toEqual([{ person: 'p2', seat: 1 }]);
  });

  it('lets somebody join between two rounds in place of a bot, and gives a bot the seat of who leaves', () => {
    const net = new Net(), a = net.join(['p1'], groupOfAll(['p1']));
    net.run(50);
    a.client.settings('battle', BOTS);
    a.client.start();
    net.run(200);
    const both = groupOfAll(['p1', 'p2'], 2);
    a.client.group(both);
    const b = net.join(['p2'], both);
    net.run(200);
    expect(b.client.seats).toEqual([]);
    net.until(() => battle(net).phase === 'play', 10_000);
    lose(net, ...battle(net).seats.flatMap((s, i) => (s.crew.team === 'usa' ? [i] : [])));
    expect(net.until(() => b.client.seats.length === 1, 10_000)).toBe(true);
    const at = b.client.seats[0]!.seat;
    expect(battle(net).seats[at]!.crew.bot).toBe(false);
    a.client.group(groupOfAll(['p1'], 3));
    net.run(200);
    expect(battle(net).seats[at]!.crew.bot).toBe(true);
  });

  it('counts a match once it is won', () => {
    const { net, a, b } = two('battle', BOTS);
    for (let i = 0; i < 6 && battle(net).phase !== 'won'; i++) {
      net.until(() => battle(net).phase === 'play' || battle(net).phase === 'won', 40_000);
      lose(net, ...battle(net).seats.flatMap((s, seat) => (s.crew.team === 'usa' ? [seat] : [])));
      net.until(() => battle(net).phase !== 'play', 5000);
    }
    expect(net.until(() => a.results.length > 0, 10_000)).toBe(true);
    expect(a.results[0]!.winners).toEqual(['p1']);
    expect(b.results).toEqual(a.results);
  });
});

describe('local host handoff and state serialization', () => {
  it('saves and loads a running campaign without exposing raw keys', () => {
    const { net, a, b } = two();
    net.run(1000);
    const before = room(net);
    const bytes = before.save();
    const raw = new TextDecoder().decode(bytes);
    expect(raw).not.toContain(keyFor('p1'));
    expect(raw).not.toContain(keyFor('p2'));
    const copy = new (before.constructor as typeof Room)({ send: () => undefined, backlog: () => 0 });
    copy.load(bytes);
    expect(copy.stage).toBe(before.stage);
    expect(copy.owners).toEqual(before.owners);
    expect((copy.game as { run: Run }).run.mission).toBe((before.game as { run: Run }).run.mission);
    expect(() => copy.load(new TextEncoder().encode('{"v":1,"stage":"nope"}'))).toThrow();
    expect(a.client.state).toBe('playing');
    expect(b.client.state).toBe('playing');
  });

  it('hands off to a local desktop host on the same LAN and switches back when disabled', () => {
    const net = new Net(25, 0), group = groupOfAll(['p1', 'p2']);
    const a = net.join(['p1'], group, VISIT, claim('p1'), 'test', { score: 100, inside: true });
    const b = net.join(['p2'], group, VISIT, claim('p2'), 'test', { score: 0, inside: true });
    expect(net.until(() => a.client.computes === 'me' && b.client.computes === 'page', 15_000)).toBe(true);
    expect(a.client.way).toBe(0);
    expect(b.client.way!).toBeLessThan(20);
    a.client.start();
    expect(net.until(() => !!a.client.frame() && !!b.client.frame(), 5000)).toBe(true);
    b.client.allowDirect(false);
    expect(net.until(() => a.client.computes === 'server' && b.client.computes === 'server', 5000)).toBe(true);
    expect(a.client.frame()).not.toBeNull();
    expect(b.client.frame()).not.toBeNull();
  });
});
