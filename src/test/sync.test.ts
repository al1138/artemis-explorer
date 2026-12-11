import { describe, it, expect } from 'vitest';
import { planUpdate, applyUpdate, isLossy, updateSummary } from '../sync';
import {
  createLibraryBank, setStars, setStyle, setOrigin, machineLetter, machineCopy, isReceivedBankName,
  buildManifest, restoreFromManifest,
} from '../library';
import type { LibraryBank } from '../library';
import type { ArtemisPreset } from '../types';

function sound(name: string | null, seed: number): ArtemisPreset {
  const base: Record<string, unknown> = { play_mode: 'Poly', reverbs: { typ: 'Large', mix: seed / 100 } };
  for (let i = 0; i < 60; i++) base[`param_${i}`] = ((seed * 7 + i * 13) % 100) / 100;
  return { name, base } as ArtemisPreset;
}
function tweaked(p: ArtemisPreset, changes: number, name = p.name): ArtemisPreset {
  const copy = structuredClone(p) as { name?: string | null; base: Record<string, number> };
  for (let i = 0; i < changes; i++) copy.base[`param_${i}`] = (copy.base[`param_${i}`]! + 0.5) % 1;
  copy.name = name;
  return copy as ArtemisPreset;
}

const INIT = sound(null, 99);
const NOW = new Date(2026, 11, 11, 15, 0);
const LATER = new Date(2026, 11, 12, 9, 30);

/** A bank as the machine holds it: a few sounds, then init presets. */
function machineBank(sounds: ArtemisPreset[]): ArtemisPreset[] {
  return Array.from({ length: 8 }, (_, i) => structuredClone(sounds[i] ?? INIT));
}
function libraryCopy(sounds: ArtemisPreset[]): LibraryBank {
  return createLibraryBank('h', 'Bank H · 2026-12-11 15:00', machineBank(sounds), NOW);
}

const DRONE = sound('Drone', 1);
const LEAD = sound('Lead', 2);
const KEYS = sound('Keys', 3);

describe('planUpdate', () => {
  it('finds nothing to report when the machine bank has not changed', () => {
    const bank = libraryCopy([DRONE, LEAD]);
    const plan = planUpdate(bank, machineBank([DRONE, LEAD]));
    expect(plan.unchanged).toBe(8);
    expect([plan.moved, plan.edited, plan.added, plan.removed]).toEqual([[], [], [], []]);
    expect(isLossy(plan)).toBe(false);
  });

  it('keeps stars, style and origin of the presets still in place', () => {
    const bank = libraryCopy([DRONE, LEAD]);
    setStars(bank, 1, 5);
    setStyle(bank, 1, 'Bass');
    setOrigin(bank, 0, 'purchased', 'Some Pack');
    const plan = planUpdate(bank, machineBank([DRONE, LEAD]));
    expect(plan.meta[1]).toEqual({ stars: 5, style: 'Bass' });
    expect(plan.meta[0]).toEqual({ origin: 'purchased', pack: 'Some Pack' });
  });

  it('reports a sound saved in a free slot as added, without losing anything', () => {
    const bank = libraryCopy([DRONE, LEAD]);
    const plan = planUpdate(bank, machineBank([DRONE, LEAD, KEYS]));
    expect(plan.added).toEqual([{ slot: 2, name: 'Keys' }]);
    expect(plan.removed).toEqual([]);
    expect(plan.meta[2] ?? null).toBeNull();
    expect(isLossy(plan)).toBe(false);
  });

  it('follows a preset moved to another slot, with its stars', () => {
    const bank = libraryCopy([DRONE, LEAD]);
    setStars(bank, 1, 4);
    const plan = planUpdate(bank, machineBank([DRONE, INIT, INIT, LEAD]));
    expect(plan.moved).toEqual([{ slot: 3, name: 'Lead' }]);
    expect(plan.meta[3]).toEqual({ stars: 4 });
    expect(plan.meta[1] ?? null).toBeNull();
    expect(plan.removed).toEqual([]);
    expect(isLossy(plan)).toBe(false);
  });

  it('takes a retouched preset in the same slot for the same preset, and says the old version goes', () => {
    const bank = libraryCopy([DRONE, LEAD]);
    setStars(bank, 1, 3);
    const plan = planUpdate(bank, machineBank([DRONE, tweaked(LEAD, 12)]));
    expect(plan.edited).toEqual([{ slot: 1, name: 'Lead' }]);
    expect(plan.meta[1]).toEqual({ stars: 3 });
    expect(isLossy(plan)).toBe(true);
  });

  it('takes a lightly retouched preset for the same one even when renamed', () => {
    const bank = libraryCopy([DRONE, LEAD]);
    setStars(bank, 1, 3);
    const plan = planUpdate(bank, machineBank([DRONE, tweaked(LEAD, 3, 'Lead 2')]));
    expect(plan.edited).toEqual([{ slot: 1, name: 'Lead 2' }]);
    expect(plan.meta[1]).toEqual({ stars: 3 });
  });

  it('reports a sound overwritten by another as removed, and does not pass its stars on', () => {
    const bank = libraryCopy([DRONE, LEAD]);
    setStars(bank, 1, 5);
    const plan = planUpdate(bank, machineBank([DRONE, KEYS]));
    expect(plan.added).toEqual([{ slot: 1, name: 'Keys' }]);
    expect(plan.removed).toEqual([{ slot: 1, name: 'Lead' }]);
    expect(plan.meta[1] ?? null).toBeNull();
    expect(isLossy(plan)).toBe(true);
  });

  it('does not count a duplicate as removed while the sound is still in the bank', () => {
    const bank = libraryCopy([DRONE, DRONE]);
    const plan = planUpdate(bank, machineBank([DRONE, KEYS]));
    expect(plan.removed).toEqual([]);
  });

  it('does not change the library bank', () => {
    const bank = libraryCopy([DRONE, LEAD]);
    const before = structuredClone(bank);
    planUpdate(bank, machineBank([KEYS]));
    expect(bank).toEqual(before);
  });
});

