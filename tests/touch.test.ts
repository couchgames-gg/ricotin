/** The thumbs without a page. Sticks as in Rotbox (tests/unit/touch.test.ts). The page itself: tests/e2e/touch.spec.ts. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HOLD, STICK, Touch, follow, push } from '../app/touch';

let clock = 1000;
beforeEach(() => { clock = 1000; vi.spyOn(performance, 'now').mockImplementation(() => clock); });
afterEach(() => { vi.restoreAllMocks(); });

describe('Sticks', () => {
  it('ignore a trembling finger, get faster and never exceed full speed', () => {
    const at = (x: number, y = 0) => push({ x: 100, y: 100 }, { x: 100 + x, y: 100 + y }, 1);
    expect(at(STICK.still - 1)).toEqual([0, 0]);
    expect(at(20)[0]).toBeGreaterThan(0.2);
    expect(at(20)[0]).toBeLessThan(0.8);
    expect(at(STICK.radius)).toEqual([1, 0]);
    expect(Math.hypot(...at(-300, 300))).toBeCloseTo(1);
  });
  it('are dragged along, so that turning back works right away', () => {
    expect(follow({ x: 0, y: 0 }, { x: 30, y: 0 }, 56)).toEqual({ x: 0, y: 0 });
    expect(follow({ x: 0, y: 0 }, { x: 156, y: 0 }, 56)).toEqual({ x: 100, y: 0 });
  });
});

describe('Thumbs', () => {
  it('drive and aim at the same time, and aiming never fires', () => {
    const d = new Touch();
    expect(d.press(1, 'walk', 100, 300)).toBe(true);
    expect(d.press(2, 'look', 700, 300)).toBe(true);
    // One finger for each stick
    expect(d.press(3, 'walk', 120, 300)).toBe(false);
    d.move(1, 100, 240); d.move(2, 660, 300); d.move(3, 500, 500);
    expect(d.read()).toMatchObject({ mx: 0, my: -1, aim: Math.PI, fire: false, firing: false, mine: false });
    d.lift(1);
    // The other thumb still aims
    expect(d.read()).toMatchObject({ mx: 0, my: 0, aim: Math.PI });
  });

  it('turn the gun where they drive until somebody aims, after that the aim stays', () => {
    const d = new Touch();
    d.press(1, 'walk', 100, 300); d.move(1, 100, 360);
    expect(d.read().aim).toBeCloseTo(Math.PI / 2);
    d.press(2, 'look', 700, 300); d.move(2, 740, 300);
    d.lift(2);
    // Lifted before anybody has read it: the aim is handed out once all the same
    expect(d.read().aim).toBe(0);
    expect(d.read().aim).toBeNull();
    d.freshAim();
    expect(d.read().aim).toBeCloseTo(Math.PI / 2);
  });

  it('a short press is one shot, a held one keeps shooting', () => {
    const d = new Touch();
    d.press(1, 'fire', 700, 300); d.lift(1);
    expect(d.read()).toMatchObject({ fire: true, firing: false });
    expect(d.read().fire).toBe(false);
    d.press(1, 'fire', 700, 300);
    expect(d.read()).toMatchObject({ fire: true, firing: true, single: true });
    clock += HOLD - 1;
    expect(d.read()).toMatchObject({ fire: false, firing: true, single: true });
    clock += 2;
    expect(d.read()).toMatchObject({ fire: false, firing: true, single: false });
    d.lift(1);
    expect(d.read()).toMatchObject({ fire: false, firing: false, single: false });
  });

  it('the fire button and the second one aim while they are dragged, each press counts once', () => {
    const d = new Touch();
    d.press(1, 'fire', 700, 300); d.move(1, 700, 260);
    expect(d.read().aim).toBeCloseTo(-Math.PI / 2);
    d.press(2, 'second', 600, 300);
    expect(d.read()).toMatchObject({ mine: true, firing: true });
    expect(d.read().mine).toBe(false);
    d.move(2, 640, 300);
    expect(d.read().aim).toBe(0);
  });

  it('the pause button counts when it is let go, not when the browser takes the finger away', () => {
    const d = new Touch();
    d.press(1, 'pause', 800, 80);
    expect(d.read().start).toBe(false);
    d.lift(1);
    expect(d.read().start).toBe(true);
    d.press(1, 'pause', 800, 80); d.lift(1, true);
    expect(d.read().start).toBe(false);
  });

  it('after a cancel or a clear nothing stays pressed', () => {
    const d = new Touch();
    d.press(1, 'walk', 100, 300); d.move(1, 200, 300); d.press(2, 'fire', 700, 300);
    d.lift(1, true); d.lift(2, true);
    d.read();
    expect(d.read()).toMatchObject({ mx: 0, my: 0, fire: false, firing: false, mine: false });
    d.press(1, 'walk', 100, 300); d.move(1, 200, 300); d.press(2, 'fire', 700, 300); d.press(3, 'second', 600, 300);
    d.clear(); // blur
    d.move(1, 300, 300);
    expect(d.read()).toMatchObject({ mx: 0, my: 0, fire: false, firing: false, mine: false, start: false });
  });
});
