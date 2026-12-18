import { effectSliderPaths, paramChoices } from './cc';
import type { EffectPage } from './cc';
import { fxAlgorithmKey } from './fx';
import { hasRouting, isModTarget, modAmount, modPath, parseModPath } from './modmatrix';
import { paramRange } from './params';
import type { ArtemisPreset, ModSource, PresetBase } from './types';

/**
 * The front panel of the Artemis, drawn in SVG: the knobs, sliders and
 * buttons where the machine has them, each showing the value the preset
 * stores on a small screen above it. As on the machine, the four envelope
 * sliders show one envelope at a time (VCA switches), and sliders 1 to 5 show
 * one effect page at a time. Below, the MENU sub-panel holds the settings the
 * machine reaches through its menu, and MOD MATRIX picks a modulation source:
 * while one is picked, the knobs and sliders show and set its amounts.
 */

export interface PanelState {
  /** The envelope on the four ENV sliders: the filter/FM one, or the VCA one. */
  envelope: 'filter' | 'vca';
  /** The effect page on sliders 1 to 5. */
  fxPage: EffectPage;
  /** The modulation source whose amounts the knobs and sliders show, or null for the sound itself. */
  modSource: ModSource | null;
}

export type ControlKind = 'knob' | 'fader' | 'button' | 'cell';

/** What a panel button does to the panel rather than to the sound. */
export type PanelAction = 'envelope' | `page:${EffectPage}` | 'algorithm' | `mod:${ModSource}`;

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

const W = 1300;
const KNOB_ROW_1 = 112;
const KNOB_ROW_2 = 206;
const BUTTON_ROW = 272;
const FADER_TOP = 352;
const FADER_BOTTOM = 482;
const LABEL_ROW = 512;
/** Bottom of the front panel proper; the MENU and MOD MATRIX strips are below. */
const MAIN_H = 545;
const MENU_Y = 566;
const MOD_Y = 624;
const H = 680;
const CELL_X = 120;
const CELL_W = 104;
const CELL_STEP = 114;
const CELL_H = 40;
const MOD_H = 34;
const LCD_H = 14;

const FX_PAGES: Array<{ page: EffectPage; label: string }> = [
  { page: 'distortions', label: 'DIST' },
  { page: 'modulations', label: 'MOD' },
  { page: 'delays', label: 'DELAY' },
  { page: 'reverbs', label: 'REV' },
];
const FX_X = [1082, 1127, 1172, 1217, 1262];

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

type C = PanelControl;
const knob = (group: C['group'], label: string, x: number, y: number, path: string, big = false): C =>
  ({ kind: 'knob', group, label, x, y, path, big });
const fader = (group: C['group'], label: string, x: number, path: string | null): C =>
  ({ kind: 'fader', group, label, x, y: FADER_TOP, path });
const button = (group: C['group'], label: string, x: number, path: string | null, action?: PanelAction, y = BUTTON_ROW): C =>
  ({ kind: 'button', group, label, x, y, path, ...(action ? { action } : {}) });

/** A control as the chosen source shows it: its amount on the setting, or inert when the source cannot reach it. */
function asModulation(c: PanelControl, source: ModSource): PanelControl {
  if (c.action || !c.path || parseModPath(c.path)) return c;
  if ((c.kind === 'knob' || c.kind === 'fader') && isModTarget(c.path)) return { ...c, path: modPath(source, c.path) };
  return { ...c, inert: true };
}

