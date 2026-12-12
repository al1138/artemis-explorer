import type { BankLetter } from './types';

/**
 * Recalling a preset stored on the Artemis, as a hardware controller would:
 * CC 0 (Bank Select), a pause, then a Program Change. The machine loads its own preset
 * and shows its name; nothing is written. `PC IN` and `CC IN` must be ON in
 * its global menu.
 */
const BANKS: BankLetter[] = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
const BANK_SELECT_CC = 0;
/**
 * How long the machine needs after a Bank Select before it takes a Program
 * Change: one sent 50 ms later was ignored, one sent 350 ms later was not.
 */
export const BANK_SETTLE_MS = 300;

/** The MIDI messages that make the Artemis load `bank`/`slot` (slot 0 to 63, channel 1 to 16). */
export function recallMessages(bank: BankLetter, slot: number, channel: number): number[][] {
  if (!Number.isInteger(slot) || slot < 0 || slot > 63) throw new RangeError(`No slot ${slot + 1} in a bank`);
  if (!Number.isInteger(channel) || channel < 1 || channel > 16) throw new RangeError(`No MIDI channel ${channel}`);
  const ch = channel - 1;
  // Measured on a 1.2.0 machine: the bank is its plain number, 0 for A (the CC list's
  // "values are split in the whole CC range" does not apply to Bank Select).
  return [[0xb0 | ch, BANK_SELECT_CC, BANKS.indexOf(bank)], [0xc0 | ch, slot]];
}
