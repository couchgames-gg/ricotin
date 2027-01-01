/** The trial of core/shield.ts: three other ways to have the shield */
import { InstancedMesh, Group, Color } from 'three';
import { describe, expect, it, test } from 'vitest';
import { fresh, restore, toBattle, toRun } from '../app/setup-model';
import { createBattle, stepBattle, type Battle } from '../core/battle';
import { PLATES, built, firstParts, BUILD, BATTLE_LAUNCHER, TICK, UPGRADES, holdFor } from '../core/content';
import { takeBattleFrame, takeFrame, type Frame } from '../core/frame';
import { stepRun, type Run } from '../core/run';
import { SHIELD_WAYS, changeShield, levers, leversTo, platesFor, turning, type NewWay, type ShieldWay } from '../core/shield';
import { buildAt, pick, startBuilding, startPicking } from '../core/upgrades';
import { angleDiff, landing, lob, still, stepWorld, tank, type Input, type Tank, type World } from '../core/world';
import { createMarks, marked } from '../look/marks';
import { Net, VISIT, groupOfAll } from './net-harness';

const NEW: readonly NewWay[] = ['tank', 'both', 'turret'];
const open = (way?: NewWay, ...tanks: Tank[]): World => ({ rng: 1, time: 0, nextId: 1, grid: Array<number>(22 * 15).fill(0), tanks, shells: [], mines: [], blasts: [], flow: [0], kills: [], events: [], ...(way && { shield: way }) });
const drive = (w: World, seconds: number, i: Partial<Input>): Tank => { for (let t = 0; t < seconds - TICK / 2; t += TICK) stepWorld(w, [{ ...still(), ...i }]); return w.tanks[0]!; };
const at = (hull = 0): Tank => ({ ...tank(100, 0, null, 11, 7.5, hull), build: { ...BUILD } });

describe('steered like a tank', () => {
  it('goes ahead and back along the hull, whichever way that looks', () => {
    for (const hull of [0, 1, -2.5]) {
      const on = drive(open('tank', at(hull)), 1, { my: -1 }), back = drive(open('tank', at(hull)), 1, { my: 1 });
      expect([on.x - 11, on.y - 7.5].map((v) => Math.round(v * 100))).toEqual([Math.cos(hull), Math.sin(hull)].map((v) => Math.round(v * BUILD.speed * 100)));
      expect(Math.hypot(back.x - on.x, back.y - on.y)).toBeCloseTo(2 * BUILD.speed, 5);
      expect([on.hull, back.hull]).toEqual([hull, hull]);
    }
  });
  it('turns on the spot, right is clockwise', () => {
    const t = drive(open('tank', at()), 0.5, { mx: 1 });
    expect([t.x, t.y]).toEqual([11, 7.5]);
    expect(t.hull).toBeCloseTo(turning(BUILD) / 2, 5);
    expect(t.hull).toBeGreaterThan(1.2);
  });
  it('drives as fast as the stick is pushed, in a curve when it is pushed aside, as fast as with two keys', () => {
    expect(levers(0, -0.5).go).toBeCloseTo(0.5, 5);
    const r = Math.SQRT1_2;
    for (const [mx, my] of [[1, -1], [r, -r]] as const) expect(levers(mx, my)).toEqual({ go: expect.closeTo(1, 5), turn: expect.closeTo(1, 5) });
    // Nobody pushes quite straight
    expect(levers(0.17, -0.98).turn).toBeCloseTo(0, 1);
    expect(levers(0.98, 0.17).go).toBeCloseTo(0, 1);
    expect(levers(0.35, -0.93)).toEqual({ go: expect.closeTo(1, 1), turn: expect.closeTo(0.12, 1) });
  });
  it('lets a bot get to where it wants to go, with its front to the danger', () => {
    for (const to of [0, 1, 2, 3, -2, -1]) for (const face of [null, 0, 2]) {
      const w = open('tank', at());
      for (let i = 0; i < 90; i++) stepWorld(w, [{ ...still(), ...leversTo(w.tanks[0]!.hull, to, face) }]);
      const t = w.tanks[0]!;
      expect(Math.abs(angleDiff(Math.atan2(t.y - 7.5, t.x - 11), to)), `${to} ${face}`).toBeLessThan(0.5);
    }
    let hull = 0;
    for (let i = 0; i < 90; i++) hull += levers(leversTo(hull, null, 2).mx, 0).turn * turning(BUILD) * TICK;
    expect(hull).toBeCloseTo(2, 0);
  });
  it('is only there with this way', () => {
    const t = drive(open(undefined, at()), 1, { my: -1 });
    expect(t.y).toBeLessThan(6);
  });
});

