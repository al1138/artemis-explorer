import { describe, it, expect } from 'vitest';
import { classifyPreset, presetDisplayName, sequenceKind } from '../classifier';
import type { ArtemisPreset } from '../types';

function preset(base: ArtemisPreset['base']): ArtemisPreset {
  return { name: 'Test', base };
}

describe('classifyPreset', () => {
  it('describes the sound, not the sequence stored with it', () => {
    const sound = { play_mode: 'Poly', vca_eg_a: 0.5, vca_eg_s: 1, vca_eg_r: 0.5 } as const;
    const withSequence = preset({
      ...sound,
      seq: { typ: 'Sequencer', sequencer: { steps: [{ notes: [{ note: 60 }] }, {}, {}] } },
    });
    expect(classifyPreset(withSequence)).toBe('Pad');
    expect(classifyPreset(withSequence)).toBe(classifyPreset(preset(sound)));
    expect(classifyPreset(preset({ ...sound, seq: { typ: 'Arpeggiator' } }))).toBe('Pad');
  });

  it('uses the notes of a stored sequence to tell a bass from a lead', () => {
    const mono = { play_mode: 'Mono', lpf_cut: 0.8, vca_eg_s: 1 } as const;
    const seqAt = (note: number) => ({ typ: 'Sequencer', sequencer: { length: 2, steps: [{ notes: [{ note }] }, { notes: [{ note: note + 3 }] }] } });
    expect(classifyPreset(preset({ ...mono, seq: seqAt(36) }))).toBe('Bass');
    expect(classifyPreset(preset({ ...mono, seq: seqAt(72) }))).toBe('Lead');
  });

  it('returns "Sub Bass" for mono, short env, low cutoff, sub presence', () => {
    const p = preset({
      play_mode: 'Mono',
      vca_eg_a: 0.02,
      vca_eg_d: 0.2,
      vca_eg_s: 0.0,
      vca_eg_r: 0.1,
      lpf_cut: 0.1,
      vco_sub_noise: 0.3,
    });
    expect(classifyPreset(p)).toBe('Sub Bass');
  });

  it('returns "Bass" for mono, short env, low cutoff, no sub', () => {
    const p = preset({
      play_mode: 'Mono',
      vca_eg_a: 0.02,
      vca_eg_d: 0.2,
      vca_eg_s: 0.0,
      vca_eg_r: 0.1,
      lpf_cut: 0.3,
    });
    expect(classifyPreset(p)).toBe('Bass');
  });

  it('returns "Aggressive Lead" for mono with heavy distortion', () => {
    // vca_eg_a > 0.1 ensures shortEnv=false, so Bass check doesn't fire first
    const p = preset({
      play_mode: 'Mono',
      vca_eg_a: 0.2,
      distortions: { typ: 'Decimator', mix: 0.5, gain: 0.5 },
    });
    expect(classifyPreset(p)).toBe('Aggressive Lead');
  });

  it('returns "Sync Lead" for mono with sync enabled', () => {
    const p = preset({ play_mode: 'Mono', vco_sync: true, lpf_cut: 0.7 });
    expect(classifyPreset(p)).toBe('Sync Lead');
  });

  it('returns "Sync Lead" for mono with FM', () => {
    const p = preset({ play_mode: 'Mono', vco_fm: 0.3, lpf_cut: 0.7 });
    expect(classifyPreset(p)).toBe('Sync Lead');
  });

  it('returns "Lead" for mono with high cutoff', () => {
    const p = preset({ play_mode: 'Mono', lpf_cut: 0.8 });
    expect(classifyPreset(p)).toBe('Lead');
  });

  it('returns "Lead" for a mono preset that is not a bass', () => {
    const p = preset({ play_mode: 'Unison', lpf_cut: 0.3, vca_eg_a: 0.2, vca_eg_s: 1 });
    expect(classifyPreset(p)).toBe('Lead');
  });

  it('returns "Bass" for a dark, tight mono sound even when it sustains', () => {
    const p = preset({ play_mode: 'Mono', lpf_cut: 0.2, vca_eg_s: 1, vca_eg_r: 0.1 });
    expect(classifyPreset(p)).toBe('Bass');
  });

  it('returns "Pluck" when the filter envelope snaps shut, even with full amp sustain', () => {
    const p = preset({
      play_mode: 'Poly', vca_eg_s: 1, vca_eg_r: 0.2,
      lpf_cut: 0.15, lpf_cut_eg_amount: 0.6, eg_d: 0.25, eg_s: 0,
    });
    expect(classifyPreset(p)).toBe('Pluck');
  });

  it('returns "Drone" for poly with drone envelope and reverb', () => {
    const p = preset({
      play_mode: 'Poly',
      vca_eg_s: 0.9,
      vca_eg_r: 0.8,
      reverbs: { typ: 'Large', mix: 0.6 },
    });
    expect(classifyPreset(p)).toBe('Drone');
  });

  it('returns "Ambient Pad" for poly with long env, spread, reverb/mod', () => {
    const p = preset({
      play_mode: 'Poly',
      vca_eg_a: 0.5,
      vca_eg_r: 0.5,
      spread: 0.5,
      reverbs: { typ: 'Large', mix: 0.5 },
    });
    expect(classifyPreset(p)).toBe('Ambient Pad');
  });

  it('returns "Evolving Pad" for poly with long env and heavy LFO', () => {
    const p = preset({
      play_mode: 'Poly',
      vca_eg_a: 0.5,
      vca_eg_r: 0.5,
      lfo_1_vco_amount: 0.3,
    });
    expect(classifyPreset(p)).toBe('Evolving Pad');
  });

  it('returns "Pad" for poly with long env', () => {
    const p = preset({
      play_mode: 'Poly',
      vca_eg_a: 0.5,
      vca_eg_r: 0.5,
    });
    expect(classifyPreset(p)).toBe('Pad');
  });

  it('returns "Pluck" for poly with pluck envelope and no FX', () => {
    const p = preset({
      play_mode: 'Poly',
      vca_eg_a: 0.02,
      vca_eg_d: 0.3,
      vca_eg_s: 0.1,
    });
    expect(classifyPreset(p)).toBe('Pluck');
  });

  it('returns "Keys" for poly with a fast attack and a longer decay', () => {
    const p = preset({
      play_mode: 'Poly',
      vca_eg_a: 0.02,
      vca_eg_d: 0.55,
      vca_eg_s: 0.1,
    });
    expect(classifyPreset(p)).toBe('Keys');
  });

  it('returns "Stab" for poly with short env and high cutoff', () => {
    // d must be < 0.15 so pluckEnv doesn't fire before shortEnv
    const p = preset({
      play_mode: 'Poly',
      vca_eg_a: 0.02,
      vca_eg_d: 0.1,
      vca_eg_s: 0.0,
      vca_eg_r: 0.1,
      lpf_cut: 0.7,
    });
    expect(classifyPreset(p)).toBe('Stab');
  });

  it('returns "Motion" for poly with heavy LFO', () => {
    const p = preset({
      play_mode: 'Poly',
      vca_eg_s: 1,
      vca_eg_r: 0.5,
      lfo_1_vcf_amount: 0.3,
    });
    expect(classifyPreset(p)).toBe('Motion');
  });

  it('returns "Poly" for generic poly preset', () => {
    const p = preset({ play_mode: 'Poly', vca_eg_s: 1, vca_eg_r: 0.5 });
    expect(classifyPreset(p)).toBe('Poly');
  });

  it('treats the stacked voice modes (3x2, 2x3) like poly', () => {
    const p = preset({ play_mode: '_3x2', vca_eg_a: 0.5, vca_eg_s: 1, vca_eg_r: 0.5 });
    expect(classifyPreset(p)).toBe('Pad');
  });

  it('returns "Synth" when there is no sound data', () => {
    expect(classifyPreset({})).toBe('Synth');
  });

  it('handles preset with no base gracefully', () => {
    expect(() => classifyPreset({})).not.toThrow();
  });
});

