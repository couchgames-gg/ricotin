/** A, the briefing: a folder on the table with one sheet for everybody and loose slips to choose from. */
import { BARS, PARTS, PICKS, SEATS, T, TANKS, TEAMS, WEAPONS } from './content.js';
import { byHand, each, flag, icon, map, photo } from './draw.js';

const seat = (s) => `style="--seat:${s.color};--on:${s.on}"`;
const WIRE = 'M9 24v32a8 8 0 0 0 16 0V13a11 11 0 0 0-22 0v48a15 15 0 0 0 0 0';
/** A paper clip in the colour of the player, half of it behind the paper */
const clip = (color) => `<svg class="clip" viewBox="0 0 34 82" aria-hidden="true"><g fill="none" stroke-linecap="round"><path d="${WIRE.split('v48')[0]}v44" transform="translate(3 1)" stroke="#25221d" stroke-width="8"/><path d="${WIRE.split('v48')[0]}v44" transform="translate(3 1)" stroke="${color}" stroke-width="4.5"/></g></svg>`;
const tab = (s, bot) => `<div class="tab"><i>${s.n}</i>${bot ? T.bot : s.name}</div>`;
const change = (o) => `<div class="change num">${icon(o.id)}<span class="was">${o.before}</span>${icon('arrow', 'to')}<b>${o.after}</b></div>`;
const offer = (o, at, s, more = '') => `<button class="slip offer ${at ? 'at' : ''}"><h2>${o.title}</h2><p>${o.line}</p>${change(o)}${at ? clip(s.color) : ''}${more}</button>`;
const score = () => `<div class="label">${each(T.score, ([team, n], i) => `<span class="${i ? '' : 'won'}">${flag(team)}${TEAMS[team]}<b>${n}</b></span>`)}</div>`;
const watch = () => `<div class="watch num">${icon('clock')}${T.clock}</div>`;
const print = (tank) => `<div class="print">${photo(tank)}</div>`;
const button = (text, css = '') => `<button class="button ${css}">${text}</button>`;
const field = (value, css = '', label = '', more = '') => `<button class="slip field ${css}">${label ? `<small>${label}</small>` : ''}${icon('back')}<span>${value}</span>${icon('on')}${more}</button>`;
const bars = (tank) => `<div class="bars">${each(BARS, (b, i) => `<span>${b}</span><b>${each([1, 2, 3, 4, 5], (n) => `<i class="${n <= TANKS[tank].bars[i] ? 'full' : ''}"></i>`)}</b>`)}</div>`;
const table = (name, dim = true) => `<img class="back" src="/assets/${name}.png" alt="">${dim ? '<div class="dim"></div>' : ''}`;

function pickSheet(s, i) {
  const p = PICKS[i], done = p.taken !== undefined;
  const offers = each(p.offers, (o, k) => (done && k !== p.taken ? '<div class="gone"></div>' : offer(o, !done && k === p.at, s, done ? `<div class="stamp" style="right:10px;bottom:-40px">${T.ready}</div>` : '')));
  return `<section class="sheet" ${seat(s)}>${tab(s)}<div class="of">${print(s.tank)}<div><div class="name">${TANKS[s.tank].name}</div>${flag(s.team)}</div></div>${offers}</section>`;
}
const pick = () => `${table('pick')}<main class="folder"><div class="section"><b>${T.round}</b></div><header class="top"><h1>${T.choose}</h1>${score()}${watch()}</header><div class="sheets">${each(SEATS, pickSheet)}</div></main>`;

function setupSheet(s, i) {
  const bot = i === 3;
  return `<section class="sheet ${bot ? 'bot' : ''}" ${seat(s)}>${tab(s, bot)}${bot ? `<button class="remove">${T.remove}</button>` : ''}<div class="big">${print(s.tank)}</div>
    ${field(`<b class="name">${TANKS[s.tank].name}</b>`, bot ? '' : 'at', '', bot ? '' : clip(s.color))}${field(`${flag(s.team)}${TEAMS[s.team]}`)}${bot ? field(T.normal, '', T.level) : ''}${bars(s.tank)}</section>`;
}
const setup = () => `${table('pick')}<main class="folder"><div class="section"><b>${T.wins.join(' ')}</b></div>
  <header class="top"><h1>${T.battle}</h1><span class="hint"><span class="key">${icon('back', 'cap')}</span><span class="key">${icon('on', 'cap')}</span>${T.change}</span></header>
  <div class="sheets" style="bottom:166px">${each(SEATS, setupSheet)}<section class="vacant"><h2>${T.free}</h2><p><span class="key">A</span>${T.join}</p><button class="slip">${icon('plus')}${T.add}</button></section></div>
  <div class="rules">${field(T.wins[1], '', T.wins[0])}${`<button class="slip field"><small>${T.map[0]}</small>${map('#e4d7b0', '#6b3620', '#c99a55')}${icon('back')}<span>${T.map[1]}</span>${icon('on')}</button>`}${field(T.friendly[1], '', T.friendly[0])}
  <div class="go">${button(T.back)}&ensp;${button(T.start, 'main')}</div></div></main>`;

