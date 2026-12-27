/** Small things of the diorama: sandbags on the SUGAR tiles, static grass and stones */
import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, DodecahedronGeometry, DoubleSide, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Euler, Vector3, type Group,
} from 'three';
import { COLS, EMPTY, INK, ROWS } from '../core/map';
import { grassAt, SOIL } from './setting-diorama-ground';
import { clamp, Geo, hash, heights, Kept, noise, normalMap, pixels, place, solid, Stacks } from './setting-util';

/** One filled bag: a box pulled into a pillow with flat flanks, its ends pinched */
function bag(long: number, high: number, wide: number, seed: number): BufferGeometry {
  const g = new BoxGeometry(2, 2, 2, 8, 3, 4), at = g.getAttribute('position') as BufferAttribute, uv = g.getAttribute('uv') as BufferAttribute, p = new Vector3();
  for (let i = 0; i < at.count; i++) {
    p.fromBufferAttribute(at, i);
    const ax = Math.abs(p.x), ay = Math.abs(p.y), az = Math.abs(p.z), most = Math.max(ax, ay, az);
    const k = most / Math.pow(ax ** 6 + ay ** 3.4 + az ** 3.6, 1 / 4.2);
    p.multiplyScalar(Math.min(1, k));
    const pinch = 1 - 0.45 * Math.pow(Math.abs(p.x), 5);
    const lump = 1 + (noise(p.x * 2.3 + seed * 7, p.z * 2.3 + p.y * 1.7) - 0.5) * 0.16;
    p.y *= pinch * (p.y > 0 ? lump : 1);
    at.setXYZ(i, (p.x * long) / 2, (p.y * high) / 2, (p.z * wide) / 2);
  }
  // The weave has the same size on every side
  const n = g.getAttribute('normal');
  g.computeVertexNormals();
  for (let i = 0; i < at.count; i++) {
    const top = Math.abs(n.getY(i)) > 0.7, end = Math.abs(n.getX(i)) > 0.7;
    uv.setXY(i, end ? at.getZ(i) * 2 : at.getX(i) * 2, top ? at.getZ(i) * 2 : at.getY(i) * 2);
  }
  return g;
}

/** The stack on one tile: three layers of two, each across the one below */
function stack(): BufferGeometry {
  const geo = new Geo(), high = 0.205, tones = ['#ffffff', '#e9e2d2', '#f6efdc', '#d8d2c4', '#fdf6e6', '#e0dccf'];
  for (let layer = 0, k = 0; layer < 3; layer++)
    for (const side of [-1, 1]) {
      const across = layer === 1, shade = new Color(tones[k]!).multiplyScalar([0.62, 0.82, 1.12][layer]!);
      // The lowest bags stand flat on the ground, the others sink into the ones below
      const y = high / 2 - 0.012 + layer * 0.178, top = layer === 2;
      // The upper two are smaller and lie a little askew, so that one sees bags and not a block
      const turn = (across ? Math.PI / 2 : 0) + (top ? side * 0.035 : 0), off = side * (top ? 0.243 : 0.248);
      geo.add(bag(top ? 0.955 : 0.992, high, top ? 0.47 : 0.498, k++), place(across ? off : 0, y, across ? 0 : off, turn), shade);
    }
  return geo.build();
}

function burlap(n: number) {
  const thread = n / 32;
  const bump = heights(n, n, (x, y) => {
    const u = x / thread, v = y / thread, over = (Math.floor(u) + Math.floor(v)) % 2;
    return (over ? Math.sin((u % 1) * Math.PI) : Math.sin((v % 1) * Math.PI)) * 0.8 + noise(x / 9, y / 9, 256) * 1.2;
  });
  const colour = pixels(n, n, true, true, (x, y, out) => {
    const l = 0.78 + bump[y * n + x]! * 0.14 + (noise(x / 32, y / 32, n / 32) - 0.5) * 0.28 + (hash(x, y) - 0.5) * 0.12;
    out[0] = 196 * l; out[1] = 184 * l; out[2] = 152 * l;
  });
  return { colour, relief: normalMap(bump, n, n, 0.9) };
}

export function createSandbags(group: Group, kept: Kept): Stacks {
  const weave = burlap(256);
  kept.keep(weave.colour); kept.keep(weave.relief);
  const bags = new Stacks(stack(), new MeshStandardMaterial({ map: weave.colour, normalMap: weave.relief, vertexColors: true, roughness: 1 }), 4, 0.14);
  solid(bags.mesh, 'sugar', group);
  return bags;
}

