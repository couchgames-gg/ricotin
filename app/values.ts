/** What an improvement changes, as two values to read, and how numbers are formatted by language. No DOM in here. */
import { POST, UPGRADES, launcherOf, waitOf, type Build, type UpgradeId } from '../core/content';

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
  charge: (b) => raw(b.mineRadius), loader: (b) => raw(waitOf(b), 's'), thrower: (b) => raw(launcherOf(b).most),
  quiet: (b) => raw(POST.sight * (b.quiet ?? 1)), breaker: (b) => ({ armour: !!b.breaker }), light: (b) => raw(b.speed),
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
