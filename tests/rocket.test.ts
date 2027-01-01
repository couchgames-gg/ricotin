import { expect, test } from 'vitest';
import { BUILD, GUIDED, ROCKET, TICK, built, firstParts, startOf, waitOf, type Build } from '../core/content';
import type { Level } from '../core/levels';
import { BOOK, COLS, ROWS, SUGAR } from '../core/map';
import { createWorld, explode, rocketOf, still, stepWorld, type Input, type World } from '../core/world';

const level = (): Level => ({ grid: new Array<number>(COLS * ROWS).fill(0), start: { x: 5.5, y: 7.5 }, foes: [{ kind: 'tack', x: 18.5, y: 1.5 }] });
/** Two tanks with rockets, facing right */
function field(at = level()): World {
  const rocket = { ...BUILD, second: 'rocket' as const };
  const w = createWorld(at, [0, 1], [], 1, [rocket, rocket]);
  w.tanks[0]!.look = 1e9;
  Object.assign(w.tanks[1]!, { x: 5.5, y: 7.5, cool: 0 });
  Object.assign(w.tanks[2]!, { x: 15.5, y: 7.5 });
  return w;
}
const step = (w: World, input: Partial<Input> = {}, seconds = TICK): void => {
  for (let i = 0; i < Math.round(seconds / TICK); i++) stepWorld(w, [{ ...still(), ...input }]);
};
const fire = (w: World): void => { step(w, { mine: true, aim: 0 }); step(w); };

test('while the rocket flies the tank does nothing but steer it', () => {
  const w = field(), me = w.tanks[1]!;
  fire(w);
  const at = { x: me.x, y: me.y, horn: me.horn };
  step(w, { mx: 1, fire: true, aim: Math.PI / 2 }, 0.3);
  expect({ x: me.x, y: me.y, horn: me.horn }).toEqual(at);
  expect([w.shells.length, w.mines.length, w.rockets!.length]).toEqual([0, 0, 1]);
  expect(rocketOf(w, me.id)!.angle).toBeCloseTo(0.3 * ROCKET.turn, 1);
});
test('it destroys what it hits, and the next one has to wait', () => {
  const w = field();
  fire(w);
  step(w, {}, 2);
  expect(w.tanks[2]!.alive).toBe(false);
  expect(w.tanks[1]!.alive).toBe(true);
  fire(w);
  expect(w.rockets).toHaveLength(0);
  step(w, {}, ROCKET.wait);
  fire(w);
  expect(w.rockets).toHaveLength(1);
});
test('pressing again blows it up, and cubes go with it', () => {
  const at = level();
  at.grid[8 * COLS + 9] = SUGAR;
  const w = field(at);
  w.tanks[1]!.y = 7.8;
  fire(w);
  step(w, {}, 0.44);
  step(w, { mine: true });
  expect(w.rockets).toHaveLength(0);
  expect(w.grid[8 * COLS + 9]).toBe(0);
});
test('it ends at a wall, after a while, and with its tank', () => {
  const at = level();
  for (let r = 0; r < ROWS; r++) at.grid[r * COLS + 10] = BOOK;
  const w = field(at);
  fire(w);
  step(w, {}, 1);
  expect(w.rockets).toHaveLength(0);
  const u = field();
  Object.assign(u.tanks[2]!, { y: 1.5 });
  fire(u);
  step(u, { aim: Math.PI }, 0.4);
  w.rockets = [];
  step(u, {}, ROCKET.life);
  expect(u.rockets).toHaveLength(0);
  const v = field();
  fire(v);
  v.tanks[1]!.alive = false;
  step(v);
  expect(v.rockets).toHaveLength(0);
});
test('a shell shoots it down', () => {
  const w = field();
  Object.assign(w.tanks[2]!, { y: 1.5 });
  fire(w);
  w.shells.push({ id: 1, owner: w.tanks[2]!.id, x: 10, y: 7.5, vx: -5, vy: 0, left: 0, dart: false });
  step(w, {}, 0.5);
  expect([w.rockets!.length, w.shells.length, w.blasts.length]).toEqual([0, 0, 0]);
});

test('in the campaign the guided missile is ready sooner and reaches further than in a battle', () => {
  const battle: Build = { ...BUILD, second: 'rocket' }, campaign: Build = { ...startOf('sherman'), second: 'rocket' };
  expect([waitOf(battle), waitOf(campaign)]).toEqual([ROCKET.wait, GUIDED.wait]);
  // The second stage is this one, the third is ready sooner still
  const at = (second: number): Build => built('sherman', { ...firstParts('sherman'), second, way: 'rockets' });
  expect([at(2).second, waitOf(at(2))]).toEqual(['rocket', GUIDED.wait]);
  expect(waitOf(at(3))).toBeLessThan(GUIDED.wait);
  expect(waitOf(at(3))).toBeGreaterThanOrEqual(GUIDED.least);
  for (const [build, blast] of [[battle, ROCKET.blast], [campaign, GUIDED.blast]] as const) {
    const w = createWorld(level(), [0], [], 1, [build]);
    w.rockets = [];
    const me = w.tanks.find((t) => t.seat === 0)!;
    explode(w, { id: 900, owner: me.id, x: 12, y: 7, angle: 0, t: 1 });
    expect(w.blasts[0]!.reach).toBe(blast);
    expect(me.rocketIn).toBe(waitOf(build));
  }
});
