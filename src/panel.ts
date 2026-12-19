import { effectSliderPaths, paramChoices } from './cc';
import type { EffectPage } from './cc';
import { fxAlgorithmKey } from './fx';
import { hasRouting, isModTarget, modAmount, modPath, parseModPath } from './modmatrix';
import { paramRange } from './params';
import type { ArtemisPreset, ModSource, PresetBase } from './types';

/**
 * The front panel of the Artemis, drawn in SVG: the knobs, sliders and
 * buttons where the machine has them, each showing the value the preset
 * stores on a small screen above it. The filter and VCA envelopes have four
 * sliders each, side by side (the machine shares four, switched by VCA). Where
 * the machine shows one effect page at a time on sliders 1 to 5, the panel
 * gives each of the four effects its own algorithm and five knobs, in the FX
 * strip below. Under it, the MENU sub-panel holds the settings the machine
 * reaches through its menu, and MOD MATRIX picks a modulation source: while
 * one is picked, the knobs and sliders show and set its amounts.
 */

export interface PanelState {
  /** The modulation source whose amounts the knobs and sliders show, or null for the sound itself. */
  modSource: ModSource | null;
}

export type ControlKind = 'knob' | 'fader' | 'button' | 'cell' | 'title' | 'algo';

/** What a panel button does to the panel rather than to the sound. */
export type PanelAction = `algorithm:${EffectPage}` | `mod:${ModSource}`;

export interface PanelControl {
  kind: ControlKind;
  /** The section of the panel. */
  group: 'lfo1' | 'lfo2' | 'vco' | 'vcf' | 'out' | 'env' | 'fx' | 'menu' | 'mod';
  /** The panel print. */
  label: string;
  /** Centre of a knob, fader or button; top left of a cell. */
  x: number;
  y: number;
  /** The setting it moves (a path into `base`, or a modulation amount, see modmatrix.ts), or null. */
  path: string | null;
  action?: PanelAction;
  big?: boolean;
  /** Width of a cell, or of a wide button. */
  w?: number;
  /** Shown, but not moved: a menu setting whose stored type is not established. */
  readOnly?: boolean;
  /** Shown dimmed and not moved: what the chosen modulation source cannot reach. */
  inert?: boolean;
  /** The modulation target a knob or slider stands for (see modmatrix.ts), when sources can reach it. */
  modTarget?: string;
}

// ---------------------------------------------------------------------------
// Values
// ---------------------------------------------------------------------------

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

/** Where a value sits along its control, from 0 (lowest the machine stores) to 1 (highest). */
export function controlPosition(path: string, value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  const [lo, hi] = paramRange(path);
  return clamp01((value - lo) / (hi - lo));
}

/** The value to store for a position along a control: a whole BPM, otherwise three decimals as the editor's sliders. */
export function valueAtPosition(path: string, position: number): number {
  const [lo, hi] = paramRange(path);
  const value = lo + clamp01(position) * (hi - lo);
  return path === 'bpm' ? Math.round(value) : Math.round(value * 1000) / 1000;
}

/**
 * The value a double-click returns a control to: 0 for a setting centred on
 * 0 (a modulation amount, a bipolar knob or slider), 0 dB for the preset
 * level; null for a setting that starts from its lowest value.
 */
export function defaultValue(path: string): number | null {
  if (path === 'level') return 1;
  return paramRange(path)[0] < 0 ? 0 : null;
}

/** Pixels of pointer travel for a control's whole range; five times more when fine. */
const DRAG_RANGE_PX = 200;
const FINE = 5;

/** The position of a control dragged `dy` pixels (down is positive) from `start`. */
export function dragPosition(start: number, dy: number, fine: boolean): number {
  return clamp01(start - dy / (DRAG_RANGE_PX * (fine ? FINE : 1)));
}

function valueAt(base: PresetBase, path: string): unknown {
  let v: unknown = base;
  for (const k of path.split('.')) v = (v as Record<string, unknown> | undefined)?.[k];
  return v;
}

/** The value a setting shows on the panel: a base setting, or a modulation amount. */
function shownValue(preset: ArtemisPreset, path: string): unknown {
  const mod = parseModPath(path);
  return mod ? modAmount(preset, mod.source, mod.target) : valueAt(preset.base ?? {}, path);
}

/**
 * The value a button press gives a choice: the next one (step 1) or the
 * previous one (step -1) in the machine order, wrapping round; a switch
 * flips. An effect algorithm whose settings the preset does not hold is
 * skipped. Null when the setting is not a choice.
 */
export function nextChoice(base: PresetBase, path: string, step: 1 | -1): string | boolean | null {
  let choices = paramChoices(path);
  const current = valueAt(base, path);
  if (!choices) return typeof current === 'boolean' ? !current : null;
  if (path.endsWith('.typ')) {
    const page = path.slice(0, -'.typ'.length);
    const block = (base as Record<string, unknown>)[page];
    if (typeof block !== 'object' || block === null) return null;
    const fx = block as Record<string, unknown>;
    choices = choices.filter(t => page === 'distortions' || fxAlgorithmKey(String(t), fx) !== null);
    if (!choices.length) return null;
  }
  const at = choices.indexOf(current as string | boolean);
  if (at < 0) return choices[0]!;
  return choices[(at + step + choices.length) % choices.length]!;
}

