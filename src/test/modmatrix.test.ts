import { describe, it, expect } from 'vitest';
import { modPath, parseModPath, modAmount, applyModEdit, isModTarget, hasRouting } from '../modmatrix';
import type { ArtemisPreset } from '../types';

function preset(): ArtemisPreset {
  return {
    base: { lpf_cut: 0.5 },
    mod_wheel: {
      lpf_cut: 0.25, vco_pw: 0,
      delays_generic: { param_1: 0, param_2: -0.5, param_3: 0, param_4: 0, param_5: 0 },
    },
    velocity: { lpf_cut: 0, delays_generic: { param_1: 0, param_2: 0, param_3: 0, param_4: 0, param_5: 0 } },
  } as unknown as ArtemisPreset;
}

describe('modPath / parseModPath', () => {
  it('names the amount of a source on a target, and reads the name back', () => {
    expect(modPath('lfo_1', 'lpf_cut')).toBe('mod:lfo_1:lpf_cut');
    expect(parseModPath('mod:lfo_1:lpf_cut')).toEqual({ source: 'lfo_1', target: 'lpf_cut' });
    expect(parseModPath(modPath('cc_74', 'delays_generic.param_2'))).toEqual({ source: 'cc_74', target: 'delays_generic.param_2' });
  });

  it('is not a modulation for a base setting or an unknown source', () => {
    expect(parseModPath('lpf_cut')).toBeNull();
    expect(parseModPath('delays.mix')).toBeNull();
    expect(parseModPath('mod:pitch_bend:lpf_cut')).toBeNull();
  });
});

describe('isModTarget', () => {
  it('knows what a source can reach: base settings, and five effect sliders per page', () => {
    expect(isModTarget('lpf_cut')).toBe(true);
    expect(isModTarget('eg_r')).toBe(true);
    expect(isModTarget('delays_generic.param_3')).toBe(true);
    expect(isModTarget('level')).toBe(false);
    expect(isModTarget('delays_generic.param_6')).toBe(false);
    expect(isModTarget('vco_sync')).toBe(false);
  });
});

describe('modAmount', () => {
  it('reads the amount of a source on a target', () => {
    expect(modAmount(preset(), 'mod_wheel', 'lpf_cut')).toBe(0.25);
    expect(modAmount(preset(), 'mod_wheel', 'delays_generic.param_2')).toBe(-0.5);
  });

  it('is zero when the preset does not hold the source or the target', () => {
    expect(modAmount(preset(), 'lfo_1', 'lpf_cut')).toBe(0);
    expect(modAmount(preset(), 'mod_wheel', 'hpf_cut')).toBe(0);
  });
});

describe('applyModEdit', () => {
  it('writes the amount of a source on a target', () => {
    const p = preset();
    applyModEdit(p, 'mod_wheel', 'lpf_cut', -1);
    applyModEdit(p, 'mod_wheel', 'delays_generic.param_5', 0.75);
    expect(modAmount(p, 'mod_wheel', 'lpf_cut')).toBe(-1);
    expect(modAmount(p, 'mod_wheel', 'delays_generic.param_5')).toBe(0.75);
  });

  it('gives a preset a source it lacks, every other amount at zero, as the machine writes it', () => {
    const p = preset();
    applyModEdit(p, 'lfo_1', 'lpf_cut', 0.5);
    const section = p.lfo_1 as Record<string, unknown>;
    expect(section['lpf_cut']).toBe(0.5);
    expect(section['eg_r']).toBe(0);
    expect(section['reverbs_generic']).toEqual({ param_1: 0, param_2: 0, param_3: 0, param_4: 0, param_5: 0 });
  });

  it('adds nothing a source cannot reach', () => {
    const p = preset();
    applyModEdit(p, 'mod_wheel', 'level', 1);
    applyModEdit(p, 'velocity', 'delays_generic.param_9', 1);
    expect((p.mod_wheel as Record<string, unknown>)['level']).toBeUndefined();
    expect(Object.keys((p.velocity as Record<string, Record<string, number>>)['delays_generic']!)).toHaveLength(5);
  });
});

describe('hasRouting', () => {
  it('tells whether a source moves anything', () => {
    expect(hasRouting(preset(), 'mod_wheel')).toBe(true);
    expect(hasRouting(preset(), 'velocity')).toBe(false);
    expect(hasRouting(preset(), 'lfo_1')).toBe(false);
  });
});
