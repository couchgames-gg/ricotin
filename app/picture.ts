/** The picture of the game: making it, and what has to be told to it. */
import type { Frame } from '../core/frame';
import { blind } from '../scene/blind';
import { makeStage, type AnyStage } from '../scene/make';
import type { Room } from '../scene/parts';
import { compact } from './layer';
import { colorsOf, type State } from './state';

/** null while the picture is being made. Everything else goes on, only a running game waits for it. */
export let stage: AnyStage | null = null;
let announced = false, failed = false, say = (): void => {};

export const paint = (s: State): void => { if (stage) stage.colors = colorsOf(s); };
/** due: when its step should have been made, which is a little before the picture in which it was. The next pictures count from there. */
export const pushFrame = (frame: Frame, due = performance.now()): void => stage?.push(frame, due);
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
/** What the layer has around its box besides the notch, see style.css */
const MARGIN = 8;
let edges: Room | null = null;
const measureAgain = (): void => { edges = null; };
addEventListener('resize', measureAgain);
// The line at the top wraps on a narrow screen
if ('ResizeObserver' in window) new ResizeObserver(measureAgain).observe(document.getElementById('hud')!);

/** What of the screen is not for the table. Asked for in every picture, so measured only after a change. */
function room(): Room {
  if (edges) return edges;
  if (document.body.classList.contains('visit')) return (edges = { ...DESK, top: innerHeight * LOBBY });
  if (!compact.matches) return DESK;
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

export async function picture(s: State, on: HTMLCanvasElement): Promise<void> {
  const made = await makeStage(on, colorsOf(s), room);
  if (!made) {
    failed = s.no3d = true;
    return say();
  }
  // What has happened in the frame has been seen and heard already
  made.push({ ...s.frame, events: [] }, performance.now());
  stage = made;
  paint(s);
  say();
  // For the browser tests: asking the canvas for its context would give it one
  document.body.dataset.view = blind ? 'blind' : '3d';
}
