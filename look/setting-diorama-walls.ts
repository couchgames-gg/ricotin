/** What BOOK is in the diorama: the remains of brick and plaster walls. Joined tiles are one wall, its faces are straight, its top is broken. */
import { BoxGeometry, Color, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Euler, Vector3, type Group } from 'three';
import { BOOK, COLS, ROWS } from '../core/map';
import { createWood } from './setting-surfaces';
import { blend, clamp, Geo, hash, heights, Kept, noise, normalMap, pixels, refill, rgb, smooth, solid, type P } from './setting-util';

/** Cells of the broken top along one tile */
const CELLS = 6;
/** Faces stay this far inside their tiles */
const IN = 0.012;
/** Height of one course of bricks */
const COURSE = 0.0786;
/** The face picture covers this many tiles along the wall and this height */
const LONG = 4, TALL = 0.63;

/** A face of the wall: bricks, and what is left of the plaster on them */
function facePictures(wide: number) {
  const w = wide, h = wide / 4, sx = w / LONG, sy = h / TALL;
  const mortar = rgb('#b4a78f'), bricks = [rgb('#98503a'), rgb('#a8603f'), rgb('#834433'), rgb('#ad6d4a')], plaster = rgb('#d3c6a6'), soot = rgb('#4a3c30');
  const bump = new Float32Array(w * h);
  const colour = pixels(w, h, true, true, (x, y, out) => {
    const u = x / sx, v = y / sy, course = Math.floor(v / COURSE), shift = (course % 2) * 0.125;
    const brick = Math.floor((u + shift) / 0.25) % (LONG * 4), inU = ((u + shift) % 0.25) / 0.25, inV = (v % COURSE) / COURSE;
    const joint = inU < 0.05 || inV < 0.14, grain = noise(u * 64, v * 64, 256), stain = noise(u * 8 + 3, v * 8, 32);
    out[0] = mortar[0]; out[1] = mortar[1]; out[2] = mortar[2];
    let z = 0.2 + grain * 0.2;
    if (!joint) {
      const c = bricks[Math.floor(hash(brick, course) * 4)]!;
      out[0] = c[0]; out[1] = c[1]; out[2] = c[2];
      blend(out, soot, smooth(0.55, 0.85, stain) * 0.4);
      z = 0.75 + grain * 0.35;
    }
    // Plaster in large flakes with torn edges
    const cover = noise(u * 2, v * 7, 8) * 0.65 + noise(u * 6 + 9, v * 17, 24) * 0.25 + noise(u * 24, v * 60, 96) * 0.1;
    const on = smooth(0.5, 0.52, cover);
    if (on > 0) {
      const tint = 1 + (noise(u * 4 + 1, v * 9, 16) - 0.5) * 0.22 + (grain - 0.5) * 0.08;
      blend(out, [plaster[0] * tint, plaster[1] * tint, plaster[2] * tint], on);
      z = z * (1 - on) + (1.5 + grain * 0.12) * on;
    }
    // Dirt thrown up at the foot, rain streaks from above
    blend(out, soot, smooth(0.13, 0, v + (grain - 0.5) * 0.08) * 0.65 + smooth(0.6, 0.85, noise(u * 16, v * 3, 64)) * 0.18);
    const l = 0.9 + grain * 0.2;
    out[0] *= l; out[1] *= l; out[2] *= l;
    bump[y * w + x] = z;
  });
  return { colour, relief: normalMap(bump, w, h, 1.3) };
}

