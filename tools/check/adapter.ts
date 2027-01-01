/**
 * What `couchgames-sdk/check` needs to know about this game: how a recorded one goes on, which things are in the picture, and which
 * limits they have. The picture is that of scene/stage.ts and look/ as always, only that nobody draws it (pretended.ts).
 * `npm run look`, tests/steady.test.ts
 */
import type { Happened, Limits, Play, Recording, Start, Subject } from 'couchgames-sdk/check';
import type { Scene } from 'three';
import { KIND_IDS, TICK } from '../../core/content';
import type { Frame } from '../../core/frame';
import { COLS, ROWS } from '../../core/map';
import { TANK_IDS, TANK_OF, TEAM_IDS, type Crew } from '../../core/roster';
import { createGameEffects } from '../../look/effects';
import { Pace } from '../../scene/pace';
import type { Part } from '../../scene/parts';
import { Stage3D } from '../../scene/stage';
import battle from '../../tests/plays/battle.json';
import corners from '../../tests/plays/corners.json';
import eight from '../../tests/plays/eight.json';
import fort from '../../tests/plays/fort.json';
import general from '../../tests/plays/general.json';
import finale from '../../tests/plays/finale.json';
import hunt from '../../tests/plays/hunt.json';
import levers from '../../tests/plays/levers.json';
import turrets from '../../tests/plays/turrets.json';
import yard from '../../tests/plays/yard.json';
import grenades from '../../tests/plays/grenades.json';
import launchers from '../../tests/plays/launchers.json';
import thrown from '../../tests/plays/thrown.json';
import missions from '../../tests/plays/missions.json';
import online from '../../tests/plays/online.json';
import parts from '../../tests/plays/parts.json';
import rockets from '../../tests/plays/rockets.json';
import sappers from '../../tests/plays/sappers.json';
import { EXCEPTIONS } from './fine';
import { Here, Online, type Said } from './games';
import { another, Happens } from './happens';
import { Lens } from './lens';
import { browser, WebGLRenderer } from './pretended';
import type { Setup } from './setups';

/** Any will do, one for each seat */
const COLORS = ['#1f7ae0', '#ff8a00', '#ffe14d', '#e5468f', '#22b8b0', '#8e4bd8', '#8fd63a', '#f4f4f4'];
const EMPTY: Frame = { phase: 'card', t: 0, mission: -1, last: 0, lives: 0, foes: 0, grid: '0'.repeat(COLS * ROWS), tanks: [], shells: [], mines: [], events: [] };
/** Milliseconds: online a frame gets to the picture a little after the time of the picture that the browser names */
const LATER = 1;

/** The private parts of the stage that are put back to how they begin */
interface Inside { parts: Part[]; shake: number; pace: Pace; crew: readonly (Crew | undefined)[]; scene: Scene }
const EFFECTS = 2;

/**
 * Whatever three.js makes gets a number out of `Math.random()`. What is made once and kept for later plays must not take it from the
 * row that is held still for this one, otherwise sparks would fly in another way after another play.
 */
function aside<T>(does: () => T): T {
  const row = Math.random;
  Math.random = () => 0.5;
  try { return does(); } finally { Math.random = row; }
}

/** One table for all plays: its models take longer to make than to play with */
let made: Stage3D | null = null;
function makeTable(): Stage3D {
  const stage = new Stage3D(browser(), COLORS), { parts } = stage as unknown as Inside;
  parts.forEach((p, i) => {
    if (i === EFFECTS) return;
    const push = p.push.bind(p), update = p.update.bind(p);
    p.push = (frame, clean) => aside(() => push(frame, clean));
    p.update = (moment) => aside(() => update(moment));
  });
  // The effects measure every tank when it is there for the first time
  stage.push({ ...EMPTY, crew: TANK_IDS.map((tank) => ({ tank, team: TEAM_IDS[0]!, bot: false })), tanks: TANK_IDS.map((_, i) => [i, -1 - i, 1 + i, 1, 0, 0, 0]) }, 0);
  return stage;
}
/** Nothing is left of the play before: the effects are new, they count on in secret, and so are the times of the stage */
function table(): { stage: Stage3D; lens: Lens } {
  const stage = (made ??= aside(makeTable)), inside = stage as unknown as Inside, before = inside.parts[EFFECTS]!;
  Object.assign(stage, { prev: null, next: null, at: 0, last: 0, shake: 0, gap: 1000 / 60, pace: new Pace(3) });
  const effects = aside(() => createGameEffects('table', (who) => (who < 0 ? inside.crew[-1 - who]?.tank ?? 'sherman' : TANK_OF[KIND_IDS[who]!]))({
    colors: () => COLORS, aims: () => null, low: () => false, shake: (seconds) => { inside.shake = Math.max(inside.shake, seconds); },
  }));
  inside.scene.remove(before.group);
  before.dispose();
  inside.scene.add(effects.group);
  inside.parts[EFFECTS] = effects;
  stage.push(EMPTY, 0);
  stage.draw(0);
  return { stage, lens: new Lens(inside.scene) };
}

