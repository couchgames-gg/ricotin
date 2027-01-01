import { describe, expect, it, test, vi } from 'vitest';
import { COAT_OF, FINALE, RUN, TICK } from '../core/content';
import { endlessAt, honours, lapAt, wayAt } from '../core/finale';
import { takeFrame } from '../core/frame';
import { COLS, ROWS } from '../core/map';
import { after, createRun, isOver, stepRun, type Run, type RunOptions } from '../core/run';
import { destroy } from '../core/world';
import { dressUp, award, choose, coatsOf } from '../app/coats';
import { fresh, restore } from '../app/setup-model';
import { of } from '../app/texts';
import { reached, resultOf } from '../app/visit';

const until = (r: Run, done: () => boolean, seconds = 30): void => {
  for (let i = 0; i < seconds / TICK && !done(); i++) { stepRun(r); r.events = []; }
  expect(done()).toBe(true);
};
/** The last mission is won by seat by: everything else is gone */
function won(players = 3, options: RunOptions = {}): Run {
  const r = createRun(4, players, 100, RUN.fixed, ['sherman', 'tiger', 'kv1', 'panther'], options);
  until(r, () => r.phase === 'play');
  for (const t of r.world.tanks) if (t.seat < 0) t.alive = false;
  stepRun(r);
  until(r, () => r.phase === 'finale');
  return r;
}

describe('the end of the campaign', () => {
  it('comes after the last drawn mission, with the tanks of everybody as they were built', () => {
    const r = createRun(4, 2, 100, RUN.fixed, ['sherman', 'tiger']);
    until(r, () => r.phase === 'play');
    Object.assign(r.world.tanks.find((t) => t.seat === 1)!.build!, { magazine: 9 });
    for (const t of r.world.tanks) if (t.seat !== 1) t.alive = false;
    stepRun(r);
    until(r, () => r.phase === 'finale');
    expect(isOver(r)).toBe(false);
    // Whoever did not see the end of the last mission is there all the same
    expect(r.world.tanks.map((t) => [t.seat, t.alive])).toEqual([[0, true], [1, true]]);
    expect(r.world.tanks[1]!.build!.magazine).toBe(9);
    expect(reached(r)).toBe(true);
  });
  it('the lap stays on the table, nobody jumps or drives through anybody, and all end beside each other', () => {
    const r = won(4);
    let was = r.world.tanks.map((t) => ({ x: t.x, y: t.y })), shots = 0;
    for (let i = 0; i < (FINALE.show + 3) / TICK; i++) {
      stepRun(r);
      shots += takeFrame(r).events.filter(([name]) => name === 'shot').length;
      r.events = [];
      r.world.tanks.forEach((t, n) => {
        expect(Math.hypot(t.x - was[n]!.x, t.y - was[n]!.y)).toBeLessThan(FINALE.speed * TICK * 1.3);
        expect(t.x).toBeGreaterThan(0.5); expect(t.x).toBeLessThan(COLS - 0.5);
        expect(t.y).toBeGreaterThan(0.5); expect(t.y).toBeLessThan(ROWS - 0.5);
        for (const o of r.world.tanks) if (o !== t) expect(Math.hypot(t.x - o.x, t.y - o.y)).toBeGreaterThan(1.2);
      });
      was = r.world.tanks.map((t) => ({ x: t.x, y: t.y }));
    }
    expect(shots).toBe(4 * FINALE.salute.length);
    expect(new Set(was.map((t) => t.y.toFixed(3))).size).toBe(1);
  });
  it.each([0, 3, 14, 18, 24, 30])('knows how far along the lap a place is: %i tiles', (way) => { const { x, y } = lapAt(way); expect(wayAt(x, y)).toBeCloseTo(way); });
  it('shows the medals by itself, and sooner when somebody asks', () => {
    const r = won();
    expect(takeFrame(r).honours).toBeUndefined();
    until(r, () => r.t > FINALE.skip);
    expect(after(r, 'skip')).toBe(true);
    expect(takeFrame(r).honours).toHaveLength(3);
    expect(after(r, 'skip')).toBe(false);
    const other = won();
    until(other, () => !!takeFrame(other).honours, FINALE.show + 1);
  });
  it('goes on without an end, or was that', () => {
    const r = won(), builds = JSON.stringify(r.builds);
    expect(after(r, 'endless')).toBe(true);
    expect([r.phase, r.mission]).toEqual(['card', RUN.fixed + 1]);
    expect(JSON.stringify(r.builds)).toBe(builds);
    expect(after(r, 'enough')).toBe(false);
    const other = won();
    after(other, 'enough');
    expect([other.phase, isOver(other), resultOf(other, 'm', ['a']).winners]).toEqual(['won', true, ['a']]);
  });
  it('is the same after it has been kept and read again', () => {
    const r = won(), copy = JSON.parse(JSON.stringify(r)) as Run;
    for (let i = 0; i < 300; i++) { stepRun(r); stepRun(copy); }
    expect(JSON.parse(JSON.stringify(copy))).toEqual(JSON.parse(JSON.stringify(r)));
  });
});

