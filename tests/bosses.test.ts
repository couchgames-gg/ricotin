/** What a boss has beside its gun: phases, rockets from above, side guns, a guided missile, thrown mines */
import { expect, test } from 'vitest';
import { BOSSES, GRENADE, LYING, MINE, PHASES, SKY, TICK, type KindId } from '../core/content';
import { phaseOf } from '../core/bosses';
import { COLS, EMPTY, ROWS } from '../core/map';
import { takeFrame } from '../core/frame';
import { createRun, stepRun, type Run } from '../core/run';
import { createWorld, still, stepWorld, type Event, type Tank, type World } from '../core/world';

const spots = [{ x: 3.5, y: 7.5 }, { x: 3.5, y: 2.5 }, { x: 3.5, y: 12.5 }, { x: 8.5, y: 1.5 }];
/** An open field with a boss on the right. People cannot be hurt. */
function field(kind: KindId, players = 1, hits?: number, more: { kind: KindId; x: number; y: number }[] = []): World {
  const w = createWorld({ grid: new Array<number>(COLS * ROWS).fill(EMPTY), start: spots[0]!, starts: spots, foes: [{ kind, x: 16.5, y: 7.5 }, ...more] }, spots.slice(0, players).map((_, i) => i), [], 7);
  for (const t of w.tanks) if (t.seat >= 0) t.guard = 1e9;
  if (hits) w.tanks[0]!.hits = hits;
  return w;
}
function go(w: World, seconds: number, each?: (events: readonly Event[]) => void): Event[] {
  const all: Event[] = [];
  for (let i = 0; i < seconds / TICK; i++) { w.events = []; stepWorld(w, spots.map(still)); all.push(...w.events); each?.(w.events); }
  return all;
}
const boss = (w: World): Tank => w.tanks[0]!;

