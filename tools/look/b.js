/** B, the drawing board: one large blueprint with a zone for everybody, the improvements lead to the part of the tank they change. */
import { BARS, PARTS, PICKS, SEATS, T, TANKS, TEAMS, WEAPONS } from './content.js';
import { byHand, each, flag, hash, icon, map, ring } from './draw.js';

const seat = (s) => `style="--seat:${s.color};--on:${s.on}"`;
const table = (name, dim = true) => `<img class="back" src="/assets/${name}.png" alt="">${dim ? '<div class="dim"></div>' : ''}`;
const tapes = each(['lt', 'rt', 'lb', 'rb'], (c) => `<div class="tape ${c}"></div>`);
const PEN = 'fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"';
/** Once around with the red pencil: a circle around a number, a flat ring around something wide */
const circled = (seed = 1) => `<svg class="loop" viewBox="-34 -32 68 64"><path d="${ring(25, 24, seed)}" ${PEN}/></svg>`;
function looped(seed = 2) {
  // A box with round corners, by hand
  const p = Array.from({ length: 34 }, (_, i) => { const a = -2.3 + (i / 33) * Math.PI * 2 * 1.06, c = Math.cos(a), s = Math.sin(a), k = (Math.abs(c) ** 5 + Math.abs(s) ** 5) ** -0.2; return [50 + c * k * (48 + (i / 33) * 2), 50 + s * k * (45 + (i / 33) * 5) + (hash(i, seed) - 0.5) * 2]; });
  return `<svg class="loop" viewBox="0 0 100 100" preserveAspectRatio="none"><path d="${byHand(p, 0.8, seed)}" ${PEN}/></svg>`;
}
const under = `<svg class="under" viewBox="0 0 100 12" preserveAspectRatio="none"><path d="${byHand([[0, 6], [30, 3], [60, 5], [100, 2]], 2)}" ${PEN}/></svg>`;
const cut = `<svg class="cut" viewBox="0 0 100 24" preserveAspectRatio="none"><path d="${byHand([[0, 15], [30, 11], [70, 13], [100, 8]], 3)}" ${PEN}/></svg>`;
/** From one value to the next, as a length is written in a drawing */
const span = '<svg viewBox="0 0 62 22" preserveAspectRatio="xMidYMid meet"><path d="M1 2v18M61 2v18M3 11h54" stroke="currentColor" stroke-width="2" fill="none"/><path d="M59 11l-13-6v12z" fill="currentColor"/></svg>';
const change = (o, red) => `<div class="change num">${o.before}${span}<b>${o.after}${red ? under : ''}</b></div>`;

