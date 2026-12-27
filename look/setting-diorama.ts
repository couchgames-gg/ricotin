/** The whole field as a miniature landscape on a wooden base, in low sun late in the afternoon */
import { Color, DirectionalLight, Fog, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Vector2 } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { COLS, ROWS } from '../core/map';
import type { Around } from '../scene/parts';
import type { Setting } from './kit';
import { paintGround, shapeGround, SOIL } from './setting-diorama-ground';
import { createSandbags, createScatter } from './setting-diorama-things';
import { createWalls } from './setting-diorama-walls';
import { keyLight } from './setting-light';
import { createContact, createRipples, createRoom, createWood } from './setting-surfaces';
import { fieldPart, Geo, place, refill, solid, surroundings, smooth, noise, mix } from './setting-util';

/** Width of the wooden rim and how high it stands above the earth */
const RIM = 0.46, LIP = 0.1;

/** The sky all around: warm at the horizon, clear blue above, the low sun. Water mirrors it. */
const sky = () => surroundings((round, up, out) => {
  const high = smooth(0, 0.7, up), cloud = smooth(0.45, 0.75, noise(round * 16, up * 9, 16)) * smooth(0, 0.3, up);
  out[0] = mix(mix(225, 92, high), 240, cloud); out[1] = mix(mix(196, 140, high), 232, cloud); out[2] = mix(mix(170, 215, high), 228, cloud);
  if (up < 0) { out[0] = 80; out[1] = 66; out[2] = 52; }
});

/** A frame of varnished wood around the earth, and a label of brass at the front */
function base(): Geo {
  const geo = new Geo(), white = new Color(1, 1, 1), deep = 1.3, y = LIP - deep / 2;
  const wide = COLS + 2 * SOIL + 2 * RIM, long = ROWS + 2 * SOIL;
  for (const z of [-SOIL - RIM / 2, ROWS + SOIL + RIM / 2]) geo.add(new RoundedBoxGeometry(wide, deep, RIM, 2, 0.07), place(COLS / 2, y, z), white, 3);
  for (const x of [-SOIL - RIM / 2, COLS + SOIL + RIM / 2]) geo.add(new RoundedBoxGeometry(long, deep, RIM, 2, 0.07), place(x, y, ROWS / 2, Math.PI / 2), white, 3);
  return geo;
}

export function dioramaSetting(): Setting {
  const field = (around: Around) => fieldPart(around, (group, kept) => {
    const rough = around.low();
    const earth = paintGround(rough ? 768 : 1536), ripples = kept.keep(createRipples()), mirror = kept.keep(sky());
    ripples.repeat.set(9, 6);
    Object.values(earth).forEach((t) => kept.keep(t));
    const ground = solid(new Mesh(new Geo().build(), new MeshStandardMaterial({ map: earth.colour, normalMap: earth.relief, roughnessMap: earth.rough, vertexColors: true, envMap: mirror, envMapIntensity: 0.25 })), 'ground', group, false, true);
    const pond = new MeshStandardMaterial({ color: '#547068', vertexColors: true, metalness: 0.75, roughness: 0.05, envMap: mirror, envMapIntensity: 1, normalMap: ripples, normalScale: new Vector2(0.12, 0.12) });
    const water = solid(new Mesh(new Geo().build(), pond), 'water', group, false, true);

    const wood = createWood('#6a3f24', '#3d2314');
    kept.keep(wood.colour); kept.keep(wood.relief);
    solid(new Mesh(base().build(), new MeshStandardMaterial({ map: wood.colour, normalMap: wood.relief, roughness: 0.38, envMap: mirror, envMapIntensity: 0.35 })), 'base', group);
    const plate = new Mesh(new RoundedBoxGeometry(3.4, 0.5, 0.05, 1, 0.02).translate(COLS / 2, -0.5, ROWS + SOIL + RIM + 0.01),
      new MeshStandardMaterial({ color: '#b8965a', metalness: 0.9, roughness: 0.35, envMap: mirror, envMapIntensity: 0.6 }));
    solid(plate, 'plate', group, false, true);

    const room = createRoom(['#2b2320', '#1a1f2a', '#453426', '#121217'], '#161214');
    kept.keep(room);
    const floor = new PlaneGeometry(150, 110).rotateX(-Math.PI / 2).translate(COLS / 2, -3.5, ROWS / 2);
    solid(new Mesh(floor, new MeshBasicMaterial({ map: room, toneMapped: false, fog: false })), 'room', group, false, false);

    const contact = createContact(kept, group, '24,16,8', 0.13, '52,38,24');
    const walls = createWalls(group, kept, rough), bags = createSandbags(group, kept), scatter = createScatter(group);
    return {
      build(grid) {
        const land = new Geo(), wet = new Geo();
        shapeGround(grid, land, wet);
        refill(ground, land);
        refill(water, wet);
        walls.build(grid);
        bags.fill(grid);
        scatter.build(grid);
        contact(grid);
      },
      remove(grid) {
        bags.remove(grid);
        contact(grid);
      },
      low(low) {
        walls.low(low);
        scatter.low(low);
        bags.mesh.castShadow = !low;
      },
    };
  });

  return {
    field,
    lights() {
      // Low in the west and a little in front, so that the faces the camera sees are lit and the shadows run long to the back
      const sun = keyLight('#ffcd98', 3.3, [-0.8, 0.5, 0.32], 2048);
      // The open sky in the south: a weak cool light from the front, without shadows
      const sky = new DirectionalLight('#b8ccff', 0.55);
      sky.position.set(COLS / 2 + 9, 9, ROWS / 2 + 16);
      sky.target.position.set(COLS / 2, 0, ROWS / 2);
      sky.target.updateMatrixWorld();
      return { objects: [sun, sun.target, sky, sky.target, new HemisphereLight('#b4ceff', '#8a7660', 1.45)], key: sun };
    },
    background: new Color('#161214'),
    fog: new Fog('#161214', 55, 100),
    exposure: 1,
  };
}