/** The broken top from above: ends of bricks, mortar, crumbs of plaster. Two tiles by two. */
function topPictures(n: number) {
  const s = n / 2;
  const bump = heights(n, n, (x, y) => {
    const u = x / s, v = y / s, brick = (u + (Math.floor(v / 0.125) % 2) * 0.125) % 0.25, joint = brick < 0.014 || v % 0.125 < 0.014;
    return (joint ? 0 : 0.8) + noise(u * 40, v * 40, 64) * 0.7 + noise(u * 12, v * 12, 16) * 0.8;
  });
  const mortar = rgb('#c4bba6'), red = rgb('#9e6654'), dim = rgb('#84594b'), chalk = rgb('#dcd5c1');
  const colour = pixels(n, n, true, true, (x, y, out) => {
    const u = x / s, v = y / s, course = Math.floor(v / 0.125), shift = (course % 2) * 0.125;
    const brick = Math.floor((u + shift) / 0.25) % 8, joint = (u + shift) % 0.25 < 0.016 || v % 0.125 < 0.016;
    const c = joint ? mortar : hash(brick, course, 5) < 0.5 ? red : dim;
    out[0] = c[0]; out[1] = c[1]; out[2] = c[2];
    blend(out, mortar, smooth(0.42, 0.62, noise(u * 6, v * 6, 16)) * 0.92);
    blend(out, chalk, smooth(0.68, 0.74, noise(u * 10 + 5, v * 10, 32)));
    const l = 0.84 + noise(u * 40, v * 40, 64) * 0.34;
    out[0] *= l; out[1] *= l; out[2] *= l;
  });
  return { colour, relief: normalMap(bump, n, n, 1.1) };
}

export interface Walls { build(grid: string): void; low(low: boolean): void }

