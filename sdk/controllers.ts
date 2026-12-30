/** What a browser says about a controller, and controllers whose buttons it does not know. Pure, no browser in here. */

/** Chrome says "Pro Controller (STANDARD GAMEPAD Vendor: 057e ...)", Firefox "057e-2009-Pro Controller", Safari only the name */
const NINTENDO = /057e|0?57e-|nintendo|joy-?con|\bswitch\b|^pro controller/i;
/** Safari passes the buttons of these on by their letter, so there A is 0 although it is the right one */
export const byLetter = (id: string): boolean => /^pro controller extended/i.test(id);
/** nintendo: A is the right button and B the lower one, so "choose" is the right one. '' is any other, or not known. */
export const kindOfPad = (id: string): 'nintendo' | '' => (NINTENDO.test(id) ? 'nintendo' : '');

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
