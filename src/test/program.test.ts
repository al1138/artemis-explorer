import { describe, it, expect } from 'vitest';
import { recallMessages } from '../program';

describe('recallMessages', () => {
  it('selects the bank with CC 0, then the slot with a Program Change', () => {
    expect(recallMessages('A', 0, 1)).toEqual([[0xb0, 0, 8], [0xc0, 0]]);
  });

  it('spreads the eight banks over the CC range, each value in the middle of its share', () => {
    const values = (['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] as const).map(l => recallMessages(l, 0, 1)[0]![2]);
    expect(values).toEqual([8, 24, 40, 56, 72, 88, 104, 120]);
  });

  it('addresses the 64 slots as programs 0 to 63', () => {
    expect(recallMessages('H', 12, 1)[1]).toEqual([0xc0, 12]);
    expect(recallMessages('H', 63, 1)[1]).toEqual([0xc0, 63]);
  });

  it('sends on the chosen MIDI channel', () => {
    expect(recallMessages('C', 5, 16)).toEqual([[0xbf, 0, 40], [0xcf, 5]]);
  });

  it('refuses a slot or a channel that does not exist', () => {
    expect(() => recallMessages('A', 64, 1)).toThrow();
    expect(() => recallMessages('A', -1, 1)).toThrow();
    expect(() => recallMessages('A', 0, 0)).toThrow();
    expect(() => recallMessages('A', 0, 17)).toThrow();
  });
});
