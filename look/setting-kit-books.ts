/** What BOOK is on the desk: hardbacks lying flat, cloth boards, paper edges and a little gilt */
import { BoxGeometry, Color, Mesh, MeshStandardMaterial, type DataTexture, type Group, type Texture } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { boxesOf } from './setting-boxes';
import { BOOK } from '../core/map';
import { HEIGHT } from '../scene/parts';
import { blend, Geo, hash, heights, Kept, noise, normalMap, pixels, place, refill, rgb, solid } from './setting-util';

/** Cloth of the books: dull and dark, so that nothing is mistaken for a tank */
const COVERS = ['#8c2f36', '#2b4f78', '#b07a2a', '#6d3454', '#a94f28', '#37426e', '#7a2430'];
const IN = 0.012, BOARD = 0.085;

/** Woven linen: only shades of white, the colour comes from the book */
function linen(n: number): { colour: DataTexture; relief: DataTexture } {
  const thread = n / 64;
  const bump = heights(n, n, (x, y) => {
    const u = x / thread, v = y / thread, over = (Math.floor(u) + Math.floor(v)) % 2;
    return (over ? Math.sin((u % 1) * Math.PI) : Math.sin((v % 1) * Math.PI)) * 0.7 + noise(x / 3, y / 24, 256) * 0.9 + noise(x / 24, y / 3, 256) * 0.9;
  });
  const colour = pixels(n, n, true, true, (x, y, out) => {
    const l = 190 + bump[y * n + x]! * 22 + (noise(x / 32, y / 32, n / 32) - 0.5) * 60 + (hash(x, y) - 0.5) * 24;
    out[0] = out[1] = out[2] = l;
  });
  return { colour, relief: normalMap(bump, n, n, 0.8) };
}
/** The cut side of the pages: many sheets on top of each other. v goes up through the block. */
function leaves(): DataTexture {
  const paper = rgb('#e8dcbc'), shade = rgb('#a8956f');
  return pixels(128, 128, true, true, (x, y, out) => {
    out[0] = paper[0]; out[1] = paper[1]; out[2] = paper[2];
    blend(out, shade, (y % 4 === 0 ? 0.45 : 0) + hash(y, 3) * 0.3 + (noise(x / 16, y / 2, 8) - 0.5) * 0.3 + (y % 32 < 1 ? 0.4 : 0));
  });
}

export interface Books { build(grid: string): void; low(low: boolean): void }

