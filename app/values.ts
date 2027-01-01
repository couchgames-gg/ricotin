/** What an improvement changes, as two values to read, and how numbers are formatted by language. No DOM in here. */
import { guidedOf, STRAIGHT, UPGRADES, built, further, launcherOf, partOf, waitOf, type Build, type Parts, type StepId, type UpgradeId } from '../core/content';
import type { TankId } from '../core/roster';
import { halfOf, platesFor, type NewWay } from '../core/shield';

export type Value = { number: number; unit: '' | 's' } | { second: Build['second'] } | { armour: boolean };
export interface ValueLabels { second: Record<Build['second'], string>; front: string; yes: string; no: string }

const round = (n: number, digits: number): number => {
  const k = 10 ** digits;
  return Math.round(n * k) / k;
};

const raw = (number: number, unit: '' | 's' = ''): Value => ({ number, unit });
const OF: Record<UpgradeId, (b: Build) => Value> = {
  shell: (b) => raw(b.shellSpeed), magazine: (b) => raw(b.magazine), reload: (b) => raw(b.cooldown, 's'), bounce: (b) => raw(b.bounces),
  drive: (b) => raw(b.speed), turn: (b) => raw(b.turn), mine: (b) => raw(b.mines), blast: (b) => raw(b.mineRadius),
  rocket: (b) => ({ second: b.second }), straight: (b) => ({ second: b.second }), launcher: (b) => ({ second: b.second }), homing: (b) => raw(b.rocketWait, 's'), armour: (b) => ({ armour: b.armour }),
};

/** Rounds a numeric pair to 2 decimals, adding digits if two distinct values would otherwise show as equal. */
export function distinctNumbers(a: number, b: number, unit: '' | 's' = ''): [Value, Value] {
  for (let d = 2; d <= 6; d++) {
    const x = round(a, d), y = round(b, d);
    if (x !== y || Math.abs(a - b) < 1e-9) return [{ number: x, unit }, { number: y, unit }];
  }
  return [{ number: a, unit }, { number: b, unit }];
}

export function valuesOf(id: UpgradeId, b: Build): [before: Value, after: Value] {
  const a = OF[id](b), c = OF[id](UPGRADES[id].up(b) ?? b);
  if ('number' in a && 'number' in c) return distinctNumbers(a.number, c.number, a.unit);
  return [a, c];
}

export function formatNumber(n: number, language: string): string {
  const s = String(n);
  return language.startsWith('de') ? s.replace('.', ',') : s;
}

export function formatValue(v: Value, labels: ValueLabels, language: string, id?: UpgradeId): string {
  if ('second' in v) return labels.second[v.second];
  if ('armour' in v) return v.armour ? (id === 'armour' ? labels.front : labels.yes) : labels.no;
  const text = formatNumber(v.number, language);
  return v.unit ? `${text} ${v.unit}` : text;
}

export function formatPair(before: Value, after: Value, labels: ValueLabels, language: string, id?: UpgradeId): [string, string] {
  if ('number' in before && 'number' in after) {
    const [a, b] = distinctNumbers(before.number, after.number, before.unit);
    return [formatValue(a, labels, language, id), formatValue(b, labels, language, id)];
  }
  return [formatValue(before, labels, language, id), formatValue(after, labels, language, id)];
}

// ---- the campaign, where a tank is built up part by part

/** What the stage of a part can change about a tank, in the order in which it is told */
export const FACTS = ['weapon', 'hits', 'speed', 'turn', 'shell', 'bounces', 'cubes', 'shots', 'delay', 'grenades', 'reach', 'wait', 'blast', 'steer', 'shield'] as const;
export type Fact = (typeof FACTS)[number];
export interface Change { fact: Fact; before: string; after: string }

type Told = number | string | boolean | null;
/** null: there is nothing of it to tell */
const TELL: Record<Fact, (b: Build, way?: NewWay) => Told> = {
  weapon: (b) => b.second,
  hits: (b, way) => platesFor(b, way).hits,
  speed: (b) => b.speed, turn: (b) => b.turn, shell: (b) => b.shellSpeed, bounces: (b) => b.bounces, cubes: (b) => !!b.breaker, shots: (b) => b.magazine, delay: (b) => b.cooldown,
  grenades: (b) => (b.second === 'launcher' ? (launcherOf(b).apart ? 3 : 1) : null),
  reach: (b) => (b.second === 'launcher' ? launcherOf(b).most : null),
  wait: (b) => (b.second === 'mine' ? null : waitOf(b)),
  blast: (b) => BLAST[b.second]?.(b) ?? null,
  steer: (b) => (b.second === 'rocket' ? b.rocketTurn : null),
  // How much of the way around the tank is behind it, in degrees
  shield: (b, way) => { const { hits, wide } = platesFor(b, way); return hits ? Math.round((halfOf(way ?? 'front', wide) * 360) / Math.PI) : null; },
};
const BLAST: Partial<Record<Build['second'], (b: Build) => number>> = {
  straight: (b) => STRAIGHT.blast + (b.charge ?? 0), rocket: (b) => guidedOf(b).blast + (b.charge ?? 0), launcher: (b) => launcherOf(b).reach,
};
const UNITS: Partial<Record<Fact, string>> = { delay: ' s', wait: ' s', shield: '\u00b0' };

/** Everything that the next stage changes, the most important first */
export function changesOf(tank: TankId, parts: Parts, id: StepId, labels: ValueLabels, language: string, way?: NewWay): Change[] {
  const a = built(tank, parts), b = built(tank, further(parts, id)), out: Change[] = [];
  for (const fact of FACTS) {
    const x = TELL[fact](a, way), y = TELL[fact](b, way), unit = UNITS[fact] ?? '';
    // What a new weapon brings along is told with its second stage, when there is something to compare it with
    if (x === y || x === null || y === null) continue;
    if (typeof x === 'number' && typeof y === 'number') {
      const [before, after] = distinctNumbers(x, y).map((v) => ('number' in v ? formatNumber(v.number, language) + unit : '')) as [string, string];
      out.push({ fact, before, after });
    } else if (typeof x === 'boolean') out.push({ fact, before: labels.no, after: labels.yes });
    else out.push({ fact, before: labels.second[x as Build['second']], after: labels.second[y as Build['second']] });
  }
  return out;
}
/** The stage of a part that this one is, 0 to 2, and for the hull by its plates: with a shield from the start they begin one later */
export const stepAt = (parts: Parts, id: StepId, way?: NewWay): number => parts[partOf(id)] + Number(id === 'hull' && !!way);
