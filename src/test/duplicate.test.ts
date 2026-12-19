import { describe, it, expect } from 'vitest';
import { isFreeSlot, freeSlot, duplicateInBank } from '../duplicate';
import { INIT_BASE } from '../init-sound';
import { createLibraryBank } from '../library';
import type { ArtemisPreset, PresetBase } from '../types';

const init = (over: Partial<ArtemisPreset> = {}): ArtemisPreset =>
  ({ name: null, base: structuredClone(INIT_BASE), ...over } as ArtemisPreset);

/** A sound of its own: the init one with the filter closed down. */
const sound = (cut = 0.3, name: string | null = 'Pad'): ArtemisPreset =>
  ({ name, base: { ...structuredClone(INIT_BASE), lpf_cut: cut } } as ArtemisPreset);

const bank = (presets: ArtemisPreset[]) => createLibraryBank('id', 'Bank', presets, new Date(0));

describe('isFreeSlot', () => {
  it('is a slot holding the init sound, unnamed', () => {
    expect(isFreeSlot(init())).toBe(true);
    expect(isFreeSlot(init({ name: '' }))).toBe(true);
  });

  it('does not depend on the order of the settings', () => {
    const reversed = Object.fromEntries(Object.entries(INIT_BASE).reverse()) as PresetBase;
    expect(isFreeSlot(init({ base: reversed }))).toBe(true);
  });

  it('is the init sound in the format of either firmware', () => {
    expect(isFreeSlot(init({ format_schema: 2 } as Partial<ArtemisPreset>))).toBe(true);
  });

  it('is not a slot whose sound differs by one setting', () => {
    expect(isFreeSlot(sound(0.3, null))).toBe(false);
    const fx = init();
    (fx.base!.distortions as unknown as Record<string, unknown>)['mix'] = 0.5;
    expect(isFreeSlot(fx)).toBe(false);
  });

  it('is not a named slot, nor one with a modulation routing', () => {
    expect(isFreeSlot(init({ name: 'Init but mine' }))).toBe(false);
    expect(isFreeSlot(init({ velocity: { lpf_cut: 0.5 } } as Partial<ArtemisPreset>))).toBe(false);
  });

  it('is not an empty hole: a slot must hold a preset with sound data', () => {
    expect(isFreeSlot(undefined)).toBe(false);
    expect(isFreeSlot({ name: null } as ArtemisPreset)).toBe(false);
  });
});

describe('freeSlot', () => {
  it('is the first free slot after the source', () => {
    expect(freeSlot([init(), sound(), sound(), init(), init()], 1)).toBe(3);
  });

  it('wraps round to the start of the bank', () => {
    expect(freeSlot([sound(), init(), sound(), sound()], 2)).toBe(1);
  });

  it('is never the source itself, even an init one', () => {
    expect(freeSlot([sound(), init(), sound()], 1)).toBeNull();
  });

  it('is null when the bank is full', () => {
    expect(freeSlot([sound(), sound()], 0)).toBeNull();
  });
});

describe('duplicateInBank', () => {
  it('copies the preset into the first free slot and says where', () => {
    const b = bank([sound(0.3, 'Pad'), sound(0.5, 'Lead'), init(), init()]);
    expect(duplicateInBank(b, 0)).toBe(2);
    expect(b.presets[2]).toEqual(sound(0.3, 'Pad'));
    expect(b.presets[3]).toEqual(init()); // the next free slot is left alone
    expect(b.presets[1]).toEqual(sound(0.5, 'Lead'));
  });

  it('makes a copy of its own: editing one leaves the other', () => {
    const b = bank([sound(0.3), init()]);
    duplicateInBank(b, 0);
    b.presets[1]!.base!.lpf_cut = 0.9;
    expect(b.presets[0]!.base!.lpf_cut).toBe(0.3);
  });

  it('carries over the stars, style and origin, as a copy', () => {
    const b = bank([sound(), init()]);
    b.meta[0] = { stars: 4, style: 'Pad' };
    duplicateInBank(b, 0);
    expect(b.meta[1]).toEqual({ stars: 4, style: 'Pad' });
    b.meta[1]!.stars = 1;
    expect(b.meta[0]!.stars).toBe(4);
  });

  it('clears what the free slot had, when the source has nothing', () => {
    const b = bank([sound(), init()]);
    b.meta[1] = { stars: 2 };
    duplicateInBank(b, 0);
    expect(b.meta[1]).toBeNull();
  });

  it('changes nothing when the bank is full, or the source slot is empty', () => {
    const full = bank([sound(0.3), sound(0.5)]);
    expect(duplicateInBank(full, 0)).toBeNull();
    expect(full.presets).toEqual([sound(0.3), sound(0.5)]);
    expect(duplicateInBank(bank([init(), init()]), 5)).toBeNull();
  });
});
