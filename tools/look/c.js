/** C, the map table: the cleared table itself is the page, with counters, pins, thread, flags and brass on it. */
import { BARS, PARTS, PICKS, SEATS, T, TANKS, TEAMS, WEAPONS } from './content.js';
import { asUrl, byHand, each, flag, hash, icon, map, photo } from './draw.js';

/** Long quiet lines along the wood */
const grain = (color, n, k) => asUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="520" height="190"><g fill="none" stroke="${color}">${Array.from({ length: n }, (_, i) => {
  const y = (i + hash(i, k)) * (190 / n), a = (hash(i, k + 1) - 0.5) * 9;
  return `<path d="M0 ${y.toFixed(1)}C130 ${(y + a).toFixed(1)} 180 ${(y - a).toFixed(1)} 260 ${(y + a / 2).toFixed(1)}S420 ${(y + a).toFixed(1)} 520 ${y.toFixed(1)}" stroke-width="${(0.8 + hash(i, k + 2) * 1.8).toFixed(1)}" opacity="${(0.06 + hash(i, k + 3) * 0.13).toFixed(2)}"/>`;
}).join('')}</g></svg>`);
document.documentElement.style.setProperty('--grain', grain('#a8743a', 17, 1));
document.documentElement.style.setProperty('--grain-dark', grain('#c07a4c', 20, 5));

const seat = (s, more = '') => `style="--seat:${s.color};--on:${s.on};${more}"`;
const table = (name, dim = false) => `<img class="back" src="/assets/${name}.png" alt="">${dim ? '<div class="dim"></div>' : ''}`;
const pin = (color) => `<svg class="pin" viewBox="0 0 42 50" aria-hidden="true"><path d="M20 26l-6 22" stroke="#4b4b4b" stroke-width="3" stroke-linecap="round"/><path d="M15 45l22 4" stroke="rgba(44,24,8,.35)" stroke-width="4" stroke-linecap="round"/><circle cx="22" cy="16" r="14" fill="${color}" stroke="#2a190c" stroke-width="2.5"/><path d="M14 12a9 9 0 0 1 8-5" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" opacity=".85"/></svg>`;
const thread = (color, d) => `<path d="${d}" transform="translate(3 7)" stroke="rgba(44,24,8,.28)" stroke-width="5"/><path d="${d}" stroke="#2a190c" stroke-width="6"/><path d="${d}" stroke="${color}" stroke-width="3.4"/>`;
const holes = (n, of) => Array.from({ length: of }, (_, i) => `<i class="hole ${i < n ? 'in' : ''}"></i>`).join('');
const score = (names = true) => `<div class="pegs">${each(T.score, ([team, n]) => `<span>${flag(team)}${names ? `&ensp;${TEAMS[team]}` : ''}<b class="num">${n}</b>${holes(n, 3)}</span>`)}</div>`;
const watch = () => `<div class="brass watch num">${icon('clock')}${T.clock}</div>`;
const pennant = (s, bot) => `<div class="pole"></div><div class="pennant"><i>${s.n}</i>${bot ? T.bot : s.name}</div>`;
const button = (text, css = '', color = '') => `<button class="button ${css.includes('main') || css.includes('off') ? '' : 'counter'} ${css}">${text}${color ? pin(color) : ''}</button>`;
const offer = (o, at, s, y, more = '') => `<button class="counter offer ${at ? 'at' : ''}" style="top:${y}px">${icon(o.id)}<h2>${o.title}</h2><p>${o.line}</p><div class="change num"><span>${o.before}</span>${icon('arrow')}<b>${o.after}</b></div>${at ? pin(s.color) : ''}${more}</button>`;
/** Where a counter has stood: its outline in grease pencil */
const outline = (w, h, seed) => `<svg viewBox="0 0 ${w} ${h}"><path d="${byHand([[2, 4], [w / 3, 1], [w * 0.7, 5], [w - 2, 2], [w - 4, h / 2], [w - 1, h - 3], [w * 0.6, h], [w * 0.3, h - 4], [3, h - 1], [1, h / 2], [3, 0]], 5, seed)}" fill="none" stroke="#5d4125" stroke-width="3.5" stroke-linecap="round" stroke-dasharray="15 11" opacity=".75"/></svg>`;

