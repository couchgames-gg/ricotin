/** The place of the game in 3D: a desk at night, the cutting mat, books, sugar cubes and ink, all made here from the grid */
import {
  BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, CylinderGeometry, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial,
  PlaneGeometry, Texture, TubeGeometry, Vector3, type Material,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BOOK, COLS, INK, ROWS, SUGAR } from '../core/map';
import { floorSheet, paintCloth, paintFloor, paintMat, paintPages, paintSugar, paintWood, RIM, texture, WOOD } from './desk-paint';
import { Builder, paint, type Area, type Paint } from './desk-shape';
import { EDGE, HEIGHT, type Around, type Part } from './parts';

export { DARK } from './desk-paint';

/** Cloth of the books. The green is more yellow than in 2D, or it would be lost on the mat. */
const COVERS = ['#a23c4c', '#356f9f', '#a67c2c', '#849a36', '#71599f', '#b85c2e'];
const GOLD = new Color('#f0cd74');
/** How thick the mat is: the wood lies this far below */
const THICK = 0.08;
/** Outlines stay this far inside their tiles */
const IN = 0.015;
/** Thickness of a book cover */
const BOARD = 0.08;

interface Box { c: number; r: number; w: number; h: number; what: number }
/** Puts tiles of the same kind together, so that five of them are one book. Sugar stays in cubes. The same as in 2D. */
export function boxesOf(grid: string): Box[] {
  const used = new Set<number>(), out: Box[] = [];
  const is = (c: number, r: number, what: number) => c < COLS && r < ROWS && Number(grid[r * COLS + c]) === what && !used.has(r * COLS + c);
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      const what = Number(grid[r * COLS + c]);
      if (!what || used.has(r * COLS + c)) continue;
      let w = 1, h = 1;
      if (what !== SUGAR) {
        while (is(c + w, r, what)) w++;
        const row = () => Array.from({ length: w }, (_, i) => is(c + i, r + h, what)).every(Boolean);
        while (row()) h++;
      }
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) used.add((r + y) * COLS + c + x);
      out.push({ c, r, w, h, what });
    }
  return out;
}

/** One hardback lying flat: two boards, the spine between them and the pages set back on the other sides */
function book(cloth: Builder, pages: Builder, b: Box): void {
  const color = new Color(COVERS[(b.c * 3 + b.r * 5 + b.w) % COVERS.length]!);
  const shade = (f: number): Color => color.clone().multiplyScalar(f);
  const top: Paint = { top: color, side: shade(0.7), edge: color.clone().lerp(new Color('#fff'), 0.3) };
  const x0 = b.c + IN, z0 = b.r + IN, x1 = b.c + b.w - IN, z1 = b.r + b.h - IN, area = { x0, z0, x1, z1 };
  // A wide book turns its spine to the back, a deep one to the left: the camera sees the pages
  const lying = b.w >= b.h && b.w > 1;
  cloth.block(area, 0, BOARD, 0.06, 0.015, top);
  cloth.block(area, HEIGHT - BOARD, HEIGHT, 0.06, 0.03, top);
  const set = 0.035, spine = 0.14;
  cloth.block(lying ? { x0, z0, x1, z1: z0 + spine } : { x0, z0, x1: x0 + spine, z1 }, BOARD, HEIGHT - BOARD, 0.06, 0, top);
  pages.block(
    lying ? { x0: x0 + set, z0: z0 + spine, x1: x1 - set, z1: z1 - set } : { x0: x0 + spine, z0: z0 + set, x1: x1 - set, z1: z1 - set },
    BOARD, HEIGHT - BOARD, 0.02, 0, paint('#efe4c8', '#fff6de'),
  );
  /** From how far along the spine and across it to the desk */
  const part = (a0: number, a1: number, c0: number, c1: number): Area => (lying ? { x0: x0 + a0, x1: x0 + a1, z0: z0 + c0, z1: z0 + c1 } : { x0: x0 + c0, x1: x0 + c1, z0: z0 + a0, z1: z0 + a1 });
  const long = (lying ? x1 - x0 : z1 - z0), across = (lying ? z1 - z0 : x1 - x0), y = HEIGHT + 0.002;
  // The back of the book, the groove beside it and the bands on it
  cloth.flat(part(0.05, long - 0.05, 0.04, 0.2), y, shade(0.72));
  cloth.flat(part(0.04, long - 0.04, 0.215, 0.255), y, shade(0.45));
  for (const at of [0.14, 0.23, long - 0.27, long - 0.18]) cloth.flat(part(at, at + 0.04, 0.035, 0.2), y + 0.002, GOLD);
  // A golden frame and two lines of a title
  const a0 = 0.13, a1 = long - 0.13, c0 = 0.34, c1 = across - 0.11, t = 0.035;
  for (const side of [part(a0, a1, c0, c0 + t), part(a0, a1, c1 - t, c1), part(a0, a0 + t, c0 + t, c1 - t), part(a1 - t, a1, c0 + t, c1 - t)]) cloth.flat(side, y, GOLD);
  const half = Math.min(0.9, long * 0.24), mid = long / 2, line = (c0 + c1) / 2;
  if (c1 - c0 < 0.3) return;
  cloth.flat(part(mid - half, mid + half, line - 0.085, line - 0.025), y, GOLD);
  cloth.flat(part(mid - half * 0.65, mid + half * 0.65, line + 0.045, line + 0.095), y, GOLD);
}

