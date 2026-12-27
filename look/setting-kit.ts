/** The desk of somebody who builds scale models, in the evening under a lamp */
import { BufferAttribute, Color, DirectionalLight, DoubleSide, Fog, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, SpotLight, Vector2 } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { COLS, INK, ROWS } from '../core/map';
import { boxesOf } from './setting-boxes';
import { EDGE, HEIGHT, type Around } from '../scene/parts';
import type { Setting } from './kit';
import { createBooks } from './setting-kit-books';
import { paintMat } from './setting-kit-mat';
import { createThings, THICK } from './setting-kit-things';
import { createContact, createRipples, createWood } from './setting-surfaces';
import { canvasTexture, fbm, fieldPart, Geo, hash, heights, noise, normalMap, pixels, refill, smooth, mix, solid, Stacks, surroundings, type P } from './setting-util';

const sq = (v: number): number => v * v;
/** What shiny things mirror: a dim room, the lamp up on the left, a window with the last of the day */
const room = () => surroundings((round, up, out) => {
  const lamp = Math.exp(-(sq((round - 0.62) * 9) + sq((up - 0.68) * 3.5))), window = Math.exp(-(sq((round - 0.14) * 11) + sq((up - 0.3) * 4.5)));
  const floor = up < 0 ? 0.6 : 1;
  // A pale patch of ceiling just where a flat wet thing mirrors it towards the camera, broken by the bars of a shelf
  const ceiling = Math.exp(-(sq((round - 0.25) * 7) + sq((up - 0.68) * 6))) * (noise(round * 40, up * 9, 64) > 0.42 ? 1 : 0.35);
  out[0] = (34 + up * 10) * floor + lamp * 255 + window * 80 + ceiling * 120;
  out[1] = (28 + up * 9) * floor + lamp * 214 + window * 110 + ceiling * 135;
  out[2] = (27 + up * 14) * floor + lamp * 160 + window * 170 + ceiling * 185;
});

/** Grain of the rubber mat */
function pores() {
  const n = 256;
  return normalMap(heights(n, n, (x, y) => noise(x / 2, y / 2, 128) * 0.55 + noise(x / 8, y / 8, 32) * 0.5), n, n, 0.7);
}
/** Crystals of pressed sugar: white grains with sparks */
function crystals() {
  const n = 128;
  const bump = heights(n, n, (x, y) => noise(x / 4, y / 4, 32) * 1.6 + noise(x / 2, y / 2, 64) * 0.7);
  const colour = pixels(n, n, true, true, (x, y, out) => {
    const l = 230 + bump[y * n + x]! * 9 + (hash(x >> 1, y >> 1) > 0.93 ? 30 : 0) - (hash(x >> 1, y >> 1, 3) > 0.92 ? 26 : 0);
    out[0] = l; out[1] = l; out[2] = l + 4;
  });
  return { colour, relief: normalMap(bump, n, n, 0.75) };
}

/** One cube: flat faces, round edges, never quite regular */
function lump(): RoundedBoxGeometry {
  const g = new RoundedBoxGeometry(0.972, HEIGHT, 0.972, 3, 0.075), at = g.getAttribute('position') as BufferAttribute, color = new Float32Array(at.count * 3);
  for (let i = 0; i < at.count; i++) {
    const x = at.getX(i), y = at.getY(i), z = at.getZ(i), shade = 0.86 + smooth(-HEIGHT / 2, 0, y) * 0.14;
    color.set([shade, shade, shade], i * 3);
    at.setXYZ(i, x, y + (y > HEIGHT / 2 - 0.02 ? (fbm(x * 9, z * 9, 2) - 0.5) * 0.012 : 0), z);
  }
  g.translate(0, HEIGHT / 2, 0);
  g.setAttribute('color', new BufferAttribute(color, 3));
  return g;
}

