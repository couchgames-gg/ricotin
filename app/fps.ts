/** Pictures per second, small in the corner. Off until somebody turns it on in the pause. */
import { t } from './texts';

/** Milliseconds between two numbers: often enough to see a drop, seldom enough to read */
const EVERY = 500;

/** Counts pictures. now: milliseconds. Gives a new number twice a second, otherwise null. */
export class Rate {
  private since: number | null = null;
  private count = 0;
  next(now: number): number | null {
    if (this.since === null) { this.since = now; return null; }
    this.count++;
    const passed = now - this.since;
    if (passed < EVERY) return null;
    const rate = Math.round((this.count * 1000) / passed);
    this.since = now;
    this.count = 0;
    return rate;
  }
}

export interface NetReadout { computes: 'server' | 'page' | 'me'; relayed: boolean; way: number | null }

let box: HTMLElement | null = null, rate = new Rate();
/** Call once for every picture */
export function drawFps(on: boolean, now: number, net?: NetReadout): void {
  if (!on) {
    if (box) { box.remove(); box = null; rate = new Rate(); }
    return;
  }
  if (!box) {
    box = document.createElement('div');
    box.id = 'fps';
    document.body.append(box);
  }
  const n = rate.next(now);
  if (n === null) return;
  if (!net) { box.textContent = t.fps(n); return; }
  const kind = net.computes === 'me' ? t.hostMe : net.computes === 'server' ? t.hostServer : net.relayed ? t.hostRelay : t.hostLan;
  const ping = net.way === null ? '' : ` · ${Math.round(net.way)} ms`;
  box.textContent = `${t.fps(n)}${ping} (${kind})`;
}
