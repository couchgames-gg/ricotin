import { expect, test } from 'vitest';
import { HOLD, Hold } from '../app/hold';

const frames = (hold: Hold, ms: number, each = 16): string => { let is = 'on'; for (let t = 0; t < ms && is === 'on'; t += each) is = hold.step(true, each); return is; };

test('holding begins, and not a moment earlier', () => {
  const hold = new Hold();
  expect(frames(hold, HOLD - 20)).toBe('on');
  expect(hold.share).toBeGreaterThan(0.9);
  expect(frames(hold, 40)).toBe('done');
});
test('two quick presses begin nothing, and the second one starts from the beginning', () => {
  for (let i = 0; i < 2; i++) {
    const hold = new Hold();
    expect(hold.share).toBe(0);
    expect(frames(hold, 400)).toBe('on');
    expect(hold.step(false, 16)).toBe('short');
  }
});
test('a page that hangs begins nothing', () => {
  const hold = new Hold();
  expect(hold.step(true, 5000)).toBe('on');
  expect(hold.step(false, 5000)).toBe('short');
});
