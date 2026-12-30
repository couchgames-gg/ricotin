/** The bar of a boss: its name, and one piece for every hit that it still takes. The twins have one each. */
import type { BossFrame } from '../core/frame';
import { h } from './dom';
import type { State } from './state';
import { t } from './texts';

const box = h('div');
box.id = 'boss';
box.hidden = true;
document.getElementById('hud')!.after(box);

function bar(b: BossFrame): HTMLElement {
  const note = b.open ? t.bossOpen : b.back ? t.bossBack(b.back) : '';
  const pieces = Array.from({ length: b.most }, (_, i) => h('i', i < b.hits ? 'full' : ''));
  return h('div', b.back ? 'down' : '', h('em', '', t.bosses[b.kind] ?? ''), h('span', '', ...pieces), ...(note ? [h('small', '', note)] : []));
}
let shown = '';
export function drawBoss(s: State): void {
  const all = s.screen === 'play' ? s.frame.bosses ?? [] : [], key = JSON.stringify([all, t.mission]);
  if (key === shown) return;
  shown = key;
  box.hidden = !all.length;
  box.replaceChildren(...all.map(bar));
}
