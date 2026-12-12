import { describe, it, expect } from 'vitest';
import { stepSlot } from '../navigation';

describe('stepSlot', () => {
  it('moves to the next or previous slot of the list', () => {
    expect(stepSlot([0, 1, 2, 3], 1, 1)).toBe(2);
    expect(stepSlot([0, 1, 2, 3], 1, -1)).toBe(0);
  });

  it('skips the slots a filter hides', () => {
    expect(stepSlot([2, 9, 40], 9, 1)).toBe(40);
    expect(stepSlot([2, 9, 40], 9, -1)).toBe(2);
  });

  it('stays on the first and last slots instead of wrapping', () => {
    expect(stepSlot([2, 9, 40], 40, 1)).toBe(40);
    expect(stepSlot([2, 9, 40], 2, -1)).toBe(2);
  });

  it('starts from the nearest listed slot when the current one is hidden', () => {
    expect(stepSlot([2, 9, 40], 10, 1)).toBe(40);
    expect(stepSlot([2, 9, 40], 10, -1)).toBe(9);
    expect(stepSlot([2, 9, 40], 50, 1)).toBe(40);
    expect(stepSlot([2, 9, 40], 0, -1)).toBe(2);
  });

  it('has nowhere to go in an empty list', () => {
    expect(stepSlot([], 3, 1)).toBeNull();
  });
});
