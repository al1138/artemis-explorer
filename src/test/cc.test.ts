import { describe, it, expect } from 'vitest';
import { ccForParam, paramChoices, effectSliderPaths } from '../cc';
import type { PresetBase } from '../types';

function base(over: Record<string, unknown> = {}): PresetBase {
  return {
    lpf_cut: 0.5, lpf_reson: 1, vco_sub_noise: -1, vco_2_tune: 0, level: 2, bpm: 120,
    lfo_1_rate: 0.25, lfo_1_wave: 'Sine', lfo_1_vco_target: 'Vco2', lfo_2_sync_mode: 'BpmKey',
    play_mode: 'Poly', legato: 'On', glide: 'Auto', lpf_track: 'Mid', drive_mode: 'Low',
    vco_sync: true, vco_fm_eg: false, lpf_poles: true, lpf_ffm_noise_source: false, vco_1_tune: 0,
    distortions: { typ: 'Exponential', gain: 0.5, level: 1, decimator_frequency: 0.25, decimator_bitcrush: 0, mix: 1 },
    modulations: {
      typ: 'Chorus', mix: 0.5,
      chorus: { depth: 1, feedback: 0, speed: 0.5, width: 0 },
      flanger: { depth: 0, feedback: -1, speed: 0, width: 0 },
      pitch_shifter: { pitch_left: -1, pitch_right: 1, feedback: 0, damping: 0 },
    },
    delays: {
      typ: 'Stereo', mix: 0, bpm_sync: false,
      stereo: { left_time_v2: 0.5, left_time: 0.5, right_time_v2: 1, right_time: 1, feedback: 0.25, damping: -1 },
      random_repeater: { length: 0.1, envelope: 0.2, repeats: 0.3, probability: 0.4 },
    },
    reverbs: {
      typ: 'Granular', mix: 1,
      granular: { grains: 1, grain_size: 0.5, detune: 0, feedback: 0.25 },
      shimmer: { pitch: 0, size: 0, decay: 0, damping: 0 },
    },
    seq: { typ: 'None' },
    ...over,
  } as unknown as PresetBase;
}

describe('ccForParam', () => {
  it('scales a 0..1 setting over the 7-bit range', () => {
    expect(ccForParam(base(), 'lpf_cut')).toEqual([75, 64]);
    expect(ccForParam(base(), 'lpf_reson')).toEqual([71, 127]);
    expect(ccForParam(base(), 'lfo_1_rate')).toEqual([23, 32]);
  });

  it('centres bipolar settings and follows the stored range', () => {
    expect(ccForParam(base(), 'vco_sub_noise')).toEqual([76, 0]);
    expect(ccForParam(base(), 'vco_2_tune')).toEqual([78, 64]);
    expect(ccForParam(base({ vco_2_tune: 1 }), 'vco_2_tune')).toEqual([78, 127]);
  });

  it('sends the preset level in decibels, -13 to +13 dB over the range', () => {
    expect(ccForParam(base({ level: 4.4668 }), 'level')).toEqual([94, 127]);
    expect(ccForParam(base({ level: 0.2239 }), 'level')).toEqual([94, 0]);
    expect(ccForParam(base({ level: 1 }), 'level')).toEqual([94, 64]);   // 0 dB
    expect(ccForParam(base({ level: 2 }), 'level')).toEqual([94, 93]);   // +6 dB
    expect(ccForParam(base({ level: 0 }), 'level')).toEqual([94, 0]);    // below the machine's lowest
  });

  it('maps BPM 30..300 over the range', () => {
    expect(ccForParam(base({ bpm: 30 }), 'bpm')).toEqual([92, 0]);
    expect(ccForParam(base({ bpm: 300 }), 'bpm')).toEqual([92, 127]);
    expect(ccForParam(base({ bpm: 165 }), 'bpm')).toEqual([92, 64]);
  });

  it('sends a choice as the middle of its share of the range, in the order of the CC list', () => {
    expect(ccForParam(base(), 'play_mode')).toEqual([30, 12]);            // POLY, first of 5
    expect(ccForParam(base({ play_mode: 'Mono' }), 'play_mode')).toEqual([30, 115]); // last of 5
    expect(ccForParam(base({ play_mode: '_3x2' }), 'play_mode')).toEqual([30, 38]);  // TRI, second
    expect(ccForParam(base(), 'lfo_1_vco_target')).toEqual([18, 106]);    // VCO 2, third of 3
    expect(ccForParam(base(), 'lfo_2_sync_mode')).toEqual([29, 112]);     // BPM KEY, fourth of 4
    expect(ccForParam(base(), 'lpf_track')).toEqual([82, 64]);
    expect(ccForParam(base(), 'drive_mode')).toEqual([93, 64]);           // NO OSC / OFF / LOW...
    expect(ccForParam(base(), 'glide')).toEqual([65, 96]);
    expect(ccForParam(base(), 'legato')).toEqual([68, 96]);
  });

  it('sends switches as the two halves of the range', () => {
    expect(ccForParam(base(), 'vco_sync')).toEqual([81, 96]);
    expect(ccForParam(base(), 'vco_fm_eg')).toEqual([80, 32]);
    expect(ccForParam(base(), 'lpf_poles')).toEqual([83, 96]);
    expect(ccForParam(base(), 'lpf_ffm_noise_source')).toEqual([3, 32]);
  });

  it('sends an effect algorithm as a choice', () => {
    expect(ccForParam(base(), 'modulations.typ')).toEqual([44, 5]);       // CHORUS, first of 12
    expect(ccForParam(base(), 'reverbs.typ')).toEqual([56, 89]);          // CLOUD, fourth of 5
    expect(ccForParam(base(), 'delays.typ')).toEqual([50, 12]);
    expect(ccForParam(base(), 'distortions.typ')).toEqual([38, 4]);
  });

  it('addresses effect settings by slider: four per algorithm, then mix', () => {
    expect(ccForParam(base(), 'modulations.chorus.depth')).toEqual([39, 127]);
    expect(ccForParam(base(), 'modulations.chorus.speed')).toEqual([40, 64]);
    expect(ccForParam(base(), 'modulations.chorus.feedback')).toEqual([41, 0]);
    expect(ccForParam(base(), 'modulations.chorus.width')).toEqual([42, 0]);
    expect(ccForParam(base(), 'modulations.mix')).toEqual([43, 64]);
    expect(ccForParam(base(), 'delays.stereo.left_time')).toEqual([45, 64]);
    expect(ccForParam(base(), 'delays.stereo.damping')).toEqual([48, 0]);
    expect(ccForParam(base(), 'delays.mix')).toEqual([49, 0]);
    expect(ccForParam(base(), 'reverbs.granular.detune')).toEqual([51, 0]);
    expect(ccForParam(base(), 'reverbs.granular.grains')).toEqual([54, 127]);
    expect(ccForParam(base(), 'reverbs.mix')).toEqual([55, 127]);
  });

  it('centres the feedback of the flangers, which can be negative', () => {
    const b = base();
    (b.modulations as unknown as Record<string, unknown>)['typ'] = 'Flanger';
    expect(ccForParam(b, 'modulations.flanger.feedback')).toEqual([41, 0]);
  });

  it('addresses the distortion settings, kept beside its algorithm', () => {
    expect(ccForParam(base(), 'distortions.decimator_bitcrush')).toEqual([33, 0]);
    expect(ccForParam(base(), 'distortions.decimator_frequency')).toEqual([34, 32]);
    expect(ccForParam(base(), 'distortions.gain')).toEqual([35, 64]);
    expect(ccForParam(base(), 'distortions.level')).toEqual([36, 127]);
    expect(ccForParam(base(), 'distortions.mix')).toEqual([37, 127]);
  });

  it('has nothing to send for the settings of an algorithm that is not the active one', () => {
    expect(ccForParam(base(), 'modulations.pitch_shifter.feedback')).toBeNull();
    expect(ccForParam(base(), 'reverbs.shimmer.size')).toBeNull();
  });

  it('has nothing to send for what the CC list does not cover or the preset does not hold', () => {
    expect(ccForParam(base(), 'delays.bpm_sync')).toBeNull();
    expect(ccForParam(base(), 'vco_1_tune')).toBeNull();
    expect(ccForParam(base(), 'seq.typ')).toBeNull();
    expect(ccForParam(base(), 'no_such_param')).toBeNull();
    expect(ccForParam(base({ play_mode: 'Quartet' }), 'play_mode')).toBeNull();
    expect(ccForParam({} as PresetBase, 'lpf_cut')).toBeNull();
  });

  it('never leaves the 7-bit range', () => {
    expect(ccForParam(base({ lpf_cut: 1.4 }), 'lpf_cut')).toEqual([75, 127]);
    expect(ccForParam(base({ lpf_cut: -0.2 }), 'lpf_cut')).toEqual([75, 0]);
  });
});

