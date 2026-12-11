import { describe, it, expect } from 'vitest';
import { soundDifferences, findInPack, markFromPack } from '../pack';
import { createLibraryBank, presetSource, setOrigin } from '../library';
import type { ArtemisPreset } from '../types';

/** A sound with enough settings to tell a tweak from a different sound. */
function sound(name: string, seed: number): ArtemisPreset {
  const base: Record<string, unknown> = { play_mode: 'Poly', reverbs: { typ: 'Large', mix: seed / 100, large: { size: seed / 50 } } };
  for (let i = 0; i < 60; i++) base[`param_${i}`] = ((seed * 7 + i * 13) % 100) / 100;
  return { name, base } as ArtemisPreset;
}
function tweaked(p: ArtemisPreset, changes: number, name = p.name): ArtemisPreset {
  const copy = structuredClone(p) as { name?: string | null; base: Record<string, number> };
  for (let i = 0; i < changes; i++) copy.base[`param_${i}`] = (copy.base[`param_${i}`]! + 0.5) % 1;
  copy.name = name;
  return copy as ArtemisPreset;
}

const PACK = Array.from({ length: 64 }, (_, i) => sound(`Beast ${i + 1}`, i + 1));
const NOW = new Date(2026, 11, 11);

describe('soundDifferences', () => {
  it('is zero for the same sound, whatever its name or stored sequence', () => {
    const copy = tweaked(PACK[0]!, 0, 'Renamed');
    (copy.base as Record<string, unknown>)['seq'] = { typ: 'Sequencer' };
    expect(soundDifferences(PACK[0]!, copy)).toBe(0);
  });

  it('counts the settings that differ, nested effect settings included', () => {
    const copy = tweaked(PACK[0]!, 3);
    (copy.base!.reverbs as Record<string, unknown>)['mix'] = 0.99;
    expect(soundDifferences(PACK[0]!, copy)).toBe(4);
  });

  it('ignores rounding noise and settings only one of the two has', () => {
    const copy = structuredClone(PACK[0]!) as { base: Record<string, number> };
    copy.base['param_0'] = copy.base['param_0']! + 0.00001;
    copy.base['lfo_1_rate_v2'] = 0.3; // added by firmware 1.2.0
    expect(soundDifferences(PACK[0]!, copy as ArtemisPreset)).toBe(0);
  });
});

describe('findInPack', () => {
  it('recognises an untouched pack preset, even renamed', () => {
    expect(findInPack(tweaked(PACK[4]!, 0, 'My copy'), PACK)).toBe('same');
  });

  it('recognises a pack preset the user has tweaked, by its name', () => {
    expect(findInPack(tweaked(PACK[4]!, 10), PACK)).toBe('edited');
  });

  it('does not claim a different sound that merely shares a name', () => {
    expect(findInPack(sound('Beast 5', 999), PACK)).toBeNull();
  });

  it('does not claim an unrelated preset', () => {
    expect(findInPack(sound('Something else', 500), PACK)).toBeNull();
  });
});

describe('markFromPack', () => {
  it('marks a bank that is the pack as a whole, tweaked presets included', () => {
    const presets = PACK.map((p, i) => (i % 8 === 0 ? tweaked(p, 12) : structuredClone(p)));
    const bank = createLibraryBank('f', 'Bank F', presets, NOW);
    const result = markFromPack(bank, PACK, 'Creatures (Limbic Bits)');
    expect(result).toEqual({ wholeBank: true, marked: 64 });
    expect(bank.origin).toBe('purchased');
    expect(presetSource(bank, 0)).toEqual({ origin: 'purchased', pack: 'Creatures (Limbic Bits)' });
    expect(presetSource(bank, 63)).toEqual({ origin: 'purchased', pack: 'Creatures (Limbic Bits)' });
  });

  it('marks only the pack presets found in another bank', () => {
    const presets = [sound('Mine', 300), tweaked(PACK[2]!, 0, 'Kelpie BA'), tweaked(PACK[9]!, 5), sound('Beast 7', 777), sound('Other', 301), sound('More', 302)];
    const bank = createLibraryBank('d', 'Bank D', presets, NOW);
    const result = markFromPack(bank, PACK, 'Creatures');
    expect(result).toEqual({ wholeBank: false, marked: 2 });
    expect(bank.origin).toBeUndefined();
    expect([0, 1, 2, 3].map(i => presetSource(bank, i).pack)).toEqual([null, 'Creatures', 'Creatures', null]);
    expect(presetSource(bank, 1).origin).toBe('purchased');
  });

  it('leaves a bank with nothing from the pack untouched', () => {
    const bank = createLibraryBank('a', 'Bank A', [sound('X', 400), sound('Y', 401)], NOW);
    expect(markFromPack(bank, PACK, 'Creatures')).toEqual({ wholeBank: false, marked: 0 });
    expect(bank.meta).toEqual([]);
  });

  it('keeps a personal sound the user marked inside a pack bank', () => {
    const bank = createLibraryBank('f', 'Bank F', PACK.map(p => structuredClone(p)), NOW);
    bank.presets[3] = sound('My own', 888);
    setOrigin(bank, 3, 'personal');
    markFromPack(bank, PACK, 'Creatures');
    expect(presetSource(bank, 3)).toEqual({ origin: 'personal', pack: null });
  });
});
