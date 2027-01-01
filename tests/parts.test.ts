/** A tank of the campaign that is built up part by part: the rules, what it becomes, saved runs, and what the page and the picture say about it */
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { LAST_STAGE, MASTER, PARTS, STEPS, TANKS, built, choicesBy, firstParts, further, partOf, partsFrom, pickAfter, shutBy, stagesOf, startOf, type Build, type Parts, type StepId } from '../core/content';
import { aimed, kitOf, takeFrame } from '../core/frame';
import { addSeat, createRun, renew, resetSeat, stepRun, type Run } from '../core/run';
import { TANK_IDS, type TankId } from '../core/roster';
import { platesFor, type NewWay } from '../core/shield';
import { pick, sensible, startBuilding, stepsOf, unpick } from '../core/upgrades';
import { createWorld, still, stepWorld, type World } from '../core/world';
import { changesOf, stepAt, type ValueLabels } from '../app/values';
import { of } from '../app/texts';
import { makeShape, measuresOf } from '../look/shapes';
import { COLS, EMPTY, ROWS } from '../core/map';

const NEW: NewWay[] = ['tank', 'both', 'turret'];
const none = (tank: TankId = 'sherman'): Parts => firstParts(tank);
const labels: ValueLabels = { second: { mine: 'm', rocket: 'g', straight: 'r', launcher: 'l' }, front: 'f', yes: 'y', no: 'n' };
const choosing = (players = 1, mission = 3, tanks?: TankId[]): Run => {
  const r = createRun(1, players, 100, mission);
  if (tanks) { r.tanks = tanks; r.builds = tanks.map(startOf); }
  r.pick = startBuilding(r, r.seats.map((s) => s.active));
  r.phase = 'pick';
  r.t = 0;
  return r;
};
const take = (r: Run, seat: number, id: StepId): boolean => pick(r, seat, r.pick!.offers[seat]!.indexOf(id));

describe('the stages', () => {
  test.each(TANK_IDS)('each stage of %s is better than the one before, and says so', (tank) => {
    for (const id of STEPS) for (let at = none(tank); at[partOf(id)] < LAST_STAGE; at = further(at, id)) {
      const changes = changesOf(tank, at, id, labels, 'en');
      expect(changes.length, `${id} ${at[partOf(id)]}`).toBeGreaterThan(0);
      for (const c of changes) expect(c.before).not.toBe(c.after);
      for (const language of ['de', 'en']) expect(of(language).build.steps[id][stepAt(at, id)]).toHaveLength(2);
    }
  });
  test('nine tanks keep their character: what one is better at, it still is with all of it', () => {
    const all = { tracks: 3, gun: 3, loader: 3, second: 3, hull: 3, way: 'rockets' as const };
    for (const key of ['speed', 'turn', 'shellSpeed', 'bounces'] as const) {
      const order = (b: (t: TankId) => Build): string => [...TANK_IDS].sort((x, y) => b(x)[key] - b(y)[key]).join();
      expect(order((t) => built(t, all)), key).toBe(order((t) => TANKS[t]));
    }
    expect(new Set(TANK_IDS.map((t) => JSON.stringify({ ...startOf(t), parts: 0 }))).size).toBe(TANK_IDS.length);
  });
  test('the second weapon goes one of two ways, and the last stage waits for a boss', () => {
    const a = further(none(), 'rockets'), b = further(a, 'rockets');
    expect([shutBy(a, 'grenades', 30), shutBy(a, 'rockets', 3)]).toEqual(['other', null]);
    expect([shutBy(b, 'rockets', MASTER - 1), shutBy(b, 'rockets', MASTER), shutBy(further(b, 'rockets'), 'rockets', 39)]).toEqual(['boss', null, 'full']);
  });
  test('there are about as many choices in a campaign as there are stages, and as often as before', () => {
    const all = Array.from({ length: 40 }, (_, i) => i + 1).filter(pickAfter);
    expect(all).toEqual([3, 6, 9, 10, 13, 16, 19, 20, 23, 26, 29, 30, 33, 36, 39]);
    expect(choicesBy(39)).toBe(PARTS.length * LAST_STAGE);
  });
});

describe('choosing', () => {
  test('one stage each, and it can be taken back until it goes on', () => {
    const r = choosing(2);
    expect(r.pick!.left).toEqual([1, 1]);
    expect(take(r, 0, 'gun')).toBe(true);
    expect(r.builds![0]!.parts).toMatchObject({ gun: 1 });
    expect(r.builds![0]!.shellSpeed).toBeGreaterThan(TANKS.sherman.shellSpeed);
    expect(take(r, 0, 'gun')).toBe(false);
    expect(unpick(r, 0)).toBe(true);
    expect([r.builds![0]!.parts!.gun, r.pick!.left[0], r.pick!.offers[0]]).toEqual([0, 1, STEPS]);
  });
  test('whoever comes later catches up, one choice after the other', () => {
    const r = createRun(1, 1, 100, 13);
    const seat = addSeat(r)!;
    r.seats[seat]!.active = true;
    r.pick = startBuilding(r, [true, true]);
    r.phase = 'pick';
    expect(r.pick.left[1]).toBe(choicesBy(13));
    while (r.pick.left[1]) expect(pick(r, 1, sensible(r, 1))).toBe(true);
    expect(stagesOf(r.builds![1]!.parts!, r.tanks?.[1] ?? 'sherman')).toBe(choicesBy(13));
  });
  test('whoever gets the seat of somebody else meanwhile begins anew, and cannot take back what was theirs', () => {
    const r = choosing(2, 9);
    take(r, 1, 'hull');
    resetSeat(r, 1);
    expect([r.pick!.taken[1], r.pick!.left[1], r.pick!.offers[1], unpick(r, 1)]).toEqual([[], choicesBy(9), STEPS, false]);
    expect(take(r, 1, 'tracks')).toBe(true);
  });
  test.each(TANK_IDS)('somebody who leaves it to the computer ends with a complete %s', (tank) => {
    let parts = none(tank);
    for (let m = 1; m <= 40; m++) if (pickAfter(m) && stepsOf(parts, m).length) {
      const r = choosing(1, m, [tank]);
      r.builds = [built(tank, parts)];
      r.pick = startBuilding(r, [true]);
      // As if nothing had been missed
      r.pick.left = [1];
      pick(r, 0, sensible(r, 0));
      parts = r.builds[0]!.parts!;
      expect(Math.max(...PARTS.map((p) => parts[p])) - Math.min(...PARTS.map((p) => parts[p]))).toBeLessThanOrEqual(2);
    }
    expect(PARTS.map((p) => parts[p])).toEqual([3, 3, 3, 3, 3]);
  });
});

