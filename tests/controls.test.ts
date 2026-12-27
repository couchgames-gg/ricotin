/** Rotbox's tests of its controls are all about changing and saving keys, which this game does not have. These are new. */
import { describe, expect, it } from 'vitest';
import { ACTIONS, DEFAULTS, PAD_KEYS, isMouse } from '../app/controls';

describe('The usual keys', () => {
  it('give every action a key on the keyboard, none of them two things', () => {
    const keys = Object.values(DEFAULTS.keyboard).flat();
    expect(ACTIONS.every((a) => DEFAULTS.keyboard[a]!.length > 0)).toBe(true);
    expect(new Set(keys).size).toBe(keys.length);
  });
  it('are those of Rotbox', () => {
    expect(DEFAULTS.keyboard.fire).toEqual(['MouseLeft', 'Space', 'KeyJ']);
    expect(DEFAULTS.keyboard.mine).toEqual(['MouseRight', 'AltLeft', 'KeyV', 'KeyK']);
    expect(DEFAULTS.pad).toEqual({ fire: ['RT', 'A'], mine: ['LT', 'X'] });
  });
  it('name buttons that exist', () => {
    for (const k of Object.values(DEFAULTS.pad).flat()) expect(PAD_KEYS as readonly string[]).toContain(k);
    expect([isMouse('MouseLeft'), isMouse('Space')]).toEqual([true, false]);
  });
});
