/** Where a connection comes from, only to count them. Nobody writes it down. The idea is that of Morituri. */
import type { IncomingMessage } from 'node:http';
import { isIP } from 'node:net';

/** Addresses of a home or of containers: many people can be behind one */
const NEAR = /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|::1$|f[cd]|fe[89ab])/i;

/** null: not known or near, then nobody is counted by it */
export function placeOf(text: string): string | null {
  const address = text.trim().replace(/^::ffff:(?=[\d.]+$)/i, '');
  if (!isIP(address) || NEAR.test(address)) return null;
  if (isIP(address) === 4) return address;
  // With the new addresses the first half is one's own, the rest changes all the time
  const [front = '', back] = address.split('::'), first = front ? front.split(':') : [], last = back ? back.split(':') : [];
  const all = back === undefined ? first : [...first, ...Array<string>(Math.max(0, 8 - first.length - last.length)).fill('0'), ...last];
  return all.slice(0, 4).map((part) => parseInt(part, 16).toString(16)).join(':');
}
/** The web server in front writes the address it sees last. What stands before it anybody can have made up. */
export const addressOf = ({ headers }: IncomingMessage): string | null => placeOf(String(headers['x-forwarded-for'] ?? '').split(',').pop() ?? '');
