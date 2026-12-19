import { describe, it, expect } from 'vitest';
import { paramKind, paramRange, applyParamEdit } from '../params';
import type { PresetBase } from '../types';

describe('paramKind', () => {
  it('knows the on/off switches the machine stores as booleans', () => {
    for (const k of ['vco_sync', 'vco_fm_eg', 'lpf_poles', 'lpf_ffm_noise_source']) {
      expect(paramKind(k)).toBe('boolean');
    }
  });

  it('knows the parameters the machine stores as named choices', () => {
    for (const k of ['play_mode', 'legato', 'glide', 'lpf_track', 'drive_mode', 'lfo_1_wave', 'lfo_2_sync_mode']) {
      expect(paramKind(k)).toBe('enum');
    }
  });

  it('treats everything else as a number', () => {
    expect(paramKind('lpf_cut')).toBe('number');
    expect(paramKind('vco_1_tune')).toBe('number');
  });
});

describe('applyParamEdit', () => {
  it('stores a number', () => {
    const base: PresetBase = { lpf_cut: 0.1 };
    applyParamEdit(base, 'lpf_cut', '0.75');
    expect(base.lpf_cut).toBe(0.75);
  });

  it('stores a boolean', () => {
    const base: PresetBase = { vco_fm_eg: false };
    applyParamEdit(base, 'vco_fm_eg', 'true');
    expect(base.vco_fm_eg).toBe(true);
  });

  it('stores a named choice as text, never as a boolean or NaN', () => {
    const base: PresetBase = { legato: 'Off', glide: 'On', lpf_track: 'Mid' };
    applyParamEdit(base, 'legato', 'On');
    applyParamEdit(base, 'glide', 'Auto');
    applyParamEdit(base, 'lpf_track', 'High');
    expect(base).toEqual({ legato: 'On', glide: 'Auto', lpf_track: 'High' });
  });

  it('writes an LFO rate to its _v2 twin too, which is the one firmware 1.2.0 reads', () => {
    const base = { lfo_1_rate: 0.1, lfo_1_rate_v2: 0.1, lfo_2_rate: 0.2, lfo_2_rate_v2: 0.2 } as PresetBase;
    applyParamEdit(base, 'lfo_1_rate', '0.6');
    applyParamEdit(base, 'lfo_2_rate', '0.3');
    expect(base).toEqual({ lfo_1_rate: 0.6, lfo_1_rate_v2: 0.6, lfo_2_rate: 0.3, lfo_2_rate_v2: 0.3 });
  });

  it('keeps the twins in step on a legacy preset as well', () => {
    const base: PresetBase = { lfo_1_rate: 0.1 };
    applyParamEdit(base, 'lfo_1_rate', '0.6');
    expect(base.lfo_1_rate_v2).toBe(0.6);
  });

  it('ignores input that is not a number', () => {
    const base: PresetBase = { lpf_cut: 0.1 };
    applyParamEdit(base, 'lpf_cut', '');
    expect(base.lpf_cut).toBe(0.1);
  });
});

describe('applyParamEdit on nested settings', () => {
  const fxBase = (): PresetBase => ({
    delays: {
      typ: 'BBDDelay', mix: 0.2, bpm_sync: false,
      bbd: { time_v2: 0.25, time: 0.25, feedback: 0.7 },
      ping_pong: { time: 0.5, pan: false },
    },
  });

  it('writes an effect setting inside its effect block, not at the root of base', () => {
    const base = fxBase();
    applyParamEdit(base, 'delays.mix', '0.6');
    applyParamEdit(base, 'delays.bbd.feedback', '0.4');
    expect(base.delays!.mix).toBe(0.6);
    expect((base.delays!['bbd'] as Record<string, number>)['feedback']).toBe(0.4);
    expect(Object.keys(base)).toEqual(['delays']);
  });

  it('keeps the type of the value it replaces', () => {
    const base = fxBase();
    applyParamEdit(base, 'delays.typ', 'PingPong');
    applyParamEdit(base, 'delays.bpm_sync', 'true');
    applyParamEdit(base, 'delays.ping_pong.pan', 'true');
    expect(base.delays!.typ).toBe('PingPong');
    expect(base.delays!['bpm_sync']).toBe(true);
    expect((base.delays!['ping_pong'] as Record<string, unknown>)['pan']).toBe(true);
  });

  it('updates the _v2 twin of a delay time when the preset has one', () => {
    const base = fxBase();
    applyParamEdit(base, 'delays.bbd.time', '0.8');
    applyParamEdit(base, 'delays.ping_pong.time', '0.1');
    expect(base.delays!['bbd']).toEqual({ time_v2: 0.8, time: 0.8, feedback: 0.7 });
    expect(base.delays!['ping_pong']).toEqual({ time: 0.1, pan: false });
  });

  it('ignores a path that does not exist in the preset', () => {
    const base = fxBase();
    const before = JSON.stringify(base);
    applyParamEdit(base, 'reverbs.large.size', '0.5');
    expect(JSON.stringify(base)).toBe(before);
  });
});

describe('paramRange', () => {
  it('is -1 to 1 for the amount of a modulation source, whatever its target', () => {
    expect(paramRange('mod:lfo_1:lpf_cut')).toEqual([-1, 1]);
    expect(paramRange('mod:velocity:delays_generic.param_1')).toEqual([-1, 1]);
  });

  it('is 30 to 300 for the BPM, as the machine sets it', () => {
    expect(paramRange('bpm')).toEqual([30, 300]);
  });

  it('is 0 to 1 for most parameters', () => {
    expect(paramRange('lpf_cut')).toEqual([0, 1]);
    expect(paramRange('delays.bbd.feedback')).toEqual([0, 1]);
  });

  it('is -1 to 1 for the parameters the machine stores as bipolar', () => {
    for (const path of [
      'vco_sub_noise', 'vco_2_tune', 'reverbs.small.damping', 'reverbs.shimmer.pitch',
      'modulations.flanger.feedback', 'modulations.pitch_shifter.pitch_left', 'delays.bbd_playground.offset',
    ]) expect(paramRange(path)).toEqual([-1, 1]);
  });

  it('keeps feedback and modulation speed bipolar only where the machine does', () => {
    for (const path of [
      'modulations.flanger.feedback', 'modulations.bbd_flanger.feedback', 'modulations.through_zero_flanger.feedback',
      'modulations.barber_pole_phaser.mod_frequency',
    ]) expect(paramRange(path)).toEqual([-1, 1]);
    for (const path of [
      'modulations.chorus.feedback', 'modulations.barber_pole_phaser.feedback', 'modulations.pitch_shifter.feedback',
      'modulations.phaser.mod_frequency', 'delays.bbd.mod_frequency',
    ]) expect(paramRange(path)).toEqual([0, 1]);
  });

  it('is 0 to 2 for level', () => {
    expect(paramRange('level')).toEqual([0, 2]);
  });
});