/** Whether a click steps the setting through its values (rather than a drag moving it). */
const isStepped = (path: string, value: unknown) => paramChoices(path) !== null || typeof value === 'boolean';

const VALUE_NAMES: Record<string, string> = {
  Vco12: 'VCO 1+2', Vco1: 'VCO 1', Vco2: 'VCO 2', EnvPlus: 'ENV+', EnvMinus: 'ENV-', BpmKey: 'BPM+KEY',
  _3x2: 'TRI', _2x3: 'DUO', NoOsc: 'NO OSC',
};

/** "TapeChorus" -> "Tape Chorus", "BBDDelay" -> "BBD Delay". */
function spaced(name: string): string {
  return name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2');
}

/** A value as the panel shows it. */
export function formatValue(path: string, value: unknown): string {
  if (typeof value === 'boolean') return value ? 'ON' : 'OFF';
  if (typeof value === 'string') {
    if (path.endsWith('.typ')) return spaced(value);
    return VALUE_NAMES[value] ?? value.toUpperCase();
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  if (parseModPath(path)) {
    const amount = Math.round(value * 100);
    return `${amount > 0 ? '+' : ''}${amount}`;
  }
  if (path === 'bpm') return String(Math.round(value));
  if (path === 'vco_1_tune') return String(Math.round(value * 100) / 100);
  if (path === 'level') {
    if (value <= 0) return '-∞ dB';
    const db = 20 * Math.log10(value);
    return `${db > 0.05 ? '+' : ''}${db.toFixed(1)} dB`;
  }
  const pct = Math.round(value * 100);
  return `${paramRange(path)[0] < 0 && pct > 0 ? '+' : ''}${pct}%`;
}

// ---------------------------------------------------------------------------
// Layout (panel units: the SVG viewBox is W x H)
// ---------------------------------------------------------------------------

/** How far right the screen sits, to make room for the two envelopes. */
const DX = 200;
const W = 1445;
const KNOB_ROW_1 = 112;
const KNOB_ROW_2 = 206;
const BUTTON_ROW = 272;
const FADER_TOP = 352;
const FADER_BOTTOM = 482;
const LABEL_ROW = 512;
/** Bottom of the front panel proper; the MENU and MOD MATRIX strips are below. */
const MAIN_H = 545;
/** The FX strip: one group per effect, its algorithm on top, five knobs below. */
const FX_TOP = 562;
const FX_KNOB_Y = FX_TOP + 74;
const FX_BOTTOM = FX_TOP + 128;
const FX_GROUP_X = 24;
const FX_GROUP_W = (W - 2 * FX_GROUP_X) / 4;
const FX_KNOB_STEP = 66;
const ALGO_H = 20;
const MENU_Y = FX_BOTTOM + 18;
const MOD_Y = MENU_Y + 58;
const H = MOD_Y + 56;
const CELL_X = 120;
const CELL_W = 104;
const CELL_STEP = 114;
const CELL_H = 40;
const MOD_H = 34;
const LCD_H = 14;

const FX_PAGES: Array<{ page: EffectPage; label: string }> = [
  { page: 'distortions', label: 'DISTORTION' },
  { page: 'modulations', label: 'MODULATION' },
  { page: 'delays', label: 'DELAY' },
  { page: 'reverbs', label: 'REVERB' },
];
/** The ENV sliders: the filter envelope, then the VCA one. */
const EG_X = [902, 946, 990, 1034];
const VCA_EG_X = [1090, 1134, 1178, 1222];

/** Short names for what effect sliders set, as the machine's screen abbreviates them. */
const FX_LABELS: Record<string, string> = {
  decimator_bitcrush: 'BITS', decimator_frequency: 'RATE', gain: 'GAIN', level: 'LEVEL', mix: 'MIX',
  depth: 'DEPTH', speed: 'SPEED', feedback: 'FDBK', width: 'WIDTH', mod_depth: 'DEPTH', mod_frequency: 'FREQ',
  phase_shift: 'PHASE', notch: 'NOTCH', pitch_left: 'PITCH L', pitch_right: 'PITCH R', damping: 'DAMP',
  time: 'TIME', offset: 'OFFSET', spread: 'SPREAD', left_time: 'TIME L', right_time: 'TIME R', pan: 'PAN',
  length: 'LENGTH', repeats: 'REPEAT', probability: 'PROB', envelope: 'ENV', pre_delay: 'PRE', size: 'SIZE',
  decay: 'DECAY', pitch: 'PITCH', detune: 'DETUNE', grain_size: 'GRAIN', grains: 'GRAINS',
};

const fxLabel = (path: string | null, i: number) =>
  path ? FX_LABELS[path.slice(path.lastIndexOf('.') + 1)] ?? path.slice(path.lastIndexOf('.') + 1).toUpperCase() : String(i + 1);

/** The settings of the machine's menu, in the order of the MENU sub-panel. */
const MENU: Array<{ label: string; path: string; readOnly?: boolean }> = [
  { label: 'PLAY MODE', path: 'play_mode' },
  { label: 'LEGATO', path: 'legato' },
  { label: 'GLIDE', path: 'glide' },
  { label: 'DRIVE', path: 'drive_mode' },
  { label: 'LEVEL', path: 'level' },
  { label: 'BPM', path: 'bpm' },
  { label: 'INSTABILITY', path: 'instability_depth' },
  { label: 'AMP VEL', path: 'amp_velocity' },
  { label: 'DELAY SYNC', path: 'delays.bpm_sync' },
  { label: 'VCO1 TUNE', path: 'vco_1_tune', readOnly: true },
];

/** The modulation sources, in the order of the machine's MOD MATRIX menu. */
const MOD_SOURCES_SHOWN: Array<{ source: ModSource; label: string }> = [
  { source: 'lfo_1', label: 'LFO 1' },
  { source: 'lfo_2', label: 'LFO 2' },
  { source: 'vca_eg', label: 'VCA EG' },
  { source: 'eg', label: 'FILTER EG' },
  { source: 'velocity', label: 'VELOCITY' },
  { source: 'mod_wheel', label: 'MODWHEEL' },
  { source: 'aftertouch', label: 'AFTERTOUCH' },
  { source: 'key_track', label: 'KEY TRACK' },
  { source: 'cc_74', label: 'CC74' },
];

/** The sources whose routings ring the knobs and sliders they move, each in its own colour. */
const RING_SOURCES: ModSource[] = ['lfo_1', 'lfo_2'];

/** The LFOs that move `target` in this preset, LFO 1 first. */
export function lfoRings(preset: ArtemisPreset, target: string): ModSource[] {
  return RING_SOURCES.filter(source => Math.abs(modAmount(preset, source, target)) > 0.001);
}

/**
 * Whether a click on this control keeps the chosen modulation source: one of
 * its amounts, or a panel button (another source, an effect page, the
 * algorithm). A click anywhere else returns the panel to the sound.
 */
export function keepsModSource(ctl: { path?: string; action?: string } | null): boolean {
  if (!ctl) return false;
  return Boolean(ctl.action) || (ctl.path !== undefined && parseModPath(ctl.path) !== null);
}

type C = PanelControl;
const withTarget = (c: C): C => (c.path && isModTarget(c.path) ? { ...c, modTarget: c.path } : c);
const knob = (group: C['group'], label: string, x: number, y: number, path: string, big = false): C =>
  withTarget({ kind: 'knob', group, label, x, y, path, big });
const fader = (group: C['group'], label: string, x: number, path: string | null): C =>
  withTarget({ kind: 'fader', group, label, x, y: FADER_TOP, path });
const button = (group: C['group'], label: string, x: number, path: string | null, action?: PanelAction, y = BUTTON_ROW): C =>
  ({ kind: 'button', group, label, x, y, path, ...(action ? { action } : {}) });

/** A control as the chosen source shows it: its amount on the setting, or inert when the source cannot reach it. */
function asModulation(c: PanelControl, source: ModSource): PanelControl {
  if (c.action) return c;
  if (c.modTarget) return { ...c, path: modPath(source, c.modTarget) };
  if (!c.path) return c;
  return { ...c, inert: true };
}

/** The controls of the panel, the ENV sliders, effect sliders and modulation amounts set to what `state` shows. */
export function panelControls(preset: ArtemisPreset, state: PanelState): PanelControl[] {
  const base = preset.base ?? {};
  const effect = ({ page, label }: (typeof FX_PAGES)[number], g: number): C[] => {
    const x0 = FX_GROUP_X + g * FX_GROUP_W;
    const algo: C = { kind: 'algo', group: 'fx', label, x: x0 + 10, y: FX_TOP, w: FX_GROUP_W - 20, path: null, action: `algorithm:${page}` };
    const knobs = effectSliderPaths(base, page).map((path, i): C => ({
      kind: 'knob', group: 'fx', label: fxLabel(path, i), x: x0 + FX_GROUP_W / 2 + (i - 2) * FX_KNOB_STEP, y: FX_KNOB_Y,
      path, modTarget: `${page}_generic.param_${i + 1}`,
    }));
    return [algo, ...knobs];
  };
  const controls: PanelControl[] = [
    { kind: 'title', group: 'lfo1', label: 'LFO 1', x: 79, y: 48, path: null, action: 'mod:lfo_1' },
    { kind: 'title', group: 'lfo2', label: 'LFO 2', x: 200, y: 48, path: null, action: 'mod:lfo_2' },
    knob('lfo1', 'FADE IN', 80, KNOB_ROW_1, 'lfo_1_fade'),
    knob('lfo1', 'RATE', 80, KNOB_ROW_2, 'lfo_1_rate'),
    button('lfo1', '1/2', 50, 'lfo_1_vco_target'),
    button('lfo1', 'WAV', 110, 'lfo_1_wave'),
    fader('lfo1', 'VCO', 50, 'lfo_1_vco_amount'),
    fader('lfo1', 'VCF', 110, 'lfo_1_vcf_amount'),

    knob('lfo2', 'XMOD', 200, KNOB_ROW_1, 'lfo_2_xmod'),
    knob('lfo2', 'RATE', 200, KNOB_ROW_2, 'lfo_2_rate'),
    button('lfo2', 'WAV', 170, 'lfo_2_wave'),
    button('lfo2', 'SYNC', 230, 'lfo_2_sync_mode'),
    fader('lfo2', 'WAVE', 170, 'lfo_2_morph_amount'),
    fader('lfo2', 'PW', 230, 'lfo_2_vco_1_pw_amount'),

    knob('vco', 'SUB · NOISE', 318, KNOB_ROW_1, 'vco_sub_noise'),
    knob('vco', 'WAVE', 430, 165, 'vco_morph', true),
    knob('vco', 'VCO1 · VCO2', 542, KNOB_ROW_1, 'vco_mix'),
    button('vco', 'SYNC', 300, 'vco_sync'),
    button('vco', 'ENV', 560, 'vco_fm_eg'),
    fader('vco', 'VCO2', 300, 'vco_2_tune'),
    fader('vco', 'DTN', 365, 'vco_detune'),
    fader('vco', 'GLD', 430, 'vco_glide'),
    fader('vco', 'PW', 495, 'vco_pw'),
    fader('vco', 'FM', 560, 'vco_fm'),

    knob('vcf', 'CUT', 680, 140, 'lpf_cut', true),
    knob('vcf', 'RES', 800, 180, 'lpf_reson'),
    button('vcf', '12DB', 640, 'lpf_poles', undefined, 222),
    button('vcf', 'TRK', 720, 'lpf_track', undefined, 222),
    button('vcf', 'NOISE', 830, 'lpf_ffm_noise_source'),
    fader('vcf', 'CUT', 635, 'hpf_cut'),
    fader('vcf', 'RES', 700, 'hpf_reson'),
    fader('vcf', 'ENV', 770, 'lpf_cut_eg_amount'),
    fader('vcf', 'FFM', 830, 'lpf_ffm'),

    knob('out', 'SPREAD', 1055, KNOB_ROW_1, 'spread'),
    ...(['a', 'd', 's', 'r'] as const).map((stage, i) => fader('env', stage.toUpperCase(), EG_X[i]!, `eg_${stage}`)),
    ...(['a', 'd', 's', 'r'] as const).map((stage, i) => fader('env', stage.toUpperCase(), VCA_EG_X[i]!, `vca_eg_${stage}`)),

    ...FX_PAGES.flatMap(effect),

    ...MENU.map(({ label, path, readOnly }, i): C => ({
      kind: 'cell', group: 'menu', label, x: CELL_X + i * CELL_STEP, y: MENU_Y, w: CELL_W, path, ...(readOnly ? { readOnly } : {}),
    })),
    ...MOD_SOURCES_SHOWN.map(({ source, label }, i): C => ({
      kind: 'button', group: 'mod', label, x: CELL_X + i * CELL_STEP, y: MOD_Y, w: CELL_W, path: null, action: `mod:${source}`,
    })),
  ];
  return state.modSource ? controls.map(c => asModulation(c, state.modSource!)) : controls;
}

// ---------------------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------------------

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

const f1 = (n: number) => Number(n.toFixed(1));

/** A point at `deg` degrees clockwise from straight up. */
function polar(cx: number, cy: number, r: number, deg: number): [number, number] {
  const a = ((deg - 90) * Math.PI) / 180;
  return [f1(cx + r * Math.cos(a)), f1(cy + r * Math.sin(a))];
}

function arc(cx: number, cy: number, r: number, from: number, to: number): string {
  if (Math.abs(to - from) < 0.5) return '';
  const [a, b] = from < to ? [from, to] : [to, from];
  const [x1, y1] = polar(cx, cy, r, a);
  const [x2, y2] = polar(cx, cy, r, b);
  return `M${x1} ${y1}A${r} ${r} 0 ${b - a > 180 ? 1 : 0} 1 ${x2} ${y2}`;
}

const SWEEP = 135; // a knob turns from -135 to +135 degrees

/** Choices whose resting value leaves the LED off. */
const LIT_UNLESS: Record<string, string> = { lpf_track: 'Off', lfo_2_sync_mode: 'Free' };
const isLit = (path: string, v: unknown) =>
  typeof v === 'boolean' ? v : path in LIT_UNLESS && typeof v === 'string' && v !== LIT_UNLESS[path];

interface DrawContext { preset: ArtemisPreset; base: PresetBase; state: PanelState }

/** The data attributes main.ts reads, the ARIA ones (`extra`), and the focus stop. */
function attrs(c: PanelControl, extra: string, input?: 'step' | 'drag'): string {
  if (c.inert) return ` data-group="${c.group}" data-inert="true"`;
  return ` data-group="${c.group}"${c.path ? ` data-path="${esc(c.path)}"` : ''}${c.action ? ` data-action="${c.action}"` : ''}` +
    `${input && c.path ? ` data-input="${input}"` : ''} data-kind="${c.kind}"${extra} tabindex="0"`;
}

/** The small screen above a knob or slider, showing its value. */
function readout(x: number, top: number, w: number, text: string): string {
  return `<rect class="pn-lcd" x="${x - w / 2}" y="${top}" width="${w}" height="${LCD_H}" rx="2"/>` +
    `<text class="pn-lcd-text" x="${x}" y="${top + 10.5}">${esc(text)}</text>`;
}

function sliderAria(label: string, pos: number, text: string, vertical = false): string {
  return ` role="slider" aria-label="${esc(label)}"${vertical ? ' aria-orientation="vertical"' : ''}` +
    ` aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pos * 100)}" aria-valuetext="${esc(text)}"`;
}

/**
 * The shapes the VCO WAVE knob blends, where they sit along it: "the
 * positions between the waves blend from Sawtooth to Square to Triangle"
 * (Artemis manual 1.20, VCO section). Each is drawn as one cycle, 14 x 8.
 */
const WAVE_SHAPES: Array<{ name: string; at: number; d: string }> = [
  { name: 'Sawtooth', at: 0, d: 'M-7 4L7 -4V4' },
  { name: 'Square', at: 0.5, d: 'M-7 4V-4H0V4H7V-4' },
  { name: 'Triangle', at: 1, d: 'M-7 4L0 -4L7 4' },
];

/** The shapes round the WAVE knob; the nearest to `pos` is lit, none when the knob shows something else. */
function waveShapes(x: number, y: number, radius: number, pos: number | null): string {
  const nearest = pos === null ? -1
    : WAVE_SHAPES.reduce((best, s, i) => (Math.abs(s.at - pos) < Math.abs(WAVE_SHAPES[best]!.at - pos) ? i : best), 0);
  return WAVE_SHAPES.map((s, i) => {
    const [sx, sy] = polar(x, y, radius, -SWEEP + s.at * 2 * SWEEP);
    return `<g class="pn-wave${i === nearest ? ' on' : ''}"><title>${s.name}</title>` +
      `<path transform="translate(${sx} ${sy})" d="${s.d}"/></g>`;
  }).join('');
}

function drawKnob(c: PanelControl, ctx: DrawContext): string {
  const r = c.big ? 32 : 19;
  const ring = r + 7;
  const { x, y } = c;
  const label = `<text class="pn-label" x="${x}" y="${y + ring + 16}">${esc(c.label)}</text>`;
  if (!c.path) { // an effect knob the current algorithm does not use
    return `<g class="pn-knob pn-empty">${readout(x, y - ring - 20, 48, '')}` +
      `<path class="pn-track" d="${arc(x, y, ring, -SWEEP, SWEEP)}"/>` +
      `<circle class="pn-knob-body" cx="${x}" cy="${y}" r="${r}"/>${label}</g>`;
  }
  const path = c.path;
  const v = shownValue(ctx.preset, path);
  const pos = controlPosition(path, v);
  const bipolar = paramRange(path)[0] < 0;
  const deg = -SWEEP + pos * 2 * SWEEP;
  const [ix, iy] = polar(x, y, r * 0.66, deg);
  const [ox, oy] = polar(x, y, r * 0.2, deg);
  const text = formatValue(path, v);
  const lfos = c.modTarget ? lfoRings(ctx.preset, c.modTarget) : [];
  const rings = lfos.map((source, i) =>
    `<circle class="pn-ring pn-ring-${source}" cx="${x}" cy="${y}" r="${ring + 3.5 + i * 3}"/>`).join('');
  const isWave = c.modTarget === 'vco_morph';
  const shapes = isWave ? waveShapes(x, y, ring + 16, path === 'vco_morph' ? pos : null) : '';
  return `<g class="pn-ctl pn-knob"${attrs(c, sliderAria(c.label, pos, text), 'drag')}>` +
    `<title>${esc(c.label)}: ${esc(text)}${ringNote(ctx.preset, c.modTarget, lfos)}</title>` +
    `<circle class="pn-hit" cx="${x}" cy="${y}" r="${ring + 4}"/>` + rings + shapes +
    readout(x, y - ring - (isWave ? 42 : 20), 48, text) +
    `<path class="pn-track" d="${arc(x, y, ring, -SWEEP, SWEEP)}"/>` +
    (typeof v === 'number' ? `<path class="pn-amount" d="${arc(x, y, ring, bipolar ? 0 : -SWEEP, deg)}"/>` : '') +
    `<circle class="pn-knob-body" cx="${x}" cy="${y}" r="${r}"/>` +
    `<circle class="pn-knob-cap" cx="${x}" cy="${y}" r="${f1(r * 0.72)}"/>` +
    `<line class="pn-pointer" x1="${ox}" y1="${oy}" x2="${ix}" y2="${iy}"/>${label}</g>`;
}

/** The tooltip lines naming what each LFO does to a control. */
function ringNote(preset: ArtemisPreset, target: string | undefined, lfos: ModSource[]): string {
  return lfos.map(source => {
    const amount = Math.round(modAmount(preset, source, target!) * 100);
    return `\n${source === 'lfo_1' ? 'LFO 1' : 'LFO 2'}: ${amount > 0 ? '+' : ''}${amount}`;
  }).join('');
}

function drawFader(c: PanelControl, ctx: DrawContext): string {
  const { x } = c;
  const len = FADER_BOTTOM - FADER_TOP;
  let ticks = '';
  for (let i = 0; i <= 10; i++) {
    const ty = FADER_TOP + (len * i) / 10;
    ticks += `M${x - 17} ${ty}h8M${x + 9} ${ty}h8`;
  }
  const frame = `<path class="pn-ticks" d="${ticks}"/><rect class="pn-slot" x="${x - 3}" y="${FADER_TOP - 6}" width="6" height="${len + 12}" rx="3"/>`;
  const label = `<text class="pn-label" x="${x}" y="${LABEL_ROW}">${esc(c.label)}</text>`;
  if (!c.path) return `<g class="pn-fader pn-empty">${readout(x, FADER_TOP - 34, 40, '')}${frame}${label}</g>`;

  const v = shownValue(ctx.preset, c.path);
  const pos = controlPosition(c.path, v);
  const bipolar = paramRange(c.path)[0] < 0;
  const capY = f1(FADER_BOTTOM - pos * len);
  const fromY = bipolar ? FADER_TOP + len / 2 : FADER_BOTTOM;
  const text = formatValue(c.path, v);
  const lfos = c.modTarget ? lfoRings(ctx.preset, c.modTarget) : [];
  const rings = lfos.map((source, i) => {
    const pad = 9 + i * 4;
    return `<rect class="pn-ring pn-ring-${source}" x="${x - pad}" y="${FADER_TOP - 6 - pad + 3}" width="${pad * 2}" height="${len + 12 + (pad - 3) * 2}" rx="${pad}"/>`;
  }).join('');
  return `<g class="pn-ctl pn-fader"${attrs(c, sliderAria(c.label, pos, text, true), 'drag')}>` +
    `<title>${esc(c.label)}: ${esc(text)}${ringNote(ctx.preset, c.modTarget, lfos)}</title>` +
    `<rect class="pn-hit" x="${x - 20}" y="${FADER_TOP - 36}" width="40" height="${len + 50}"/>` +
    readout(x, FADER_TOP - 34, 40, text) + rings + frame +
    (typeof v === 'number' ? `<line class="pn-amount" x1="${x}" y1="${fromY}" x2="${x}" y2="${capY}"/>` : '') +
    `<rect class="pn-cap" x="${x - 13}" y="${f1(capY - 7)}" width="26" height="14" rx="3"/>` +
    `<line class="pn-cap-line" x1="${x - 9}" y1="${capY}" x2="${x + 9}" y2="${capY}"/>${label}</g>`;
}

function drawButton(c: PanelControl, ctx: DrawContext): string {
  const { x, y } = c;
  let lit = false;
  let value = '';
  let extra: string;
  if (c.action?.startsWith('mod:')) {
    const source = c.action.slice(4) as ModSource;
    lit = ctx.state.modSource === source;
    extra = ` role="button" aria-pressed="${lit}" aria-label="Show the amounts of ${esc(c.label)} on the knobs and sliders"` +
      (hasRouting(ctx.preset, source) ? ' data-routed="true"' : '');
  } else {
    const v = valueAt(ctx.base, c.path!);
    lit = isLit(c.path!, v);
    value = typeof v === 'string' ? formatValue(c.path!, v) : '';
    extra = ` role="button" aria-label="${esc(c.label)}: ${esc(formatValue(c.path!, v))}"`;
  }
  const open = `<g class="pn-ctl pn-button${lit ? ' lit' : ''}"${attrs(c, extra, 'step')}>`;
  if (c.w) { // a wide button of the MOD MATRIX strip
    const routed = extra.includes('data-routed');
    return `${open}<title>${esc(c.label)}${routed ? ': moves something in this preset' : ''}</title>` +
      `<rect class="pn-hit pn-wide" x="${x}" y="${y}" width="${c.w}" height="${MOD_H}" rx="4"/>` +
      `<circle class="pn-led" cx="${x + 15}" cy="${y + MOD_H / 2}" r="7"/>` +
      `<text class="pn-label pn-start" x="${x + 29}" y="${y + MOD_H / 2 + 3.5}">${esc(c.label)}</text>` +
      (routed ? `<circle class="pn-routed" cx="${x + c.w - 10}" cy="${y + MOD_H / 2}" r="3"/>` : '') + '</g>';
  }
  const title = value ? `${c.label}: ${value}` : c.label;
  return `${open}<title>${esc(title)}</title>` +
    `<rect class="pn-hit" x="${x - 22}" y="${y - 14}" width="44" height="${value ? 58 : 46}"/>` +
    `<circle class="pn-led" cx="${x}" cy="${y}" r="10"/>` +
    `<text class="pn-label" x="${x}" y="${y + 26}">${esc(c.label)}</text>` +
    (value ? `<text class="pn-value" x="${x}" y="${y + 38}">${esc(value)}</text>` : '') + '</g>';
}

function drawCell(c: PanelControl, ctx: DrawContext): string {
  const path = c.path!;
  const v = valueAt(ctx.base, path);
  const text = formatValue(path, v);
  const w = c.w ?? CELL_W;
  const body = `<rect class="pn-lcd pn-cell-screen" x="${c.x}" y="${c.y}" width="${w}" height="${CELL_H}" rx="3"/>` +
    `<text class="pn-cell-label" x="${c.x + 7}" y="${c.y + 12}">${esc(c.label)}</text>` +
    `<text class="pn-cell-value" x="${c.x + w / 2}" y="${c.y + 32}">${esc(text)}</text>`;
  if (c.readOnly) return `<g class="pn-cell pn-readonly"${c.inert ? ' data-inert="true"' : ''}><title>${esc(c.label)}: ${esc(text)} (read only)</title>${body}</g>`;
  const stepped = isStepped(path, v);
  const extra = stepped
    ? ` role="button" aria-label="${esc(c.label)}: ${esc(text)}"`
    : sliderAria(c.label, controlPosition(path, v), text);
  return `<g class="pn-ctl pn-cell"${attrs(c, extra, stepped ? 'step' : 'drag')}>` +
    `<title>${esc(c.label)}: ${esc(text)}</title>${body}</g>`;
}

/** The header of an effect in the FX strip: its name, and its algorithm, stepped by a click. */
function drawAlgo(c: PanelControl, ctx: DrawContext): string {
  const page = c.action!.slice('algorithm:'.length);
  const typ = formatValue('.typ', valueAt(ctx.base, `${page}.typ`));
  const w = c.w!;
  return `<g class="pn-ctl pn-algo"${attrs(c, ` role="button" aria-label="${esc(c.label)} algorithm: ${esc(typ)} (click for the next, Shift-click for the previous)"`)}>` +
    `<title>${esc(c.label)}: ${esc(typ)} (click: next algorithm, Shift-click: previous)</title>` +
    `<rect class="pn-hit pn-wide" x="${c.x}" y="${c.y}" width="${w}" height="${ALGO_H}" rx="4"/>` +
    `<text class="pn-title pn-sub pn-start" x="${c.x + 8}" y="${c.y + 14}">${esc(c.label)}</text>` +
    `<text class="pn-algo-name" x="${c.x + w - 18}" y="${c.y + 14}">${esc(typ)}</text>` +
    `<path class="pn-algo-arrow" d="M${c.x + w - 11} ${c.y + 6}l4 4-4 4"/></g>`;
}

/** A section title that picks its LFO in the mod matrix, as the MOD MATRIX buttons do. */
function drawTitle(c: PanelControl, ctx: DrawContext): string {
  const source = c.action!.slice(4) as ModSource;
  const lit = ctx.state.modSource === source;
  const extra = ` role="button" aria-pressed="${lit}" aria-label="Show the amounts of ${esc(c.label)} on the knobs and sliders"`;
  return `<g class="pn-ctl pn-title-btn${lit ? ' lit' : ''}"${attrs(c, extra)}>` +
    `<title>${esc(c.label)}: show its modulation amounts</title>` +
    `<rect class="pn-hit" x="${c.x - 44}" y="${c.y - 18}" width="88" height="26"/>` +
    `<text class="pn-title" x="${c.x}" y="${c.y}">${esc(c.label)}</text></g>`;
}

/** Panel sections; the LFO titles are drawn as controls (drawTitle). */
const SECTIONS: Array<{ title: string; x: number; w: number; dashed?: boolean }> = [
  { title: '', x: 18, w: 122 },
  { title: '', x: 140, w: 120, dashed: true },
  { title: 'VCO', x: 270, w: 320 },
  { title: 'VCF', x: 600, w: 260 },
  { title: 'OUT', x: 870, w: 185 + DX },
  { title: '', x: 1060 + DX, w: 170 },
];

const MODE_NAMES: Record<string, string> = { Poly: 'POLY', Mono: 'MONO', Unison: 'UNISON', _3x2: 'TRI', _2x3: 'DUO' };

function drawScreen(base: PresetBase, state: PanelState, slot: string, name: string): string {
  const mode = MODE_NAMES[base.play_mode ?? ''] ?? (base.play_mode ?? '');
  const bpm = typeof base.bpm === 'number' ? `${Math.round(base.bpm)} BPM` : '';
  const source = MOD_SOURCES_SHOWN.find(s => s.source === state.modSource);
  const left = 1080 + DX, right = 1214 + DX, mid = 1147 + DX;
  return '<g class="pn-screen">' +
    `<rect x="${1072 + DX}" y="36" width="150" height="112" rx="4"/>` +
    `<text class="pn-screen-small${source ? ' pn-screen-mod' : ''}" x="${left}" y="52">${source ? `MOD · ${esc(source.label)}` : 'PRESET'}</text>` +
    `<text class="pn-screen-small pn-end" x="${right}" y="52">${esc(mode)}</text>` +
    `<text class="pn-screen-big" x="${mid}" y="88">${esc(slot)}</text>` +
    (name !== slot ? `<text class="pn-screen-name" x="${mid}" y="106">${esc(name)}</text>` : '') +
    `<text class="pn-screen-small pn-end" x="${right}" y="126">${esc(bpm)}</text></g>`;
}

/**
 * The panel as an SVG document. Controls carry `data-path` (the setting they
 * move: a path into `base`, or a modulation amount) or `data-action` (what
 * they do to the panel), `data-input` (moved by a click, `step`, or by a
 * drag, `drag`) and `data-kind`.
 */
export function renderPanel(preset: ArtemisPreset, state: PanelState, opts: { slot: string; name: string }): string {
  const ctx: DrawContext = { preset, base: preset.base ?? {}, state };
  const bottom = MAIN_H - 18;
  const sections = SECTIONS.map(s =>
    `<path class="pn-frame${s.dashed ? ' dashed' : ''}" d="M${s.x + 6} ${bottom}V24h${s.w - 12}V${bottom}"/>` +
    (s.title ? `<text class="pn-title" x="${s.x + s.w / 2}" y="48">${s.title}</text>` : ''),
  ).join('');
  const extras =
    `<path class="pn-frame dashed" d="M612 ${FADER_TOP - 42}h112V${bottom}"/><text class="pn-title pn-sub" x="668" y="${FADER_TOP - 50}">HIGH PASS</text>` +
    `<path class="pn-frame" d="M882 ${BUTTON_ROW - 30}h${160 + DX}"/><text class="pn-title" x="${955 + DX / 2}" y="${BUTTON_ROW + 6}">ENV</text>` +
    `<path class="pn-frame dashed" d="M${VCA_EG_X[0]! - 22} ${FADER_TOP - 42}h${VCA_EG_X[3]! - VCA_EG_X[0]! + 44}"/>` +
    `<text class="pn-title pn-sub" x="${(EG_X[0]! + EG_X[3]!) / 2}" y="${FADER_TOP - 50}">FILTER · FM</text>` +
    `<text class="pn-title pn-sub" x="${(VCA_EG_X[0]! + VCA_EG_X[3]!) / 2}" y="${FADER_TOP - 50}">VCA</text>` +
    `<path class="pn-frame" d="M24 ${MAIN_H}H${W - 24}"/>` +
    FX_PAGES.map((_, g) => `<rect class="pn-frame${g % 2 ? ' dashed' : ''}" x="${FX_GROUP_X + g * FX_GROUP_W + 4}" y="${FX_TOP - 6}" width="${FX_GROUP_W - 8}" height="${FX_BOTTOM - FX_TOP}" rx="4"/>`).join('') +
    `<text class="pn-title pn-sub pn-start" x="30" y="${MENU_Y + 25}">MENU</text>` +
    `<text class="pn-title pn-sub pn-start" x="30" y="${MOD_Y + 15}">MOD</text>` +
    `<text class="pn-title pn-sub pn-start" x="30" y="${MOD_Y + 29}">MATRIX</text>`;
  const controls = panelControls(preset, state).map(c =>
    c.kind === 'knob' ? drawKnob(c, ctx) : c.kind === 'fader' ? drawFader(c, ctx)
      : c.kind === 'cell' ? drawCell(c, ctx) : c.kind === 'title' ? drawTitle(c, ctx)
        : c.kind === 'algo' ? drawAlgo(c, ctx) : drawButton(c, ctx),
  ).join('');
  return `<svg class="pn${state.modSource ? ` mod mod-${state.modSource}` : ''}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="group" aria-label="Artemis panel">` +
    `<rect class="pn-face" x="0" y="0" width="${W}" height="${H}" rx="10"/>${sections}${extras}` +
    `${drawScreen(ctx.base, state, opts.slot, opts.name)}${controls}</svg>`;
}