describe('sequenceKind', () => {
  it('tells whether a preset carries a sequence or an arpeggio', () => {
    expect(sequenceKind(preset({ seq: { typ: 'Sequencer', sequencer: { steps: [{ notes: [{ note: 60 }] }] } } }))).toBe('Sequence');
    expect(sequenceKind(preset({ seq: { typ: 'Arpeggiator' } }))).toBe('Arp');
  });

  it('is null without one, or when the sequence has no notes', () => {
    expect(sequenceKind(preset({ seq: { typ: 'None' } }))).toBeNull();
    expect(sequenceKind(preset({ seq: { typ: 'Sequencer', sequencer: { steps: [{}, {}] } } }))).toBeNull();
    expect(sequenceKind({})).toBeNull();
  });
});

describe('presetDisplayName', () => {
  it('uses preset name when present', () => {
    const p: ArtemisPreset = { name: 'Deep Bass', base: { play_mode: 'Mono', lpf_cut: 0.3 } };
    expect(presetDisplayName(p, 'A', 0)).toBe('Deep Bass');
  });

  it('falls back to bank+index when name is null', () => {
    const p: ArtemisPreset = { name: null, base: { play_mode: 'Poly' } };
    expect(presetDisplayName(p, 'B', 4)).toBe('B05');
  });

  it('falls back to bank+index when name is missing', () => {
    const p: ArtemisPreset = { base: { play_mode: 'Poly' } };
    expect(presetDisplayName(p, 'C', 11)).toBe('C12');
  });

  it('pads index to 2 digits', () => {
    const p: ArtemisPreset = { base: { play_mode: 'Poly' } };
    expect(presetDisplayName(p, 'A', 0)).toBe('A01');
    expect(presetDisplayName(p, 'A', 9)).toBe('A10');
  });
});

import { STYLES } from '../classifier';
import { parseSyx } from '../parser';
import { readFileSync } from 'fs';
import { resolve } from 'path';

describe('STYLES', () => {
  it('covers the style of every factory preset', () => {
    for (const l of 'abcdefgh') {
      const buf = readFileSync(resolve(__dirname, `../../public/artemis-bank-${l}.bin`));
      const presets = parseSyx(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer).slice(1);
      for (const p of presets) expect(STYLES).toContain(classifyPreset(p));
    }
  });
});
