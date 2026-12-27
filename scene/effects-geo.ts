/** Small solid things of the effects, from code. Light and dark rim are painted into the vertices, so they look the same under any lamp. */
import { BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, ConeGeometry, CylinderGeometry, SphereGeometry, TorusGeometry, TubeGeometry, Vector3 } from 'three';

export const RIM = '#120f1c';
export interface Piece {
  g: BufferGeometry;
  color: string;
  /** Turned inside out: only what sticks out behind the others is seen, a dark rim */
  inside?: boolean;
  /** Shines by itself, no shading */
  flat?: boolean;
}

/** One geometry out of several. bake: paint the light into the colours, else normals are kept for a lit material. */
export function join(pieces: readonly Piece[], bake: boolean): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], light = new Vector3(-0.35, 1, -0.15).normalize(), n = new Vector3(), c = new Color();
  for (const { g, color, inside, flat } of pieces) {
    const one = g.index ? g.toNonIndexed() : g, p = one.getAttribute('position'), q = one.getAttribute('normal');
    for (let i = 0; i < p.count; i++) {
      // Two corners of every triangle change places for what is inside out
      const at = inside && i % 3 ? i + (i % 3 === 1 ? 1 : -1) : i;
      pos.push(p.getX(at), p.getY(at), p.getZ(at));
      nor.push(q.getX(at), q.getY(at), q.getZ(at));
      n.set(q.getX(at), q.getY(at), q.getZ(at));
      c.set(color);
      if (bake && !inside && !flat) {
        const lit = Math.max(0, n.dot(light));
        c.multiplyScalar(0.42 + 0.58 * lit).addScalar(0.3 * lit ** 24);
      }
      col.push(c.r, c.g, c.b);
    }
    if (one !== g) one.dispose();
    g.dispose();
  }
  const out = new BufferGeometry();
  out.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  if (!bake) out.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  out.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  return out;
}

const ball = (x: number, rx: number, ry: number, rz: number): BufferGeometry => new SphereGeometry(1, 12, 8).scale(rx, ry, rz).translate(x, 0, 0);
/** A cone or tube that lies along x, its wide end at from */
const along = (from: number, to: number, r0: number, r1: number, sides = 10): BufferGeometry =>
  new CylinderGeometry(r1, r0, to - from, sides).rotateZ(-Math.PI / 2).translate((from + to) / 2, 0, 0);

/** A pale metal pellet that looks along +x */
export const pellet = (): BufferGeometry => join([
  { g: ball(0, 0.27, 0.2, 0.2), color: RIM, inside: true },
  { g: ball(0, 0.21, 0.15, 0.15), color: '#e4ecf8' },
  { g: ball(0.03, 0.08, 0.04, 0.05).translate(-0.04, 0.13, -0.04), color: '#ffffff', flat: true },
], true);

/** A pointed dart with fins and a flame behind it */
export const dart = (): BufferGeometry => join([
  { g: along(-0.2, 0.16, 0.145, 0.145), color: RIM, inside: true },
  { g: along(0.1, 0.44, 0.145, 0.001), color: RIM, inside: true },
  { g: along(-0.16, 0.12, 0.095, 0.095), color: '#fff0d0' },
  { g: along(0.12, 0.38, 0.095, 0.001), color: '#e8402c' },
  { g: new CylinderGeometry(0.2, 0.2, 0.035, 3).rotateY(Math.PI / 2).scale(0.8, 1, 1).translate(-0.12, 0, 0), color: '#e8402c' },
  { g: new ConeGeometry(0.11, 0.4, 8).rotateZ(Math.PI / 2).translate(-0.37, 0, 0), color: '#ff7a1c', flat: true },
  { g: new ConeGeometry(0.06, 0.24, 6).rotateZ(Math.PI / 2).translate(-0.29, 0.05, 0), color: '#ffe680', flat: true },
], true);

/** A bottle cap, crimped all around, with something in it */
export function cap(): BufferGeometry {
  const crimp = (r: number, h: number, y: number): BufferGeometry => {
    const g = new CylinderGeometry(r * 0.9, r, h, 44, 1), p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getZ(i), p.getX(i)), far = Math.hypot(p.getX(i), p.getZ(i)) > 0.01 ? 1 + 0.06 * Math.cos(a * 11) : 1;
      p.setXYZ(i, p.getX(i) * far, p.getY(i), p.getZ(i) * far);
    }
    g.computeVertexNormals();
    return g.translate(0, y, 0);
  };
  const disc = (r: number, y: number): BufferGeometry => new CylinderGeometry(r, r, 0.02, 20).translate(0, y, 0);
  return join([
    { g: crimp(0.37, 0.17, 0.08), color: RIM, inside: true },
    { g: crimp(0.33, 0.13, 0.075), color: '#c0392b' },
    { g: disc(0.235, 0.145), color: '#ffe9b8' },
    { g: disc(0.17, 0.155), color: '#d8452e' },
    { g: new SphereGeometry(0.085, 10, 6).scale(1, 0.8, 1).translate(0, 0.165, 0), color: '#ffd9a0' },
  ], true);
}

/** Lies flat, is coloured like the beetle it was in */
export function spring(): BufferGeometry {
  const points = Array.from({ length: 49 }, (_, i) => { const a = (i / 48) * Math.PI * 8; return new Vector3(-0.3 + (i / 48) * 0.6 + Math.sin(a) * 0.05, Math.sin(a) * 0.13, Math.cos(a) * 0.13); });
  return join([{ g: new TubeGeometry(new CatmullRomCurve3(points), 80, 0.035, 5), color: '#ffffff' }], false);
}

/** The brass key from the back, lying flat */
export function key(): BufferGeometry {
  const brass = '#f0c24a', wing = (z: number): BufferGeometry => new TorusGeometry(0.11, 0.04, 6, 14).rotateX(Math.PI / 2).scale(0.85, 1, 1).translate(-0.14, 0, z);
  return join([
    { g: along(-0.12, 0.28, 0.04, 0.04, 8), color: brass },
    { g: along(0.18, 0.28, 0.065, 0.065, 8), color: brass },
    { g: wing(0.12), color: brass },
    { g: wing(-0.12), color: brass },
  ], false);
}
