import { MOD_FX_TARGETS, MOD_SOURCES, MOD_TARGETS, emptyModSection } from './schema';
import type { ArtemisPreset, ModSource } from './types';

/**
 * The modulation matrix: for each source (an LFO, an envelope, velocity...),
 * the amount, from -1 to 1, by which it moves each target. A target is a base
 * setting (`lpf_cut`) or one of the five sliders of an effect page
 * (`delays_generic.param_2`). The amounts live beside `base`, one section per
 * source.
 *
 * An amount is addressed in the editor as `mod:<source>:<target>`, so it can
 * travel through the same edit path as a base setting.
 */

const PREFIX = 'mod:';
const FX_SLIDERS = ['param_1', 'param_2', 'param_3', 'param_4', 'param_5'];

export function modPath(source: ModSource, target: string): string {
  return `${PREFIX}${source}:${target}`;
}

export function parseModPath(path: string): { source: ModSource; target: string } | null {
  if (!path.startsWith(PREFIX)) return null;
  const [source, target] = path.slice(PREFIX.length).split(':');
  const known = MOD_SOURCES.find(s => s === source);
  return known && target ? { source: known, target } : null;
}

/** Whether a source can reach `target`. */
export function isModTarget(target: string): boolean {
  const [page, slider, ...rest] = target.split('.');
  if (slider === undefined) return MOD_TARGETS.includes(target);
  return rest.length === 0 && MOD_FX_TARGETS.includes(page!) && FX_SLIDERS.includes(slider);
}

type Section = Record<string, unknown>;

/** The object holding `target`'s amount in a section, and its key there. */
function slot(section: Section, target: string): [Section, string] | null {
  const [first, second] = target.split('.');
  if (second === undefined) return [section, first!];
  const page = section[first!];
  return typeof page === 'object' && page !== null ? [page as Section, second] : null;
}

export function modAmount(preset: ArtemisPreset, source: ModSource, target: string): number {
  const section = preset[source];
  if (typeof section !== 'object' || section === null) return 0;
  const at = slot(section as Section, target);
  const v = at ? at[0][at[1]] : undefined;
  return typeof v === 'number' ? v : 0;
}

/** Set the amount of `source` on `target`, giving the preset that source if it lacks it. */
export function applyModEdit(preset: ArtemisPreset, source: ModSource, target: string, value: number): void {
  if (!isModTarget(target) || !Number.isFinite(value)) return;
  if (typeof preset[source] !== 'object' || preset[source] === null) {
    (preset as Record<string, unknown>)[source] = emptyModSection();
  }
  const section = preset[source] as Section;
  if (target.includes('.') && typeof section[target.split('.')[0]!] !== 'object') {
    section[target.split('.')[0]!] = Object.fromEntries(FX_SLIDERS.map(k => [k, 0]));
  }
  const at = slot(section, target)!;
  at[0][at[1]] = value;
}

/** Whether a source moves anything in this preset. */
export function hasRouting(preset: ArtemisPreset, source: ModSource): boolean {
  const moves = (v: unknown): boolean =>
    typeof v === 'number' ? Math.abs(v) > 0.001
      : typeof v === 'object' && v !== null && Object.values(v).some(moves);
  return moves(preset[source]);
}
