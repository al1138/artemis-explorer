import { describe, it, expect } from 'vitest';
import {
  createLibraryBank, uniqueBankName, bankNameFromFile, receivedBankName, pruneWorkspace,
  setStars, setStyle, presetStyle, bankSummary, matchesFilter,
  setOrigin, setBankOrigin, presetOrigin, presetSource, packNames, ORIGINS,
  buildManifest, restoreFromManifest,
} from '../library';
import { STYLES, classifyPreset } from '../classifier';
import type { ArtemisPreset } from '../types';

const NOW = new Date(2026, 11, 11, 15, 2); // local time
const PAD: ArtemisPreset = { name: 'Soft Pad', base: { play_mode: 'Poly', vca_eg_a: 0.5, vca_eg_r: 0.5 } };
const BASS: ArtemisPreset = { name: 'Low', base: { play_mode: 'Mono', lpf_cut: 0.3, vca_eg_a: 0, vca_eg_d: 0.1, vca_eg_r: 0.1 } };

const bank = () => createLibraryBank('id-1', 'My sounds', [PAD, BASS], NOW);

describe('createLibraryBank', () => {
  it('holds the presets under a name, with no ratings yet', () => {
    const b = bank();
    expect(b).toMatchObject({ id: 'id-1', name: 'My sounds', meta: [] });
    expect(b.presets).toEqual([PAD, BASS]);
    expect(b.createdAt).toBe(NOW.toISOString());
    expect(b.updatedAt).toBe(NOW.toISOString());
  });
});

describe('bank names', () => {
  it('names a bank received over MIDI after its letter and the time', () => {
    expect(receivedBankName('C', NOW)).toBe('Bank C · 2026-12-11 15:02');
  });

  it('names an imported bank after its file', () => {
    expect(bankNameFromFile('Purchased Pack 1.syx')).toBe('Purchased Pack 1');
    expect(bankNameFromFile('artemis-bank-a.SYX')).toBe('artemis-bank-a');
  });

  it('keeps names unique by numbering duplicates', () => {
    expect(uniqueBankName('Perso', [])).toBe('Perso');
    expect(uniqueBankName('Perso', ['Perso'])).toBe('Perso (2)');
    expect(uniqueBankName('Perso', ['Perso', 'Perso (2)'])).toBe('Perso (3)');
  });
});

describe('pruneWorkspace', () => {
  it('forgets tabs that point at a bank no longer in the library', () => {
    expect(pruneWorkspace({ A: 'id-1', B: 'gone' }, ['id-1'])).toEqual({ A: 'id-1' });
  });
});

describe('stars', () => {
  it('rates a preset from 1 to 5', () => {
    const b = bank();
    setStars(b, 1, 4);
    expect(b.meta[1]).toEqual({ stars: 4 });
  });

  it('clamps and rounds out-of-range ratings', () => {
    const b = bank();
    setStars(b, 0, 9);
    setStars(b, 1, 2.6);
    expect(b.meta[0]!.stars).toBe(5);
    expect(b.meta[1]!.stars).toBe(3);
  });

  it('removes the rating at zero, keeping other notes on the preset', () => {
    const b = bank();
    setStars(b, 0, 3);
    setStyle(b, 0, 'Drone');
    setStars(b, 0, 0);
    expect(b.meta[0]).toEqual({ style: 'Drone' });
  });

  it('summarises a bank: preset count, rated count, average', () => {
    const b = bank();
    expect(bankSummary(b)).toEqual({ count: 2, rated: 0, average: 0 });
    setStars(b, 0, 5);
    setStars(b, 1, 2);
    expect(bankSummary(b)).toEqual({ count: 2, rated: 2, average: 3.5 });
  });
});

