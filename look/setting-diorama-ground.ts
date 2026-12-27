/** The earth of the diorama: one picture and one relief over the whole base, ruts and puddles in them, and the craters where INK is */
import { Color, type DataTexture } from 'three';
import { COLS, INK, ROWS } from '../core/map';
import { blend, clamp, dataTexture, fbm, Geo, hash, mix, noise, pixels, rgb, smooth, type P } from './setting-util';

/** How far the earth reaches beyond the tiles, up to the wooden rim */
export const SOIL = 0.4;
/** Water lies this deep in a crater */
export const WATER = -0.05;
const WIDE = COLS + 2 * SOIL, DEEP = ROWS + 2 * SOIL;

/** Where static grass grows, 0 to 1. The same for the picture of the ground and for the tufts. */
export function grassAt(x: number, z: number): number {
  const big = fbm(x * 0.42 + 11.3, z * 0.42 + 4.1, 3), fine = fbm(x * 2.3 + 31, z * 2.3 + 17, 2);
  // Outside of the field it grows thicker: there it disturbs nobody
  const out = x < 0 || z < 0 || x > COLS || z > ROWS ? 0.08 : 0;
  return smooth(0.58, 0.72, big + (fine - 0.5) * 0.35 + out);
}

/** Vehicles that drove through before: points to pass, half the distance of their two tracks, their width, and whether they are tracks or tyres */
const WAYS: readonly { at: readonly (readonly [number, number])[]; gauge: number; wide: number; chain: boolean }[] = [
  { at: [[-1, 12.6], [4, 11.4], [8, 12.8], [13, 12.2], [18, 9.4], [23, 8.8]], gauge: 0.34, wide: 0.2, chain: true },
  { at: [[2.6, -1], [3.4, 3], [2.2, 6.5], [4.4, 10], [4, 16]], gauge: 0.3, wide: 0.11, chain: false },
  { at: [[23, 2.2], [18.5, 1.6], [15, 3.8], [12.6, 7.4], [13.6, 11], [17, 13.8], [18, 16]], gauge: 0.34, wide: 0.2, chain: true },
  { at: [[-1, 1.8], [6, 1.2], [9.5, 2.6], [16, 7.2], [23, 6]], gauge: 0.3, wide: 0.11, chain: false },
];
/** Small puddles on the ground: x, z, radius */
const PUDDLES: readonly (readonly [number, number, number])[] = [[1.3, 4.4, 0.3], [8.9, 13.7, 0.36], [20.6, 13.4, 0.34], [12.9, 0.6, 0.3]];

/** A smooth way through the points (Catmull-Rom) */
function along(at: readonly (readonly [number, number])[], i: number, t: number): [number, number] {
  const p = (k: number) => at[Math.max(0, Math.min(at.length - 1, k))]!;
  const [a, b, c, d] = [p(i - 1), p(i), p(i + 1), p(i + 2)];
  const f = (j: 0 | 1) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t);
  return [f(0), f(1)];
}

/** Heights and darkness of the ruts, pressed into the two arrays */
function ruts(w: number, h: number, s: number, height: Float32Array, dark: Float32Array): void {
  for (const way of WAYS) {
    let far = 0;
    for (let i = 0; i < way.at.length - 1; i++) {
      const [ax, az] = way.at[i]!, [bx, bz] = way.at[i + 1]!, steps = Math.ceil(Math.hypot(bx - ax, bz - az) * s * 1.3);
      let [px, pz] = along(way.at, i, 0);
      for (let k = 1; k <= steps; k++) {
        const [x, z] = along(way.at, i, k / steps), dx = x - px, dz = z - pz, step = Math.hypot(dx, dz);
        px = x; pz = z; far += step;
        if (!step) continue;
        const nx = -dz / step, nz = dx / step;
        for (const side of [-1, 1]) {
          const half = way.wide / 2, count = Math.ceil((half + 0.07) * s);
          for (let j = -count; j <= count; j++) {
            const off = (j / count) * (half + 0.07), cx = Math.round((x + nx * (side * way.gauge + off) + SOIL) * s), cz = Math.round((z + nz * (side * way.gauge + off) + SOIL) * s);
            if (cx < 0 || cz < 0 || cx >= w || cz >= h) continue;
            const a = Math.abs(off), n = cz * w + cx;
            // Tracks leave bars across, tyres two grooves; both push a little earth to the sides
            const tread = way.chain ? ((far / 0.11) % 1 < 0.5 ? 1 : 0.35) : Math.abs(a - half * 0.45) < half * 0.22 ? 1 : 0.55;
            const fade = 0.15 + 0.7 * smooth(0.35, 0.65, noise(x * 0.8 + 5, z * 0.8 + side));
            const deep = a < half ? -0.6 * tread - 0.4 : 0.55 * (1 - (a - half) / 0.07);
            height[n] = deep * fade;
            dark[n] = a < half ? (0.35 + 0.65 * tread) * fade : -0.25 * fade;
          }
        }
      }
    }
  }
}

