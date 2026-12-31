import { expect, test } from 'vitest';
import { BUILD, ROCKET, STRAIGHT, TANKS, TICK, UPGRADES, waitOf, type Build } from '../core/content';
import { takeFrame } from '../core/frame';
import type { Level } from '../core/levels';
import { BOOK, COLS, ROWS, SUGAR } from '../core/map';
import { createRun } from '../core/run';
import { open } from '../core/upgrades';
import { createWorld, flying, still, stepWorld, type Input, type World } from '../core/world';

const level = (): Level => ({ grid: new Array<number>(COLS * ROWS).fill(0), start: { x: 5.5, y: 7.5 }, foes: [{ kind: 'tack', x: 18.5, y: 1.5 }] });
const armed: Build = { ...BUILD, second: 'straight' };
/** A tank with a straight rocket facing right, and another one that does nothing */
function field(at = level()): World {
  const w = createWorld(at, [0, 1], [], 1, [armed, armed]);
  w.tanks[0]!.look = 1e9;
  Object.assign(w.tanks[1]!, { x: 5.5, y: 7.5, cool: 0 });
  Object.assign(w.tanks[2]!, { x: 15.5, y: 3.5 });
  return w;
}
const step = (w: World, input: Partial<Input> = {}, seconds = TICK): void => {
  for (let i = 0; i < Math.round(seconds / TICK); i++) stepWorld(w, [{ ...still(), ...input }]);
};
const fire = (w: World, input: Partial<Input> = {}): void => { step(w, { mine: true, aim: 0, ...input }); step(w); };
const rockets = (w: World) => w.shells.filter((s) => s.rocket);
const wall = (at: Level, column: number, what = BOOK): void => { for (let r = 0; r < ROWS; r++) at.grid[r * COLS + column] = what; };

