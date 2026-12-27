/** The cutting mat of somebody who has built many models on it: grid and rulers, fine cuts, paint and glue */
import { COLS, ROWS } from '../core/map';
import { EDGE } from '../scene/parts';
import { hash, sheet } from './setting-util';

type G = CanvasRenderingContext2D;
/** Grey blue-green, lighter and calmer than the paint of any tank */
const MAT = '#6f8b8c', LINE = '232,240,226';
/** The paints that have dripped */
const PAINTS = ['146,52,40', '196,160,84', '214,214,204', '38,40,44', '72,88,56', '120,92,60', '56,84,120'];

function stain(g: G, n: number, x: number, y: number, r: number, color: string, alpha: number): void {
  // A blot with a torn edge and a darker rim where it dried
  g.beginPath();
  for (let i = 0; i <= 18; i++) {
    const a = (i / 18) * Math.PI * 2, k = r * (0.7 + hash(n, i % 18, 1) * 0.55);
    g.lineTo(x + Math.cos(a) * k, y + Math.sin(a) * k * 0.82);
  }
  g.closePath();
  g.fillStyle = `rgba(${color},${alpha})`; g.fill();
  g.strokeStyle = `rgba(${color},${alpha * 0.9})`; g.lineWidth = 0.014; g.stroke();
  for (let i = 0; i < 9; i++) {
    const a = hash(n, i, 2) * 7, far = r * (1.2 + hash(n, i, 3) * 2.2);
    g.beginPath(); g.arc(x + Math.cos(a) * far, y + Math.sin(a) * far, r * (0.04 + hash(n, i, 4) * 0.12), 0, 7); g.fill();
  }
}

