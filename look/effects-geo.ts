/** The solid things of the realistic looks: shell, anti-tank mine and what a tank comes apart into. White parts take the colour of the instance. */
import { BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, IcosahedronGeometry, LatheGeometry, TorusGeometry, Vector2 } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { join, type Piece } from '../scene/effects-geo';

/** A tube or cone along x, from radius r0 at from to r1 at to */
const along = (from: number, to: number, r0: number, r1: number, sides = 12): BufferGeometry =>
  new CylinderGeometry(r1, r0, to - from, sides).rotateZ(-Math.PI / 2).translate((from + to) / 2, 0, 0);
const disc = (r0: number, r1: number, y0: number, y1: number, sides = 28): BufferGeometry => new CylinderGeometry(r1, r0, y1 - y0, sides).translate(0, (y0 + y1) / 2, 0);

/**
 * An armour piercing shot that looks along +x: brass base and driving band, steel body with a long pointed nose.
 * Larger than in scale so that it can be followed, with a thin dark rim so that it is found on white sugar as well.
 */
export function shell(): BufferGeometry {
  const nose = (grow: number): BufferGeometry => {
    const points = [[0, 1], [0.04, 0.94], [0.08, 0.77], [0.12, 0.45], [0.15, 0]].map(([x, r]) => new Vector2(Math.max(0.001, r! * (0.058 + grow)), x! + grow * (x! / 0.15)));
    // The lathe turns around y, from the base up to the tip
    return new LatheGeometry(points.sort((a, b) => a.y - b.y), 14).rotateZ(-Math.PI / 2);
  };
  return join([
    { g: along(-0.182, 0.04, 0.071, 0.071), color: '#14100c', inside: true },
    { g: nose(0.013).translate(0.03, 0, 0), color: '#14100c', inside: true },
    { g: along(-0.17, -0.06, 0.056, 0.058), color: '#d9a441' },
    { g: along(-0.075, -0.035, 0.067, 0.067), color: '#f2c766' },
    { g: along(-0.04, 0.03, 0.058, 0.058), color: '#a9b4bd' },
    { g: nose(0).translate(0.03, 0, 0), color: '#c6d0d8' },
    { g: new CylinderGeometry(0.035, 0.035, 0.004, 10).rotateZ(Math.PI / 2).translate(-0.172, 0, 0), color: '#ffb04a', flat: true },
  ], true);
}

/** A German plate mine as seen on the desk: rimmed steel plate, pressure plate with its fuze, carrying handle and a painted ring */
export function mine(): BufferGeometry {
  return join([
    { g: disc(0.245, 0.235, 0, 0.045), color: '#4c5238' },
    { g: new TorusGeometry(0.222, 0.018, 8, 32).rotateX(Math.PI / 2).translate(0, 0.047, 0), color: '#8d9270' },
    { g: disc(0.205, 0.15, 0.045, 0.075), color: '#59603f' },
    { g: disc(0.138, 0.128, 0.075, 0.098), color: '#6b7250' },
    { g: new TorusGeometry(0.1, 0.012, 4, 28).rotateX(Math.PI / 2).scale(1, 0.35, 1).translate(0, 0.099, 0), color: '#e0b93a' },
    { g: disc(0.052, 0.042, 0.096, 0.125, 16), color: '#2b2d24' },
    { g: disc(0.022, 0.018, 0.125, 0.14, 8), color: '#b9bda4' },
    { g: new TorusGeometry(0.07, 0.014, 6, 12, Math.PI).rotateX(Math.PI / 2).translate(0, 0.03, 0.235), color: '#2b2d24' },
  ], false);
}

/** A broken piece of plate, brick, paper or sugar: a box, not quite regular */
export function chip(): BufferGeometry {
  const g = new BoxGeometry(1, 1, 1), p = g.getAttribute('position') as BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.35 * Math.sin(x * 17 + y * 29 + z * 43);
    p.setXYZ(i, x * k, y, z * k);
  }
  return g;
}