export interface Ground { colour: DataTexture; relief: DataTexture; rough: DataTexture }
export function paintGround(wide: number): Ground {
  const s = wide / WIDE, w = wide, h = Math.round(DEEP * s);
  const height = new Float32Array(w * h), dark = new Float32Array(w * h), wet = new Float32Array(w * h);
  ruts(w, h, s, height, dark);
  for (const [px, pz, r] of PUDDLES)
    for (let y = Math.max(0, Math.floor((pz - r * 2 + SOIL) * s)); y < Math.min(h, (pz + r * 2 + SOIL) * s); y++)
      for (let x = Math.max(0, Math.floor((px - r * 2 + SOIL) * s)); x < Math.min(w, (px + r * 2 + SOIL) * s); x++) {
        const tx = x / s - SOIL, tz = y / s - SOIL;
        const d = Math.hypot((tx - px) * 0.72, (tz - pz) * 1.25) / r + (fbm(tx * 3.1, tz * 3.1, 3) - 0.5) * 1.7;
        const n = y * w + x;
        wet[n] = Math.max(wet[n]!, smooth(1.35, 0.55, d));
      }
  const soil = rgb('#bcae94'), moist = rgb('#a2917a'), dust = rgb('#d3c6aa'), sod = rgb('#a19b74'), mud = rgb('#6a5a48');
  const speckle = new Float32Array(w * h);
  const colour = pixels(w, h, true, false, (x, y, out) => {
    const n = y * w + x, tx = x / s - SOIL, tz = y / s - SOIL;
    const large = fbm(tx * 0.33 + 3, tz * 0.33 + 9, 4), mid = fbm(tx * 1.7, tz * 1.7, 3), fine = noise(tx * 17, tz * 17), grain = hash(x, y);
    out[0] = soil[0]; out[1] = soil[1]; out[2] = soil[2];
    blend(out, moist, smooth(0.45, 0.72, large) * 0.8);
    blend(out, dust, smooth(0.5, 0.25, large) * 0.8 + smooth(0.55, 0.8, mid) * 0.3);
    blend(out, sod, grassAt(tx, tz) * 0.7);
    // Grit: single small stones, light and dark
    const grit = noise(tx * 11 + 40 + fine * 1.4, tz * 11 + 8 + mid * 1.4);
    const stone = smooth(0.74, 0.84, grit) * smooth(0.45, 0.6, mid);
    speckle[n] = stone * 0.7 + fine * 0.45 + mid * 1.1;
    let light = 1 + (fine - 0.5) * 0.14 + (grain - 0.5) * 0.09 + stone * (noise(tx * 4 + 90, tz * 4) - 0.45) * 0.45 + (noise(tx * 34, tz * 34) - 0.5) * 0.12;
    const d = dark[n]!;
    if (d > 0) blend(out, mud, d * 0.32);
    if (d < 0) light -= d * 0.4;
    const damp = wet[n]!;
    if (damp > 0) blend(out, mud, smooth(0, 0.45, damp) * 0.75);
    if (damp > 0.6) {
      // The sky in it, darker towards one bank
      const mirror = smooth(0.3, 0.7, fbm(tx * 2.2 + 7, tz * 2.2, 3));
      blend(out, [mix(92, 156, mirror), mix(86, 168, mirror), mix(74, 186, mirror)], smooth(0.6, 0.92, damp) * 0.92);
      light = mix(light, 1, damp);
    }
    out[0] *= light; out[1] *= light; out[2] *= light;
  });
  // The relief: ruts, lumps and grit, and nothing where water stands
  const relief = new Uint8Array(w * h * 4), rough = new Uint8Array(w * h * 4);
  const at = (x: number, y: number): number => {
    const n = y * w + x, calm = 1 - smooth(0.35, 0.65, wet[n]!);
    return (height[n]! * 1.6 + speckle[n]! * 1.1) * calm;
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, n = y * w + x;
      const dx = (at(Math.min(w - 1, x + 1), y) - at(Math.max(0, x - 1), y)) * 0.55, dy = (at(x, Math.min(h - 1, y + 1)) - at(x, Math.max(0, y - 1))) * 0.55;
      const l = 127.5 / Math.sqrt(dx * dx + dy * dy + 1);
      relief[i] = 127.5 - dx * l; relief[i + 1] = 127.5 - dy * l; relief[i + 2] = 127.5 + l; relief[i + 3] = 255;
      const r = mix(245, 18, smooth(0.5, 0.82, wet[n]!));
      rough[i] = rough[i + 1] = rough[i + 2] = r; rough[i + 3] = 255;
    }
  return { colour, relief: dataTexture(relief, w, h, false), rough: dataTexture(rough, w, h, false) };
}

const isInk = (grid: string, c: number, r: number): boolean => c >= 0 && r >= 0 && c < COLS && r < ROWS && Number(grid[r * COLS + c]) === INK;

