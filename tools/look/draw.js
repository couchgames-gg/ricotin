/** What every direction draws with. All pictures are SVG written here, the tanks are the models of the game (see tanks.mjs). */
import { MAP } from './content.js';

const poly = (points, css = '') => `<polygon points="${points.map((p) => p.join(',')).join(' ')}" ${css}/>`;
const line = (d) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`;
const full = (d) => `<path d="${d}" fill="currentColor"/>`;
/** The same outlines as around the tanks, look/plain.ts */
const UPRIGHT = [[0, -0.21], [0.075, -0.09], [0.075, 0.07], [0.155, 0.17], [0.155, 0.2], [0.05, 0.18], [-0.05, 0.18], [-0.155, 0.2], [-0.155, 0.17], [-0.075, 0.07], [-0.075, -0.09]];
const MISSILE = [[0.2, 0], [0.12, 0.055], [0.02, 0.055], [-0.07, 0.15], [-0.13, 0.15], [-0.1, 0.055], [-0.19, 0.075], [-0.19, -0.075], [-0.1, -0.055], [-0.13, -0.15], [-0.07, -0.15], [0.02, -0.055], [0.12, -0.055]].map(([x, y]) => [y, -x]);
const placed = (points, k, x, y, turn = 0) => `<g transform="translate(${x} ${y}) rotate(${turn})">${poly(points.map(([a, b]) => [+(a * k).toFixed(1), +(b * k).toFixed(1)]), 'fill="currentColor"')}</g>`;
const burst = Array.from({ length: 16 }, (_, i) => { const a = (i * Math.PI) / 8, r = i % 2 ? 11 : 21; return [+(24 + Math.sin(a) * r).toFixed(1), +(24 - Math.cos(a) * r).toFixed(1)]; });

const ICONS = {
  magazine: full('M5 42V22c0-6 2.5-11 5-14 2.5 3 5 8 5 14v20zM19 42V22c0-6 2.5-11 5-14 2.5 3 5 8 5 14v20z') + '<path d="M34 41V22c0-5.5 2-9.5 4-12.5 2 3 4 7 4 12.500v19z" fill="none" stroke="currentColor" stroke-width="2.5" stroke-dasharray="4 3"/>',
  drive: line('M7 36a18 18 0 1 1 34 0M24 30l9-13') + full('M24 26a4.5 4.5 0 1 0 .01 0z') + line('M11 24l3 1.500M24 14v3'),
  armour: full('M24 3l18 6v14c0 10-8 18-18 22C14 41 6 33 6 23V9z') + '<path d="M24 11l10 3.5v8.5c0 6-4 11-10 14-6-3-10-8-10-14v-8.5z" fill="none" stroke="var(--under)" stroke-width="3"/>',
  reload: line('M39 18A17 17 0 0 0 9 16M9 30a17 17 0 0 0 30 2') + full('M4 9l2 13 11-6zM44 39l-2-13-11 6z') + full('M19 31v-8c0-4 2.5-7 5-9 2.5 2 5 5 5 9v8z'),
  turn: line('M10 34A17 17 0 1 1 38 34') + full('M3 28l7 14 7-11zM45 28l-7 14-7-11z') + full('M18 22h12v14H18z'),
  shell: full('M17 16h12c7 0 12 4 15 8-3 4-8 8-15 8H17z') + line('M4 17h7M4 24h9M4 31h7'),
  bounce: line('M43 6v36M8 8l31 16L16 36') + full('M5 41l15-1-7-12z'),
  mine: line('M24 8a16 16 0 1 0 .01 0z') + full('M24 17a7 7 0 1 0 .01 0z') + line('M24 3v5M24 40v5M3 24h5M40 24h5'),
  blast: poly(burst, 'fill="currentColor"') + '<circle cx="24" cy="24" r="5" fill="var(--under)"/>',
  straight: placed(UPRIGHT, 100, 24, 24),
  rocket: placed(MISSILE, 88, 31, 17, 45) + '<path d="M21 29C12 36 20 42 8 43" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-dasharray="1 6"/>',
  tick: line('M8 26l11 11 21-27'), cross: line('M11 11l26 26M37 11L11 37'), plus: line('M24 8v32M8 24h32'), on: line('M18 8l15 16-15 16'), back: line('M30 8L15 24l15 16'),
  arrow: line('M5 24h36M29 11l13 13-13 13'), up: full('M24 12l14 20H10z'), down: full('M24 36l14-20H10z'), hit: line('M24 9a15 15 0 1 0 .01 0zM24 3v12M24 33v12M3 24h12M33 24h12'), clock: line('M24 7a18 18 0 1 0 .01 0zM24 15v11l8 5'),
};
export const icon = (name, css = '') => `<svg class="icon ${css}" viewBox="0 0 48 48" aria-hidden="true">${ICONS[name]}</svg>`;
export const flag = (team, css = '') => `<img class="flag ${css}" src="/assets/flag-${team}.png" alt="">`;
export const photo = (tank, css = '', kind = 'photo') => `<img class="tank ${css}" src="/assets/${kind}-${tank}.png" alt="">`;

/** A quarter circle and so on would be a picture of its own: the map as plain squares in two colours */
export const map = (paper, block, cube, css = 'map') => `<svg class="${css}" viewBox="-0.5 -0.5 23 16" aria-hidden="true"><rect x="-0.5" y="-0.5" width="23" height="16" fill="${paper}"/>${MAP.flatMap((row, y) => [...row].map((c, x) => (c === '0' ? '' : `<rect x="${x}" y="${y}" width="1.03" height="1.03" fill="${c === '1' ? block : cube}"/>`))).join('')}</svg>`;

/** The same chance every time */
export const hash = (i, j = 0) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
export const each = (list, f, between = '') => list.map(f).join(between);
/** A drawn picture as a background: url(...) */
export const asUrl = (svg) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
/** A line drawn by hand: wobbles a little around the way through the points */
export function byHand(points, wobble = 2, seed = 1) {
  const p = points.map(([x, y], i) => [x + (hash(i, seed) - 0.5) * wobble, y + (hash(i, seed + 9) - 0.5) * wobble]);
  return p.reduce((d, [x, y], i) => (i ? `${d}Q${p[i - 1].map((v) => v.toFixed(1))} ${((p[i - 1][0] + x) / 2).toFixed(1)},${((p[i - 1][1] + y) / 2).toFixed(1)}${i === p.length - 1 ? `L${x.toFixed(1)},${y.toFixed(1)}` : ''}` : `M${x.toFixed(1)},${y.toFixed(1)}`), '');
}
/** A ring that does not close exactly, once around and a bit more */
export const ring = (rx, ry, seed = 1, around = 1.12) => byHand(Array.from({ length: 26 }, (_, i) => { const a = -2 + (i / 25) * Math.PI * 2 * around, k = 1 + (i / 25) * 0.07; return [Math.cos(a) * rx * k, Math.sin(a) * ry * k]; }), Math.min(rx, ry) * 0.06, seed);
