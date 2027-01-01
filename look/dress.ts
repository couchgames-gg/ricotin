/**
 * Colours and textures of the tanks in the looks, all painted here: no files.
 * table: a hand painted gaming miniature on a paper map, each type in a colour of its own so that it is known at a glance.
 * kit: a plastic model painted with care. diorama: the same one weathered, in a landscape.
 */
import { Color, FrontSide, MeshStandardMaterial, Vector2, Vector4, type Material, type Texture } from 'three';
import type { Coat } from '../core/content';
import { decalTexture, noiseTexture, roomTexture } from './dress-textures';
import { patch, SURFACES, type Kind } from './dress-shader';
import { SCALE } from './shapes';
import { SLOTS, type Dress, type LookId, type Slot, type TankId, type TeamId } from './kit';

/** Historical paints, a little lighter than on the real vehicle, as model builders mix them for the small scale */
const PAINT: Record<TankId, string> = {
  sherman: '#69653f', // US olive drab, lustreless No. 9, about FS 34087
  t34: '#4d5f36', // Soviet green 4BO
  tiger: '#b49d68', // Dunkelgelb RAL 7028
  panzer3: '#a8844e', // Gelbbraun RAL 8000, as sent to Africa
  panzer4: '#aa9a62', // Dunkelgelb with patches
  panther: '#a8915e', // Dunkelgelb with patches
  churchill: '#545a34', // British SCC 15 olive drab
  cromwell: '#5c6038', // SCC 15 with black disruptive patches
  kv1: '#4c5c38', // 4BO
};
/**
 * On the table: further apart than on the real vehicles, against cream paper and at the size of a fingernail. All are paints of
 * the time: olive drab, 4BO green, Panzergrau RAL 7021, the sand of the desert, Dunkelgelb, red brown RAL 8017 as the primer
 * of late Panthers, the dark bronze green of British tanks, olive with black patches and the whitewash of the Soviet winter.
 */
export const GAMING: Record<TankId, string> = {
  sherman: '#6b5126', t34: '#29633a', tiger: '#59616c', panzer3: '#c08a46', panzer4: '#b5a64e', panther: '#7e3b2c',
  churchill: '#3a4534', cromwell: '#848a52', kv1: '#bcc4c6',
};
/**
 * Camouflage: two colours, how much of the noise each has to reach, and on which looks it is painted. Where the threshold of the
 * second is 1 there is none.
 */
interface Camo { a: string; b: string; over: readonly [number, number]; table: boolean; kit: boolean }
const CAMO: Partial<Record<TankId, Camo>> = {
  // The sprayed stripes of the Tiger: red brown RAL 8017 and olive green RAL 6003
  tiger: { a: '#6e3f31', b: '#566238', over: [0.66, 0.69], table: false, kit: true },
  panzer4: { a: '#4f6134', b: '#7a4632', over: [0.66, 0.73], table: true, kit: true },
  panther: { a: '#56622f', b: '#bfa160', over: [0.67, 0.67], table: true, kit: true },
  cromwell: { a: '#1f201d', b: '#1f201d', over: [0.62, 1], table: true, kit: true },
  // Where the whitewash has worn off, the green shows
  kv1: { a: '#4c5c38', b: '#4c5c38', over: [0.76, 1], table: true, kit: false },
};
/** What is earned by winning the campaign: plated instead of painted. Night is a black that shines like lacquer. */
export const COATED: Record<Coat, string> = { silver: '#c9d0d6', gold: '#e0a526', night: '#23283a' };
const PLAIN: Record<Exclude<Slot, 'paint' | 'decal'>, string> = {
  steel: '#4a423a', rubber: '#22201e', wood: '#80603a', cloth: '#77704c', dark: '#171511',
  bronze: '#9c4c22', silver: '#b4b9be', titanium: '#2f4674', seat: '#8a8472',
};

/** How much of the room each kind mirrors */
const MIRROR: Record<Kind, number> = { paint: 0.22, steel: 0.9, rubber: 0.08, wood: 0.12, cloth: 0.05, dark: 0.3, metal: 0.8, seat: 0.1, decal: 0.2 };
/** What a slot is painted as, if not as what it is called */
const KIND: Partial<Record<Slot, Kind>> = { bronze: 'metal', silver: 'metal', titanium: 'metal' };
const kindOf = (slot: Slot): Kind => KIND[slot] ?? (slot as Kind);

