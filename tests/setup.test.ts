import { describe, expect, it } from 'vitest';
import { TANKS } from '../core/content';
import { UPGRADES } from '../core/content';
import { botsOf, fresh, problem, restore, toBattle, toRun } from '../app/setup-model';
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

describe('what an improvement changes', () => {
  it('is read from the build before and after it', () => {
    const b = TANKS.sherman;
    expect(valuesOf('drive', b)).toEqual([{ number: b.speed, unit: '' }, { number: Math.round(UPGRADES.drive.up(b)!.speed * 100) / 100, unit: '' }]);
    expect(valuesOf('straight', b)).toEqual([{ second: 'mine' }, { second: 'straight' }]);
    expect(valuesOf('armour', b)).toEqual([{ armour: false }, { armour: true }]);
  });
});
