/** Bots against bots over many battles. TABLE=1 prints what happens, ROUNDS sets how many rounds of each line are played. */
import { expect, test } from 'vitest';
import { createBattle, stepBattle, type BattleSetup } from '../core/battle';
import { type BotLevel } from '../core/content';
import { TEAM_IDS } from '../core/roster';
import { duel } from './bot-harness';

const TABLE = !!process.env.TABLE, ROUNDS = Number(process.env.ROUNDS ?? (TABLE ? 1500 : 300));

interface Tally { rounds: number; draws: number; seconds: number; closing: number; corner: number[]; played: number[]; team: number[]; ownGoals: number; deaths: number }

/** levels: one team per entry, each with size seats of that level */
function fight(levels: readonly BotLevel[], size: number, rounds: number, seed = 1): Tally {
  const seats: BattleSetup['seats'] = levels.flatMap((level, t) => Array.from({ length: size }, () => ({ tank: 'sherman' as const, team: TEAM_IDS[t]!, bot: true, level })));
  const out: Tally = { rounds: 0, draws: 0, seconds: 0, closing: 0, corner: [0, 0, 0, 0], played: [0, 0, 0, 0], team: levels.map(() => 0), ownGoals: 0, deaths: 0 };
  let b = createBattle(seed, { seats, wins: 1e9, reward: 'none' });
  let corners: number[] = [], shut = false;
  while (out.rounds < rounds) {
    // A battle stays on its map, so a new one now and then
    if (out.rounds && out.rounds % 8 === 0 && b.phase === 'clear') b = createBattle(seed + out.rounds, { seats, wins: 1e9, reward: 'none' });
    const was = b.phase, w = b.world, killers = b.events.length;
    stepBattle(b);
    if (was !== 'play' && b.phase === 'play') {
      corners = b.teams.map((_, t) => { const at = b.world.tanks[t * size]!; return (at.x > 11 ? 1 : 0) + (at.y > 7.5 ? 2 : 0); });
      shut = false;
    }
    for (const [name, x, y, id] of b.events.slice(killers)) {
      if (name !== 'dead') continue;
      out.deaths++;
      // A blast or a shell of the own side close by
      const side = w.tanks[id - 100]!.side;
      const by = w.blasts.find((o) => Math.hypot(o.x - x, o.y - y) < 3)?.owner;
      if (by !== undefined && by !== id && w.tanks[by - 100]!.side === side) out.ownGoals++;
    }
    b.events = [];
    if (was !== 'play') continue;
    shut ||= b.t > 60;
    if (b.phase === 'play') continue;
    out.rounds++;
    // The world only runs while the round is fought
    out.seconds += w.time;
    if (shut) out.closing++;
    for (const c of corners) out.played[c]!++;
    if (b.taker === null) { out.draws++; continue; }
    const t = b.teams.indexOf(b.taker);
    out.team[t]!++;
    out.corner[corners[t]!]!++;
  }
  return out;
}

const percent = (a: number, b: number): string => `${Math.round((100 * a) / Math.max(1, b))}%`;
const show = (name: string, t: Tally): void => {
  if (!TABLE) return;
  console.log(`${name}: ${t.rounds} rounds, ${(t.seconds / t.rounds).toFixed(1)} s each, ${percent(t.closing, t.rounds)} reach the closing field, ${percent(t.draws, t.rounds)} drawn, ` +
    `teams ${t.team.map((n) => percent(n, t.rounds - t.draws)).join(' ')}, corners (won of played) ${t.corner.map((n, i) => percent(n, t.played[i]!)).join(' ')}, own mines ${percent(t.ownGoals, t.deaths)} of deaths`);
};

// With two tanks a corner has the fewest rounds, and with 300 of them chance alone gets it close to the limit
test.each([['1 v 1', 2, 1, 600], ['2 v 2', 2, 2, 0], ['three teams', 3, 1, 0], ['four teams', 4, 1, 0], ['4 v 4', 2, 4, 0]] as const)('no corner is much better: %s', (name, teams, size, least) => {
  const t = fight(new Array<BotLevel>(teams).fill('normal'), size, Math.max(ROUNDS, least));
  show(name, t);
  const won = t.corner.map((n, i) => n / t.played[i]!), fair = (t.rounds - t.draws) / t.rounds / teams;
  for (const share of won) expect(Math.abs(share - fair)).toBeLessThan(0.12);
  expect(t.seconds / t.rounds).toBeLessThan(90);
}, 600_000);

// Against the bot of old (old-bot.ts) as a yardstick, PERSON being its stand-in for somebody of average skill. Dodging is held
// to what people can do, which puts easy at about 25 of 100 against PERSON, and normal and hard at about 55 and 73 against the old hard.
test.each([
  ['easy', 'person', 0.19, 0.34], ['normal', 'person', 0.66, 0.82], ['hard', 'person', 0.85, 0.97],
  ['easy', 'old-normal', 0.2, 0.5], ['normal', 'old-hard', 0.5, 0.67], ['hard', 'old-hard', 0.68, 0.82],
] as const)('%s against %s', (level, other, least, most) => {
  const t = duel(level, other, Math.max(ROUNDS, 600), 7);
  if (TABLE) console.log(`${level} against ${other}: ${percent(t.won[0]!, t.won[0]! + t.won[1]!)}`);
  expect(t.share).toBeGreaterThan(least);
  expect(t.share).toBeLessThan(most);
}, 600_000);

test('a step with eight bots is well within a frame', () => {
  const b = createBattle(3, { seats: Array.from({ length: 8 }, (_, i) => ({ tank: 'sherman' as const, team: TEAM_IDS[i % 4]!, bot: true, level: 'hard' as const })) });
  let spent = 0, steps = 0;
  while (b.phase !== 'play') stepBattle(b);
  for (; steps < 900 && b.phase === 'play'; steps++) {
    const from = performance.now();
    stepBattle(b);
    spent += performance.now() - from;
    b.events = [];
  }
  if (TABLE) console.log(`${(spent / steps).toFixed(3)} ms a step with eight hard bots`);
  expect(spent / steps).toBeLessThan(3);
}, 60_000);
