/**
 * Drawn SVG icons for the map-table look: all twelve improvements and UI controls.
 * Arrows, ticks and weapons are always drawn here, never typed as symbols.
 */
import type { UpgradeId } from '../core/content';
import { halfOf, platesOf, type ShieldWay } from '../core/shield';
import { EGG, MISSILE, UPRIGHT } from '../look/plain';

const NS = 'http://www.w3.org/2000/svg';

type ElSpec = [tag: string, attrs: Record<string, string | number>];

const path = (d: string, extra: Record<string, string | number> = {}): ElSpec => ['path', { d, ...extra }];
const line = (d: string): ElSpec => path(d, { fill: 'none', stroke: 'currentColor', 'stroke-width': 4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
const full = (d: string): ElSpec => path(d, { fill: 'currentColor' });
const pointsOf = (pts: readonly (readonly [number, number])[], k = 1, dx = 0, dy = 0): string =>
  pts.map(([x, y]) => `${(x * k + dx).toFixed(1)},${(y * k + dy).toFixed(1)}`).join(' ');

const MISSILE_UP = MISSILE.map(([x, y]) => [y, -x] as const);
const BURST = Array.from({ length: 16 }, (_, i) => {
  const a = (i * Math.PI) / 8, r = i % 2 ? 11 : 21;
  return [24 + Math.sin(a) * r, 24 - Math.cos(a) * r] as const;
});

function polySpec(pts: readonly (readonly [number, number])[], k: number, x: number, y: number, deg = 0): ElSpec {
  return ['polygon', { points: pointsOf(pts, k), fill: 'currentColor', ...(x || y || deg ? { transform: `translate(${x} ${y})${deg ? ` rotate(${deg})` : ''}` } : {}) }];
}

const ICONS: Record<UpgradeId | 'arrow' | 'tick' | 'cross' | 'plus' | 'on' | 'back' | 'hit' | 'clock' | 'lower', readonly ElSpec[]> = {
  magazine: [
    full('M5 42V22c0-6 2.5-11 5-14 2.5 3 5 8 5 14v20zM19 42V22c0-6 2.5-11 5-14 2.5 3 5 8 5 14v20z'),
    path('M34 41V22c0-5.5 2-9.5 4-12.5 2 3 4 7 4 12.5v19z', { fill: 'none', stroke: 'currentColor', 'stroke-width': 2.5, 'stroke-dasharray': '4 3' }),
  ],
  drive: [
    line('M7 36a18 18 0 1 1 34 0M24 30l9-13'),
    full('M24 26a4.5 4.5 0 1 0 .01 0z'),
    line('M11 24l3 1.5M24 14v3'),
  ],
  armour: [
    full('M24 3l18 6v14c0 10-8 18-18 22C14 41 6 33 6 23V9z'),
    path('M24 11l10 3.5v8.5c0 6-4 11-10 14-6-3-10-8-10-14v-8.5z', { fill: 'none', stroke: 'var(--under, #efd8ab)', 'stroke-width': 3 }),
  ],
  reload: [
    line('M39 18A17 17 0 0 0 9 16M9 30a17 17 0 0 0 30 2'),
    full('M4 9l2 13 11-6zM44 39l-2-13-11 6z'),
    full('M19 31v-8c0-4 2.5-7 5-9 2.5 2 5 5 5 9v8z'),
  ],
  turn: [
    line('M10 34A17 17 0 1 1 38 34'),
    full('M3 28l7 14 7-11zM45 28l-7 14-7-11z'),
    full('M18 22h12v14H18z'),
  ],
  shell: [
    full('M17 16h12c7 0 12 4 15 8-3 4-8 8-15 8H17z'),
    line('M4 17h7M4 24h9M4 31h7'),
  ],
  bounce: [
    line('M43 6v36M8 8l31 16L16 36'),
    full('M5 41l15-1-7-12z'),
  ],
  mine: [
    line('M24 8a16 16 0 1 0 .01 0z'),
    full('M24 17a7 7 0 1 0 .01 0z'),
    line('M24 3v5M24 40v5M3 24h5M40 24h5'),
  ],
  blast: [
    ['polygon', { points: pointsOf(BURST), fill: 'currentColor' }],
    ['circle', { cx: 24, cy: 24, r: 5, fill: 'var(--under, #efd8ab)' }],
  ],
  straight: [polySpec(UPRIGHT, 100, 24, 24)],
  // Over the wall and down behind it
  launcher: [
    polySpec(EGG, 62, 34, 32),
    path('M6 27C8 5 30 1 34 14', { fill: 'none', stroke: 'currentColor', 'stroke-width': 3.5, 'stroke-linecap': 'round', 'stroke-dasharray': '1 6' }),
    full('M14 26h8v18h-8z'),
  ],
  // The same, with more of everything
  thrower: [
    polySpec(EGG, 62, 32, 32),
    path('M5 27C8 4 28 0 32 14', { fill: 'none', stroke: 'currentColor', 'stroke-width': 3.5, 'stroke-linecap': 'round', 'stroke-dasharray': '1 6' }),
    full('M7 30h5v-5h5v5h5v5h-5v5h-5v-5H7z'),
  ],
  rocket: [
    polySpec(MISSILE_UP, 88, 31, 17, 45),
    path('M21 29C12 36 20 42 8 43', { fill: 'none', stroke: 'currentColor', 'stroke-width': 3.5, 'stroke-linecap': 'round', 'stroke-dasharray': '1 6' }),
  ],
  homing: [
    polySpec(MISSILE_UP, 84, 30, 18, 45),
    path('M20 30C12 36 18 42 8 43', { fill: 'none', stroke: 'currentColor', 'stroke-width': 3.2, 'stroke-linecap': 'round', 'stroke-dasharray': '1 6' }),
    path('M10 18a11 11 0 0 1 11-11M14 21a7 7 0 0 1 7-7', { fill: 'none', stroke: 'currentColor', 'stroke-width': 3, 'stroke-linecap': 'round' }),
  ],
  charge: [
    ['polygon', { points: pointsOf(BURST), fill: 'currentColor' }],
    ['circle', { cx: 24, cy: 24, r: 9, fill: 'none', stroke: 'var(--under, #efd8ab)', 'stroke-width': 3 }],
    ['circle', { cx: 24, cy: 24, r: 4, fill: 'var(--under, #efd8ab)' }],
  ],
  loader: [
    line('M38 14A16 16 0 0 0 10 14M10 34a16 16 0 0 0 28 0'),
    full('M4 8l2 12 10-5zM44 40l-2-12-10 5z'),
    polySpec(UPRIGHT, 62, 24, 24),
  ],
  quiet: [
    full('M6 19h9l9-7v24l-9-7H6z'),
    line('M30 17c4 4 4 10 0 14M36 13c6 6 6 16 0 22'),
    path('M27 11l14 26', { fill: 'none', stroke: 'currentColor', 'stroke-width': 3.5, 'stroke-linecap': 'round' }),
  ],
  breaker: [
    full('M6 18h11c5 0 9 3 11 6-2 3-6 6-11 6H6z'),
    full('M31 7h11v11H31zM31 30h11v11H31z'),
    line('M28 24h14'),
  ],
  light: [
    line('M8 31l14-14 14 14M8 21l14-14 14 14'),
    line('M6 39h36'),
  ],
  arrow: [line('M5 24h36M29 11l13 13-13 13')],
  tick: [line('M8 26l11 11 21-27')],
  cross: [line('M11 11l26 26M37 11L11 37')],
  plus: [line('M24 8v32M8 24h32')],
  on: [line('M18 8l15 16-15 16')],
  back: [line('M30 8L15 24l15 16')],
  /** The four buttons of a controller, the lower one is meant */
  lower: [full('M24 27a10 10 0 1 0 .01 0z'), ...[[24, 9], [9, 24], [39, 24]].map(([cx, cy]): ElSpec => ['circle', { cx: cx!, cy: cy!, r: 5, fill: 'none', stroke: 'currentColor', 'stroke-width': 3 }])],
  hit: [line('M24 9a15 15 0 1 0 .01 0zM24 3v12M24 33v12M3 24h12M33 24h12')],
  clock: [line('M24 7a18 18 0 1 0 .01 0zM24 15v11l8 5')],
};

export type IconId = keyof typeof ICONS;

/** A tank from above that drives up, and where its shield is: from the same numbers as the rule. Dashed: only as an improvement. */
function shieldOf(way: ShieldWay): ElSpec[] {
  const turret = way === 'turret' ? 50 : 0, x = 24, y = 25, r = 20;
  const at = (a: number): string => `${(x + Math.sin(a) * r).toFixed(1)} ${(y - Math.cos(a) * r).toFixed(1)}`;
  const plates = platesOf(way).map((a): ElSpec => path(`M${at(a - halfOf(way))}A${r} ${r} 0 0 1 ${at(a + halfOf(way))}`, {
    fill: 'none', stroke: 'var(--shield, #1d62a8)', 'stroke-width': 5.5, ...(way === 'front' && { 'stroke-dasharray': '5 3.5' }), ...(turret && { transform: `rotate(${turret} ${x} ${y})` }),
  }));
  return [
    full('M13 15h5v22h-5zM30 15h5v22h-5z'),
    path('M18 17h12v18H18z', { fill: 'currentColor', opacity: 0.55 }),
    path('M22.4 10h3.2v10h-3.2zM24 19.5a6 6 0 1 0 .01 0z', { fill: 'currentColor', stroke: 'var(--under, #efd8ab)', 'stroke-width': 1.2, ...(turret && { transform: `rotate(${turret} ${x} ${y})` }) }),
    ...plates,
    // Left and right turn it
    ...(way === 'tank' ? [path('M9 27c-1 7 2 12 7 15M39 27c1 7-2 12-7 15', { fill: 'none', stroke: 'currentColor', 'stroke-width': 2.6 }), full('M9 21l-4.5 7.5h9zM39 21l-4.5 7.5h9z')] : []),
  ];
}
export const shieldIcon = (way: ShieldWay): SVGSVGElement => drawn(shieldOf(way), 'mt-shield', '2 1 44 46');

export const icon = (name: IconId, css = ''): SVGSVGElement => drawn(ICONS[name], css);
function drawn(specs: readonly ElSpec[], css: string, view = '0 0 48 48'): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', view);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', css ? `mt-icon ${css}` : 'mt-icon');
  for (const [tag, attrs] of specs) {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    svg.append(el);
  }
  return svg;
}