test('it flies straight on, faster than any shell of a player and than the guided one', () => {
  for (const build of Object.values(TANKS)) expect(STRAIGHT.speed).toBeGreaterThan(Math.max(8.2, build.shellSpeed, ROCKET.speed));
  const w = field();
  fire(w);
  const at = rockets(w)[0]!.x;
  step(w, { aim: Math.PI / 2 }, 0.5);
  expect(rockets(w)[0]!.y).toBe(7.5);
  expect(rockets(w)[0]!.x - at).toBeCloseTo(STRAIGHT.speed * 0.5, 5);
  expect(w.events.some(([name]) => name === 'bounce')).toBe(false);
});
test('it goes off at a wall and does not bounce', () => {
  const at = level();
  wall(at, 10);
  const w = field(at);
  fire(w);
  step(w, {}, 1);
  expect(w.shells).toHaveLength(0);
  expect(w.events.filter(([name]) => name === 'bounce')).toHaveLength(0);
  expect(w.events.find(([name]) => name === 'boom')![4]).toBe(STRAIGHT.blast);
});
test('its blast breaks a stack of cubes', () => {
  const at = level();
  at.grid[7 * COLS + 9] = SUGAR;
  const w = field(at);
  fire(w);
  step(w, {}, 1);
  expect(w.grid[7 * COLS + 9]).toBe(0);
});
test('the tank drives and shoots meanwhile, and its own shells pass the rocket', () => {
  const w = field(), me = w.tanks[1]!;
  step(w, { fire: true, aim: 0 });
  fire(w);
  const before = flying(w, me.id);
  step(w, { my: 1, fire: true, aim: 0 }, STRAIGHT.hold - 0.1);
  expect(me.y).toBeGreaterThan(7.6);
  // The gun is quiet for a moment after the launch, then it goes on while the rocket flies
  expect(flying(w, me.id)).toBeLessThanOrEqual(before);
  step(w, { fire: true, aim: 0 }, 0.3);
  expect(flying(w, me.id)).toBeGreaterThan(before);
  expect(rockets(w)).toHaveLength(1);
});
test('the next one has to wait, and the frame says so', () => {
  const w = field(), me = w.tanks[1]!;
  Object.assign(w.tanks[2]!, { x: 15.5, y: 7.5 });
  fire(w);
  step(w, {}, 2);
  expect(w.tanks[2]!.alive).toBe(false);
  fire(w);
  expect(rockets(w)).toHaveLength(0);
  step(w, {}, STRAIGHT.wait);
  fire(w);
  expect(rockets(w)).toHaveLength(1);
  expect(me.rocketIn).toBeGreaterThan(STRAIGHT.wait - 0.1);
  const run = createRun(1, 1, 100);
  run.world = w;
  expect(takeFrame(run).shells.map((s) => s[4])).toEqual([1]);
});
test.each([0, 0.02, 0.3, 0.71, 1.2])('it jumps over neither a tank nor a thin corner at angle %s', (angle) => {
  // A tank that the line only just touches
  const w = field(), foe = w.tanks[2]!, me = w.tanks[1]!, off = 0.54;
  Object.assign(me, { x: 4.5, y: 2.5 });
  Object.assign(foe, { x: me.x + Math.cos(angle) * 7 - Math.sin(angle) * off, y: me.y + Math.sin(angle) * 7 + Math.cos(angle) * off, guard: 0 });
  fire(w, { aim: angle });
  step(w, {}, 1);
  expect(foe.alive).toBe(false);
});
test('it does not get through a wall one tile thick from any distance', () => {
  for (let x = 2.5; x < 3.5; x += 0.03) {
    const at = level();
    wall(at, 10);
    const w = field(at);
    Object.assign(w.tanks[1]!, { x });
    Object.assign(w.tanks[2]!, { x: 11.5, y: 7.5 });
    fire(w);
    step(w, {}, 1);
    expect(w.tanks[2]!.alive).toBe(true);
    expect(w.shells).toHaveLength(0);
  }
});
test('a saved game with a rocket has the guided one as before', () => {
  const saved = createWorld(level(), [0], [], 1, [{ ...BUILD, second: 'rocket' }]);
  const w = JSON.parse(JSON.stringify(saved)) as World;
  w.tanks[0]!.look = 1e9;
  step(w, { mine: true, aim: 0 });
  step(w, { mx: 1 }, 0.3);
  expect(w.rockets).toHaveLength(1);
  expect(w.shells).toHaveLength(0);
  expect(w.tanks[1]!.vx).toBe(0);
});
test('no shell and no blast stops it, and a shell that meets it is gone', () => {
  const w = field(), me = w.tanks[1]!;
  Object.assign(w.tanks[2]!, { x: 15.5, y: 7.5 });
  fire(w);
  const shell = { id: 900, owner: 1, x: me.x + 4, y: 7.5, vx: -4, vy: 0, left: 1, dart: false };
  w.shells.push(shell);
  w.blasts.push({ x: me.x + 6, y: 7.5, t: 1, owner: -1, reach: 1.2 });
  Object.assign(w.tanks[2]!, { guard: 0 });
  step(w, {}, 0.45);
  expect(w.shells.some((s) => s.id === 900)).toBe(false);
  expect(rockets(w)).toHaveLength(1);
  step(w, {}, 1);
  expect(w.tanks[2]!.alive).toBe(false);
});
test('it shoots a guided missile down and flies on', () => {
  const w = field();
  fire(w);
  w.rockets = [{ id: 901, owner: w.tanks[2]!.id, x: rockets(w)[0]!.x + 2, y: 7.5, angle: Math.PI, t: 2 }];
  step(w, {}, 0.3);
  expect(w.rockets).toHaveLength(0);
  expect(rockets(w)).toHaveLength(1);
});
test('no improvement makes the wait shorter than its least', () => {
  let b: Build = armed;
  for (let i = 0; i < 9; i++) b = UPGRADES.loader.up(b) ?? b;
  expect(waitOf(b)).toBe(STRAIGHT.least);
  expect(UPGRADES.loader.up(b)).toBeNull();
  b = UPGRADES.rocket.up(armed)!;
  expect(waitOf(b)).toBe(12);
  for (let i = 0; i < 9; i++) for (const id of ['homing', 'loader'] as const) b = UPGRADES[id].up(b) ?? b;
  expect(waitOf(b)).toBe(ROCKET.least);
});
test('who is offered what', () => {
  const of = (second: Build['second']) => open({ ...BUILD, second }).filter((id) => ['mine', 'blast', 'rocket', 'straight', 'homing', 'launcher'].includes(id));
  expect(of('mine')).toEqual(['mine', 'blast', 'straight', 'launcher']);
  // Nobody has the guided one who has not had this one
  expect(of('straight')).toEqual(['rocket']);
  expect(of('rocket')).toEqual(['homing']);
  expect(of('launcher')).toEqual([]);
  expect(UPGRADES.rocket.up(armed)!.second).toBe('rocket');
});
