import { describe, it, expect } from 'vitest';
import {
  panelControls, controlPosition, valueAtPosition, dragPosition, nextChoice, formatValue, renderPanel,
} from '../panel';
import type { PanelState } from '../panel';
import type { PresetBase } from '../types';

function base(over: Record<string, unknown> = {}): PresetBase {
  return {
    lpf_cut: 0.5, lpf_reson: 0.25, vco_sub_noise: -1, vco_2_tune: 0, level: 1, spread: 0.5, vco_morph: 0.3,
    vco_sync: true, vco_fm_eg: false, lpf_poles: false, lpf_track: 'Mid', lpf_ffm_noise_source: false,
    lfo_1_wave: 'Sine', lfo_2_wave: 'Square', lfo_1_vco_target: 'Vco2', lfo_2_sync_mode: 'Free',
    eg_a: 0.1, eg_d: 0.2, eg_s: 0.3, eg_r: 0.4, vca_eg_a: 0, vca_eg_d: 0.5, vca_eg_s: 1, vca_eg_r: 0.6,
    distortions: { typ: 'Exponential', gain: 0.5, level: 1, decimator_frequency: 0.25, decimator_bitcrush: 0, mix: 1 },
    modulations: { typ: 'Chorus', mix: 0.5, chorus: { depth: 1, feedback: 0, speed: 0.5, width: 0 } },
    delays: {
      typ: 'Stereo', mix: 0,
      stereo: { left_time: 0.5, right_time: 1, feedback: 0.25, damping: -1 },
      random_repeater: { length: 0.1, envelope: 0.2, repeats: 0.3, probability: 0.4 },
    },
    reverbs: { typ: 'Small', mix: 1, small: { pre_delay: 0, size: 0.5, feedback: 0.5, damping: 0 } },
    ...over,
  } as unknown as PresetBase;
}

const STATE: PanelState = { envelope: 'filter', fxPage: 'distortions' };
const pathsOf = (b: PresetBase, s: PanelState) => panelControls(b, s).map(c => c.path).filter(Boolean);

describe('controlPosition', () => {
  it('places a value along its control, from the lowest to the highest the machine stores', () => {
    expect(controlPosition('lpf_cut', 0.25)).toBe(0.25);
    expect(controlPosition('vco_2_tune', 0)).toBe(0.5);   // bipolar: centred
    expect(controlPosition('level', 1)).toBe(0.5);        // 0..2
  });

  it('keeps out-of-range and missing values on the control', () => {
    expect(controlPosition('lpf_cut', 1.4)).toBe(1);
    expect(controlPosition('lpf_cut', -1)).toBe(0);
    expect(controlPosition('lpf_cut', undefined)).toBe(0);
  });
});

describe('valueAtPosition', () => {
  it('gives the stored value for a position, to three decimals', () => {
    expect(valueAtPosition('vco_2_tune', 0.75)).toBe(0.5);
    expect(valueAtPosition('level', 1)).toBe(2);
    expect(valueAtPosition('lpf_cut', 1 / 3)).toBe(0.333);
  });

  it('never leaves the range', () => {
    expect(valueAtPosition('lpf_cut', 1.2)).toBe(1);
    expect(valueAtPosition('vco_2_tune', -0.5)).toBe(-1);
  });
});

describe('dragPosition', () => {
  it('moves a control up as the pointer goes up: 200 pixels for the whole range', () => {
    expect(dragPosition(0.5, -100, false)).toBe(1);
    expect(dragPosition(0.5, 50, false)).toBe(0.25);
  });

  it('moves five times slower when fine', () => {
    expect(dragPosition(0.5, -100, true)).toBeCloseTo(0.6);
  });

  it('stops at the ends', () => {
    expect(dragPosition(0.9, -100, false)).toBe(1);
    expect(dragPosition(0.1, 100, false)).toBe(0);
  });
});

describe('nextChoice', () => {
  it('steps through a choice in the machine order, wrapping round', () => {
    expect(nextChoice(base(), 'lfo_1_vco_target', 1)).toBe('Vco12');
    expect(nextChoice(base({ lfo_1_vco_target: 'Vco12' }), 'lfo_1_vco_target', -1)).toBe('Vco2');
    expect(nextChoice(base(), 'lpf_track', 1)).toBe('High');
  });

  it('flips a switch', () => {
    expect(nextChoice(base(), 'vco_sync', 1)).toBe(false);
    expect(nextChoice(base(), 'lpf_poles', 1)).toBe(true);
  });

  it('starts from the first value when the stored one is unknown', () => {
    expect(nextChoice(base({ lpf_track: 'Quartet' }), 'lpf_track', 1)).toBe('Off');
  });

  it('skips the algorithms whose settings the preset does not hold', () => {
    expect(nextChoice(base(), 'delays.typ', 1)).toBe('RandomRepeater');
    expect(nextChoice(base(), 'delays.typ', -1)).toBe('RandomRepeater');
    expect(nextChoice(base(), 'distortions.typ', 1)).toBe('Parabolic'); // settings kept beside the algorithm
  });

  it('has no next value for a setting that is not a choice', () => {
    expect(nextChoice(base(), 'lpf_cut', 1)).toBeNull();
    expect(nextChoice({} as PresetBase, 'delays.typ', 1)).toBeNull();
  });
});