/** A shell from there, at a tank whose hull looks to the right and whose turret looks down */
function survives(way: NewWay | undefined, from: number): boolean {
  const t = { ...at(), horn: Math.PI / 2, armoured: true }, w = open(way, t);
  w.shells.push({ id: 5, owner: 1, x: 11 + Math.cos(from) * 2, y: 7.5 + Math.sin(from) * 2, vx: -Math.cos(from) * 5, vy: -Math.sin(from) * 5, left: 0, dart: false });
  for (let i = 0; i < 40; i++) stepWorld(w, []);
  expect(w.shells).toHaveLength(0);
  if (t.alive) expect(t.armoured).toBe(false);
  return t.alive;
}
test('the shield holds where it is, and is used up by one hit', () => {
  const right = 0, down = Math.PI / 2, left = Math.PI, up = -Math.PI / 2;
  const holds = (way?: NewWay): boolean[] => [right, down, left, up, 0.7, Math.PI + 0.7].map((a) => survives(way, a));
  expect(holds()).toEqual([true, false, false, false, true, false]);
  expect(holds('tank')).toEqual([true, false, false, false, true, false]);
  // Each of the two is narrower
  expect(holds('both')).toEqual([true, false, true, false, false, false]);
  expect([survives('both', 0.4), survives('both', Math.PI - 0.4)]).toEqual([true, true]);
  expect(holds('turret')).toEqual([false, true, false, false, false, false]);
});

test('a second shell right after the one that broke it does nothing, and that is seen', () => {
  const w = open('both', { ...at(), armoured: true }), events: string[] = [];
  for (const [id, x] of [[5, 12.5], [6, 12.9]] as const) w.shells.push({ id, owner: 1, x, y: 7.5, vx: -5, vy: 0, left: 0, dart: false });
  for (let i = 0; i < 30; i++) { w.events = []; stepWorld(w, []); events.push(...w.events.map(([name]) => name)); }
  expect([w.shells.length, w.tanks[0]!.alive, events]).toEqual([0, true, ['bounce', 'bounce']]);
});

const armoured = (w: World): (boolean | undefined)[] => w.tanks.filter((t) => !t.kind).map((t) => t.armoured);
const until = (b: Battle | Run, step: () => void, done: () => boolean): void => { for (let i = 0; i < 6000 && !done(); i++) step(); expect(done(), b.phase).toBe(true); };

