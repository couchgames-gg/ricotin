import { expect, test } from 'vitest';
import { createBattle, stepBattle } from '../core/battle';
import { AT_ONCE, BUILD, PLAYER, RATINGS, TANKS, TICK, UPGRADES, UPGRADE_IDS, ratingsOf, startOf, type Build, GUIDED, firstParts } from '../core/content';
import { takeFrame } from '../core/frame';
import { createRun } from '../core/run';
import { TANK_IDS, type TankId } from '../core/roster';

test('the sherman is the tank of old, and no two tanks are alike', () => {
  expect(TANKS.sherman).toEqual(BUILD);
  expect([TANKS.sherman.speed, TANKS.sherman.magazine]).toEqual([PLAYER.speed, PLAYER.most]);
  expect(new Set(TANK_IDS.map((id) => JSON.stringify(TANKS[id]))).size).toBe(TANK_IDS.length);
});
test('the card of a tank has five values from 1 to 5', () => {
  for (const id of TANK_IDS) {
    const card = ratingsOf(TANKS[id]);
    for (const key of RATINGS) expect(card[key]).toBeGreaterThanOrEqual(1);
    for (const key of RATINGS) expect(card[key]).toBeLessThanOrEqual(5);
  }
  // Only the heavy ones have a slow turret
  expect(TANK_IDS.filter((id) => TANKS[id].turret < AT_ONCE).sort()).toEqual(['kv1', 'tiger']);
});
test('improvements end at the same limits for every tank', () => {
  for (const id of TANK_IDS) {
    let b: Build = TANKS[id];
    for (let i = 0; i < 40; i++) for (const up of UPGRADE_IDS) b = UPGRADES[up].up(b) ?? b;
    expect(b.speed).toBeLessThanOrEqual(3.4);
    expect(b.shellSpeed).toBeLessThanOrEqual(8.2);
    expect(b.magazine).toBeLessThanOrEqual(8);
    expect(b.bounces).toBeLessThanOrEqual(3);
    // Mines, rocket, guided missile: there the way ends as well
    expect(b.second).toBe('rocket');
    expect(UPGRADE_IDS.filter((up) => UPGRADES[up].up(b))).toEqual([]);
  }
});

test('a campaign begins with two shells at once and a longer wait, a battle does not', () => {
  for (const id of TANK_IDS) {
    const start = startOf(id);
    expect(start.magazine).toBe(id === 'kv1' ? 3 : 2);
    expect(start.cooldown).toBeGreaterThan(TANKS[id].cooldown);
    expect({ ...start, magazine: 0, cooldown: 0 }).toEqual({ ...TANKS[id], magazine: 0, cooldown: 0, rocketWait: GUIDED.wait, parts: firstParts(id) });
  }
  const run = createRun(1, 1, 100, 1, ['t34']), battle = createBattle(1, { seats: [{ tank: 't34', team: 'germany', bot: true }, { tank: 'kv1', team: 'usa', bot: true }] });
  expect(run.world.tanks.find((t) => t.seat === 0)!.build).toEqual(startOf('t34'));
  expect(battle.world.tanks[0]!.build).toEqual(TANKS.t34);
  // One that was saved before keeps its tank for this mission, and the picture shows that one
  run.world.tanks.find((t) => t.seat === 0)!.build = { ...TANKS.t34 };
  expect(takeFrame(run).kit![0]!.shots).toBe(TANKS.t34.magazine);
});

/** Share of rounds the first tank wins, both driven by bots */
function duel(a: TankId, c: TankId, rounds: number): number {
  let won = 0, decided = 0;
  for (let k = 0; k < rounds / 4; k++) {
    const b = createBattle(k * 104729 + 3, { wins: 1e9, reward: 'none', seats: [{ tank: a, team: 'germany', bot: true, level: 'normal' }, { tank: c, team: 'usa', bot: true, level: 'normal' }] });
    for (let r = 0; r < 4; r++) {
      while (b.phase !== 'play') { b.t = 99; stepBattle(b); }
      for (let i = 0; b.phase === 'play' && i < 100 / TICK; i++) { stepBattle(b); b.events = []; }
      if (b.taker) { decided++; won += Number(b.taker === 'germany'); }
    }
  }
  return won / decided;
}
// The full table takes minutes and lives in no test: here every tank meets the sherman
test.each(TANK_IDS.filter((id) => id !== 'sherman'))('%s is about as good as the sherman', (id) => {
  const share = duel(id, 'sherman', 800);
  expect(share).toBeGreaterThan(0.42);
  expect(share).toBeLessThan(0.62);
}, 120_000);
