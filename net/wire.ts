/**
 * Small binary writer and reader, from the zombie game Rotbox (src/net/protocol.ts). Changed: coordinates and angles for a
 * field of tiles, and only what is needed here.
 */
export const TAU = Math.PI * 2;

export class Writer {
  private buf = new Uint8Array(1024);
  private view = new DataView(this.buf.buffer);
  pos = 0;
  private room(n: number): number {
    const at = this.pos;
    this.pos += n;
    if (this.pos > this.buf.length) {
      const next = new Uint8Array(Math.max(this.pos, this.buf.length * 2));
      next.set(this.buf);
      this.buf = next;
      this.view = new DataView(next.buffer);
    }
    return at;
  }
  u8(v: number): void { const at = this.room(1); this.view.setUint8(at, v); }
  i8(v: number): void { const at = this.room(1); this.view.setInt8(at, v); }
  u16(v: number): void { const at = this.room(2); this.view.setUint16(at, Math.max(0, Math.min(65535, v)), true); }
  i16(v: number): void { const at = this.room(2); this.view.setInt16(at, Math.max(-32768, Math.min(32767, v)), true); }
  u32(v: number): void { const at = this.room(4); this.view.setUint32(at, v >>> 0, true); }
  /** Two digits after the point, as core/frame.ts rounds */
  cents(v: number): void { this.u16(Math.round(v * 100)); }
  /** Places of what is carried on by itself, up to 32 tiles */
  fine(v: number): void { this.u16(Math.round(v * 2000)); }
  /** Seconds of a flight up to 6.5, with four digits */
  flight(v: number): void { this.u16(Math.round(v * 10000)); }
  angle(a: number): void { this.u16(Math.round((((a % TAU) + TAU) % TAU) / TAU * 65536) & 65535); }
  append(data: Uint8Array): void { const at = this.room(data.length); this.buf.set(data, at); }
  bytes(): Uint8Array<ArrayBuffer> { return this.buf.slice(0, this.pos); }
}

/** Reading past the end throws: whoever reads catches it and drops the message */
export class Reader {
  private readonly view: DataView;
  pos = 0;
  constructor(data: Uint8Array) { this.view = new DataView(data.buffer, data.byteOffset, data.byteLength); }
  get left(): number { return this.view.byteLength - this.pos; }
  private step(n: number): number { const at = this.pos; this.pos += n; return at; }
  u8(): number { return this.view.getUint8(this.step(1)); }
  i8(): number { return this.view.getInt8(this.step(1)); }
  u16(): number { return this.view.getUint16(this.step(2), true); }
  i16(): number { return this.view.getInt16(this.step(2), true); }
  u32(): number { return this.view.getUint32(this.step(4), true); }
  cents(): number { return this.u16() / 100; }
  fine(): number { return this.u16() / 2000; }
  flight(): number { return this.u16() / 10000; }
  angle(): number { const a = (this.u16() / 65536) * TAU; return a > Math.PI ? a - TAU : a; }
}
