/** What campaign enemies know and can do (WITS): sight, shell notice delay and dodge roll, wall shots, last-seen pursuit and scaling */
import { expect, test } from 'vitest';
import { CREWED, DIFFICULTIES, SEARCH, TANKS, TICK, WITS, witsFor, type KindId, type Wits } from '../core/content';
import type { Foe, Level } from '../core/levels';
import { BOOK, COLS, EMPTY, INK, ROWS, SUGAR } from '../core/map';
import { createRun, stepRun, type Run } from '../core/run';
import { createWorld, still, stepWorld, type Tank, type World } from '../core/world';
import { Room } from '../net/room';

const grid = (fill?: (g: number[]) => void): number[] => {
  const g = new Array<number>(COLS * ROWS).fill(EMPTY);
  fill?.(g);
  return g;
};
const level = (foes: Foe[], start = { x: 3.5, y: 7.5 }, fill?: (g: number[]) => void): Level => ({
  grid: grid(fill), start, starts: [start, { x: start.x, y: start.y + 1 }, { x: start.x, y: start.y - 1 }, { x: start.x + 1, y: start.y }], foes,
});
const world = (l: Level, wits?: Wits, seed = 7): World => {
  const w = createWorld(l, [0], [], seed, [TANKS.sherman]);
  if (wits) w.wits = { ...wits };
  return w;
};
const me = (w: World): Tank => w.tanks.find((t) => t.seat === 0)!;
const foe = (w: World): Tank => w.tanks.find((t) => t.seat < 0)!;
const step = (w: World, seconds: number): string[] => {
  const events: string[] = [];
  for (let i = 0; i < Math.round(seconds / TICK); i++) {
    stepWorld(w, [still()]);
    events.push(...w.events.map((e) => e[0]));
    w.events = [];
  }
  return events;
};
const shotsOf = (events: string[]): number => events.filter((e) => e === 'shot' || e === 'dart').length;

test('does not shoot at somebody behind a wall or cubes, aims at last seen, and shoots when they come out', () => {
  // Wall column at x=10, leaving top/bottom open so a bank shot off the border would work without WITS
  const l = level([{ kind: 'tack', x: 14.5, y: 7.5 }], { x: 6.5, y: 7.5 }, (g) => {
    for (let r = 4; r <= 10; r++) g[r * COLS + 10] = BOOK;
  });
  const w = world(l, witsFor(1));
  expect(shotsOf(step(w, 6))).toBe(0);
  // Cubes block sight too
  for (let r = 4; r <= 10; r++) w.grid[r * COLS + 10] = SUGAR;
  expect(shotsOf(step(w, 4))).toBe(0);
  // Ink does not block sight
  for (let r = 4; r <= 10; r++) w.grid[r * COLS + 10] = INK;
  me(w).guard = 1e9;
  expect(shotsOf(step(w, 5))).toBeGreaterThan(0);
  expect(foe(w).seen).toBeDefined();
  // Step behind a wall again: stops shooting and aims at where it saw the player last
  for (let r = 4; r <= 10; r++) w.grid[r * COLS + 10] = BOOK;
  const lastSeen = { ...foe(w).seen! };
  me(w).y = 2.5;
  me(w).x = 10.5;
  // Wait long enough for look() to refresh while line is still blocked
  for (let r = 0; r <= 10; r++) w.grid[r * COLS + 10] = BOOK;
  me(w).x = 6.5;
  me(w).y = 2.5;
  expect(shotsOf(step(w, 4))).toBe(0);
  const expected = Math.atan2(lastSeen.y - foe(w).y, lastSeen.x - foe(w).x);
  expect(Math.abs(foe(w).aim - expected)).toBeLessThan(0.05);
  // Come out into the open below the wall: shoots again
  me(w).x = 14.5;
  me(w).y = 12.5;
  expect(shotsOf(step(w, 5))).toBeGreaterThan(0);
});

test('shots off walls belong to the kind: tack never, trio off one wall, prism off two', () => {
  // Wall blocks direct line; top border gives a clean one-wall bank shot
  const setup = (kind: KindId, mission: number): World => {
    const l = level([{ kind, x: 14.5, y: 5.5 }], { x: 6.5, y: 5.5 }, (g) => {
      for (let r = 3; r <= 12; r++) g[r * COLS + 10] = BOOK;
    });
    const w = world(l, witsFor(mission));
    me(w).guard = 1e9;
    foe(w).seen = { x: 6.5, y: 5.5, at: 5 };
    return w;
  };
  // Never at somebody it has not seen, as long as it stays where it is
  const unseen = setup('trio', 11);
  unseen.wits = { ...unseen.wits!, out: 60, search: 60 };
  delete foe(unseen).seen;
  expect(shotsOf(step(unseen, 6))).toBe(0);
  expect(shotsOf(step(setup('prism', 1), 6))).toBeGreaterThan(0);
  expect(shotsOf(step(setup('trio', 1), 6))).toBeGreaterThan(0);
  expect(shotsOf(step(setup('trio', 11), 6))).toBeGreaterThan(0);
  expect(shotsOf(step(setup('tack', 1), 6))).toBe(0);
  expect(shotsOf(step(setup('tack', 21), 6))).toBe(0);
  expect(shotsOf(step(setup('tack', 100), 6))).toBe(0);
});