const WIDE = 350, LEFT = 226, STEP = 376, ROWS = [246, 447, 648];
const pick = () => `${table('table')}<div class="brass rim">${T.round}</div><header class="headline"><h1>${T.choose}</h1>${score(false)}${watch()}</header>
  ${each(SEATS, (s, i) => {
    const p = PICKS[i], done = p.taken !== undefined;
    return `<section class="place" ${seat(s, `left:${LEFT + i * STEP}px;top:184px;width:${WIDE}px;height:830px`)}>${pennant(s)}${photo(s.tank, '', 'stand').replace('class="', 'style="position:absolute;left:22px;top:58px;width:330px" class="')}
      <div class="label" style="right:4px;top:8px">${TANKS[s.tank].name}${flag(s.team)}</div>
      ${each(p.offers, (o, k) => (done && k !== p.taken ? `<div class="empty" style="top:${ROWS[k]}px">${outline(340, 164, k + 2)}</div>` : offer(o, !done && k === p.at, s, ROWS[k], done ? `${pin(s.color)}<div class="brass ready">${icon('tick')}&ensp;${T.ready}</div>` : '')))}</section>`;
  })}
  <svg class="threads" viewBox="0 0 1920 1080" fill="none" stroke-linecap="round">${each(SEATS, (s, i) => {
    const p = PICKS[i], done = p.taken !== undefined, k = p.taken ?? p.at, x = LEFT + i * STEP, y = 184 + ROWS[k] - (done ? 15 : 28), px = x + WIDE - 22;
    return thread(s.color, k === 0 ? `M${x + 236} 372C${x + 300} 372 ${px - 4} 380 ${px} ${y}` : `M${x + 236} 372C${x + 330} 366 ${x + WIDE + 14} 390 ${x + WIDE + 12} 480S${x + WIDE + 26} ${y - 40} ${px} ${y}`);
  })}</svg>`;

const board = (tank, y) => `<div class="board" style="top:${y}px">${each(BARS, (b, i) => `<span>${b}</span><b>${holes(TANKS[tank].bars[i], 5)}</b>`)}</div>`;
const field = (value, y, label = '') => `<button class="counter field" style="position:absolute;left:0;width:100%;top:${y}px">${label ? `<small>${label}</small>` : ''}${icon('back')}<span>${value}</span>${icon('on')}</button>`;
const rule = ([label, value], x, w, picture = '') => `<button class="counter field rule" style="left:${x}px;width:${w}px"><small>${label}</small>${picture}${icon('back')}<span>${value}</span>${icon('on')}</button>`;
const setup = () => `${table('table')}<header class="headline"><h1>${T.battle}</h1><span class="hint"><span class="key">${icon('back')}</span><span class="key">${icon('on')}</span>${T.change}</span></header>
  ${each(SEATS, (s, i) => `<section class="place" ${seat(s, `left:${226 + i * 300}px;top:184px;width:276px;height:700px`)}>${pennant(s, i === 3)}${i === 3 ? `<button class="counter" style="position:absolute;right:0;top:0;padding:9px 12px 7px;font-weight:700;font-size:20px">${T.remove}</button>` : ''}
    <button class="stand ${i === 3 ? '' : 'at'}" style="top:226px">${icon('back')}<span class="brass">${TANKS[s.tank].name}</span>${icon('on')}${i === 3 ? '' : pin(s.color)}</button>
    ${photo(s.tank, '', 'stand').replace('class="', `style="position:absolute;left:-24px;top:${i === 3 ? 72 : 62}px;width:326px;z-index:2;pointer-events:none" class="`)}
    ${field(`${flag(s.team)}${TEAMS[s.team]}`, 342)}${i === 3 ? field(T.normal, 424, T.level) : ''}${board(s.tank, i === 3 ? 506 : 424)}</section>`)}
  <section class="place vacant" style="left:1426px;top:184px;width:276px;height:660px">${outline(276, 660, 4)}<div class="in"><h2>${T.free}</h2><p><span class="key">A</span>${T.join}</p>${button(`${icon('plus')}&ensp;${T.add}`).replace('padding', 'padding').replace('class="', 'style="padding:4px 18px 0 14px" class="')}</div></section>
  ${rule(T.wins, 226, 250)}${rule(T.map, 502, 410, map('#e4d7b0', '#6b3620', '#c99a55'))}${rule(T.friendly, 938, 316)}
  <div style="position:absolute;left:1376px;top:924px">${button(T.back)}<span style="display:inline-block;width:26px"></span>${button(T.start, 'main')}</div>`;