describe('applyUpdate', () => {
  it('replaces the presets and metadata, keeps identity and origin, and stamps the update', () => {
    const bank = libraryCopy([DRONE, LEAD]);
    bank.origin = 'personal';
    setStars(bank, 1, 4);
    const received = machineBank([DRONE, INIT, LEAD, KEYS]);
    applyUpdate(bank, received, planUpdate(bank, received), LATER);
    expect(bank.id).toBe('h');
    expect(bank.origin).toBe('personal');
    expect(bank.presets).toBe(received);
    expect(bank.meta[2]).toEqual({ stars: 4 });
    expect(bank.meta[1] ?? null).toBeNull();
    expect(bank.createdAt).toBe(NOW.toISOString());
    expect(bank.updatedAt).toBe(LATER.toISOString());
  });
});

describe('machine copies', () => {
  it('recognises the names given to received banks', () => {
    expect(isReceivedBankName('Bank H · 2026-12-11 15:00')).toBe(true);
    expect(isReceivedBankName('Bank H · 2026-12-11 15:00 (2)')).toBe(true);
    expect(isReceivedBankName('Bank H live set')).toBe(false);
  });

  it('knows which machine bank a library bank is the copy of', () => {
    const bank = libraryCopy([DRONE]);
    expect(machineLetter(bank)).toBe('H'); // received before the link was recorded: told by its name
    bank.name = 'My set';
    expect(machineLetter(bank)).toBeNull();
    bank.machineBank = 'C';
    expect(machineLetter(bank)).toBe('C');
    expect(machineLetter(createLibraryBank('f', 'Factory A', [], NOW))).toBeNull();
  });

  it('picks the most recently updated copy of a machine bank', () => {
    const old = libraryCopy([DRONE]);
    const recent = createLibraryBank('h2', 'Bank H · 2026-12-12 09:30', [], LATER);
    const other = createLibraryBank('g', 'Bank G · 2026-12-12 09:31', [], LATER);
    expect(machineCopy([old, recent, other], 'H')).toBe(recent);
    expect(machineCopy([old, recent, other], 'A')).toBeUndefined();
  });

  it('carries the link through a backup', () => {
    const bank = libraryCopy([DRONE]);
    bank.name = 'My set';
    bank.machineBank = 'H';
    const manifest = JSON.parse(JSON.stringify(buildManifest([bank])));
    const [restored] = restoreFromManifest(manifest, { 'My set.syx': bank.presets });
    expect(restored!.machineBank).toBe('H');
  });
});

describe('updateSummary', () => {
  it('says in a line what the update changes', () => {
    const bank = libraryCopy([DRONE, LEAD, KEYS]);
    const plan = planUpdate(bank, machineBank([DRONE, tweaked(LEAD, 12), sound('Bell', 7), KEYS]));
    expect(updateSummary(plan)).toBe('1 new, 1 changed, 1 moved, 5 unchanged');
  });

  it('says so when nothing changed', () => {
    const bank = libraryCopy([DRONE]);
    expect(updateSummary(planUpdate(bank, machineBank([DRONE])))).toBe('no change');
  });

  it('counts the sounds no longer there', () => {
    const bank = libraryCopy([DRONE, LEAD]);
    expect(updateSummary(planUpdate(bank, machineBank([DRONE, KEYS])))).toBe('1 new, 1 gone, 7 unchanged');
  });
});
