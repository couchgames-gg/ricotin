import { expect, test } from 'vitest';
import { createBattle, stepBattle } from '../core/battle';
import { takeBattleFrame, takeFrame } from '../core/frame';
import { createRun, stepRun } from '../core/run';

const still = { mx: 0, my: 0, fire: false, mine: false };

test('the campaign says where a slow turret is wanted, and nothing where every turret is quick', () => {
  const quick = createRun(1, 2, 100, 1);
  stepRun(quick);
  expect(takeFrame(quick).wanted).toBeUndefined();
  const run = createRun(1, 2, 100, 1, ['sherman', 'tiger']);
  while (run.phase !== 'play') stepRun(run);
  expect(takeFrame(run).wanted).toEqual([null, null]);
  run.seats[0]!.input = { ...still, aim: 1 };
  run.seats[1]!.input = { ...still, aim: 2 };
  stepRun(run);
  expect(takeFrame(run).wanted).toEqual([null, 2]);
});

test('a battle says it for people, not for bots', () => {
  const battle = createBattle(1, { seats: [{ tank: 'kv1', team: 'poland', bot: false }, { tank: 'kv1', team: 'france', bot: true }] });
  while (battle.phase !== 'play') stepBattle(battle);
  battle.seats[0]!.input = { ...still, aim: -1 };
  stepBattle(battle);
  expect(takeBattleFrame(battle).wanted).toEqual([-1, null]);
});