test('does not move for a shell behind a wall', () => {
  // Vertical wall at x=10 separates shell on the left from hornet on the right
  const l = level([{ kind: 'hornet', x: 13.5, y: 7.5 }], { x: 2.5, y: 2.5 }, (g) => {
    for (let r = 0; r < ROWS; r++) g[r * COLS + 10] = BOOK;
  });
  const w = world(l, { from: 4, sight: true, react: 0, dodge: 1, speed: 1, turret: 1 });
  const t = foe(w);
  t.cool = 1e9;
  // Let it settle in waiting state (has never seen player, < 12 s)
  step(w, 0.5);
  const startX = t.x, startY = t.y;
  // Shell heading right towards the hornet, but behind the wall
  w.shells.push({ id: 500, owner: 100, x: 4.5, y: 7.5, vx: 5, vy: 0, left: 0, dart: false, born: w.time });
  step(w, 0.9);
  expect(t.saw).toBeUndefined();
  expect(Math.hypot(t.x - startX, t.y - startY)).toBeLessThan(0.05);
});

test('notices a shell after react counted from entering sight, with easy slow on top', () => {
  const measure = (slow?: number): number => {
    const w = world(level([{ kind: 'hornet', x: 15.5, y: 7.5 }], { x: 2.5, y: 2.5 }, (g) => {
      for (let r = 0; r < ROWS; r++) g[r * COLS + 4] = BOOK;
      g[7 * COLS + 10] = BOOK;
    }), { from: 4, sight: true, react: 0.6, dodge: 1, speed: 1, turret: 1 });
    if (slow) w.slow = slow;
    const h = foe(w);
    h.cool = 1e9;
    h.mineIn = 1e9;
    step(w, 0.4);
    const sx = h.x, sy = h.y;
    // Fired behind the block at x=10, moving east at 4 tiles/s (hits within 1 s once it passes x=11.5)
    w.shells.push({ id: 700, owner: 100, x: 7.5, y: 7.5, vx: 4, vy: 0, left: 0, dart: false, born: w.time });
    // Flies behind block for 0.5 s without being seen (reaches x=9.5, still behind x=10)
    step(w, 0.5);
    expect(h.saw).toBeUndefined();
    expect(Math.hypot(h.x - sx, h.y - sy)).toBeLessThan(0.05);
    // Block is gone: shell enters sight at x=9.5, moving at 4 tiles/s toward h at 15.5
    const enteredAt = w.time;
    w.grid[7 * COLS + 10] = EMPTY;
    let movedAt = -1;
    for (let i = 0; i < Math.round(2.0 / TICK); i++) {
      stepWorld(w, [still()]);
      if (movedAt < 0 && Math.hypot(h.x - sx, h.y - sy) > 0.05) { movedAt = w.time; break; }
    }
    expect(h.saw?.['700']).toBeCloseTo(enteredAt + TICK + 0.6 + (slow ?? 0), 2);
    return movedAt - enteredAt;
  };
  const mediumDelay = measure();
  expect(mediumDelay).toBeGreaterThanOrEqual(0.6);
  expect(mediumDelay).toBeLessThan(0.75);
  const easyDelay = measure(DIFFICULTIES.easy.react);
  expect(easyDelay).toBeGreaterThanOrEqual(0.6 + DIFFICULTIES.easy.react);
  expect(easyDelay).toBeLessThan(0.75 + DIFFICULTIES.easy.react);
});

test('the dodge dice roll is kept per shell and enemy, and respects kind dodge share', () => {
  // Partial dodge chance: crank (0.4) * wits.dodge (0.5) = 0.2
  const l = level([{ kind: 'crank', x: 15.5, y: 7.5 }], { x: 2.5, y: 2.5 }, (g) => {
    for (let r = 0; r < ROWS; r++) g[r * COLS + 5] = BOOK;
  });
  let ignored = 0, dodged = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const w = world(l, { from: 4, sight: true, react: 0, dodge: 0.5, speed: 1, turret: 1 }, seed);
    const t = foe(w);
    t.cool = 1e9;
    step(w, 0.3);
    const sx = t.x, sy = t.y;
    w.shells.push({ id: 900, owner: 100, x: 10.5, y: 7.5, vx: 3, vy: 0, left: 0, dart: false, born: w.time });
    stepWorld(w, [still()]);
    const roll = t.saw?.['900'];
    expect(roll).toBeDefined();
    // Over the next second, the roll stays identical and an ignored shell never causes movement
    for (let i = 0; i < 45; i++) {
      stepWorld(w, [still()]);
      if (w.shells.length) expect(t.saw?.['900']).toBe(roll);
    }
    if (roll === -1) {
      ignored++;
      expect(Math.hypot(t.x - sx, t.y - sy)).toBeLessThan(0.05);
    } else {
      dodged++;
    }
  }
  expect(ignored).toBeGreaterThan(25);
  expect(dodged).toBeGreaterThan(2);
  expect(dodged).toBeLessThan(30);
});

