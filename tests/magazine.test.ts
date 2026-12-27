import { expect, test } from 'vitest';
import { PLAYER, TICK } from '../core/content';
import { minesLeft, shotsLeft, takeFrame, type TankFrame } from '../core/frame';
import type { Level } from '../core/levels';
import { COLS, ROWS } from '../core/map';
import { createRun, type Run } from '../core/run';
import { createWorld, still, stepWorld, type Input } from '../core/world';

const empty = (): Level => ({ grid: new Array<number>(COLS * ROWS).fill(0), start: { x: 5.5, y: 7.5 }, foes: [{ kind: 'tack', x: 18.5, y: 1.5 }] });
/** A run on an empty desk where the enemy does not shoot */
function desk(players: number): Run {
  const r = createRun(1, players, 100);
  r.world = createWorld(empty(), r.seats.map((_, i) => i), [], 1);
  r.world.tanks[0]!.look = 1e9;
  return r;
}
const mine = (r: Run): TankFrame => takeFrame(r).tanks.find((t) => t[0] === 100)!;
function step(r: Run, seconds: number, input: Partial<Input> = {}): void {
  for (let i = 0; i < seconds / TICK; i++) stepWorld(r.world, [{ ...still(), ...input }]);
}

test('up to eight players start with everything, enemies have nothing to count', () => {
  const tanks = takeFrame(desk(8)).tanks, players = tanks.filter((t) => t[1] < 0);
  expect(players.map((t) => [t[7], t[8]])).toEqual(new Array(8).fill([PLAYER.most, PLAYER.mines]));
  expect(tanks.filter((t) => t[1] >= 0).every((t) => t.length === 7)).toBe(true);
});

test('one shot less for every shell, never below zero, and back when the shell is gone', () => {
  const r = desk(1);
  step(r, 0.5);
  const seen = [shotsLeft(mine(r))];
  // Upwards, where every shell has a long way before and after its bounce
  for (let i = 0; i < 60; i++) {
    step(r, TICK, { aim: -Math.PI / 2 + 0.6, fire: true });
    const left = shotsLeft(mine(r));
    expect(left).toBe(PLAYER.most - r.world.shells.length);
    if (left !== seen[seen.length - 1]) seen.push(left);
  }
  expect(seen).toEqual([5, 4, 3, 2, 1, 0]);
  step(r, 12);
  expect(r.world.shells).toHaveLength(0);
  expect(shotsLeft(mine(r))).toBe(PLAYER.most);
});

test('one mine less for every one laid, and back after it has gone off', () => {
  const r = desk(1);
  step(r, TICK, { mine: true });
  expect(minesLeft(mine(r))).toBe(1);
  step(r, 1, { mx: 1 });
  step(r, TICK, { mine: true });
  expect(minesLeft(mine(r))).toBe(0);
  // Away from both, then a third does not come
  step(r, 3, { mx: 1 });
  step(r, TICK, { mine: true });
  expect(r.world.mines).toHaveLength(PLAYER.mines);
  expect(minesLeft(mine(r))).toBe(0);
  step(r, 12);
  expect(r.world.mines).toHaveLength(0);
  expect(minesLeft(mine(r))).toBe(PLAYER.mines);
});

test('a frame without the numbers is full', () => {
  const bare: TankFrame = [100, -1, 0, 0, 0, 0, 0], none: TankFrame = [100, -1, 0, 0, 0, 0, 0, 0, 0];
  expect([shotsLeft(bare), minesLeft(bare)]).toEqual([PLAYER.most, PLAYER.mines]);
  expect([shotsLeft(none), minesLeft(none)]).toEqual([0, 0]);
});
