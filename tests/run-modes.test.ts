import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { BUILD, ENDLESS, BUILDING, STEPS, RUN, TICK, pickAfter, type Difficulty } from '../core/content';
import { takeFrame } from '../core/frame';
import { addSeat, createRun, isOver, resetSeat, stepRun, type Run, type RunOptions } from '../core/run';
import { demo } from '../core/demo';
import { pick } from '../core/upgrades';

const until = (r: Run, done: () => boolean, seconds = 60): void => {
  for (let i = 0; i < seconds / TICK && !done(); i++) { stepRun(r); r.events = []; }
  expect(done()).toBe(true);
};
const run = (players = 2, options: RunOptions = {}, first = 1): Run => createRun(4, players, 100, first, undefined, options);
const playing = (r: Run): Run => { until(r, () => r.phase === 'play'); return r; };
const lose = (r: Run, ...seats: number[]): void => {
  for (const t of r.world.tanks) if (seats.includes(t.seat)) { t.alive = false; r.world.kills.push([-1, t.id]); }
  stepRun(r);
};
const win = (r: Run): void => { for (const t of r.world.tanks) if (t.seat < 0) t.alive = false; stepRun(r); };

test.each([['easy', ENDLESS], ['medium', RUN.alone], ['hardcore', 1]] as [Difficulty, number][])('%s says %i lives', (difficulty, lives) => {
  expect(takeFrame(run(1, { difficulty })).lives).toBe(lives);
});
test('alone has more lives, and somebody joining or leaving later does not change them', () => {
  expect(RUN.alone).toBeLessThanOrEqual(RUN.most);
  const alone = run(1);
  expect(alone.lives).toBe(RUN.alone);
  expect(addSeat(alone)).toBe(1);
  expect(alone.lives).toBe(RUN.alone);
  const two = run(2);
  expect(two.lives).toBe(RUN.lives);
  resetSeat(two, 1);
  expect(two.lives).toBe(RUN.lives);
});
test('easy never ends', () => {
  const r = run(1, { difficulty: 'easy' });
  for (let i = 0; i < 8; i++) { playing(r); lose(r, 0); }
  playing(r);
  expect([r.lives, r.lost]).toEqual([RUN.lives, 8]);
});
test('hardcore: who is destroyed is out, and the run ends with the last one', () => {
  const r = playing(run(2, { difficulty: 'hardcore' }));
  lose(r, 0);
  win(r);
  playing(r);
  expect(r.world.tanks.filter((t) => t.seat >= 0).map((t) => t.seat)).toEqual([1]);
  expect(takeFrame(r).out).toEqual([0]);
  lose(r, 1);
  until(r, () => isOver(r));
  expect(r.phase).toBe('over');
});
test('a run saved before the difficulties is a medium one', () => {
  const r = playing(run(1));
  expect(r.difficulty).toBeUndefined();
  const saved = JSON.parse(JSON.stringify(r)) as Run;
  lose(saved, 0);
  expect([saved.lives, takeFrame(saved).difficulty]).toEqual([RUN.alone - 1, 'medium']);
});

/** Written by the version before the drawn maps: in the middle of mission 11, and at a choice that came after mission 2 */
test.each(['play', 'pick'] as const)('a run saved before there were drawn maps goes on, from the phase %s', (phase) => {
  const r = (JSON.parse(readFileSync(new URL('./saves/before-the-campaign.json', import.meta.url), 'utf8')) as Record<string, Run>)[phase]!, first = r.mission;
  expect(r.phase).toBe(phase);
  for (let i = 0; i < 90 / TICK && !isOver(r); i++) {
    demo(r, 0); demo(r, 1);
    stepRun(r);
    // What is drawn and sent can be made of it as well
    if (i % 60 === 0) JSON.stringify(takeFrame(r));
    r.events = [];
  }
  expect(r.mission > first || isOver(r) || (r.lost ?? 0) > 0).toBe(true);
}, 20_000);

test('everybody builds something on after some missions, and keeps it', () => {
  const r = playing(run(2, {}, 3));
  expect([1, 2, 3, 6, 9, 10, 13, 20, 30, 40, 43].map(pickAfter)).toEqual([false, false, true, true, true, true, true, true, true, false, true]);
  win(r);
  until(r, () => r.phase === 'pick');
  const f = takeFrame(r);
  // All of it can be had, and both ways of the second weapon
  expect(f.pick!.offers).toEqual([STEPS, STEPS]);
  expect(f.pick!.left).toEqual([1, 1]);
  expect(pick(r, 0, 6)).toBe(false);
  expect(pick(r, 0, 1)).toBe(true);
  expect(pick(r, 0, 0)).toBe(false);
  const mine = r.builds![0]!;
  expect(mine).not.toEqual(BUILD);
  const first = r.pick!.offers[1]![0]!;
  until(r, () => r.phase !== 'pick', BUILDING.time + 1);
  expect(r.builds![1]).toBeDefined();
  expect(first).toBeDefined();
  playing(r);
  expect(r.mission).toBe(4);
  expect(r.world.tanks.find((t) => t.seat === 0)!.build).toEqual(mine);
});
test('the time to choose is an option, and there can be no choices at all', () => {
  const quick = playing(run(1, { pickTime: 0 }, 3));
  win(quick);
  until(quick, () => quick.mission === 4, 5);
  expect(quick.builds![0]).toBeDefined();
  const none = playing(run(1, { upgrades: false }, 3));
  win(none);
  until(none, () => none.mission === 4, 5);
  expect(none.builds).toBeUndefined();
});
test('enemies of easy see a shell later', () => {
  expect(playing(run(1, { difficulty: 'easy' })).world.slow).toBeGreaterThan(0);
  expect(playing(run(1)).world.slow).toBeUndefined();
});
