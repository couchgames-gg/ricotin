/** What a browser says about a controller, and controllers whose buttons it does not know. Pure, no browser in here. */

/** Chrome says "Pro Controller (STANDARD GAMEPAD Vendor: 057e ...)", Firefox "057e-2009-Pro Controller", Safari only the name */
const NINTENDO = /057e|0?57e-|nintendo|joy-?con|\bswitch\b|^pro controller/i;
/** Safari passes the buttons of these on by their letter, so there A is 0 although it is the right one */
export const byLetter = (id: string): boolean => /^pro controller extended/i.test(id);
/** nintendo: A is the right button and B the lower one, X the upper and Y the left one. '' is any other, or not known. */
export const kindOfPad = (id: string): 'nintendo' | '' => (NINTENDO.test(id) ? 'nintendo' : '');

/** Where one of the four buttons is. What is printed on it differs. */
export type Place = 'lower' | 'right' | 'left' | 'upper';
/** special: the one special thing of a page. details: more about what is chosen. previous, next: pages. */
export type MenuPress = 'confirm' | 'back' | 'special' | 'details' | 'previous' | 'next' | 'menu';
const STANDARD: Readonly<Record<Place, number>> = { lower: 0, right: 1, left: 2, upper: 3 }, LETTERS: Readonly<Record<Place, number>> = { lower: 1, right: 0, left: 3, upper: 2 };

/**
 * What the buttons do in a menu, the same in every game (docs/controls.md): the numbers of the buttons, any of them counts. The lower
 * one confirms and the left one goes back, whatever is printed on them. The right one does what people of this controller are used to,
 * and no hint names it. A phone ('') has buttons of its own for menus, "OK", "Back" and "Menu", so there the left one stays free.
 */
export function menuButtons(id: string): Readonly<Record<MenuPress, readonly number[]>> {
  const at = byLetter(id) ? LETTERS : STANDARD, nintendo = kindOfPad(id) === 'nintendo';
  return {
    confirm: nintendo ? [at.lower, at.right] : [at.lower],
    back: !id ? [at.right] : nintendo ? [at.left] : [at.left, at.right],
    special: [at.upper], details: [11], previous: [4], next: [5], menu: [9],
  };
}

const SIGNS = { confirm: 'lower', back: 'left', special: 'upper' } as const;
const PRINTED: readonly (readonly [RegExp, Readonly<Record<Place, string>>])[] = [
  [NINTENDO, { lower: 'B', right: 'A', left: 'Y', upper: 'X' }],
  [/xbox|xinput|045e/i, { lower: 'A', right: 'B', left: 'X', upper: 'Y' }],
];
/** What a hint shows: where the button is, and the letter on it. '' if there is none (PlayStation), or if nobody knows. Not for a phone, its buttons have names. */
export const menuSign = (id: string, press: keyof typeof SIGNS): { place: Place; letter: string } =>
  ({ place: SIGNS[press], letter: PRINTED.find(([is]) => is.test(id))?.[1][SIGNS[press]] ?? '' });

/** By standard button, where it is in the order of the Linux kernel (hid-nintendo). The cross is two axes at the end. */
const KERNEL: readonly (number | null)[] = [0, 1, 3, 2, 5, 6, 7, 8, 9, 10, 12, 13, null, null, null, null, 11];
const CROSS = { up: 12, down: 13, left: 14, right: 15 } as const;

interface Raw { readonly id?: string; readonly mapping: string; readonly buttons: readonly { readonly pressed: boolean; readonly value?: number }[]; readonly axes: readonly number[] }
/**
 * The same controller with its buttons in their standard places. Without a standard mapping (older Firefox on Linux) only those of
 * Nintendo are known, every other one comes back as it is.
 */
export function asStandard<P extends Raw>(pad: P): Omit<P, 'mapping' | 'buttons' | 'axes'> & Pick<P, 'buttons' | 'axes'> & { readonly mapping: string } {
  const id = pad.id ?? '';
  if (pad.mapping === 'standard' || kindOfPad(id) !== 'nintendo' || byLetter(id)) return pad;
  const n = pad.axes.length, [x, y] = n >= 6 ? [pad.axes[n - 2]!, pad.axes[n - 1]!] : [0, 0], cross: Record<number, boolean> = { [CROSS.up]: y < -0.5, [CROSS.down]: y > 0.5, [CROSS.left]: x < -0.5, [CROSS.right]: x > 0.5 };
  const buttons = KERNEL.map((from, i) => { const on = !!cross[i]; return from === null ? { pressed: on, value: Number(on) } : pad.buttons[from] ?? { pressed: false, value: 0 }; });
  // A Gamepad has getters, so nothing of it can be copied with "..."
  return { ...pad, id, index: (pad as { index?: number }).index, mapping: 'standard', buttons, axes: pad.axes.slice(0, 4) } as never;
}
