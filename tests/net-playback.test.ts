import { describe, expect, it } from 'vitest';
import { fresh } from '../app/setup-model';
import { destroy } from '../core/world';
import type { Battle } from '../core/battle';
import type { Run } from '../core/run';
import { SHELL, TICK } from '../core/content';
import { fly } from '../core/map';
import { carried, Playback } from '../net/playback';
import { Net, VISIT, groupOfAll, type Line } from './net-harness';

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

  it.each([[40, 0], [50, 30]])('runs the ring of the launcher at once, and the grenade comes down where it was let go (delay %i, jitter %i)', (delay, jitter) => {
    const { net, a } = drive(delay, jitter), me = run(net).world.tanks.find((t) => t.seat === 0)!, still = { mx: 0, my: 0, aim: 0.4, fire: false, mine: false };
    me.build = { ...me.build!, second: 'launcher' };
    net.run(500, () => a.client.input(0, still));
    let begun = 0, last: number[] = [], jump = 0, gaps = 0, n = 0;
    net.run(1000, () => {
      a.client.input(0, { ...still, mine: n++ === 0, held: true });
      const ring = a.client.frame()!.aiming?.[0];
      if (!ring) { if (last.length) gaps++; return; }
      begun ||= n;
      if (last.length) jump = Math.max(jump, Math.hypot(ring[1] - last[1]!, ring[2] - last[2]!));
      last = ring;
    });
    // Two pictures at most, the server cannot have answered yet
    expect(begun).toBeLessThan(4);
    let down: number[] | undefined;
    net.run(600, () => {
      a.client.input(0, still);
      const f = a.client.frame()!;
      // Until the grenade is there the ring stays
      if (!f.lobs && !f.aiming && !down) gaps++;
      down ??= f.lobs?.[0];
    });
    console.log(`launcher, ${2 * delay} ms there and back, jitter ${jitter}: comes down ${Math.hypot(down![1]! - last[1]!, down![2]! - last[2]!).toFixed(2)} tiles from where the ring was seen last, biggest step of the ring ${jump.toFixed(2)}`);
    expect(gaps).toBe(0);
    expect(jump).toBeLessThan(1.2);
    expect(Math.hypot(down![1]! - last[1]!, down![2]! - last[2]!)).toBeLessThan(0.9);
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

  it.each(['clear', 'pause'] as const)('leaves shells where they were seen when everything stands still (%s)', (how) => {
    const net = new Net(40, 20), a = net.join(['p1'], groupOfAll(['p1', 'p2'])), b = net.join(['p2'], groupOfAll(['p1', 'p2']));
    net.run(500);
    a.client.settings('battle', { ...fresh(), teams: ['germany', 'usa'] });
    a.client.start();
    net.run(500);
    const battle = (net.rooms.room(VISIT)!.game as { battle: Battle }).battle;
    net.until(() => battle.phase === 'play', 10_000);
    net.run(300);
    // Along a free wall, long enough to be in the air for the whole test
    battle.world.grid.fill(0);
    battle.world.shells.push({ id: 900, owner: 100, x: 2, y: 7, vx: 5, vy: 0, left: 1, out: true, dart: false } as Battle['world']['shells'][number]);
    const seen = new Map<Line, number[]>([[a, []], [b, []]]);
    const look = () => { for (const l of [a, b]) { const s = l.client.frame()?.shells.find((x) => x[0] === 900); if (s) seen.get(l)!.push(s[1]); } };
    net.run(400, look);
    if (how === 'pause') a.client.pause(true);
    else destroy(battle.world, battle.world.tanks[1]!, 100);
    net.run(1500, look);
    expect(battle.phase).toBe(how === 'pause' ? 'play' : 'clear');
    for (const l of [a, b]) {
      const steps = seen.get(l)!.slice(1).map((x, i) => x - seen.get(l)![i]!);
      expect(seen.get(l)!.length).toBeGreaterThan(80);
      // Never back, and in the end it does not move at all
      expect(Math.min(...steps)).toBeGreaterThan(-0.03);
      expect(steps.slice(-60).every((d) => d === 0)).toBe(true);
    }
  });

  it('carries shells on with their bounces and lets them end at a wall', () => {
    const grid = new Array<number>(22 * 15).fill(0);
    const fast = { shells: [[1, 0.5, 5, Math.PI, 0]], flights: [{ speed: 5, left: 1 }] } as never;
    const [shell] = carried(fast, 0.2, grid);
    expect(shell![1]).toBeGreaterThan(0.5);
    expect(Math.cos(shell![3])).toBeCloseTo(1);
    // At its end it waits for the server: it neither goes early nor comes back with the next snapshot
    const dart = (ahead: number) => carried({ shells: [[1, 0.5, 5, Math.PI, 1]], flights: [{ speed: 9, left: 0 }] } as never, ahead, grid)[0]!;
    expect(dart(0.2)).toEqual(dart(0.3));
    expect(dart(0.2)[1]).toBeGreaterThan(0);
  });

  it('carries a straight rocket as far as it flies on the server, close past a wall too', () => {
    // A shell would come off this wall, the rocket is thinner
    const grid = new Array<number>(22 * 15).fill(0);
    grid[5 * 22 + 6] = 1;
    const at = (dart: number) => carried({ shells: [[1, 5.9, 7.5, -Math.PI / 2, dart]], flights: [{ speed: 9, left: 0 }] } as never, 0.3, grid)[0]!;
    expect(at(2)[2]).toBeCloseTo(7.5 - 9 * 0.3, 3);
    expect(at(1)[2]).toBeGreaterThan(at(2)[2]);
  });

  it('carries a shell around a corner as the server does, wherever between two steps the picture is', () => {
    const grid = new Array<number>(22 * 15).fill(0);
    grid[4 * 22 + 8] = 1;
    for (let k = 0; k < 40; k++) {
      const shell = { x: 6.3 + k * 0.01, y: 6.4, vx: 3.8, vy: -3.8 }, fast = { shells: [[1, shell.x, shell.y, Math.atan2(shell.vy, shell.vx), 0]], flights: [{ speed: Math.hypot(3.8, 3.8), left: 1 }] } as never;
      let before: number[] = [shell.x, shell.y];
      for (let n = 1; n < 21; n++) {
        fly(grid, shell, TICK, SHELL);
        const [, x, y] = carried(fast, n * TICK, grid)[0]!, [, hx, hy] = carried(fast, (n - 0.5) * TICK, grid)[0]!;
        expect(Math.hypot(x - shell.x, y - shell.y)).toBeLessThan(1e-3);
        expect(Math.hypot(hx - (before[0]! + x) / 2, hy - (before[1]! + y) / 2)).toBeLessThan(1e-3);
        before = [x, y];
      }
    }
  });

  it('shells fly evenly while snapshots come late', () => {
    const play = new Playback(), grid = new Array<number>(22 * 15).fill(0), xs: number[] = [];
    let next = 0;
    for (let ms = 0; ms < 2000; ms += 7) {
      // Every sixth one needs 60 ms longer, and those after it wait behind it
      while (next * 50 + (next % 6 === 5 ? 60 : 0) <= ms) {
        const time = next++ * 0.05;
        play.push({ epoch: 1, tick: 60 + Math.round(time * 60), tanks: [], shells: [[1, 2 + time * 5, 7, 0, 0]], flights: [{ speed: 5, left: 1 }], mines: [], rockets: [], lobs: [], aiming: [] } as never, ms / 1000);
      }
      xs.push(play.view(ms / 1000, 0.06, grid)!.shells[0]![1]);
    }
    const steps = xs.slice(1).map((x, i) => x - xs[i]!).slice(30);
    expect(Math.min(...steps)).toBeGreaterThan(0.01);
    // 0.035 tiles in 7 ms, and no more than half as much on top while the clock is put right
    expect(Math.max(...steps)).toBeLessThan(0.055);
  });
});
