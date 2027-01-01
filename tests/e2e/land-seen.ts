/**
 * How well things are seen on the paper maps, measured in the browser on the pixels that are really drawn (land.spec.ts). Colours are
 * compared in OKLab, where the same distance looks about equally different everywhere, as they are and as somebody sees them who mixes
 * up red and green.
 */
import { ARENAS } from '../../core/arenas';
import { KINDS } from '../../core/content';
import { COLS, ROWS } from '../../core/map';
import { TANK_IDS } from '../../core/roster';
import { arena } from '../../core/arenas';
import { drawn, drawnMissions } from '../../core/campaign/index';
import { COATED, GAMING } from '../../look/dress';
import { landOf } from '../../look/land';
import { heightOf, MARGIN, paintMap, paintWear } from '../../look/setting-table-map';
import { COLORS } from '../../app/state';

type Lab = [number, number, number];
const linear = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const lab = (r: number, g: number, b: number): Lab => {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
};
/** Eyes: as most see, without the red cones and without the green ones (Machado, Oliveira and Fernandes 2009, all of it) */
const EYES: Record<string, readonly number[]> = {
  usual: [1, 0, 0, 0, 1, 0, 0, 0, 1],
  'no red': [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  'no green': [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
};
const seen = (eye: readonly number[], r: number, g: number, b: number): Lab => {
  const at = (k: number): number => Math.max(0, Math.min(1, eye[k]! * r + eye[k + 1]! * g + eye[k + 2]! * b));
  return lab(at(0), at(3), at(6));
};
const hex = (c: string): [number, number, number] => [1, 3, 5].map((i) => linear(parseInt(c.slice(i, i + 2), 16) / 255)) as [number, number, number];

type Parts = readonly (readonly [color: string, share: number])[];
/** Tracks and everything in the dark below a tank, and what is on top of its paint */
const tank = (paint: string, ...more: Parts): Parts => [[paint, 0.75 - more.reduce((sum, [, part]) => sum + part, 0)], ['#22201e', 0.25], ...more];
/** The rings are as wide as their dark edges */
const ring = (color: string): Parts => [[color, 0.5], ['#17100a', 0.5]];
/** Everything that has to be seen, with its colours and how much of it has each: GAMING and CAMO in look/dress.ts, look/marks.ts, look/effects-geo.ts, look/foes.ts */
const PATCHES: Partial<Record<(typeof TANK_IDS)[number], Parts>> = { panzer4: [['#4f6134', 0.2], ['#7a4632', 0.15]], panther: [['#56622f', 0.2], ['#bfa160', 0.15]], cromwell: [['#1f201d', 0.25]], kv1: [['#4c5c38', 0.15]] };
export const THINGS: Record<string, Parts> = {
  ...Object.fromEntries(TANK_IDS.map((id) => [`tank ${id}`, tank(GAMING[id], ...(PATCHES[id] ?? []))])),
  ...Object.fromEntries(Object.entries(KINDS).flatMap(([id, k]) => ('paint' in k && k.paint ? [[`enemy ${id}`, tank(k.paint)]] : []))),
  ...Object.fromEntries(Object.entries(COATED).map(([id, c]) => [`coat ${id}`, tank(c)])),
  ...Object.fromEntries(COLORS.map((c, i) => [`ring ${i + 1}`, ring(c)])),
  shell: [['#d9a441', 0.4], ['#c6d0d8', 0.4], ['#14100c', 0.2]], mine: [['#4c5238', 1]], 'striped mines': [['#17181a', 0.5], ['#ffd21f', 0.5]], 'red barrel': [['#c81e14', 0.75], ['#3a1410', 0.15], ['#fff3d0', 0.1]], 'aim of an enemy': [['#ff2a10', 1]], 'blast ring': [['#e8861c', 1]],
};

/** A tile is so many pixels here: about what it has on a small phone, so what is too fine for one is not counted */
const TILE = 16, PATCH = 4;
export interface Result {
  key: string;
  /** By eye and thing: how far its colour is from the ground, where that is closest (but for one place in twenty) */
  apart: Record<string, Record<string, number>>;
  /** How much the lightness changes within a tile, where that is most (but for one tile in twenty) */
  busy: number;
}
export function measure(key: string, source: HTMLCanvasElement, free: (c: number, r: number) => boolean): Result {
  const w = Math.round((COLS + 2 * MARGIN) * TILE), h = Math.round((ROWS + 2 * MARGIN) * TILE), small = document.createElement('canvas');
  small.width = w; small.height = h;
  const g = small.getContext('2d', { willReadFrequently: true })!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(source, 0, 0, w, h);
  const { data } = g.getImageData(0, 0, w, h), eyes = Object.entries(EYES), ground = eyes.map((): Lab[] => []), rough: number[] = [], off = MARGIN * TILE;
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    if (!free(c, r)) continue;
    const light: number[] = [];
    // What is beside a thing is a patch of a quarter of a tile, not a single line or a grain of the paper
    for (let y = 0; y < TILE; y += PATCH) for (let x = 0; x < TILE; x += PATCH) {
      const sum: [number, number, number] = [0, 0, 0];
      for (let k = 0; k < PATCH * PATCH; k++) {
        const i = (Math.floor(off + r * TILE + y + Math.floor(k / PATCH)) * w + Math.floor(off + c * TILE + x + (k % PATCH))) * 4, rgb = [linear(data[i]! / 255), linear(data[i + 1]! / 255), linear(data[i + 2]! / 255)] as const;
        light.push(seen(EYES.usual!, ...rgb)[0]);
        rgb.forEach((v, n) => { sum[n]! += v / (PATCH * PATCH); });
      }
      eyes.forEach(([, eye], n) => ground[n]!.push(seen(eye, ...sum)));
    }
    const mean = light.reduce((a, b) => a + b, 0) / light.length;
    rough.push(Math.sqrt(light.reduce((a, b) => a + (b - mean) ** 2, 0) / light.length));
  }
  const low = (list: number[], part: number): number => Float32Array.from(list).sort()[Math.floor(list.length * part)]!;
  const apart = Object.fromEntries(eyes.map(([name, eye], n) => [name, Object.fromEntries(Object.entries(THINGS).map(([thing, parts]) => {
    const colors = parts.map(([color, share]) => [...seen(eye, ...hex(color)), share] as const);
    return [thing, low(ground[n]!.map((p) => colors.reduce((sum, [l, a, b, share]) => sum + share * Math.sqrt((p[0] - l) ** 2 + (p[1] - a) ** 2 + (p[2] - b) ** 2), 0)), 0.05)];
  }))]));
  return { key, apart, busy: low(rough, 0.95) };
}

/** Every drawn mission and every map of a battle */
export function all(px = 2048): { results: Result[]; slowest: number } {
  const wear = paintWear(px), canvas = document.createElement('canvas'), results: Result[] = [];
  canvas.width = px; canvas.height = heightOf(px);
  let slowest = 0;
  for (const [key, grid] of [...drawnMissions().map((n) => [String(n), drawn(n, 1)!.grid] as const), ...ARENAS.map((a, i) => [a.name, arena(i).grid] as const)]) {
    const land = landOf(key)!;
    for (const work = paintMap(canvas, land, wear); ;) {
      const from = performance.now(), { done } = work.next();
      slowest = Math.max(slowest, performance.now() - from);
      if (done) break;
    }
    results.push(measure(key, canvas, (c, r) => !grid[r * COLS + c]));
  }
  return { results, slowest };
}
