/**
 * Whose tank is where: before a round and in its first moments the name of everybody at the table, with a line to their tank. Up to
 * four tanks start in one corner, closer together than their names are long, so the names stand below each other beside them.
 */
import { isOver } from './game';
import { h } from './dom';
import { initLook, onSeat } from './parts';
import { stage, toPage } from './picture';
import { colorOf, type State } from './state';

const box = document.getElementById('names')!, SVG = 'http://www.w3.org/2000/svg';
/** Seconds of a round in which they are still there: time to find it and drive off */
const STAY = 2.5;
/** The names are as tall as 5 % of the height with the gap between two, see style.css */
const APART = 0.05;

interface Name { seat: number; label: HTMLElement; dark: SVGLineElement; line: SVGLineElement; at: { x: number; y: number }; left: boolean }
let shown = '', all: Name[] = [], leaving = 0;
/** Milliseconds, a little more than in style.css */
const FADE = 600;
/** Nobody is left in the page who may have gone since */
function clear(): void {
  shown = '';
  all = [];
  box.replaceChildren();
}

function line(svg: SVGElement, color: string, width: number): SVGLineElement {
  const l = document.createElementNS(SVG, 'line');
  l.setAttribute('stroke', color);
  l.setAttribute('stroke-width', `${width}`);
  l.setAttribute('stroke-linecap', 'round');
  svg.append(l);
  return l;
}

/** The tanks of people, by seat: where they are in the picture */
function tanks(s: State) {
  return s.frame.tanks.filter((x) => x[1] < 0 && s.owners[-1 - x[1]]).map((x) => ({ seat: -1 - x[1], x: x[2], y: x[3] }));
}

function build(s: State): void {
  initLook();
  box.classList.add('table-ui');
  const svg = document.createElementNS(SVG, 'svg'), found = tanks(s);
  all = found.map(({ seat }) => {
    const color = colorOf(s, seat);
    const num = h('i', 'mt-name-num', String(seat + 1));
    num.style.background = color;
    num.style.color = onSeat(color);
    return { seat, label: h('span', 'mt-name-tag', num, s.visit!.name(s.owners[seat]!)), dark: line(svg, '#2a190c', innerHeight * 0.008), line: line(svg, '#f8ecd2', innerHeight * 0.004), at: { x: 0, y: 0 }, left: false };
  });
  box.replaceChildren(svg, ...all.map((n) => n.label));
  // Where most of a tile is, in pixels
  const from = toPage(5, 5), to = toPage(6, 5), tile = to.x - from.x, gap = innerHeight * APART, floor = document.getElementById('crew')!.offsetHeight;
  const boss = document.getElementById('boss')!, bossBottom = boss && !boss.hidden ? boss.getBoundingClientRect().bottom : 0;
  const top = Math.max(innerHeight * 0.16, bossBottom + innerHeight * 0.035);
  for (const left of [true, false]) for (const upper of [true, false]) {
    const here = found.filter((x) => x.x < 11 === left && x.y < 7.5 === upper);
    if (!here.length) continue;
    const spots = here.map((x) => ({ seat: x.seat, ...toPage(x.x, x.y) })).sort((a, b) => a.y - b.y || a.x - b.x);
    // Beside everybody who starts here, bots as well
    const near = s.frame.tanks.filter((x) => x[1] < 0 && x[2] < 11 === left && x[3] < 7.5 === upper).map((x) => toPage(x[2], x[3]).x);
    const x = left ? Math.max(...near) + tile * 1.3 : Math.min(...near) - tile * 1.3, half = ((spots.length - 1) * gap) / 2;
    const middle = Math.max(top + half, Math.min(innerHeight * 0.97 - floor - half, spots.reduce((sum, p) => sum + p.y, 0) / spots.length));
    spots.forEach((p, i) => { const n = all.find((o) => o.seat === p.seat)!; n.left = left; n.at = { x, y: middle - half + i * gap }; });
  }
  for (const { label, at, left } of all) label.style.transform = `translate(${at.x}px, ${at.y}px) translate(${left ? 0 : -100}%, -50%)`;
}

export function drawNames(s: State): void {
  const { frame } = s, before = frame.phase === 'card' || frame.phase === 'ready', begun = frame.phase === 'play' && frame.t < STAY;
  const on = !!stage && !!s.visit && document.body.classList.contains('couch') && s.screen === 'play' && !isOver(s.game) && (before || begun) && tanks(s).length > 1;
  box.classList.toggle('off', !on);
  if (!on) {
    leaving ||= window.setTimeout(clear, FADE);
    return;
  }
  clearTimeout(leaving);
  leaving = 0;
  const key = [frame.mission, frame.battle?.round, innerWidth, innerHeight, document.body.classList.contains('crowd'), s.visit!.revision, s.owners].join();
  // Somebody's tank may be gone already: the others keep their places
  if (key !== shown) { shown = key; build(s); }
  const now = new Map(tanks(s).map((x) => [x.seat, x]));
  for (const n of all) {
    const tank = now.get(n.seat);
    n.label.hidden = !tank;
    n.line.style.display = n.dark.style.display = tank ? '' : 'none';
    if (!tank) continue;
    const to = toPage(tank.x, tank.y);
    for (const l of [n.dark, n.line]) for (const [k, v] of [['x1', n.at.x], ['y1', n.at.y], ['x2', to.x], ['y2', to.y]] as const) l.setAttribute(k, v.toFixed(1));
  }
}
