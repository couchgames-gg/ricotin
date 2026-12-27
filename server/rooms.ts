/** All rooms, one for each visit, and the one clock for them */
import { TICK } from '../core/content';
import type { InputMessage, ToServer } from '../net/protocol';
import { Room, type Link } from './room';

const STEP = TICK * 1000;
/** The computer was busy for longer than so many steps: then the time is lost, instead of making it worse */
const CATCH_UP = 15;
/** An empty room waits so long for somebody to come back, in milliseconds */
const KEEP = 10 * 60_000;
/** Rooms opened from one address, which a whole household or a class can share */
const MOST_PER_ADDRESS = 6;

/** address: null if it is not known */
export interface Visitor extends Link { readonly address: string | null }
interface Entry { visit: string; room: Room; address: string | null; emptyFor: number }

export interface RoomsOptions { version: string; most: number; now(): number; seed(): number }

export class Rooms {
  private readonly rooms = new Map<string, Entry>();
  private readonly where = new Map<Link, Entry>();
  private due = 0;

  constructor(private readonly options: RoomsOptions) {}

  get count(): number { return this.rooms.size; }
  get playing(): number { return Array.from(this.rooms.values()).reduce((n, e) => n + e.room.playing, 0); }
  room(visit: string): Room | undefined { return this.rooms.get(visit)?.room; }
  has(link: Link): boolean { return !!this.where.get(link)?.room.has(link); }

  /** false: none of our pages does that */
  receive(link: Visitor, message: ToServer): boolean {
    const old = this.where.get(link);
    if (message.t !== 'hi') {
      if (!old) return false;
      this.safely(old, () => old.room.receive(link, message));
      return true;
    }
    // One connection is one visit, from hello to end
    if (old) return false;
    if (message.v !== this.options.version) { link.send(JSON.stringify({ t: 'no', why: 'version' })); return true; }
    const entry = this.rooms.get(message.visit) ?? this.open(message.visit, link.address);
    if (!entry) { link.send(JSON.stringify({ t: 'no', why: 'full' })); return true; }
    this.where.set(link, entry);
    this.safely(entry, () => {
      const no = entry.room.join(link, message.seats, message.group);
      if (!no) return;
      this.where.delete(link);
      link.send(JSON.stringify({ t: 'no', why: no }));
    });
    return true;
  }

  input(link: Link, message: InputMessage): void {
    const e = this.where.get(link);
    if (e) this.safely(e, () => e.room.input(link, message));
  }

  close(link: Link): void {
    const e = this.where.get(link);
    if (!e) return;
    this.where.delete(link);
    this.safely(e, () => e.room.leave(link));
    if (e.room.empty && !e.room.used) this.rooms.delete(e.visit);
  }

  /** All steps that are due. Returns the milliseconds until the next one, null: there is nothing to do. */
  pass(): number | null {
    const now = this.options.now();
    if (!this.rooms.size) { this.due = 0; return null; }
    if (!this.due || now - this.due > CATCH_UP * STEP) this.due = now;
    for (; this.due <= now; this.due += STEP) {
      for (const e of this.rooms.values()) {
        e.emptyFor = e.room.empty ? e.emptyFor + STEP : 0;
        if (e.emptyFor > KEEP) { this.rooms.delete(e.visit); continue; }
        this.safely(e, () => e.room.step());
      }
    }
    return Math.max(0, this.due - now);
  }

  /** One broken room must not take the others with it. Its devices come back into a new one. */
  private safely(e: Entry, what: () => void): void {
    try { what(); } catch (error) {
      console.error('A room is broken', error);
      this.rooms.delete(e.visit);
      for (const [link, its] of this.where) {
        if (its !== e) continue;
        this.where.delete(link);
        link.send(JSON.stringify({ t: 'no', why: 'broken' }));
        link.close();
      }
    }
  }

  private open(visit: string, address: string | null): Entry | null {
    // Make space: the one that nobody has been in for the longest goes first
    const drop = (from: Entry[]): boolean => {
      const empty = from.filter((e) => e.room.empty).sort((a, b) => b.emptyFor - a.emptyFor)[0];
      return !!empty && this.rooms.delete(empty.visit);
    };
    const same = address === null ? [] : Array.from(this.rooms.values()).filter((e) => e.address === address);
    if (same.length >= MOST_PER_ADDRESS && !drop(same)) return null;
    if (this.rooms.size >= this.options.most && !drop(Array.from(this.rooms.values()))) return null;
    const entry: Entry = { visit, address, emptyFor: 0, room: new Room({ seed: this.options.seed }) };
    this.rooms.set(visit, entry);
    return entry;
  }
}