describe('a game with it', () => {
  it('has nothing new in it as long as nobody has chosen another way', () => {
    for (const g of [toRun(1, 2, fresh()), toBattle(1, 2, fresh())]) {
      expect('shield' in g || 'shield' in g.world).toBe(false);
      expect(armoured(g.world)).toEqual([false, false]);
    }
    expect('shield' in takeFrame(toRun(1, 2, fresh()))).toBe(false);
  });
  it.each(NEW)('gives everybody one in every mission, and again after a try that went wrong: %s', (shield) => {
    const r = toRun(1, 2, { ...fresh(), shield });
    expect([r.world.shield, ...armoured(r.world)]).toEqual([shield, true, true]);
    expect(r.world.tanks.filter((t) => t.kind).every((t) => !t.armoured)).toBe(true);
    expect(takeFrame(r).shield).toBe(shield);
    until(r, () => stepRun(r), () => r.phase === 'play');
    for (const t of r.world.tanks) if (!t.kind) { t.armoured = false; t.alive = false; }
    until(r, () => stepRun(r), () => r.phase === 'card');
    expect([r.world.shield, ...armoured(r.world)]).toEqual([shield, true, true]);
    for (const t of r.world.tanks) if (t.kind) t.alive = false;
    until(r, () => stepRun(r), () => r.mission === 2);
    expect(armoured(r.world)).toEqual([true, true]);
  });
  it.each(NEW)('goes on for rounds with bots, who have one as well: %s', (shield) => {
    const b = createBattle(7, { seats: (['germany', 'usa', 'usa', 'germany'] as const).map((team) => ({ tank: 'sherman', team, bot: true })), shield, reward: 'none', wins: 9 });
    let used = 0;
    for (let round = 1; round <= 3; round++) {
      expect(armoured(b.world)).toEqual([true, true, true, true]);
      until(b, () => stepBattle(b), () => b.phase === 'clear' || b.phase === 'down');
      used += armoured(b.world).filter((x) => !x).length;
      until(b, () => stepBattle(b), () => b.round === round + 1);
    }
    expect(used).toBeGreaterThan(0);
    // As plain JSON, it goes on the same
    const copy = JSON.parse(JSON.stringify(b)) as Battle;
    for (let i = 0; i < 600; i++) { stepBattle(b); stepBattle(copy); }
    expect(copy).toEqual(JSON.parse(JSON.stringify(b)));
  }, 30_000);
  it('offers nobody armour who has a shield already', () => {
    const b = toBattle(1, 1, { ...fresh(), shield: 'turret' });
    for (let i = 0; i < 40; i++) expect(startPicking(b, [1, 1]).offers.flat()).not.toContain('armour');
  });
  it('can be changed while it runs, and one that is used up stays so', () => {
    const r = toRun(1, 2, fresh()), before = JSON.stringify(r);
    changeShield(r, 'front');
    expect(JSON.stringify(r)).toBe(before);
    changeShield(r, 'tank');
    expect(armoured(r.world)).toEqual([true, true]);
    r.world.tanks.find((t) => t.seat === 1)!.armoured = false;
    changeShield(r, 'turret');
    expect([r.shield, r.world.shield, ...armoured(r.world)]).toEqual(['turret', 'turret', true, false]);
    changeShield(r, 'front');
    expect(['shield' in r, 'shield' in r.world, ...armoured(r.world)]).toEqual([false, false, false, false]);
    // Whoever has the improvement keeps it
    r.world.tanks.find((t) => t.seat === 0)!.build = UPGRADES.armour.up(BUILD)!;
    changeShield(r, 'both');
    changeShield(r, 'front');
    expect(armoured(r.world)).toEqual([true, false]);
  });
  it('is remembered, and nothing that there is not', () => {
    for (const shield of SHIELD_WAYS) expect(restore(JSON.parse(JSON.stringify({ ...fresh(), shield }))).shield).toBe(shield);
    expect([restore({ shield: 'roof' }).shield, restore({}).shield]).toEqual(['front', 'front']);
  });
});