async function begin({ seed, setup, pictures }: Start): Promise<Play<Said>> {
  const { mode, skip = 0 } = setup as Setup, way = mode === 'online' ? new Online(seed, setup as Setup) : new Here(seed, setup as Setup);
  for (let i = 0; i < skip; i++) way.step();
  const play = { input: (said: Said) => way.input(said), step: () => way.step(), state: () => way.game };
  if (!pictures) return play;

  const { stage, lens } = table(), happens = new Happens();
  let now = 1000, shown = null as Frame | null;
  return {
    ...play,
    picture(seconds) {
      now += seconds * 1000;
      const events: Happened[] = [];
      let cut = false;
      lens.thrown = []; lens.replaced = []; lens.landed = [];
      for (const [frame, ago] of way.frames(seconds)) {
        cut ||= !!shown && another(shown, frame);
        events.push(...happens.next(frame, now / 1000));
        stage.push(frame, mode === 'online' ? now + LATER : now - ago * 1000);
        shown = frame;
      }
      stage.draw(now);
      const { scene, camera } = WebGLRenderer.seen!;
      const things = shown ? lens.things(scene, camera, shown) : [];
      events.push({ name: 'is thrown', of: lens.thrown }, { name: 'makes room', of: lens.replaced }, { name: 'lands', of: lens.landed });
      return { things, events, counts: lens.counts, cut };
    },
  };
}

/** Tiles: a third of a pixel on a screen 1920 wide. Whatever travels online is rounded to about that. */
const SMALL: Limits = { back: 0.006 };
/** Tiles that a tank may be aside of its way at once: what one step takes it, and a little more */
const TANK: Limits = { jump: 0.08 };
/** It goes along with the hull and shakes no more than that */
const ON_TANK: Limits = { ...TANK, back: 0.0088 };
/** Most turrets are where they are aimed at once, see AT_ONCE in core/content.ts */
const AIMS: Limits = { ...TANK, jumpTurn: 360 };
/** The ring of a launcher runs faster and faster, and it swings with the turret: far out one step takes it over tiles */
const SIGHT: Limits = { jump: 3, jumpTurn: 360 };

const subject: Subject<Said> = {
  name: 'ricotin', step: 1000 * TICK, begin,
  plays: { battle, eight, missions, yard, hunt, fort, general, finale, rockets, grenades, launchers, thrown, online, corners, levers, turrets, parts, sappers } as unknown as Record<string, Recording<Said>>,
  kinds: {
    picture: { back: 0.5 }, hull: TANK, turret: AIMS, barrel: AIMS, armour: ON_TANK, number: ON_TANK, shot: ON_TANK,
    shell: SMALL, rocket: SMALL, missile: SMALL, grenade: SMALL, riser: SMALL, ring: SMALL, sight: SIGHT, mine: SMALL, stack: {}, cube: SMALL, wreck: SMALL, chip: SMALL, closed: {}, warning: {}, shield: ON_TANK, post: ON_TANK, sign: ON_TANK, line: AIMS, top: AIMS, box: SMALL, flag: {}, paper: {},
  },
  // One more small shape than fits in the pool of look/effects.ts, and the last ones are not drawn: tracers and aim
  // Up to four people in the campaign, each with a tank built up in a way of its own: about 20 draw calls for a whole one
  counts: { sprites: 1119, calls: 150, built: 80 },
  exceptions: EXCEPTIONS,
};
export default subject;
export { recorded } from './record';
