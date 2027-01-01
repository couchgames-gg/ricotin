/**
 * Two ways the game could look with real tanks, to be compared in look.html. Nothing in the game uses this folder yet.
 * Same space as scene/parts.ts: x column, z row, y up, one tile is 1. A model looks along +x, an angle a of the rules is rotation.y = -a.
 */
import type { BufferGeometry, Color, Fog, Light, Material, Object3D } from 'three';
import type { MakePart } from '../scene/parts';
import type { Parts } from '../core/content';
import type { TankId, TeamId } from '../core/roster';

export { TANK_IDS, TANK_IDS as TANKS, TEAM_IDS } from '../core/roster';
export type { TankId, TeamId };
/** table: miniatures on the map table of a planning room. kit: painted plastic models on the desk. diorama: weathered miniatures in a landscape, no longer wanted and not in the page. */
export const LOOKS = ['table', 'kit', 'diorama'] as const;
export type LookId = (typeof LOOKS)[number];

/** What a surface is made of. One mesh per slot and moving piece. bronze, silver, titanium: the stages of what a tank is built up with, seat: what is in the colour of the player, see shape-built.ts. decal: thin sheets for numbers and signs just above the paint. */
export const SLOTS = ['paint', 'steel', 'rubber', 'wood', 'cloth', 'dark', 'bronze', 'silver', 'titanium', 'seat', 'decal'] as const;
export type Slot = (typeof SLOTS)[number];
/**
 * Every geometry has position, normal, uv and color.
 * uv: box projection, 1 is one tile, so that every texture has the same scale everywhere. Slot decal: 0 to 1 over its own sheet instead.
 * color, not a colour but three masks from 0 to 1: r is how much an edge sticks out and gets worn, g how close to the ground and
 * dusty it is, b how much light reaches it (1 open, 0 deep in a corner).
 */
export type Piece = Partial<Record<Slot, BufferGeometry>>;
export interface TankShape {
  /** Stands on y = 0 with its middle at 0/0. Everything that neither turns nor rolls. */
  hull: Piece;
  /** Around its own axis at 0/0, y as on the tank. turretAt: where that axis is on the hull. */
  turret: Piece;
  turretAt: number;
  /** The barrel with its shield, in the space of the turret. Slides back along x when it fires. */
  gun: Piece;
  /** One wheel of every kind around 0/0/0, its axis along z, and where they are: x, y, z. Turned by the way the tank goes. */
  wheels: readonly { piece: Piece; radius: number; at: readonly (readonly [x: number, y: number, z: number])[] }[];
  /** One link of the track, its middle at 0/0/0, and the closed way it takes in the x/y plane at z = 0, by distance. */
  link: Piece;
  links: number;
  path: (way: number) => { x: number; y: number; angle: number };
  /** Length of that way, and z of the left and the right track */
  around: number;
  trackAt: number;
  /** Distance of the muzzle from the axis of the turret, and its height */
  muzzle: number;
  muzzleY: number;
  /** For the text next to it */
  facts: { name: string; year: number; country: string; length: number; width: number; height: number; tons: number; gun: string };
}
export type MakeShape = (id: TankId, parts?: Parts) => TankShape;

/**
 * Colours and textures of a tank in one look. dispose frees textures and materials. seat: a small sign in the colour of the
 * player, or null. team: whose flag the tank carries, null or left out for none.
 */
export type Dress = (id: TankId, look: LookId, seat: string | null, team?: TeamId | null, /** Instead of the usual paint: the colour of an enemy that shares its model, or the name of a coat */ paint?: string) => { materials: Record<Slot, Material>; dispose(): void };

/** Everything around the tanks in one look: field, walls, light, sky */
export interface Setting {
  /** In place of createDesk: builds the field from Frame.grid */
  field: MakePart;
  lights(): { objects: Object3D[]; key: Light };
  background: Color;
  fog: Fog | null;
  exposure: number;
}