/** One of the small wooden cubes of a stack, its corners just broken */
export function cube(): BufferGeometry {
  return new RoundedBoxGeometry(1, 1, 1, 1, 0.08);
}

/** A clod of earth or a torn sandbag */
export function clod(): BufferGeometry {
  const g = new IcosahedronGeometry(0.6, 0), p = g.getAttribute('position') as BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.28 * Math.sin(x * 11 + y * 7 + z * 5);
    p.setXYZ(i, x * k, y * k, z * k);
  }
  g.computeVertexNormals();
  return g;
}

/** A road wheel lying on its side: rubber tyre, painted disc and hub with bolts */
export function wheel(): BufferGeometry {
  const pieces: Piece[] = [
    { g: new TorusGeometry(0.062, 0.022, 8, 20).rotateX(Math.PI / 2), color: '#3a3a3a' },
    { g: disc(0.052, 0.052, -0.012, 0.012, 20), color: '#e8e8e8' },
    { g: disc(0.02, 0.014, 0.012, 0.03, 10), color: '#ffffff' },
  ];
  for (let i = 0; i < 6; i++) pieces.push({ g: disc(0.006, 0.006, 0.012, 0.02, 6).translate(Math.cos(i) * 0.036, 0, Math.sin(i) * 0.036), color: '#9a9a9a' });
  return join(pieces, false);
}

/** A torn off run of four track links */
export function links(): BufferGeometry {
  const pieces: Piece[] = [];
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * 0.05, bend = (i - 1.5) * (i - 1.5) * 0.004;
    pieces.push({ g: new BoxGeometry(0.038, 0.016, 0.11).translate(x, bend, 0), color: '#ffffff' });
    pieces.push({ g: new BoxGeometry(0.012, 0.014, 0.095).translate(x, bend + 0.013, 0), color: '#c8c8c8' });
    pieces.push({ g: new BoxGeometry(0.02, 0.012, 0.016).translate(x + 0.025, bend, 0.04), color: '#909090' });
    pieces.push({ g: new BoxGeometry(0.02, 0.012, 0.016).translate(x + 0.025, bend, -0.04), color: '#909090' });
  }
  return join(pieces, false);
}

/** A round hatch with its hinge and handle */
export function hatch(): BufferGeometry {
  return join([
    { g: disc(0.072, 0.066, -0.01, 0.01, 18), color: '#ffffff' },
    { g: new TorusGeometry(0.058, 0.008, 6, 18).rotateX(Math.PI / 2).translate(0, 0.012, 0), color: '#d0d0d0' },
    { g: new BoxGeometry(0.035, 0.022, 0.05).translate(-0.072, 0.008, 0), color: '#777777' },
    { g: new BoxGeometry(0.04, 0.012, 0.01).translate(0.015, 0.02, 0), color: '#555555' },
  ], false);
}

/** The whole turret with its gun, blown off. Stands around 0/0/0. */
export function turret(): BufferGeometry {
  return join([
    { g: disc(0.135, 0.105, -0.05, 0.05, 12).scale(1.2, 1, 1), color: '#ffffff' },
    { g: disc(0.1, 0.1, -0.07, -0.05, 20), color: '#606060' },
    { g: new BoxGeometry(0.06, 0.07, 0.11).translate(0.16, -0.005, 0), color: '#d8d8d8' },
    { g: along(0.17, 0.46, 0.022, 0.018, 10), color: '#c4c4c4' },
    { g: along(0.44, 0.49, 0.03, 0.03, 10), color: '#666666' },
    { g: disc(0.048, 0.044, 0.05, 0.085, 14).translate(-0.04, 0, 0.035), color: '#e0e0e0' },
    { g: disc(0.032, 0.032, 0.085, 0.092, 12).translate(-0.04, 0, 0.035), color: '#333333' },
    { g: new BoxGeometry(0.07, 0.05, 0.14).translate(-0.17, 0.005, 0), color: '#bbbbbb' },
  ], false);
}