describe('the medals', () => {
  it('count what everybody has done', () => {
    const r = createRun(4, 2, 100, 12);
    until(r, () => r.phase === 'play');
    const w = r.world, [me, mate] = [0, 1].map((seat) => w.tanks.find((t) => t.seat === seat)!), foes = w.tanks.filter((t) => t.seat < 0 && t.alive);
    // Nobody shoots back, and the first is far away
    for (const f of foes) f.cool = 1e6;
    const far = Math.round(Math.hypot(foes[0]!.x - me!.x, foes[0]!.y - me!.y) * 10) / 10;
    destroy(w, foes[0]!, me!.id);
    stepRun(r);
    destroy(w, mate!, foes[1]!.id);
    stepRun(r);
    expect(Math.abs(r.deeds![0]!.far - far)).toBeLessThan(0.2);
    expect(r.deeds![1]!.lost).toBe(1);
    for (const f of foes) f.alive = false;
    stepRun(r);
    expect(r.phase).toBe('clear');
    expect(r.deeds![0]!.saved).toBe(1);
  });
  it('go to who was best alone, and to nobody for what all have done alike', () => {
    const r = won(3);
    r.seats.forEach((s, i) => { s.kills = [30, 30, 12][i]!; });
    r.deeds = [{ far: 9, saved: 0, blasts: 2, lost: 4 }, { far: 14, saved: 0, blasts: 2, lost: 4 }, { far: 3, saved: 0, blasts: 2, lost: 1 }];
    expect(honours(r).map((h) => h.medals)).toEqual([['kills'], ['kills', 'far'], ['steady']]);
  });
  it('there are none to win for somebody alone', () => expect(honours(won(1))[0]!.medals).toEqual([]));
});

describe('the finish', () => {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } });
  it('is earned by the tanks that were there, and worn from then on', () => {
    const r = won(2, { difficulty: 'medium' });
    after(r, 'skip'); r.t = FINALE.show;
    award(takeFrame(r), [0]);
    expect([coatsOf('sherman'), coatsOf('tiger')]).toEqual([[COAT_OF.medium], []]);
    const s = { ...fresh(), tanks: ['sherman' as const, 'sherman' as const, 'tiger' as const] };
    expect(dressUp(s, 'campaign', [0, 2])).toBe(true);
    expect(s.coats).toEqual(['gold']);
    // Another tank has not earned it
    s.tanks[0] = 'tiger';
    dressUp(s, 'campaign', [0]);
    expect(s.coats![0]).toBeNull();
    s.tanks[0] = 'sherman';
    choose(s, 0, 'sherman', null);
    dressUp(s, 'campaign', [0]);
    expect(s.coats![0]).toBeNull();
  });
  it('comes through the setup only as what the game knows', () => expect(restore({ coats: ['gold', 'pink', 3] }).coats).toEqual(['gold', null, null]));
});

test('a mission says how many there are, and what comes after them never does', () => {
  const [de, en] = [of('de'), of('en')];
  expect([de.missionAt(12), en.missionAt(12)]).toEqual(['Mission 12 von 40', 'Mission 12 of 40']);
  expect([de.missionAt(43), en.missionAt(43)]).toEqual(['Endlos 3', 'Endless 3']);
  for (const t of [de, en]) for (const say of [t.missionAt, t.resume, t.best, t.gone, t.keptAt, t.overAt]) expect(say(41)).not.toMatch(/41/);
  expect([endlessAt(40), endlessAt(41)]).toEqual([0, 1]);
});