test('drives to the last seen place, waits there, and goes looking after 12 seconds', () => {
  // Wall at x=10 with a gap at rows 2..3; player starts visible in the corridor at (14.5, 2.5), enemy at (14.5, 11.5)
  const l = level([{ kind: 'hornet', x: 14.5, y: 11.5 }], { x: 14.5, y: 2.5 }, (g) => {
    for (let r = 4; r < ROWS; r++) g[r * COLS + 10] = BOOK;
  });
  const w = world(l, { from: 4, sight: true, react: 0.6, dodge: 0.25, speed: 1, turret: 1 });
  const t = foe(w), p = me(w);
  t.cool = 1e9;
  t.mineIn = 1e9;
  // Enemy sees player at (14.5, 2.5)
  step(w, 0.2);
  expect(t.seen).toMatchObject({ x: 14.5, y: 2.5 });
  // Player vanishes behind the wall to (5.5, 11.5)
  p.x = 5.5;
  p.y = 11.5;
  // Enemy drives up to the last seen spot (14.5, 2.5) and waits there
  step(w, 7);
  expect(Math.hypot(t.x - 14.5, t.y - 2.5)).toBeLessThan(1.4);
  const waitX = t.x, waitY = t.y;
  // Still before 12 s without seeing anybody: stays waiting
  step(w, 3);
  expect(Math.hypot(t.x - waitX, t.y - waitY)).toBeLessThan(0.2);
  // Crosses 12 s since last seen: goes looking around the wall toward (5.5, 11.5)
  step(w, SEARCH - 9 + 6);
  expect(t.x).toBeLessThan(10);
});

test('scales non-boss speed and turret, while bosses keep their own numbers and rules except dodging', () => {
  const measureTurret = (kind: KindId, wits: Wits): number => {
    const l = level([{ kind, x: 14.5, y: 7.5 }], { x: 14.5, y: 2.5 });
    const w = world(l, wits);
    const t = foe(w);
    t.cool = 1e9;
    t.horn = 0;
    t.aim = 0;
    step(w, 0.5);
    return Math.abs(t.horn);
  };
  const slowWits: Wits = { from: 1, sight: true, react: null, dodge: 0, speed: 0.5, turret: 0.5 };
  const fullWits: Wits = { from: 41, sight: false, react: 0, dodge: 1, speed: 1, turret: 1 };
  // Non-boss tack turns half as fast with turret 0.5
  expect(measureTurret('tack', slowWits)).toBeCloseTo(measureTurret('tack', fullWits) * 0.5, 1);
  // Boss twin keeps its own turret speed
  expect(measureTurret('twin', slowWits)).toBeCloseTo(measureTurret('twin', fullWits), 2);
  // Non-boss crank drives slower with speed 0.5
  const measureDrive = (kind: KindId, wits: Wits): number => {
    const l = level([{ kind, x: 18.5, y: 7.5 }], { x: 2.5, y: 7.5 });
    const w = world(l, wits);
    const t = foe(w);
    t.cool = 1e9;
    t.hull = Math.PI;
    const x0 = t.x;
    step(w, 2);
    return x0 - t.x;
  };
  expect(measureDrive('crank', slowWits)).toBeLessThan(measureDrive('crank', fullWits) * 0.7);
  // Boss twin keeps its own speed, shoots off walls even in mission 1, and its dodging follows WITS
  expect(measureDrive('twin', slowWits)).toBeCloseTo(measureDrive('twin', fullWits), 1);
  const bossBank = world(level([{ kind: 'twin', x: 14.5, y: 5.5 }], { x: 6.5, y: 5.5 }, (g) => {
    for (let r = 3; r <= 12; r++) g[r * COLS + 10] = BOOK;
  }), slowWits);
  me(bossBank).guard = 1e9;
  expect(shotsOf(step(bossBank, 6))).toBeGreaterThan(0);
  const bossDodge = world(level([{ kind: 'twin', x: 14.5, y: 7.5 }], { x: 2.5, y: 2.5 }, (g) => {
    for (let r = 0; r < ROWS; r++) g[r * COLS + 5] = BOOK;
  }), slowWits);
  foe(bossDodge).cool = 1e9;
  bossDodge.shells.push({ id: 800, owner: 100, x: 10.5, y: 7.5, vx: 4, vy: 0, left: 0, dart: false, born: 0 });
  step(bossDodge, 0.5);
  expect(foe(bossDodge).saw).toBeUndefined();
  // With dodge enabled in WITS, the boss tracks shells by sight
  const bossSees = world(level([{ kind: 'twin', x: 14.5, y: 7.5 }], { x: 2.5, y: 2.5 }, (g) => {
    for (let r = 0; r < ROWS; r++) g[r * COLS + 5] = BOOK;
  }), { from: 4, sight: true, react: 0.6, dodge: 1, speed: 0.5, turret: 0.5 });
  foe(bossSees).cool = 1e9;
  bossSees.shells.push({ id: 801, owner: 100, x: 10.5, y: 7.5, vx: 4, vy: 0, left: 0, dart: false, born: 0 });
  step(bossSees, 0.1);
  expect(foe(bossSees).saw?.['801']).toBeDefined();
});

