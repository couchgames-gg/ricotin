/** The big map table of a planning room, in the evening under a hanging lamp. Meant to be cheap enough for a television. */
import { Color, HemisphereLight, Mesh, MeshStandardMaterial, PlaneGeometry, SpotLight, Vector2 } from 'three';
import { BOOK, COLS, ROWS } from '../core/map';
import type { Around } from '../scene/parts';
import type { Setting } from './kit';
import { blocks, cubes, puddles } from './setting-table-geo';
import { MARGIN } from './setting-table-map';
import { createScale } from './setting-table-rail';
import { Sheets } from './setting-table-sheets';
import { createSurround } from './setting-table-things';
import { createContact, createWood } from './setting-surfaces';
import { blank, fieldPart, Geo, level, refill, solid, Stacks, surroundings } from './setting-util';

const sq = (v: number): number => v * v;
/** What polished things mirror: a dim room with the shade of the lamp high above */
const room = () => surroundings((round, up, out) => {
  const lamp = Math.exp(-(sq((round - 0.25) * 6) + sq((up - 0.72) * 5))), window = Math.exp(-(sq((round - 0.64) * 10) + sq((up - 0.3) * 4)));
  const floor = up < 0 ? 0.55 : 1;
  out[0] = (44 + up * 14) * floor + lamp * 255 + window * 90;
  out[1] = (37 + up * 12) * floor + lamp * 224 + window * 80;
  out[2] = (32 + up * 12) * floor + lamp * 176 + window * 90;
});

export function tableSetting(): Setting {
  const field = (around: Around) => fieldPart(around, (group, kept) => {
    const rough = around.low(), mirror = kept.keep(room());
    const white = kept.keep(blank()), even = kept.keep(level());
    const dark = createWood('#6b3620', '#4a2212', 512), pale = createWood('#e6c998', '#cfab75', 256);
    for (const t of [dark.colour, dark.relief, pale.colour, pale.relief]) kept.keep(t);

    const paper = new MeshStandardMaterial({ roughness: 0.9 }), sheets = new Sheets(rough ? 1024 : 2048, kept, (t) => { paper.map = t; }, (t) => around.ready?.(t));
    const sheet = new PlaneGeometry(COLS + 2 * MARGIN, ROWS + 2 * MARGIN).rotateX(-Math.PI / 2).translate(COLS / 2, 0, ROWS / 2);
    solid(new Mesh(sheet, paper), 'map', group, false, true);
    const contact = createContact(kept, group, '46,26,10', 0.085, '', true);

    const walls = solid(new Mesh(new Geo().build(), new MeshStandardMaterial({ map: dark.colour, normalMap: dark.relief, normalScale: new Vector2(0.25, 0.25), vertexColors: true, roughness: 0.44, envMap: mirror, envMapIntensity: 0.6 })), 'blocks', group);
    const inlay = solid(new Mesh(new Geo().build(), new MeshStandardMaterial({ map: white, normalMap: even, vertexColors: true, metalness: 0.75, roughness: 0.3, envMap: mirror, envMapIntensity: 1.3 })), 'inlay', group, false, true);
    const stacks = new Stacks(cubes(), new MeshStandardMaterial({ map: pale.colour, vertexColors: true, roughness: 0.52 }), 4, 0.08);
    solid(stacks.mesh, 'sugar', group);
    // Dull to the lamp, so that it stays evenly dark: the wet streak of light is painted on
    const ink = solid(new Mesh(new Geo().build(), new MeshStandardMaterial({ map: white, normalMap: even, vertexColors: true, roughness: 1, metalness: 0.5, envMap: mirror, envMapIntensity: 0 })), 'ink', group, false, true);
    const { casting } = createSurround(group, dark.colour, dark.relief, mirror, white, even);
    createScale(group, kept, mirror);

    return {
      push: (frame) => sheets.push(frame),
      update: () => sheets.update(),
      build(grid) {
        const wood = new Geo(), brass = new Geo();
        blocks(grid, BOOK, wood, brass);
        refill(walls, wood);
        refill(inlay, brass);
        stacks.fill(grid);
        refill(ink, puddles(grid));
        contact(grid);
      },
      remove(grid) {
        stacks.remove(grid);
        contact(grid);
      },
      low(low) {
        walls.castShadow = stacks.mesh.castShadow = !low;
        casting.forEach((mesh) => (mesh.castShadow = !low));
      },
    };
  });

  return {
    field,
    lights() {
      // The lamp hangs over the table, a little to the left and behind: a warm middle, the corners fall off but stay readable
      const lamp = new SpotLight('#ffeacb', 52, 0, 0.92, 0.9, 1);
      lamp.position.set(COLS / 2 - 4.5, 19, ROWS / 2 - 3.5);
      lamp.target.position.set(COLS / 2, 0, ROWS / 2);
      lamp.target.updateMatrixWorld();
      lamp.castShadow = true;
      const s = lamp.shadow;
      // The soft edge hides the coarser grid, and the frame is cheaper by about a millisecond at 1440 lines
      s.mapSize.set(1536, 1536);
      s.focus = 0.85; s.radius = 4; s.bias = -0.0004; s.normalBias = 0.022;
      s.camera.near = 9; s.camera.far = 45;
      return { objects: [lamp, lamp.target, new HemisphereLight('#d8e2f8', '#665444', 1.25)], key: lamp };
    },
    background: new Color('#14100d'),
    fog: null,
    exposure: 1,
  };
}