/** Still things of a desk at night, all beside the mat and darker than what plays. They bring their own shadows, so both go together. */
function things(): BufferGeometry {
  const pieces: BufferGeometry[] = [];
  const colored = (g: BufferGeometry, hex: string): BufferGeometry => {
    const flat = g.index ? g.toNonIndexed() : g, c = new Color(hex), n = flat.getAttribute('position').count, colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
    flat.setAttribute('color', new BufferAttribute(colors, 3));
    flat.clearGroups();
    if (flat !== g) g.dispose();
    return flat;
  };
  const rest = (x: number, z: number, long: number, wide: number, turn: number): void => {
    const b = new Builder();
    b.block({ x0: -long / 2, z0: -wide / 2, x1: long / 2, z1: wide / 2 }, 0, 0.004, wide / 2 - 0.01, 0, paint('#2c1a18'));
    const g = b.build();
    g.rotateY(-turn); g.translate(x + 0.12, -THICK, z + 0.14);
    pieces.push(g);
  };
  const pencil = (x: number, z: number, long: number, turn: number, hex: string): void => {
    const r = 0.2, part = (top: number, bottom: number, from: number, size: number, color: string): void => {
      const g = new CylinderGeometry(top, bottom, size, 6);
      g.rotateZ(-Math.PI / 2); g.translate(from + size / 2 - long / 2, 0, 0); g.rotateY(-turn); g.translate(x, r * 0.87 - THICK, z);
      pieces.push(colored(g, color));
    };
    part(r, r, 0, 0.45, '#8d5560');
    part(r * 1.03, r * 1.03, 0.45, 0.4, '#77797f');
    part(r, r, 0.85, long - 1.75, hex);
    part(r * 0.25, r, long - 0.9, 0.65, '#a3805a');
    part(0, r * 0.25, long - 0.25, 0.25, '#25222a');
    rest(x, z, long - 0.3, r * 1.9, turn);
  };
  pencil(-1.45, 9.4, 7.4, -1.46, '#a8802c');
  pencil(-2.3, 8.6, 6.2, -1.64, '#2f5d55');

  const eraser = new Builder(), at = { x0: -1.05, z0: -0.55, x1: 1.05, z1: 0.55 };
  eraser.block(at, 0, 0.45, 0.15, 0.1, paint('#985a66', '#7c4652', '#a86a74'));
  eraser.block({ ...at, x0: 0.15, x1: 1.07, z0: -0.57, z1: 0.57 }, 0, 0.47, 0.15, 0.1, paint('#41577c', '#32456a', '#4f678e'));
  const rubber = eraser.build();
  rubber.rotateY(-0.35); rubber.translate(23.9, -THICK, 11.6);
  pieces.push(rubber);
  rest(23.9, 11.6, 2.2, 1.2, 0.35);

  const bend = [[0.55, 0.16], [-0.5, 0.16], [-0.66, 0], [-0.5, -0.24], [0.6, -0.24], [0.8, 0], [0.6, 0.28], [-0.62, 0.28]];
  for (const [x, z, turn] of [[23.45, 3.2, 1.2], [24.1, 4.2, 0.35]] as const) {
    const g = new TubeGeometry(new CatmullRomCurve3(bend.map(([a, b]) => new Vector3(a, 0, b)), false, 'catmullrom', 0.25), 48, 0.04, 5);
    g.rotateY(-turn); g.translate(x, 0.04 - THICK, z);
    pieces.push(colored(g, '#8a8f9c'));
  }
  const geometry = mergeGeometries(pieces)!;
  pieces.forEach((g) => g.dispose());
  return geometry;
}

