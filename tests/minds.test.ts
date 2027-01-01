/** How enemies work together (TEAM), and the two kinds that came with it: the mole and the cracker (#63) */
import { describe, expect, test } from 'vitest';
import { drawn } from '../core/campaign';
import { CRACKER, KINDS, LATE, MINE, MOLE, TANKS, TICK, witsFor, type KindId } from '../core/content';
import { burning, tickOf, type Frame, type TankFrame } from '../core/frame';
import type { Foe, Level } from '../core/levels';
import { BOOK, COLS, EMPTY, lineBetween, ROWS } from '../core/map';
import { createWorld, still, stepWorld, type Input, type World } from '../core/world';

const foe = (kind: KindId, x: number, y: number): Foe => ({ kind, x, y });
/** An open table with these walls, "column,row,width,height" */
function world(foes: Foe[], people: [number, number][], mission: number, walls: string[] = []): World {
  const grid = new Array<number>(COLS * ROWS).fill(EMPTY);
  for (const box of walls) { const [c, r, w, h] = box.split(',').map(Number) as [number, number, number, number]; for (let y = r; y < r + h; y++) for (let x = c; x < c + w; x++) grid[y * COLS + x] = BOOK; }
  const starts = people.map(([x, y]) => ({ x, y })), level: Level = { grid, start: starts[0]!, starts, foes };
  const w = createWorld(level, people.map((_, i) => i), [], 7, people.map(() => TANKS.sherman));
  w.wits = { ...witsFor(mission) };
  return w;
}
const run = (w: World, seconds: number, each: (i: number) => void = () => {}, inputs: Input[] = []): void => { for (let i = 0; i < seconds / TICK; i++) { each(i); stepWorld(w, [0, 1, 2, 3].map((s) => inputs[s] ?? still())); } };
const safe = (w: World): void => { for (const t of w.tanks) if (t.seat >= 0) t.guard = 1; };
const far = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.hypot(a.x - b.x, a.y - b.y);
const named = (w: World, name: string): number => w.events.filter((e) => e[0] === name).length;

describe('the cracker', () => {
  test('drives at somebody, stops close to them, burns for a moment and blows up', () => {
    const w = world([foe('cracker', 14.5, 7.5)], [[5.5, 7.5]], 9), it = w.tanks[0]!, me = w.tanks[1]!;
    let lit = 0, gone = 0;
    run(w, 8, () => { if (!lit && it.wind) lit = w.time; if (!gone && !it.alive) gone = w.time; });
    expect(lit).toBeGreaterThan(2);
    expect(gone - lit).toBeCloseTo(CRACKER.fuse, 1);
    expect(me.alive).toBe(false);
    expect(named(w, 'warn')).toBe(1);
  });
  test('whoever drives off when its fuse burns is out of reach, and whoever stays is not', () => {
    for (const a of [Math.PI / 2, -Math.PI / 2, Math.PI]) {
      const w = world([foe('cracker', 14.5, 7.5)], [[9.5, 7.5]], 9), it = w.tanks[0]!, go: Input = still();
      w.tanks[1]!.hull = a;
      // Somebody needs a quarter of a second to see it
      let since = 0;
      run(w, 8, () => { if (it.wind) since += TICK; if (since > 0.1) { go.mx = Math.cos(a); go.my = Math.sin(a); } }, [go]);
      expect(it.alive).toBe(false);
      expect(w.tanks[1]!.alive, `driving to ${a.toFixed(1)}`).toBe(true);
    }
  });
  test('shot, it takes its own people along, and another one sets off the next', () => {
    const w = world([foe('cracker', 14.5, 7.5), foe('crank', 15.6, 7.5), foe('cracker', 14.5, 8.8), foe('crank', 14.5, 14)], [[2.5, 1.5]], 9);
    for (const t of w.tanks) t.post = t.seat < 0;
    w.shells.push({ id: 900, owner: 100, x: 13, y: 7.5, vx: 5, vy: 0, left: 0, dart: false });
    run(w, 1);
    expect(w.tanks.slice(0, 4).map((t) => t.alive)).toEqual([false, false, false, true]);
    // All of them belong to whoever has shot
    expect(w.kills.map(([seat]) => seat)).toEqual([0, 0, 0]);
  });
  test('glows and ticks faster the closer it is', () => {
    const at = (x: number, flags = 0): number => { const t: TankFrame = [1, 0, x, 5, 0, 0, flags]; return burning({ tanks: [t, [100, -1, 2, 5, 0, 0, 0, 1, 1]] } as unknown as Frame, t); };
    const all = [12, 9, 7, 5, 3.5].map((x) => at(x));
    expect(all[0]).toBe(0);
    for (let i = 2; i < all.length; i++) { expect(all[i]!).toBeGreaterThan(all[i - 1]!); expect(tickOf(all[i]!)).toBeLessThan(tickOf(all[i - 1]!)); }
    expect(at(12, 4)).toBe(1);
    expect(at(3, 2)).toBe(0);
  });
});