function arm(w) {
  if (w.state === 'out') return `<span class="arm">${w.text}</span>`;
  return `<span class="arm ${w.state}">${w.state === 'wait' ? `<u style="position:absolute;width:${w.loaded * 100}%"></u>` : ''}${icon(w.icon)}<span>${w.text}</span></span>`;
}
const strike = `<svg viewBox="0 0 60 24" preserveAspectRatio="none"><path d="${byHand([[0, 16], [20, 11], [40, 14], [60, 9]], 3)}" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>`;
const chip = (s, i) => `<div class="seat ${WEAPONS[i].state === 'out' ? 'out' : ''}" ${seat(s)}><i>${s.n}</i><em>${s.name}${WEAPONS[i].state === 'out' ? strike : ''}</em><span class="n num">${icon('hit')}${s.kills}</span>${arm(WEAPONS[i])}</div>`;
const line = () => `<header class="line"><div class="brass">${T.now}</div>${score(false)}${each(SEATS, chip)}</header>`;
const notice = (at) => `<div class="counter notice" style="${at}"><i class="bar"></i>${T.closing}</div>`;
const fight = () => `${table('fight')}${line()}${notice('left:716px;top:982px')}`;
const tally = () => `<table class="tally">${each(SEATS, (s) => `<tr ${seat(s)}><td><span class="chip">${s.n}</span>${s.name}</td><td class="num">${s.kills}</td></tr>`)}</table>`;
const tray = (at, inner) => `<main class="tray" style="${at}">${each(['a', 'b', 'c', 'd'], (c) => `<i class="corner ${c}"></i>`)}<div class="felt">${inner}</div></main>`;
const pause = () => `${table('fight', true)}${line()}${tray('left:580px;top:140px;width:760px;height:690px', `<h1 style="font-size:72px">${T.pause}</h1><div class="two"><div>${each(T.menu, (m, i) => button(m, i ? '' : 'main at', i ? '' : SEATS[0].color))}</div><div><h2>${T.hits}</h2>${tally()}</div></div>`)}`;

const phone = () => {
  const s = SEATS[0], p = PICKS[0];
  return `${table('table')}<header class="headline"><h1>${T.choose}</h1>${score(false)}${watch()}</header>
    <section class="place" ${seat(s, 'left:26px;top:74px;width:210px;height:300px')}>${pennant(s)}${photo(s.tank, '', 'stand').replace('class="', 'style="position:absolute;left:-10px;top:58px;width:236px" class="')}<div class="label" style="left:6px;top:196px">${TANKS[s.tank].name}${flag(s.team)}</div></section>
    ${each(p.offers, (o, k) => `<section class="place" style="left:${252 + k * 218}px;top:92px;width:204px;height:270px">${offer(o, k === p.at, s, 0).replace('style="top:0px"', 'style="top:0;height:262px"')}</section>`)}
    <svg class="threads" viewBox="0 0 915 412" style="width:915px;height:412px" fill="none" stroke-linecap="round">${thread(s.color, 'M176 206C240 200 232 64 330 59S424 64 432 75')}</svg>`;
};

