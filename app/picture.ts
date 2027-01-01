/** The picture of the game: making it, and what has to be told to it. */
import type { Frame } from '../core/frame';
import { COLS, ROWS } from '../core/map';
import { blind } from '../scene/blind';
import { makeStage, type AnyStage } from '../scene/make';
import type { Room } from '../scene/parts';
import { compact } from './layer';
import { colorsOf, type State } from './state';

/** null while the picture is being made. Everything else goes on, only a running game waits for it. */
export let stage: AnyStage | null = null;
let announced = false, failed = false, say = (): void => {};

const EMPTY_GRID = '0'.repeat(COLS * ROWS);
/** Clears blocks and battle units during map-table menus so the open table stays readable behind the tiles */
const shownFrame = (frame: Frame, clear = false): Frame =>
  (clear || frame.phase === 'pick' ? { ...frame, grid: EMPTY_GRID, tanks: [], shells: [], mines: [], rockets: [], lobs: [], aiming: [], events: [] } : frame);

export const paint = (s: State): void => { if (stage) stage.colors = colorsOf(s); };
/** due: when its step should have been made, which is a little before the picture in which it was. The next pictures count from there. */
export const pushFrame = (frame: Frame, due = performance.now(), clear = false): void => stage?.push(shownFrame(frame, clear), due);
/** The lobby takes its curtain away as soon as there is something to see, if only the words that it cannot be shown */
export function announce(ready: () => void): void {
  say = () => {
    if (announced || !(stage || failed)) return;
    announced = true;
    stage?.draw(performance.now());
    ready();
  };
  say();
}

const DESK: Room = { left: 0, right: 0, top: 46, bottom: 0 };
/** In a visit the code of the lobby and the line beside it take so much of the height, see style.css: a tank below them would not be seen */
const LOBBY = 0.09;
/** The row with everybody at the bottom, for more than four people: see #crew in style.css */
const CREW = 0.055;
/** What the layer has around its box besides the notch, see style.css */
const MARGIN = 8;
let edges: Room | null = null;
/** Also after what lies around the table has changed */
export const measureAgain = (): void => { edges = null; };
addEventListener('resize', measureAgain);
// The line at the top wraps on a narrow screen
if ('ResizeObserver' in window) new ResizeObserver(measureAgain).observe(document.getElementById('hud')!);

/** What of the screen is not for the table. Asked for in every picture, so measured only after a change. */
function room(): Room {
  if (edges) return edges;
  const { classList } = document.body, bottom = classList.contains('crowd') ? innerHeight * CREW : 0;
  if (classList.contains('couch')) return (edges = { ...DESK, top: innerHeight * LOBBY, bottom });
  if (!compact.matches) return (edges = { ...DESK, bottom });
  const around = getComputedStyle(document.getElementById('layer')!), notch = (side: string): number => Math.max(0, parseFloat(side) - MARGIN || 0);
  // Upright the table is small anyway: it goes up, and the thumbs have the lower part for themselves
  const thumbs = matchMedia('(pointer: coarse) and (orientation: portrait)').matches;
  edges = {
    left: notch(around.paddingLeft), right: notch(around.paddingRight),
    top: Math.max(36, document.getElementById('hud')!.offsetHeight),
    bottom: thumbs ? Math.round(innerHeight * 0.3) : notch(around.paddingBottom),
  };
  return edges;
}

/** The way back from the desk to the page, which the picture only knows the other way round */
export function toPage(x: number, y: number): { x: number; y: number } {
  let px = innerWidth / 2, py = innerHeight / 2;
  for (let i = 0; i < 3; i++) {
    const at = stage!.toDesk(px, py), right = stage!.toDesk(px + 20, py), down = stage!.toDesk(px, py + 20);
    const a = (right.x - at.x) / 20, b = (down.x - at.x) / 20, c = (right.y - at.y) / 20, d = (down.y - at.y) / 20, det = a * d - b * c;
    if (!det) break;
    px += (d * (x - at.x) - b * (y - at.y)) / det;
    py += (a * (y - at.y) - c * (x - at.x)) / det;
  }
  return { x: px, y: py };
}

export async function picture(s: State, on: HTMLCanvasElement): Promise<void> {
  const made = await makeStage(on, colorsOf(s), room);
  if (!made) {
    failed = s.no3d = true;
    return say();
  }
  // What has happened in the frame has been seen and heard already
  made.push(shownFrame({ ...s.frame, events: [] }), performance.now());
  stage = made;
  paint(s);
  say();
  // For the browser tests: asking the canvas for its context would give it one
  document.body.dataset.view = blind ? 'blind' : '3d';
}