describe('runs from before', () => {
  test('improvements become the nearest parts', () => {
    const t = TANKS.tiger, was = (b: Partial<Build>): Parts => partsFrom({ ...t, magazine: 2, cooldown: 0.45, ...b }, 'tiger');
    expect(was({})).toEqual(none('tiger'));
    expect(was({ speed: t.speed + 0.35 }).tracks).toBe(1);
    expect(was({ bounces: t.bounces + 1, armour: true })).toMatchObject({ gun: 2, hull: 1 });
    expect(was({ second: 'rocket' })).toMatchObject({ second: 2, way: 'rockets' });
    expect(was({ second: 'launcher', thrower: 1 })).toMatchObject({ second: 2, way: 'grenades' });
  });
  test.each(['play', 'pick'] as const)('a saved run has parts afterwards and is the same the second time: %s', (phase) => {
    const r = renew((JSON.parse(readFileSync(new URL('./saves/before-the-campaign.json', import.meta.url), 'utf8')) as Record<string, Run>)[phase]!);
    r.builds?.forEach((b) => { if (b) expect(b.parts).toBeDefined(); });
    for (const x of r.world.tanks) if (x.seat >= 0 && x.build) expect(x.build.parts).toBeDefined();
    if (phase === 'pick') expect(r.pick!.offers.flat().every((id) => (STEPS as readonly string[]).includes(id))).toBe(true);
    const once = JSON.stringify(r);
    expect(JSON.stringify(renew(JSON.parse(once) as Run))).toBe(once);
    stepRun(r);
    takeFrame(r);
  });
});

describe('the hull', () => {
  const shots = (hull: number, way?: (typeof NEW)[number]): number => {
    const b = built('sherman', { ...none(), hull });
    const w: World = createWorld({ grid: new Array<number>(COLS * ROWS).fill(EMPTY), start: { x: 5.5, y: 7.5 }, starts: [{ x: 5.5, y: 7.5 }], foes: [{ kind: 'tack', x: 20.5, y: 13.5 }], mines: [] }, [0], [], 7, [b]);
    const me = w.tanks.find((t) => t.seat === 0)!;
    if (way) { const { hits } = platesFor(b, way); w.shield = way; me.armoured = true; if (hits > 1) me.spare = hits - 1; }
    for (const t of w.tanks) if (t !== me) { t.cool = 1e6; }
    let n = 0;
    for (; n < 9 && me.alive; n++) {
      w.shells.push({ id: 500 + n, owner: w.tanks.find((t) => t !== me)!.id, x: me.x + 1.6, y: me.y, vx: -6, vy: 0, left: 0, dart: false });
      for (let i = 0; i < 40; i++) stepWorld(w, [{ ...still(), aim: 0 }]);
    }
    return n - 1;
  };
  test('holds as many hits in front as it says', () => { expect([0, 1, 2, 3].map((n) => shots(n))).toEqual([0, 1, 1, 2]); });
  // With these the first plate is there from the start
  test.each(NEW)('and one more stage with the shield: %s', (way) => { expect([0, 1, 2, 3].map((n) => shots(n, way))).toEqual([1, 1, 2, 3]); });
});

describe('the picture', () => {
  test('everybody sees what somebody has built', () => {
    const r = choosing(2);
    take(r, 1, 'tracks');
    expect(kitOf(takeFrame(r), 1).parts).toMatchObject({ tracks: 1 });
    expect(aimed(takeFrame(r))).toBeDefined();
  });
  test.each(TANK_IDS)('every stage of every part looks different on %s, also in the game', (tank) => {
    const triangles = (p?: Parts): string => {
      const s = makeShape(tank, 0.5, p), seen: string[] = [];
      for (const piece of [s.hull, s.turret, s.gun, s.link]) for (const [slot, g] of Object.entries(piece)) { g.computeBoundingBox(); seen.push(`${slot} ${g.getAttribute('position').count} ${g.boundingBox!.getSize(g.boundingBox!.min.clone()).toArray().map((v) => v.toFixed(3)).join()}`); }
      return seen.join('|');
    };
    const all = new Set([triangles()]);
    for (const id of STEPS) { let p: Parts = { tracks: 0, gun: 0, loader: 0, second: 0, hull: 0 }; for (let i = 0; i < LAST_STAGE; i++) { p = further(p, id); all.add(triangles(p)); } }
    expect(all.size).toBe(1 + STEPS.length * LAST_STAGE);
    // A longer barrel has its flash at its end
    const long = (gun: number): number => measuresOf(tank, 0.5, { ...none(), gun }).muzzle;
    expect([1, 2, 3].every((g) => long(g) > long(0))).toBe(true);
  });
});
