import type { PresetBase } from './types';

export type ParamKind = 'boolean' | 'enum' | 'number';

/** Switches the machine stores as JSON booleans. */
const BOOLEAN_PARAMS = new Set([
  'vco_sync', 'vco_fm_eg', 'lpf_poles', 'lpf_ffm_noise_source',
]);

/** Parameters the machine stores as a named choice ("Off", "Mid", "Sine"...). */
const ENUM_PARAMS = new Set([
  'play_mode', 'legato', 'glide', 'lpf_track', 'drive_mode',
  'lfo_1_wave', 'lfo_1_vco_target', 'lfo_2_wave', 'lfo_2_sync_mode',
]);

/**
 * Rates that firmware 1.2.0 stores twice: under the legacy key and under a
 * `_v2` twin. The two must agree or the edit is lost on the machine.
 */
const TWINNED_PARAMS = new Set(['lfo_1_rate', 'lfo_2_rate']);

/** Settings stored from -1 to 1, whichever effect they belong to. */
const BIPOLAR_PARAMS = new Set([
  'vco_sub_noise', 'vco_2_tune', 'damping', 'offset', 'pitch', 'pitch_left', 'pitch_right',
  'grains',
]);

/** Settings that are bipolar in some algorithms only (checked on the machine with CCs, and in its exports). */
const BIPOLAR_PATHS = new Set([
  'modulations.flanger.feedback', 'modulations.bbd_flanger.feedback', 'modulations.through_zero_flanger.feedback',
  'modulations.barber_pole_phaser.mod_frequency',
]);

function leafOf(path: string): string {
  return path.slice(path.lastIndexOf('.') + 1);
}

/**
 * How a parameter is stored. A value of the wrong JSON type makes the machine
 * reject the preset.
 *
 * `path` is a key of `base`, or a dotted path into it for effect settings
 * (`delays.bbd.time`). Effect settings take the type of their `current` value.
 */
export function paramKind(path: string, current?: unknown): ParamKind {
  if (path.includes('.')) {
    if (typeof current === 'boolean') return 'boolean';
    if (typeof current === 'string') return 'enum';
    return 'number';
  }
  if (BOOLEAN_PARAMS.has(path)) return 'boolean';
  if (ENUM_PARAMS.has(path)) return 'enum';
  return 'number';
}

/** Lowest and highest value the machine stores for a numeric parameter, as seen in its exports. */
export function paramRange(path: string): [number, number] {
  if (path.startsWith('mod:')) return [-1, 1]; // the amount of a modulation source (see modmatrix.ts)
  if (path === 'bpm') return [30, 300];
  const leaf = leafOf(path);
  if (BIPOLAR_PARAMS.has(leaf)) return [-1, 1];
  if (BIPOLAR_PATHS.has(path)) return [-1, 1];
  if (path === 'level') return [0, 2];
  return [0, 1];
}

/**
 * Write a value coming from a form control into `base`, with the JSON type
 * the machine expects. A dotted path that does not exist in the preset is
 * ignored, so an edit can never add a key the machine does not know.
 */
export function applyParamEdit(base: PresetBase, path: string, raw: string): void {
  const keys = path.split('.');
  const key = keys.pop()!;
  let target = base as Record<string, unknown>;
  for (const k of keys) {
    const next = target[k];
    if (typeof next !== 'object' || next === null) return;
    target = next as Record<string, unknown>;
  }
  if (keys.length > 0 && !(key in target)) return;

  const kind = paramKind(path, target[key]);
  if (kind === 'boolean') { target[key] = raw === 'true'; return; }
  if (kind === 'enum') { target[key] = raw; return; }

  const n = parseFloat(raw);
  if (Number.isNaN(n)) return;
  target[key] = n;
  const twinKey = `${key}_v2`;
  if (TWINNED_PARAMS.has(path) || twinKey in target) target[twinKey] = n;
}