/** Spilled ink: a flat drop with a round shoulder over every group of INK tiles. It fills them to within a few hundredths. */
function puddles(grid: string): Geo {
  const geo = new Geo(), white = new Color(1, 1, 1), CORNER = 0.14, steps = 6;
  // How far in, how high: the shoulder of the drop
  const rings = [[0, 0.002], [0.012, 0.024], [0.04, 0.042], [0.09, 0.05], [0.2, 0.052]] as const;
  for (const b of boxesOf(grid).filter((box) => box.what === INK)) {
    const mx = b.c + b.w / 2, mz = b.r + b.h / 2;
    /** The outline, pulled in by so much */
    const loop = (inset: number): P[] => {
      const out: P[] = [], r = CORNER - Math.min(inset, CORNER * 0.6), x0 = b.c + 0.01 + inset, x1 = b.c + b.w - 0.01 - inset, z0 = b.r + 0.01 + inset, z1 = b.r + b.h - 0.01 - inset;
      const corners = [[x1 - r, z1 - r], [x0 + r, z1 - r], [x0 + r, z0 + r], [x1 - r, z0 + r]] as const;
      corners.forEach(([cx, cz], k) => {
        for (let i = 0; i <= steps; i++) {
          const a = ((k + i / steps) * Math.PI) / 2;
          out.push([cx + Math.cos(a) * r, 0, cz + Math.sin(a) * r]);
        }
        // Along the side up to the next corner, with a slight waver
        const [nx, nz] = corners[(k + 1) % 4]!, side = ((k + 1) * Math.PI) / 2, fx = cx + Math.cos(side) * r, fz = cz + Math.sin(side) * r, tx = nx + Math.cos(side) * r, tz = nz + Math.sin(side) * r;
        // The same number of points however far it is pulled in
        const count = 4 * (k % 2 ? b.h : b.w);
        for (let i = 1; i < count; i++) {
          const t = i / count, x = mix(fx, tx, t), z = mix(fz, tz, t), sway = (noise(x * 2.7 + 3, z * 2.7) - 0.5) * 0.05 * Math.sin(t * Math.PI);
          out.push([x + Math.cos(side) * sway, 0, z + Math.sin(side) * sway]);
        }
      });
      return out;
    };
    const loops = rings.map(([inset, y]) => loop(inset).map(([x, , z]): P => [x, y, z]));
    for (let k = 0; k < rings.length - 1; k++) {
      const a = loops[k]!, c = loops[k + 1]!, [i0, y0] = rings[k]!, [i1, y1] = rings[k + 1]!, rise = Math.atan2(y1 - y0, i1 - i0);
      const n = a.length;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const normal = (p: P, q: P): P => {
          const dx = q[0] - p[0], dz = q[2] - p[2], l = Math.hypot(dx, dz) || 1;
          return [(-dx / l) * Math.sin(rise), Math.cos(rise), (-dz / l) * Math.sin(rise)];
        };
        /** p on one ring, its partner q further in */
        const put = (p: P, from: P, q: P): void => geo.point(p, normal(from, q), p[0] / 3, p[2] / 3, white);
        put(a[i]!, a[i]!, c[i]!); put(c[i]!, a[i]!, c[i]!); put(a[j]!, a[j]!, c[j]!);
        put(a[j]!, a[j]!, c[j]!); put(c[i]!, a[i]!, c[i]!); put(c[j]!, a[j]!, c[j]!);
      }
    }
    const inner = loops[rings.length - 1]!, mid: P = [mx, 0.052, mz];
    for (let i = 0; i < inner.length; i++) for (const p of [mid, inner[(i + 1) % inner.length]!, inner[i]!]) geo.point(p, [0, 1, 0], p[0] / 3, p[2] / 3, white);
  }
  return geo;
}

/** The light of the lamp standing on the ink: a short curved streak near the far left corner of each drop, and a dot */
function glints(grid: string): Geo {
  const geo = new Geo(), white = new Color(1, 1, 1), y = 0.0535;
  const arc = (x: number, z: number, r: number, from: number, to: number, wide: number): void => {
    for (let i = 0; i < 10; i++) {
      const at = (k: number, side: number): P => {
        const a = from + ((to - from) * k) / 10, w = r + side * wide * Math.sin((Math.PI * (k + 0.4)) / 10.8);
        return [x + Math.cos(a) * w, y, z + Math.sin(a) * w];
      };
      for (const p of [at(i, 1), at(i + 1, -1), at(i, -1), at(i, 1), at(i + 1, 1), at(i + 1, -1)]) geo.point(p, [0, 1, 0], 0, 0, white);
    }
  };
  for (const b of boxesOf(grid).filter((box) => box.what === INK)) {
    arc(b.c + 0.5, b.r + 0.5, 0.31, Math.PI * 1.02, Math.PI * 1.46, 0.033);
    arc(b.c + 0.5, b.r + 0.5, 0.31, Math.PI * 1.55, Math.PI * 1.6, 0.03);
    arc(b.c + b.w - 0.5, b.r + b.h - 0.5, 0.33, Math.PI * 0.12, Math.PI * 0.4, 0.012);
  }
  return geo;
}

