import { expect, test } from 'vitest';
import { createBattle, stepBattle, type Battle } from '../core/battle';
import { PICK, REWARDS, TICK, type RewardId } from '../core/content';
import { takeBattleFrame } from '../core/frame';
import { pick, unpick } from '../core/upgrades';

const make = (reward: RewardId): Battle => createBattle(1, { reward, wins: 5, seats: [{ tank: 'sherman', team: 'germany', bot: false }, { tank: 'tiger', team: 'usa', bot: false }] });
/** The first seat takes the round */
function won(b: Battle): Battle {
  while (b.phase !== 'play') stepBattle(b);
  b.world.tanks[1]!.alive = false;
  b.seats[0]!.now = 1;
  stepBattle(b);
  while ((b.phase as string) === 'clear') stepBattle(b);
  return b;
}

test.each([['even', [1, 1]], ['winners', [2, 1]], ['choice', [1, 1]], ['losers', [1, 2]], ['best', [2, 1]], ['loan', [1, 1]]] as [RewardId, number[]][])('%s', (reward, left) => {
  const b = won(make(reward));
  expect(b.phase).toBe('pick');
  expect(b.pick!.left).toEqual(left);
  expect(b.pick!.offers.map((o) => o.length)).toEqual([PICK.offers, PICK.offers + ('more' in REWARDS[reward] ? 2 : 0)]);
  for (const seat of [0, 1]) while (pick(b, seat, 0));
  expect(takeBattleFrame(b).pick!.taken.map((t) => t.length)).toEqual(left);
  expect(!!b.loan).toBe(reward === 'loan');
});
test('a choice can be taken back: everything is as before, and the same choice offers the same again', () => {
  const b = won(make('winners')), was = JSON.stringify([b.seats[0]!.build, b.pick!.offers, b.pick!.left]);
  const now = (): string => JSON.stringify([b.seats[0]!.build, b.pick!.offers, b.pick!.left]);
  expect(unpick(b, 0)).toBe(false);
  pick(b, 0, 1);
  const second = now();
  pick(b, 0, 0);
  expect(b.pick!.left[0]).toBe(0);
  expect(unpick(b, 0)).toBe(true);
  expect(now()).toBe(second);
  expect(unpick(b, 0)).toBe(true);
  expect(now()).toBe(was);
  expect(unpick(b, 0)).toBe(false);
  pick(b, 0, 1);
  expect(now()).toBe(second);
  pick(b, 0, 0); pick(b, 1, 0);
  // Everybody has chosen: for a second the last choice can still be taken back, and then it waits again
  const wait = (seconds: number): string => { for (let i = 0; i < Math.round(seconds / TICK); i++) stepBattle(b); return b.phase; };
  expect(wait(PICK.linger - 0.1)).toBe('pick');
  expect(unpick(b, 1)).toBe(true);
  expect(wait(PICK.linger * 2)).toBe('pick');
  pick(b, 1, 0);
  expect(wait(PICK.linger - 0.1)).toBe('pick');
  expect(wait(0.2)).not.toBe('pick');
  expect(unpick(b, 0)).toBe(false);
});
test('without rewards the next round starts at once', () => {
  expect(won(make('none')).round).toBe(2);
});
test('with three teams each of them sits between the others in turn', () => {
  const b = createBattle(1, { reward: 'none', wins: 20, seats: (['germany', 'usa', 'britain'] as const).map((team) => ({ tank: 'sherman' as const, team, bot: false })) });
  const between = [0, 0, 0];
  for (let i = 0; i < 12; i++) {
    const at = b.world.tanks.map((t) => [t.x > 11, t.y > 7.5]);
    // Shares a side of the field with both others
    at.forEach(([x, y], team) => { if (at.every(([u, v], o) => o === team || u === x || v === y)) between[team]!++; });
    while (b.phase !== 'play') stepBattle(b);
    b.world.tanks[1]!.alive = b.world.tanks[2]!.alive = false;
    stepBattle(b);
    while ((b.phase as string) === 'clear') stepBattle(b);
  }
  expect(between).toEqual([4, 4, 4]);
});
test('the map stays and the corners move on', () => {
  const b = make('none'), at: string[] = [], map = b.map;
  for (let i = 0; i < 4; i++) { at.push(`${b.world.tanks[0]!.x},${b.world.tanks[0]!.y}`); won(b); }
  expect(b.map).toBe(map);
  expect(new Set(at).size).toBe(4);
});
