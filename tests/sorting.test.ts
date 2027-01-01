import { describe, expect, it } from 'vitest';
import { PAGE, goneAt, mixed, reopened, seatFor, toAsk, type Places } from '../app/sorting';

const PRO = '057e-2009-Pro Controller', SONY = '054c-0ce6-DualSense';
/** People press one after the other: [number of the controller, its kind]. What everybody gets, -1 for waiting. */
function press(places: Places, asks: number[], presses: readonly (readonly [number, string])[], answers = true): number[] {
  const taken = new Set<number>();
  let left = asks;
  return presses.map(([index, kind]) => {
    const at = seatFor(`pad${index}`, kind, places, (i) => i >= 0 && !taken.has(i) && !!places.owners[i], left, answers);
    if (at >= 0) { taken.add(at); places.owners[at] = `pad${index}`; places.kinds[at] = kind; left = left.filter((i) => i !== at); }
    return at;
  });
}
const loaded = (owners: string[], kinds?: string[]): Places & { asks: number[] } => { const p = reopened(owners, kinds, 'another page'); return { ...p, asks: toAsk(p) }; };

describe('whose controller is whose after the page was loaded again', () => {
  it('two of different kinds are recognised, whatever their numbers are now', () => {
    const p = loaded(['pad0', 'pad1'], [PRO, SONY]);
    expect(p.asks).toEqual([]);
    expect(press(p, p.asks, [[0, SONY], [1, PRO]])).toEqual([1, 0]);
  });
  it('people with two that are alike are asked one after the other', () => {
    const p = loaded(['pad0', 'pad1'], [PRO, PRO]);
    expect(p.asks).toEqual([0, 1]);
    expect(press(p, p.asks, [[1, PRO], [0, PRO]])).toEqual([0, 1]);
  });
  it('the only one of its kind answers for nobody else', () => {
    const p = loaded(['pad0', 'pad1', 'pad2'], [PRO, SONY, PRO]);
    expect(p.asks).toEqual([0, 2]);
    expect(press(p, p.asks, [[2, SONY], [0, PRO], [1, PRO]])).toEqual([1, 0, 2]);
  });
  it('whoever is the only one with a controller just presses, also with another one', () => {
    const p = loaded(['keys', 'pad3'], ['', PRO]);
    expect(p.asks).toEqual([]);
    expect(seatFor('keys', '', p, () => true, [], false)).toBe(0);
    expect(press(p, [], [[0, SONY]])).toEqual([0]);
    expect(press(loaded(['keys', 'pad3'], ['', PRO]), [], [[0, PRO]])).toEqual([1]);
  });
  it('of games from before the kinds were kept everybody is asked once', () => {
    expect(loaded(['pad0', 'pad1']).asks).toEqual([0, 1]);
    expect(loaded(['pad0', 'keys']).asks).toEqual([]);
    expect(loaded(['pad0', 'pad1', 'pad2'], [PRO, '', SONY]).asks).toEqual([0, 1, 2]);
  });
  it('on the same page the numbers are still good, but not for another kind', () => {
    const p = reopened(['pad0', 'pad1'], [PRO, PRO], PAGE);
    expect(toAsk(p)).toEqual([]);
    expect(press(p, [], [[1, PRO], [0, PRO]])).toEqual([1, 0]);
  });
  it('whoever is asked for does not sit down without pressing for it, and nobody else takes the seat', () => {
    const p = loaded(['pad0', 'pad1', 'keys'], [PRO, PRO, '']);
    expect(press(p, p.asks, [[0, PRO]], false)).toEqual([-1]);
    expect(seatFor('touch', '', p, () => true, p.asks, true)).toBe(-1);
    expect(seatFor('keys', '', p, () => true, p.asks, true)).toBe(2);
  });
  it('the seat of somebody who is not there answers to nobody while others are asked, and is free afterwards', () => {
    const p = loaded(['pad0', 'pad1'], [PRO, PRO]);
    p.owners[0] = goneAt(0);
    expect(press(p, [1], [[0, PRO], [1, PRO]])).toEqual([1, 0]);
    expect(loaded([goneAt(0), 'pad1'], [PRO, PRO]).asks).toEqual([0, 1]);
  });
  it('everybody can be asked anew, bots and the keyboard are not', () => {
    expect(mixed({ owners: ['pad0', 'keys', '', 'pad1'], kinds: [PRO, '', '', SONY] })).toEqual({ owners: ['lost0', 'keys', '', 'lost3'], kinds: [PRO, '', '', SONY], asks: [0, 3] });
  });
});
