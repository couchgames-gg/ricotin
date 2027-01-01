import { describe, expect, it } from 'vitest';
import { TANKS, UPGRADES, UPGRADE_IDS } from '../core/content';
import { TANK_IDS } from '../core/roster';
import { distinctNumbers, formatNumber, formatPair, valuesOf, type ValueLabels } from '../app/values';

const LABELS: ValueLabels = { second: { mine: 'Mines', rocket: 'Guided', straight: 'Rocket', launcher: 'Launcher' }, front: 'Front', yes: 'Yes', no: 'No' };

describe('values formatting', () => {
  it('uses a decimal comma in German and a dot in English', () => {
    expect(formatNumber(2.5, 'de')).toBe('2,5');
    expect(formatNumber(2.5, 'de-DE')).toBe('2,5');
    expect(formatNumber(0.14, 'de')).toBe('0,14');
    expect(formatNumber(2.5, 'en')).toBe('2.5');
    expect(formatNumber(2.5, 'en-US')).toBe('2.5');
    expect(formatNumber(11, 'de')).toBe('11');
  });

  it('adds decimal digits so two distinct numbers never display identically', () => {
    expect(distinctNumbers(0.104, 0.101, 's')).toEqual([{ number: 0.104, unit: 's' }, { number: 0.101, unit: 's' }]);
    expect(formatPair({ number: 0.104, unit: 's' }, { number: 0.101, unit: 's' }, LABELS, 'de')).toEqual(['0,104 s', '0,101 s']);
    expect(formatPair({ number: 2.004, unit: '' }, { number: 2.001, unit: '' }, LABELS, 'en')).toEqual(['2.004', '2.001']);
    expect(formatPair({ number: 2, unit: '' }, { number: 2.3, unit: '' }, LABELS, 'de')).toEqual(['2', '2,3']);
  });

  it('never shows the same before and after value for any offerable upgrade on any tank', () => {
    for (const tank of TANK_IDS) {
      for (const id of UPGRADE_IDS) {
        let build = TANKS[tank];
        // Also test after rocket so homing is checked too
        if (id === 'homing') build = { ...build, second: 'rocket' };
        while (UPGRADES[id].up(build)) {
          const [before, after] = valuesOf(id, build);
          for (const lang of ['de', 'en']) {
            const [a, b] = formatPair(before, after, LABELS, lang);
            expect(a, `${tank}/${id}/${lang}`).not.toBe(b);
          }
          build = UPGRADES[id].up(build)!;
        }
      }
    }
  });
});
