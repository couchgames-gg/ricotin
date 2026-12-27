/** Geometry of the desk: blocks with rounded corners and edges, collected into one mesh with colours per corner */
import { BufferGeometry, Color, Float32BufferAttribute } from 'three';

export type V3 = readonly [number, number, number];
/** Where a point of the surface lies on the texture */
export type Uv = (x: number, y: number, z: number) => readonly [number, number];
export interface Paint { top: Color; side: Color; /** The rounded edge, which catches the light */ edge: Color }
/** A footprint on the desk */
export interface Area { x0: number; z0: number; x1: number; z1: number }

export const paint = (top: string, side = top, edge = top): Paint => ({ top: new Color(top), side: new Color(side), edge: new Color(edge) });
/** Top down, two tiles of the desk per picture */
export const flatUv: Uv = (x, y, z) => [(x + y) / 2, (z + y) / 2];

/** Points around a footprint with rounded corners, each with the direction that leads outwards */
function outline({ x0, z0, x1, z1 }: Area, r: number): { x: number; z: number; nx: number; nz: number }[] {
  const out = [], corners = [[x1 - r, z1 - r], [x0 + r, z1 - r], [x0 + r, z0 + r], [x1 - r, z0 + r]] as const;
  for (let c = 0; c < 4; c++)
    for (let i = 0; i <= 3; i++) {
      const a = ((c + i / 3) * Math.PI) / 2, nx = Math.cos(a), nz = Math.sin(a);
      out.push({ x: corners[c]![0] + nx * r, z: corners[c]![1] + nz * r, nx, nz });
    }
  return out;
}

export class Builder {
  private readonly at: number[] = [];
  private readonly normals: number[] = [];
  private readonly colors: number[] = [];
  private readonly uvs: number[] = [];

  constructor(private readonly uv: Uv = flatUv) {}

  private point(p: V3, n: V3, c: Color): void {
    this.at.push(...p);
    this.normals.push(...n);
    this.colors.push(c.r, c.g, c.b);
    this.uvs.push(...this.uv(...p));
  }

  /** A block from y0 to y1 without a bottom. r rounds the corners, bevel the upper edge (not more than r). */
  block(area: Area, y0: number, y1: number, r: number, bevel: number, p: Paint): void {
    const ring = outline(area, r), mid: V3 = [(area.x0 + area.x1) / 2, y1, (area.z0 + area.z1) / 2], up: V3 = [0, 1, 0];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
      const low = (q: typeof a): V3 => [q.x, y0, q.z], high = (q: typeof a): V3 => [q.x, y1 - bevel, q.z], lid = (q: typeof a): V3 => [q.x - q.nx * bevel, y1, q.z - q.nz * bevel];
      const na: V3 = [a.nx, 0, a.nz], nb: V3 = [b.nx, 0, b.nz];
      this.point(low(a), na, p.side); this.point(high(a), na, p.side); this.point(low(b), nb, p.side);
      this.point(low(b), nb, p.side); this.point(high(a), na, p.side); this.point(high(b), nb, p.side);
      this.point(high(a), na, p.edge); this.point(lid(a), up, p.edge); this.point(high(b), nb, p.edge);
      this.point(high(b), nb, p.edge); this.point(lid(a), up, p.edge); this.point(lid(b), up, p.edge);
      this.point(mid, up, p.top); this.point(lid(b), up, p.top); this.point(lid(a), up, p.top);
    }
  }

  /** A flat rectangle that looks up */
  flat({ x0, z0, x1, z1 }: Area, y: number, c: Color): void {
    for (const [x, z] of [[x0, z0], [x0, z1], [x1, z0], [x1, z0], [x0, z1], [x1, z1]] as const) this.point([x, y, z], [0, 1, 0], c);
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.at, 3));
    g.setAttribute('normal', new Float32BufferAttribute(this.normals, 3));
    g.setAttribute('color', new Float32BufferAttribute(this.colors, 3));
    g.setAttribute('uv', new Float32BufferAttribute(this.uvs, 2));
    return g;
  }
}