describe('the mole', () => {
  // A wall with one gap between the two
  const WALL = ['10,0,1,7', '10,8,1,7'];
  test('closes the gap that people have to come through, before they are there', () => {
    const w = world([foe('mole', 15.5, 7.5)], [[2.5, 7.5]], 8, WALL);
    run(w, 6, () => safe(w));
    const first = w.events.find((e) => e[0] === 'mine')!;
    expect(far({ x: first[1], y: first[2] }, { x: 10.5, y: 7.5 })).toBeLessThan(1);
    expect(named(w, 'boom')).toBe(0);
  });
  test('its mines wait for people and let its own pass', () => {
    const w = world([foe('mole', 15.5, 7.5), foe('crank', 17.5, 7.5)], [[2.5, 1.5]], 20, WALL);
    let passed = false;
    run(w, 14, () => { safe(w); w.tanks[2]!.x = 2.5; if (w.tanks[1]!.x < 9) passed = true; });
    expect(w.tanks[1]!.alive).toBe(true);
    expect(passed).toBe(true);
  });
  test('comes up close, leaves one that ticks, and there is time to get away from it', () => {
    const w = world([foe('mole', 9.5, 7.5)], [[5.5, 7.5]], 20), it = w.tanks[0]!, go: Input = still();
    let laid = 0, near = 9;
    run(w, 7, () => {
      if (!laid && named(w, 'warn')) { laid = w.time; near = far(it, w.tanks[1]!); }
      if (laid && w.time > laid + 0.35) go.mx = -1;
    }, [go]);
    expect(laid).toBeGreaterThan(0);
    expect(near).toBeLessThan(MOLE.drop + 0.1);
    expect(w.tanks[1]!.alive).toBe(true);
    expect(MOLE.fuse).toBeLessThan(MINE.flash);
  });
});

