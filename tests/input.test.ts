/** Fake events and fake controllers. The menu repeat tests follow Rotbox (tests/unit/input.test.ts). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Handler = (e: unknown) => void;
let handlers: Record<string, Handler[]>, clock: number, gamepads: ReturnType<typeof gamepad>[];
let input: typeof import('../app/input');
let keyed: string[];

function gamepad(id = 'Xbox 360 Controller (XInput STANDARD GAMEPAD)') {
  return { id, index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
}

beforeEach(async () => {
  handlers = {}; clock = 1000; gamepads = []; keyed = [];
  vi.resetModules();
  vi.stubGlobal('addEventListener', (type: string, h: Handler) => { (handlers[type] ??= []).push(h); });
  vi.stubGlobal('navigator', { language: 'en', getGamepads: () => gamepads });
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  input = await import('../app/input');
  input.listen((code) => keyed.push(code), () => {});
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function fire(type: string, event: object) {
  const e = { type, target: { closest: () => null }, prevented: false, preventDefault() { this.prevented = true; }, ctrlKey: false, metaKey: false, altKey: false, repeat: false, ...event };
  for (const h of handlers[type] ?? []) h(e);
  return e;
}
const down = (code: string, more: object = {}) => fire('keydown', { code, ...more });
const up = (code: string) => fire('keyup', { code });
const mouseAt = (type: string, x: number, y: number, button = 0, more: object = {}) => fire(type, { screenX: x, screenY: y, clientX: x, clientY: y, button, ...more });
const desk = () => new input.Desk((x, y) => ({ x, y }));
const me = { x: 0, y: 0 };

describe('Touch', () => {
  it('the mouse events that a browser sends after a touch are no shot and no use of the mouse', () => {
    const d = desk();
    fire('pointerdown', { pointerType: 'touch' });
    clock += 100;
    fire('pointerup', { pointerType: 'touch' });
    clock += 300;
    mouseAt('mousemove', 300, 200); mouseAt('mousedown', 300, 200); fire('mouseup', { button: 0 });
    expect(d.read(me)).toMatchObject({ fire: false, firing: false });
    expect(d.takeUsed()).toBe(false);
  });
  it('a real mouse counts again a moment later', () => {
    const d = desk();
    fire('pointerdown', { pointerType: 'touch' });
    clock += 1500;
    fire('pointerdown', { pointerType: 'mouse' });
    mouseAt('mousedown', 5, 5);
    expect(d.read(me).fire).toBe(true);
  });
});

describe('Keyboard', () => {
  it('walks with WASD, and nothing aiming means aiming where it walks', () => {
    const d = desk();
    expect(d.read(me)).toMatchObject({ mx: 0, my: 0, aim: null });
    down('KeyS');
    expect(d.read(me)).toMatchObject({ mx: 0, my: 1, aim: Math.PI / 2, dir: null, step: 0 });
    up('KeyS');
    expect(d.read(me).aim).toBeNull();
  });

  it('Space, J and left mouse fire; right mouse, left Alt, V and K drop mines, once per press', () => {
    const d = desk();
    for (const k of ['Space', 'KeyJ']) { down(k); up(k); expect(d.read(me), k).toMatchObject({ fire: true, mine: false }); expect(d.read(me).fire).toBe(false); }
    for (const k of ['AltLeft', 'KeyV', 'KeyK']) { down(k, { altKey: k === 'AltLeft' }); up(k); expect(d.read(me), k).toMatchObject({ fire: false, mine: true }); }
    mouseAt('mousedown', 5, 5); expect(d.read(me)).toMatchObject({ fire: true, mine: false });
    mouseAt('mousedown', 5, 5, 2); expect(d.read(me)).toMatchObject({ fire: false, mine: true });
  });

  it('keeps a press between two reads, counts it once, and ignores repeats', () => {
    const d = desk();
    down('Space'); up('Space'); down('Space'); up('Space');
    expect(d.read(me).fire).toBe(true);
    expect(d.read(me).fire).toBe(false);
    down('Space'); d.read(me);
    expect(down('Space', { repeat: true }).prevented).toBe(true);
    expect(d.read(me).fire).toBe(false);
    expect(keyed).toEqual(['Space', 'Space', 'Space']);
  });

  it('says that fire is held until it is let go, or the window is left', () => {
    const d = desk();
    down('Space'); d.read(me);
    expect(d.read(me)).toMatchObject({ fire: false, firing: true });
    up('Space'); expect(d.read(me).firing).toBe(false);
    mouseAt('mousedown', 5, 5); d.read(me);
    expect(d.read(me)).toMatchObject({ fire: false, firing: true });
    mouseAt('mouseup', 5, 5); expect(d.read(me).firing).toBe(false);
    mouseAt('mousedown', 5, 5); fire('blur', {});
    expect(d.read(me).firing).toBe(false);
  });

  it('a click on a button is not a shot', () => {
    const d = desk();
    mouseAt('mousedown', 5, 5, 0, { target: { closest: () => ({}) } });
    expect(d.read(me).fire).toBe(false);
  });

  it('leaves shortcuts alone, but Alt does not block the other keys of the game', () => {
    const d = desk();
    expect(down('KeyW', { ctrlKey: true }).prevented).toBe(false);
    down('KeyD', { metaKey: true });
    expect(down('KeyM', { altKey: true }).prevented).toBe(false);
    expect(d.read(me)).toMatchObject({ mx: 0, my: 0 });
    expect(keyed).toEqual([]);
    expect(down('KeyW', { altKey: true }).prevented).toBe(true);
    expect(d.read(me).my).toBe(-1);
    expect(down('Enter').prevented).toBe(false);
    expect(up('AltLeft').prevented).toBe(true);
  });

  it('lets go of everything when the window loses the focus', () => {
    const d = desk();
    down('KeyW'); down('ArrowLeft');
    fire('blur', {});
    clock += 300;
    expect(d.read(me)).toMatchObject({ mx: 0, my: 0, aim: null });
  });

  it('forgets presses when asked to', () => {
    down('Space');
    input.forgetPresses();
    expect(desk().read(me).fire).toBe(false);
  });

  it('whatever aimed last counts, a small bump of the mouse does not', () => {
    const d = desk();
    d.read(me);
    down('ArrowUp');
    expect(d.read(me).aim).toBeCloseTo(-Math.PI / 2);
    mouseAt('mousemove', 100, 0); clock += 400; mouseAt('mousemove', 110, 0);
    expect(d.read(me).aim).toBeCloseTo(-Math.PI / 2);
    mouseAt('mousemove', 140, 0);
    expect(d.read(me).aim).toBeCloseTo(0);
    expect(d.labels.fire).toBe('Mouse L');
    up('ArrowUp'); down('ArrowLeft');
    expect(d.read(me).aim).toBeCloseTo(Math.PI);
    expect(d.labels.fire).toBe('Space');
  });

  it('the mouse keeps the aim while walking, the arrows give it back to the walking direction', () => {
    const d = desk();
    d.read(me);
    down('KeyS'); down('ArrowLeft'); d.read(me);
    up('ArrowLeft');
    clock += 100;
    expect(d.read(me).aim).toBeCloseTo(Math.PI);
    clock += 150;
    expect(d.read(me).aim).toBeCloseTo(Math.PI / 2);
    mouseAt('mousedown', 50, 0);
    clock += 500;
    expect(d.read(me).aim).toBeCloseTo(0);
  });

  it('a new run aims without the mouse until it moves, and then at once', () => {
    const d = desk();
    d.read(me);
    mouseAt('mousemove', 0, 0); mouseAt('mousemove', 100, 0);
    expect(d.mouseAims).toBe(true);
    d.freshAim();
    expect(d.mouseAims).toBe(false);
    mouseAt('mousedown', 100, 0, 0, { target: { closest: () => ({}) } });
    expect(d.read(me).aim).toBeNull();
    mouseAt('mousemove', 140, 0);
    expect(d.mouseAims).toBe(true);
    expect(d.read(me).aim).toBeCloseTo(0);
  });

  it('moving the mouse over a menu is not aiming', () => {
    const d = desk();
    d.read(null);
    mouseAt('mousemove', 0, 0); mouseAt('mousemove', 200, 0);
    down('KeyS');
    expect(d.read(me).aim).toBeCloseTo(Math.PI / 2);
  });
});

describe('Controller', () => {
  const pad = (id?: string) => { const raw = gamepad(id); gamepads = [raw]; return { raw, d: new input.Pad(0) }; };

  it('has the dead zones of Rotbox and reaches full speed before the edge', () => {
    const { raw, d } = pad();
    const walk = (x: number) => { raw.axes[0] = x; return d.read().mx; };
    expect(walk(0.22)).toBe(0);
    expect(walk(0.57)).toBeCloseTo(0.5);
    expect(walk(0.92)).toBeCloseTo(1);
    expect(walk(1)).toBeCloseTo(1);
    raw.axes = [0, 0, 0, 0.35];
    expect(d.read().aim).toBeNull();
    raw.axes = [0, 0, 0, 0.36];
    expect(d.read().aim).toBeCloseTo(Math.PI / 2);
    raw.axes = [-1, 0, 0, 0];
    expect(d.read().aim).toBeCloseTo(Math.PI);
  });

  it('walks with the d-pad', () => {
    const { raw, d } = pad();
    raw.buttons[13]!.pressed = raw.buttons[15]!.pressed = true;
    const i = d.read();
    expect(i.mx).toBeCloseTo(Math.SQRT1_2);
    expect(i.my).toBeCloseTo(Math.SQRT1_2);
  });

  it('says that RT or A is held', () => {
    const { raw, d } = pad();
    for (const n of [7, 0]) {
      raw.buttons[n]!.pressed = true; d.read();
      expect(d.read()).toMatchObject({ fire: false, firing: true });
      raw.buttons[n]!.pressed = false;
      expect(d.read().firing).toBe(false);
    }
  });

  it('fires with RT or A, drops mines with LT or X, once per press', () => {
    const { raw, d } = pad();
    const press = (n: number) => { raw.buttons[n]!.pressed = true; const i = d.read(); const held = d.read(); raw.buttons[n]!.pressed = false; d.read(); expect(held.fire || held.mine).toBe(false); return i; };
    expect(press(7)).toMatchObject({ fire: true, ok: false, mine: false });
    expect(press(0)).toMatchObject({ fire: true, ok: true });
    expect(press(6)).toMatchObject({ mine: true, fire: false });
    expect(press(2)).toMatchObject({ mine: true, back: true, ok: false });
    expect(press(1)).toMatchObject({ back: true, fire: false, mine: false });
    expect(press(9)).toMatchObject({ start: true, fire: false });
    for (const other of [3, 4, 5]) expect(press(other)).toMatchObject({ fire: false, mine: false });
  });

  it('has the right labels and places on a PlayStation and a Nintendo controller', () => {
    const ps = pad('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)');
    expect(ps.d.labels).toEqual({ fire: 'R2', mine: 'L2', ok: '✕', back: '□', start: 'Options', more: 'R3', placed: true });
    const pro = pad('Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)');
    expect(pro.d.labels).toEqual({ fire: 'ZR', mine: 'ZL', ok: 'B', back: 'Y', start: '+', more: 'R3', placed: true });
    const press = (n: number) => { pro.raw.buttons[n]!.pressed = true; const { ok, back, oking } = pro.d.read(); pro.raw.buttons[n]!.pressed = false; pro.d.read(); return { ok, back, oking }; };
    // The lower and the right one confirm, the left one goes back
    for (const n of [0, 1]) expect(press(n)).toEqual({ ok: true, back: false, oking: true });
    expect(press(2)).toEqual({ ok: false, back: true, oking: false });
    const left = pad('Joy-Con (L) (STANDARD GAMEPAD Vendor: 057e Product: 2006)');
    expect(left.d.labels).toMatchObject({ fire: '←', mine: 'ZL' });
  });

  it('steps once in menus and again while held, like Rotbox', () => {
    const { raw, d } = pad();
    const steps = (frames: number, ms: number) => Array.from({ length: frames }, () => { clock += ms; return d.read(); }).filter((i) => i.dir === 'down' && i.step === 1).length;
    d.read();
    raw.axes[1] = 1;
    expect(steps(20, 16)).toBe(1);
    expect(steps(43, 16)).toBe(5);
    raw.axes[1] = 0; d.read();
    raw.axes[1] = 1;
    expect(steps(2, 900)).toBe(1);
  });

  it('that is gone does nothing', () => {
    const { d } = pad();
    gamepads = [];
    expect(d.there).toBe(false);
    expect(d.read()).toMatchObject({ mx: 0, my: 0, aim: null, fire: false, dir: null });
    d.rumble(1, 100);
  });
});
