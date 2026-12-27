import { describe, expect, it } from 'vitest';
import { Rate } from '../app/fps';

const numbers = (gap: number, pictures: number): number[] => {
  const rate = new Rate();
  return Array.from({ length: pictures }, (_, i) => rate.next(1000 + i * gap)).filter((n): n is number => n !== null);
};

describe('the frame rate', () => {
  it('is the pictures per second, a new number twice a second', () => {
    expect(numbers(1000 / 60, 122)).toEqual([60, 60, 60, 60]);
    expect(new Set(numbers(1000 / 144, 300))).toEqual(new Set([144]));
    expect(numbers(100, 11)).toEqual([10, 10]);
  });
  it('shows one long picture as a drop', () => {
    const rate = new Rate();
    rate.next(0);
    expect(rate.next(1000)).toBe(1);
  });
});
