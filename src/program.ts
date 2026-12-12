import type { BankLetter } from './types';

/**
 * Recalling a preset stored on the Artemis, as a hardware controller would:
 * CC 0 (Bank Select) then a Program Change. The machine loads its own preset
 * and shows its name; nothing is written. `PC IN` and `CC IN` must be ON in
 * its global menu.
 */
const BANKS: BankLetter[] = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
const BANK_SELECT_CC = 0;
/** The CC list says enumerated values share the 0-127 range: 16 values per bank. */
const BANK_SHARE = 128 / BANKS.length;

/** The MIDI messages that make the Artemis load `bank`/`slot` (slot 0 to 63, channel 1 to 16). */
export function recallMessages(bank: BankLetter, slot: number, channel: number): number[][] {
  if (!Number.isInteger(slot) || slot < 0 || slot > 63) throw new RangeError(`No slot ${slot + 1} in a bank`);
  if (!Number.isInteger(channel) || channel < 1 || channel > 16) throw new RangeError(`No MIDI channel ${channel}`);
  const ch = channel - 1;
  // The middle of the bank's share is read the same whether the machine truncates or rounds.
  const bankValue = BANKS.indexOf(bank) * BANK_SHARE + BANK_SHARE / 2;
  return [[0xb0 | ch, BANK_SELECT_CC, bankValue], [0xc0 | ch, slot]];
}