export function createWalls(group: Group, kept: Kept, rough: boolean): Walls {
  const face = facePictures(rough ? 512 : 1024), top = topPictures(rough ? 256 : 512);
  const timber = createWood('#d8c4a8', '#6a5038', 256);
  [face.colour, face.relief, top.colour, top.relief, timber.colour, timber.relief].forEach((t) => kept.keep(t));
  const sides = solid(new Mesh(new Geo().build(), new MeshStandardMaterial({ map: face.colour, normalMap: face.relief, vertexColors: true, roughness: 0.95 })), 'walls', group);
  const tops = solid(new Mesh(new Geo().build(), new MeshStandardMaterial({ map: top.colour, normalMap: top.relief, vertexColors: true, roughness: 1 })), 'wall-tops', group);
  const loose = solid(new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ map: top.colour, normalMap: top.relief, roughness: 0.95 }), 700), 'bricks', group) as InstancedMesh;
  const beams = solid(new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ map: timber.colour, normalMap: timber.relief, roughness: 0.85 }), 60), 'beams', group) as InstancedMesh;
  loose.frustumCulled = beams.frustumCulled = false;

  const m = new Matrix4(), q = new Quaternion(), e = new Euler(), at = new Vector3(), size = new Vector3(), tint = new Color();
  const BRICKS = ['#e0a088', '#f0b890', '#c89080', '#ffffff', '#e8dcc8'], white = new Color(1, 1, 1), shade = new Color(0.55, 0.52, 0.5), edge = new Color('#fff4de'), dip = new Color(0.72, 0.68, 0.66), deep = new Color(0.46, 0.43, 0.42);

  function put(mesh: InstancedMesh, x: number, y: number, z: number, sx: number, sy: number, sz: number, turn: number, tilt: number, color: string): void {
    if (mesh.count >= mesh.instanceMatrix.count) return;
    q.setFromEuler(e.set(0, turn, tilt));
    mesh.setMatrixAt(mesh.count, m.compose(at.set(x, y, z), q, size.set(sx, sy, sz)));
    mesh.setColorAt(mesh.count++, tint.set(color));
  }

  return {
    build(grid) {
      const wall = (c: number, r: number): boolean => c >= 0 && r >= 0 && c < COLS && r < ROWS && Number(grid[r * COLS + c]) === BOOK;
      /** More than half a tile away from every face */
      const inside = (i: number, j: number): boolean => [-3, 0, 3].every((di) => [-3, 0, 3].every((dj) => wall(Math.floor((i + di) / CELLS), Math.floor((j + dj) / CELLS))));
      /** Height of the cell, by its place among all cells. 0 outside of walls. */
      const high = (i: number, j: number): number => {
        if (!wall(Math.floor(i / CELLS), Math.floor(j / CELLS))) return 0;
        // Inside of a thick block the floor of a house has fallen in: the walls around it stand
        if (inside(i, j)) return 0.45 + hash(i, j, 12) * 0.022;
        const big = noise(i * 0.21 + 7, j * 0.21 + 3), small = hash(i, j, 11);
        const step = clamp(Math.floor((big - 0.28) * 7 + small * 0.9), 0, 3);
        return 0.47 + step * 0.04;
      };
      const side = new Geo(), lid = new Geo();
      loose.count = beams.count = 0;
      const step = 1 / CELLS;
      for (let r = 0; r < ROWS; r++)
        for (let c = 0; c < COLS; c++) {
          if (!wall(c, r)) continue;
          for (let a = 0; a < CELLS; a++)
            for (let b = 0; b < CELLS; b++) {
              const i = c * CELLS + a, j = r * CELLS + b, h = high(i, j);
              let x0 = c + a * step, x1 = x0 + step, z0 = r + b * step, z1 = z0 + step;
              const left = a === 0 && !wall(c - 1, r), right = a === CELLS - 1 && !wall(c + 1, r), back = b === 0 && !wall(c, r - 1), front = b === CELLS - 1 && !wall(c, r + 1);
              if (left) x0 += IN;
              if (right) x1 -= IN;
              if (back) z0 += IN;
              if (front) z1 -= IN;
              const rim = left || right || back || front;
              lid.quad([x0, h, z1], [x1, h, z1], [x1, h, z0], [x0, h, z0], [0, 1, 0], (p) => [p[0] / 2, p[2] / 2], rim ? edge : inside(i, j) ? deep : h < 0.5 ? dip : white);
              const faces: [boolean, number, P, P, P][] = [
                [left, high(i - 1, j), [x0, 0, z0], [x0, 0, z1], [-1, 0, 0]],
                [right, high(i + 1, j), [x1, 0, z1], [x1, 0, z0], [1, 0, 0]],
                [back, high(i, j - 1), [x1, 0, z0], [x0, 0, z0], [0, 0, -1]],
                [front, high(i, j + 1), [x0, 0, z1], [x1, 0, z1], [0, 0, 1]],
              ];
              for (const [outer, next, p0, p1, n] of faces) {
                const from = outer ? 0 : next;
                if (from >= h) continue;
                side.quad([p0[0], from, p0[2]], [p1[0], from, p1[2]], [p1[0], h, p1[2]], [p0[0], h, p0[2]], n,
                  (p) => [(n[0] ? p[2] * -n[0] : p[0] * n[2]) / LONG, p[1] / TALL], white, from ? white : shade);
              }
            }
          // Loose bricks on top, crumbs that hug the foot, now and then a beam
          for (let k = 0; k < 3; k++) {
            const x = c + 0.2 + hash(c, r, k) * 0.6, z = r + 0.2 + hash(c, r, k + 20) * 0.6;
            const h = high(Math.floor(x * CELLS), Math.floor(z * CELLS));
            if (hash(c, r, k + 30) < 0.7) put(loose, x, Math.min(h + 0.022, 0.578), z, 0.21, 0.055, 0.1, hash(c, r, k + 40) * 7, (hash(c, r, k + 50) - 0.5) * 0.25, BRICKS[Math.floor(hash(c, r, k + 60) * 5)]!);
          }
          for (const [dc, dr] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
            if (wall(c + dc, r + dr)) continue;
            for (let k = 0; k < 4; k++) {
              const n = dc * 3 + dr * 5 + k * 17, run = 0.08 + hash(c, r, n) * 0.84, big = 0.025 + hash(c, r, n + 1) * 0.04;
              const out = 0.5 - IN + 0.02 - big / 2;
              put(loose, c + 0.5 + (dc ? dc * out : run - 0.5), big * 0.3, r + 0.5 + (dr ? dr * out : run - 0.5), big, big * 0.7, big, hash(c, r, n + 2) * 0.5, 0, BRICKS[Math.floor(hash(c, r, n + 3) * 5)]!);
            }
          }
          const down = wall(c, r + 1) || wall(c, r - 1), across = wall(c - 1, r) || wall(c + 1, r);
          if (hash(c, r, 70) < 0.3 && (down || across)) {
            const turn = (down && !across ? Math.PI / 2 : 0) + (hash(c, r, 71) - 0.5) * 0.35;
            put(beams, c + 0.5, 0.572, r + 0.5, 0.82, 0.045, 0.085, turn, (hash(c, r, 72) - 0.5) * 0.05, hash(c, r, 73) < 0.5 ? '#8a6244' : '#6a4a32');
          }
        }
      refill(sides, side);
      refill(tops, lid);
      for (const mesh of [loose, beams]) {
        mesh.visible = mesh.count > 0;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    },
    low(low) { loose.castShadow = beams.castShadow = !low; },
  };
}
