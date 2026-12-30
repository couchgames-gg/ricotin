/** Numbers for docs and reports: what a device gets, and what a step costs the server */
import { describe, expect, it } from 'vitest';
import { demo } from '../core/demo';
import type { Run } from '../core/run';
import { fresh, toRun } from '../app/setup-model';
import { Net, VISIT, groupOfAll, type Line } from './net-harness';

const EIGHT = Array.from({ length: 8 }, (_, i) => `p${i + 1}`), IDS = EIGHT.slice(0, 4);

function measure(name: string, net: Net, lines: Line[], seconds: number, each: (n: number) => void): void {
  const room = net.rooms.room(VISIT)!, step = room.step.bind(room), times: number[] = [];
  room.step = () => { const from = performance.now(); step(); times.push(performance.now() - from); };
  const before = lines.map((l) => l.bytes);
  let n = 0;
  net.run(seconds * 1000, () => each(n++));
  const rate = lines.map((l, i) => (l.bytes - before[i]!) / seconds), mean = times.reduce((a, b) => a + b, 0) / times.length;
  times.sort((a, b) => a - b);
  console.log(`${name}: ${Math.round(rate.reduce((a, b) => a + b, 0) / rate.length)} bytes a second and device; server per step: mean ${mean.toFixed(3)} ms, 99 of 100 below ${times[Math.floor(times.length * 0.99)]!.toFixed(3)} ms, worst ${times[times.length - 1]!.toFixed(2)} ms (${times.length} steps)`);
  expect(Math.max(...rate)).toBeLessThan(30_000);
  expect(mean).toBeLessThan(4);
}

function devices(ids = IDS): { net: Net; lines: Line[] } {
  const net = new Net(), lines = ids.map((id) => net.join([id], groupOfAll(ids)));
  net.run(100);
  return { net, lines };
}

// The computer is shared: the tests run beside all others
describe('what playing online costs', { timeout: 120_000 }, () => {
  it('a battle of 4 people and 4 bots', () => {
    const { net, lines } = devices();
    lines[0]!.client.settings('battle', { ...fresh(), wins: 7, teams: ['germany', 'usa', 'germany', 'usa'], bots: (['germany', 'usa', 'germany', 'usa'] as const).map((team) => ({ tank: 'sherman' as const, team, level: 'hard' as const })) });
    lines[0]!.client.start();
    net.run(100);
    expect(lines[0]!.client.frame()!.crew).toHaveLength(8);
    measure('battle 4 people + 4 bots', net, lines, 90, (n) => lines.forEach((l, i) => l.client.input(i, { mx: Math.cos(n / 50 + i), my: Math.sin(n / 70 + i), aim: n / 25 + i, fire: n % 25 === 0, mine: n % 300 === 0 })));
  });

  it('a battle of 8 people', () => {
    const { net, lines } = devices(EIGHT);
    lines[0]!.client.settings('battle', { ...fresh(), wins: 7 });
    lines[0]!.client.start();
    net.run(100);
    expect(lines.map((l) => l.client.seats.length)).toEqual(Array(8).fill(1));
    measure('battle 8 people', net, lines, 90, (n) => lines.forEach((l, i) => l.client.input(i, { mx: Math.cos(n / 50 + i), my: Math.sin(n / 70 + i), aim: n / 25 + i, fire: n % 25 === 0, mine: n % 300 === 0 })));
  });

  it('a campaign of 4 people', () => {
    const { net, lines } = devices();
    lines[0]!.client.settings('campaign', { ...fresh(), difficulty: 'easy' });
    lines[0]!.client.start();
    net.run(100);
    const game = net.rooms.room(VISIT)!.game as { run: Run };
    // A crowded mission from the middle of the run
    game.run = toRun(11, 4, { ...fresh(), difficulty: 'easy' }, 14);
    measure('campaign 4 people, from mission 14', net, lines, 90, () => lines.forEach((l, i) => {
      const run = structuredClone(game.run);
      demo(run, i);
      const input = run.seats[i]!.input;
      l.client.input(i, input);
    }));
  });
});
