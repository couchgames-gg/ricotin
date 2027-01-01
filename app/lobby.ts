/** Who plays with what during a visit of a lobby. Seats are found by the id of the person, never by their order. */
import type { Lobby } from '../sdk/connect';
import { realPad, type Person, type Seat } from '../sdk/contract';
import { PassedPad, PhonePad, type SentPad, type Aimed, type ButtonLabels, type Desk, type Device, type Intent, type Pad } from './input';
import { seatsOf } from './setup-model';
import { MOST, able } from './visit';

const nothing = (): Intent => ({ mx: 0, my: 0, aim: null, fire: false, mine: false, mining: false, firing: false, start: false, ok: false, back: false, more: false, starting: false, oking: false, step: 0, dir: null });
export const busy = (i: Intent): boolean => !!(i.mx || i.my || i.aim !== null || i.fire || i.mine || i.start || i.ok || i.back || i.more || i.dir);

/** For somebody who has nothing to steer with at the moment */
class Idle implements Device {
  readonly there = true;
  constructor(readonly id: string, readonly labels: ButtonLabels) {}
  read(): Intent { return nothing(); }
  rumble(): void {}
}

/** Somebody alone at the device picks up whatever they like: the one used last counts */
export class Any implements Device {
  readonly there = true;
  private last: Device | null = null;
  /** own: what the lobby says they play with. parts: everything at this device, the keyboard last so that a bumped mouse does not beat a controller. */
  constructor(readonly id: string, private readonly desk: Desk, private readonly own: Device, private readonly parts: () => Device[]) {}
  private get current(): Device { return this.last ?? this.own; }
  get labels(): ButtonLabels { return this.current.labels; }
  rumble(strength: number, ms: number): void { this.current.rumble(strength, ms); }
  read(from: Aimed | null): Intent {
    const read = this.parts().map((d) => [d, d.read(from)] as const);
    // The pointer alone says where the mouse aims, so the keyboard also counts as used when only the mouse moves
    const desk = this.desk.takeUsed();
    const used = read.find(([d, i]) => (d === this.desk ? desk : busy(i)));
    if (used) this.last = used[0];
    const out = { ...(read.find(([d]) => d === this.current)?.[1] ?? nothing()) };
    // No press is lost, whichever it came from
    for (const [, i] of read) for (const k of ['fire', 'firing', 'mine', 'start', 'ok', 'back', 'more', 'starting', 'oking'] as const) out[k] ||= i[k];
    return out;
  }
}

export class Visit {
  /** Phones, and real controllers that only the lobby can read */
  private readonly sent = new Map<string, SentPad>();
  private devices = new Map<string, Device>();
  /** Also of those who have left, for the end of a run */
  private readonly names = new Map<string, string>();

  /** pads: the controllers of this device by their index, filled by the page. padAt: the same, made if it is not there yet */
  constructor(readonly lobby: Lobby, private readonly desk: Desk, private readonly pads: ReadonlyMap<number, Pad>, private readonly padAt: (index: number) => Pad, private readonly fingers: Device | null = null) {
    this.update();
  }

  get people(): Person[] { return this.lobby.group.people.slice(0, MOST); }
  /** Everybody has a seat in a game of this mode */
  fits(mode: 'campaign' | 'battle'): boolean { return this.people.length <= seatsOf(mode); }
  get revision(): number { return this.lobby.group.revision; }
  person(id: string): Person | undefined { return this.people.find((p) => p.id === id); }
  name(id: string): string { return this.names.get(id) ?? ''; }
  /** Those who can be waited for */
  here(): Set<string> { return new Set(this.people.filter(able).map((p) => p.id)); }
  /** Who leads through the menus: the host, or somebody else as long as the host cannot press anything yet */
  leader(): string {
    const { host } = this.lobby.group;
    if (!this.person(host)?.choosing) return host;
    return this.people.find(able)?.id ?? host;
  }

  private sentBy(person: string): SentPad {
    const seat = this.lobby.seats.find((s) => s.person === person), name = realPad(seat) ? seat!.padId ?? '' : null, known = this.sent.get(person);
    if (known && known instanceof PassedPad === (name !== null)) { if (name !== null) known.name = name; return known; }
    const pad = name === null ? new PhonePad(person) : new PassedPad(person, name);
    this.sent.set(person, pad);
    return pad;
  }

  pressed(person: string, buttons: readonly number[], axes: readonly number[]): void { this.sentBy(person).set(buttons, axes); }

  /** Somebody here plays with their phone, with a real controller, or with the keyboard */
  has(what: 'phone' | 'pad' | 'keyboard'): boolean {
    return this.lobby.seats.some((s) => (what === 'keyboard' ? s.input === what : s.input === 'controller' && realPad(s) === (what === 'pad')));
  }

  private own(seat: Seat): Device | null {
    if (seat.input === 'keyboard') return this.desk;
    if (seat.input === 'touch') return this.fingers;
    if (seat.input !== 'controller') return null;
    return typeof seat.pad === 'number' ? this.padAt(seat.pad) : this.sentBy(seat.person);
  }

  /** After the group or the inputs have changed */
  update(): void {
    const { seats } = this.lobby, taken = new Set<Device>(), next = new Map<string, Device>();
    for (const p of this.people) {
      this.names.set(p.id, p.name);
      const sent = this.sent.get(p.id);
      if (!p.here && sent instanceof PhonePad) sent.clear();
      const seat = seats.find((s) => s.person === p.id), own = seat ? this.own(seat) : null;
      const alone = !!seat && seats.length === 1;
      // This page sees a controller that the lobby reads as well, but it must not count twice
      const twice = (d: Pad): boolean => own instanceof PassedPad && d.kind === own.name;
      const parts = (): Device[] => Array.from(new Set([...(own && own !== this.desk ? [own] : []), ...[...this.pads.values()].filter((d) => !twice(d)), ...(this.fingers ? [this.fingers] : []), this.desk]));
      const device = alone ? new Any(p.id, this.desk, own ?? this.desk, parts)
        : own && !taken.has(own) ? own : new Idle(p.id, this.desk.labels);
      taken.add(device);
      next.set(p.id, device);
    }
    this.devices = next;
  }

  device(person: string): Device {
    const known = this.devices.get(person);
    if (known) return known;
    const idle = new Idle(person, this.desk.labels);
    this.devices.set(person, idle);
    return idle;
  }

  /**
   * Whether somebody of the group plays with it. The keyboard belongs to the screen and always counts. A controller that nobody
   * here plays with may be in the hands of somebody who sits out in the lobby: it must not stop the game for the others.
   */
  held(d: Device): boolean {
    return d === this.desk || Array.from(this.devices.values()).includes(d);
  }

  /** Everything that is read in a frame, also what nobody of the group plays with, so that no old press waits in it */
  all(): Device[] {
    const held = Array.from(this.devices.values());
    if (held.some((d) => d instanceof Any)) return held;
    return Array.from(new Set([...held, this.desk, ...this.pads.values()]));
  }
}
