import { effectSliderPaths, paramChoices } from './cc';
import type { EffectPage } from './cc';
import { fxAlgorithmKey } from './fx';
import { paramRange } from './params';
import type { PresetBase } from './types';

/**
 * The front panel of the Artemis, drawn in SVG: the knobs, sliders and
 * buttons where the machine has them, each showing the value the preset
 * stores. As on the machine, the four envelope sliders show one envelope at a
 * time (VCA switches), and sliders 1 to 5 show one effect page at a time.
 * Settings reached only through the machine's menu (play mode, drive...) are
 * not on the panel.
 */

export interface PanelState {
  /** The envelope on the four ENV sliders: the filter/FM one, or the VCA one. */
  envelope: 'filter' | 'vca';
  /** The effect page on sliders 1 to 5. */
  fxPage: EffectPage;
}

export type ControlKind = 'knob' | 'fader' | 'button';

/** What a panel button does to the panel rather than to the sound. */
export type PanelAction = 'envelope' | `page:${EffectPage}` | 'algorithm';

export interface PanelControl {
  kind: ControlKind;
  /** The section of the panel. */
  group: 'lfo1' | 'lfo2' | 'vco' | 'vcf' | 'out' | 'env' | 'fx';
  /** The panel print. */
  label: string;
  x: number;
  y: number;
  /** The setting it moves (a path into `base`), or null. */
  path: string | null;
  action?: PanelAction;
  big?: boolean;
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

/** The value to store for a position along a control, to three decimals as the editor's sliders. */
export function valueAtPosition(path: string, position: number): number {
  const [lo, hi] = paramRange(path);
  return Math.round((lo + clamp01(position) * (hi - lo)) * 1000) / 1000;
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

/**
 * The value a button press gives a choice: the next one (step 1) or the
 * previous one (step -1) in the machine order, wrapping round. An effect
 * algorithm whose settings the preset does not hold is skipped. Null when
 * the setting is not a choice.
 */
export function nextChoice(base: PresetBase, path: string, step: 1 | -1): string | boolean | null {
  let choices = paramChoices(path);
  if (!choices) return null;
  if (path.endsWith('.typ')) {
    const page = path.slice(0, -'.typ'.length);
    const block = (base as Record<string, unknown>)[page];
    if (typeof block !== 'object' || block === null) return null;
    const fx = block as Record<string, unknown>;
    choices = choices.filter(t => page === 'distortions' || fxAlgorithmKey(String(t), fx) !== null);
    if (!choices.length) return null;
  }
  const at = choices.indexOf(valueAt(base, path) as string | boolean);
  if (at < 0) return choices[0]!;
  return choices[(at + step + choices.length) % choices.length]!;
}

const VALUE_NAMES: Record<string, string> = {
  Vco12: 'VCO 1+2', Vco1: 'VCO 1', Vco2: 'VCO 2', EnvPlus: 'ENV+', EnvMinus: 'ENV-', BpmKey: 'BPM+KEY',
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
const H = 470;
const KNOB_ROW_1 = 92;
const KNOB_ROW_2 = 162;
const BUTTON_ROW = 228;
const FADER_TOP = 282;
const FADER_BOTTOM = 412;
const LABEL_ROW = 442;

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

type C = PanelControl;
const knob = (group: C['group'], label: string, x: number, y: number, path: string, big = false): C =>
  ({ kind: 'knob', group, label, x, y, path, big });
const fader = (group: C['group'], label: string, x: number, path: string | null): C =>
  ({ kind: 'fader', group, label, x, y: FADER_TOP, path });
const button = (group: C['group'], label: string, x: number, path: string | null, action?: PanelAction, y = BUTTON_ROW): C =>
  ({ kind: 'button', group, label, x, y, path, ...(action ? { action } : {}) });

/** The controls of the panel, the ENV and effect sliders set to what `state` shows. */
export function panelControls(base: PresetBase, state: PanelState): PanelControl[] {
  const env = state.envelope === 'vca' ? 'vca_eg_' : 'eg_';
  const fxPaths = effectSliderPaths(base, state.fxPage);
  return [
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
    knob('vco', 'WAVE', 430, 130, 'vco_morph', true),
    knob('vco', 'VCO1 · VCO2', 542, KNOB_ROW_1, 'vco_mix'),
    button('vco', 'SYNC', 300, 'vco_sync'),
    button('vco', 'ENV', 560, 'vco_fm_eg'),
    fader('vco', 'VCO2', 300, 'vco_2_tune'),
    fader('vco', 'DTN', 365, 'vco_detune'),
    fader('vco', 'GLD', 430, 'vco_glide'),
    fader('vco', 'PW', 495, 'vco_pw'),
    fader('vco', 'FM', 560, 'vco_fm'),

    knob('vcf', 'CUT', 680, 112, 'lpf_cut', true),
    knob('vcf', 'RES', 800, 138, 'lpf_reson'),
    button('vcf', '12DB', 640, 'lpf_poles', undefined, 176),
    button('vcf', 'TRK', 720, 'lpf_track', undefined, 176),
    button('vcf', 'NOISE', 830, 'lpf_ffm_noise_source'),
    fader('vcf', 'CUT', 635, 'hpf_cut'),
    fader('vcf', 'RES', 700, 'hpf_reson'),
    fader('vcf', 'ENV', 770, 'lpf_cut_eg_amount'),
    fader('vcf', 'FFM', 830, 'lpf_ffm'),

    knob('out', 'LEVEL', 915, KNOB_ROW_1, 'level'),
    knob('out', 'SPREAD', 1010, KNOB_ROW_1, 'spread'),
    button('env', 'VCA', 1035, null, 'envelope'),
    fader('env', 'A', 900, `${env}a`),
    fader('env', 'D', 945, `${env}d`),
    fader('env', 'S', 990, `${env}s`),
    fader('env', 'R', 1035, `${env}r`),

    knob('fx', 'ALGO', 1252, 88, `${state.fxPage}.typ`),
    ...FX_PAGES.map(({ page, label }, i) => button('fx', label, FX_X[i]!, null, `page:${page}`)),
    ...fxPaths.map((path, i) => fader('fx', fxLabel(path, i), FX_X[i]!, path)),
  ].map(c => (c.kind === 'knob' && c.path?.endsWith('.typ') ? { ...c, path: null, action: 'algorithm' as const } : c));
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

interface DrawContext { base: PresetBase; state: PanelState; editable: boolean }

function attrs(c: PanelControl, extra: string, ctx: DrawContext): string {
  const live = c.action ? (c.action !== 'algorithm' || ctx.editable) : ctx.editable;
  return ` data-group="${c.group}"${c.path ? ` data-path="${esc(c.path)}"` : ''}${c.action ? ` data-action="${c.action}"` : ''}` +
    ` data-kind="${c.kind}"${extra}${live ? ' tabindex="0"' : ''}`;
}

function drawKnob(c: PanelControl, ctx: DrawContext): string {
  const r = c.big ? 32 : 19;
  const ring = r + 7;
  const { x, y } = c;
  const label = `<text class="pn-label" x="${x}" y="${y + ring + 16}">${esc(c.label)}</text>`;
  if (c.action === 'algorithm') {
    const typ = valueAt(ctx.base, `${ctx.state.fxPage}.typ`);
    return `<g class="pn-ctl pn-knob pn-encoder"${attrs(c, ` role="button" aria-label="Algorithm: ${esc(formatValue('.typ', typ))} (click for the next, Shift-click for the previous)"`, ctx)}>` +
      `<title>Algorithm: ${esc(formatValue('.typ', typ))}</title>` +
      `<circle class="pn-hit" cx="${x}" cy="${y}" r="${ring + 4}"/>` +
      `<circle class="pn-knob-body" cx="${x}" cy="${y}" r="${r + 3}"/>` +
      `<circle class="pn-knob-cap" cx="${x}" cy="${y}" r="${r - 4}"/>${label}</g>`;
  }
  const path = c.path!;
  const v = valueAt(ctx.base, path);
  const pos = controlPosition(path, v);
  const bipolar = paramRange(path)[0] < 0;
  const deg = -SWEEP + pos * 2 * SWEEP;
  const [ix, iy] = polar(x, y, r * 0.66, deg);
  const [ox, oy] = polar(x, y, r * 0.2, deg);
  const text = formatValue(path, v);
  return `<g class="pn-ctl pn-knob"${attrs(c, ` role="slider" aria-label="${esc(c.label)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pos * 100)}" aria-valuetext="${esc(text)}"`, ctx)}>` +
    `<title>${esc(c.label)}: ${esc(text)}</title>` +
    `<circle class="pn-hit" cx="${x}" cy="${y}" r="${ring + 4}"/>` +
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
  if (!c.path) return `<g class="pn-fader pn-empty">${frame}${label}</g>`;

  const v = valueAt(ctx.base, c.path);
  const pos = controlPosition(c.path, v);
  const bipolar = paramRange(c.path)[0] < 0;
  const capY = f1(FADER_BOTTOM - pos * len);
  const fromY = bipolar ? FADER_TOP + len / 2 : FADER_BOTTOM;
  const text = formatValue(c.path, v);
  return `<g class="pn-ctl pn-fader"${attrs(c, ` role="slider" aria-label="${esc(c.label)}" aria-orientation="vertical" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pos * 100)}" aria-valuetext="${esc(text)}"`, ctx)}>` +
    `<title>${esc(c.label)}: ${esc(text)}</title>` +
    `<rect class="pn-hit" x="${x - 20}" y="${FADER_TOP - 14}" width="40" height="${len + 28}"/>${frame}` +
    (typeof v === 'number' ? `<line class="pn-amount" x1="${x}" y1="${fromY}" x2="${x}" y2="${capY}"/>` : '') +
    `<rect class="pn-cap" x="${x - 13}" y="${f1(capY - 7)}" width="26" height="14" rx="3"/>` +
    `<line class="pn-cap-line" x1="${x - 9}" y1="${capY}" x2="${x + 9}" y2="${capY}"/>${label}</g>`;
}

function drawButton(c: PanelControl, ctx: DrawContext): string {
  const { x, y } = c;
  let lit = false;
  let value = '';
  let aria: string;
  if (c.action === 'envelope') {
    lit = ctx.state.envelope === 'vca';
    aria = ` role="button" aria-pressed="${lit}" aria-label="Show the VCA envelope on the ENV sliders"`;
  } else if (c.action?.startsWith('page:')) {
    lit = c.action === `page:${ctx.state.fxPage}`;
    aria = ` role="button" aria-pressed="${lit}" aria-label="Show the ${esc(c.label)} page on sliders 1 to 5"`;
  } else {
    const v = valueAt(ctx.base, c.path!);
    lit = isLit(c.path!, v);
    value = typeof v === 'string' ? formatValue(c.path!, v) : '';
    aria = ` role="button" aria-label="${esc(c.label)}: ${esc(formatValue(c.path!, v))}"`;
  }
  const title = value ? `${c.label}: ${value}` : c.label;
  return `<g class="pn-ctl pn-button${lit ? ' lit' : ''}"${attrs(c, aria, ctx)}>` +
    `<title>${esc(title)}</title>` +
    `<rect class="pn-hit" x="${x - 22}" y="${y - 14}" width="44" height="${value ? 58 : 46}"/>` +
    `<circle class="pn-led" cx="${x}" cy="${y}" r="10"/>` +
    `<text class="pn-label" x="${x}" y="${y + 26}">${esc(c.label)}</text>` +
    (value ? `<text class="pn-value" x="${x}" y="${y + 38}">${esc(value)}</text>` : '') + '</g>';
}

const SECTIONS: Array<{ title: string; x: number; w: number; dashed?: boolean }> = [
  { title: 'LFO 1', x: 18, w: 122 },
  { title: 'LFO 2', x: 140, w: 120, dashed: true },
  { title: 'VCO', x: 270, w: 320 },
  { title: 'VCF', x: 600, w: 260 },
  { title: 'OUT', x: 870, w: 185 },
  { title: 'FX', x: 1060, w: 225 },
];

const MODE_NAMES: Record<string, string> = { Poly: 'POLY', Mono: 'MONO', Unison: 'UNISON', _3x2: 'TRI', _2x3: 'DUO' };

function drawScreen(base: PresetBase, state: PanelState, slot: string, name: string): string {
  const page = FX_PAGES.find(p => p.page === state.fxPage)!;
  const typ = valueAt(base, `${state.fxPage}.typ`);
  const mode = MODE_NAMES[base.play_mode ?? ''] ?? (base.play_mode ?? '');
  const bpm = typeof base.bpm === 'number' ? `${Math.round(base.bpm)} BPM` : '';
  return '<g class="pn-screen">' +
    '<rect x="1072" y="36" width="150" height="112" rx="4"/>' +
    `<text class="pn-screen-small" x="1080" y="52">PRESET</text>` +
    `<text class="pn-screen-small pn-end" x="1214" y="52">${esc(mode)}</text>` +
    `<text class="pn-screen-big" x="1147" y="88">${esc(slot)}</text>` +
    (name !== slot ? `<text class="pn-screen-name" x="1147" y="106">${esc(name)}</text>` : '') +
    `<text class="pn-screen-small" x="1080" y="126">${page.label}</text>` +
    `<text class="pn-screen-small pn-end" x="1214" y="126">${esc(bpm)}</text>` +
    `<text class="pn-screen-algo" x="1147" y="141">${esc(formatValue('.typ', typ))}</text></g>`;
}

/**
 * The panel as an SVG document. Controls carry `data-path` (the setting they
 * move) or `data-action` (what they do to the panel), and `data-kind`.
 * When `editable` is false only the buttons that change the panel's view can
 * take the keyboard focus.
 */
export function renderPanel(
  base: PresetBase, state: PanelState, opts: { slot: string; name: string; editable: boolean },
): string {
  const ctx: DrawContext = { base, state, editable: opts.editable };
  const sections = SECTIONS.map(s =>
    `<path class="pn-frame${s.dashed ? ' dashed' : ''}" d="M${s.x + 6} ${H - 18}V24h${s.w - 12}V${H - 18}"/>` +
    `<text class="pn-title" x="${s.x + s.w / 2}" y="${s.title === 'FX' ? 26 : 48}">${s.title === 'FX' ? '' : s.title}</text>`,
  ).join('');
  const extras =
    `<path class="pn-frame dashed" d="M612 ${FADER_TOP - 30}h112V${H - 18}"/><text class="pn-title pn-sub" x="668" y="${FADER_TOP - 38}">HIGH PASS</text>` +
    `<path class="pn-frame" d="M882 ${BUTTON_ROW - 30}h160"/><text class="pn-title" x="950" y="${BUTTON_ROW + 6}">ENV</text>`;
  const controls = panelControls(base, state).map(c =>
    c.kind === 'knob' ? drawKnob(c, ctx) : c.kind === 'fader' ? drawFader(c, ctx) : drawButton(c, ctx),
  ).join('');
  return `<svg class="pn ${opts.editable ? 'editable' : ''}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="group" aria-label="Artemis panel">` +
    `<rect class="pn-face" x="0" y="0" width="${W}" height="${H}" rx="10"/>${sections}${extras}` +
    `${drawScreen(base, state, opts.slot, opts.name)}${controls}</svg>`;
}