/** How far a point of an ink tile is from dry land, with round corners */
export function shore(grid: string, x: number, z: number): number {
  const c = Math.floor(x), r = Math.floor(z), u = x - c, v = z - r, round = 0.13;
  const open = (dc: number, dr: number): boolean => !isInk(grid, c + dc, r + dr);
  let d = 1;
  if (open(-1, 0)) d = Math.min(d, u);
  if (open(1, 0)) d = Math.min(d, 1 - u);
  if (open(0, -1)) d = Math.min(d, v);
  if (open(0, 1)) d = Math.min(d, 1 - v);
  for (const dc of [-1, 1])
    for (const dr of [-1, 1]) {
      const du = dc < 0 ? u : 1 - u, dv = dr < 0 ? v : 1 - v;
      const a = open(dc, 0), b = open(0, dr);
      if (a && b && du < round && dv < round) d = Math.min(d, round - Math.hypot(round - du, round - dv));
      if (!a && !b && open(dc, dr)) d = Math.min(d, Math.hypot(du, dv));
    }
  return d;
}

const WHITE = new Color(1, 1, 1), MUD = new Color('#6e5d4b'), BED = new Color('#2f281f'), SILT = new Color('#9a7650');
const uv = (x: number, z: number): [number, number] => [(x + SOIL) / WIDE, (z + SOIL) / DEEP];

/** A flat piece of earth, or a sunk one */
function patch(geo: Geo, x0: number, z0: number, x1: number, z1: number, cuts: number, y: (x: number, z: number) => number, color: (x: number, z: number) => Color): void {
  const dx = (x1 - x0) / cuts, dz = (z1 - z0) / cuts, e = 0.02;
  const put = (x: number, z: number): void => {
    const h = y(x, z);
    let n: P = [0, 1, 0];
    if (cuts > 1) {
      const sx = (y(x + e, z) - y(x - e, z)) / (2 * e), sz = (y(x, z + e) - y(x, z - e)) / (2 * e), l = Math.hypot(sx, 1, sz);
      n = [-sx / l, 1 / l, -sz / l];
    }
    geo.point([x, h, z], n, ...uv(x, z), color(x, z));
  };
  for (let i = 0; i < cuts; i++)
    for (let j = 0; j < cuts; j++) {
      const a = x0 + i * dx, b = a + dx, c = z0 + j * dz, d = c + dz;
      put(a, c); put(a, d); put(b, d); put(a, c); put(b, d); put(b, c);
    }
}

/** Fills the earth for one desk, and the water of its craters */
export function shapeGround(grid: string, earth: Geo, water: Geo): void {
  const flat = () => 0, white = () => WHITE, tone = new Color();
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      if (!isInk(grid, c, r)) { patch(earth, c, r, c + 1, r + 1, 1, flat, white); continue; }
      const y = (x: number, z: number): number => {
        const d = shore(grid, clamp(x, c, c + 0.99999), clamp(z, r, r + 0.99999)) + (noise(x * 6 + 4, z * 6) - 0.5) * 0.05;
        // A low lip of thrown earth, then steeply down
        const lip = 0.04 * smooth(0, 0.025, d) * (1 - smooth(0.025, 0.07, d)) * (0.4 + 1.2 * noise(x * 7, z * 7));
        return lip - 0.19 * smooth(0.03, 0.17, d) - 0.04 * smooth(0.12, 0.45, d) * (0.6 + noise(x * 5, z * 5));
      };
      patch(earth, c, r, c + 1, r + 1, 14, y, (x, z) => {
        const d = shore(grid, clamp(x, c, c + 0.99999), clamp(z, r, r + 0.99999)) + (noise(x * 9, z * 9) - 0.5) * 0.04;
        return tone.copy(WHITE).lerp(MUD, smooth(-0.02, 0.02, d)).lerp(BED, smooth(0.06, 0.13, d));
      });
      // Brown where it is shallow
      patch(water, c, r, c + 1, r + 1, 6, () => WATER, (x, z) => {
        const d = shore(grid, clamp(x, c, c + 0.99999), clamp(z, r, r + 0.99999)) + (noise(x * 4, z * 4 + 9) - 0.5) * 0.12;
        return tone.copy(SILT).lerp(WHITE, smooth(0.04, 0.3, d));
      });
    }
  // The strip up to the rim of the base
  for (let i = 0; i < COLS; i++) { patch(earth, i, -SOIL, i + 1, 0, 1, flat, white); patch(earth, i, ROWS, i + 1, ROWS + SOIL, 1, flat, white); }
  for (let j = 0; j < ROWS; j++) { patch(earth, -SOIL, j, 0, j + 1, 1, flat, white); patch(earth, COLS, j, COLS + SOIL, j + 1, 1, flat, white); }
  for (const x of [-SOIL, COLS]) for (const z of [-SOIL, ROWS]) patch(earth, x, z, x + SOIL, z + SOIL, 1, flat, white);
}
