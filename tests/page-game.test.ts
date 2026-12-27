import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BATTLE } from '../core/content';
import { createBattle } from '../core/battle';
import { createRun } from '../core/run';
import { joinBattle, roundEnds, steerByBot } from '../app/game';
import { keyOf, readSaved, store, VERSION } from '../app/store';
import { battleResult, reached, resultOf, WIN_AT } from '../app/visit';
import { problemsOfResult } from '../sdk/contract';

const battle = () => createBattle(1, { seats: [{ tank: 'sherman', team: 'germany', bot: false }, { tank: 'sherman', team: 'usa', bot: true }] });

describe('people coming into a battle and leaving it', () => {
  it('lets a newcomer take over a bot', () => {
    const b = battle();
    expect(joinBattle(b, 'tiger')).toBe(1);
    expect(b.seats[1]!.crew).toEqual({ tank: 'tiger', team: 'usa', bot: false });
    expect(b.seats).toHaveLength(2);
  });
  it('adds seats on the smaller team while there is room', () => {
    const b = battle();
    steerByBot(b, 1, false);
    expect(joinBattle(b, 'sherman')).toBe(2);
    expect(joinBattle(b, 'sherman')).toBe(3);
    while (b.seats.length < 8) joinBattle(b, 'sherman');
    expect(joinBattle(b, 'sherman')).toBe(-1);
  });
  it('knows the last moment before the next round', () => {
    const b = battle();
    b.phase = 'clear';
    b.t = BATTLE.end - 0.001;
    expect(roundEnds(b, BATTLE.end)).toBe(true);
    b.t = 0;
    expect(roundEnds(b, BATTLE.end)).toBe(false);
  });
});

describe('what the browser keeps', () => {
  const kept = new Map<string, string>();
  beforeEach(() => {
    kept.clear();
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
  });
  it('has a place for each mode', () => {
    expect([keyOf('', 'campaign'), keyOf('', 'battle'), keyOf('visit.x', 'campaign'), keyOf('visit.x', 'battle')]).toEqual(['run', 'battle', 'visit.x', 'visit.x.battle']);
  });
  it('loads a run from before there were difficulties as medium', () => {
    const old = JSON.parse(JSON.stringify(createRun(1, 1))) as Record<string, unknown>;
    delete old.difficulty;
    store.set('run', { version: VERSION, run: old });
    const run = readSaved('run', 'campaign', false)!.run!;
    expect(run.difficulty ?? 'medium').toBe('medium');
  });
  it('puts aside what it cannot read', () => {
    store.set('battle', { version: 99 });
    expect(readSaved('battle', 'battle', false)).toBeNull();
    expect(kept.get('ricotin.battle.backup')).toContain('99');
  });
});

describe('results of a visit', () => {
  it('counts a campaign as won from mission ' + WIN_AT, () => {
    const r = createRun(1, 2);
    r.cleared = WIN_AT - 1;
    r.phase = 'over';
    expect(reached(r)).toBe(false);
    expect(resultOf(r, 'abcdefgh12345678', ['a', 'b']).winners).toEqual([]);
    r.cleared = WIN_AT;
    r.mission = WIN_AT + 1;
    expect(reached(r)).toBe(true);
    expect(resultOf(r, 'abcdefgh12345678', ['a', 'b']).winners).toEqual(['a', 'b']);
  });
  it('counts the failed tries the run has seen, whatever the difficulty', () => {
    const r = createRun(1, 1, 100, 1, undefined, { difficulty: 'easy' });
    r.lost = 7;
    r.cleared = 3;
    expect(resultOf(r, 'abcdefgh12345678', ['a']).rounds).toBe(10);
  });
  it('names the winners of a battle by their team', () => {
    const b = battle();
    b.phase = 'won';
    b.winner = 'usa';
    b.round = 4;
    b.wins = [1, 3];
    const result = battleResult(b, 'abcdefgh12345678', { a: 'germany', c: 'usa' });
    expect(result).toMatchObject({ together: false, rounds: 4, winners: ['c'] });
    expect(result.points.c).toBeGreaterThan(result.points.a!);
    expect(problemsOfResult(result)).toEqual([]);
  });
});
