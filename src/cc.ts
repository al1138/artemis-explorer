import { fxAlgorithmKey } from './fx';
import { paramRange } from './params';
import type { PresetBase } from './types';

/**
 * Which MIDI CC carries an edit to the Artemis, from the "MIDI CC list" of
 * the 1.2.0 manual. The machine applies a CC to the sound being played, as if
 * the panel control had been moved; nothing is written to its memory.
 *
 * The list says every value, numeric or enumerated, is spread over 0-127.
 * The mapping below was checked on a 1.2.0 machine: CCs sent, then the active
 * preset exported and compared (algorithms, slider order, switches, ranges).
 * It does not cover the sequencer steps, the modulation matrix reached
 * through CC 31, or delays' BPM sync.
 */

const clamp7 = (n: number) => Math.max(0, Math.min(127, Math.round(n)));

/** 0..1 settings (or -1..1, see paramRange) with a CC of their own. */
const CONTINUOUS: Record<string, number> = {
  lpf_ffm: 4, vco_glide: 5, lpf_cut_eg_amount: 6, vco_mix: 8, vca_eg_d: 9, spread: 10, vca_eg_s: 11,
  eg_a: 12, eg_d: 13, eg_s: 14, eg_r: 15, hpf_cut: 16, hpf_reson: 17,
  lfo_1_vco_amount: 19, lfo_1_vcf_amount: 20, lfo_2_morph_amount: 21, lfo_2_vco_1_pw_amount: 22,
  lfo_1_rate: 23, lfo_1_fade: 25, lfo_2_rate: 26, lfo_2_xmod: 28,
  vco_morph: 70, lpf_reson: 71, vca_eg_r: 72, vca_eg_a: 73, lpf_cut: 75, vco_sub_noise: 76,
  vco_2_tune: 78, vco_detune: 79, vco_fm: 84, vco_pw: 85,
  amp_velocity: 95, instability_depth: 96,
};

/** The preset level is a gain; its CC runs from -13 to +13 dB (measured: 0 gives 0.2239, 127 gives 4.4668). */
const LEVEL_CC = 94;
const LEVEL_DB = 13;

function levelValue(gain: unknown): number | null {
  if (typeof gain !== 'number' || !Number.isFinite(gain)) return null;
  const db = gain > 0 ? 20 * Math.log10(gain) : -Infinity;
  return clamp7(((db + LEVEL_DB) / (2 * LEVEL_DB)) * 127);
}

const BPM_CC = 92;
const BPM_RANGE: [number, number] = [30, 300];

const WAVES = ['Sine', 'Triangle', 'Saw', 'Ramp', 'Square', 'Random', 'EnvPlus', 'EnvMinus'];

/** Choices, in the order the CC list gives them; the stored value is on the right of each name there. */
const CHOICES: Record<string, { cc: number; values: Array<string | boolean> }> = {
  lpf_ffm_noise_source: { cc: 3, values: [false, true] },                 // VCO 2 / NOISE
  lfo_1_vco_target: { cc: 18, values: ['Vco12', 'Vco1', 'Vco2'] },
  lfo_1_wave: { cc: 24, values: WAVES },
  lfo_2_wave: { cc: 27, values: WAVES },
  lfo_2_sync_mode: { cc: 29, values: ['Free', 'Key', 'Bpm', 'BpmKey'] },
  play_mode: { cc: 30, values: ['Poly', '_3x2', '_2x3', 'Unison', 'Mono'] }, // POLY / TRI / DUO / UNISON / MONO
  glide: { cc: 65, values: ['On', 'Auto'] },
  legato: { cc: 68, values: ['Off', 'On'] },
  vco_fm_eg: { cc: 80, values: [false, true] },                           // MANUAL / EG
  vco_sync: { cc: 81, values: [false, true] },
  lpf_track: { cc: 82, values: ['Off', 'Mid', 'High'] },
  lpf_poles: { cc: 83, values: [false, true] },                           // 24DB / 12DB
  drive_mode: { cc: 93, values: ['NoOsc', 'Off', 'Low', 'Mid', 'High'] },
};

