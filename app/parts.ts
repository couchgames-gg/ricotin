/**
 * Reusable map-table UI parts: wood grain textures (generated once), pennants, push-pins, brass plates, score pegboard,
 * tank plinth, dashed empty slots, key caps, player status tags, rating boards, notice banners, felt trays and threads.
 */
import type { TeamId } from '../core/roster';
import { flag, h, type Child } from './dom';
import { icon, type IconId } from './icons';

const NS = 'http://www.w3.org/2000/svg';

/** Deterministic hash so wood grain and hand-drawn outlines stay steady */
const hash = (i: number, j = 0): number => {
  const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

function grainUrl(color: string, n: number, seed: number): string {
  const paths = Array.from({ length: n }, (_, i) => {
    const y = (i + hash(i, seed)) * (190 / n), a = (hash(i, seed + 1) - 0.5) * 9;
    const w = (0.8 + hash(i, seed + 2) * 1.8).toFixed(1), o = (0.06 + hash(i, seed + 3) * 0.13).toFixed(2);
    return `<path d="M0 ${y.toFixed(1)}C130 ${(y + a).toFixed(1)} 180 ${(y - a).toFixed(1)} 260 ${(y + a / 2).toFixed(1)}S420 ${(y + a).toFixed(1)} 520 ${y.toFixed(1)}" stroke-width="${w}" opacity="${o}"/>`;
  }).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="520" height="190"><g fill="none" stroke="${color}">${paths}</g></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

let grainReady = false;
/** Generates wood grain CSS variables once per page load (never per frame). */
export function initLook(): void {
  if (grainReady || typeof document === 'undefined') return;
  grainReady = true;
  document.documentElement.style.setProperty('--grain', grainUrl('#c39a5e', 11, 1));
  document.documentElement.style.setProperty('--grain-dark', grainUrl('#c07a4c', 20, 5));
}

const linearChannel = (c: number): number => {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};

/** Contrasting text colour for a player colour on pennants and numbered tabs (always >= 4.5:1 WCAG contrast) */
export function onSeat(color: string): string {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (!m) return '#ffffff';
  const hex = m[1]!.length === 3 ? m[1]!.replace(/./g, '$&$&') : m[1]!;
  const lum = 0.2126 * linearChannel(parseInt(hex.slice(0, 2), 16))
    + 0.7152 * linearChannel(parseInt(hex.slice(2, 4), 16))
    + 0.0722 * linearChannel(parseInt(hex.slice(4, 6), 16));
  // #ffffff (L = 1) vs #090401 (L ≈ 0.0014): every sRGB colour reaches >= 4.52:1 with one of the two
  return 1.05 / (lum + 0.05) >= (lum + 0.05) / 0.0514 ? '#ffffff' : '#090401';
}

function svgEl(tag: string, attrs: Record<string, string | number>): SVGElement {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

/** A line drawn by hand: slight deterministic wobble through points */
function byHand(points: readonly (readonly [number, number])[], wobble = 2, seed = 1): string {
  const p = points.map(([x, y], i) => [x + (hash(i, seed) - 0.5) * wobble, y + (hash(i, seed + 9) - 0.5) * wobble] as const);
  return p.reduce((d, [x, y], i) => {
    if (!i) return `M${x.toFixed(1)},${y.toFixed(1)}`;
    const prev = p[i - 1]!;
    const mx = ((prev[0] + x) / 2).toFixed(1), my = ((prev[1] + y) / 2).toFixed(1);
    return `${d}Q${prev[0].toFixed(1)},${prev[1].toFixed(1)} ${mx},${my}${i === p.length - 1 ? `L${x.toFixed(1)},${y.toFixed(1)}` : ''}`;
  }, '');
}

/** Brass plate with slotted screws at both ends */
export function brass(css: string, ...content: Child[]): HTMLElement {
  return h('div', css ? `mt-brass ${css}` : 'mt-brass', ...content);
}

/** Brass clock plate whose inner .clock span is updated by tickClock() without rebuilding the screen. widest: it always has the room for that. */
export function watchPlate(text: string, widest = text): HTMLElement {
  const clock = h('span', 'clock', text);
  clock.dataset.widest = widest;
  return brass('mt-watch', icon('clock'), clock);
}

/** Dark mahogany pegboard showing team flags, win counts, and brass pegs in holes */
export function pegs(teams: readonly { team: TeamId; wins: number }[], need: number, taker?: TeamId | null): HTMLElement {
  const holes = Math.max(1, need), dense = teams.length * holes > 12;
  return h('div', dense ? 'mt-pegs dense' : 'mt-pegs', ...teams.map(({ team, wins }) =>
    h('span', taker === team ? 'mt-team team took' : 'mt-team team',
      flag(team),
      h('b', '', String(wins)),
      ...Array.from({ length: holes }, (_, i) => h('i', i < wins ? 'mt-hole in' : 'mt-hole')),
    )));
}

/** Dark mahogany nameplate under a tank, with optional team flag and tank name */
export function plinth(tankName: string, team: TeamId | null): HTMLElement {
  return h('div', 'mt-plinth', team ? flag(team) : null, h('span', '', tankName));
}

/** Player pennant on a brass pole: number and name in the player's colour */
export function pennant(seat: number, name: string, color: string): HTMLElement {
  const wrap = h('div', 'mt-pennant-wrap', h('div', 'mt-pole'), h('div', 'mt-pennant', h('i', '', String(seat + 1)), h('em', '', name)));
  wrap.style.setProperty('--seat', color);
  wrap.style.setProperty('--on', onSeat(color));
  return wrap;
}

/** Push-pin in the player's colour sitting in the corner of a selected or taken tile */
export function pin(color: string): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'mt-pin');
  svg.setAttribute('viewBox', '0 0 42 50');
  svg.setAttribute('aria-hidden', 'true');
  svg.append(
    svgEl('path', { d: 'M20 26l-6 22', stroke: '#4b4b4b', 'stroke-width': 3, 'stroke-linecap': 'round' }),
    svgEl('path', { d: 'M15 45l22 4', stroke: 'rgba(44,24,8,.35)', 'stroke-width': 4, 'stroke-linecap': 'round' }),
    svgEl('circle', { cx: 22, cy: 16, r: 14, fill: color, stroke: '#2a190c', 'stroke-width': 2.5 }),
    svgEl('path', { d: 'M14 12a9 9 0 0 1 8-5', fill: 'none', stroke: '#fff', 'stroke-width': 3.5, 'stroke-linecap': 'round', opacity: 0.85 }),
  );
  return svg;
}

/** Dashed grease-pencil outline showing where an unchosen tile stood */
export function emptySlot(w: number, hPx: number, seed: number): HTMLElement {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${w} ${hPx}`);
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  const d = byHand([[3, 4], [w / 3, 2], [w * 0.7, 5], [w - 3, 3], [w - 4, hPx / 2], [w - 2, hPx - 4], [w * 0.6, hPx - 1], [w * 0.3, hPx - 4], [3, hPx - 2], [2, hPx / 2], [3, 4]], 4, seed);
  svg.append(svgEl('path', { d, fill: 'none', stroke: '#5d4125', 'stroke-width': 3.2, 'stroke-linecap': 'round', 'stroke-dasharray': '14 10', opacity: 0.72 }));
  return h('div', 'mt-empty', svg);
}

/** Cream key cap for keyboard/controller hints */
export function keyCap(...content: Child[]): HTMLElement {
  return h('span', 'mt-key', ...content);
}

/** Dark mahogany rating board with brass pegs */
export function ratingBoard(rows: readonly { label: string; value: number; max?: number }[]): HTMLElement {
  return h('div', 'mt-board', ...rows.flatMap(({ label, value, max = 5 }) => [
    h('span', '', label),
    h('b', '', ...Array.from({ length: max }, (_, i) => h('i', i < value ? 'mt-hole in' : 'mt-hole'))),
  ]));
}

export interface TagWeapon { state: 'ready' | 'wait' | 'fly' | 'out'; text: string; icon?: IconId; loaded?: number }

/** Wooden player status tag with colour tab, hits and second-weapon badge */
export function playerTag(seat: number, name: string, color: string, hits: number, arm: TagWeapon): HTMLElement {
  const strike = arm.state === 'out' ? (() => {
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 60 24');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('aria-hidden', 'true');
    svg.append(svgEl('path', { d: byHand([[0, 16], [20, 11], [40, 14], [60, 9]], 3, 2), fill: 'none', stroke: 'currentColor', 'stroke-width': 4, 'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke' }));
    return svg;
  })() : null;
  const bar = arm.state === 'wait' ? (() => {
    const u = h('u');
    u.style.width = `${Math.round((arm.loaded ?? 0) * 100)}%`;
    return u;
  })() : null;
  const badge = h('span', arm.state === 'out' ? 'mt-arm' : `mt-arm ${arm.state}`, bar, arm.icon ? icon(arm.icon) : null, h('span', '', arm.text));
  const tag = h('div', arm.state === 'out' ? 'mt-tag out' : 'mt-tag',
    h('i', '', String(seat + 1)),
    h('em', '', name, strike),
    h('span', 'mt-hits', icon('hit'), String(hits)),
    badge);
  tag.style.setProperty('--seat', color);
  tag.style.setProperty('--on', onSeat(color));
  return tag;
}

/** Wooden notice banner with red-white striped edge */
export function noticeBanner(text: string): HTMLElement {
  return h('div', 'mt-tile mt-notice', h('i', 'mt-bar'), text);
}

/** Dark mahogany tray with brass corners and green felt interior */
export function feltTray(...content: Child[]): HTMLElement {
  return h('div', 'mt-tray',
    h('i', 'mt-corner a'), h('i', 'mt-corner b'), h('i', 'mt-corner c'), h('i', 'mt-corner d'),
    h('div', 'mt-felt', ...content));
}

/** Appends a three-layer player-coloured thread (shadow, dark ink casing, coloured yarn) to an SVG overlay */
export function appendThread(svg: SVGSVGElement, color: string, d: string): void {
  svg.append(
    svgEl('path', { d, transform: 'translate(3 7)', stroke: 'rgba(44,24,8,.28)', 'stroke-width': 5, fill: 'none', 'stroke-linecap': 'round' }),
    svgEl('path', { d, stroke: '#2a190c', 'stroke-width': 5.8, fill: 'none', 'stroke-linecap': 'round' }),
    svgEl('path', { d, stroke: color, 'stroke-width': 3.2, fill: 'none', 'stroke-linecap': 'round' }),
  );
}
