import { describe, expect, it } from 'vitest';
import { Any, Visit } from '../app/lobby';
import { Desk, Pad, PhonePad } from '../app/input';
import type { Lobby } from '../sdk/connect';
import type { Seat } from '../sdk/contract';
import { person, SECRET } from './lobby-examples';

const buttons = (...down: number[]): number[] => Array.from({ length: 17 }, (_, i) => (down.includes(i) ? 1 : 0));
const AXES = [0, 0, 0, 0];
const A = 0, RT = 7;

describe('a phone as a controller', () => {
  it('is read like a standard controller, with dead zones', () => {
    const phone = new PhonePad('a');
    phone.set(buttons(), [0.1, 0, 0, 0]);
    expect(phone.read().mx).toBe(0);
    phone.set(buttons(), [1, 0, 0, 0]);
    expect(phone.read().mx).toBe(1);
  });
  it('keeps a press that is over before the next frame', () => {
    const phone = new PhonePad('a');
    phone.set(buttons(A, RT), AXES);
    phone.set(buttons(), AXES);
    expect(phone.read()).toMatchObject({ fire: true, ok: true });
    expect(phone.read()).toMatchObject({ fire: false, ok: false });
  });
  it('counts a held button once, and again after it was let go between two frames', () => {
    const phone = new PhonePad('a');
    phone.set(buttons(RT), AXES);
    expect(phone.read().fire).toBe(true);
    expect(phone.read().fire).toBe(false);
    phone.set(buttons(), AXES);
    phone.set(buttons(RT), AXES);
    expect(phone.read().fire).toBe(true);
    expect(phone.read().fire).toBe(false);
  });
});

function visit(ids: string[], seats: Omit<Seat, 'key'>[]) {
  const desk = new Desk((x, y) => ({ x, y })), pads = new Map<number, Pad>();
  const lobby = { group: { revision: 1, host: ids[0]!, people: ids.map((id) => person(id, id.toUpperCase())) }, seats: seats.map((s) => ({ ...s, key: SECRET })) };
  const made = new Visit(lobby as unknown as Lobby, desk, pads, (i) => { const pad = pads.get(i) ?? new Pad(i); pads.set(i, pad); return pad; });
  return { made, desk, lobby, pads };
}

describe('who plays with what', () => {
  it('goes by the person of a seat, not by the order', () => {
    const { made, desk } = visit(['a', 'b', 'c'], [{ person: 'c', input: 'keyboard' }, { person: 'a', input: 'controller', pad: 1 }, { person: 'b', input: 'controller', pad: null }]);
    expect(made.device('c')).toBe(desk);
    expect(made.device('a').id).toBe('pad1');
    expect(made.device('b')).toBeInstanceOf(PhonePad);
    expect(made.all()).toHaveLength(3);
  });
  it('lets somebody who is alone pick up anything', () => {
    const { made } = visit(['a'], [{ person: 'a', input: 'keyboard' }]);
    expect(made.device('a')).toBeInstanceOf(Any);
    expect(made.all()).toEqual([made.device('a')]);
  });
  it('does not listen to a controller that nobody of the group plays with, but goes on reading it', () => {
    const { made, desk, pads } = visit(['a', 'b'], [{ person: 'a', input: 'controller', pad: 0 }, { person: 'b', input: 'controller', pad: null }]);
    const spare = new Pad(1);
    pads.set(1, spare);
    expect(made.all()).toContain(spare);
    expect(made.held(spare)).toBe(false);
    for (const d of [made.device('a'), made.device('b'), desk]) expect(made.held(d)).toBe(true);
  });
  it('follows a change of input', () => {
    const { made, lobby } = visit(['a', 'b'], [{ person: 'a', input: 'keyboard' }, { person: 'b', input: 'controller', pad: 0 }]);
    lobby.seats = [{ person: 'a', key: SECRET, input: 'controller', pad: null }, { person: 'b', key: SECRET, input: 'keyboard' }];
    made.update();
    expect(made.device('a')).toBeInstanceOf(PhonePad);
    expect(made.device('b').id).toBe('keys');
  });
  it('hears a phone before anything else has happened, and remembers the names of those who left', () => {
    const { made, lobby } = visit(['a', 'b'], [{ person: 'a', input: 'controller', pad: null }, { person: 'b', input: 'keyboard' }]);
    made.pressed('a', buttons(A), AXES);
    expect(made.device('a').read(null).ok).toBe(true);
    lobby.group.people = lobby.group.people.slice(1);
    made.update();
    expect(made.name('a')).toBe('A');
  });
});

describe('somebody who is still choosing their figure', () => {
  const seats = [{ person: 'a', input: 'controller', pad: null }, { person: 'b', input: 'keyboard' }] as const;
  it('is not waited for, until a new group says they are done', () => {
    const { made, lobby } = visit(['a', 'b'], [...seats]);
    lobby.group.people[0]!.choosing = true;
    expect(made.here()).toEqual(new Set(['b']));
    delete lobby.group.people[0]!.choosing;
    made.update();
    expect(made.here()).toEqual(new Set(['a', 'b']));
  });
  it('does not lead the menus meanwhile, even as the host', () => {
    const { made, lobby } = visit(['a', 'b'], [...seats]);
    expect(made.leader()).toBe('a');
    lobby.group.people[0]!.choosing = true;
    expect(made.leader()).toBe('b');
    lobby.group.people[1]!.choosing = true;
    expect(made.leader()).toBe('a');
  });
});
