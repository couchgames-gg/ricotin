import { describe, expect, it } from 'vitest';
import { DEFAULTS } from '../app/controls';
import { PAD_BUTTONS } from '../app/pads';
import { seatsOf } from '../app/setup-model';
import { MOST } from '../app/visit';
import { PEOPLE } from '../net/protocol';
import json from '../public/couchgame.json';
import { checkDescription } from '../sdk/contract';

describe('couchgame.json', () => {
  const { description, problems } = checkDescription(json);
  it('is complete and right', () => expect(problems).toEqual([]));
  it('is played on one screen or on a device each, up to eight at one, and never both at once', () => {
    expect(description!.modes.couch!.inputs).toEqual(['controller', 'keyboard']);
    expect(description!.modes.own).toEqual({ inputs: ['controller', 'keyboard', 'touch'], perDevice: 8 });
    // What the server takes from one device
    expect(description!.modes.own!.perDevice).toBeLessThanOrEqual(PEOPLE);
    expect(description!.players.max).toBe(PEOPLE);
    expect(description!.players.max).toBe(MOST);
    // Everybody has a seat in a battle, whatever the campaign has room for
    expect(seatsOf('battle')).toBe(MOST);
  });
  it('names fire and the second weapon of a phone, on buttons that the game listens to, and aims with a second stick', () => {
    const pad = description!.pad!, listened = (index: number, action: 'fire' | 'mine') => (DEFAULTS.pad[action] as readonly string[]).includes(PAD_BUTTONS[index]!);
    expect(pad.look).toBe(true);
    expect(pad.rows).toHaveLength(1);
    const [second, fire] = pad.rows[0]!;
    expect(listened(fire!.button, 'fire')).toBe(true);
    expect(listened(second!.button, 'mine')).toBe(true);
  });
});