/** Is there less sugar than before, and nothing else different? */
function onlyGone(was: string, now: string): boolean {
  if (was.length !== now.length) return false;
  for (let i = 0; i < now.length; i++) if (now[i] !== was[i] && !(Number(was[i]) === SUGAR && now[i] === '0')) return false;
  return true;
}

export function createDesk(around: Around): Part {
  const group = new Group(), textures: Texture[] = [], materials: Material[] = [];
  const keep = <T extends Texture>(t: T): T => (textures.push(t), t);
  const made = <T extends Material>(m: T): T => (materials.push(m), m);
  const add = <T extends Mesh>(mesh: T, name: string): T => {
    mesh.name = name;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
    return mesh;
  };
  group.matrixAutoUpdate = false;
  let low = around.low();
  const rough = low;

  // The wood and the things on it
  const stuff = things();
  const plane = new PlaneGeometry(COLS + 2 * WOOD.x, ROWS + 2 * WOOD.z);
  plane.rotateX(-Math.PI / 2); plane.translate(COLS / 2, -THICK, ROWS / 2);
  add(new Mesh(plane, made(new MeshBasicMaterial({ map: keep(texture(paintWood(rough ? 1024 : 2048))), toneMapped: false, fog: false }))), 'wood');
  const props = add(new Mesh(stuff, made(new MeshLambertMaterial({ vertexColors: true }))), 'things');

  // The mat with its raised rim, one picture from above for both
  const wide = COLS + 2 * EDGE, deep = ROWS + 2 * EDGE, slab = new Builder((x, _, z) => [(x + EDGE) / wide, 1 - (z + EDGE) / deep]), white = paint('#fff', '#999');
  const x0 = -EDGE, z0 = -EDGE, x1 = COLS + EDGE, z1 = ROWS + EDGE, lip = 0.09, rim = paint('#c9c9c9', '#8a8a8a', '#fff');
  slab.block({ x0, z0, x1, z1 }, -THICK, 0, 0.4, 0, white);
  for (const area of [{ x0: x0 + 0.3, z0, x1: x1 - 0.3, z1: z0 + lip }, { x0: x0 + 0.3, z0: z1 - lip, x1: x1 - 0.3, z1 }, { x0, z0: z0 + 0.3, x1: x0 + lip, z1: z1 - 0.3 }, { x0: x1 - lip, z0: z0 + 0.3, x1, z1: z1 - 0.3 }])
    slab.block(area, 0, 0.05, 0.04, 0.03, rim);
  const mat = add(new Mesh(slab.build(), made(new MeshLambertMaterial({ map: keep(texture(paintMat(rough ? 1024 : 2048))), vertexColors: true }))), 'mat');
  mat.receiveShadow = true;

  const floorCanvas = floorSheet(rough ? 736 : 1472), floorMap = keep(texture(floorCanvas));
  const under = new PlaneGeometry(COLS + 2 * RIM, ROWS + 2 * RIM);
  under.rotateX(-Math.PI / 2); under.translate(COLS / 2, 0.004, ROWS / 2);
  const floor = add(new Mesh(under, made(new MeshBasicMaterial({ map: floorMap, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }))), 'floor');
  // Below everything else that is see-through: tracks and soot of others lie on the ink
  floor.renderOrder = -1;

  const covers = add(new Mesh(new BufferGeometry(), made(new MeshLambertMaterial({ map: keep(texture(paintCloth(), true)), vertexColors: true, shadowSide: DoubleSide }))), 'books');
  const stack = keep(texture(paintPages(), true));
  // The pages face away from the lamp: they give off a little light of their own, or they look grey
  const paper = add(new Mesh(new BufferGeometry(), made(new MeshLambertMaterial({ map: stack, vertexColors: true, emissive: '#8c7850', emissiveMap: stack }))), 'pages');
  // The pages lie in the shade of the boards: they cast none of their own
  covers.receiveShadow = false;

  const cube = new Builder();
  cube.block({ x0: -0.5 + IN, z0: -0.5 + IN, x1: 0.5 - IN, z1: 0.5 - IN }, 0, HEIGHT, 0.06, 0.05, paint('#eff1f6', '#f2ddc8', '#ffffff'));
  const sugar = add(new InstancedMesh(cube.build(), made(new MeshLambertMaterial({ map: keep(texture(paintSugar(), true)), vertexColors: true, shadowSide: DoubleSide, emissive: '#2c241c' })), COLS * ROWS), 'sugar') as InstancedMesh;
  // It reaches over the whole desk anyway, and what is in it changes
  sugar.frustumCulled = false;
  sugar.count = 0;

  let grid = '';
  /** Which tile the cube in each slot stands on */
  let tiles: number[] = [];
  const move = new Matrix4(), shade = new Color();

  function place(slot: number, tile: number): void {
    sugar.setMatrixAt(slot, move.makeTranslation((tile % COLS) + 0.5, 0, Math.floor(tile / COLS) + 0.5));
    // No two cubes are quite the same white
    sugar.setColorAt(slot, shade.setScalar(1 - ((tile * 37) % 11) * 0.011));
  }
  function changed(): void {
    sugar.count = tiles.length;
    sugar.visible = tiles.length > 0;
    sugar.instanceMatrix.needsUpdate = true;
    if (sugar.instanceColor) sugar.instanceColor.needsUpdate = true;
  }
  function floorNow(): void {
    paintFloor(floorCanvas, grid, boxesOf(grid).filter((b) => b.what === INK));
    floorMap.needsUpdate = true;
  }
  /** The last cube takes the slot of one that is gone, all others stay as they are */
  function remove(next: string): void {
    for (let slot = tiles.length - 1; slot >= 0; slot--) {
      if (next[tiles[slot]!] !== '0') continue;
      const last = tiles.pop()!;
      if (slot < tiles.length) place(slot, (tiles[slot] = last));
    }
    changed();
  }
  function build(next: string): void {
    const cloth = new Builder(), leaves = new Builder((x, y, z) => [(x + z) / 2, y / (HEIGHT - 2 * BOARD)]);
    const boxes = boxesOf(next).filter((b) => b.what === BOOK);
    for (const b of boxes) book(cloth, leaves, b);
    for (const [mesh, builder] of [[covers, cloth], [paper, leaves]] as const) {
      mesh.geometry.dispose();
      mesh.geometry = builder.build();
      mesh.visible = boxes.length > 0;
    }
    tiles = [];
    for (let i = 0; i < next.length; i++) if (Number(next[i]) === SUGAR) tiles.push(i);
    tiles.forEach((tile, slot) => place(slot, tile));
    changed();
  }
  function extras(): void {
    props.visible = !low;
    covers.castShadow = sugar.castShadow = !low;
  }
  extras();

  return {
    group,
    push(frame, clean) {
      const next = frame.grid;
      if (!clean && next === grid) return;
      if (!clean && onlyGone(grid, next)) remove(next);
      else build(next);
      grid = next;
      floorNow();
    },
    update() {
      if (around.low() === low) return;
      low = !low;
      extras();
    },
    dispose() {
      group.traverse((o) => { if (o instanceof Mesh) o.geometry.dispose(); });
      sugar.dispose();
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      group.clear();
    },
  };
}
