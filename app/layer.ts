/**
 * The one layer over the picture: what is shown on it, which button is selected, and the toast. A screen is built again only
 * when what it shows has changed, the selection stays where it was.
 */
import { COLS, ROWS } from '../core/map';
import { fitView, project } from '../scene/camera';
import { Focus } from './focus';
import { fit, h, hooks } from './dom';
import { brass, initLook } from './parts';
import { updateThreads } from './pick';

export const layer = document.getElementById('layer')!;
const toast = document.getElementById('toast')!;

/** Fingers and small screens: the box scrolls instead of shrinking. The same query as in style.css. */
export const compact = matchMedia('(pointer: coarse), (max-width: 700px), (max-height: 600px)');
/** Keeps desktop map-table menus strictly inside the paper of the 3D map (between the two wooden rulers) at any aspect ratio. */
function placeLayer(): void {
  if (compact.matches || (screen !== 'pick' && screen !== 'setup')) {
    layer.style.left = '';
    layer.style.right = '';
    layer.style.top = '';
    layer.style.bottom = '';
    return;
  }
  const couch = document.body.classList.contains('couch');
  const deskTop = couch ? innerHeight * 0.09 : 46;
  const v = fitView(innerWidth, innerHeight, { left: 0, right: 0, top: deskTop, bottom: 0 });
  const tl = project(v, 0.25, 0, 0.25), tr = project(v, COLS - 0.25, 0, 0.25), bl = project(v, 0.25, 0, ROWS - 0.25);
  layer.style.left = `${Math.max(0, Math.round(tl.x))}px`;
  layer.style.right = `${Math.max(0, Math.round(innerWidth - tr.x))}px`;
  layer.style.top = `${Math.max(couch ? Math.round(innerHeight * 0.09) : 0, Math.round(tl.y))}px`;
  layer.style.bottom = `${Math.max(0, Math.round(innerHeight - bl.y))}px`;
}

function size(box: HTMLElement): void {
  placeLayer();
  if (!compact.matches) return fit(box);
  box.style.transform = '';
}

/** What the selection of the device that leads can go to */
export const buttons = (): HTMLButtonElement[] => Array.from(layer.querySelectorAll<HTMLButtonElement>('button:not([data-foreign])'));
export const focus = new Focus(buttons, { wrap: true });

let shown = '', screen = '', shownAt = 0, fresh = false;
/** Those that come by themselves, in the middle of shooting: nobody skips one by going on with it */
const BY_ITSELF = ['pick', 'end', 'lap'];
/** A screen has just come up: fire keys and A wait, so that a shot that was meant for an enemy does not press anything */
export const justShown = (): boolean => performance.now() - shownAt < (BY_ITSELF.includes(screen) ? 800 : 500);
hooks.settled = () => !justShown();
export const screenName = (): string => screen;

/** key: the first word names the screen, the rest says what it shows. false: it is there already. */
function enter(key: string): boolean {
  if (key === shown) return false;
  shown = key;
  const name = key.split(' ')[0]!;
  if (name !== screen) { screen = name; shownAt = performance.now(); fresh = true; }
  return true;
}

/**
 * A button on the screen is down under a mouse or a finger. It stays what it is until it is let go: if it were made anew in between,
 * the browser would see a press on one button and the end of it on another, and no click.
 */
let pressing = false;
const letGo = (): void => { pressing = false; };
layer.addEventListener('pointerdown', (e) => { pressing = e.target instanceof Element && !!e.target.closest('button'); });
// The click comes right after the end of the press
addEventListener('pointerup', () => setTimeout(letGo), true);
addEventListener('pointercancel', letGo, true);
addEventListener('blur', letGo);

export function show(key: string, content: () => HTMLElement[]): void {
  // Another screen does not wait, the same one says it a moment later
  if (pressing && key.split(' ')[0] === screen) return;
  if (!enter(key)) return;
  const parts = content();
  // The box of the same screen stays, so that it stays scrolled to where the finger has left it
  const old = fresh ? null : layer.querySelector<HTMLElement>('.box');
  if (!parts.length) {
    placeLayer();
    return layer.replaceChildren();
  }
  const box = old ?? h('div', `box ${screen.startsWith('sort') ? 'pause sort' : screen}`);
  box.replaceChildren(...parts);
  box.classList.add('table-ui');
  box.classList.toggle('is-many', (screen === 'pick' || screen === 'setup') && !!box.querySelector('.cards.many'));
  box.classList.toggle('is-build', !!box.querySelector('.cards.build:not(.one)'));
  box.classList.toggle('building', !!box.querySelector('.cards.build'));
  box.classList.toggle('is-medals', !!box.querySelector('.mt-honours'));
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
  placeLayer();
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