const part = (title, x, y, inner) => `<section class="part" style="left:${x}px;top:${y}px"><h2>${title}</h2>${inner}</section>`;
const four = (main) => `<div class="set">${each(['', 'at', 'down', 'off'], (c, i) => `<div>${button(main ? T.start : T.back, `${main && c !== 'off' ? 'main ' : ''}${c}`, c === 'at' ? SEATS[0].color : '')}<small>${PARTS.states[i]}</small></div>`)}</div>`;
const strip = (i, y) => `<div style="position:absolute;top:${y}px;left:0;width:620px;height:50px"><div class="line" style="justify-content:flex-start;right:auto">${chip(SEATS[i], i)}</div></div>`;
const parts = () => `<div style="position:absolute;top:0;left:0;right:0;bottom:0;background:#d6caa9"></div>
  ${part(PARTS.button, 70, 50, `${four(true)}<div style="height:44px"></div>${four(false)}<p style="margin-top:14px;color:#7d150d;font-weight:700">${PARTS.noStart}</p>`)}
  ${part(PARTS.key, 70, 474, `<p class="hint"><span class="key">A</span><span class="key">${icon('on')}</span><span class="key">Start</span><span class="key">Leertaste</span></p>`)}
  ${part(PARTS.tag, 70, 604, `<div style="position:relative;height:250px">${each([0, 1, 2, 3], (i) => strip(i, i * 60))}</div>`)}
  ${part(PARTS.notice, 70, 896, `<div style="position:relative;height:80px;width:640px">${notice('left:0;top:0')}</div>`)}
  ${part(PARTS.card, 832, 50, `<div style="position:relative;width:350px;height:690px">${offer(PICKS[0].offers[1], false, SEATS[0], 0)}<small style="position:absolute;top:194px;color:#2a190c">${PARTS.states[0]}</small>${offer(PICKS[0].offers[0], true, SEATS[0], 262)}<small style="position:absolute;top:450px;color:#2a190c">${PARTS.states[1]}</small>${offer(PICKS[2].offers[1], false, SEATS[2], 500, `${pin(SEATS[2].color)}<div class="brass ready">${icon('tick')}&ensp;${T.ready}</div>`)}<small style="position:absolute;top:694px;color:#2a190c">Entschieden</small></div>`)}
  ${part(PARTS.bar, 832, 836, `<div style="position:relative;width:350px;margin-top:-10px">${board('t34', 0)}</div>`)}
  ${tray('left:1240px;top:56px;width:610px;height:384px', `<h2 style="font-size:46px;font-weight:900">${T.sure}</h2><p style="margin:16px 0 46px">${T.gone}</p><div style="display:flex">${button(T.keep, 'main at', SEATS[0].color).replace('class="', 'style="width:auto;height:64px;font-size:28px;margin:0 26px 0 0;padding:4px 40px 0 26px" class="')}${button(T.restart).replace('class="', 'style="width:auto;height:64px;margin:0;padding:4px 24px 0" class="')}</div>`)}
  ${part(PARTS.colours, 1250, 520, `<div class="set">${each([['#cdbd97', 'Karte'], ['#efd8ab', 'Holz'], ['#dcae49', 'Messing'], ['#4d2412', 'Rahmen'], ['#1d3b31', 'Filz']], ([c, n]) => `<div style="margin-right:18px"><div class="swatch" style="background:${c}"></div><small style="margin-top:14px">${n}</small></div>`)}</div>`)}
  ${part(PARTS.type, 1250, 740, `<h1>Vollkorn 0123</h1><p style="margin-top:14px">Alegreya Sans für Zeilen: Größe, Straße, Überzug.</p><p style="margin-top:18px;font:700 28px var(--title)" class="num">58 &nbsp;40 &nbsp;28 &nbsp;23 &nbsp;20</p>`)}`;

export { board, button, field, grain, holes, outline, pennant, pin, rule, score, seat, table, thread, watch };
export const pages = { pick, setup, fight, pause, parts, phone };