/** Where the signs of the player go, in the space of the turret: see measure() */
interface Marks { band: Vector4; panel: Vector4; panelAt: Vector2; deck: Vector2 }

/**
 * From metres of the models in look/shapes.ts: where the band sits on the barrel, the rear part of the turret roof between two
 * x and as wide and high, and the engine deck behind which oil stains lie.
 */
function marksOf(bandAt: number, gun: number, rear: number, front: number, half: number, roof: number, deck: number, deckTop: number): Marks {
  const k = SCALE;
  return {
    band: new Vector4(bandAt * k, 0.033, gun * k, 0.033),
    panel: new Vector4(((front - rear) / 2) * k, half * k, (roof - 0.05) * k, (roof + 0.75) * k),
    panelAt: new Vector2(((front + rear) / 2) * k, 0),
    deck: new Vector2(deck * k, deckTop * k),
  };
}
const MARKS: Record<TankId, Marks> = {
  sherman: marksOf(2.44, 2.235, -0.95, -0.55, 0.55, 2.66, -1.3, 2.15),
  t34: marksOf(2.2, 1.9, -0.82, -0.48, 0.5, 2.36, -1.05, 1.82),
  tiger: marksOf(4.55, 2.195, -1.05, -0.6, 0.6, 2.6, -1.3, 1.98),
  panzer3: marksOf(2.8, 1.95, -0.92, -0.55, 0.5, 2.3, -1.25, 1.65),
  panzer4: marksOf(3.0, 2.06, -0.98, -0.62, 0.46, 2.44, -1.35, 1.75),
  panther: marksOf(4.3, 2.3, -1.12, -0.7, 0.6, 2.72, -1.3, 2.0),
  churchill: marksOf(2.75, 1.96, -0.98, -0.6, 0.56, 2.32, -1.3, 1.75),
  cromwell: marksOf(2.6, 1.96, -1.05, -0.68, 0.85, 2.38, -1.25, 1.68),
  kv1: marksOf(2.9, 2.16, -1.38, -0.95, 0.46, 2.6, -1.2, 1.8),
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

export const dress: Dress = (id: TankId, look: LookId, seat: string | null, team: TeamId | null = null, own?: string) => {
  const sheet = 'decal-' + id + '-' + team, camo = CAMO[id];
  const noise = borrow('noise', noiseTexture), room = borrow('room', roomTexture), decals = borrow(sheet, () => decalTexture(id, team));
  const marks = MARKS[id], worn = look === 'diorama' ? 1 : 0, gaming = look === 'table' ? 1 : 0;
  const coat = COATED[own as Coat] as string | undefined;
  const make = (slot: Slot): Material => {
    const kind = kindOf(slot), color = slot === 'paint' ? coat ?? own ?? (gaming ? GAMING : PAINT)[id] : slot === 'decal' ? '#ffffff' : PLAIN[slot];
    const m = new MeshStandardMaterial({ envMap: room, envMapIntensity: coat && slot === 'paint' ? 1.5 : MIRROR[kind] * (worn ? 1 : 1.15), side: FrontSide });
    // The vertex colours are masks, so they are read by the shader and never multiplied in
    m.defines = { STANDARD: '', USE_UV: '' };
    if (kind === 'decal') Object.assign(m, { map: decals, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const uniforms = {
      uNoise: { value: noise },
      uWorn: { value: worn },
      uGaming: { value: gaming },
      uBase: { value: new Color(color) },
      uCamoA: { value: new Color(camo?.a ?? '#000000') },
      uCamoB: { value: new Color(camo?.b ?? '#000000') },
      uCamo: { value: !own && camo && (gaming ? camo.table : camo.kit) ? 1 : 0 },
      uCoat: { value: coat ? 1 : 0 },
      uCover: { value: new Vector2(...(camo?.over ?? [1, 1])) },
      uSeat: { value: new Color(seat ?? '#000000') },
      uSeated: { value: seat === null ? 0 : 1 },
      uBand: { value: marks.band },
      uPanel: { value: marks.panel },
      uPanelAt: { value: marks.panelAt },
      uDeck: { value: marks.deck },
      ...(kind !== 'decal' && { uKind: { value: SURFACES.indexOf(kind) } }),
    };
    m.userData.uniforms = uniforms;
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      patch(shader, kind);
    };
    // One program for the decals and one for all else: what differs between surfaces, tanks and looks is in the uniforms
    m.customProgramCacheKey = () => (kind === 'decal' ? 'dress-decal' : 'dress');
    m.name = id + '-' + look + '-' + slot;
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