describe('with grenades', () => {
  const thrower = (): Tank => ({ ...at(), build: { ...BUILD, second: 'launcher' }, armoured: true });
  it('one comes from above: no shield of a tank holds it, on no side', () => {
    for (const way of [undefined, ...NEW]) for (const a of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      const t = { ...at(), armoured: true }, w = open(way, t);
      lob(w, 1, { x: 11 + Math.cos(a) * 0.8, y: 7.5 + Math.sin(a) * 0.8 }, { time: 0.1 });
      for (let i = 0; i < 30; i++) stepWorld(w, []);
      expect(t.alive, `${way} ${a}`).toBe(false);
    }
  });
  it('steered like a tank it drives and turns while the button is held, and the grenade goes along the gun', () => {
    const t = thrower(), w = open('tank', t), steps = Math.round(holdFor(5, BATTLE_LAUNCHER.most) / TICK);
    for (let i = 0; i < steps; i++) stepWorld(w, [{ ...still(), my: -1, mx: 0.6, aim: Math.PI, mine: i === 0, held: true }]);
    expect(Math.hypot(t.x - 11, t.y - 7.5)).toBeGreaterThan(0.5);
    expect(t.hull).toBeGreaterThan(0.3);
    expect(t.horn).toBe(Math.PI);
    stepWorld(w, [{ ...still(), aim: Math.PI }]);
    expect([w.lobs![0]!.x - t.x, w.lobs![0]!.y - t.y]).toEqual([expect.closeTo(-5, 0), expect.closeTo(0, 5)]);
  });
  it('the shield on the turret looks where the launcher aims, also while the button is held', () => {
    for (const [aim, holds] of [[0, true], [Math.PI / 2, false]] as const) {
      const t = thrower(), w = open('turret', t);
      for (let i = 0; i < 6; i++) stepWorld(w, [{ ...still(), aim, mine: i === 0, held: true }]);
      w.shells.push({ id: 5, owner: 1, x: 13, y: 7.5, vx: -5, vy: 0, left: 0, dart: false });
      for (let i = 0; i < 30; i++) stepWorld(w, [{ ...still(), aim, held: true }]);
      expect(t.alive, `${aim}`).toBe(holds);
      if (holds) expect([t.armoured, t.hold! > 0.5, landing(t).y]).toEqual([false, true, 7.5]);
    }
  });
  it('the way up of the second weapon is offered as ever, and choosing it gives nobody the improvement of the front', () => {
    for (const shield of NEW) {
      const r = toRun(1, 1, { ...fresh(), shield });
      r.pick = startBuilding(r, [true]);
      r.phase = 'pick';
      expect(pick(r, 0, r.pick.offers[0]!.indexOf('grenades'))).toBe(true);
      expect([buildAt(r, 0).second, buildAt(r, 0).armour]).toEqual(['launcher', false]);
      // The plates are one further from the start with it
      expect(platesFor(buildAt(r, 0), shield)).toEqual(PLATES[1]);
      expect(platesFor(built('sherman', { ...firstParts('sherman'), hull: 3 }), shield)).toEqual(PLATES[4]);
      expect(platesFor(built('sherman', { ...firstParts('sherman'), hull: 3 }))).toEqual(PLATES[3]);
    }
  });
});

