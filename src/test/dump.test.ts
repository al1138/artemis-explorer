import { describe, it, expect } from 'vitest';
import { decodeSyxMessage, groupDumps } from '../dump';
import { buildSyx, buildBankSyx, splitSyxMessages } from '../sysex-builder';
import type { ArtemisPreset } from '../types';

const preset = (name: string): ArtemisPreset => ({ name, base: { play_mode: 'Poly' } });
const bankOf = (prefix: string, n = 64) => Array.from({ length: n }, (_, i) => preset(`${prefix}${i + 1}`));
const bankPayloads = (index: number, prefix: string, n = 64): unknown[] => [{ BankBackup: index }, ...bankOf(prefix, n)];

describe('decodeSyxMessage', () => {
  it('reads the JSON carried by one SysEx message, header strings included', () => {
    const [header, body] = splitSyxMessages(buildSyx([preset('X')]));
    expect(decodeSyxMessage(header!)).toBe('PresetBackup');
    expect(decodeSyxMessage(body!)).toMatchObject({ name: 'X' });
  });

  it('returns undefined for a message that is not JSON', () => {
    expect(decodeSyxMessage(new Uint8Array([0xf0, 0x7e, 0x00, 0x06, 0x01, 0xf7]))).toBeUndefined();
  });

  it('round-trips a whole bank dump', () => {
    const payloads = splitSyxMessages(buildBankSyx('C', bankOf('P'))).map(decodeSyxMessage);
    const dumps = groupDumps(payloads);
    expect(dumps).toHaveLength(1);
    expect(dumps[0]).toMatchObject({ kind: 'bank', bank: 'C' });
  });
});

describe('groupDumps', () => {
  it('recognises a bank dump and its letter', () => {
    const [dump, ...rest] = groupDumps(bankPayloads(1, 'B'));
    expect(rest).toEqual([]);
    expect(dump).toMatchObject({ kind: 'bank', bank: 'B' });
    expect(dump?.kind === 'bank' && dump.presets.map(p => p.name)).toEqual(bankOf('B').map(p => p.name));
  });

  it('recognises a single preset', () => {
    expect(groupDumps(['PresetBackup', preset('Solo')])).toEqual([{ kind: 'preset', preset: preset('Solo') }]);
  });

  it('separates several banks exported back to back', () => {
    const dumps = groupDumps([...bankPayloads(0, 'A'), ...bankPayloads(1, 'B'), ...bankPayloads(7, 'H')]);
    expect(dumps.map(d => d.kind === 'bank' && d.bank)).toEqual(['A', 'B', 'H']);
    expect(dumps.every(d => d.kind === 'bank' && d.presets.length === 64)).toBe(true);
    const second = dumps[1];
    expect(second?.kind === 'bank' && second.presets[0]!.name).toBe('B1');
  });

  it('reports an interrupted bank instead of passing it off as complete', () => {
    const dumps = groupDumps([...bankPayloads(2, 'C', 40), ...bankPayloads(3, 'D')]);
    expect(dumps[0]).toEqual({ kind: 'incomplete', bank: 'C', received: 40 });
    expect(dumps[1]).toMatchObject({ kind: 'bank', bank: 'D' });
  });

  it('treats 64 presets without a header as a bank of unknown letter', () => {
    expect(groupDumps(bankOf('X'))).toMatchObject([{ kind: 'bank', bank: null }]);
  });

  it('treats a lone preset without a header as a single preset', () => {
    expect(groupDumps([preset('Solo')])).toEqual([{ kind: 'preset', preset: preset('Solo') }]);
  });

  it('ignores payloads that are neither headers nor presets', () => {
    expect(groupDumps([undefined, 42, 'Hello', null])).toEqual([]);
  });
});
