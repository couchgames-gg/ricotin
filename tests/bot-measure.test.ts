/** Numbers about the bots, only with MEASURE=1: MEASURE=1 npx vitest run tests/bot-measure.test.ts */
import { test } from 'vitest';
import { dodges } from './bot-dodge';
import { duel, fight, type Driver } from './bot-harness';

const pc = (v: number): string => `${Math.round(v * 100)}%`;
test.runIf(process.env.MEASURE)('duels', () => {
  const rounds = Number(process.env.ROUNDS ?? 200);
  const pairs = (process.env.PAIRS ?? 'easy:old-normal,normal:old-hard,hard:old-hard,hard:person').split(',');
  for (const pair of pairs) {
    const [a, c] = pair.split(':') as [never, never], t = duel(a, c, rounds);
    console.log(`${pair}: ${pc(t.share)} (drawn ${pc(t.draws / t.rounds)}, ${(t.seconds / t.rounds).toFixed(1)} s, own ${pc(t.own / t.deaths)}, stuck/min ${((t.stuck * 60) / t.tankSeconds).toFixed(2)}, shots ${(t.shots / t.rounds).toFixed(1)}, ${JSON.stringify(t.causes)})`);
  }
}, 600_000);

test.runIf(process.env.MEASURE)('dodging, own goals, stuck, length, speed', () => {
  for (const level of ['easy', 'normal', 'hard', 'person'] as const)
    console.log(`dodging ${level}: from standing ${pc(dodges(level, true, 500))} -> ${pc(dodges(level, false, 500))}, while driving ${pc(dodges(level, true, 500, false))} -> ${pc(dodges(level, false, 500, false))}`);
  for (const driver of ['old-easy', 'old-normal', 'old-hard', 'easy', 'normal', 'hard'] as Driver[]) {
    for (const [name, teams, size] of [['1v1', 2, 1], ['2v2', 2, 2], ['4x2', 4, 2]] as const) {
      const t = fight(Array.from({ length: teams * size }, (_, i) => ({ driver, team: Math.floor(i / size) })), 80);
      console.log(`${driver} ${name}: own ${pc(t.own / t.deaths)} stuck/min ${((t.stuck * 60) / t.tankSeconds).toFixed(2)} length ${(t.seconds / t.rounds).toFixed(1)}s drawn ${pc(t.draws / t.rounds)} shots ${(t.shots / t.rounds).toFixed(1)} ${(t.ms / t.steps).toFixed(3)} ms worst ${t.worst.toFixed(1)}`);
    }
  }
}, 900_000);
