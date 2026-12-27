import { describe, expect, it } from 'vitest';
import { PLAY_WITH_OTHERS, offersOthers, standIn } from '../app/online-model';
import { coreOf, frameOf, isOver, fight, campaign } from '../app/game';
import { fresh, toBattle, toRun } from '../app/setup-model';
import { slowOf } from '../net/snapshot';
import { lobbyLink } from '../sdk/connect';

const slow = (g: ReturnType<typeof campaign> | ReturnType<typeof fight>) =>
  slowOf(frameOf(g), coreOf(g).seats.map((_, i) => toRun(1, 1, fresh()).builds?.[i] as never), coreOf(g).seats.map((_, i) => i + 3));

describe('play with others', () => {
  it('leads to the lobby with this game open, by a plain navigation', () => {
    expect(PLAY_WITH_OTHERS).toBe(lobbyLink('ricotin'));  });
  it('is only offered by a page on its own', () => {
    expect(offersOthers(false, false)).toBe(true);
    expect(offersOthers(true, false)).toBe(false);
    expect(offersOthers(false, true)).toBe(false);
  });
});

describe('the stand-in for a game on the server', () => {
  it('says what the screens ask of a campaign', () => {
    const g = campaign(toRun(1, 2, fresh())), s = standIn(slow(g));
    expect(isOver(s)).toBe(false);
    expect(s.mode === 'campaign' && s.run.seats.map((x) => x.kills)).toEqual([3, 4]);
  });
  it('says what the screens ask of a battle', () => {
    const g = fight(toBattle(1, 2, fresh())), s = standIn(slow(g));
    expect(s.mode === 'battle' && s.battle.seats.length).toBe(coreOf(g).seats.length);
    expect(isOver(s)).toBe(false);
  });
});
