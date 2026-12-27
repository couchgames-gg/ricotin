/** Surfaces both settings use: wood, the blurred room around, ripples, and the dark at the foot of the blocks */
import { InstancedMesh, Matrix4, MeshBasicMaterial, PlaneGeometry, type DataTexture, type Group } from 'three';
import { BOOK, COLS, INK, ROWS, SUGAR } from '../core/map';
import { blend, canvasTexture, fbm, hash, heights, Kept, noise, normalMap, pixels, rgb, sheet, smooth, solid, type Rgb } from './setting-util';

/** Planed and oiled wood, the grain along u. The picture repeats in both directions. */
export function createWood(light: string, dark: string, n = 512): { colour: DataTexture; relief: DataTexture } {
  const a = rgb(light), b = rgb(dark), s = n / 8;
  const grain = heights(n, n, (x, y) => {
    const u = x / s, v = y / s;
    const bend = noise(u, v * 2, 8) * 1.6 + noise(u * 2, v * 4, 16) * 0.5;
    const ring = Math.abs(((v * 3 + bend * 1.8) % 1) - 0.5) * 2;
    const pore = smooth(0.62, 0.8, noise(u * 6, v * 32, 48 * 0 + 64));
    return smooth(0.1, 0.9, ring) * 0.65 + noise(u * 2, v * 24, 64) * 0.35 - pore * 0.45;
  });
  const colour = pixels(n, n, true, true, (x, y, out) => {
    const g = grain[y * n + x]!;
    out[0] = a[0]; out[1] = a[1]; out[2] = a[2];
    blend(out, b, 1 - smooth(-0.1, 0.9, g));
    const l = 0.92 + noise(x / s, y / s, 8) * 0.2 + (hash(x, y) - 0.5) * 0.08;
    out[0] *= l; out[1] *= l; out[2] *= l;
  });
  return { colour, relief: normalMap(grain, n, n, 1.2) };
}

/** A room far out of focus: soft patches of colour */
export function createRoom(colors: readonly string[], ground: string): DataTexture {
  const tones: Rgb[] = colors.map(rgb), back = rgb(ground), w = 192, h = 144;
  const blobs = Array.from({ length: 46 }, (_, i) => ({ x: hash(i, 1) * w, y: hash(i, 2) * h, r: 7 + hash(i, 3) * 20, c: tones[i % tones.length]! }));
  return pixels(w, h, true, false, (x, y, out) => {
    out[0] = back[0]; out[1] = back[1]; out[2] = back[2];
    for (const q of blobs) {
      const d = ((x - q.x) ** 2 + (y - q.y) ** 2) / (q.r * q.r);
      if (d < 1) blend(out, q.c, (1 - d) * (1 - d));
    }
  });
}

/** The normals of small waves */
export function createRipples(): DataTexture {
  const n = 128;
  return normalMap(heights(n, n, (x, y) => fbm(x / 16, y / 16, 3, 8) * 5), n, n, 1.4);
}

/** Splashes of wet mud around every crater, outside of its tiles */
function wetRim(g: CanvasRenderingContext2D, grid: string, mud: string): void {
  const ink = (c: number, r: number): boolean => c >= 0 && r >= 0 && c < COLS && r < ROWS && Number(grid[r * COLS + c]) === INK;
  for (let i = 0; i < grid.length; i++) {
    const c = i % COLS, r = Math.floor(i / COLS);
    if (!ink(c, r)) continue;
    for (const [dc, dr] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
      if (ink(c + dc, r + dr)) continue;
      for (let k = 0; k < 14; k++) {
        const t = hash(i, k, dc + 2 * dr), out = hash(i, k + 20, dc + 2 * dr) ** 2 * 0.2;
        const x = c + 0.5 + (dc ? dc * (0.48 + out) : t - 0.5), y = r + 0.5 + (dr ? dr * (0.48 + out) : t - 0.5);
        g.fillStyle = `rgba(${mud},${0.45 - out * 1.6})`;
        g.beginPath(); g.arc(x, y, 0.03 + hash(i, k + 40) * 0.09 * (1 - out * 3), 0, 7); g.fill();
      }
    }
  }
}

/**
 * A soft dark seam on the ground around everything that stands on it, painted anew when the grid changes.
 * color: "r,g,b". strength: of one of its five steps. mud: the colour of wet ground around the craters of INK, if there is any.
 */
export function createContact(kept: Kept, group: Group, color: string, strength: number, mud = '', rail = false): (grid: string) => void {
  const px = 40, rim = 0.5, { canvas, g } = sheet((COLS + 2 * rim) * px, (ROWS + 2 * rim) * px);
  const map = kept.keep(canvasTexture(canvas));
  const plane = new PlaneGeometry(COLS + 2 * rim, ROWS + 2 * rim).rotateX(-Math.PI / 2).translate(COLS / 2, 0.003, ROWS / 2);
  // One instance only: so it shares the program of the shade under the tanks
  const mesh = solid(new InstancedMesh(plane, new MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), 1), 'contact', group, false, false);
  mesh.setMatrixAt(0, new Matrix4());
  // Below everything else that is see-through: tracks and soot of others lie on top
  mesh.renderOrder = -1;
  return (grid) => {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.setTransform(px, 0, 0, px, rim * px, rim * px);
    g.fillStyle = `rgba(${color},${strength})`;
    // All blocks in one path per step, so that neighbours do not darken each other twice
    for (let k = 0; k < 5; k++) {
      const out = k * 0.035 + 0.012;
      g.beginPath();
      for (let i = 0; i < grid.length; i++) {
        const what = Number(grid[i]);
        if (what === BOOK || what === SUGAR) g.rect((i % COLS) - out, Math.floor(i / COLS) - out, 1 + 2 * out, 1 + 2 * out);
      }
      g.fill();
    }
    // The same seam inside of a rail around the whole field
    if (rail)
      for (let k = 0; k < 5; k++) {
        const out = k * 0.035 + 0.012;
        g.fillRect(0, 0, COLS, out); g.fillRect(0, ROWS - out, COLS, out);
        g.fillRect(0, out, out, ROWS - 2 * out); g.fillRect(COLS - out, out, out, ROWS - 2 * out);
      }
    if (mud) wetRim(g, grid, mud);
    map.needsUpdate = true;
  };
}
