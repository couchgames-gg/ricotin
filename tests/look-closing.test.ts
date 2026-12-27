import { expect, test } from 'vitest';
import { createBattle } from '../core/battle';
import { takeBattleFrame } from '../core/frame';
import { createClosing } from '../look/closing';
import { warning, WARNING } from '../look/plain';

const battle = () => takeBattleFrame(createBattle(1, { seats: [{ tank: 'sherman', team: 'usa', bot: true }, { tank: 't34', team: 'france', bot: true }] }));

test('the closing field is announced shortly before, and shown from then on', () => {
  const part = createClosing(), sheet = part.group.getObjectByName('closing')!, f = battle();
  f.phase = 'play';
  Object.assign(f.battle!, { close: 0, left: WARNING + 1 });
  part.push(f, true);
  expect([warning(f), sheet.visible]).toEqual([0, false]);
  f.battle!.left = 3;
  part.push(f, false);
  expect([warning(f), sheet.visible]).toEqual([3, true]);
  Object.assign(f.battle!, { close: 1.5, left: 0 });
  part.push(f, false);
  expect([warning(f), sheet.visible]).toEqual([0, true]);
  part.dispose();
});