describe('formatValue', () => {
  it('shows amounts as percentages, signed when the setting is bipolar', () => {
    expect(formatValue('lpf_cut', 0.5)).toBe('50%');
    expect(formatValue('vco_2_tune', -0.25)).toBe('-25%');
    expect(formatValue('vco_2_tune', 0.25)).toBe('+25%');
  });

  it('shows the preset level in decibels', () => {
    expect(formatValue('level', 1)).toBe('0.0 dB');
    expect(formatValue('level', 2)).toBe('+6.0 dB');
  });

  it('shows choices by their panel names', () => {
    expect(formatValue('lfo_1_vco_target', 'Vco12')).toBe('VCO 1+2');
    expect(formatValue('vco_sync', true)).toBe('ON');
    expect(formatValue('delays.typ', 'BBDDelay')).toBe('BBD Delay');
    expect(formatValue('lfo_1_wave', 'EnvPlus')).toBe('ENV+');
  });
});

describe('panelControls', () => {
  it('puts every base setting of the front panel on a control', () => {
    const paths = pathsOf(base(), STATE);
    for (const p of ['lfo_1_rate', 'lfo_2_xmod', 'vco_morph', 'vco_mix', 'vco_sub_noise', 'vco_2_tune', 'vco_detune',
      'vco_glide', 'vco_pw', 'vco_fm', 'vco_sync', 'vco_fm_eg', 'lpf_cut', 'lpf_reson', 'lpf_poles', 'lpf_track',
      'lpf_cut_eg_amount', 'lpf_ffm', 'lpf_ffm_noise_source', 'hpf_cut', 'hpf_reson', 'level', 'spread',
      'lfo_1_wave', 'lfo_2_wave', 'lfo_1_vco_target', 'lfo_2_sync_mode']) {
      expect(paths).toContain(p);
    }
  });

  it('shows on the envelope sliders the envelope chosen with VCA', () => {
    expect(pathsOf(base(), STATE)).toEqual(expect.arrayContaining(['eg_a', 'eg_d', 'eg_s', 'eg_r']));
    const vca = pathsOf(base(), { ...STATE, envelope: 'vca' });
    expect(vca).toEqual(expect.arrayContaining(['vca_eg_a', 'vca_eg_d', 'vca_eg_s', 'vca_eg_r']));
    expect(vca).not.toContain('eg_a');
  });

  it('shows on sliders 1 to 5 the effect page chosen, labelled by what they set', () => {
    const faders = panelControls(base(), { ...STATE, fxPage: 'delays' }).filter(c => c.group === 'fx' && c.kind === 'fader');
    expect(faders.map(c => c.path)).toEqual([
      'delays.stereo.left_time', 'delays.stereo.right_time', 'delays.stereo.feedback', 'delays.stereo.damping', 'delays.mix',
    ]);
    expect(faders.map(c => c.label)).toEqual(['TIME L', 'TIME R', 'FDBK', 'DAMP', 'MIX']);
  });

  it('has buttons for the panel itself: envelope, effect pages, algorithm', () => {
    const actions = panelControls(base(), STATE).map(c => c.action).filter(Boolean);
    expect(actions).toEqual(expect.arrayContaining([
      'envelope', 'page:distortions', 'page:modulations', 'page:delays', 'page:reverbs', 'algorithm',
    ]));
  });
});

describe('renderPanel', () => {
  const opts = { slot: 'A01', name: 'Moonlit <Pad>', editable: true };

  it('draws an SVG with one control per setting, each telling its position', () => {
    const svg = renderPanel(base(), STATE, opts);
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toMatch(/data-path="lpf_cut"[^>]*aria-valuenow="50"/);
    expect(svg).toMatch(/data-path="vco_2_tune"[^>]*aria-valuenow="50"/);
  });

  it('escapes the preset name', () => {
    expect(renderPanel(base(), STATE, opts)).toContain('Moonlit &lt;Pad&gt;');
  });

  it('lights the switches that are on, the chosen page and VCA when it is shown', () => {
    const svg = renderPanel(base(), { envelope: 'vca', fxPage: 'reverbs' }, opts);
    expect(svg).toMatch(/class="pn-ctl pn-button lit"[^>]*data-path="vco_sync"/);
    expect(svg).toMatch(/class="pn-ctl pn-button"[^>]*data-path="vco_fm_eg"/);
    expect(svg).toMatch(/class="pn-ctl pn-button lit"[^>]*data-action="page:reverbs"/);
    expect(svg).toMatch(/class="pn-ctl pn-button lit"[^>]*data-action="envelope"/);
  });

  it('does not repeat the slot on the screen for a preset without a name of its own', () => {
    const svg = renderPanel(base(), STATE, { ...opts, name: 'A01' });
    expect(svg.match(/>A01</g)).toHaveLength(1);
  });

  it('shows the algorithm of the chosen page on the screen', () => {
    expect(renderPanel(base(), { ...STATE, fxPage: 'delays' }, opts)).toContain('Stereo');
  });

  it('lets only the panel buttons take focus when not editing', () => {
    const svg = renderPanel(base(), STATE, { ...opts, editable: false });
    expect(svg).not.toMatch(/data-path="lpf_cut"[^>]*tabindex/);
    expect(svg).toMatch(/data-action="envelope"[^>]*tabindex="0"/);
  });

  it('draws a slider with nothing to set without making it a control', () => {
    const b = base();
    (b.delays as unknown as Record<string, unknown>)['typ'] = 'BBDPlayground';
    const svg = renderPanel(b, { ...STATE, fxPage: 'delays' }, opts);
    expect(svg).toContain('data-path="delays.mix"');
    expect(svg).not.toContain('data-path="delays.stereo');
  });
});
