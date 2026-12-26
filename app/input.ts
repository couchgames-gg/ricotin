/** Keyboard with mouse, and controllers. Whoever presses fire takes a seat. */
export interface Aimed { x: number; y: number }
export interface Intent {
  mx: number; my: number; aim: number | null;
  /** Fresh presses since the last call */
  fire: boolean; mine: boolean;
  /** Controllers only, for the menus: Start, A, B and one step with the pad or the stick */
  start: boolean; ok: boolean; back: boolean; step: -1 | 0 | 1;
}
export interface Device {
  readonly id: string;
  read(from: Aimed | null): Intent;
  readonly there: boolean;
}

const held = new Set<string>();
let hits = new Set<string>();
const mouse = { x: 0, y: 0, seen: false };
const on = (...keys: string[]): number => (keys.some((k) => held.has(k)) ? 1 : 0);
const take = (...keys: string[]): boolean => { const was = keys.some((k) => hits.has(k)); keys.forEach((k) => hits.delete(k)); return was; };
const point = (e: PointerEvent): void => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.seen = true; };

export class Desk implements Device {
  readonly id = 'keys';
  readonly there = true;
  constructor(private readonly toDesk: (x: number, y: number) => Aimed) {}
  read(from: Aimed | null): Intent {
    const at = this.toDesk(mouse.x, mouse.y);
    return {
      mx: on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft'), my: on('KeyS', 'ArrowDown') - on('KeyW', 'ArrowUp'),
      aim: from && mouse.seen ? Math.atan2(at.y - from.y, at.x - from.x) : null, fire: take('Mouse0'), mine: take('Space', 'Mouse2'),
      start: false, ok: false, back: false, step: 0,
    };
  }
}

const getPads = (): (Gamepad | null)[] => Array.from(navigator.getGamepads?.() ?? []);
export const connectedPads = (): number[] => getPads().flatMap((p) => (p?.connected ? [p.index] : []));

export class Pad implements Device {
  readonly id: string;
  private was = 0;
  constructor(readonly index: number) { this.id = `pad${index}`; }
  private get pad(): Gamepad | null { return getPads()[this.index] ?? null; }
  get there(): boolean { return !!this.pad?.connected; }
  read(): Intent {
    const p = this.pad, down = (i: number) => !!p?.buttons[i]?.pressed, x = p?.axes[0] ?? 0, y = p?.axes[1] ?? 0, ax = p?.axes[2] ?? 0, ay = p?.axes[3] ?? 0;
    const back = down(12) || down(14) || x < -0.6 || y < -0.6, on = down(13) || down(15) || x > 0.6 || y > 0.6;
    const bits = [down(7) || down(0) || down(5), down(6) || down(2) || down(4), down(9), down(0), down(1), back, on];
    const now = bits.reduce((sum, is, i) => sum | (is ? 1 << i : 0), 0), hit = now & ~this.was;
    this.was = now;
    const dx = (down(15) ? 1 : 0) - (down(14) ? 1 : 0), dy = (down(13) ? 1 : 0) - (down(12) ? 1 : 0), walks = Math.hypot(x, y) > 0.22;
    return {
      mx: walks ? x : dx, my: walks ? y : dy, aim: Math.hypot(ax, ay) > 0.35 ? Math.atan2(ay, ax) : null,
      fire: !!(hit & 1), mine: !!(hit & 2), start: !!(hit & 4), ok: !!(hit & 8), back: !!(hit & 16), step: hit & 32 ? -1 : hit & 64 ? 1 : 0,
    };
  }
}

export function listen(onKey: (code: string) => void, onPoint: () => void): void {
  addEventListener('keydown', (e) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    held.add(e.code); hits.add(e.code); onKey(e.code);
  });
  addEventListener('keyup', (e) => held.delete(e.code));
  addEventListener('blur', () => held.clear());
  addEventListener('pointermove', (e) => { point(e); onPoint(); });
  // A click on a button is meant for the button, it is never a shot
  addEventListener('pointerdown', (e) => { point(e); if (!(e.target as Element).closest('button')) hits.add(`Mouse${e.button}`); });
  addEventListener('contextmenu', (e) => e.preventDefault());
}
export const forgetPresses = (): void => { hits = new Set(); };