export function kitSetting(): Setting {
  const field = (around: Around) => fieldPart(around, (group, kept) => {
    const rough = around.low(), mirror = kept.keep(room());

    // The table of oiled wood
    const wood = createWood('#7a5034', '#553018', rough ? 512 : 1024);
    kept.keep(wood.colour); kept.keep(wood.relief);
    wood.colour.repeat.set(4, 4); wood.relief.repeat.set(4, 4);
    const top = new PlaneGeometry(56, 44).rotateX(-Math.PI / 2).translate(COLS / 2, -THICK, ROWS / 2);
    solid(new Mesh(top, new MeshStandardMaterial({ map: wood.colour, normalMap: wood.relief, roughness: 0.48, envMap: mirror, envMapIntensity: 0.25 })), 'wood', group, false, true);

    // The mat: a thin slab, and its printed face on top
    const wide = COLS + 2 * EDGE, deep = ROWS + 2 * EDGE, grain = kept.keep(pores()), face = kept.keep(canvasTexture(paintMat(rough ? 1024 : 2048)));
    grain.repeat.set(wide / 3, deep / 3);
    const slab = new RoundedBoxGeometry(wide, THICK, deep, 2, 0.035).translate(COLS / 2, -THICK / 2 - 0.001, ROWS / 2);
    solid(new Mesh(slab, new MeshStandardMaterial({ color: '#3d5556', roughness: 0.7 })), 'edge', group);
    const sheetOfMat = new PlaneGeometry(wide - 0.07, deep - 0.07).rotateX(-Math.PI / 2).translate(COLS / 2, 0, ROWS / 2);
    solid(new Mesh(sheetOfMat, new MeshStandardMaterial({ map: face, normalMap: grain, roughness: 0.62 })), 'mat', group, false, true);

    const contact = createContact(kept, group, '6,14,18', 0.11);
    const books = createBooks(group, kept, mirror);
    const sugarMaps = crystals();
    kept.keep(sugarMaps.colour); kept.keep(sugarMaps.relief);
    const cubes = new Stacks(lump(), new MeshStandardMaterial({ map: sugarMaps.colour, normalMap: sugarMaps.relief, vertexColors: true, roughness: 0.36, color: '#f8faff', emissive: '#2c2c32', envMap: mirror, envMapIntensity: 0.6 }), 4, 0.1);
    solid(cubes.mesh, 'sugar', group);
    const ripples = kept.keep(createRipples());
    const ink = solid(new Mesh(new Geo().build(), new MeshStandardMaterial({ color: '#141c4c', roughness: 0.07, metalness: 0.4, envMap: mirror, envMapIntensity: 2.6, normalMap: ripples, normalScale: new Vector2(0.025, 0.025) })), 'ink', group, false, true);
    const gloss = new MeshBasicMaterial({ color: '#c4d2ff', transparent: true, opacity: 0.6, depthWrite: false, side: DoubleSide });
    const shine = solid(new Mesh(new Geo().build(), gloss), 'glints', group, false, false);
    const things = createThings(group, mirror);

    return {
      build(grid) {
        books.build(grid);
        cubes.fill(grid);
        refill(ink, puddles(grid));
        refill(shine, glints(grid));
        contact(grid);
      },
      remove(grid) {
        cubes.remove(grid);
        contact(grid);
      },
      low(low) {
        books.low(low);
        cubes.mesh.castShadow = !low;
        things.forEach((mesh) => (mesh.castShadow = !low));
      },
    };
  });

  return {
    field,
    lights() {
      // A lamp with a wide shade, near, up on the left: bright under it, dimmer towards the far corners
      const lamp = new SpotLight('#ffdfb4', 62, 0, 0.98, 0.95, 1);
      lamp.position.set(COLS / 2 - 10, 17, ROWS / 2 + 1);
      lamp.target.position.set(COLS / 2 - 1, 0, ROWS / 2);
      lamp.target.updateMatrixWorld();
      lamp.castShadow = true;
      const s = lamp.shadow;
      s.mapSize.set(2048, 2048);
      s.focus = 0.8; s.radius = 7; s.bias = -0.0004; s.normalBias = 0.022;
      s.camera.near = 8; s.camera.far = 50;
      // What the wall of the room throws back from the front, without shadows
      const bounce = new DirectionalLight('#e8d8c8', 0.45);
      bounce.position.set(COLS / 2 + 10, 8, ROWS / 2 + 15);
      bounce.target.position.set(COLS / 2, 0, ROWS / 2);
      bounce.target.updateMatrixWorld();
      return { objects: [lamp, lamp.target, bounce, bounce.target, new HemisphereLight('#bcc0d8', '#54402e', 0.98)], key: lamp };
    },
    background: new Color('#120d0b'),
    fog: new Fog('#120d0b', 52, 95),
    exposure: 1,
  };
}