/** Where in the side view an improvement is, in tiles, and where its number stands, in pixels of the drawing */
const FACTS = { tiger: [0.027, 0.936, 0.400], cromwell: [0.040, 0.601, 0.357], t34: [0.066, 0.477, 0.346], churchill: [0.040, 0.646, 0.357] };
function places(tank) {
  const [turret, muzzle, height] = FACTS[tank];
  return {
    magazine: [turret - 0.12, height + 0.04, 60, 17], reload: [turret + 0.2, height, 226, 17], rocket: [turret - 0.06, height + 0.09, 96, 17], straight: [turret - 0.06, height + 0.09, 96, 17],
    shell: [turret + muzzle * 0.7, height, 262, 17], bounce: [turret + muzzle * 0.95, height, 348, 28], armour: [0.47, 0.22, 340, 152], drive: [-0.46, 0.25, 17, 46], mine: [-0.5, 0.2, 17, 46], blast: [-0.5, 0.2, 17, 46], turn: [0.38, 0.1, 330, 152],
  };
}
/** k: how large, 1 is 384 x 176 points */
function drawing(s, p, k = 1) {
  const at = places(s.tank), chosen = p.taken ?? p.at, part = p.offers[chosen].part;
  const leads = each(p.offers, (o, i) => {
    const [x, y, qx, qy] = at[o.id], px = 6 + ((x + 0.64) / 1.64) * 372, py = 20 + ((0.603 - y) / 0.6355) * 144, on = i === chosen;
    const long = Math.hypot(px - qx, py - qy), sx = qx + ((px - qx) / long) * 15, sy = qy + ((py - qy) / long) * 15, ink = on ? 'var(--pencil)' : 'var(--chalk)';
    if (p.taken !== undefined && !on) return '';
    return `<path d="M${sx.toFixed(1)} ${sy.toFixed(1)}L${px.toFixed(1)} ${py.toFixed(1)}" stroke="${ink}" stroke-width="${on ? 3 : 2}"/><circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="4.5" fill="${ink}"/><circle cx="${qx}" cy="${qy}" r="15" fill="${on ? 'var(--pencil)' : 'var(--blue)'}" stroke="${ink}" stroke-width="2"/><text x="${qx}" y="${qy + 6.5}" text-anchor="middle" font-family="National Park" font-weight="700" font-size="19" fill="${on ? '#0f3055' : 'var(--chalk)'}">${i + 1}</text>`;
  });
  const mask = `url(/assets/side-${s.tank}-${part}.png)`;
  return `<div class="drawing" style="--k:${k}"><img src="/assets/side-${s.tank}.png" alt=""><i style="-webkit-mask-image:${mask};mask-image:${mask}"></i><svg class="leads" viewBox="0 0 384 176">${leads}</svg></div>`;
}
const who = (s, bot, more = '') => `<div class="who"><i>${s.n}</i>${bot ? T.bot : s.name}${more}</div>`;
const small = (s) => `<small>${TANKS[s.tank].name}${flag(s.team)}</small>`;
const offer = (o, i, at) => `<button class="pick offer ${at ? 'at' : ''}"><span class="ball">${i + 1}</span>${at ? circled(i + 3) : ''}<h2>${o.title}</h2><p>${o.line}</p>${change(o, at)}</button>`;
const taken = (o, i, it) => (it ? `<div class="pick offer at"><span class="ball">${i + 1}</span><h2>${o.title}</h2><p>${o.line}</p>${change(o)}<div class="ready">${icon('tick')}${T.ready}</div></div>`
  : `<div class="pick offer fallen"><span class="ball">${i + 1}</span><h2>${o.title}</h2>${cut}<p>${o.line}</p>${change(o)}</div>`);
const block = () => `<footer class="block"><span class="grow">${T.round}</span>${each(T.score, ([team, n]) => `<span>${flag(team)}${TEAMS[team]}<b class="num">${n}</b></span>`)}<span class="watch num">${icon('clock')}${T.clock}</span></footer>`;
const plan = (inner) => `<main class="plan">${tapes}<div class="frame">${inner}</div></main>`;

const pick = () => `${table('pick')}${plan(`<header class="head"><h1>${T.choose}</h1></header><div class="zones">${each(SEATS, (s, i) => {
  const p = PICKS[i];
  return `<section class="zone" ${seat(s)}>${who(s, false, small(s))}${drawing(s, p)}${each(p.offers, (o, k) => (p.taken === undefined ? offer(o, k, k === p.at) : taken(o, k, k === p.taken)))}</section>`;
})}</div>${block()}`)}`;

