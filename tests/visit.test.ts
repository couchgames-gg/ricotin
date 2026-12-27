import { describe, expect, it } from 'vitest';
import { RUN, TICK } from '../core/content';
import { createRun, stepRun, type Run } from '../core/run';
import { MOST, newMatch, regroup, remember, resultOf, sweep } from '../app/visit';
import { problemsOfResult } from '../sdk/contract';

const people = (...ids: string[]) => ids.map((id) => ({ id: id.replace('!', ''), here: !id.endsWith('!') }));
/** Still choosing their figure on their phone */
const choosing = (id: string) => ({ id, here: true, choosing: true as const });
const tank = (r: Run, seat: number) => r.world.tanks.find((t) => t.seat === seat);
const playing = (players: number): Run => {
  const r = createRun(1, players);
  r.phase = 'play';
  return r;
};

describe('the group changes during a run', () => {
  it('gives a newcomer a tank with the next placement', () => {
    const r = playing(1), owners = ['a'];
    const change = regroup(r, owners, people('a', 'b'), new Set(['a']));
    expect(change.joined).toEqual(['b']);
    expect(owners).toEqual(['a', 'b']);
    expect(r.seats[1]!.active).toBe(true);
    expect(tank(r, 1)).toBeUndefined();
  });
  it('gives a newcomer the free seat, without what its last owner has earned', () => {
    const r = playing(2), owners = ['a', ''];
    r.seats[1]!.kills = 4;
    expect(regroup(r, owners, people('a', 'c'), new Set(['a'])).joined).toEqual(['c']);
    expect(owners).toEqual(['a', 'c']);
    expect(r.seats[1]!.kills).toBe(0);
  });
  it('never has more seats than there is room for', () => {
    const r = playing(MOST), owners = ['a', 'b', 'c', 'd'];
    regroup(r, owners, people('a', 'b', 'c', 'd', 'e'), new Set(owners));
    expect(r.seats).toHaveLength(MOST);
  });
  it('takes the tank of somebody who has left off the table and goes on', () => {
    const r = playing(2), owners = ['a', 'b'], lives = r.lives;
    expect(regroup(r, owners, people('a'), new Set(owners)).left).toEqual(['b']);
    expect(owners).toEqual(['a', '']);
    expect(tank(r, 1)!.alive).toBe(false);
    expect(r.lives).toBe(lives);
    expect(r.phase).toBe('play');
  });
  it('finds seats by the person, not by the order of the group', () => {
    const r = playing(2), owners = ['a', 'b'];
    expect(regroup(r, owners, people('b', 'a'), new Set(owners))).toEqual({ joined: [], left: [] });
    expect(owners).toEqual(['a', 'b']);
  });
  it.each([['leaves', people('b')], ['falls asleep', people('a!', 'b')]])('costs no life when the last one with a tank %s', (_, now) => {
    const r = playing(2), owners = ['a', 'b'];
    r.lives = 1;
    tank(r, 1)!.alive = false;
    regroup(r, owners, now, new Set(owners));
    stepRun(r);
    expect(r.phase).toBe('down');
    expect(r.lives).toBe(1);
    for (let t = 0; t <= RUN.end; t += TICK) stepRun(r);
    expect(r.phase).toBe('card');
  });
  it('costs nothing while nobody is there', () => {
    const r = playing(1), lives = r.lives;
    regroup(r, ['a'], people('a!'), new Set(['a']));
    expect(r.lives).toBe(lives);
    expect(tank(r, 0)!.alive).toBe(true);
  });
});

describe('somebody who is still choosing their figure', () => {
  it('has their seat, but their tank holds up nobody', () => {
    const r = playing(1), owners = ['a'];
    expect(regroup(r, owners, [...people('a'), choosing('b')], new Set(['a'])).joined).toEqual(['b']);
    expect(owners).toEqual(['a', 'b']);
  });
  it('costs no life when the last one who can press something leaves', () => {
    const r = playing(2), owners = ['a', 'b'];
    r.lives = 1;
    regroup(r, owners, [choosing('b')], new Set(['a']));
    stepRun(r);
    expect(r.phase).toBe('down');
    expect(r.lives).toBe(1);
  });
});

describe('the tank of somebody who is away', () => {
  const away = (seat: number) => seat === 0;
  it('waits while others play', () => {
    const r = playing(2);
    sweep(r, away);
    expect(tank(r, 1)!.alive).toBe(true);
  });
  it('leaves the desk once the others are gone, and that life counts', () => {
    const r = playing(2), lives = r.lives;
    tank(r, 0)!.alive = false;
    sweep(r, away);
    stepRun(r);
    expect(r.phase).toBe('down');
    expect(r.lives).toBe(lives - 1);
  });
  it('costs no life where nobody who is there had a tank', () => {
    const r = playing(1), lives = r.lives;
    r.seats.push({ ...r.seats[0]! });
    sweep(r, (seat) => seat === 1);
    stepRun(r);
    expect(r.lives).toBe(lives);
  });
});

describe('the result', () => {
  const ids = ['p1', 'p2'];
  it('counts every try at a desk as a round', () => {
    const r = playing(2);
    Object.assign(r, { phase: 'over', cleared: 7, lives: 0 });
    const result = resultOf(r, newMatch(), ids);
    // Three lives, and one more for five cleared desks
    expect(result).toMatchObject({ together: true, rounds: 11, points: { p1: 700, p2: 700 }, winners: [] });
    expect(problemsOfResult(result)).toEqual([]);
  });
  it('has everybody win a run that is won', () => {
    const r = playing(2);
    Object.assign(r, { phase: 'won', cleared: 100, lives: RUN.lives + 20 });
    const result = resultOf(r, newMatch(), ids);
    expect(result).toMatchObject({ rounds: 100, winners: ids, points: { p1: 10000 } });
    expect(problemsOfResult(result)).toEqual([]);
  });
  it('has another id for every match', () => expect(newMatch()).not.toBe(newMatch()));
});

it('keeps the runs of a few visits only, the newest first', () => {
  expect(remember(['b', 'a'], 'a')).toEqual({ visits: ['a', 'b'], drop: [] });
  expect(remember(['c', 'b', 'a'], 'd')).toEqual({ visits: ['d', 'c', 'b'], drop: ['a'] });
});