const strike = `<svg class="strike" viewBox="0 0 60 26" preserveAspectRatio="none"><path d="${byHand([[0, 15], [16, 11], [32, 15], [46, 10], [60, 13]], 3)}" fill="none" stroke="#b3221b" stroke-width="4"/></svg>`;
function arm(w) {
  if (w.state === 'out') return `<span class="arm">${w.text}</span>`;
  return `<span class="arm ${w.state}">${w.state === 'wait' ? `<u style="width:${w.loaded * 100}%"></u>` : ''}${icon(w.icon)}${w.text}</span>`;
}
const chip = (s, i) => `<div class="who ${WEAPONS[i].state}" ${seat(s)}><i>${s.n}</i><em>${s.name}${WEAPONS[i].state === 'out' ? strike : ''}</em><span class="n">${icon('hit')}${s.kills}</span>${arm(WEAPONS[i])}</div>`;
const line = () => `<header class="line"><div>${T.now}</div><div>${each(T.score, ([team, n]) => `${flag(team)}<b>${n}</b>`)}</div>${each(SEATS, chip)}</header>`;
const notice = (text, at, sign = 'clock') => `<div class="notice" style="${at}">${icon(sign)}${text}</div>`;
const fight = () => `${table('fight', false)}${line()}${notice(T.closing, 'left:720px;bottom:22px')}`;
const tally = () => `<table class="tally">${each(SEATS, (s) => `<tr ${seat(s)}><td><span class="chip">${s.n}</span>${s.name}</td><td>${s.kills}</td></tr>`)}</table>`;
const pause = () => `${table('fight')}${line()}<main class="order"><h1>${T.pause}</h1><hr><div class="two"><div>${each(T.menu, (m, i) => button(m, i ? '' : 'main at'))}</div><div><h2>${T.hits}</h2>${tally()}</div></div><div class="roll"></div></main>`;

const phone = () => {
  const s = SEATS[0], p = PICKS[0];
  return `${table('pick-phone')}<main class="folder"><div class="section"><b>${T.round}</b></div><header class="top"><h1>${T.choose}</h1>${score()}${watch()}</header>
    <section class="sheet" ${seat(s)}>${tab(s)}<div class="of">${print(s.tank)}<div class="name">${TANKS[s.tank].name}</div>${flag(s.team)}</div><div class="offers">${each(p.offers, (o, k) => offer(o, k === p.at, s))}</div></section></main>`;
};

const part = (title, x, y, inner) => `<section class="part" style="left:${x}px;top:${y}px"><h2>${title}</h2>${inner}</section>`;
const four = (main) => `<div class="row">${each(['', 'at', 'down', 'off'], (c, i) => `<div>${button(main ? T.start : T.back, `${main && c !== 'off' ? 'main ' : ''}${c}`)}<small>${PARTS.states[i]}</small></div>`)}</div>`;
const parts = () => `<div class="wall"></div>
  ${part(PARTS.button, 70, 60, `${four(true)}<div style="height:28px"></div>${four(false)}<p style="margin-top:14px">${icon('cross').replace('icon', 'icon" style="display:inline-block;vertical-align:-7px;color:#8f1a14')} ${PARTS.noStart}</p>`)}
  ${part(PARTS.key, 70, 440, `<p class="hint"><span class="key">A</span><span class="key">${icon('on', 'cap')}</span><span class="key">Start</span><span class="key">Leertaste</span></p>`)}
  ${part(PARTS.tag, 70, 590, `<div style="position:relative;height:50px;width:760px"><div class="line" style="justify-content:flex-start;margin-left:-7px">${chip(SEATS[0], 0)}${chip(SEATS[3], 3)}</div></div><div style="position:relative;height:50px;width:760px;margin-top:14px"><div class="line" style="justify-content:flex-start;margin-left:-7px">${chip(SEATS[1], 1)}</div></div><div style="position:relative;height:50px;width:760px;margin-top:14px"><div class="line" style="justify-content:flex-start;margin-left:-7px">${chip(SEATS[2], 2)}</div></div>`)}
  ${part(PARTS.notice, 70, 850, `<div style="position:relative;height:70px;width:640px">${notice(T.closing, 'left:0;top:0')}</div>`)}
  ${part(PARTS.card, 800, 60, `<div class="row"><div style="width:372px">${offer(PICKS[0].offers[1], false, SEATS[0])}<small>${PARTS.states[0]}</small></div></div><div style="width:372px;margin-top:40px">${offer(PICKS[0].offers[0], true, SEATS[0])}</div><small style="display:block;margin-top:20px;color:#25221d">${PARTS.states[1]}</small><div style="width:372px;margin-top:20px">${offer(PICKS[2].offers[1], false, SEATS[2], `<div class="stamp" style="right:10px;bottom:-40px">${T.ready}</div>`)}</div><small style="display:block;margin-top:16px;color:#25221d">Entschieden</small>`)}
  ${part(PARTS.bar, 800, 862, `<div style="width:372px">${bars('t34')}</div>`)}
  <section class="order" style="left:1240px;top:60px;width:610px;height:390px"><h2 style="font-size:46px">${T.sure}</h2><hr><p>${T.gone}</p><div style="margin-top:44px">${button(T.keep, 'main at').replace('class="', 'style="display:inline-flex;width:auto;margin:0 28px 0 0;min-height:66px;padding-right:26px" class="')}${button(T.restart).replace('class="', 'style="display:inline-flex;width:auto;margin:0;padding-right:26px" class="')}</div><div class="roll"></div></section>
  ${part(PARTS.colours, 1240, 560, `<div class="row">${each([['#8fa898', 'Mappe'], ['#e7e1d1', 'Blatt'], ['#fdfbf5', 'Zettel'], ['#b3221b', 'Entschluss']], ([c, n]) => `<div style="margin-right:22px"><div class="swatch" style="background:${c}"></div><small>${n}</small></div>`)}</div>`)}
  ${part(PARTS.type, 1240, 770, `<h1>Courier Prime 0123</h1><p style="margin-top:10px">Libre Franklin für Zeilen: Größe, Straße, Überzug.</p><p style="margin-top:14px;font:700 27px var(--typed)">58 &nbsp;38 &nbsp;27 &nbsp;22 &nbsp;19</p>`)}`;

export const pages = { pick, setup, fight, pause, parts, phone };
