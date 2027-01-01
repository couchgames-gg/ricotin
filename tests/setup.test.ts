import { describe, expect, it } from 'vitest';
import { TANKS } from '../core/content';
import { UPGRADES } from '../core/content';
import { botsOf, follow, fresh, problem, restore, toBattle, toRun } from '../app/setup-model';
import { valuesOf } from '../app/values';

describe('setting up', () => {
  it('is a sensible game without choosing anything', () => {
    const run = toRun(1, 1, fresh());
    expect(run.difficulty).toBe('medium');
    const b = toBattle(1, 1, fresh(), () => 0);
    expect(b.seats.map((s) => [s.crew.bot, s.crew.team, s.level])).toEqual([[false, 'germany', 'normal'], [true, 'usa', 'normal']]);
    expect(b.need).toBe(3);
  });
  it('gives several people bots until both sides are even', () => {
    expect(botsOf(fresh(), 2)).toEqual([]);
    expect(botsOf(fresh(), 3).map((b) => b.team)).toEqual(['usa']);
  });
  it('says why a battle cannot start', () => {
    expect(problem(fresh(), 1)).toBeNull();
    expect(problem({ ...fresh(), bots: [] }, 1)).toBe('seats');
    expect(problem({ ...fresh(), teams: ['usa', 'usa'], bots: [] }, 2)).toBe('teams');
  });
  it('keeps nothing that the game does not know', () => {
    const s = restore({ difficulty: 'godlike', wins: 99, map: 500, bots: [{ tank: 'ufo', team: 'x', level: 3 }], tanks: ['ufo'] });
    expect(s).toMatchObject({ difficulty: 'medium', wins: 3, map: -1, bots: [{ tank: 'random', team: 'usa', level: 'normal' }], tanks: ['sherman'] });
    expect(restore(null)).toEqual(fresh());
  });
});

describe('tanks and teams belong to people', () => {
  const s = follow({ ...fresh(), tanks: ['tiger', 't34'], battleTanks: ['tiger', 't34', 'panther'], teams: ['usa', 'usa', 'france', 'britain'] }, ['a', 'b', 'c']);
  it('takes what was there by place for people who are all new', () => {
    expect(s).toMatchObject({ who: ['a', 'b', 'c'], tanks: ['tiger', 't34'], teams: ['usa', 'usa', 'france', 'britain'] });
    expect(follow(s, ['x', 'y']).battleTanks).toEqual(s.battleTanks);
    expect(follow(s, ['a', 'b', 'c'])).toBe(s);
  });
  it('leaves everybody theirs when the first one goes, or the order is another one', () => {
    expect(follow(s, ['b', 'c'])).toMatchObject({ tanks: ['t34', 'sherman'], battleTanks: ['t34', 'panther', 'sherman'], teams: ['usa', 'france', 'germany', 'britain'] });
    expect(follow(s, ['c', 'a', 'b'])).toMatchObject({ battleTanks: ['panther', 'tiger', 't34'], teams: ['france', 'usa', 'usa', 'britain'] });
  });
  it('keeps a team that nobody has chosen, and gives somebody new none of somebody else', () => {
    const plain = follow(follow({ ...fresh(), teams: ['germany'] }, ['a', 'b']), ['b', 'd']);
    expect(plain.teams[0]).toBe('usa');
    expect(follow(s, ['d', 'b', 'c'])).toMatchObject({ battleTanks: ['sherman', 't34', 'panther'] });
  });
  it('is remembered', () => { expect(restore(JSON.parse(JSON.stringify(s)))).toEqual(s); expect(restore({ who: [1, 'a', '<b>'] }).who).toEqual(['', 'a', '']); });
});

describe('what an improvement changes', () => {
  it('is read from the build before and after it', () => {
    const b = TANKS.sherman;
    expect(valuesOf('drive', b)).toEqual([{ number: b.speed, unit: '' }, { number: Math.round(UPGRADES.drive.up(b)!.speed * 100) / 100, unit: '' }]);
    expect(valuesOf('straight', b)).toEqual([{ second: 'mine' }, { second: 'straight' }]);
    expect(valuesOf('armour', b)).toEqual([{ armour: false }, { armour: true }]);
  });
});
