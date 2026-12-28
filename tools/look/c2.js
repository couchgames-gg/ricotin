/** C again, second round: the improved part on the real model (pictures of lit.mjs), and calmer to read. */
import { ALL, PICKS, SEATS, T, TANKS, TEAMS, WAYS } from './content.js';
import { board, button, field, grain, outline, pennant, pin, rule, score, seat, table, thread, watch } from './c.js';
import { moment, nameOf } from './moment.js';
import { each, flag, icon, map } from './draw.js';

// Quieter wood than in the first round: there are letters on it
document.documentElement.style.setProperty('--grain', grain('#c39a5e', 11, 1));
const facts = await (await fetch('/assets/lit.json')).json();

/** Pictures of lit.mjs are 700 by 540 */
const HIGH = 540 / 700, WIDE = 350, LEFT = 226, STEP = 376, TANK = 390, ROWS = [306, 490, 674];
const offer = (o, at, s, y, more = '', css = '') => `<button class="counter offer ${at ? 'at' : ''} ${css}" style="top:${y}px">${icon(o.id)}<h2>${o.title}</h2><p>${o.line}</p><div class="change num"><span>${o.before}</span>${icon('arrow')}<b>${o.after}</b></div>${at ? pin(s.color) : ''}${more}</button>`;
const plinth = (s, y, more = '') => `<div class="plinth" style="top:${y}px${more}">${flag(s.team)}${TANKS[s.tank].name}</div>`;
const svg = (inner) => `<svg class="threads" viewBox="0 0 1920 1080" fill="none" stroke-linecap="round" style="z-index:2">${inner}</svg>`;
const model = (name, x, y, w) => `<img class="model" src="/assets/${name}.png" alt="" style="left:${x}px;top:${y}px;width:${w}px">`;
const spot = (name, x, y, w) => [x + facts[name].x * w, y + facts[name].y * w * HIGH];

/** One player. way: how the part is shown. The thread is there once something is chosen: then the way down to it is free. */
function column(s, p, x, y, name) {
  const done = p.taken !== undefined, k = p.taken ?? p.at, mx = (WIDE - TANK) / 2, my = name === 'pick-0' ? -30 : -14, [px, py] = spot(name, x + mx, y + my, TANK), left = px < x + WIDE / 2;
  const tag = [left ? x + 34 : x + WIDE - 34, y + (left ? 84 : 40)];
  return `<section class="place" ${seat(s, `left:${x}px;top:${y}px;width:${WIDE}px;height:840px`)}>${plinth(s, 226)}${pennant(s)}${model(name, mx, my, TANK)}
      ${each(p.offers, (o, i) => (done && i !== k ? `<div class="empty" style="top:${ROWS[i]}px">${outline(340, 146, i + 2)}</div>` : offer(o, !done && i === k, s, ROWS[i], done ? `${pin(s.color)}<div class="brass ready">${icon('tick')}&ensp;${T.ready}</div>` : '')))}</section>
    ${done ? svg(thread(s.color, `M${px} ${py}C${px + 26} ${py + 120} ${x + WIDE - 70} ${y + ROWS[k] - 150} ${x + WIDE - 21} ${y + ROWS[k] - 15}`)) : `${svg(thread(s.color, `M${px} ${py}Q${(px + tag[0]) / 2} ${Math.max(py, tag[1]) + 4} ${tag[0]} ${tag[1]}`))}<div class="tag" style="left:${tag[0]}px;top:${tag[1]}px">${icon(p.offers[k].id)}</div>`}`;
}
const top = (title = T.choose) => `<div class="brass rim">${T.round}</div><header class="headline"><h1>${title}</h1>${score(false)}${watch()}</header>`;
const pick = () => `${table('table')}${top()}${each(SEATS, (s, i) => column(s, PICKS[i], LEFT + i * STEP, 178, `pick-${i}`))}`;
const four = { ...PICKS[0], at: 2 };
const page = () => `${table('table')}${top()}${each(WAYS, ([way, , name], i) => column({ ...SEATS[0], n: 'abcd'[i], name }, four, LEFT + i * STEP, 178, `way-armour-${way}`))}`;

const TRY = [['armour', 'Panzerung'], ['rocket', 'Lenkrakete'], ['bounce', 'Noch ein Abpraller']];
const highlight = () => `${table('table')}
  ${each(WAYS, ([, letter, name], i) => `<div class="brass way" style="left:${484 + i * 306}px;top:92px;width:290px;justify-content:center">${letter}&ensp;${name}</div>`)}
  ${each(TRY, ([id, title], k) => `<div class="counter row" style="top:${216 + k * 272}px">${icon(id)}<h2>${title}</h2></div>${each(WAYS, ([way], i) => model(`way-${id}-${way}`, 440 + i * 306, 142 + k * 272, 380))}`)}`;

