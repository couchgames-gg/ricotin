import { describe, expect, it } from 'vitest';
import { fresh } from '../app/setup-model';
import { destroy } from '../core/world';
import type { Battle } from '../core/battle';
import type { Run } from '../core/run';
import { carried } from '../net/playback';
import { Net, VISIT, groupOfAll } from './net-harness';

const run = (net: Net): Run => (net.rooms.room(VISIT)!.game as { run: Run }).run;

/** One person in the campaign, without enemies that could shoot them */
function drive(delay: number, jitter: number) {
  const net = new Net(delay, jitter), a = net.join(['p1'], groupOfAll(['p1']));
  net.run(500);
  a.client.start();
  net.run(1000);
  net.until(() => run(net).phase === 'play', 10_000);
  for (const t of run(net).world.tanks) if (t.seat < 0) { t.x = 20.5; t.y = 1.5; t.cool = 1e9; }
  let n = 0;
  const steer = () => { n++; const a_ = Math.floor(n / 45) * 2.1; a.client.input(0, { mx: Math.cos(a_), my: Math.sin(a_), aim: n / 40, fire: false, mine: false }); };
  return { net, a, steer };
}

describe('the picture of a device with a slow line', () => {
  it.each([[40, 0], [40, 20], [60, 40]])('drives the own tank at once (delay %i ms each way, jitter %i)', (delay, jitter) => {
    const { net, a, steer } = drive(delay, jitter);
    net.run(1000, steer);
    Object.assign(a.client.correction, { last: 0, most: 0, sum: 0, count: 0 });
    let jump = 0, x = NaN, y = NaN;
    net.run(10_000, () => {
      steer();
      const t = a.client.frame()?.tanks.find((t) => t[0] === 100);
      if (!t) return;
      if (!Number.isNaN(x)) jump = Math.max(jump, Math.hypot(t[2] - x, t[3] - y));
      x = t[2];
      y = t[3];
    });
    const c = a.client.correction;
    console.log(`prediction, ${2 * delay} ms there and back, jitter ${jitter}: mean ${(c.sum / c.count).toFixed(4)} tiles, worst ${c.most.toFixed(3)}, biggest step between two pictures ${jump.toFixed(3)}, delay measured ${(a.client.delay * 1000).toFixed(0)} ms`);
    expect(c.count).toBeGreaterThan(100);
    expect(c.sum / c.count).toBeLessThan(0.06);
    expect(jump).toBeLessThan(0.2);
  });

  it('stays close when the line stalls now and then', () => {
    const { net, a, steer } = drive(40, 10);
    net.run(1000, steer);
    Object.assign(a.client.correction, { last: 0, most: 0, sum: 0, count: 0 });
    let n = 0;
    net.run(20_000, () => { steer(); net.stall = ++n % 120 < 12 ? 200 : 0; });
    const c = a.client.correction;
    console.log(`prediction, 80 ms with stalls of 200 ms every 2 s: mean ${(c.sum / c.count).toFixed(4)} tiles, worst ${c.most.toFixed(3)}, delay at the end ${(a.client.delay * 1000).toFixed(0)} ms`);
    expect(c.sum / c.count).toBeLessThan(0.1);
    // A stall leaves no lasting delay behind
    net.stall = 0;
    net.run(4000, steer);
    expect(a.client.delay).toBeLessThan(0.2);
  });

  it('shows the own tank moving before the server can have answered', () => {
    const { net, a } = drive(100, 0);
    net.run(1000);
    const at = () => a.client.frame()!.tanks.find((t) => t[0] === 100)!.slice(2, 4) as number[];
    const [x, y] = at(), before = run(net).world.tanks.find((t) => t.seat === 0)!.x;
    net.run(90, () => a.client.input(0, { mx: 1, my: 0, aim: null, fire: false, mine: false }));
    const [x2, y2] = at();
    expect(Math.hypot(x2! - x!, y2! - y!)).toBeGreaterThan(0.08);
    // 100 ms each way: nothing of it has reached the server
    expect(run(net).world.tanks.find((t) => t.seat === 0)!.x).toBe(before);
  });

  it('gets every event exactly once, also when the line stalls', () => {
    const net = new Net(40, 60), a = net.join(['p1'], groupOfAll(['p1', 'p2'])), b = net.join(['p2'], groupOfAll(['p1', 'p2']));
    net.run(500);
    a.client.settings('battle', { ...fresh(), teams: ['germany', 'usa'] });
    a.client.start();
    let n = 0;
    const shoot = () => { n++; for (const [i, l] of net.lines.entries()) l.client.input(i, { mx: 0, my: 0, aim: n / 20, fire: n % 30 === 0, mine: false }); };
    net.run(1000, shoot);
    const battle = (net.rooms.room(VISIT)!.game as { battle: Battle }).battle;
    // Everything the server takes out of the game to send it
    const told: string[] = [];
    let box = battle.events;
    Object.defineProperty(battle, 'events', { get: () => box, set: (next: Battle['events']) => { told.push(...box.map((e) => e.join())); box = next; } });
    net.run(4000, shoot);
    // A line that takes nothing for a while: what happens meanwhile is kept for it
    b.clog(true);
    net.run(3000, shoot);
    b.clog(false);
    destroy(battle.world, battle.world.tanks[0]!, battle.world.tanks[0]!.id);
    net.run(3000);
    expect(told.filter((e) => e.startsWith('shot')).length).toBeGreaterThan(10);
    // The server rounds what it sends
    const names = (list: string[]) => list.map((e) => e.split(',')[0]);
    for (const line of [a, b]) expect(names(line.events).slice(-told.length)).toEqual(names(told));
    expect(a.events).toEqual(b.events);
  });

  it('keeps nothing of the old game after the connection broke', () => {
    const { net, a, steer } = drive(40, 10);
    net.run(2000, steer);
    a.cut(true);
    net.run(100);
    expect([a.client.state, a.client.frame()]).toEqual(['lost', null]);
    a.mend();
    net.run(8000, steer);
    expect(a.client.state).toBe('playing');
    expect(a.client.frame()?.tanks.some((t) => t[0] === 100)).toBe(true);
  });

  it('carries shells on with their bounces and lets them end at a wall', () => {
    const grid = new Array<number>(22 * 15).fill(0);
    const fast = { shells: [[1, 0.5, 5, Math.PI, 0]], flights: [{ speed: 5, left: 1 }] } as never;
    const [shell] = carried(fast, 0.2, grid);
    expect(shell![1]).toBeGreaterThan(0.5);
    expect(Math.cos(shell![3])).toBeCloseTo(1);
    expect(carried({ shells: [[1, 0.5, 5, Math.PI, 1]], flights: [{ speed: 9, left: 0 }] } as never, 0.2, grid)).toEqual([]);
  });
});