/** A tuft: blades that lean away from each other. uv is not used. */
function tuft(): BufferGeometry {
  const at: number[] = [], normals: number[] = [], colors: number[] = [];
  const low = new Color('#7d7748'), tip = new Color('#d9cc8a');
  const point = (x: number, y: number, z: number, c: Color): void => { at.push(x, y, z); normals.push(0, 1, 0); colors.push(c.r, c.g, c.b); };
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, r = 0.012 + (i % 3) * 0.022, x = Math.cos(a) * r, z = Math.sin(a) * r, h = 0.6 + hash(i, 2) * 0.4;
    const lean = 0.25 + hash(i, 3) * 0.55, tx = x + Math.cos(a) * lean * h * 0.09, tz = z + Math.sin(a) * lean * h * 0.09, side = 0.011;
    const sx = -Math.sin(a) * side, sz = Math.cos(a) * side;
    point(x - sx, 0, z - sz, low); point(x + sx, 0, z + sz, low); point(tx, h * 0.12, tz, tip);
  }
  const g = new BufferGeometry();
  for (const [name, list] of [['position', at], ['normal', normals], ['color', colors]] as const) g.setAttribute(name, new BufferAttribute(new Float32Array(list), 3));
  return g;
}

export interface Scatter { build(grid: string): void; low(low: boolean): void }

const TUFTS = 2400, STONES = 520;

export function createScatter(group: Group): Scatter {
  const blades = new MeshStandardMaterial({ vertexColors: true, roughness: 1, side: DoubleSide });
  // Both sides of a blade are lit from above, like the ground it stands on
  blades.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n\tnormal = normalize( vNormal );');
  };
  const grass = solid(new InstancedMesh(tuft(), blades, TUFTS), 'grass', group, false, true) as InstancedMesh;
  const stones = solid(new InstancedMesh(new DodecahedronGeometry(1, 0), new MeshStandardMaterial({ roughness: 0.95, flatShading: true }), STONES), 'stones', group) as InstancedMesh;
  grass.frustumCulled = stones.frustumCulled = false;
  const m = new Matrix4(), q = new Quaternion(), e = new Euler(), at = new Vector3(), size = new Vector3(), tint = new Color();
  const DRY = [new Color('#ffffff'), new Color('#cfd8b0'), new Color('#fff0c0'), new Color('#b9c59a')];
  const GREYS = ['#a39b8e', '#8a8378', '#b9b09f', '#77726a', '#9d8f7c'];

  return {
    build(grid) {
      const what = (x: number, z: number): number => (x < 0 || z < 0 || x >= COLS || z >= ROWS ? EMPTY : Number(grid[Math.floor(z) * COLS + Math.floor(x)]));
      /** Clear of craters. Under walls and sandbags things may lie, they are hidden there. */
      const dry = (x: number, z: number): boolean => [-0.08, 0.08].every((dx) => what(x + dx, z - 0.08) !== INK && what(x + dx, z + 0.08) !== INK);
      let n = 0;
      for (let i = 0; i < 26000 && n < TUFTS; i++) {
        const x = -SOIL + 0.06 + hash(i, 1) * (COLS + 2 * SOIL - 0.12), z = -SOIL + 0.06 + hash(i, 2) * (ROWS + 2 * SOIL - 0.12);
        const thick = grassAt(x, z);
        if (hash(i, 4) > thick || !dry(x, z)) continue;
        const k = 0.4 + thick * 0.4 + hash(i, 5) * 0.25;
        m.makeRotationY(hash(i, 6) * 7).scale(size.set(k * 1.25, k * 0.85, k * 1.25)).setPosition(x, 0, z);
        grass.setMatrixAt(n, m);
        grass.setColorAt(n++, DRY[Math.floor(clamp(noise(x * 1.3, z * 1.3) * 5 - 0.5, 0, 3))]!);
      }
      grass.count = n;
      n = 0;
      for (let i = 0; i < 2000 && n < STONES; i++) {
        const x = -SOIL + 0.05 + hash(i, 11) * (COLS + 2 * SOIL - 0.1), z = -SOIL + 0.05 + hash(i, 12) * (ROWS + 2 * SOIL - 0.1);
        // More of them where the ground is rough
        if (hash(i, 13) > noise(x * 0.9 + 20, z * 0.9) || !dry(x, z)) continue;
        const k = 0.012 + hash(i, 14) ** 4 * 0.05;
        q.setFromEuler(e.set(hash(i, 15) * 3, hash(i, 16) * 3, hash(i, 17) * 3));
        stones.setMatrixAt(n, m.compose(at.set(x, k * 0.2, z), q, size.set(k * 1.25, k * 0.65, k)));
        stones.setColorAt(n++, tint.set(GREYS[Math.floor(hash(i, 18) * 5)]!));
      }
      stones.count = n;
      for (const mesh of [grass, stones] as Mesh[] as InstancedMesh[]) {
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    },
    low(low) { grass.visible = !low; stones.castShadow = !low; },
  };
}