describe('style', () => {
  it('is worked out from the sound unless the user chose one', () => {
    const b = bank();
    expect(presetStyle(PAD, b.meta[0])).toBe(classifyPreset(PAD));
    setStyle(b, 0, 'Drone');
    expect(presetStyle(PAD, b.meta[0])).toBe('Drone');
  });

  it('goes back to automatic when the choice is cleared', () => {
    const b = bank();
    setStyle(b, 0, 'Drone');
    setStyle(b, 0, null);
    expect(b.meta[0]).toEqual({});
    expect(presetStyle(PAD, b.meta[0])).toBe(classifyPreset(PAD));
  });

  it('lists every style the classifier can give', () => {
    expect(STYLES).toContain(classifyPreset(PAD));
    expect(STYLES).toContain(classifyPreset(BASS));
    expect(STYLES).toContain(classifyPreset({}));
    expect(new Set(STYLES).size).toBe(STYLES.length);
  });
});

describe('origin', () => {
  it('offers factory, personal and purchased', () => {
    expect(ORIGINS).toEqual(['factory', 'personal', 'purchased']);
  });

  it('is unknown until someone says', () => {
    expect(presetOrigin(bank(), 0)).toBeNull();
  });

  it('is set for a whole bank at once', () => {
    const b = bank();
    setBankOrigin(b, 'purchased');
    expect(presetOrigin(b, 0)).toBe('purchased');
    expect(presetOrigin(b, 1)).toBe('purchased');
  });

  it('can differ for one preset: a personal sound saved in a factory bank', () => {
    const b = bank();
    setBankOrigin(b, 'factory');
    setOrigin(b, 1, 'personal');
    expect(presetOrigin(b, 0)).toBe('factory');
    expect(presetOrigin(b, 1)).toBe('personal');
  });

  it('follows the bank again when the preset choice is cleared', () => {
    const b = bank();
    setBankOrigin(b, 'factory');
    setOrigin(b, 1, 'personal');
    setOrigin(b, 1, null);
    expect(presetOrigin(b, 1)).toBe('factory');
    setBankOrigin(b, null);
    expect(presetOrigin(b, 1)).toBeNull();
  });

  it('filters on origin, bank default included', () => {
    const b = bank();
    setBankOrigin(b, 'factory');
    setOrigin(b, 1, 'personal');
    const kept = (origin: 'factory' | 'personal') =>
      [0, 1].filter(i => matchesFilter(b.presets[i]!, b.meta[i], { origin }, presetSource(b, i)));
    expect(kept('factory')).toEqual([0]);
    expect(kept('personal')).toEqual([1]);
  });

  it('can name the pack a purchased bank or preset comes from', () => {
    const b = bank();
    setBankOrigin(b, 'purchased', 'Creatures (Limbic Bits)');
    expect(presetSource(b, 0)).toEqual({ origin: 'purchased', pack: 'Creatures (Limbic Bits)' });
    setOrigin(b, 1, 'purchased', 'Medusa (Limbic Bits)');
    expect(presetSource(b, 1)).toEqual({ origin: 'purchased', pack: 'Medusa (Limbic Bits)' });
  });

  it('does not lend the bank\'s pack name to a preset with its own origin', () => {
    const b = bank();
    setBankOrigin(b, 'purchased', 'Creatures');
    setOrigin(b, 1, 'personal');
    expect(presetSource(b, 1)).toEqual({ origin: 'personal', pack: null });
  });

  it('drops the pack name when the origin is cleared', () => {
    const b = bank();
    setBankOrigin(b, 'purchased', 'Creatures');
    setBankOrigin(b, null);
    expect(presetSource(b, 0)).toEqual({ origin: null, pack: null });
    expect(b.pack).toBeUndefined();
  });

  it('lists the pack names in use and filters on one', () => {
    const b = bank();
    setBankOrigin(b, 'purchased', 'Medusa');
    setOrigin(b, 1, 'purchased', 'Creatures');
    expect(packNames([b, bank()])).toEqual(['Creatures', 'Medusa']);
    const kept = [0, 1].filter(i => matchesFilter(b.presets[i]!, b.meta[i], { pack: 'Creatures' }, presetSource(b, i)));
    expect(kept).toEqual([1]);
  });

  it('keeps pack names in a backup', () => {
    const b = bank();
    setBankOrigin(b, 'purchased', 'Medusa');
    setOrigin(b, 1, 'purchased', 'Creatures');
    const manifest = JSON.parse(JSON.stringify(buildManifest([b])));
    const [restored] = restoreFromManifest(manifest, { 'My sounds.syx': [PAD, BASS] });
    expect(presetSource(restored!, 0).pack).toBe('Medusa');
    expect(presetSource(restored!, 1).pack).toBe('Creatures');
  });

  it('is kept in a backup, for the bank and for single presets', () => {
    const b = bank();
    setBankOrigin(b, 'purchased');
    setOrigin(b, 1, 'personal');
    const manifest = JSON.parse(JSON.stringify(buildManifest([b])));
    expect(manifest.banks[0].origin).toBe('purchased');
    const [restored] = restoreFromManifest(manifest, { 'My sounds.syx': [PAD, BASS] });
    expect(presetOrigin(restored!, 0)).toBe('purchased');
    expect(presetOrigin(restored!, 1)).toBe('personal');
  });
});

