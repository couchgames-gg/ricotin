import { afterEach, describe, expect, it, vi } from 'vitest';
import { keepSounding } from '../app/sounding';

afterEach(() => { vi.useRealTimers(); });

describe('the sound in a visit', () => {
  it('is tried at once and then every second, but not while the page is hidden', () => {
    vi.useFakeTimers();
    let visible = true;
    const unlock = vi.fn();
    keepSounding(unlock, () => visible);
    expect(unlock).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(3000);
    expect(unlock).toHaveBeenCalledTimes(4);
    visible = false;
    vi.advanceTimersByTime(3000);
    expect(unlock).toHaveBeenCalledTimes(4);
    visible = true;
    vi.advanceTimersByTime(1000);
    expect(unlock).toHaveBeenCalledTimes(5);
  });
});
