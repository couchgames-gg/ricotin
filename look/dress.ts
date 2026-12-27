/**
 * Colours and textures of the tanks in the looks, all painted here: no files.
 * table: a hand painted gaming miniature on a paper map, each type in a colour of its own so that it is known at a glance.
 * kit: a plastic model painted with care. diorama: the same one weathered, in a landscape.
 */
import { Color, FrontSide, MeshStandardMaterial, Vector2, Vector4, type Material, type Texture } from 'three';
import { decalTexture, noiseTexture, roomTexture } from './dress-textures';
import { patch, type Kind } from './dress-shader';
import { SLOTS, type Dress, type LookId, type Slot, type TankId } from './kit';

/** Historical paints, a little lighter than on the real vehicle, as model builders mix them for the small scale */
const PAINT: Record<TankId, string> = {
  sherman: '#69653f', // US olive drab, lustreless No. 9, about FS 34087
  t34: '#4d5f36', // Soviet green 4BO
  tiger: '#b49d68', // Dunkelgelb RAL 7028
};
/**
 * On the table: darker and further apart than on the real vehicles, against cream paper and at the size of a fingernail.
 * The Sherman a brown olive drab, the T-34 a full green, the Tiger in the grey it first went out in (Panzergrau RAL 7021).
 */
const GAMING: Record<TankId, string> = { sherman: '#69582a', t34: '#29633a', tiger: '#59616c' };
/** The sprayed stripes of the Tiger: red brown RAL 8017 and olive green RAL 6003 */
const STRIPES = ['#6e3f31', '#566238'] as const;

const PLAIN: Record<Exclude<Slot, 'paint' | 'decal'>, string> = {
  steel: '#4a423a', rubber: '#22201e', wood: '#80603a', cloth: '#77704c', dark: '#171511',
};

/** How much of the room each kind mirrors */
const MIRROR: Record<Kind, number> = { paint: 0.22, steel: 0.9, rubber: 0.08, wood: 0.12, cloth: 0.05, dark: 0.3, decal: 0.2 };

/** Where the signs of the player go, in the space of the turret: see measure() */
interface Marks { band: Vector4; panel: Vector4; panelAt: Vector2; deck: Vector2 }

/**
 * band: x of its middle, half its length, height of the barrel and half its width. panel: across the rear of the turret roof, half
 * length, half width, from and to which height. deck: behind which x and below which height the engine deck lies.
 * Measured on the models of look/shapes.ts.
 */
const MARKS: Record<TankId, Marks> = {
  sherman: { band: new Vector4(0.445, 0.032, 0.407, 0.03), panel: new Vector4(0.03, 0.095, 0.445, 0.6), panelAt: new Vector2(-0.135, 0), deck: new Vector2(-0.24, 0.39) },
  t34: { band: new Vector4(0.403, 0.032, 0.346, 0.03), panel: new Vector4(0.03, 0.085, 0.395, 0.55), panelAt: new Vector2(-0.105, 0), deck: new Vector2(-0.19, 0.33) },
  tiger: { band: new Vector4(0.83, 0.035, 0.4, 0.035), panel: new Vector4(0.032, 0.105, 0.455, 0.6), panelAt: new Vector2(-0.125, 0), deck: new Vector2(-0.24, 0.36) },
};

/** Textures that several tanks use, freed when the last of them goes */
const shared = new Map<string, { texture: Texture; users: number }>();

function borrow(key: string, make: () => Texture): Texture {
  const found = shared.get(key) ?? { texture: make(), users: 0 };
  found.users++;
  shared.set(key, found);
  return found.texture;
}

function giveBack(key: string): void {
  const found = shared.get(key);
  if (!found || --found.users > 0) return;
  found.texture.dispose();
  shared.delete(key);
}

export const dress: Dress = (id: TankId, look: LookId, seat: string | null) => {
  const sheet = 'decal-' + id;
  const noise = borrow('noise', noiseTexture), room = borrow('room', roomTexture), decals = borrow(sheet, () => decalTexture(id));
  const marks = MARKS[id], worn = look === 'diorama' ? 1 : 0, gaming = look === 'table' ? 1 : 0;
  const make = (kind: Slot): Material => {
    const color = kind === 'paint' ? (gaming ? GAMING : PAINT)[id] : kind === 'decal' ? '#ffffff' : PLAIN[kind];
    const m = new MeshStandardMaterial({ envMap: room, envMapIntensity: MIRROR[kind] * (worn ? 1 : 1.15), side: FrontSide });
    // The vertex colours are masks, so they are read by the shader and never multiplied in
    m.defines = { STANDARD: '', USE_UV: '' };
    if (kind === 'decal') Object.assign(m, { map: decals, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const uniforms = {
      uNoise: { value: noise },
      uWorn: { value: worn },
      uGaming: { value: gaming },
      uBase: { value: new Color(color) },
      uCamoA: { value: new Color(STRIPES[0]) },
      uCamoB: { value: new Color(STRIPES[1]) },
      uCamo: { value: id === 'tiger' && !gaming ? 1 : 0 },
      uSeat: { value: new Color(seat ?? '#000000') },
      uSeated: { value: seat === null ? 0 : 1 },
      uBand: { value: marks.band },
      uPanel: { value: marks.panel },
      uPanelAt: { value: marks.panelAt },
      uDeck: { value: marks.deck },
    };
    m.userData.uniforms = uniforms;
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      patch(shader, kind);
    };
    // One program for each kind: what differs between tanks and looks is in the uniforms
    m.customProgramCacheKey = () => 'dress-' + kind;
    m.name = id + '-' + look + '-' + kind;
    return m;
  };
  const materials = Object.fromEntries(SLOTS.map((slot) => [slot, make(slot)])) as Record<Slot, Material>;
  let gone = false;
  return {
    materials,
    dispose: () => {
      if (gone) return;
      gone = true;
      for (const slot of SLOTS) materials[slot].dispose();
      for (const key of ['noise', 'room', sheet]) giveBack(key);
    },
  };
};