describe('matchesFilter', () => {
  const meta = { stars: 3, style: 'Drone' };

  it('accepts everything with no filter', () => {
    expect(matchesFilter(PAD, undefined, {})).toBe(true);
  });

  it('filters on a minimum number of stars', () => {
    expect(matchesFilter(PAD, meta, { minStars: 3 })).toBe(true);
    expect(matchesFilter(PAD, meta, { minStars: 4 })).toBe(false);
    expect(matchesFilter(PAD, undefined, { minStars: 1 })).toBe(false);
  });

  it('filters on style, chosen or automatic', () => {
    expect(matchesFilter(PAD, meta, { style: 'Drone' })).toBe(true);
    expect(matchesFilter(PAD, undefined, { style: 'Drone' })).toBe(false);
    expect(matchesFilter(PAD, undefined, { style: classifyPreset(PAD) })).toBe(true);
  });
});

describe('library backup', () => {
  it('lists each bank with its .syx file and its ratings', () => {
    const b = bank();
    setStars(b, 1, 4);
    const m = buildManifest([b]);
    expect(m.format).toBe('artemis-explorer-library');
    expect(m.version).toBe(1);
    expect(m.banks).toEqual([{
      id: 'id-1', name: 'My sounds', file: 'My sounds.syx',
      createdAt: b.createdAt, updatedAt: b.updatedAt, meta: [null, { stars: 4 }],
    }]);
  });

  it('gives every bank a distinct, filesystem-safe file name', () => {
    const a = createLibraryBank('a', 'Pack: A/B', [PAD], NOW);
    const b = createLibraryBank('b', 'Pack: A/B', [PAD], NOW);
    const files = buildManifest([a, b]).banks.map(e => e.file);
    expect(files).toEqual(['Pack_ A_B.syx', 'Pack_ A_B (2).syx']);
  });

  it('restores banks and ratings from a manifest and its files', () => {
    const b = bank();
    setStars(b, 1, 4);
    const manifest = JSON.parse(JSON.stringify(buildManifest([b])));
    const restored = restoreFromManifest(manifest, { 'My sounds.syx': [PAD, BASS] });
    expect(restored).toHaveLength(1);
    expect(restored[0]).toMatchObject({ id: 'id-1', name: 'My sounds', presets: [PAD, BASS] });
    expect(restored[0]!.meta[1]).toEqual({ stars: 4 });
    expect(bankSummary(restored[0]!)).toEqual({ count: 2, rated: 1, average: 4 });
  });

  it('skips a bank whose file is missing and rejects a foreign manifest', () => {
    const manifest = buildManifest([bank()]);
    expect(restoreFromManifest(manifest, {})).toEqual([]);
    expect(() => restoreFromManifest({ format: 'something-else' }, {})).toThrow();
  });
});