const all = () => `${table('table')}
  ${each(ALL, ([id, title, part], i) => { const x = 226 + (i % 4) * 372, y = 84 + Math.floor(i / 4) * 312; return `${model(`all-${id}`, x + 22, y - 26, 306)}<div class="counter what" style="left:${x}px;top:${y + 196}px;width:346px">${icon(id === 'homing' ? 'rocket' : id)}<h2>${title}</h2><p>${part}</p></div>`; })}`;

const PART = { magazine: 'Geschosse am Turmheck', drive: 'Große Auspuffrohre', armour: 'Platte vorn' };
const SOLO = { x: 226, y: 178, w: 930, col: 1204, wide: 500, rows: [34, 290, 546] };
/** look: { name of the picture, at, taken, thread 0 to 1, gone 0 to 1, down } */
function solo(look) {
  const s = SEATS[0], p = PICKS[0], { x, y, w, col, wide, rows } = SOLO, mx = x - 6, my = y + 56, [px, py] = spot(look.name, mx, my, w), k = look.at, o = p.offers[k], done = look.taken;
  const tag = px < x + w / 2 ? [px + 90, y + 82] : [px + 74, y + 672], to = [col + wide - 42, y + rows[k] - 18];
  const d = `M${px} ${py}C${px + 160} ${py - 210} ${to[0] - 260} ${to[1] - 230} ${to[0]} ${to[1]}`;
  return `${table('table')}${top()}<div class="solo"><section class="place" ${seat(s, `left:${x}px;top:${y}px;width:${w}px;height:840px`)}>${plinth(s, 742, ';width:920px')}${pennant(s)}</section>${model(look.name, mx, my, w)}
    <section class="place" ${seat(s, `left:${col}px;top:${y}px;width:${wide}px;height:840px`)}>${each(p.offers, (q, i) => (i !== k && done ? `<div class="empty" style="top:${rows[i]}px;opacity:${look.gone}">${outline(490, 206, i + 2)}</div>${look.gone < 1 ? `<div style="opacity:${1 - look.gone}">${offer(q, false, s, rows[i])}</div>` : ''}` : offer(q, i === k && !done, s, rows[i], done ? `${pin(s.color)}<div class="brass ready">${icon('tick')}&ensp;${T.ready}</div>` : '', look.down && i === k ? 'down' : '')))}</section>
    ${look.quiet ? '' : done ? svg(thread(s.color, d).replace(/<path/g, `<path pathLength="1" stroke-dasharray="1" stroke-dashoffset="${1 - look.thread}"`)) : `${svg(thread(s.color, `M${px} ${py}Q${px} ${tag[1]} ${tag[0] + 10} ${tag[1]}`))}<div class="tag named" style="left:${tag[0]}px;top:${tag[1]}px">${icon(o.id)}${PART[o.id]}</div>`}</div>`;
}
const large = () => solo({ name: 'large-armour', at: 2 });

const moving = () => {
  window.at = async (t) => { const m = moment(t); document.body.innerHTML = solo({ ...m.page, name: nameOf(m.lit) }); await Promise.all(Array.from(document.images, (i) => i.decode())); };
  return '';
};

const setup = () => `${table('table')}<header class="headline"><h1>${T.battle}</h1><span class="hint plinth"><span class="key">${icon('back')}</span><span class="key">${icon('on')}</span>${T.change}</span></header>
  ${each(SEATS, (s, i) => `<section class="place" ${seat(s, `left:${226 + i * 300}px;top:184px;width:274px;height:700px`)}>${pennant(s, i === 3)}${i === 3 ? `<button class="counter" style="position:absolute;right:0;top:0;padding:10px 12px 7px;font-weight:700;font-size:21px">${T.remove}</button>` : ''}
    <button class="stand ${i === 3 ? '' : 'at'}" style="top:236px">${icon('back')}<span class="brass">${TANKS[s.tank].name}</span>${icon('on')}${i === 3 ? '' : pin(s.color)}</button>${model(`plain-${i}`, -12, i === 3 ? 36 : 26, 298).replace('style="', 'style="z-index:2;')}
    ${field(`${flag(s.team)}${TEAMS[s.team]}`, 352)}${i === 3 ? field(T.normal, 434, T.level) : ''}${board(s.tank, i === 3 ? 516 : 434)}</section>`)}
  <section class="place vacant" style="left:1426px;top:184px;width:276px;height:660px">${outline(276, 660, 4)}<div class="free"><h2>${T.free}</h2><p><span class="key">A</span>${T.join}</p>${button(`${icon('plus')}&ensp;${T.add}`).replace('class="', 'style="padding:4px 18px 0 14px;color:#2a190c" class="')}</div></section>
  ${rule(T.wins, 226, 250)}${rule(T.map, 502, 410, map('#e4d7b0', '#6b3620', '#c99a55'))}${rule(T.friendly, 938, 316)}
  <div style="position:absolute;left:1376px;top:924px">${button(T.back)}<span style="display:inline-block;width:26px"></span>${button(T.start, 'main')}</div>`;

export const pages = { pick, highlight, 'highlight-page': page, 'highlight-all': all, large, moving, setup };