describe('online', () => {
  it.each(NEW)('the ring of the launcher is predicted, driving and aiming: %s', (shield) => {
    const net = new Net(40), a = net.join(['p1'], groupOfAll(['p1']));
    a.client.allowDirect(false);
    net.run(300);
    a.client.settings('campaign', { ...fresh(), shield });
    a.client.start();
    expect(net.until(() => a.client.table?.phase === 'play')).toBe(true);
    const r = (net.rooms.room(VISIT)!.game as { run: Run }).run, me = r.world.tanks.find((t) => t.seat === 0)!;
    for (const t of r.world.tanks) if (t.seat < 0) t.cool = t.mineIn = 1e9;
    me.build = { ...me.build!, second: 'launcher' };
    let n = 0, ring: number[] = [], lobbed: number[] | undefined;
    const say = (held: boolean) => a.client.input(0, { ...still(), mx: 0.5, my: -0.5, aim: 0.3, mine: held && n++ === 0, held });
    net.run(500, () => say(false));
    Object.assign(a.client.correction, { last: 0, most: 0, sum: 0, count: 0 });
    net.run(700, () => { say(true); ring = a.client.frame()!.aiming?.[0] ?? ring; });
    expect(a.client.correction.most).toBeLessThan(0.05);
    net.run(500, () => { say(false); const f = a.client.frame()!; ring = f.aiming?.[0] ?? ring; lobbed ??= f.lobs?.[0]; });
    expect(Math.hypot(lobbed![1]! - ring[1]!, lobbed![2]! - ring[2]!)).toBeLessThan(0.9);
    expect(a.client.frame()!.shield).toBe(shield);
  });
  it.each(NEW)('the own tank is predicted as the server drives it: %s', (shield) => {
    const net = new Net(40), group = groupOfAll(['p1', 'p2']), a = net.join(['p1'], group), b = net.join(['p2'], group);
    a.client.allowDirect(false);
    b.client.allowDirect(false);
    net.run(300);
    a.client.settings('campaign', { ...fresh(), shield });
    a.client.start();
    expect(net.until(() => a.client.table?.phase === 'play')).toBe(true);
    expect([a.client.frame()!.shield, b.client.frame()!.shield]).toEqual([shield, shield]);
    net.run(300);
    Object.assign(a.client.correction, { last: 0, most: 0, sum: 0, count: 0 });
    const from = a.client.frame()!.tanks.find((t) => t[0] === 100)!;
    let n = 0;
    net.run(1200, () => { n++; a.client.input(0, { ...still(), mx: n < 40 ? 0.8 : -0.3, my: -0.6, aim: n / 30 }); });
    const to = a.client.frame()!.tanks.find((t) => t[0] === 100)!;
    expect(Math.hypot(to[2] - from[2], to[3] - from[3])).toBeGreaterThan(0.3);
    expect(a.client.correction.count).toBeGreaterThan(10);
    expect(a.client.correction.most).toBeLessThan(0.05);
  });
  it('whoever leads changes it in the pause, nobody else and not while it runs', () => {
    const net = new Net(), group = groupOfAll(['p1', 'p2']), a = net.join(['p1'], group), b = net.join(['p2'], group);
    net.run(50);
    a.client.settings('campaign', fresh());
    a.client.start();
    expect(net.until(() => a.client.table?.phase === 'play')).toBe(true);
    const change = (who: typeof a, shield: ShieldWay): (ShieldWay | undefined)[] => {
      who.client.settings('battle', { ...fresh(), wins: 7, shield });
      net.run(100);
      return [net.rooms.room(VISIT)!.game!.mode === 'campaign' ? a.client.frame()!.shield : undefined, b.client.frame()!.shield];
    };
    expect(change(a, 'tank')).toEqual([undefined, undefined]);
    a.client.pause(true);
    net.run(100);
    expect(change(b, 'tank')).toEqual([undefined, undefined]);
    expect(change(a, 'tank')).toEqual(['tank', 'tank']);
    const room = net.rooms.room(VISIT)!;
    // Nothing else of it counts
    expect([room.mode, room.setup.wins, room.setup.shield, room.stage]).toEqual(['campaign', 3, 'tank', 'pause']);
    expect(change(a, 'front')).toEqual([undefined, undefined]);
  });
});

test('the plate is drawn where the shield is, and what breaks off flies from there', () => {
  const b = createBattle(1, { seats: [{ tank: 'sherman', team: 'usa', bot: false }, { tank: 'sherman', team: 'germany', bot: false }] }), base = takeBattleFrame(b);
  const group = new Group(), marks = createMarks(group), v = marked();
  const show = (way: ShieldWay, held: boolean): InstancedMesh[] => {
    const frame: Frame = { ...base, armoured: held ? [100] : [], ...(way !== 'front' && { shield: way }) };
    marks.start();
    marks.add(v, { id: 100, who: -1, x: 5, z: 5, hull: 0.5, horn: 2, hidden: false }, new Color(), frame, TICK);
    marks.finish();
    return group.children.filter((m): m is InstancedMesh => m instanceof InstancedMesh && m.count > 0 && m.name.startsWith('armour'));
  };
  const turned = (m: InstancedMesh): number => Math.atan2(-m.instanceMatrix.array[2]!, m.instanceMatrix.array[0]!);
  for (const [way, to] of [['front', 0.5], ['tank', 0.5], ['both', 0.5], ['turret', 2]] as const) {
    const [plate, ...more] = show(way, true);
    expect([more.length, Math.abs(Math.round(turned(plate!) * 100) / 100)], way).toEqual([0, to]);
    // One that is used up breaks, another way to have it does not
    expect(show(way, false).reduce((n, m) => n + m.count, 0), way).toBe(way === 'both' ? 4 : 2);
    show(way, true);
  }
  expect(show('front', false)).toHaveLength(0);
  marks.dispose();
});