describe('together', () => {
  test('grows with the missions and is not there at the beginning', () => {
    expect(witsFor(1).team).toBe(0);
    for (let n = 2; n <= 40; n++) expect(witsFor(n).team!).toBeGreaterThanOrEqual(witsFor(n - 1).team!);
    expect(witsFor(8).team!).toBeLessThan(0.5);
    expect(witsFor(35).team).toBe(1);
    expect(witsFor(20, 'easy').team!).toBeLessThan(witsFor(20).team! / 2);
  });
  test('they do not all go for the same one', () => {
    const marks = (mission: number): number => {
      const w = world([0, 1, 2, 3].map((i) => foe('trio', 16.5, 4.5 + i * 2)), [[6.5, 6.5], [6.5, 9]], mission);
      let both = 0, all = 0;
      run(w, 4, () => { safe(w); w.shells = []; const on = new Set(w.tanks.filter((t) => t.seat < 0).map((t) => t.mark)); all++; if (on.has(100) && on.has(101)) both++; });
      return both / all;
    };
    expect(marks(35)).toBeGreaterThan(0.7);
  });
  test('while one keeps somebody busy others come from another side', () => {
    const sides = (team: number): number => {
      let round = 0;
      for (let seed = 1; seed <= 6; seed++) {
        const w = world([foe('trio', 11.5, 7.5), ...[0, 1, 2, 3].map((i) => foe('trio', 19.5, 4.5 + i * 2))], [[2.5, 7.5]], 35, ['7,0,1,7', '7,8,1,4', '15,4,1,7']);
        w.rng = seed * 99; w.wits!.team = team; w.wits!.around = 0;
        const other = new Set<number>();
        run(w, 12, () => { safe(w); w.shells = []; for (const t of w.tanks) if (t.seat < 0 && t.x < 8 && t.y > 11.5) other.add(t.id); });
        round += other.size;
      }
      return round;
    };
    expect(sides(1)).toBeGreaterThan(sides(0) + 3);
  });
  test('one without shells goes out of sight, where there is somewhere to go', () => {
    const hidden = (team: number): number => {
      let out = 0, all = 0;
      for (let seed = 1; seed <= 8; seed++) {
        const w = world([foe('prism', 14.5, 6.5)], [[4.5, 6.5]], 30, ['9,2,1,2', '9,5,1,2', '9,8,1,2', '9,11,1,2']), it = w.tanks[0]!;
        w.rng = seed * 31; w.wits!.team = team;
        run(w, 8, () => { safe(w); w.shells = []; if (w.time > 1 && it.cool > 0.6) { all++; if (lineBetween(w.grid, it, w.tanks[1]!) !== 'nothing') out++; } });
      }
      return out / all;
    };
    expect(hidden(1)).toBeGreaterThan(hidden(0) + 0.1);
  });
  test('they come closer to one who steers a missile', () => {
    const close = (steers: boolean): number => {
      let sum = 0;
      for (let seed = 1; seed <= 6; seed++) {
        const w = world([foe('needle', 14.5, 7.5)], [[4.5, 7.5]], 35);
        w.rng = seed * 17;
        run(w, 3, () => { safe(w); w.shells = []; w.rockets = steers ? [{ id: 900, owner: 100, x: 2, y: 2, angle: 0, t: 3 }] : []; });
        sum += far(w.tanks[0]!, w.tanks[1]!);
      }
      return sum / 6;
    };
    expect(close(true)).toBeLessThan(close(false) - 1);
  });
});

test('both kinds are met by mission 12, one of them at first, and in packs later', () => {
  const count = (n: number, kind: KindId, players = 4): number => drawn(n, players)!.foes.filter((f) => f.kind === kind).length;
  for (const kind of ['mole', 'cracker'] as const) {
    const first = Array.from({ length: 40 }, (_, i) => i + 1).find((n) => count(n, kind, 1))!;
    expect(first).toBeLessThanOrEqual(12);
    expect(count(first, kind)).toBe(1);
    expect(LATE).toContain(kind);
  }
  expect(Math.max(...Array.from({ length: 20 }, (_, i) => count(21 + i, 'cracker')))).toBeGreaterThan(1);
  expect(Object.keys(KINDS).slice(-2)).toEqual(['mole', 'cracker']);
});
test('a world with both of them is plain JSON and goes on the same after a reload', () => {
  const make = (reload: boolean): string => {
    let w = world([foe('mole', 18.5, 7.5), foe('cracker', 18.5, 3.5), foe('trio', 18.5, 11.5)], [[2.5, 7.5]], 30, ['10,0,1,7', '10,8,1,7']);
    for (let i = 0; i < 500; i++) { if (reload && i % 100 === 50) w = JSON.parse(JSON.stringify(w)) as World; stepWorld(w, [still()]); w.events = []; }
    return JSON.stringify(w);
  };
  expect(make(true)).toBe(make(false));
});
