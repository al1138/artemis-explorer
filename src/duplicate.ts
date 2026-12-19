import { INIT_BASE } from './init-sound';
import type { LibraryBank } from './library';
import { hasRouting } from './modmatrix';
import { MOD_SOURCES, upgradePreset } from './schema';
import type { ArtemisPreset } from './types';

/**
 * Duplicating a preset into a free slot of its bank. A slot is free when it
 * holds the init sound (see init-sound.ts), unnamed and with no modulation:
 * the machine has no empty slots, only slots nobody has used yet.
 */

/** JSON with the keys of every object sorted, so that the order of settings does not matter. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    typeof v === 'object' && v !== null && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v);
}

/** The init sound as the firmware 1.2.0 format holds it, the format every preset is compared in. */
const INIT = canonical(upgradePreset({ name: null, base: INIT_BASE } as ArtemisPreset).base);

export function isFreeSlot(preset: ArtemisPreset | undefined): boolean {
  if (!preset?.base || preset.name) return false;
  if (MOD_SOURCES.some(source => hasRouting(preset, source))) return false;
  return canonical(upgradePreset(preset).base) === INIT;
}

/** The first free slot after `from`, wrapping round to the start of the bank; null when there is none. */
export function freeSlot(presets: Array<ArtemisPreset | undefined>, from: number): number | null {
  for (let step = 1; step < presets.length; step++) {
    const slot = (from + step) % presets.length;
    if (isFreeSlot(presets[slot])) return slot;
  }
  return null;
}

/**
 * Copy the preset at `from`, with its stars, style and origin, into the first
 * free slot of the bank. Returns that slot, or null (and changes nothing) when
 * the bank has no free slot or `from` holds no preset.
 */
export function duplicateInBank(bank: LibraryBank, from: number): number | null {
  const source = bank.presets[from];
  if (!source?.base) return null;
  const slot = freeSlot(bank.presets, from);
  if (slot === null) return null;
  bank.presets[slot] = structuredClone(source);
  const meta = bank.meta[from];
  bank.meta[slot] = meta ? { ...meta } : null;
  return slot;
}
