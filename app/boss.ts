/** The boss bar on the map table: dark-wood nameplate with brass pips for each hit remaining. The twins have one each. */
import type { BossFrame } from '../core/frame';
import { h } from './dom';
import { isOver } from './game';
import { compact } from './layer';
import { brass, initLook } from './parts';
import type { State } from './state';
import { t } from './texts';

const hud = document.getElementById('hud')!;
const box = h('div', 'table-ui');
box.id = 'boss';
box.hidden = true;
hud.after(box);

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
  const key = JSON.stringify([all, t.mission, compact.matches ? hud.offsetHeight : 0]);
  if (key === shown) return;
  shown = key;
  box.hidden = !all.length;
  if (all.length) {
    initLook();
    box.style.top = compact.matches ? `${hud.offsetHeight + 4}px` : '';
  }
  box.replaceChildren(...all.map(bar));
}