/** A scale from one to five: the thick part is what the tank has */
const scale = (n) => `<svg viewBox="0 0 150 22" preserveAspectRatio="none"><path d="M1 11h148${each([0, 1, 2, 3, 4, 5], (i) => `M${1 + i * 29.6} 5v12`)}" stroke="currentColor" stroke-width="2" fill="none" opacity=".75"/><path d="M1 11h${n * 29.6}" stroke="currentColor" stroke-width="10"/></svg>`;
const bars = (tank) => `<div class="bars">${each(BARS, (b, i) => `<span>${b}</span>${scale(TANKS[tank].bars[i])}`)}</div>`;
const field = (value, css = '', label = '', picture = '') => `<button class="pick field ${css}">${css ? looped(4) : ''}${label ? `<small>${label}</small>` : ''}${picture}${icon('back')}<span>${value}</span>${icon('on')}</button>`;
const button = (text, css = '') => `<button class="button ${css}">${text}${css.includes('at') ? looped(5) : ''}</button>`;
const lines = map('none', 'none', 'none').replace(/fill="none"/g, 'fill="none" stroke="#f1f7fd" stroke-width=".12"');
const setup = () => `${table('pick')}${plan(`<header class="head"><h1>${T.battle}</h1><span class="hint"><span class="key">${icon('back')}</span><span class="key">${icon('on')}</span>${T.change}</span></header>
  <div class="zones">${each(SEATS, (s, i) => `<section class="zone" ${seat(s)}>${who(s, i === 3)}${i === 3 ? `<button class="pick remove">${T.remove}</button>` : ''}<div class="views"><img src="/assets/side-${s.tank}.png" alt=""><img src="/assets/top-${s.tank}.png" alt=""></div>
    ${field(`<b class="name">${TANKS[s.tank].name}</b>`, i === 3 ? '' : 'at')}${field(`${flag(s.team)}${TEAMS[s.team]}`)}${i === 3 ? field(T.normal, '', T.level) : ''}${bars(s.tank)}</section>`)}
  <section class="zone vacant"><h2>${T.free}</h2><p><span class="key">A</span>${T.join}</p><button class="pick">${icon('plus')}${T.add}</button></section></div>
  <footer class="block">${field(T.wins[1], '', T.wins[0])}${field(T.map[1], '', T.map[0], lines)}${field(T.friendly[1], '', T.friendly[0])}<span class="go">${button(T.back)}&emsp;${button(T.start, 'main')}</span></footer>`)}`;

const load = (n) => `<svg class="load" viewBox="0 0 100 12" preserveAspectRatio="none"><path d="M1 1v10M99 1v10M1 6h98" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke" fill="none"/><path d="M1 6h${98 * n}" stroke="currentColor" stroke-width="6" vector-effect="non-scaling-stroke"/></svg>`;
function arm(w) {
  if (w.state === 'out') return `<span class="arm gone">${w.text}</span>`;
  return `<span class="arm ${w.state}">${icon(w.icon)}${w.text}${w.state === 'wait' ? load(w.loaded) : ''}</span>`;
}
const strike = `<svg viewBox="0 0 60 24" preserveAspectRatio="none"><path d="${byHand([[0, 16], [20, 11], [40, 14], [60, 9]], 3)}" ${PEN}/></svg>`;
const chip = (s, i) => `<div class="seat" ${seat(s)}><i>${s.n}</i><em>${s.name}${WEAPONS[i].state === 'out' ? strike : ''}</em><span class="n num">${icon('hit')}${s.kills}</span>${arm(WEAPONS[i])}</div>`;
const line = () => `<header class="line"><div>${T.now}</div><div>${each(T.score, ([team, n]) => `${flag(team)}<b>${n}</b>`)}</div>${each(SEATS, chip)}</header>`;
const notice = (text, at) => `<div class="notice" style="${at}"><div class="tape"></div>${icon('clock')}${text}</div>`;
const fight = () => `${table('fight', false)}${line()}${notice(T.closing, 'left:720px;top:990px')}`;
const tally = () => `<table class="tally">${each(SEATS, (s) => `<tr ${seat(s)}><td><span class="chip">${s.n}</span>${s.name}</td><td class="num">${s.kills}</td></tr>`)}</table>`;
const detail = (at, inner) => `<main class="detail" style="${at}">${tapes}<div class="frame"></div><div class="body">${inner}</div></main>`;
const row = (text, at) => `<button class="pick row ${at ? 'at' : ''}">${text}${at ? looped(6) : ''}</button>`;
const pause = () => `${table('fight')}${line()}${detail('left:560px;top:160px;width:800px;height:690px', `<h1>${T.pause}</h1><div class="two"><div>${each(T.menu, (m, i) => row(m, !i))}</div><div><h2>${T.hits}</h2>${tally()}${lines}</div></div>`)}`;