export function paintMat(px: number): HTMLCanvasElement {
  const e = EDGE, wide = COLS + 2 * e, deep = ROWS + 2 * e, s = px / wide, { canvas, g } = sheet(px, Math.round(deep * s));
  g.scale(s, s); g.translate(e, e);
  g.fillStyle = MAT; g.fillRect(-e, -e, wide, deep);
  // Clouds of wear: paler where much has been wiped
  for (let i = 0; i < 90; i++) {
    const x = hash(i, 21) * COLS, y = hash(i, 22) * ROWS, r = 0.6 + hash(i, 23) * 2.4, k = g.createRadialGradient(x, y, 0, x, y, r);
    const tone = i % 2 ? '255,250,235' : '10,30,34';
    k.addColorStop(0, `rgba(${tone},0.055)`); k.addColorStop(1, `rgba(${tone},0)`);
    g.fillStyle = k; g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  // The printed grid: every tile, halves in the margin, rulers with numbers
  const line = (ax: number, ay: number, bx: number, by: number, w: number, alpha: number): void => {
    g.strokeStyle = `rgba(${LINE},${alpha})`; g.lineWidth = w;
    g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
  };
  for (let c = 0; c <= COLS; c++) line(c, 0, c, ROWS, c % 5 ? 0.014 : 0.026, c % 5 ? 0.2 : 0.34);
  for (let r = 0; r <= ROWS; r++) line(0, r, COLS, r, r % 5 ? 0.014 : 0.026, r % 5 ? 0.2 : 0.34);
  line(0, 0, ROWS, ROWS, 0.014, 0.22); line(0, ROWS, ROWS, 0, 0.014, 0.22); line(0, ROWS, ROWS * 1.73, 0, 0.012, 0.14);
  g.strokeStyle = `rgba(${LINE},0.2)`; g.lineWidth = 0.014;
  for (const r of [2, 3.5, 5]) { g.beginPath(); g.arc(COLS / 2, ROWS / 2, r, 0, 7); g.stroke(); }
  for (let i = 0; i <= COLS * 10; i++) {
    const l = i % 10 === 0 ? 0.22 : i % 5 === 0 ? 0.16 : 0.09;
    line(i / 10, -l - 0.04, i / 10, -0.04, 0.012, 0.6); line(i / 10, ROWS + 0.04, i / 10, ROWS + 0.04 + l, 0.012, 0.6);
  }
  for (let i = 0; i <= ROWS * 10; i++) {
    const l = i % 10 === 0 ? 0.22 : i % 5 === 0 ? 0.16 : 0.09;
    line(-l - 0.04, i / 10, -0.04, i / 10, 0.012, 0.6); line(COLS + 0.04, i / 10, COLS + 0.04 + l, i / 10, 0.012, 0.6);
  }
  g.fillStyle = `rgba(${LINE},0.7)`;
  g.font = '0.2px sans-serif'; g.textAlign = 'center';
  for (let c = 1; c < COLS; c++) { g.fillText(String(c), c, -0.32); g.fillText(String(c), c, ROWS + 0.46); }
  for (let r = 1; r < ROWS; r++) { g.fillText(String(r), -0.4, r + 0.07); g.fillText(String(r), COLS + 0.4, r + 0.07); }
  g.strokeStyle = `rgba(${LINE},0.55)`; g.lineWidth = 0.035; g.strokeRect(0, 0, COLS, ROWS);

  // Cuts of the knife: many short fine ones, in bundles where parts were trimmed
  g.lineCap = 'round';
  for (let i = 0; i < 80; i++) {
    const x = hash(i, 1) * COLS, y = hash(i, 2) * ROWS, a = hash(i, 3) * Math.PI, many = 3 + Math.floor(hash(i, 4) * 12);
    for (let k = 0; k < many; k++) {
      const n = i * 31 + k, turn = a + (hash(n, 5) - 0.5) * 0.7, l = 0.12 + hash(n, 6) ** 2 * 1.4;
      const sx = x + (hash(n, 7) - 0.5) * 1.3, sy = y + (hash(n, 8) - 0.5) * 1.3, bow = (hash(n, 9) - 0.5) * 0.12;
      g.strokeStyle = hash(n, 10) < 0.6 ? `rgba(224,240,232,${0.1 + hash(n, 11) * 0.22})` : 'rgba(8,24,28,0.25)';
      g.lineWidth = 0.006 + hash(n, 12) * 0.01;
      g.beginPath(); g.moveTo(sx, sy);
      g.quadraticCurveTo(sx + Math.cos(turn) * l * 0.5 - Math.sin(turn) * bow, sy + Math.sin(turn) * l * 0.5 + Math.cos(turn) * bow, sx + Math.cos(turn) * l, sy + Math.sin(turn) * l);
      g.stroke();
    }
  }
  // Paint and glue, most of it near the edges where one works
  for (let i = 0; i < 26; i++) {
    let x = hash(i, 31) * COLS, y = hash(i, 32) * ROWS;
    if (i % 3) { if (i % 2) x = x < COLS / 2 ? x * 0.2 : COLS - (COLS - x) * 0.2; else y = y < ROWS / 2 ? y * 0.2 : ROWS - (ROWS - y) * 0.2; }
    stain(g, i * 7, x, y, 0.06 + hash(i, 33) ** 2 * 0.3, PAINTS[i % PAINTS.length]!, 0.28 + hash(i, 34) * 0.3);
  }
  // Where a brush was drawn out
  for (let i = 0; i < 5; i++) {
    const x = 1 + hash(i, 41) * (COLS - 3), y = hash(i, 42) < 0.5 ? 0.4 + hash(i, 43) : ROWS - 0.4 - hash(i, 43), color = PAINTS[(i * 3 + 1) % PAINTS.length]!;
    for (let k = 0; k < 14; k++) {
      g.strokeStyle = `rgba(${color},${0.08 + hash(i, k) * 0.18})`; g.lineWidth = 0.012 + hash(i, k + 20) * 0.02;
      g.beginPath(); g.moveTo(x + hash(i, k + 40) * 0.2, y + k * 0.018); g.lineTo(x + 0.6 + hash(i, k + 60) * 0.7, y + k * 0.018 + (hash(i, 44) - 0.5) * 0.4); g.stroke();
    }
  }
  return canvas;
}