test('every mission is harder than the one before, on hard far ahead and on easy far behind', () => {
  for (const difficulty of ['easy', 'medium', 'hardcore'] as const)
    for (let n = 2; n <= 60; n++) {
      const was = witsFor(n - 1, difficulty), now = witsFor(n, difficulty), at = `mission ${n}, ${difficulty}`;
      expect(now.react!, at).toBeLessThan(was.react!);
      expect(now.search!, at).toBeLessThan(was.search!);
      for (const key of ['speed', 'turret', 'fire'] as const) expect(now[key]!, `${at}: ${key}`).toBeGreaterThan(was[key]!);
    }
  expect(witsFor(1)).toMatchObject(WITS.find((row) => row.from === 1)!);
  expect(witsFor(11, 'hardcore')).toEqual({ ...witsFor(11 + DIFFICULTIES.hardcore.ahead), boss: witsFor(1, 'hardcore').boss });
  expect(witsFor(20, 'easy')).toEqual({ ...witsFor(20 + DIFFICULTIES.easy.ahead), boss: DIFFICULTIES.easy.boss * CREWED[20]![0] });
  // Four together are better than one, though not in the first mission
  expect(witsFor(1, 'medium', 4)).toEqual({ ...witsFor(1), boss: witsFor(1, 'medium', 4).boss });
  expect(witsFor(1, 'easy').boss!).toBeLessThan(witsFor(1).boss!);
  expect(witsFor(1, 'hardcore').boss!).toBeGreaterThan(witsFor(1).boss!);
  expect(witsFor(20, 'medium', 4).react!).toBeLessThan(witsFor(20).react!);
  expect(createRun(1, 1, 40, 1, undefined, { difficulty: 'hardcore' }).world.wits).toEqual(witsFor(1, 'hardcore'));
});

test('a world without a row plays identically to before and survives JSON reload and online room save/load', () => {
  const play = (reload: boolean): string => {
    const l = level([{ kind: 'crank', x: 14.5, y: 7.5 }, { kind: 'trio', x: 16.5, y: 4.5 }], { x: 4.5, y: 7.5 }, (g) => {
      for (let r = 4; r <= 10; r++) g[r * COLS + 9] = BOOK;
    });
    let w = createWorld(l, [0], [], 11, [TANKS.sherman]);
    expect(w.wits).toBeUndefined();
    for (let i = 0; i < 300; i++) {
      if (reload && i === 150) w = JSON.parse(JSON.stringify(w)) as World;
      stepWorld(w, [still()]);
      w.events = [];
    }
    expect(w.tanks[0]!.seen).toBeUndefined();
    expect(w.tanks[0]!.saw).toBeUndefined();
    return JSON.stringify(w);
  };
  expect(play(true)).toBe(play(false));

  // Campaign run with WITS is plain JSON and survives Room.save() / Room.load()
  let r = createRun(5, 1, 40, 5);
  while (r.phase !== 'play') stepRun(r);
  expect(r.world.wits).toEqual(witsFor(5));
  for (let i = 0; i < 180; i++) { stepRun(r); r.events = []; }
  const roundtrip = JSON.parse(JSON.stringify(r)) as Run;
  for (let i = 0; i < 120; i++) { stepRun(r); stepRun(roundtrip); r.events = []; roundtrip.events = []; }
  expect(JSON.stringify(roundtrip)).toBe(JSON.stringify(r));

  // Room serialization check
  const room = new Room({ send: () => {}, close: () => {}, host: () => {} } as never, { seed: () => 5 });
  room.game = { mode: 'campaign', run: r };
  const bytes = room.save();
  const copy = new Room({ send: () => {}, close: () => {}, host: () => {} } as never, { seed: () => 5 });
  copy.load(bytes);
  expect(copy.game?.mode === 'campaign' && copy.game.run.world.wits).toEqual(witsFor(5));
});
