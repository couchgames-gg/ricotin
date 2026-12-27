/** The camera of the 3D picture: it fits the desk into the room for any screen, and aiming is exact. */
import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { COLS, ROWS } from '../core/map';
import { AIM_Y, CORNERS, applyView, fitView, project, unproject } from '../scene/camera';

const SIZES = [[360, 780], [780, 360], [800, 600], [1280, 720], [1920, 1080], [2560, 1440], [5120, 1440], [500, 2000], [3000, 400]] as const;
const ROOMS = [{ left: 0, right: 0, top: 0, bottom: 0 }, { left: 0, right: 0, top: 46, bottom: 0 }, { left: 120, right: 20, top: 46, bottom: 90 }];
const CASES = SIZES.flatMap(([w, h]) => ROOMS.map((room) => ({ w, h, room, view: fitView(w, h, room) })));

describe('camera', () => {
  it('keeps the whole desk inside the room', () => {
    for (const { w, h, room, view } of CASES)
      for (const c of CORNERS) {
        const p = project(view, ...c);
        expect(p.x).toBeGreaterThan(room.left - 0.01);
        expect(p.x).toBeLessThan(w - room.right + 0.01);
        expect(p.y).toBeGreaterThan(room.top - 0.01);
        expect(p.y).toBeLessThan(h - room.bottom + 0.01);
      }
  });
  it('wastes nothing: touches two opposite sides and sits in the middle', () => {
    for (const { w, h, room, view } of CASES) {
      const at = CORNERS.map((c) => project(view, ...c));
      const left = Math.min(...at.map((p) => p.x)) - room.left, right = w - room.right - Math.max(...at.map((p) => p.x));
      const top = Math.min(...at.map((p) => p.y)) - room.top, bottom = h - room.bottom - Math.max(...at.map((p) => p.y));
      expect(Math.min(left + right, top + bottom)).toBeLessThan(0.01);
      expect(left).toBeCloseTo(right, 5);
      expect(top).toBeCloseTo(bottom, 5);
    }
  });
  it('goes from the desk to the picture and back', () => {
    for (const { view } of CASES)
      for (const [x, z] of [[0, 0], [COLS, ROWS], [3.25, 11.5], [COLS / 2, ROWS / 2]] as const) {
        const p = project(view, x, AIM_Y, z), back = unproject(view, p.x, p.y);
        expect(back.x).toBeCloseTo(x, 6);
        expect(back.z).toBeCloseTo(z, 6);
      }
  });
  it('shows large rows nearer: lower in the picture and wider', () => {
    const { view } = CASES[12]!, far = project(view, COLS, 0, 0), near = project(view, COLS, 0, ROWS);
    expect(near.y).toBeGreaterThan(far.y);
    expect(near.x).toBeGreaterThan(far.x);
  });
  it('is what the three.js camera shows', () => {
    const camera = new PerspectiveCamera();
    for (const { view } of CASES) {
      applyView(camera, view);
      for (const c of CORNERS) {
        const n = new Vector3(...c).project(camera), p = project(view, ...c);
        expect(((n.x + 1) / 2) * view.width).toBeCloseTo(p.x, 4);
        expect(((1 - n.y) / 2) * view.height).toBeCloseTo(p.y, 4);
        expect(Math.abs(n.z)).toBeLessThan(1);
      }
    }
  });
});
