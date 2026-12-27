/**
 * The one layer over the picture: what is shown on it, which button is selected, and the toast. A screen is built again only
 * when what it shows has changed, the selection stays where it was.
 */
import { Focus } from './focus';
import { fit, h } from './dom';

export const layer = document.getElementById('layer')!;
const toast = document.getElementById('toast')!;

/** What the selection of the device that leads can go to */
export const buttons = (): HTMLButtonElement[] => Array.from(layer.querySelectorAll<HTMLButtonElement>('button:not([data-foreign])'));
export const focus = new Focus(buttons, { wrap: true });

let shown = '', screen = '', shownAt = 0, fresh = false;
/** A screen has just come up: fire keys and A wait, so that a shot that was meant for an enemy does not press anything */
export const justShown = (): boolean => performance.now() - shownAt < 500;
export const screenName = (): string => screen;

/** key: the first word names the screen, the rest says what it shows. false: it is there already. */
function enter(key: string): boolean {
  if (key === shown) return false;
  shown = key;
  const name = key.split(' ')[0]!;
  if (name !== screen) { screen = name; shownAt = performance.now(); fresh = true; }
  return true;
}

export function show(key: string, content: () => HTMLElement[]): void {
  if (!enter(key)) return;
  const parts = content();
  layer.replaceChildren();
  if (!parts.length) return;
  const box = h('div', `box ${screen}`, ...parts);
  layer.append(box);
  fit(box);
  // Where a screen says nothing, it starts at its first button
  if (fresh) focus.set(buttons().find((b) => b.dataset.first !== undefined) ?? buttons()[0] ?? null);
  else focus.update();
  fresh = false;
}
export function say(key: string, text: string): void {
  if (enter(key)) layer.replaceChildren(h('div', 'say', text));
}
/** The next screen is built again, whatever its key */
export function forgetScreen(): void { shown = ''; }
addEventListener('resize', () => { const box = layer.querySelector<HTMLElement>('.box'); if (box) fit(box); });

let timer = 0;
export function warn(text: string): void {
  toast.textContent = text;
  toast.hidden = false;
  clearTimeout(timer);
  timer = window.setTimeout(() => { toast.hidden = true; toast.textContent = ''; }, 5000);
}
