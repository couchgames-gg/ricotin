/** SHA-256 of a text, the first half of it, in hex. Synchronous and dependency-free for both browser and Node. */
const PRIMES = Array.from({ length: 312 }, (_, n) => n).filter((n) => n > 1 && !Array.from({ length: n }, (_, d) => d).some((d) => d > 1 && n % d === 0));
const part = (x: number): number => Math.floor((x - Math.floor(x)) * 2 ** 32);
const FIRST = PRIMES.slice(0, 8).map((p) => part(Math.sqrt(p))), ROUNDS = PRIMES.map((p) => part(Math.cbrt(p)));
const turn = (x: number, by: number): number => (x >>> by) | (x << (32 - by));

export function digestOf(text: string): string {
  const said = new TextEncoder().encode(text), bytes = new Uint8Array(Math.ceil((said.length + 9) / 64) * 64), view = new DataView(bytes.buffer), sum = FIRST.slice();
  bytes.set(said);
  bytes[said.length] = 0x80;
  view.setUint32(bytes.length - 4, said.length * 8);
  for (let from = 0; from < bytes.length; from += 64) {
    const w = Array.from({ length: 16 }, (_, i) => view.getUint32(from + 4 * i));
    for (let i = 16; i < 64; i++) {
      const a = w[i - 15]!, b = w[i - 2]!;
      w[i] = (w[i - 16]! + (turn(a, 7) ^ turn(a, 18) ^ (a >>> 3)) + w[i - 7]! + (turn(b, 17) ^ turn(b, 19) ^ (b >>> 10))) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = sum as [number, number, number, number, number, number, number, number];
    for (let i = 0; i < 64; i++) {
      const one = h + (turn(e, 6) ^ turn(e, 11) ^ turn(e, 25)) + ((e & f) ^ (~e & g)) + ROUNDS[i]! + w[i]!, two = (turn(a, 2) ^ turn(a, 13) ^ turn(a, 22)) + ((a & b) ^ (a & c) ^ (b & c));
      [h, g, f, e, d, c, b, a] = [g, f, e, (d + one) >>> 0, c, b, a, (one + two) >>> 0];
    }
    [a, b, c, d, e, f, g, h].forEach((v, i) => { sum[i] = (sum[i]! + v) >>> 0; });
  }
  return sum.slice(0, 4).map((v) => v.toString(16).padStart(8, '0')).join('');
}
