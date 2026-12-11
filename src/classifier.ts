import type { ArtemisPreset } from './types';

/** Every style classifyPreset can return, grouped as a player would browse them. */
export const STYLES = [
  'Sub Bass', 'Bass', 'Lead', 'Sync Lead', 'Aggressive Lead',
  'Pad', 'Ambient Pad', 'Evolving Pad', 'Drone',
  'Keys', 'Pluck', 'Stab', 'Motion', 'Poly',
  'Synth',
];

function sequenceNotes(p: ArtemisPreset): number[] {
  const sq = p.base?.seq?.sequencer;
  const steps = sq?.steps?.slice(0, sq.length ?? sq.steps.length) ?? [];
  return steps.flatMap(st => (st.notes ?? []).map(n => n.note));
}

/** Whether a preset plays a stored sequence or an arpeggio. Independent of its style. */
export function sequenceKind(p: ArtemisPreset): 'Sequence' | 'Arp' | null {
  const typ = p.base?.seq?.typ;
  if (typ === 'Arpeggiator') return 'Arp';
  if (typ === 'Sequencer' && sequenceNotes(p).length > 0) return 'Sequence';
  return null;
}

/**
 * Guess what kind of sound a preset is from its settings.
 *
 * The style describes the sound itself: a pad stays a pad whether or not a
 * sequence is stored with it (see sequenceKind for that).
 */
export function classifyPreset(p: ArtemisPreset): string {
  const b = p.base;
  if (!b) return 'Synth';

  // Amp envelope
  const a = b.vca_eg_a ?? 0;
  const d = b.vca_eg_d ?? 0;
  const s = b.vca_eg_s ?? 0;
  const r = b.vca_eg_r ?? 0;
  const fastAttack = a < 0.1;

  // Filter and its envelope
  const cut = b.lpf_cut ?? 0;
  const egAmount = b.lpf_cut_eg_amount ?? 0;
  // The filter starts open and snaps shut: plucked, even if the amp sustains.
  const filterPluck = cut < 0.4 && egAmount > 0.3 && (b.eg_a ?? 0) < 0.1 && (b.eg_s ?? 0) < 0.4;
  const bright = cut > 0.5;

  // The sound dies away while the key is held
  const percussive = fastAttack && (s < 0.5 || filterPluck);
  const decayTime = s < 0.5 ? d : (b.eg_d ?? 0);

  // Movement
  const heavyLfo = Math.abs(b.lfo_1_vco_amount ?? 0) > 0.1 ||
    Math.abs(b.lfo_1_vcf_amount ?? 0) > 0.15 ||
    Math.abs(b.lfo_2_morph_amount ?? 0) > 0.1;

  // Effects
  const revMix = b.reverbs?.mix ?? 0;
  const modMix = b.modulations?.mix ?? 0;
  const distorted = (b.distortions?.mix ?? 0) > 0.2 && (b.distortions?.gain ?? 0) > 0.2;

  const mode = b.play_mode ?? 'Poly';
  const isMono = mode === 'Mono' || mode === 'Unison';

  if (s > 0.8 && r > 0.5 && revMix > 0.3) return 'Drone';

  if (isMono) {
    // A stored sequence shows the register the sound was made for.
    const notes = sequenceKind(p) === 'Sequence' ? sequenceNotes(p) : [];
    const register = notes.length ? notes.reduce((x, y) => x + y, 0) / notes.length : null;
    const darkAndTight = fastAttack && cut < 0.35 && r < 0.4;
    const isBass = register !== null ? register < 48 : darkAndTight;
    if (isBass) return cut < 0.15 && !distorted ? 'Sub Bass' : 'Bass';
    if (distorted) return 'Aggressive Lead';
    if (b.vco_sync || (b.vco_fm ?? 0) > 0.1) return 'Sync Lead';
    return 'Lead';
  }

  // Poly, and the stacked voice modes (3x2, 2x3)
  const slow = (a > 0.3 && r > 0.3) || (a >= 0.25 && s >= 0.5);
  if (slow) {
    if ((b.spread ?? 0) > 0.3 && (revMix > 0.2 || modMix > 0.2)) return 'Ambient Pad';
    return heavyLfo ? 'Evolving Pad' : 'Pad';
  }
  if (percussive) {
    if (decayTime > 0.35) return 'Keys';
    return bright && r < 0.3 ? 'Stab' : 'Pluck';
  }
  return heavyLfo ? 'Motion' : 'Poly';
}

export function presetDisplayName(p: ArtemisPreset, bank: string, idx: number): string {
  return p.name ?? (bank + String(idx + 1).padStart(2, '0'));
}