const CHORUS_LIKE = ['depth', 'speed', 'feedback', 'width'];
const PHASER_LIKE = ['mod_depth', 'mod_frequency', 'feedback', 'phase_shift'];
const ROOM = ['pre_delay', 'size', 'feedback', 'damping'];

/**
 * An effect page: the CC of its algorithm, the algorithms in the order of the
 * CC list, the CC of its first slider (the fifth slider is always the mix),
 * and what sliders 1 to 4 set, per algorithm, in the order of the manual.
 */
interface EffectPageCcs {
  typeCc: number;
  types: string[];
  firstSliderCc: number;
  sliders: Record<string, string[]> | string[];
}

const EFFECTS: Record<string, EffectPageCcs> = {
  distortions: {
    typeCc: 38,
    types: ['Exponential', 'Parabolic', 'SineClip', 'SCurve', 'SoftClip', 'HardClip', 'TriangleClip', 'TriangleFoldback',
      'SingleFoldback', 'MultiFoldback', 'SineBend', 'SineFoldback', 'SineShred', 'BinaryShred', 'SymmetricWrap'],
    firstSliderCc: 33,
    sliders: ['decimator_bitcrush', 'decimator_frequency', 'gain', 'level'], // the same for every algorithm
  },
  modulations: {
    typeCc: 44,
    types: ['Chorus', 'Ensemble', 'TapeChorus', 'BBDChorus', 'Flanger', 'BBDFlanger', 'ThroughZeroFlanger',
      'Phaser', 'BarberPolePhaser', 'DoubleNotch', 'PitchShifter', 'BBDResonator'],
    firstSliderCc: 39,
    sliders: {
      chorus: CHORUS_LIKE, ensemble: CHORUS_LIKE, tape_chorus: CHORUS_LIKE, bbd_chorus: CHORUS_LIKE,
      flanger: CHORUS_LIKE, bbd_flanger: CHORUS_LIKE, through_zero_flanger: CHORUS_LIKE,
      phaser: PHASER_LIKE, barber_pole_phaser: PHASER_LIKE,
      double_notch: ['depth', 'speed', 'notch', 'width'],
      pitch_shifter: ['pitch_left', 'pitch_right', 'feedback', 'damping'],
      bbd_resonator: ['time', 'offset', 'feedback', 'spread'],
    },
  },
  delays: {
    typeCc: 50,
    types: ['Stereo', 'PingPong', 'BBDDelay', 'BBDPlayground', 'RandomRepeater'],
    firstSliderCc: 45,
    sliders: {
      stereo: ['left_time', 'right_time', 'feedback', 'damping'],
      ping_pong: ['time', 'pan', 'feedback', 'damping'],
      bbd: ['time', 'feedback', 'mod_frequency', 'mod_depth'],
      bbd_playground: ['time', 'offset', 'feedback', 'spread'],
      random_repeater: ['length', 'repeats', 'probability', 'envelope'],
    },
  },
  reverbs: {
    typeCc: 56,
    types: ['Small', 'Large', 'Huge', 'Granular', 'Shimmer'],
    firstSliderCc: 51,
    sliders: {
      small: ROOM, large: ROOM,
      huge: ['size', 'feedback', 'speed', 'mod_depth'],
      granular: ['detune', 'grain_size', 'feedback', 'grains'],
      shimmer: ['pitch', 'size', 'decay', 'damping'],
    },
  },
};

const MIX_SLIDER = 4;

function scaled(value: unknown, [lo, hi]: [number, number]): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? clamp7(((value - lo) / (hi - lo)) * 127) : null;
}

/** The middle of the choice's share of the range: read the same whether the machine truncates or rounds. */
function choice(value: unknown, values: Array<string | boolean>): number | null {
  const at = values.indexOf(value as string | boolean);
  return at < 0 ? null : Math.floor(((at + 0.5) * 128) / values.length);
}

const pair = (cc: number, value: number | null): [number, number] | null => (value === null ? null : [cc, value]);

