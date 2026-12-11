import { presetSource, setBankOrigin, setOrigin } from './library';
import type { LibraryBank } from './library';
import type { ArtemisPreset } from './types';

/**
 * Recognising the presets of a purchased sound pack among the user's banks.
 *
 * Once loaded on the machine a pack is just another bank, and its presets get
 * copied around and tweaked. The pack's own .syx file is the reference: a
 * preset comes from the pack if it sounds exactly like one of its presets, or
 * carries the name of one and has only been edited.
 */

/** Two values closer than this are the same setting (floats survive a round trip through the machine). */
const TOLERANCE = 1e-4;
/** A same-named preset differing in more settings than this is taken for another sound. */
const MAX_EDITED_SETTINGS = 40;

type Json = Record<string, unknown>;

function isObject(v: unknown): v is Json {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function countDifferences(a: Json, b: Json): number {
  let n = 0;
  for (const [key, x] of Object.entries(a)) {
    if (key === 'seq' || !(key in b)) continue; // a sequence is not the sound; one-sided keys are format additions
    const y = b[key];
    if (isObject(x) && isObject(y)) n += countDifferences(x, y);
    else if (typeof x === 'number' && typeof y === 'number') { if (Math.abs(x - y) > TOLERANCE) n++; }
    else if (x !== y) n++;
  }
  return n;
}

/** How many settings differ between two sounds. Names and stored sequences do not count. */
export function soundDifferences(a: ArtemisPreset, b: ArtemisPreset): number {
  if (!a.base || !b.base) return Infinity;
  return countDifferences(a.base as Json, b.base as Json);
}

/** Same name, case and surrounding spaces aside; unnamed presets never match. */
export const sameName = (a: ArtemisPreset, b: ArtemisPreset) =>
  !!a.name && a.name.trim().toLowerCase() === b.name?.trim().toLowerCase();

/** Whether a preset is one of the pack's: untouched ('same'), tweaked ('edited'), or not (null). */
export function findInPack(preset: ArtemisPreset, pack: ArtemisPreset[]): 'same' | 'edited' | null {
  if (pack.some(p => soundDifferences(preset, p) === 0)) return 'same';
  const namesakes = pack.filter(p => sameName(preset, p));
  return namesakes.some(p => soundDifferences(preset, p) <= MAX_EDITED_SETTINGS) ? 'edited' : null;
}

export interface PackMarkResult {
  /** The bank is the pack: it was marked as a whole. */
  wholeBank: boolean;
  /** Number of presets now marked as coming from the pack. */
  marked: number;
}

/**
 * Mark as purchased, under the pack's name, what `bank` holds of the pack.
 * A bank made mostly of pack presets is marked as a whole; elsewhere only the
 * presets found are. Presets the user gave their own origin are left alone.
 */
export function markFromPack(bank: LibraryBank, pack: ArtemisPreset[], packName: string): PackMarkResult {
  const slots = bank.presets
    .map((p, i) => (p && findInPack(p, pack) ? i : -1))
    .filter(i => i >= 0);

  if (slots.length > 0 && slots.length >= bank.presets.length / 2) {
    setBankOrigin(bank, 'purchased', packName);
    const marked = bank.presets.filter((_, i) => presetSource(bank, i).pack === packName).length;
    return { wholeBank: true, marked };
  }
  for (const i of slots) setOrigin(bank, i, 'purchased', packName);
  return { wholeBank: false, marked: slots.length };
}
