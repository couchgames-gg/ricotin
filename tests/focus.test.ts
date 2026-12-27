import { describe, expect, it } from 'vitest';
import { step, type Rect } from '../app/focus';

const at = (left: number, top: number, width = 100): Rect => ({ left, top, right: left + width, bottom: top + 40 });

describe('moving through a menu by place', () => {
  // Two buttons side by side, a wide one below them
  const row = [at(0, 0), at(120, 0), at(0, 60, 220)];
  it('goes sideways and down to what lies there', () => {
    expect(step(row[0]!, row, 'right')).toBe(1);
    expect(step(row[1]!, row, 'left')).toBe(0);
    expect(step(row[0]!, row, 'down')).toBe(2);
    expect(step(row[1]!, row, 'down')).toBe(2);
    expect(step(row[2]!, row, 'up')).toBeGreaterThanOrEqual(0);
  });
  it('stops at the edge, or goes on at the other side', () => {
    expect(step(row[0]!, row, 'up')).toBe(-1);
    expect(step(row[0]!, row, 'up', true)).toBe(2);
    expect(step(row[1]!, row, 'right', true)).toBe(0);
  });
  it('stays where there is nothing else', () => {
    const one = [at(0, 0)];
    expect(step(one[0]!, one, 'down', true)).toBe(-1);
  });
});
