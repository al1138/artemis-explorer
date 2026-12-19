import { describe, it, expect } from 'vitest';
import {
  panelControls, controlPosition, valueAtPosition, dragPosition, nextChoice, formatValue, renderPanel,
  lfoRings, keepsModSource, defaultValue,
} from '../panel';
import type { PanelState } from '../panel';
import type { ArtemisPreset, PresetBase } from '../types';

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

function preset(b: PresetBase = base(), mods: Record<string, unknown> = {}): ArtemisPreset {
  return { name: null, base: b, ...mods } as ArtemisPreset;
}

const STATE: PanelState = { modSource: null };
const pathsOf = (b: PresetBase, s: PanelState) => panelControls(preset(b), s).map(c => c.path).filter(Boolean);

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

  it('gives a whole BPM', () => {
    expect(valueAtPosition('bpm', 0.5)).toBe(165);
    expect(valueAtPosition('bpm', 0.3337)).toBe(120);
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
    expect(nextChoice(base({ delays: { typ: 'Stereo', mix: 0, bpm_sync: false } }), 'delays.bpm_sync', 1)).toBe(true);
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

  it('shows the BPM as a whole number', () => {
    expect(formatValue('bpm', 119.815)).toBe('120');
  });

  it('shows a modulation amount from -100 to +100', () => {
    expect(formatValue('mod:lfo_1:lpf_cut', 0.437)).toBe('+44');
    expect(formatValue('mod:lfo_1:lpf_cut', -0.5)).toBe('-50');
    expect(formatValue('mod:lfo_1:lpf_cut', 0)).toBe('0');
  });

  it('shows choices by their panel names', () => {
    expect(formatValue('lfo_1_vco_target', 'Vco12')).toBe('VCO 1+2');
    expect(formatValue('vco_sync', true)).toBe('ON');
    expect(formatValue('delays.typ', 'BBDDelay')).toBe('BBD Delay');
    expect(formatValue('lfo_1_wave', 'EnvPlus')).toBe('ENV+');
    expect(formatValue('play_mode', '_3x2')).toBe('TRI');
    expect(formatValue('drive_mode', 'NoOsc')).toBe('NO OSC');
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

  it('shows both envelopes side by side: the filter one, then the VCA one', () => {
    const env = panelControls(preset(), STATE).filter(c => c.group === 'env');
    expect(env.map(c => c.path)).toEqual(['eg_a', 'eg_d', 'eg_s', 'eg_r', 'vca_eg_a', 'vca_eg_d', 'vca_eg_s', 'vca_eg_r']);
    expect(env.map(c => c.label)).toEqual(['A', 'D', 'S', 'R', 'A', 'D', 'S', 'R']);
    expect(new Set(env.map(c => c.x)).size).toBe(8);
  });

  it('lets an LFO ring and a source set each envelope on its own', () => {
    const svg = renderPanel(preset(base(), { lfo_1: { vca_eg_r: 0.5 } }), STATE, { slot: 'A01', name: 'A01' });
    expect(svg).toMatch(/data-path="vca_eg_r"[\s\S]*?pn-ring-lfo_1/);
    const mod = pathsOf(base(), { ...STATE, modSource: 'velocity' });
    expect(mod).toEqual(expect.arrayContaining(['mod:velocity:eg_a', 'mod:velocity:vca_eg_a']));
  });

  it('gives each effect its own five knobs, all shown at once, labelled by what they set', () => {
    const knobs = panelControls(preset(), STATE).filter(c => c.group === 'fx' && c.kind === 'knob');
    expect(knobs).toHaveLength(20);
    const delay = knobs.filter(c => c.path?.startsWith('delays.'));
    expect(delay.map(c => c.path)).toEqual([
      'delays.stereo.left_time', 'delays.stereo.right_time', 'delays.stereo.feedback', 'delays.stereo.damping', 'delays.mix',
    ]);
    expect(delay.map(c => c.label)).toEqual(['TIME L', 'TIME R', 'FDBK', 'DAMP', 'MIX']);
    expect(knobs.filter(c => c.path?.startsWith('reverbs.')).map(c => c.label)).toEqual(['PRE', 'SIZE', 'FDBK', 'DAMP', 'MIX']);
    expect(panelControls(preset(), STATE).some(c => c.group === 'fx' && c.kind === 'fader')).toBe(false);
  });

  it('has buttons for the panel itself: the algorithm of each effect, the modulation sources', () => {
    const actions = panelControls(preset(), STATE).map(c => c.action).filter(Boolean);
    expect(actions).not.toContain('envelope');
    expect(actions.some(a => a!.startsWith('page:'))).toBe(false);
    expect(actions).toEqual(expect.arrayContaining([
      'algorithm:distortions', 'algorithm:modulations', 'algorithm:delays', 'algorithm:reverbs',
      'mod:lfo_1', 'mod:lfo_2', 'mod:vca_eg', 'mod:eg', 'mod:velocity', 'mod:mod_wheel', 'mod:aftertouch',
      'mod:key_track', 'mod:cc_74',
    ]));
  });

  it('puts the menu settings on the MENU sub-panel: choices stepped, amounts dragged', () => {
    const cells = panelControls(preset(base({ delays: { typ: 'Stereo', mix: 0, bpm_sync: false } })), STATE)
      .filter(c => c.kind === 'cell');
    expect(cells.map(c => c.path)).toEqual(expect.arrayContaining([
      'play_mode', 'legato', 'glide', 'drive_mode', 'level', 'bpm', 'instability_depth', 'amp_velocity', 'delays.bpm_sync',
    ]));
    expect(cells.find(c => c.label === 'VCO1 TUNE')?.readOnly).toBe(true); // the type the machine expects is not established
  });

  it('turns the knobs and sliders into the amounts of the source chosen in MOD MATRIX', () => {
    const mod: PanelState = { ...STATE, modSource: 'lfo_1' };
    const controls = panelControls(preset(), mod);
    const byLabel = (label: string, group: string) => controls.find(c => c.label === label && c.group === group);
    expect(byLabel('CUT', 'vcf')?.path).toBe('mod:lfo_1:lpf_cut');
    expect(byLabel('A', 'env')?.path).toBe('mod:lfo_1:eg_a');
    expect(controls.filter(c => c.path?.includes('delays_generic')).map(c => c.path)).toEqual([1, 2, 3, 4, 5]
      .map(n => `mod:lfo_1:delays_generic.param_${n}`));
    expect(controls.filter(c => c.group === 'fx' && c.path?.startsWith('mod:'))).toHaveLength(20);
  });

  it('leaves inert, in the modulation view, what no source reaches', () => {
    const controls = panelControls(preset(), { ...STATE, modSource: 'velocity' });
    expect(controls.find(c => c.path === 'vco_sync')?.inert).toBe(true);
    expect(controls.find(c => c.path === 'play_mode')?.inert).toBe(true);
    expect(controls.find(c => c.path === 'level')?.inert).toBe(true);
    expect(controls.find(c => c.path === 'mod:velocity:lpf_cut')?.inert).toBeFalsy();
  });
});

describe('renderPanel', () => {
  const opts = { slot: 'A01', name: 'Moonlit <Pad>' };

  it('draws an SVG with one control per setting, each telling its position', () => {
    const svg = renderPanel(preset(), STATE, opts);
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toMatch(/data-path="lpf_cut"[^>]*aria-valuenow="50"/);
    expect(svg).toMatch(/data-path="vco_2_tune"[^>]*aria-valuenow="50"/);
  });

  it('escapes the preset name', () => {
    expect(renderPanel(preset(), STATE, opts)).toContain('Moonlit &lt;Pad&gt;');
  });

  it('lights the switches that are on', () => {
    const svg = renderPanel(preset(), STATE, opts);
    expect(svg).toMatch(/class="pn-ctl pn-button lit"[^>]*data-path="vco_sync"/);
    expect(svg).toMatch(/class="pn-ctl pn-button"[^>]*data-path="vco_fm_eg"/);
  });

  it('does not repeat the slot on the screen for a preset without a name of its own', () => {
    const svg = renderPanel(preset(), STATE, { ...opts, name: 'A01' });
    expect(svg.match(/>A01</g)).toHaveLength(1);
  });

  it('shows the algorithm of every effect', () => {
    const svg = renderPanel(preset(), STATE, opts);
    for (const typ of ['Exponential', 'Chorus', 'Stereo', 'Small']) {
      expect(svg).toMatch(new RegExp(`data-action="algorithm:[a-z]+"[\\s\\S]*?>${typ}<`));
    }
  });

  it('lets every control take the keyboard focus', () => {
    const svg = renderPanel(preset(), STATE, opts);
    expect(svg).toMatch(/data-path="lpf_cut"[^>]*tabindex="0"/);
    expect(svg).toMatch(/data-action="algorithm:delays"[^>]*tabindex="0"/);
  });

  it('shows the value of each knob and slider on a small screen above it', () => {
    const svg = renderPanel(preset(), STATE, opts);
    expect(svg).toMatch(/data-path="lpf_cut"[\s\S]*?class="pn-lcd-text"[^>]*>50%</);
    expect(svg).toMatch(/data-path="vco_2_tune"[\s\S]*?class="pn-lcd-text"[^>]*>0%</);
  });

  it('says how each control is moved: stepped by a click or dragged', () => {
    const svg = renderPanel(preset(), STATE, opts);
    expect(svg).toMatch(/data-path="lpf_track"[^>]*data-input="step"/);
    expect(svg).toMatch(/data-path="play_mode"[^>]*data-input="step"/);
    expect(svg).toMatch(/data-path="lpf_cut"[^>]*data-input="drag"/);
    expect(svg).toMatch(/data-path="bpm"[^>]*data-input="drag"/);
  });

  it('shows a read-only menu setting without making it a control', () => {
    const svg = renderPanel(preset(base({ vco_1_tune: 0 })), STATE, opts);
    expect(svg).toContain('VCO1 TUNE');
    expect(svg).not.toContain('data-path="vco_1_tune"');
  });

  it('draws the amounts of the chosen source, lights it, and marks the sources that move something', () => {
    const p = preset(base(), { lfo_1: { lpf_cut: 0.5 }, velocity: { lpf_cut: 0 }, cc_74: { hpf_cut: -0.2 } });
    const svg = renderPanel(p, { ...STATE, modSource: 'lfo_1' }, opts);
    expect(svg).toMatch(/<svg class="pn mod mod-lfo_1"/);
    expect(svg).toMatch(/data-path="mod:lfo_1:lpf_cut"[^>]*aria-valuenow="75"/);
    expect(svg).toMatch(/class="pn-ctl pn-button lit"[^>]*data-action="mod:lfo_1"/);
    expect(svg).toMatch(/data-action="mod:cc_74"[^>]*data-routed="true"/);
    expect(svg).not.toMatch(/data-action="mod:velocity"[^>]*data-routed/);
    expect(svg).not.toMatch(/data-path="vco_sync"/); // inert while the matrix is shown
  });

  it('draws a knob with nothing to set without making it a control', () => {
    const b = base();
    (b.delays as unknown as Record<string, unknown>)['typ'] = 'BBDPlayground';
    const svg = renderPanel(preset(b), STATE, opts);
    expect(svg).toContain('data-path="delays.mix"');
    expect(svg).not.toContain('data-path="delays.stereo');
  });
});

describe('lfoRings', () => {
  it('names the LFOs that move a target, LFO 1 first', () => {
    const p = preset(base(), { lfo_1: { lpf_cut: 0.4 }, lfo_2: { lpf_cut: -0.2, vco_pw: 0.5 } });
    expect(lfoRings(p, 'lpf_cut')).toEqual(['lfo_1', 'lfo_2']);
    expect(lfoRings(p, 'vco_pw')).toEqual(['lfo_2']);
  });

  it('is empty when no LFO moves the target, or only by a trace', () => {
    const p = preset(base(), { lfo_1: { lpf_cut: 0.0001 }, eg: { lpf_cut: 1 } });
    expect(lfoRings(p, 'lpf_cut')).toEqual([]);
    expect(lfoRings(p, 'lpf_reson')).toEqual([]);
  });

  it('reads the sliders of an effect page', () => {
    const p = preset(base(), { lfo_2: { delays_generic: { param_1: 0, param_2: 0.3 } } });
    expect(lfoRings(p, 'delays_generic.param_2')).toEqual(['lfo_2']);
  });
});

describe('keepsModSource', () => {
  it('keeps the source for a modulation amount and for the panel buttons', () => {
    expect(keepsModSource({ path: 'mod:lfo_1:lpf_cut' })).toBe(true);
    expect(keepsModSource({ action: 'mod:lfo_2' })).toBe(true);
    expect(keepsModSource({ action: 'algorithm:delays' })).toBe(true);
  });

  it('leaves it for anything else: a dimmed control, the rest of the page', () => {
    expect(keepsModSource({})).toBe(false);
    expect(keepsModSource(null)).toBe(false);
    expect(keepsModSource({ path: 'lpf_cut' })).toBe(false);
  });
});

describe('LFO titles and rings', () => {
  it('makes the LFO 1 and LFO 2 titles pick their LFO in the mod matrix', () => {
    const titles = panelControls(preset(), STATE).filter(c => c.kind === 'title');
    expect(titles.map(c => [c.label, c.action])).toEqual([['LFO 1', 'mod:lfo_1'], ['LFO 2', 'mod:lfo_2']]);
    const svg = renderPanel(preset(), { ...STATE, modSource: 'lfo_2' }, { slot: 'A01', name: 'A01' });
    expect(svg).toMatch(/<g class="pn-ctl pn-title-btn lit"[^>]*data-action="mod:lfo_2"/);
    expect(svg).toMatch(/<g class="pn-ctl pn-title-btn"[^>]*data-action="mod:lfo_1"/);
  });

  it('rings a knob or slider in the colour of each LFO that moves it', () => {
    const p = preset(base(), { lfo_1: { lpf_cut: 0.4, hpf_cut: 0.2 }, lfo_2: { lpf_cut: 0.1 } });
    const svg = renderPanel(p, STATE, { slot: 'A01', name: 'A01' });
    expect(svg.match(/class="pn-ring pn-ring-lfo_1"/g)).toHaveLength(2); // CUT knob, HPF CUT slider
    expect(svg.match(/class="pn-ring pn-ring-lfo_2"/g)).toHaveLength(1);
  });

  it('rings the effect knob an LFO moves, on its own effect', () => {
    const p = preset(base(), { lfo_1: { reverbs_generic: { param_2: 0.5 } } });
    const svg = renderPanel(p, STATE, { slot: 'A01', name: 'A01' });
    expect(svg.match(/pn-ring-lfo_1/g)).toHaveLength(1);
    expect(svg).toMatch(/data-path="reverbs\.small\.size"(?:(?!<\/g>)[\s\S])*pn-ring-lfo_1/);
  });

  it('tags the panel with the LFO whose amounts it shows, for its colour', () => {
    expect(renderPanel(preset(), { ...STATE, modSource: 'lfo_1' }, { slot: 'A01', name: 'A01' })).toMatch(/<svg class="pn mod mod-lfo_1"/);
  });
});

describe('defaultValue', () => {
  it('is 0 for a setting with 0 in the middle of its control', () => {
    expect(defaultValue('vco_2_tune')).toBe(0);
    expect(defaultValue('vco_sub_noise')).toBe(0);
    expect(defaultValue('mod:lfo_1:lpf_cut')).toBe(0);
  });

  it('is 0 dB for the preset level', () => {
    expect(defaultValue('level')).toBe(1);
  });

  it('is none for a setting that starts from its lowest value', () => {
    expect(defaultValue('lpf_cut')).toBeNull();
    expect(defaultValue('bpm')).toBeNull();
  });
});

describe('VCO waveforms', () => {
  const opts = { slot: 'A01', name: 'A01' };
  const marks = (svg: string) => [...svg.matchAll(/<g class="pn-wave( on)?"><title>([^<]+)<\/title>/g)]
    .map(m => `${m[2]}${m[1] ? '*' : ''}`);

  it('draws round WAVE the shapes it blends, as the manual orders them: sawtooth, square, triangle', () => {
    expect(marks(renderPanel(preset(base({ vco_morph: 0 })), STATE, opts))).toEqual(['Sawtooth*', 'Square', 'Triangle']);
  });

  it('lights the shape the knob is nearest', () => {
    expect(marks(renderPanel(preset(base({ vco_morph: 0.45 })), STATE, opts))).toEqual(['Sawtooth', 'Square*', 'Triangle']);
    expect(marks(renderPanel(preset(base({ vco_morph: 0.9 })), STATE, opts))).toEqual(['Sawtooth', 'Square', 'Triangle*']);
  });

  it('keeps the shapes, unlit, while the knob shows a modulation amount', () => {
    expect(marks(renderPanel(preset(), { modSource: 'lfo_1' }, opts))).toEqual(['Sawtooth', 'Square', 'Triangle']);
  });

  it('draws them round WAVE only', () => {
    expect(renderPanel(preset(), STATE, opts).match(/class="pn-wave/g)).toHaveLength(3);
  });
});
