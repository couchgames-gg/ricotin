/**
 * The forty missions of the campaign, four chapters of ten, every one with a map drawn by hand.
 *
 * WHO DRAWS A MAP needs only this. A mission is a drawing of 15 lines with 22 signs each:
 *
 *   .          free
 *   #          wall: stops everything, shells bounce off it
 *   +          cubes: stop everything, until a mine or a rocket goes off next to them. A door.
 *   ~          ink: stops tanks, shells fly over it
 *   o          a mine that lies there from the start. It belongs to nobody, goes off when it is shot or driven over (by
 *              anybody), never by itself. It reaches 2.1 tiles: cubes, tanks and other mines within that go with it.
 *   S Z        where players start, two camps of two: S for the first two, Z for the third and the fourth. The camps are in
 *              different places, so that nobody stands in the way, and no enemy has a free line to either of them.
 *   t c b n r  tack (stands, slow), crank (plain), crumb (lays mines), needle (fast straight shots), trio (keeps shooting),
 *   p h m s    prism (slow, shots off two walls), hornet (quick and good), moth (is only seen when it shoots), stag (hunts)
 *   a k v      shield (holds everything from the front, not a mine), rocketeer (announces a rocket that blows cubes away),
 *              supply tank (no gun, flees, drops a box with a life)
 *   f e d      flea (fast and light, comes in packs), kite (steers a missile around corners, it can be shot down), toad (no gun, lobs
 *              grenades over walls at where one of its own has just seen somebody)
 *   l q        mole (no gun, closes passages with mines or leaves one right beside somebody), cracker (no gun, drives at people and blows up)
 *   T C B ...  the same letter in capitals keeps its post until it sees somebody or something goes off near it, see POST in
 *              core/content.ts. S is taken, a stag that waits is G.
 *              From mission 6 on they leave it by themselves after some seconds (`out` of WITS). No t after mission 5: nobody
 *              may stand around, and tests/push.test.ts names whoever does not get away from where they begin.
 *   X          the boss of the chapter: the giant in one, the twins (two X) in two, the fortress in three, the general in four
 *
 * The outermost line of the drawing is part of the field: around it there is a border that shells bounce off, no wall is needed.
 *
 * `more` says who comes on top: `two` from two players on, `three` from three players on, `four` on top of that with four.
 * "c 18,3; T 12,10" is a crank in column 18 of line 3, both counted from 0, and a tack at its post.
 *
 * The title of a mission stands in app/texts.ts, `missions`, in both languages. tests/maps.test.ts checks every map and says
 * what is wrong with it, `npm run campaign -- --only 14` plays one. A mission that is not drawn yet gets a map of the old campaign.
 *
 * What makes a good one: sections with narrow passages, so that one clears one and pushes on into the next; a short dangerous
 * way and a long safe one; corners for shots off the wall; enemies that stand where they stand for a reason, those of later
 * sections at their posts. Every enemy has to be reachable, cubes count as doors. A tank is 0.86 wide and fits through 1 tile,
 * a boss needs 2. Mission 5 has something special, 10 the boss, about every sixth one a supply tank.
 */
import type { KindId } from '../content';
import type { Foe, Level, Spot } from '../levels';
import { BOOK, COLS, EMPTY, INK, ROWS, SUGAR, type Grid } from '../map';
import { ONE } from './one';
import { TWO } from './two';
import { THREE } from './three';
import { FOUR } from './four';

export interface Mission { map: string; more?: { two?: string; three?: string; four?: string } }

export const CHAPTER = 10;
export const CHAPTERS: readonly (readonly Mission[])[] = [ONE, TWO, THREE, FOUR];
/** The boss of every chapter */
export const BOSS_OF: readonly KindId[] = ['giant', 'twin', 'fort', 'general'];
const GROUND: Record<string, number> = { '.': EMPTY, '#': BOOK, '+': SUGAR, '~': INK };
const LETTERS: Record<string, KindId> = { t: 'tack', c: 'crank', b: 'crumb', n: 'needle', r: 'trio', p: 'prism', h: 'hornet', m: 'moth', s: 'stag', a: 'shield', k: 'rocketeer', v: 'supply', f: 'flea', e: 'kite', d: 'toad', l: 'mole', q: 'cracker' };

/** Which enemy a letter is, and whether it keeps its post. null: none */
function foeOf(sign: string, chapter: number): Pick<Foe, 'kind' | 'post'> | null {
  if (sign === 'X') return { kind: BOSS_OF[chapter]! };
  if (sign === 'G') return { kind: 'stag', post: true };
  const kind = sign === 'S' || sign === 'Z' ? undefined : LETTERS[sign.toLowerCase()];
  return kind ? { kind, ...(sign !== sign.toLowerCase() && { post: true }) } : null;
}
/** The enemies of "c 18,3; T 12,10" */
function extra(list: string | undefined, chapter: number): Foe[] {
  return (list ?? '').split(';').map((x) => x.trim()).filter(Boolean).map((one) => {
    const [sign, at] = one.split(/\s+/) as [string, string], foe = foeOf(sign, chapter), [c, r] = (at ?? '').split(',').map(Number);
    if (!foe || !(c! >= 0 && c! < COLS && r! >= 0 && r! < ROWS)) throw new Error(`"${one}" is no enemy with a place`);
    return { ...foe, x: c! + 0.5, y: r! + 0.5 };
  });
}

/** Throws with the reason if the drawing is no map */
export function parse(m: Mission, chapter: number, players: number): Level {
  const lines = m.map.trim().split('\n').map((l) => l.trim());
  if (lines.length !== ROWS) throw new Error(`${lines.length} lines instead of ${ROWS}`);
  const grid: Grid = [], camps: Record<string, Spot[]> = { S: [], Z: [] }, foes: Foe[] = [], mines: Spot[] = [];
  lines.forEach((line, r) => {
    if (line.length !== COLS) throw new Error(`line ${r} has ${line.length} signs instead of ${COLS}`);
    Array.from(line).forEach((sign, c) => {
      const at = { x: c + 0.5, y: r + 0.5 }, foe = foeOf(sign, chapter);
      grid.push(GROUND[sign] ?? EMPTY);
      if (foe) { foes.push({ ...foe, ...at }); return; }
      if (camps[sign]) { camps[sign].push(at); return; }
      if (sign === 'o') { mines.push(at); return; }
      if (!(sign in GROUND)) throw new Error(`"${sign}" in line ${r}, column ${c}, means nothing`);
    });
  });
  const starts = [...camps.S!, ...camps.Z!];
  if (starts.length !== 4) throw new Error(`${starts.length} starts instead of 4`);
  if (players > 1) foes.push(...extra(m.more?.two, chapter));
  if (players > 2) foes.push(...extra(m.more?.three, chapter));
  if (players > 3) foes.push(...extra(m.more?.four, chapter));
  return { grid, start: starts[0]!, starts, foes, ...(mines.length && { mines }) };
}

/** null: this mission is not drawn (yet) */
export function drawn(n: number, players: number): Level | null {
  const chapter = Math.floor((n - 1) / CHAPTER), m = CHAPTERS[chapter]?.[(n - 1) % CHAPTER];
  return m ? parse(m, chapter, players) : null;
}
/** The numbers of all missions that are drawn */
export const drawnMissions = (): number[] => CHAPTERS.flatMap((all, i) => all.map((_, k) => i * CHAPTER + k + 1));