/** The controls of the panel, the ENV sliders, effect sliders and modulation amounts set to what `state` shows. */
export function panelControls(preset: ArtemisPreset, state: PanelState): PanelControl[] {
  const base = preset.base ?? {};
  const env = state.envelope === 'vca' ? 'vca_eg_' : 'eg_';
  const fxPaths = effectSliderPaths(base, state.fxPage);
  const fxSlider = (path: string | null, i: number) => {
    const slider = fader('fx', fxLabel(path, i), FX_X[i]!, path);
    return state.modSource ? { ...slider, path: modPath(state.modSource, `${state.fxPage}_generic.param_${i + 1}`) } : slider;
  };
  const controls: PanelControl[] = [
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

    knob('out', 'SPREAD', 962, KNOB_ROW_1, 'spread'),
    button('env', 'VCA', 1035, null, 'envelope'),
    fader('env', 'A', 900, `${env}a`),
    fader('env', 'D', 945, `${env}d`),
    fader('env', 'S', 990, `${env}s`),
    fader('env', 'R', 1035, `${env}r`),

    { kind: 'knob', group: 'fx', label: 'ALGO', x: 1252, y: 88, path: null, action: 'algorithm' },
    ...FX_PAGES.map(({ page, label }, i) => button('fx', label, FX_X[i]!, null, `page:${page}`)),
    ...fxPaths.map(fxSlider),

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

function drawKnob(c: PanelControl, ctx: DrawContext): string {
  const r = c.big ? 32 : 19;
  const ring = r + 7;
  const { x, y } = c;
  const label = `<text class="pn-label" x="${x}" y="${y + ring + 16}">${esc(c.label)}</text>`;
  if (c.action === 'algorithm') {
    const typ = formatValue('.typ', valueAt(ctx.base, `${ctx.state.fxPage}.typ`));
    return `<g class="pn-ctl pn-knob pn-encoder"${attrs(c, ` role="button" aria-label="Algorithm: ${esc(typ)} (click for the next, Shift-click for the previous)"`)}>` +
      `<title>Algorithm: ${esc(typ)}</title>` +
      `<circle class="pn-hit" cx="${x}" cy="${y}" r="${ring + 4}"/>` +
      `<circle class="pn-knob-body" cx="${x}" cy="${y}" r="${r + 3}"/>` +
      `<circle class="pn-knob-cap" cx="${x}" cy="${y}" r="${r - 4}"/>${label}</g>`;
  }
  const path = c.path!;
  const v = shownValue(ctx.preset, path);
  const pos = controlPosition(path, v);
  const bipolar = paramRange(path)[0] < 0;
  const deg = -SWEEP + pos * 2 * SWEEP;
  const [ix, iy] = polar(x, y, r * 0.66, deg);
  const [ox, oy] = polar(x, y, r * 0.2, deg);
  const text = formatValue(path, v);
  return `<g class="pn-ctl pn-knob"${attrs(c, sliderAria(c.label, pos, text), 'drag')}>` +
    `<title>${esc(c.label)}: ${esc(text)}</title>` +
    `<circle class="pn-hit" cx="${x}" cy="${y}" r="${ring + 4}"/>` +
    readout(x, y - ring - 20, 48, text) +
    `<path class="pn-track" d="${arc(x, y, ring, -SWEEP, SWEEP)}"/>` +
    (typeof v === 'number' ? `<path class="pn-amount" d="${arc(x, y, ring, bipolar ? 0 : -SWEEP, deg)}"/>` : '') +
    `<circle class="pn-knob-body" cx="${x}" cy="${y}" r="${r}"/>` +
    `<circle class="pn-knob-cap" cx="${x}" cy="${y}" r="${f1(r * 0.72)}"/>` +
    `<line class="pn-pointer" x1="${ox}" y1="${oy}" x2="${ix}" y2="${iy}"/>${label}</g>`;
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
  return `<g class="pn-ctl pn-fader"${attrs(c, sliderAria(c.label, pos, text, true), 'drag')}>` +
    `<title>${esc(c.label)}: ${esc(text)}</title>` +
    `<rect class="pn-hit" x="${x - 20}" y="${FADER_TOP - 36}" width="40" height="${len + 50}"/>` +
    readout(x, FADER_TOP - 34, 40, text) + frame +
    (typeof v === 'number' ? `<line class="pn-amount" x1="${x}" y1="${fromY}" x2="${x}" y2="${capY}"/>` : '') +
    `<rect class="pn-cap" x="${x - 13}" y="${f1(capY - 7)}" width="26" height="14" rx="3"/>` +
    `<line class="pn-cap-line" x1="${x - 9}" y1="${capY}" x2="${x + 9}" y2="${capY}"/>${label}</g>`;
}

function drawButton(c: PanelControl, ctx: DrawContext): string {
  const { x, y } = c;
  let lit = false;
  let value = '';
  let extra: string;
  if (c.action === 'envelope') {
    lit = ctx.state.envelope === 'vca';
    extra = ` role="button" aria-pressed="${lit}" aria-label="Show the VCA envelope on the ENV sliders"`;
  } else if (c.action?.startsWith('page:')) {
    lit = c.action === `page:${ctx.state.fxPage}`;
    extra = ` role="button" aria-pressed="${lit}" aria-label="Show the ${esc(c.label)} page on sliders 1 to 5"`;
  } else if (c.action?.startsWith('mod:')) {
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

const SECTIONS: Array<{ title: string; x: number; w: number; dashed?: boolean }> = [
  { title: 'LFO 1', x: 18, w: 122 },
  { title: 'LFO 2', x: 140, w: 120, dashed: true },
  { title: 'VCO', x: 270, w: 320 },
  { title: 'VCF', x: 600, w: 260 },
  { title: 'OUT', x: 870, w: 185 },
  { title: '', x: 1060, w: 225 },
];

const MODE_NAMES: Record<string, string> = { Poly: 'POLY', Mono: 'MONO', Unison: 'UNISON', _3x2: 'TRI', _2x3: 'DUO' };

function drawScreen(base: PresetBase, state: PanelState, slot: string, name: string): string {
  const page = FX_PAGES.find(p => p.page === state.fxPage)!;
  const typ = valueAt(base, `${state.fxPage}.typ`);
  const mode = MODE_NAMES[base.play_mode ?? ''] ?? (base.play_mode ?? '');
  const bpm = typeof base.bpm === 'number' ? `${Math.round(base.bpm)} BPM` : '';
  const source = MOD_SOURCES_SHOWN.find(s => s.source === state.modSource);
  return '<g class="pn-screen">' +
    '<rect x="1072" y="36" width="150" height="112" rx="4"/>' +
    `<text class="pn-screen-small${source ? ' pn-screen-mod' : ''}" x="1080" y="52">${source ? `MOD · ${esc(source.label)}` : 'PRESET'}</text>` +
    `<text class="pn-screen-small pn-end" x="1214" y="52">${esc(mode)}</text>` +
    `<text class="pn-screen-big" x="1147" y="88">${esc(slot)}</text>` +
    (name !== slot ? `<text class="pn-screen-name" x="1147" y="106">${esc(name)}</text>` : '') +
    `<text class="pn-screen-small" x="1080" y="126">${page.label}</text>` +
    `<text class="pn-screen-small pn-end" x="1214" y="126">${esc(bpm)}</text>` +
    `<text class="pn-screen-algo" x="1147" y="141">${esc(formatValue('.typ', typ))}</text></g>`;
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
    `<path class="pn-frame" d="M882 ${BUTTON_ROW - 30}h160"/><text class="pn-title" x="950" y="${BUTTON_ROW + 6}">ENV</text>` +
    `<path class="pn-frame" d="M24 ${MAIN_H}H${W - 24}"/>` +
    `<text class="pn-title pn-sub pn-start" x="30" y="${MENU_Y + 25}">MENU</text>` +
    `<text class="pn-title pn-sub pn-start" x="30" y="${MOD_Y + 15}">MOD</text>` +
    `<text class="pn-title pn-sub pn-start" x="30" y="${MOD_Y + 29}">MATRIX</text>`;
  const controls = panelControls(preset, state).map(c =>
    c.kind === 'knob' ? drawKnob(c, ctx) : c.kind === 'fader' ? drawFader(c, ctx)
      : c.kind === 'cell' ? drawCell(c, ctx) : drawButton(c, ctx),
  ).join('');
  return `<svg class="pn${state.modSource ? ' mod' : ''}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="group" aria-label="Artemis panel">` +
    `<rect class="pn-face" x="0" y="0" width="${W}" height="${H}" rx="10"/>${sections}${extras}` +
    `${drawScreen(ctx.base, state, opts.slot, opts.name)}${controls}</svg>`;
}
