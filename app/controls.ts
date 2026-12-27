/**
 * Which key does what. No DOM in here, reading the devices is up to input.ts.
 *
 * From the zombie game Rotbox (src/controls.ts), cut down to what this game has. Changed: the primary weapon is called
 * fire and the secondary one mine, abilities and reloading are gone, and so is everything about changing keys, saved
 * layouts, menu keys and the shop. The keys themselves are the same.
 */

export const ACTIONS = ['up', 'left', 'down', 'right', 'aimUp', 'aimLeft', 'aimDown', 'aimRight', 'fire', 'mine'] as const;
export type Action = (typeof ACTIONS)[number];
/** The keyboard together with the mouse, and all controllers together */
export type LayoutId = 'keyboard' | 'pad';
/** Actions that are missing are not buttons there, e.g. walking with a stick. The first key is the one on display. */
export type Layout = Readonly<Partial<Record<Action, readonly string[]>>>;
export type Layouts = Record<LayoutId, Layout>;

/** Mouse buttons are kept with the keys under these names */
export const MOUSE_KEYS = ['MouseLeft', 'MouseMiddle', 'MouseRight'] as const;
export const PAD_KEYS = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'L3', 'R3', 'Back'] as const;
export const ARROWS = { up: 'ArrowUp', left: 'ArrowLeft', down: 'ArrowDown', right: 'ArrowRight' } as const;

export const DEFAULTS: Layouts = {
  keyboard: {
    up: ['KeyW'], left: ['KeyA'], down: ['KeyS'], right: ['KeyD'], aimUp: [ARROWS.up], aimLeft: [ARROWS.left], aimDown: [ARROWS.down], aimRight: [ARROWS.right],
    fire: ['MouseLeft', 'Space', 'KeyJ'], mine: ['MouseRight', 'AltLeft', 'KeyV', 'KeyK'],
  },
  // The right thumb is on the stick while aiming, so the triggers come first. A and X do the same.
  pad: { fire: ['RT', 'A'], mine: ['LT', 'X'] },
};

export const isMouse = (key: string) => (MOUSE_KEYS as readonly string[]).includes(key);