test('a boss has three phases by the hits it has taken, with any number of people', () => {
  for (const players of [1, 2, 4]) for (const kind of ['giant', 'twin', 'fort', 'general'] as const) {
    const t = boss(field(kind, players)), full = t.hits!, seen: number[] = [];
    for (; t.hits! > 0; t.hits!--) seen.push(phaseOf(t));
    expect([seen[0], seen[full - 1]], `${kind} with ${players}`).toEqual([0, 2]);
    expect([...seen].sort()).toEqual(seen);
  }
  // One of a run that was saved before
  const old = boss(field('general'));
  delete old.full;
  expect(phaseOf(old)).toBe(0);
});
test('with every phase more comes, and quicker', () => {
  for (const [kind, phases] of Object.entries(PHASES)) for (const [i, p] of phases.entries()) if (i) {
    expect(p!.every, kind).toBeLessThan(phases[i - 1]?.every ?? Infinity);
    expect(p!.side ?? 0, kind).toBeGreaterThanOrEqual(phases[i - 1]?.side ?? 0);
  }
});
test('rockets come down on everybody, behind cover as well, and whoever drives on is out of the ring', () => {
  const w = field('giant', 4), rings = new Map<number, { x: number; y: number; of: number }>();
  go(w, 12, () => { for (const o of w.lobs ?? []) rings.set(o.id, o); });
  expect(rings.size).toBeGreaterThanOrEqual(4);
  for (const s of spots) expect([...rings.values()].some((o) => Math.hypot(o.x - s.x, o.y - s.y) < 0.1)).toBe(true);
  for (const o of rings.values()) { expect(o.of).toBeGreaterThanOrEqual(SKY.time - 1e-9); expect(o.of).toBeLessThanOrEqual(GRENADE.longest); }
});
test('they do not come down on its own people', () => {
  const w = field('fort', 1, 1, [{ kind: 'tack', x: 4.3, y: 7.5 }]);
  go(w, 9);
  expect(w.tanks[1]!.alive).toBe(true);
});
test('side guns fire at others than the main gun, the more the further the fight is', () => {
  const salvo = (hits: number): number => {
    const w = field('giant', 4, hits);
    let most = 0;
    go(w, 12, (events) => { most = Math.max(most, events.filter((e) => e[0] === 'shot').length); });
    return most;
  };
  expect(salvo(9)).toBe(2);
  expect(salvo(1)).toBeGreaterThanOrEqual(3);
});
test('the giant fires out of its flanks at whoever gets beside it', () => {
  const w = field('giant', 1, 2), t = boss(w), me = w.tanks[1]!;
  let broad = 0;
  go(w, 14, (events) => { Object.assign(me, { x: t.x + Math.cos(t.hull + Math.PI / 2) * 4, y: Math.max(1, Math.min(14, t.y + Math.sin(t.hull + Math.PI / 2) * 4)) }); if (events.filter((e) => e[0] === 'shot').length >= BOSSES.giant.broad * 2) broad++; });
  expect(broad).toBeGreaterThan(0);
});
test('of the twins only one drives people out from above, and one that is alone does both', () => {
  const w = field('twin', 1, undefined, [{ kind: 'twin', x: 18.5, y: 3.5 }]), owners = new Set<number>();
  go(w, 10, () => { for (const o of w.lobs ?? []) owners.add(o.owner); });
  expect([...owners]).toEqual([w.tanks[1]!.id]);
  w.tanks[1]!.down = 30;
  go(w, 9, () => { for (const o of w.lobs ?? []) owners.add(o.owner); });
  expect(owners.size).toBe(2);
});
test('the fortress turns while it fires to all sides, and its row creeps along', () => {
  const w = field('fort', 1, 1), stars: number[] = [];
  let most = 0;
  go(w, 20, (events) => {
    const shots = events.filter((e) => e[0] === 'shot');
    if (shots.length >= BOSSES.fort.star) stars.push(Math.atan2(shots[0]![2] - boss(w).y, shots[0]![1] - boss(w).x));
    most = Math.max(most, w.lobs?.length ?? 0);
  });
  expect(stars.length).toBeGreaterThanOrEqual(BOSSES.fort.salvos[2]!);
  expect(new Set(stars.map((a) => a.toFixed(1))).size).toBeGreaterThan(2);
  expect(most).toBeGreaterThanOrEqual(4);
});
test('the general throws mines and, at the end, guides a missile that can be shot down', () => {
  const w = field('general', 1, 1);
  let flew = 0, thrown = false;
  const events = go(w, 30, () => {
    thrown ||= !!w.lobs?.some((o) => o.mine && o.reach === LYING.near);
    const r = w.rockets?.[0];
    // A shell in its way
    if (r && ++flew === 20) w.shells.push({ id: w.nextId++, owner: 100, x: r.x, y: r.y, vx: 0.01, vy: 0, left: 0, dart: false, born: w.time });
  });
  expect(thrown).toBe(true);
  expect(events.some((e) => e[0] === 'mine')).toBe(true);
  expect(flew).toBeGreaterThanOrEqual(20);
  expect(events.some((e) => e[0] === 'puff')).toBe(true);
  expect(w.mines.every((m) => m.t <= MINE.fuse)).toBe(true);
});
test('a fight that was saved in the middle goes on the same way, and everybody online sees the rings', () => {
  const r: Run = createRun(5, 2, 40, 40);
  while (r.phase !== 'play') stepRun(r);
  const fight = (run: Run): void => { for (let i = 0; i < 12 / TICK; i++) { run.events = []; for (const t of run.world.tanks) if (t.seat >= 0) t.guard = 9; stepRun(run); } };
  fight(r);
  const copy = JSON.parse(JSON.stringify(r)) as Run;
  fight(r); fight(copy);
  expect(JSON.stringify(copy)).toBe(JSON.stringify(r));
  for (let i = 0; i < 1200 && !r.world.lobs?.length; i++) { for (const t of r.world.tanks) if (t.seat >= 0) t.guard = 9; stepRun(r); }
  expect(r.world.lobs!.length).toBeGreaterThan(0);
  expect(takeFrame(r).lobs).toHaveLength(r.world.lobs!.length);
});
