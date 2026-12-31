/**
 * The one layer over the picture: what is shown on it, which button is selected, and the toast. A screen is built again only
 * when what it shows has changed, the selection stays where it was.
 */
import { Focus } from './focus';
import { fit, h } from './dom';
import { brass, initLook } from './parts';
import { updateThreads } from './pick';

export const layer = document.getElementById('layer')!;
const toast = document.getElementById('toast')!;

/** Fingers and small screens: the box scrolls instead of shrinking. The same query as in style.css. */
export const compact = matchMedia('(pointer: coarse), (max-width: 700px), (max-height: 600px)');
function size(box: HTMLElement): void {
  if (!compact.matches) return fit(box);
  box.style.transform = '';
}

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
  // The box of the same screen stays, so that it stays scrolled to where the finger has left it
  const old = fresh ? null : layer.querySelector<HTMLElement>('.box');
  if (!parts.length) return layer.replaceChildren();
  const box = old ?? h('div', `box ${screen}`);
  box.replaceChildren(...parts);
  box.classList.add('table-ui');
  box.classList.toggle('is-many', (screen === 'pick' || screen === 'setup') && !!box.querySelector('.cards.many'));
  if (!old) layer.replaceChildren(box);
  size(box);
  if (screen === 'pick') updateThreads(box);
  // Where a screen says nothing, it starts at its first button
  if (fresh) focus.set(buttons().find((b) => b.dataset.first !== undefined) ?? buttons()[0] ?? null);
  else focus.update();
  fresh = false;
}
export function say(key: string, text: string): void {
  if (!enter(key)) return;
  initLook();
  layer.replaceChildren(h('div', 'say table-ui', brass('mt-say-plate', text)));
}
/** The next screen is built again, whatever its key */
export function forgetScreen(): void { shown = ''; }
addEventListener('resize', () => {
  const box = layer.querySelector<HTMLElement>('.box');
  if (!box) return;
  size(box);
  if (box.classList.contains('pick')) updateThreads(box);
});
if (document.fonts) {
  void document.fonts.ready.then(() => {
    const box = layer.querySelector<HTMLElement>('.box');
    if (!box) return;
    size(box);
    if (box.classList.contains('pick')) updateThreads(box);
  });
}

/** A controller or the keys can move to a button that is scrolled away */
let seen: Element | null = null;
new MutationObserver(() => {
  const at = layer.querySelector('.cur');
  if (at === seen) return;
  seen = at;
  if (compact.matches && document.body.classList.contains('steer')) at?.scrollIntoView({ block: 'nearest' });
}).observe(layer, { subtree: true, attributes: true, attributeFilter: ['class'] });

let timer = 0;
/** What was said does not count any more */
export function hush(): void { toast.hidden = true; toast.textContent = ''; }
export function warn(text: string): void {
  toast.textContent = text;
  toast.hidden = false;
  clearTimeout(timer);
  // Long enough to read it
  timer = window.setTimeout(hush, Math.max(5000, text.length * 75));
}
