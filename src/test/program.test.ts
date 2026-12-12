import { describe, it, expect } from 'vitest';
import { recallMessages } from '../program';

describe('recallMessages', () => {
  it('selects the bank with CC 0, then the slot with a Program Change', () => {
    expect(recallMessages('A', 0, 1)).toEqual([[0xb0, 0, 0], [0xc0, 0]]);
  });

  it('numbers the banks from 0 for A to 7 for H, as measured on the machine', () => {
    const values = (['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] as const).map(l => recallMessages(l, 0, 1)[0]![2]);
    expect(values).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it('addresses the 64 slots as programs 0 to 63', () => {
    expect(recallMessages('H', 12, 1)[1]).toEqual([0xc0, 12]);
    expect(recallMessages('H', 63, 1)[1]).toEqual([0xc0, 63]);
  });

  it('sends on the chosen MIDI channel', () => {
    expect(recallMessages('C', 5, 16)).toEqual([[0xbf, 0, 2], [0xcf, 5]]);
  });

  it('refuses a slot or a channel that does not exist', () => {
    expect(() => recallMessages('A', 64, 1)).toThrow();
    expect(() => recallMessages('A', -1, 1)).toThrow();
    expect(() => recallMessages('A', 0, 0)).toThrow();
    expect(() => recallMessages('A', 0, 17)).toThrow();
  });
});