const phone = () => {
  const s = SEATS[0], p = PICKS[0];
  return `${table('pick-phone')}${plan(`<header class="head" ${seat(s)}><h1>${T.choose}</h1>${who(s, false, small(s))}</header><div class="zones"><section class="zone" ${seat(s)}>${drawing(s, p, 0.8)}<div class="offers">${each(p.offers, (o, k) => offer(o, k, k === p.at))}</div></section></div>${block()}`)}`;
};

const part = (title, x, y, inner) => `<section class="part" style="left:${x}px;top:${y}px"><h2>${title}</h2>${inner}</section>`;
const four = (main) => `<div class="set">${each(['', 'at', 'down', 'off'], (c, i) => `<div>${button(main ? T.start : T.back, `${main && (c === '') ? 'main ' : ''}${c}`)}<small>${PARTS.states[i]}</small></div>`)}</div>`;
const strip = (i, y) => `<div style="position:absolute;top:${y}px;left:0;width:620px;height:50px"><div class="line" style="justify-content:flex-start;right:auto">${chip(SEATS[i], i)}</div></div>`;
const parts = () => `<div style="position:absolute;top:0;left:0;right:0;bottom:0;background:var(--blue)"></div><div class="frame"></div>
  ${part(PARTS.button, 70, 64, `${four(true)}<div style="height:26px"></div>${four(false)}<p style="margin-top:16px;color:var(--pencil)">${PARTS.noStart}</p>`)}
  ${part(PARTS.key, 70, 436, `<p class="hint"><span class="key">A</span><span class="key">${icon('on')}</span><span class="key">Start</span><span class="key">Leertaste</span></p>`)}
  ${part(PARTS.tag, 70, 572, `<div style="position:relative;height:250px">${each([0, 1, 2, 3], (i) => strip(i, i * 60))}</div>`)}
  ${part(PARTS.notice, 70, 884, `<div style="position:relative;height:80px;width:640px">${notice(T.closing, 'left:0;top:6px')}</div>`)}
  ${part(PARTS.card, 826, 64, `<div style="width:404px">${offer(PICKS[0].offers[1], 1, false)}<small style="display:block;margin:10px 0 24px">${PARTS.states[0]}</small>${offer(PICKS[0].offers[0], 0, true)}<small style="display:block;margin:14px 0 24px">${PARTS.states[1]}</small>${taken(PICKS[2].offers[1], 1, true)}<small style="display:block;margin-top:14px">Entschieden</small></div>`)}
  ${part(PARTS.bar, 826, 802, `<div style="width:404px;margin-top:-10px">${bars('t34')}</div>`)}
  ${detail('left:1300px;top:70px;width:550px;height:372px', `<h2 style="font-size:46px">${T.sure}</h2><p style="margin:22px 0 46px">${T.gone}</p><div class="asks">${button(T.keep, 'at')}${button(T.restart)}</div>`)}
  ${part(PARTS.colours, 1290, 500, `<div class="set">${each([['#17426f', 'Blatt'], ['#f1f7fd', 'Linie'], ['#ff8d7c', 'Stift auf Blau'], ['#c5281c', 'auf Weiß']], ([c, n]) => `<div style="margin-right:14px"><div class="swatch" style="background:${c}"></div><small>${n}</small></div>`)}</div>`)}
  ${part(PARTS.type, 1290, 720, `<h1>National Park 0123</h1><p style="margin-top:14px">Barlow für Zeilen: Größe, Straße, Überzug.</p><p style="margin-top:18px;font:700 28px var(--title)">60 &nbsp;40 &nbsp;28 &nbsp;22 &nbsp;19</p>`)}`;

export const pages = { pick, setup, fight, pause, parts, phone };