export function createBooks(group: Group, kept: Kept, mirror: Texture): Books {
  const cloth = linen(256), sheets = kept.keep(leaves());
  kept.keep(cloth.colour); kept.keep(cloth.relief);
  const covers = solid(new Mesh(new Geo().build(), new MeshStandardMaterial({ map: cloth.colour, normalMap: cloth.relief, vertexColors: true, roughness: 0.82 })), 'books', group);
  const pages = solid(new Mesh(new Geo().build(), new MeshStandardMaterial({ map: sheets, vertexColors: true, roughness: 0.9, emissive: '#2a2014' })), 'pages', group);
  const gilt = solid(new Mesh(new Geo().build(), new MeshStandardMaterial({ vertexColors: true, metalness: 0.85, roughness: 0.32, envMap: mirror })), 'gilt', group, false, true);
  const GOLD = new Color('#e0bd6c'), PAPER = new Color('#ffffff'), LABEL = new Color('#d9ccaa'), INKED = new Color('#3a2a20');

  return {
    build(grid) {
      const cover = new Geo(), block = new Geo(), gold = new Geo();
      for (const b of boxesOf(grid).filter((box) => box.what === BOOK)) {
        const color = new Color(COVERS[(b.c * 3 + b.r * 5 + b.w) % COVERS.length]);
        const worn = color.clone().lerp(new Color('#d8c8b0'), 0.28);
        const x0 = b.c + IN, x1 = b.c + b.w - IN, z0 = b.r + IN, z1 = b.r + b.h - IN, w = x1 - x0, d = z1 - z0, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
        // A wide book turns its spine to the back, a deep one to the left
        const lying = b.w >= b.h && b.w > 1;
        const slab = (geo: Geo, sx: number, sy: number, sz: number, x: number, y: number, z: number, radius: number, tone: Color, edge: Color, uv: number): void =>
          geo.add(new RoundedBoxGeometry(sx, sy, sz, 2, radius), place(x, y, z), tone, uv, edge);
        // RoundedBoxGeometry gives every face 0 to 1, so the weave is scaled by the size
        const weave = Math.max(1, Math.max(w, d) / 2);
        for (const y of [BOARD / 2, HEIGHT - BOARD / 2]) slab(cover, w, BOARD, d, mx, y, mz, 0.02, color, worn, weave);
        const spine = 0.11, mid = HEIGHT / 2, tall = HEIGHT - 2 * BOARD + 0.02;
        if (lying) slab(cover, w, tall, spine, mx, mid, z0 + spine / 2, 0.035, color, color, weave);
        else slab(cover, spine, tall, d, x0 + spine / 2, mid, mz, 0.035, color, color, weave);
        // The pages sit a little back behind the boards
        const set = 0.04, px0 = lying ? x0 + set : x0 + spine, px1 = x1 - set, pz0 = lying ? z0 + spine : z0 + set, pz1 = z1 - set;
        const sides = new BoxGeometry(px1 - px0, HEIGHT - 2 * BOARD, pz1 - pz0);
        const uv = sides.getAttribute('uv');
        for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 3);
        block.add(sides, place((px0 + px1) / 2, mid, (pz0 + pz1) / 2), PAPER);
        // On the top: the groove beside the spine, a label with its title, gilt lines
        const long = lying ? w : d, across = lying ? d : w, y = HEIGHT + 0.0015;
        const on = (geo: Geo, a0: number, a1: number, c0: number, c1: number, up: number, tone: Color): void => {
          const [ax, bx, az, bz] = lying ? [x0 + a0, x0 + a1, z0 + c0, z0 + c1] : [x0 + c0, x0 + c1, z0 + a0, z0 + a1];
          geo.quad([ax, y + up, bz], [bx, y + up, bz], [bx, y + up, az], [ax, y + up, az], [0, 1, 0], (p) => [p[0] / 2, p[2] / 2], tone);
        };
        on(cover, 0.03, long - 0.03, 0.17, 0.215, 0, color.clone().multiplyScalar(0.55));
        for (const at of [0.09, 0.16, long - 0.2, long - 0.13]) on(gold, at, at + 0.028, 0.03, 0.155, 0.001, GOLD);
        const c0 = 0.33, c1 = across - 0.14, half = Math.min(1.05, long * 0.27), m = long / 2;
        if (c1 - c0 < 0.25) continue;
        const t = 0.022;
        for (const [a, bb, c, dd] of [[0.14, long - 0.14, c0 - 0.06, c0 - 0.06 + t], [0.14, long - 0.14, c1 + 0.04, c1 + 0.04 + t], [0.14, 0.14 + t, c0 - 0.04, c1 + 0.04], [long - 0.14 - t, long - 0.14, c0 - 0.04, c1 + 0.04]] as const) on(gold, a, bb, c, dd, 0, GOLD);
        const cm = (c0 + c1) / 2, high = Math.min(0.2, (c1 - c0) / 2);
        on(cover, m - half, m + half, cm - high, cm + high, 0.0005, LABEL);
        // Letters as small strokes of different widths, two words in two lines
        for (const [row, size, fill] of [[-0.45, 0.075, 0.82], [0.4, 0.045, 0.55]] as const) {
          let at = m - half * fill, k = 0;
          while (at < m + half * fill) {
            const wide = 0.03 + hash(b.c, b.r, k) * 0.06;
            if (hash(b.r, k, b.c) > 0.16) on(cover, at, Math.min(at + wide, m + half * fill), cm + row * high - size / 2, cm + row * high + size / 2, 0.001, INKED);
            at += wide + 0.022; k++;
          }
        }
      }
      refill(covers, cover);
      refill(pages, block);
      refill(gilt, gold);
    },
    low(low) { covers.castShadow = !low; },
  };
}
