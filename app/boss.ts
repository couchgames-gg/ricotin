/** The boss bar on the map table: dark-wood nameplate with brass pips for each hit remaining. The twins have one each. */
import type { BossFrame } from '../core/frame';
import { h } from './dom';
import { isOver } from './game';
import { brass, initLook } from './parts';
import type { State } from './state';
import { t } from './texts';

const hud = document.getElementById('hud')!;
const box = h('div', 'table-ui');
box.id = 'boss';
box.hidden = true;
hud.after(box);
/** Below the line at the top, whose height changes when it wraps on a phone */
let at = '';
const place = (): void => {
  const top = `${Math.ceil(hud.getBoundingClientRect().bottom) + 4}px`;
  if (top === at) return;
  at = top;
  box.style.top = top;
};
if ('ResizeObserver' in window) new ResizeObserver(place).observe(hud);
addEventListener('resize', place);

function bar(b: BossFrame): HTMLElement {
  const note = b.open ? t.bossOpen : b.back ? t.bossBack(b.back) : '';
  const pieces = Array.from({ length: b.most }, (_, i) => h('i', i < b.hits ? 'mt-boss-pip full' : 'mt-boss-pip'));
  return h('div', b.back ? 'mt-boss-bar down' : 'mt-boss-bar',
    h('em', '', t.bosses[b.kind] ?? ''),
    h('span', 'mt-boss-pips', ...pieces),
    ...(note ? [brass('mt-boss-tag', note)] : []));
}

let shown = '';
export function drawBoss(s: State): void {
  const picking = s.screen === 'play' && s.frame.phase === 'pick' && !!s.frame.pick;
  const all = s.screen === 'play' && !picking && !isOver(s.game) ? s.frame.bosses ?? [] : [];
  const key = JSON.stringify([all, t.mission]);
  if (key === shown) return;
  shown = key;
  place();
  box.hidden = !all.length;
  if (all.length) initLook();
  box.replaceChildren(...all.map(bar));
}