describe('paramChoices', () => {
  it('lists the values of a choice in the order the machine steps through them', () => {
    expect(paramChoices('lfo_1_vco_target')).toEqual(['Vco12', 'Vco1', 'Vco2']);
    expect(paramChoices('lpf_track')).toEqual(['Off', 'Mid', 'High']);
    expect(paramChoices('vco_sync')).toEqual([false, true]);
  });

  it('lists the algorithms of an effect page', () => {
    expect(paramChoices('delays.typ')).toEqual(['Stereo', 'PingPong', 'BBDDelay', 'BBDPlayground', 'RandomRepeater']);
    expect(paramChoices('reverbs.typ')?.[0]).toBe('Small');
  });

  it('has no list for a setting that is not a choice', () => {
    expect(paramChoices('lpf_cut')).toBeNull();
    expect(paramChoices('delays.mix')).toBeNull();
  });
});

describe('effectSliderPaths', () => {
  it('gives what sliders 1 to 5 set on a page: four settings of the active algorithm, then the mix', () => {
    expect(effectSliderPaths(base(), 'modulations')).toEqual([
      'modulations.chorus.depth', 'modulations.chorus.speed', 'modulations.chorus.feedback',
      'modulations.chorus.width', 'modulations.mix',
    ]);
    expect(effectSliderPaths(base(), 'reverbs')).toEqual([
      'reverbs.granular.detune', 'reverbs.granular.grain_size', 'reverbs.granular.feedback',
      'reverbs.granular.grains', 'reverbs.mix',
    ]);
  });

  it('gives the distortion settings, kept beside its algorithm', () => {
    expect(effectSliderPaths(base(), 'distortions')).toEqual([
      'distortions.decimator_bitcrush', 'distortions.decimator_frequency', 'distortions.gain',
      'distortions.level', 'distortions.mix',
    ]);
  });

  it('leaves empty a slider whose setting the preset does not hold', () => {
    const b = base();
    (b.delays as unknown as Record<string, unknown>)['typ'] = 'BBDPlayground'; // no settings block in this preset
    expect(effectSliderPaths(b, 'delays')).toEqual([null, null, null, null, 'delays.mix']);
    expect(effectSliderPaths({} as PresetBase, 'delays')).toEqual([null, null, null, null, null]);
  });
});