function effectCc(base: Record<string, unknown>, keys: string[]): [number, number] | null {
  const [pageName, second, third] = keys;
  const page = EFFECTS[pageName!];
  const block = base[pageName!];
  if (!page || typeof block !== 'object' || block === null) return null;
  const fx = block as Record<string, unknown>;
  const path = keys.join('.');

  if (keys.length === 2 && second === 'typ') return pair(page.typeCc, choice(fx['typ'], page.types));
  if (keys.length === 2 && second === 'mix') return pair(page.firstSliderCc + MIX_SLIDER, scaled(fx['mix'], paramRange(path)));

  if (Array.isArray(page.sliders)) { // settings beside the algorithm
    const slider = keys.length === 2 ? page.sliders.indexOf(second!) : -1;
    return slider < 0 ? null : pair(page.firstSliderCc + slider, scaled(fx[second!], paramRange(path)));
  }
  // Settings inside the block of an algorithm: only the active one is on the sliders.
  if (keys.length !== 3 || typeof fx['typ'] !== 'string' || fxAlgorithmKey(fx['typ'], fx) !== second) return null;
  const slider = page.sliders[second!]?.indexOf(third!) ?? -1;
  const settings = fx[second!] as Record<string, unknown>;
  return slider < 0 ? null : pair(page.firstSliderCc + slider, scaled(settings[third!], paramRange(path)));
}

/**
 * The CC to send so the Artemis takes the value `base` now holds at `path`
 * (a key of `base`, or a dotted path for effect settings): `[cc, value]`, or
 * null when no CC carries that setting.
 */
export function ccForParam(base: PresetBase, path: string): [number, number] | null {
  const b = base as Record<string, unknown>;
  const keys = path.split('.');
  if (keys.length > 1) return effectCc(b, keys);
  if (path in CHOICES) return pair(CHOICES[path]!.cc, choice(b[path], CHOICES[path]!.values));
  if (path === 'level') return pair(LEVEL_CC, levelValue(b[path]));
  if (path === 'bpm') return pair(BPM_CC, scaled(b[path], BPM_RANGE));
  if (path in CONTINUOUS) return pair(CONTINUOUS[path]!, scaled(b[path], paramRange(path)));
  return null;
}

/** The effect pages, each with five sliders on the panel. */
export type EffectPage = 'distortions' | 'modulations' | 'delays' | 'reverbs';

/**
 * The values of a choice, in the order the machine steps through them (the
 * order of the CC list): a switch, a named choice, or an effect algorithm
 * (`delays.typ`). Null for a setting that is not a choice.
 */
export function paramChoices(path: string): Array<string | boolean> | null {
  if (path in CHOICES) return CHOICES[path]!.values;
  const [pageName, second, ...rest] = path.split('.');
  const page = EFFECTS[pageName!];
  return page && second === 'typ' && rest.length === 0 ? page.types : null;
}

/**
 * What sliders 1 to 5 of an effect page set: the four settings of the active
 * algorithm (paths into `base`), then the mix. A slider whose setting the
 * preset does not hold is null.
 */
export function effectSliderPaths(base: PresetBase, pageName: EffectPage): Array<string | null> {
  const page = EFFECTS[pageName]!;
  const block = (base as Record<string, unknown>)[pageName];
  if (typeof block !== 'object' || block === null) return [null, null, null, null, null];
  const fx = block as Record<string, unknown>;
  const mix = 'mix' in fx ? `${pageName}.mix` : null;

  if (Array.isArray(page.sliders)) {
    return [...page.sliders.map(k => (k in fx ? `${pageName}.${k}` : null)), mix];
  }
  const key = typeof fx['typ'] === 'string' ? fxAlgorithmKey(fx['typ'], fx) : null;
  const leaves = key ? page.sliders[key] ?? [] : [];
  const settings = key ? fx[key] as Record<string, unknown> : {};
  const sliders = [0, 1, 2, 3].map(i => {
    const leaf = leaves[i];
    return leaf !== undefined && leaf in settings ? `${pageName}.${key}.${leaf}` : null;
  });
  return [...sliders, mix];
}
