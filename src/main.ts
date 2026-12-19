import { parseSyx } from './parser';
import { presetDisplayName, sequenceKind, STYLES } from './classifier';
import { buildSyx, isCompleteBank } from './sysex-builder';
import { resolveBankTarget } from './bank-target';
import { MOD_SOURCES } from './schema';
import { paramKind, paramRange, applyParamEdit } from './params';
import { fxAlgorithmKey } from './fx';
import {
  createLibraryBank, uniqueBankName, bankNameFromFile, receivedBankName, pruneWorkspace,
  setStars, setStyle, presetStyle, bankSummary, matchesFilter,
  setOrigin, setBankOrigin, presetSource, packNames, ORIGINS,
  buildManifest, restoreFromManifest, MANIFEST_FILE,
  machineCopy, isReceivedBankName, machineLetter,
} from './library';
import type { LibraryBank, PresetMeta, PresetOrigin, PresetSource, Workspace } from './library';
import { markFromPack } from './pack';
import { stepSlot } from './navigation';
import { isSaveShortcut, isUndoShortcut, isRevertShortcut, isDuplicateShortcut } from './shortcuts';
import { duplicateInBank } from './duplicate';
import { BANK_SETTLE_MS } from './program';
import { createHistory, recordEdit, undo, revert, markSaved, isSaved } from './history';
import type { EditHistory } from './history';
import { ccForParam } from './cc';
import { renderPanel, nextChoice, controlPosition, valueAtPosition, dragPosition, keepsModSource, defaultValue } from './panel';
import { parseModPath, modAmount, applyModEdit, hasRouting } from './modmatrix';
import type { PanelState } from './panel';
import { browserWarning } from './browser';
import { planUpdate, applyUpdate, isLossy, updateSummary } from './sync';
import type { UpdatePlan, SlotRef } from './sync';
import { loadBanks, saveBank, removeBank, loadWorkspace, saveWorkspace, requestPersistence } from './library-store';
import {
  initMidi, initMidiCallbacks, toggleListen, startListening, stopListening, clearMidiBuffer,
  populateMidiPorts, isListening, selectOutputPort, sendPreset, sendBank, recallPreset, sendControlChange, updateMidiDots,
} from './midi';
import type { ArtemisPreset, BankLetter, BankSource, ViewName, ModSource, PresetBase } from './types';
// JSZip is loaded from CDN via index.html script tag
declare const JSZip: any; // eslint-disable-line @typescript-eslint/no-explicit-any

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------
const BANKS: Partial<Record<BankLetter, ArtemisPreset[]>> = {};
const BANK_SOURCE: Partial<Record<BankLetter, BankSource>> = {};
const BANK_LETTERS: BankLetter[] = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

let activeBank: BankLetter | null = null;
let activePresetIdx = 0;
let currentView: ViewName = 'panel';
let compareSelection: number[] = [];
let sortCol: number | null = null;
let sortDir = 1;
let filterMode: string | null = null;
let activeModTab: ModSource = 'mod_wheel';
/** The modulation source whose amounts the panel view shows, if any. */
let panelState: PanelState = { modSource: null };
const DIRTY_BANKS = new Set<BankLetter>();
const DIRTY_PRESETS = new Set<string>(); // keys: "A:3"

// Library: named banks kept in the browser. A tab listed in `workspace` shows
// a library bank (BANKS[letter] is that bank's own preset array); the others
// show their factory bank.
const LIBRARY = new Map<string, LibraryBank>();
let workspace: Workspace = {};
let libraryError: string | null = null;
/** Set while the guided backup of the whole machine is running: the banks received so far. */
let backupReceived: Set<BankLetter> | null = null;

/** The edits made to each preset in this session, for Cmd+Z and Cmd+0. */
const HISTORIES = new WeakMap<ArtemisPreset, EditHistory>();
function historyOf(p: ArtemisPreset): EditHistory {
  let h = HISTORIES.get(p);
  if (!h) HISTORIES.set(p, h = createHistory());
  return h;
}
/** The presets of these banks are saved as they are now: Cmd+0 comes back to this. */
function markHistoriesSaved(presets: Array<ArtemisPreset | undefined>): void {
  for (const p of presets) { const h = p && HISTORIES.get(p); if (h) markSaved(h, p!); }
}

function clearDirtyBank(letter: BankLetter): void {
  DIRTY_BANKS.delete(letter);
  for (const k of DIRTY_PRESETS) { if (k.startsWith(`${letter}:`)) DIRTY_PRESETS.delete(k); }
}

/** Edits are no longer pending once they have gone to the Artemis or into a downloaded file. */
function markBanksSaved(letters: BankLetter[]): void {
  for (const l of letters) markHistoriesSaved(BANKS[l] ?? []);
  letters.forEach(clearDirtyBank);
  renderBankTabs();
  renderSidebar();
}

function markPresetSent(letter: BankLetter, slot: number): void {
  markHistoriesSaved([BANKS[letter]?.[slot]]);
  DIRTY_PRESETS.delete(`${letter}:${slot}`);
  if (![...DIRTY_PRESETS].some(k => k.startsWith(`${letter}:`))) DIRTY_BANKS.delete(letter);
  renderBankTabs();
  renderSidebar();
}

// ---------------------------------------------------------------------------
// Constants / lookup tables
// ---------------------------------------------------------------------------
const MODES: Record<string, string> = {
  Poly: 'POLY', Mono: 'MONO', Unison: 'UNI', _3x2: 'TRI', _2x3: 'DUO',
};

const SECTIONS = [
  { id: 'vco', t: 'VCO — Oscillators',   c: 'var(--c-vco)',    k: ['vco_morph','vco_mix','vco_sub_noise','vco_sync','vco_1_tune','vco_2_tune','vco_detune','vco_glide','vco_pw','vco_fm','vco_fm_eg'] },
  { id: 'lpf', t: 'VCF — Low Pass',       c: 'var(--c-vcf)',    k: ['lpf_cut','lpf_reson','lpf_poles','lpf_track','lpf_cut_eg_amount','lpf_ffm','lpf_ffm_noise_source'] },
  { id: 'hpf', t: 'VCF — High Pass',      c: 'var(--c-vcf)',    k: ['hpf_cut','hpf_reson'] },
  { id: 'vca', t: 'Env — Amplitude',      c: 'var(--c-env)',    k: ['vca_eg_a','vca_eg_d','vca_eg_s','vca_eg_r'] },
  { id: 'eg',  t: 'Env — Filter/FM',      c: 'var(--c-env)',    k: ['eg_a','eg_d','eg_s','eg_r'] },
  { id: 'lfo1',t: 'LFO 1',               c: 'var(--c-lfo)',    k: ['lfo_1_rate','lfo_1_fade','lfo_1_wave','lfo_1_vco_target','lfo_1_vco_amount','lfo_1_vcf_amount'] },
  { id: 'lfo2',t: 'LFO 2',               c: 'var(--c-lfo)',    k: ['lfo_2_rate','lfo_2_xmod','lfo_2_wave','lfo_2_sync_mode','lfo_2_morph_amount','lfo_2_vco_1_pw_amount'] },
  { id: 'gl',  t: 'Global',              c: 'var(--c-global)', k: ['play_mode','legato','glide','drive_mode','spread','level','bpm','instability_depth','amp_velocity'] },
];

const FX_SECTIONS = [
  { id: 'distortions', t: 'FX — Distortion', c: 'var(--c-fx)' },
  { id: 'modulations', t: 'FX — Modulation', c: 'var(--c-fx)' },
  { id: 'delays',      t: 'FX — Delay',      c: 'var(--c-fx)' },
  { id: 'reverbs',     t: 'FX — Reverb',     c: 'var(--c-fx)' },
];

const NAMES: Record<string, string> = {
  vco_morph:'Wave/Morph', vco_mix:'VCO Mix', vco_sub_noise:'Sub/Noise', vco_sync:'Sync',
  vco_1_tune:'VCO1 Tune', vco_2_tune:'VCO2 Tune', vco_detune:'Detune', vco_glide:'Glide', vco_pw:'Pulse Width',
  vco_fm:'FM Amount', vco_fm_eg:'FM→Env', lpf_cut:'Cutoff', lpf_reson:'Resonance',
  lpf_poles:'12dB', lpf_track:'Key Track', lpf_cut_eg_amount:'Env Amount', lpf_ffm:'Filter FM',
  lpf_ffm_noise_source:'FFM Noise', hpf_cut:'Cutoff', hpf_reson:'Resonance',
  vca_eg_a:'Attack', vca_eg_d:'Decay', vca_eg_s:'Sustain', vca_eg_r:'Release',
  eg_a:'Attack', eg_d:'Decay', eg_s:'Sustain', eg_r:'Release',
  lfo_1_rate:'Rate', lfo_1_fade:'Fade In', lfo_1_wave:'Wave', lfo_1_vco_target:'VCO Target',
  lfo_1_vco_amount:'VCO Amt', lfo_1_vcf_amount:'VCF Amt', lfo_2_rate:'Rate', lfo_2_xmod:'X-Mod',
  lfo_2_wave:'Wave', lfo_2_sync_mode:'Sync', lfo_2_morph_amount:'Wave Amt', lfo_2_vco_1_pw_amount:'PW Amt',
  play_mode:'Play Mode', legato:'Legato', glide:'Glide', drive_mode:'Drive', spread:'Spread',
  level:'Level', bpm:'BPM', instability_depth:'Instability', amp_velocity:'Amp Vel',
  typ:'Algorithm', mix:'Mix', gain:'Gain', decimator_frequency:'Rate', decimator_bitcrush:'Bits',
  depth:'Depth', feedback:'Feedback', speed:'Speed', width:'Width', time:'Time',
  left_time:'L Time', right_time:'R Time', offset:'Offset', damping:'Damping', pan:'Pan',
  mod_frequency:'Mod Freq', mod_depth:'Mod Depth', phase_shift:'Phase', notch:'Notch',
  pitch_left:'Pitch L', pitch_right:'Pitch R', pre_delay:'Pre-Delay', size:'Size',
  decay:'Decay', pitch:'Pitch', grains:'Grains', grain_size:'Grain Size', detune:'Detune',
  length:'Length', envelope:'Envelope', repeats:'Repeats', probability:'Prob', bpm_sync:'BPM Sync',
};

const MOD_LABELS: Record<ModSource, string> = {
  mod_wheel: 'Mod Wheel', velocity: 'Velocity', aftertouch: 'Aftertouch', cc_74: 'CC74', key_track: 'Key Track',
  lfo_1: 'LFO 1', lfo_2: 'LFO 2', vca_eg: 'Amp Env', eg: 'Filter Env',
};

/** Shown but not editable: the type the machine expects (integer or fraction) is not established. */
const READ_ONLY_PARAMS = new Set(['vco_1_tune']);

const KNOWN_ENUM_VALUES: Record<string, string[]> = {
  play_mode: ['Poly', 'Mono', 'Unison', '_3x2', '_2x3'],
};

/** Choices for an enum parameter: every value it takes across the loaded banks. */
function getEnumOptions(path: string): string[] {
  if (KNOWN_ENUM_VALUES[path]) return KNOWN_ENUM_VALUES[path]!;
  const keys = path.split('.');
  const seen = new Set<string>();
  for (const l of BANK_LETTERS) {
    for (const p of BANKS[l] ?? []) {
      let v: unknown = p?.base;
      for (const k of keys) v = (v as Record<string, unknown> | undefined)?.[k];
      if (typeof v === 'string') seen.add(v);
    }
  }
  return [...seen].sort();
}

function escHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = fileName; a.click();
  URL.revokeObjectURL(url);
}

// ---------------------------------------------------------------------------
// Library — which bank a tab shows, and keeping it saved
// ---------------------------------------------------------------------------
function tabLibraryBank(letter: BankLetter | null): LibraryBank | undefined {
  const id = letter ? workspace[letter] : undefined;
  return id ? LIBRARY.get(id) : undefined;
}

function metaFor(letter: BankLetter | null, slot: number): PresetMeta | undefined {
  return tabLibraryBank(letter)?.meta[slot] ?? undefined;
}

const ORIGIN_LABELS: Record<PresetOrigin, string> = { factory: 'Factory', personal: 'Personal', purchased: 'Purchased' };
const ORIGIN_BADGES: Record<PresetOrigin, string> = { factory: 'F', personal: 'P', purchased: '$' };

/** Where the preset in a tab's slot comes from; a tab outside the library shows a bundled factory bank. */
function sourceFor(letter: BankLetter | null, slot: number): PresetSource {
  const bank = tabLibraryBank(letter);
  if (bank) return presetSource(bank, slot);
  return { origin: letter && BANKS[letter] ? 'factory' : null, pack: null };
}

/** "Purchased · Creatures (Limbic Bits)", "Factory", or '' when unknown. */
function sourceLabel(source: { origin?: PresetOrigin | null; pack?: string | null }): string {
  if (!source.origin) return '';
  return ORIGIN_LABELS[source.origin] + (source.pack ? ` · ${source.pack}` : '');
}

/** Ask which pack a purchased sound comes from; '' when the user gives none. */
function askPackName(suggestion: string): string {
  return prompt('Name of the sound pack (optional), e.g. Creatures (Limbic Bits)', suggestion)?.trim() ?? '';
}

/** The origin menu lists the three origins, then one entry per pack name in use. */
function refreshOriginFilter(): void {
  const sel = document.getElementById('originFilter') as HTMLSelectElement | null;
  if (!sel) return;
  const previous = sel.value;
  sel.innerHTML = '<option value="">Any origin</option>' +
    ORIGINS.map(o => `<option value="${o}">${ORIGIN_LABELS[o]}</option>`).join('') +
    packNames([...LIBRARY.values()]).map(n => `<option value="pack:${escHtml(n)}">${escHtml(n)}</option>`).join('');
  sel.value = previous;
  if (sel.value !== previous) sel.value = '';
}

function libraryNames(except?: LibraryBank): string[] {
  return [...LIBRARY.values()].filter(b => b !== except).map(b => b.name);
}

const pendingSaves = new Map<string, ReturnType<typeof setTimeout>>();

/** Save a library bank shortly after its last change (sliders fire many edits). */
function persist(bank: LibraryBank): void {
  bank.updatedAt = new Date().toISOString();
  clearTimeout(pendingSaves.get(bank.id));
  pendingSaves.set(bank.id, setTimeout(() => {
    pendingSaves.delete(bank.id);
    saveBank(bank).then(() => { libraryError = null; }, reportLibraryError);
  }, 400));
}

/** Save at once the banks waiting for their delayed save: the page is being hidden or closed. */
function flushSaves(): void {
  for (const [id, timer] of pendingSaves) {
    clearTimeout(timer);
    pendingSaves.delete(id);
    const bank = LIBRARY.get(id);
    if (bank) saveBank(bank).then(() => { libraryError = null; }, reportLibraryError);
  }
}

function reportLibraryError(e: unknown): void {
  libraryError = e instanceof Error ? e.message : String(e);
  console.warn('Artemis Explorer: library storage failed', e);
}

/** Keep `presets` as a new library bank, shown in no tab. */
function createInLibrary(name: string, presets: ArtemisPreset[]): LibraryBank {
  const bank = createLibraryBank(crypto.randomUUID(), uniqueBankName(name, libraryNames()), presets, new Date());
  LIBRARY.set(bank.id, bank);
  persist(bank);
  requestPersistence();
  return bank;
}

/** Put `presets` in a tab as a new library bank. */
function addToLibrary(letter: BankLetter, name: string, presets: ArtemisPreset[]): LibraryBank {
  const bank = createInLibrary(name, presets);
  showLibraryBank(letter, bank);
  return bank;
}

/**
 * A bank exported again by the Artemis updates the copy the library has of
 * it: stars, styles and origins stay on the presets still there. Returns the
 * line to show, or null when there is no copy (or the user keeps both).
 */
function updateMachineCopy(letter: BankLetter, presets: ArtemisPreset[]): string | null {
  const copy = machineCopy([...LIBRARY.values()], letter);
  if (!copy) return null;
  const plan = planUpdate(copy, presets);
  if (isLossy(plan) && !confirm(updateQuestion(copy, letter, plan))) return null;
  const now = new Date();
  const tabs = tabsShowing(copy);
  applyUpdate(copy, presets, plan, now);
  copy.machineBank = letter;
  if (isReceivedBankName(copy.name)) copy.name = uniqueBankName(receivedBankName(letter, now), libraryNames(copy));
  for (const tab of tabs) { BANKS[tab] = copy.presets; clearDirtyBank(tab); }
  showLibraryBank(letter, copy);
  persist(copy);
  return `Bank ${letter} updated in the library: <span class="count">${escHtml(updateSummary(plan))}</span>.`;
}

function updateQuestion(copy: LibraryBank, letter: BankLetter, plan: UpdatePlan): string {
  const list = (title: string, refs: SlotRef[]) => refs.length
    ? `\n${title}\n` + refs.slice(0, 8).map(r => `  • ${letter}${r.slot + 1} ${r.name ?? '(unnamed)'}`).join('\n') +
      (refs.length > 8 ? `\n  … and ${refs.length - 8} more` : '') + '\n'
    : '';
  return `Bank ${letter} received. Update "${copy.name}" in the library?\n` +
    list('Replaced by the version on the Artemis:', plan.edited) +
    list('No longer on the Artemis, removed from this bank:', plan.removed) +
    '\nOK: update (stars, styles and origins are kept).\nCancel: keep that bank as it is and add the received one as a new bank.';
}

function showLibraryBank(letter: BankLetter, bank: LibraryBank): void {
  BANKS[letter] = bank.presets;
  BANK_SOURCE[letter] = 'user';
  workspace[letter] = bank.id;
  saveWorkspace(workspace);
}

/**
 * The library bank behind a tab, creating it when the tab still shows a
 * factory bank: anything edited or rated has to live somewhere it is saved.
 */
function ensureInLibrary(letter: BankLetter): LibraryBank | undefined {
  const existing = tabLibraryBank(letter);
  if (existing) return existing;
  const presets = BANKS[letter];
  if (!presets) return undefined;
  const bank = addToLibrary(letter, `Factory ${letter}`, presets);
  setBankOrigin(bank, 'factory');
  return bank;
}

async function restoreLibrary(): Promise<void> {
  try {
    for (const bank of await loadBanks()) LIBRARY.set(bank.id, bank);
  } catch (e) { reportLibraryError(e); }
  workspace = pruneWorkspace(loadWorkspace(), [...LIBRARY.keys()]);
  for (const letter of BANK_LETTERS) {
    const bank = tabLibraryBank(letter);
    if (bank) { BANKS[letter] = bank.presets; BANK_SOURCE[letter] = 'user'; }
  }
  refreshOriginFilter();
  renderBankTabs();
  renderSidebar();
  renderView();
}

const EMPTY_SVG = '<svg width="80" height="80" viewBox="0 0 80 80" fill="none"><path d="M40 8L12 68h56L40 8z" stroke="#fff" stroke-width="1" fill="none"/><circle cx="40" cy="32" r="2" fill="#fff"/><circle cx="30" cy="52" r="1.5" fill="#fff"/><circle cx="50" cy="52" r="1.5" fill="#fff"/><line x1="40" y1="32" x2="30" y2="52" stroke="#fff" stroke-width=".5"/><line x1="40" y1="32" x2="50" y2="52" stroke="#fff" stroke-width=".5"/><line x1="30" y1="52" x2="50" y2="52" stroke="#fff" stroke-width=".5"/></svg>';

// ---------------------------------------------------------------------------
// Table column definitions
// ---------------------------------------------------------------------------
const TABLE_COLS = [
  { k: '_num',   l: '#',       fn: (_: ArtemisPreset, i: number) => String(i + 1).padStart(2, '0'), num: false },
  { k: '_name',  l: 'Name',    fn: (p: ArtemisPreset, i: number) => presetDisplayName(p, activeBank ?? 'A', i), num: false },
  { k: '_stars', l: '★',     fn: (_: ArtemisPreset, i: number) => '★'.repeat(metaFor(activeBank, i)?.stars ?? 0), num: false },
  { k: '_style', l: 'Style', fn: (p: ArtemisPreset, i: number) => presetStyle(p, metaFor(activeBank, i)), num: false },
  { k: '_origin', l: 'Origin', fn: (_: ArtemisPreset, i: number) => sourceLabel(sourceFor(activeBank, i)) || '—', num: false },
  { k: 'play_mode', l: 'Mode', fn: (p: ArtemisPreset) => MODES[(p.base?.play_mode ?? '')] ?? (p.base?.play_mode ?? ''), num: false },
  { k: 'vco_morph', l: 'Wave', fn: (p: ArtemisPreset) => p.base?.vco_morph, num: true },
  { k: 'vco_pw',    l: 'PW',   fn: (p: ArtemisPreset) => p.base?.vco_pw, num: true },
  { k: 'lpf_cut',   l: 'Cut',  fn: (p: ArtemisPreset) => p.base?.lpf_cut, num: true },
  { k: 'lpf_reson', l: 'Res',  fn: (p: ArtemisPreset) => p.base?.lpf_reson, num: true },
  { k: 'lpf_cut_eg_amount', l: 'Env→Cut', fn: (p: ArtemisPreset) => p.base?.lpf_cut_eg_amount, num: true },
  { k: 'vca_eg_a', l: 'VCA A', fn: (p: ArtemisPreset) => p.base?.vca_eg_a, num: true },
  { k: 'vca_eg_d', l: 'VCA D', fn: (p: ArtemisPreset) => p.base?.vca_eg_d, num: true },
  { k: 'vca_eg_s', l: 'VCA S', fn: (p: ArtemisPreset) => p.base?.vca_eg_s, num: true },
  { k: 'vca_eg_r', l: 'VCA R', fn: (p: ArtemisPreset) => p.base?.vca_eg_r, num: true },
  { k: 'dist_t', l: 'Dist',   fn: (p: ArtemisPreset) => p.base?.distortions?.typ ?? '—', num: false },
  { k: 'dist_m', l: 'D.Mix',  fn: (p: ArtemisPreset) => p.base?.distortions?.mix, num: true },
  { k: 'mod_t',  l: 'Mod',    fn: (p: ArtemisPreset) => p.base?.modulations?.typ ?? '—', num: false },
  { k: 'mod_m',  l: 'M.Mix',  fn: (p: ArtemisPreset) => p.base?.modulations?.mix, num: true },
  { k: 'del_t',  l: 'Delay',  fn: (p: ArtemisPreset) => p.base?.delays?.typ ?? '—', num: false },
  { k: 'del_m',  l: 'Dl.Mix', fn: (p: ArtemisPreset) => p.base?.delays?.mix, num: true },
  { k: 'rev_t',  l: 'Reverb', fn: (p: ArtemisPreset) => p.base?.reverbs?.typ ?? '—', num: false },
  { k: 'rev_m',  l: 'R.Mix',  fn: (p: ArtemisPreset) => p.base?.reverbs?.mix, num: true },
];

// ---------------------------------------------------------------------------
// Formatting helpers
// ---------------------------------------------------------------------------
function fmt(v: unknown): string {
  if (typeof v === 'boolean') return v ? 'ON' : 'OFF';
  if (typeof v === 'string') return v;
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : (v * 100).toFixed(1) + '%';
  return String(v);
}
/** BPM is a plain number, not a 0..1 amount. */
function fmtParam(key: string, v: unknown): string {
  return key === 'bpm' && typeof v === 'number' ? v.toFixed(1) : fmt(v);
}
function isZero(v: unknown): boolean {
  return (typeof v === 'number' && Math.abs(v) < 0.001) || v === false || v === 'Off';
}
function pct(v: unknown): number {
  return typeof v === 'number' ? Math.min(Math.abs(v) * 100, 100) : 0;
}
function midiNote(n: number): string {
  const ns = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
  return (ns[n % 12] ?? '') + (Math.floor(n / 12) - 1);
}

/**
 * One parameter line. `path` locates the value inside `base` (`delays.bbd.time`
 * for effect settings); `null` makes the line read-only.
 */
function paramRow(key: string, val: unknown, color: string, path: string | null = key): string {
  const name = NAMES[key] ?? key.replace(/_/g, ' ');
  if (path !== null && !READ_ONLY_PARAMS.has(path)) {
    const kind = paramKind(path, val);
    let control: string;
    if (kind === 'boolean') {
      const bval = !!val;
      control = `<button class="toggle-btn${bval ? ' on' : ''}" onclick="setParam('${path}','${!bval}')">${bval ? 'ON' : 'OFF'}</button>`;
    } else if (kind === 'enum') {
      const opts = getEnumOptions(path)
        .map(o => `<option value="${escHtml(o)}"${o === val ? ' selected' : ''}>${escHtml(o)}</option>`)
        .join('');
      control = `<select class="param-select" onchange="setParam('${path}',this.value)">${opts}</select>`;
    } else if (path === 'bpm') {
      control = `<input type="number" class="param-num" min="60" max="300" step="1" value="${Math.round(Number(val ?? 120))}" oninput="setParam('${path}',this.value)">`;
    } else {
      const n = Number(val ?? 0);
      const [lo, hi] = paramRange(path);
      control = `<input type="range" class="param-slider" min="${Math.min(lo, n)}" max="${Math.max(hi, n)}" step="0.001" value="${n.toFixed(3)}" oninput="setParam('${path}',this.value)">`;
    }
    return `<div class="pr"><div class="pr-n">${name}</div>${control}<div class="pr-v" id="pv-${path}">${fmtParam(key, val)}</div></div>`;
  }
  const f = fmtParam(key, val);
  const isNum = typeof val === 'number';
  const cls = typeof val === 'string' ? 'str' : (val === true ? 'on' : (isZero(val) ? 'zero' : ''));
  const bar = isNum ? `<div class="pr-bar"><div class="pr-fill" style="width:${pct(val)}%;background:${color}"></div></div>` : '';
  return `<div class="pr"><div class="pr-n">${name}</div>${bar}<div class="pr-v ${cls}">${f}</div></div>`;
}

// ---------------------------------------------------------------------------
// Bank tabs
// ---------------------------------------------------------------------------
function renderBankTabs(): void {
  const el = document.getElementById('bankTabs');
  if (!el) return;
  el.innerHTML = BANK_LETTERS.map(l => {
    const loaded = !!BANKS[l], src = BANK_SOURCE[l];
    const isDirty = DIRTY_BANKS.has(l);
    const badge = isDirty
      ? `<span class="src-badge dirty">●</span>`
      : src ? `<span class="src-badge ${src}">${src === 'factory' ? 'F' : 'U'}</span>`
      : '';
    const title = tabLibraryBank(l)?.name ?? (loaded ? `Factory ${l}` : '');
    return `<div class="bank-tab ${l === activeBank ? 'active' : ''} ${loaded ? 'loaded' : ''} ${src ?? ''}" title="${escHtml(title)}" onclick="chooseBank('${l}')">${l}${badge}</div>`;
  }).join('');
}

// ---------------------------------------------------------------------------
// Bank / preset switching
// ---------------------------------------------------------------------------
/** The user picks a bank: with Follow on, the Artemis goes to it too (first preset, as shown here). */
function chooseBank(letter: BankLetter): void {
  switchBank(letter);
  lastCcSent = '';
  recallActivePreset(true);
}

function switchBank(letter: BankLetter): void {
  activeBank = letter;
  activePresetIdx = 0;
  compareSelection = [];
  filterMode = null;
  sortCol = null;
  sortDir = 1;
  renderBankTabs();
  renderSidebar();
  renderView();
}

// ---------------------------------------------------------------------------
// Sidebar
// ---------------------------------------------------------------------------
function renderSidebar(): void {
  const list = document.getElementById('presetList');
  if (!list) return;
  const bankNameEl = document.getElementById('bankName');
  if (bankNameEl) {
    bankNameEl.textContent = !activeBank || !BANKS[activeBank] ? ''
      : tabLibraryBank(activeBank)?.name ?? `Factory ${activeBank} (not in library)`;
  }
  if (!activeBank || !BANKS[activeBank]) { list.innerHTML = ''; return; }
  const presets = BANKS[activeBank]!;
  const query = (document.getElementById('search') as HTMLInputElement | null)?.value.toLowerCase() ?? '';
  const filter = currentFilter();
  list.innerHTML = presets.map((p, i) => {
    const b = p.base ?? {};
    const meta = metaFor(activeBank, i);
    const name = presetDisplayName(p, activeBank!, i);
    const mode = MODES[b.play_mode ?? ''] ?? b.play_mode ?? '?';
    const style = presetStyle(p, meta);
    const source = sourceFor(activeBank, i);
    const origin = source.origin;
    const seq = sequenceKind(p);
    if (!matchesFilter(p, meta, filter, source)) return '';
    if (query && ![name, mode, style, source.pack ?? ''].some(t => t.toLowerCase().includes(query))) return '';
    const isActive = i === activePresetIdx;
    const isCompare = compareSelection.includes(i);
    const isDirtyPreset = DIRTY_PRESETS.has(`${activeBank}:${i}`);
    const bars = [b.lpf_cut ?? 0, b.lpf_reson ?? 0, b.vca_eg_a ?? 0, b.vca_eg_r ?? 0];
    const miniHtml = '<div class="preset-mini-bars">' +
      bars.map(v => `<div class="preset-mini-bar" style="height:${Math.max(2, v * 14)}px;background:${v > 0.5 ? '#fff' : '#333'}"></div>`).join('') +
      '</div>';
    const dirtyDot = isDirtyPreset ? '<span class="preset-dirty">●</span>' : '';
    return `<div class="preset-item ${isActive ? 'active' : ''} ${isCompare ? 'compare-selected' : ''}" data-slot="${i}" onclick="selectPreset(${i})" oncontextmenu="toggleCompare(event,${i})"><div class="preset-num">${String(i + 1).padStart(2, '0')}</div><div class="preset-label">${escHtml(name)}${dirtyDot}<div class="preset-style">${escHtml(style)}${seq ? ` · ${seq === 'Arp' ? 'ARP' : 'SEQ'}` : ''}${meta?.stars ? ` <span class="preset-stars">${'★'.repeat(meta.stars)}</span>` : ''}</div></div>${miniHtml}${origin ? `<div class="preset-origin ${origin}" title="${escHtml(sourceLabel(source))}">${ORIGIN_BADGES[origin]}</div>` : ''}<div class="preset-mode-badge">${mode}</div></div>`;
  }).join('');
}

function currentFilter(): { minStars: number; style: string; origin?: PresetOrigin; pack?: string } {
  const value = (id: string) => (document.getElementById(id) as HTMLSelectElement | null)?.value ?? '';
  const chosen = value('originFilter');
  const origin = ORIGINS.find(o => o === chosen);
  return {
    minStars: Number(value('starFilter')) || 0, style: value('styleFilter'),
    ...(origin ? { origin } : {}),
    ...(chosen.startsWith('pack:') ? { pack: chosen.slice(5) } : {}),
  };
}

function filterList(): void {
  renderSidebar();
  if (currentView === 'table') renderTable();
}

// ---------------------------------------------------------------------------
// Follow: selecting a preset here recalls the same bank and slot on the Artemis
// ---------------------------------------------------------------------------
const FOLLOW_KEY = 'artemis-explorer.follow';
let follow: { on: boolean; channel: number } = { on: false, channel: 1 };
try {
  const saved = JSON.parse(localStorage.getItem(FOLLOW_KEY) ?? 'null') as Partial<typeof follow> | null;
  if (saved) follow = { on: saved.on === true, channel: Number(saved.channel) >= 1 && Number(saved.channel) <= 16 ? Number(saved.channel) : 1 };
} catch { /* keep the defaults */ }

function saveFollow(): void {
  try { localStorage.setItem(FOLLOW_KEY, JSON.stringify(follow)); } catch { /* not worth an error */ }
}

function initFollowControls(): void {
  const box = document.getElementById('followCheck') as HTMLInputElement | null;
  const sel = document.getElementById('followChannel') as HTMLSelectElement | null;
  if (box) box.checked = follow.on;
  if (sel) {
    sel.innerHTML = Array.from({ length: 16 }, (_, i) => `<option value="${i + 1}">CH ${i + 1}</option>`).join('');
    sel.value = String(follow.channel);
  }
}

function selectArtemisOutput(): void {
  const sel = document.getElementById('midiOutputSelect') as HTMLSelectElement | null;
  if (!sel || sel.value) return;
  const artemis = Array.from(sel.options).find(o => o.value && /artemis/i.test(o.textContent ?? ''));
  if (artemis) { sel.value = artemis.value; selectOutputPort(artemis.value); }
}

function setFollow(on: boolean): void {
  follow.on = on;
  saveFollow();
  if (on) recallActivePreset(true);
}

function setFollowChannel(value: string): void {
  const channel = Number(value);
  if (!(channel >= 1 && channel <= 16)) return;
  follow.channel = channel;
  saveFollow();
}

/** The machine bank is the one the tab's bank is the copy of; a bank with no such link stands for its tab. */
function recallActivePreset(selectBank = false): void {
  if (!follow.on || !activeBank || !BANKS[activeBank]?.[activePresetIdx]) return;
  selectArtemisOutput();
  const copy = tabLibraryBank(activeBank);
  recallPreset((copy && machineLetter(copy)) ?? activeBank, activePresetIdx, follow.channel, selectBank);
}

/** With Follow on, an edit goes to the Artemis as a CC, when one carries that setting. */
let lastCcSent = '';
function followEdit(base: PresetBase, path: string): void {
  if (!follow.on) return;
  const message = ccForParam(base, path);
  if (!message) return;
  const key = `${follow.channel}:${message[0]}:${message[1]}`;
  if (key === lastCcSent) return; // a slider reports many moves within one CC step
  lastCcSent = key;
  selectArtemisOutput();
  sendControlChange(message[0], message[1], follow.channel);
}

function selectPreset(i: number): void {
  activePresetIdx = i;
  lastCcSent = '';
  recallActivePreset();
  renderSidebar();
  if (currentView === 'detail') renderDetail();
  else if (currentView === 'panel') renderPanelView();
  else document.querySelectorAll('table.data tr').forEach((tr, idx) => {
    if (idx > 0) tr.classList.toggle('active', idx - 1 === i);
  });
}

function toggleCompare(e: MouseEvent, i: number): void {
  e.preventDefault();
  const idx = compareSelection.indexOf(i);
  if (idx >= 0) compareSelection.splice(idx, 1);
  else if (compareSelection.length < 3) compareSelection.push(i);
  renderSidebar();
  if (currentView === 'compare') renderCompare();
}

// ---------------------------------------------------------------------------
// View routing
// ---------------------------------------------------------------------------
function switchView(v: ViewName): void {
  currentView = v;
  document.querySelectorAll('.view-tab').forEach(t => {
    t.classList.toggle('active', (t as HTMLElement).dataset['view'] === v);
  });
  renderView();
}

function renderView(): void {
  const area = document.getElementById('contentArea');
  if (!area) return;
  if (!activeBank || !BANKS[activeBank]) {
    area.innerHTML = `<div class="empty-state">${EMPTY_SVG}<h3>No bank loaded</h3><p>Click "Load .syx" to import your own bank, "Load Factory" to fetch the factory default for Bank ${activeBank ?? '?'}, or drag and drop a .syx file onto this window.</p></div>`;
    return;
  }
  if (currentView === 'detail') renderDetail();
  else if (currentView === 'panel') renderPanelView();
  else if (currentView === 'table') renderTable();
  else renderCompare();
}

// ---------------------------------------------------------------------------
// Detail view
// ---------------------------------------------------------------------------
/** Name, stars, style and origin of the selected preset: the top of the Detail and Panel views. */
function presetHeader(p: ArtemisPreset, letter: BankLetter): string {
  const b = p.base ?? {};
  const name = presetDisplayName(p, letter, activePresetIdx);
  const mode = MODES[b.play_mode ?? ''] ?? b.play_mode ?? '';

  const titleHtml = `<input class="detail-name-input" type="text" value="${escHtml(p.name ?? '')}" placeholder="${escHtml(name)}" title="Preset name" oninput="setPresetName(this.value)">`;
  const meta = metaFor(letter, activePresetIdx);
  const stars = meta?.stars ?? 0;
  const starsHtml = '<div class="stars" title="Rate this preset — click the current rating again to clear it">' +
    [1, 2, 3, 4, 5].map(n => `<span class="star${n <= stars ? ' on' : ''}" onclick="setPresetStars(${n})">★</span>`).join('') +
    '</div>';
  const styleHtml = `<select class="style-select" title="Style" onchange="setPresetStyle(this.value)">` +
    `<option value="">Auto · ${escHtml(presetStyle(p, null))}</option>` +
    STYLES.map(s => `<option value="${escHtml(s)}"${meta?.style === s ? ' selected' : ''}>${escHtml(s)}</option>`).join('') +
    '</select>';
  const bankSource = tabLibraryBank(letter) ?? { origin: 'factory' as PresetOrigin };
  const originHtml = `<select class="style-select" title="Origin" onchange="setPresetOrigin(this.value)">` +
    `<option value="">${bankSource.origin ? `Bank · ${escHtml(sourceLabel(bankSource))}` : 'Origin unknown'}</option>` +
    ORIGINS.map(o => `<option value="${o}"${meta?.origin === o ? ' selected' : ''}>${escHtml(meta?.origin === o ? sourceLabel(meta) : ORIGIN_LABELS[o])}</option>`).join('') +
    '</select>';
  const seqKind = sequenceKind(p);
  const seqNote = seqKind ? ` · ${seqKind === 'Arp' ? 'Arpeggio' : 'Sequence'} stored` : '';
  return `<div class="detail-header"><div class="detail-header-row">${titleHtml}${starsHtml}${styleHtml}${originHtml}</div><div class="detail-subtitle" id="detailSubtitle">${mode} · BPM ${(b.bpm ?? 120).toFixed(0)} · Drive: ${b.drive_mode ?? 'Off'} ${seqNote} · Right-click presets in sidebar to compare</div></div>`;
}

function renderDetail(): void {
  const area = document.getElementById('contentArea');
  if (!area || !activeBank) return;
  const p = BANKS[activeBank]?.[activePresetIdx];
  if (!p) return;
  const b = p.base ?? {};
  let html = presetHeader(p, activeBank) + '<div class="detail-grid">';

  for (const s of SECTIONS) {
    let rows = '';
    for (const k of s.k) {
      const val = (b as Record<string, unknown>)[k];
      if (val !== undefined) rows += paramRow(k, val, s.c);
    }
    const cnt = s.k.filter(k => (b as Record<string, unknown>)[k] !== undefined).length;
    html += `<div class="card"><div class="card-head open" onclick="this.classList.toggle('open');this.nextElementSibling.classList.toggle('open')"><div class="card-dot" style="background:${s.c}"></div><div class="card-title">${s.t}</div><div class="card-count">${cnt}</div><div class="card-chevron">▶</div></div><div class="card-body open">${rows}</div></div>`;
  }

  for (const fx of FX_SECTIONS) {
    const d = (b as Record<string, unknown>)[fx.id] as Record<string, unknown> | undefined;
    if (!d) continue;
    let rows = paramRow('typ', d['typ'], fx.c, `${fx.id}.typ`) + paramRow('mix', d['mix'], fx.c, `${fx.id}.mix`);
    for (const [k, v] of Object.entries(d)) {
      if (['typ', 'mix'].includes(k) || typeof v === 'object') continue;
      rows += paramRow(k, v, fx.c, `${fx.id}.${k}`);
    }
    const algoKey = fxAlgorithmKey(String(d['typ'] ?? ''), d);
    if (algoKey) {
      for (const [k, v] of Object.entries(d[algoKey] as Record<string, unknown>)) {
        if (!k.endsWith('_v2')) rows += paramRow(k, v, fx.c, `${fx.id}.${algoKey}.${k}`); // _v2 twins repeat the legacy value
      }
    }
    html += `<div class="card"><div class="card-head open" onclick="this.classList.toggle('open');this.nextElementSibling.classList.toggle('open')"><div class="card-dot" style="background:${fx.c}"></div><div class="card-title">${fx.t}</div><div class="card-chevron">▶</div></div><div class="card-body open">${rows}</div></div>`;
  }

  if (b.seq) {
    const seq = b.seq;
    // Sequencer and arpeggiator settings are shown read-only (path = null).
    let rows = paramRow('typ', seq.typ, 'var(--c-seq)', null);
    if (seq.arpeggiator) {
      for (const [k, v] of Object.entries(seq.arpeggiator)) rows += paramRow(k, v, 'var(--c-seq)', null);
    }
    if (seq.sequencer) {
      const sq = seq.sequencer;
      if (sq.length !== undefined) rows += paramRow('length', sq.length, 'var(--c-seq)', null);
      if (sq.divisions !== undefined) rows += paramRow('divisions', sq.divisions, 'var(--c-seq)', null);
      if (sq.gate !== undefined) rows += paramRow('gate', sq.gate, 'var(--c-seq)', null);
      if (sq.steps) {
        let sg = '<div class="seq-grid">';
        const len = sq.length ?? 64;
        sq.steps.slice(0, len).forEach((st, i) => {
          const on = (st.notes?.length ?? 0) > 0;
          const notes = on ? (st.notes ?? []).map(n => midiNote(n.note)).join(' ') : '—';
          sg += `<div class="sq ${on ? 'on' : ''} ${st.tied ? 'tie' : ''}"><div class="sq-n">${i + 1}</div>${notes}${st.tied ? ' TIE' : ''}</div>`;
        });
        sg += '</div>';
        rows += sg;
      }
    }
    html += `<div class="card"><div class="card-head open" onclick="this.classList.toggle('open');this.nextElementSibling.classList.toggle('open')"><div class="card-dot" style="background:var(--c-seq)"></div><div class="card-title">Seq / Arp</div><div class="card-chevron">▶</div></div><div class="card-body open">${rows}</div></div>`;
  }

  html += '</div>';
  html += '<div class="mod-section"><div class="mod-title">Modulation Matrix</div><div class="mod-tabs">';
  for (const src of MOD_SOURCES) {
    const modData = p[src];
    if (!modData) continue;
    const has = hasRouting(p, src);
    html += `<div class="mod-tab ${src === activeModTab ? 'active' : ''}" onclick="setModTab('${src}')">${MOD_LABELS[src]}${has ? '<span class="dot"></span>' : ''}</div>`;
  }
  html += '</div>';
  const currentMod = p[activeModTab];
  if (currentMod) html += renderModGrid(currentMod);
  html += '</div>';
  area.innerHTML = html;
}

function renderModGrid(mod: unknown): string {
  if (typeof mod !== 'object' || mod === null) return '';
  let html = '<div class="mod-grid">';
  for (const [k, v] of Object.entries(mod as Record<string, unknown>)) {
    if (typeof v === 'object' && v !== null) {
      for (const [k2, v2] of Object.entries(v as Record<string, unknown>)) {
        if (typeof v2 !== 'number') continue;
        const has = Math.abs(v2) > 0.001;
        const f = v2 === 0 ? '0' : (v2 > 0 ? '+' : '') + (v2 * 100).toFixed(1) + '%';
        html += `<div class="mg-row ${has ? 'has' : ''}"><div class="mg-n">${(k + '.' + k2).replace(/_/g, ' ')}</div><div class="mg-v">${f}</div></div>`;
      }
    } else if (typeof v === 'number') {
      const has = Math.abs(v) > 0.001;
      const f = v === 0 ? '0' : (v > 0 ? '+' : '') + (v * 100).toFixed(1) + '%';
      html += `<div class="mg-row ${has ? 'has' : ''}"><div class="mg-n">${k.replace(/_/g, ' ')}</div><div class="mg-v">${f}</div></div>`;
    }
  }
  html += '</div>';
  return html;
}

// ---------------------------------------------------------------------------
// Panel view: the preset on a drawing of the Artemis front panel
// ---------------------------------------------------------------------------
function activePreset(): ArtemisPreset | undefined {
  return activeBank ? BANKS[activeBank]?.[activePresetIdx] : undefined;
}

function renderPanelView(): void {
  const area = document.getElementById('contentArea');
  const p = activePreset();
  if (!area || !activeBank || !p) return;
  area.innerHTML = presetHeader(p, activeBank) +
    '<div class="panel-wrap" id="panelWrap"></div><p class="panel-note" id="panelNote"></p>';
  refreshPanel();
}

const PANEL_NOTE = 'Drag a knob, slider or menu value up or down (hold Shift for fine moves), or click it and use the arrow keys; double-click one centred on 0 to put it back at 0; click a button to step through its values (Shift-click: back). The ENV sliders show the filter/FM envelope, then the VCA one; the <strong>FX</strong> strip gives each effect its own knobs: click an effect\'s name bar for its next algorithm (Shift-click: back). Pick a source in <strong>MOD MATRIX</strong> (or click the <strong>LFO 1</strong> / <strong>LFO 2</strong> title) to set its amounts with the knobs and sliders. A coloured ring marks what an LFO moves: yellow for LFO 1, blue for LFO 2. <strong>Cmd+Z</strong> undoes an edit, <strong>Cmd+0</strong> returns the preset to its last saved state.';
const PANEL_MOD_NOTE = 'The knobs and sliders now show how much the chosen source moves each of them, from −100 to +100 (drag; double-click for 0); what it cannot reach is dimmed. Click anywhere else, or press Esc, to return to the sound. <strong>The Artemis cannot receive modulation amounts while you play:</strong> Follow does not send them, use <strong>Send Preset</strong> to hear them.';

/** Redraw the panel alone, keeping the keyboard focus on the control that had it. */
function refreshPanel(): void {
  const wrap = document.getElementById('panelWrap');
  const p = activePreset();
  if (!wrap || !activeBank || !p) return;
  const focused = (document.activeElement as HTMLElement | null)?.closest?.('#panelWrap .pn-ctl') as SVGElement | null;
  const key = focused ? focused.dataset['path'] ?? focused.dataset['action'] : undefined;
  wrap.innerHTML = renderPanel(p, panelState, {
    slot: `${activeBank}${String(activePresetIdx + 1).padStart(2, '0')}`,
    name: presetDisplayName(p, activeBank, activePresetIdx),
  });
  const note = document.getElementById('panelNote');
  if (note) note.innerHTML = panelState.modSource ? PANEL_MOD_NOTE : PANEL_NOTE;
  if (key) {
    const again = Array.from(wrap.querySelectorAll<SVGElement>('.pn-ctl'))
      .find(el => el.dataset['path'] === key || el.dataset['action'] === key);
    again?.focus();
  }
}

/** The value a panel control moves: a setting of `base`, or a modulation amount. */
function storedValue(path: string): unknown {
  const p = activePreset();
  const mod = parseModPath(path);
  if (mod) return p ? modAmount(p, mod.source, mod.target) : undefined;
  let v: unknown = p?.base;
  for (const k of path.split('.')) v = (v as Record<string, unknown> | undefined)?.[k];
  return v;
}

/** The panel buttons that change what the panel shows, and the algorithm knob. */
function panelAction(action: string, step: 1 | -1): void {
  if (action.startsWith('mod:')) {
    const source = action.slice(4) as NonNullable<PanelState['modSource']>;
    panelState = { ...panelState, modSource: panelState.modSource === source ? null : source };
  } else if (action.startsWith('algorithm:')) {
    stepChoice(`${action.slice('algorithm:'.length)}.typ`, step);
    return;
  }
  refreshPanel();
}

/** Return the panel's knobs and sliders to the sound. */
function leaveModMatrix(): void {
  panelState = { ...panelState, modSource: null };
  refreshPanel();
}

function stepChoice(path: string, step: 1 | -1): void {
  const base = activePreset()?.base;
  const next = base ? nextChoice(base, path, step) : null;
  if (next !== null) setParam(path, String(next));
}

function movePanelControl(path: string, position: number): void {
  const value = valueAtPosition(path, position);
  if (value !== storedValue(path)) setParam(path, String(value));
}

/** A knob or slider being dragged: where it is, and where the pointer was. */
let panelDrag: { path: string; position: number; y: number } | null = null;

function initPanelInput(): void {
  document.addEventListener('pointerdown', e => {
    const ctl = (e.target as Element | null)?.closest?.('#panelWrap .pn-ctl') as SVGElement | null;
    if (e.button !== 0) return;
    // A click anywhere but on an amount or a panel button leaves the mod matrix.
    if (panelState.modSource && document.getElementById('panelWrap') && !keepsModSource(ctl ? ctl.dataset : null)) {
      leaveModMatrix();
      return;
    }
    if (!ctl) return;
    const { path, action, input } = ctl.dataset;
    if (action) { e.preventDefault(); panelAction(action, e.shiftKey ? -1 : 1); return; }
    if (!path) return;
    e.preventDefault();
    ctl.focus();
    if (input === 'step') { stepChoice(path, e.shiftKey ? -1 : 1); return; }
    panelDrag = { path, position: controlPosition(path, storedValue(path)), y: e.clientY };
    document.getElementById('panelWrap')?.setPointerCapture(e.pointerId); // the wrapper outlives each redraw
  });
  document.addEventListener('pointermove', e => {
    if (!panelDrag) return;
    // Step from the last position, so pressing or releasing Shift mid-drag does not jump.
    panelDrag.position = dragPosition(panelDrag.position, e.clientY - panelDrag.y, e.shiftKey);
    panelDrag.y = e.clientY;
    movePanelControl(panelDrag.path, panelDrag.position);
  });
  const endDrag = () => { panelDrag = null; };
  document.addEventListener('pointerup', endDrag);
  document.addEventListener('pointercancel', endDrag);
  // A double-click returns a knob or slider centred on 0 (or the level, to 0 dB) to its default.
  document.addEventListener('dblclick', e => {
    const ctl = (e.target as Element | null)?.closest?.('#panelWrap .pn-ctl') as SVGElement | null;
    const path = ctl?.dataset['input'] === 'drag' ? ctl.dataset['path'] : undefined;
    const value = path ? defaultValue(path) : null;
    if (path && value !== null && storedValue(path) !== value) setParam(path, String(value));
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && panelState.modSource && document.getElementById('panelWrap')) {
      if (document.querySelector('.help-overlay.open')) return;
      e.preventDefault();
      leaveModMatrix();
      return;
    }
    const ctl = (e.target as Element | null)?.closest?.('#panelWrap .pn-ctl') as SVGElement | null;
    if (!ctl || e.altKey || e.ctrlKey || e.metaKey) return;
    const { path, action, input } = ctl.dataset;
    const press = e.key === 'Enter' || e.key === ' ';
    if (action) {
      if (press) { e.preventDefault(); panelAction(action, e.shiftKey ? -1 : 1); }
      return;
    }
    if (!path) return;
    if (input === 'step') {
      if (press) { e.preventDefault(); stepChoice(path, e.shiftKey ? -1 : 1); }
      return;
    }
    const small = e.shiftKey ? 0.001 : 0.01;
    const moves: Record<string, (pos: number) => number> = {
      ArrowUp: pos => pos + small, ArrowRight: pos => pos + small,
      ArrowDown: pos => pos - small, ArrowLeft: pos => pos - small,
      PageUp: pos => pos + 0.1, PageDown: pos => pos - 0.1, Home: () => 0, End: () => 1,
    };
    const move = moves[e.key];
    if (!move) return;
    e.preventDefault();
    movePanelControl(path, Math.max(0, Math.min(1, move(controlPosition(path, storedValue(path))))));
  });
}

// ---------------------------------------------------------------------------
// Table view
// ---------------------------------------------------------------------------
function renderTable(): void {
  const area = document.getElementById('contentArea');
  if (!area || !activeBank || !BANKS[activeBank]) return;
  const presets = BANKS[activeBank]!;
  const modes = [...new Set(presets.map(p => p.base?.play_mode).filter(Boolean))];

  let html = `<div class="filter-row"><div class="filter-chip ${!filterMode ? 'active' : ''}" onclick="setFilter(null)">ALL</div>`;
  for (const m of modes) {
    if (!m) continue;
    html += `<div class="filter-chip ${filterMode === m ? 'active' : ''}" onclick="setFilter('${m}')">${MODES[m] ?? m}</div>`;
  }
  html += '</div>';

  let filtered = presets.map((p, i) => ({ p, i }));
  if (filterMode) filtered = filtered.filter(({ p }) => p.base?.play_mode === filterMode);
  const starStyle = currentFilter();
  filtered = filtered.filter(({ p, i }) => matchesFilter(p, metaFor(activeBank, i), starStyle, sourceFor(activeBank, i)));

  if (sortCol !== null) {
    const col = TABLE_COLS[sortCol];
    if (col) {
      filtered.sort((a, b) => {
        const va = col.fn(a.p, a.i);
        const vb = col.fn(b.p, b.i);
        if (col.num) return (((va as number) ?? 0) - ((vb as number) ?? 0)) * sortDir;
        return String(va ?? '').localeCompare(String(vb ?? '')) * sortDir;
      });
    }
  }

  html += '<div class="table-wrap"><table class="data"><thead><tr>';
  TABLE_COLS.forEach((c, ci) => {
    html += `<th class="${sortCol === ci ? 'sorted' : ''}" onclick="sortTable(${ci})">${c.l}${sortCol === ci ? (sortDir > 0 ? ' ↑' : ' ↓') : ''}</th>`;
  });
  html += '</tr></thead><tbody>';

  for (const { p, i } of filtered) {
    html += `<tr class="${i === activePresetIdx ? 'active' : ''}" onclick="selectPreset(${i})">`;
    for (const col of TABLE_COLS) {
      const v = col.fn(p, i);
      if (col.num && typeof v === 'number') {
        const p100 = (v * 100).toFixed(0);
        html += `<td>${p100}%<div class="td-bar" style="width:${Math.min(v * 40, 40)}px;background:#fff"></div></td>`;
      } else {
        html += `<td>${v ?? '—'}</td>`;
      }
    }
    html += '</tr>';
  }
  html += '</tbody></table></div>';
  area.innerHTML = html;
}

function sortTable(ci: number): void {
  if (sortCol === ci) sortDir *= -1; else { sortCol = ci; sortDir = 1; }
  renderTable();
}

function setFilter(mode: string | null): void {
  filterMode = mode;
  renderTable();
}

// ---------------------------------------------------------------------------
// Compare view
// ---------------------------------------------------------------------------
function renderCompare(): void {
  const area = document.getElementById('contentArea');
  if (!area) return;
  if (compareSelection.length < 2) {
    area.innerHTML = `<div class="empty-state">${EMPTY_SVG}<h3>Compare Presets</h3><p>Right-click 2 or 3 presets in the sidebar to select them for comparison. Differences will be highlighted.</p></div>`;
    return;
  }
  const ps = compareSelection.map(i => ({ idx: i, p: BANKS[activeBank!]![i]! }));
  const cols = ps.length;
  let html = `<div class="compare-grid" style="grid-template-columns:160px repeat(${cols},1fr)"><div></div>`;
  for (const { idx, p } of ps) {
    html += `<div class="compare-col-head">${presetDisplayName(p, activeBank!, idx)}</div>`;
  }
  for (const s of SECTIONS) {
    html += `<div class="compare-section-title" style="grid-column:1/-1">${s.t}</div>`;
    for (const k of s.k) {
      const vals = ps.map(({ p }) => (p.base as Record<string, unknown> | undefined)?.[k]);
      const allSame = vals.every(v => fmt(v) === fmt(vals[0]));
      html += `<div class="cmp-label">${NAMES[k] ?? k}</div>`;
      for (const v of vals) html += `<div class="cmp-val ${!allSame ? 'diff' : ''}">${fmt(v)}</div>`;
    }
  }
  for (const fx of FX_SECTIONS) {
    html += `<div class="compare-section-title" style="grid-column:1/-1">${fx.t}</div>`;
    const types = ps.map(({ p }) => ((p.base as Record<string, unknown> | undefined)?.[fx.id] as Record<string, unknown> | undefined)?.['typ'] ?? '—');
    const typeSame = types.every(t => t === types[0]);
    html += `<div class="cmp-label">Algorithm</div>`;
    for (const t of types) html += `<div class="cmp-val ${!typeSame ? 'diff' : ''}">${t}</div>`;
    const mixes = ps.map(({ p }) => ((p.base as Record<string, unknown> | undefined)?.[fx.id] as Record<string, unknown> | undefined)?.['mix'] ?? 0);
    const mixSame = mixes.every(m => fmt(m) === fmt(mixes[0]));
    html += `<div class="cmp-label">Mix</div>`;
    for (const m of mixes) html += `<div class="cmp-val ${!mixSame ? 'diff' : ''}">${fmt(m)}</div>`;
  }
  html += '</div>';
  area.innerHTML = html;
}

// ---------------------------------------------------------------------------
// File I/O
// ---------------------------------------------------------------------------
function handleFiles(e: Event): void {
  const input = e.target as HTMLInputElement;
  for (const file of Array.from(input.files ?? [])) loadFile(file);
}

function loadFile(file: File): void {
  const reader = new FileReader();
  reader.onload = (e) => {
    const result = e.target?.result;
    if (!(result instanceof ArrayBuffer)) return;
    const presets = parseSyx(result);
    if (!presets.length) { alert(`No presets found in ${file.name}`); return; }

    const letter = resolveBankTarget(file.name, BANK_LETTERS.filter(l => BANKS[l]), activeBank);

    addToLibrary(letter, bankNameFromFile(file.name), presets.length === 65 ? presets.slice(1) : presets.slice(0, 64));
    clearDirtyBank(letter);
    renderBankTabs();
    switchBank(letter);
  };
  reader.readAsArrayBuffer(file);
}

async function autoLoadBanks(): Promise<void> {
  for (const letter of BANK_LETTERS) {
    if (BANKS[letter]) continue; // showing a library bank, or already loaded
    const filename = `artemis-bank-${letter.toLowerCase()}.bin`;
    try {
      const resp = await fetch(filename);
      if (!resp.ok) continue;
      const buffer = await resp.arrayBuffer();
      const presets = parseSyx(buffer);
      if (!presets.length) continue;
      BANKS[letter] = presets.length === 65 ? presets.slice(1) : presets.slice(0, 64);
      BANK_SOURCE[letter] = 'factory';
      renderBankTabs();
      if (letter === activeBank) { renderSidebar(); renderView(); }
    } catch { /* file not available */ }
  }
}

async function loadFactoryBank(): Promise<void> {
  if (!activeBank) return;
  const filename = `artemis-bank-${activeBank.toLowerCase()}.bin`;
  try {
    const resp = await fetch(filename);
    if (!resp.ok) { alert(`Factory file not found: ${filename}`); return; }
    const buffer = await resp.arrayBuffer();
    const presets = parseSyx(buffer);
    if (!presets.length) { alert(`No presets found in ${filename}`); return; }
    BANKS[activeBank] = presets.length === 65 ? presets.slice(1) : presets.slice(0, 64);
    BANK_SOURCE[activeBank] = 'factory';
    delete workspace[activeBank]; // the bank it replaced stays in the library
    saveWorkspace(workspace);
    clearDirtyBank(activeBank);
    renderBankTabs();
    renderSidebar();
    renderView();
  } catch { alert(`Could not load factory file: ${filename}`); }
}

async function downloadAll(): Promise<void> {
  const loadedBanks = BANK_LETTERS.filter(l => BANKS[l]);
  if (!loadedBanks.length) { alert('No banks loaded to download.'); return; }
  const zip = new JSZip();
  for (const l of loadedBanks) {
    const syx = buildSyx(BANKS[l]!);
    zip.file(`artemis-bank-${l.toLowerCase()}.syx`, syx);
  }
  try {
    const htmlResp = await fetch(window.location.href);
    if (htmlResp.ok) zip.file('artemis-explorer.html', await htmlResp.text());
  } catch { zip.file('artemis-explorer.html', '<!-- Could not include HTML - save it manually from your browser -->'); }
  saveBlob(await zip.generateAsync({ type: 'blob' }) as Blob, 'artemis-presets.zip');
  markBanksSaved(loadedBanks);
}

// ---------------------------------------------------------------------------
// Preset editing
// ---------------------------------------------------------------------------
function setParam(path: string, raw: string): void {
  const p = activeBank ? BANKS[activeBank]?.[activePresetIdx] : undefined;
  if (!p) return;
  if (!p.base) p.base = {};
  const wasInLibrary = !!tabLibraryBank(activeBank);
  const libraryBank = activeBank ? ensureInLibrary(activeBank) : undefined;
  recordEdit(historyOf(p), p, path, Date.now());

  const mod = parseModPath(path);
  if (mod) applyModEdit(p, mod.source, mod.target, parseFloat(raw)); // no CC carries a modulation amount
  else {
    applyParamEdit(p.base, path, raw);
    followEdit(p.base, path);
  }
  if (libraryBank) persist(libraryBank);

  const dirtyKey = `${activeBank}:${activePresetIdx}`;
  const newlyDirty = !DIRTY_PRESETS.has(dirtyKey);
  if (activeBank) { DIRTY_BANKS.add(activeBank); DIRTY_PRESETS.add(dirtyKey); }
  renderBankTabs();
  // Redraw the list once, not on every slider move: for the preset's dot, and for the
  // bank name when the tab has just switched to a library bank.
  if (newlyDirty || !wasInLibrary) renderSidebar();

  // Patch subtitle in-place (mode/BPM/Drive may have changed)
  const base = p.base;
  const mode = MODES[base.play_mode ?? ''] ?? base.play_mode ?? '';
  const sub = document.getElementById('detailSubtitle');
  if (sub) sub.textContent =
    `${mode} · BPM ${(base.bpm ?? 120).toFixed(0)} · Drive: ${base.drive_mode ?? 'Off'} · Right-click presets in sidebar to compare`;

  // Patch value label in-place (avoids full re-render so slider keeps focus)
  let stored: unknown = p.base;
  for (const k of path.split('.')) stored = (stored as Record<string, unknown> | undefined)?.[k];
  const valEl = document.getElementById(`pv-${path}`);
  if (valEl) valEl.textContent = fmtParam(path, stored);

  // Redraw the cards when a slider is not what changed: a different effect
  // algorithm has different settings, and a switch must show its new state.
  if (currentView === 'panel') refreshPanel();
  else if (path.endsWith('.typ') || typeof stored === 'boolean') renderDetail();
}

function setPresetName(value: string): void {
  const p = activeBank ? BANKS[activeBank]?.[activePresetIdx] : undefined;
  if (!p) return;
  recordEdit(historyOf(p), p, 'name', Date.now());
  p.name = value || null;
  const libraryBank = activeBank ? ensureInLibrary(activeBank) : undefined;
  if (libraryBank) persist(libraryBank);
  if (activeBank) { DIRTY_BANKS.add(activeBank); DIRTY_PRESETS.add(`${activeBank}:${activePresetIdx}`); }
  renderBankTabs();
  renderSidebar();
}

/** Cmd+Z: the preset before its latest edit. */
function undoEdit(): void {
  const p = activePreset();
  const h = p && HISTORIES.get(p);
  const before = h ? undo(h) : null;
  if (!before) return void setMidiStatus('Nothing to undo on this preset.');
  restorePreset(p!, h!, before);
  setMidiStatus('Edit undone (Cmd+Z again to go further back).');
}

/** Cmd+0: the preset as it was last saved (loaded, sent to the Artemis or downloaded). */
function revertPreset(): void {
  const p = activePreset();
  const h = p && HISTORIES.get(p);
  const saved = h ? revert(h, p!) : null;
  if (!saved) return void setMidiStatus('This preset has no edit to take back since it was last saved.');
  restorePreset(p!, h!, saved);
  setMidiStatus('Preset back to its last saved state (Cmd+Z to take this back).');
}

/** Put `state` into the active preset in place (the bank keeps the same object), and save it in the library. */
function restorePreset(p: ArtemisPreset, h: EditHistory, state: ArtemisPreset): void {
  if (!activeBank) return;
  for (const k of Object.keys(p)) delete (p as Record<string, unknown>)[k];
  Object.assign(p, state);
  const libraryBank = ensureInLibrary(activeBank);
  if (libraryBank) persist(libraryBank);
  const key = `${activeBank}:${activePresetIdx}`;
  if (isSaved(h, p)) {
    DIRTY_PRESETS.delete(key);
    if (![...DIRTY_PRESETS].some(k => k.startsWith(`${activeBank}:`))) DIRTY_BANKS.delete(activeBank);
  } else { DIRTY_PRESETS.add(key); DIRTY_BANKS.add(activeBank); }
  renderBankTabs();
  renderSidebar();
  renderView();
}

function setMidiStatus(text: string): void {
  const el = document.getElementById('midiStatus');
  if (el) el.textContent = text;
}

// ---------------------------------------------------------------------------
// Stars and style
// ---------------------------------------------------------------------------
function refreshAfterMetaChange(): void {
  refreshOriginFilter();
  renderBankTabs();
  renderSidebar();
  renderView();
}

function setPresetStars(n: number): void {
  const bank = activeBank ? ensureInLibrary(activeBank) : undefined;
  if (!bank) return;
  const current = bank.meta[activePresetIdx]?.stars ?? 0;
  setStars(bank, activePresetIdx, n === current ? 0 : n);
  persist(bank);
  refreshAfterMetaChange();
}

function setPresetOrigin(value: string): void {
  const bank = activeBank ? ensureInLibrary(activeBank) : undefined;
  if (!bank) return;
  const origin = ORIGINS.find(o => o === value) ?? null;
  const pack = origin === 'purchased' ? askPackName(bank.meta[activePresetIdx]?.pack ?? bank.pack ?? '') : '';
  setOrigin(bank, activePresetIdx, origin, pack);
  persist(bank);
  refreshAfterMetaChange();
}

function setLibraryBankOrigin(id: string, value: string): void {
  const bank = LIBRARY.get(id);
  if (!bank) return;
  const origin = ORIGINS.find(o => o === value) ?? null;
  setBankOrigin(bank, origin, origin === 'purchased' ? askPackName(bank.pack ?? '') : '');
  persist(bank);
  renderLibrary();
  refreshAfterMetaChange();
}

function setPresetStyle(style: string): void {
  const bank = activeBank ? ensureInLibrary(activeBank) : undefined;
  if (!bank) return;
  setStyle(bank, activePresetIdx, style || null);
  persist(bank);
  refreshAfterMetaChange();
}

// ---------------------------------------------------------------------------
// Library panel
// ---------------------------------------------------------------------------
function tabsShowing(bank: LibraryBank): BankLetter[] {
  return BANK_LETTERS.filter(l => workspace[l] === bank.id);
}

function renderLibrary(): void {
  const el = document.getElementById('libraryModal');
  if (!el) return;
  const banks = [...LIBRARY.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  let html = '<button class="help-close" onclick="toggleLibrary()">Close</button><h2>Library</h2>' +
    '<p>Banks received from the Artemis or loaded from files are kept here, in this browser, with your stars and styles. ' +
    'A factory bank joins the library the first time you edit or rate one of its presets.</p>' +
    '<p class="help-note">The library lives in this browser only, for this address. Download a backup regularly: it is the copy that survives a cleared browser or a new computer.</p>' +
    '<div class="lib-actions"><button class="hdr-btn factory-btn" onclick="startArtemisBackup()">Backup Artemis</button>' +
    '<button class="hdr-btn" onclick="downloadLibrary()">Download backup (.zip)</button>' +
    `<button class="hdr-btn" onclick="document.getElementById('libraryInput').click()">Restore backup</button>` +
    `<button class="hdr-btn" onclick="document.getElementById('packInput').click()" title="Choose the .syx file of a sound pack you bought: its presets are marked Purchased wherever they are in the library">Mark a purchased pack…</button></div>`;
  if (libraryError) html += `<p class="lib-error">Browser storage is not working, so nothing is being kept: ${escHtml(libraryError)}</p>`;
  if (!banks.length) html += '<p class="lib-empty">No banks yet. Use Listen and export a bank from the Artemis, or Load .syx.</p>';
  for (const b of banks) {
    const { count, rated, average } = bankSummary(b);
    const open = tabsShowing(b);
    const info = [
      `${count} preset${count === 1 ? '' : 's'}`,
      rated ? `★ ${average.toFixed(1)} (${rated} rated)` : 'not rated',
      ...(b.pack ? [escHtml(b.pack)] : []),
      `saved ${b.updatedAt.slice(0, 10)}`,
      ...(open.length ? [`open in tab ${open.join(', ')}`] : []),
    ].join(' · ');
    html += `<div class="lib-row${open.length ? ' open' : ''}"><div class="lib-main"><div class="lib-name">${escHtml(b.name)}</div><div class="lib-info">${info}</div></div>` +
      `<select class="style-select" title="Where this bank's presets come from" onchange="setLibraryBankOrigin('${b.id}',this.value)"><option value="">Origin unknown</option>` +
      ORIGINS.map(o => `<option value="${o}"${b.origin === o ? ' selected' : ''}>${ORIGIN_LABELS[o]}</option>`).join('') + '</select>' +
      `<button class="hdr-btn" onclick="openLibraryBank('${b.id}')">${open.length ? 'Show' : `Open in ${activeBank ?? 'A'}`}</button>` +
      `<button class="hdr-btn" onclick="renameLibraryBank('${b.id}')">Rename</button>` +
      `<button class="hdr-btn" onclick="downloadLibraryBank('${b.id}')">.syx</button>` +
      `<button class="hdr-btn lib-delete" onclick="deleteLibraryBank('${b.id}')">Delete</button></div>`;
  }
  el.innerHTML = html;
}

function toggleLibrary(): void {
  const overlay = document.getElementById('libraryOverlay');
  if (!overlay) return;
  if (overlay.classList.toggle('open')) renderLibrary();
}

function openLibraryBank(id: string): void {
  const bank = LIBRARY.get(id);
  if (!bank) return;
  const letter = tabsShowing(bank)[0] ?? activeBank ?? 'A';
  showLibraryBank(letter, bank);
  clearDirtyBank(letter);
  document.getElementById('libraryOverlay')?.classList.remove('open');
  chooseBank(letter);
}

function renameLibraryBank(id: string): void {
  const bank = LIBRARY.get(id);
  if (!bank) return;
  const name = prompt('Bank name', bank.name)?.trim();
  if (!name || name === bank.name) return;
  bank.name = uniqueBankName(name, libraryNames(bank));
  persist(bank);
  renderLibrary();
  renderBankTabs();
  renderSidebar();
}

function downloadLibraryBank(id: string): void {
  const bank = LIBRARY.get(id);
  if (!bank) return;
  const file = buildManifest([bank]).banks[0]!.file;
  saveBlob(new Blob([buildSyx(bank.presets) as BlobPart], { type: 'application/octet-stream' }), file);
  markBanksSaved(tabsShowing(bank));
}

async function deleteLibraryBank(id: string): Promise<void> {
  const bank = LIBRARY.get(id);
  if (!bank) return;
  if (!confirm(`Delete "${bank.name}" from the library? Its presets, stars and styles will be lost. This cannot be undone.`)) return;
  clearTimeout(pendingSaves.get(id));
  pendingSaves.delete(id);
  LIBRARY.delete(id);
  for (const letter of tabsShowing(bank)) {
    delete workspace[letter];
    delete BANKS[letter];
    delete BANK_SOURCE[letter];
    clearDirtyBank(letter);
  }
  saveWorkspace(workspace);
  await removeBank(id).catch(reportLibraryError);
  renderLibrary();
  renderBankTabs();
  renderSidebar();
  renderView();
  await autoLoadBanks(); // tabs that showed it go back to their factory bank
}

/**
 * The user picks the .syx file of a pack they bought. Its presets are marked
 * Purchased, under the pack's name, wherever they sit in the library, and
 * the pack itself is kept as a library bank.
 */
function handlePackFile(e: Event): void {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    if (!(reader.result instanceof ArrayBuffer)) return;
    const pack = parseSyx(reader.result).filter(p => p.base);
    if (!pack.length) { alert(`No presets found in ${file.name}`); return; }
    const packName = askPackName(bankNameFromFile(file.name));
    if (!packName) return;

    const report: string[] = [];
    for (const bank of LIBRARY.values()) {
      const { wholeBank, marked } = markFromPack(bank, pack, packName);
      if (!marked) continue;
      persist(bank);
      report.push(wholeBank ? `• ${bank.name}: the whole bank (${marked} presets)` : `• ${bank.name}: ${marked} preset${marked === 1 ? '' : 's'}`);
    }
    const alreadyKept = [...LIBRARY.values()].some(b => b.name === packName);
    if (!alreadyKept) setBankOrigin(createInLibrary(packName, pack), 'purchased', packName);

    renderLibrary();
    refreshAfterMetaChange();
    alert(`${packName}\n\n` +
      (report.length ? `Marked as purchased:\n${report.join('\n')}` : 'None of its presets were found in your library banks.') +
      (alreadyKept ? '' : `\n\nThe pack itself was added to the library as "${packName}".`));
  };
  reader.readAsArrayBuffer(file);
}

async function downloadLibrary(): Promise<void> {
  const banks = [...LIBRARY.values()];
  if (!banks.length) { alert('The library is empty.'); return; }
  const manifest = buildManifest(banks);
  const zip = new JSZip();
  banks.forEach((b, i) => zip.file(manifest.banks[i]!.file, buildSyx(b.presets)));
  zip.file(MANIFEST_FILE, JSON.stringify(manifest, null, 1));
  const day = new Date().toISOString().slice(0, 10);
  saveBlob(await zip.generateAsync({ type: 'blob' }) as Blob, `artemis-library-${day}.zip`);
  markBanksSaved(BANK_LETTERS.filter(l => tabLibraryBank(l)));
}

async function handleLibraryFile(e: Event): Promise<void> {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  let restored: LibraryBank[];
  try {
    const zip = await JSZip.loadAsync(file);
    const manifestFile = zip.file(MANIFEST_FILE);
    if (!manifestFile) throw new Error(`no ${MANIFEST_FILE} inside`);
    const manifest = JSON.parse(await manifestFile.async('string')) as { banks?: Array<{ file?: string }> };
    const presetsByFile: Record<string, ArtemisPreset[]> = {};
    for (const entry of manifest.banks ?? []) {
      const syx = entry.file ? zip.file(entry.file) : null;
      if (syx) presetsByFile[entry.file!] = parseSyx(await syx.async('arraybuffer') as ArrayBuffer);
    }
    restored = restoreFromManifest(manifest, presetsByFile);
  } catch (err) {
    alert(`Could not read ${file.name} as a library backup: ${err instanceof Error ? err.message : String(err)}`);
    return;
  }
  for (const b of restored) if (!/^[\w-]+$/.test(b.id)) b.id = crypto.randomUUID();
  const replaced = restored.filter(b => LIBRARY.has(b.id));
  if (replaced.length && !confirm(
    `${replaced.length} bank(s) of this backup are already in the library and will be replaced by the backup's version:\n` +
    replaced.map(b => `• ${LIBRARY.get(b.id)!.name}`).join('\n'))) return;
  for (const b of restored) {
    const shownIn = LIBRARY.has(b.id) ? tabsShowing(LIBRARY.get(b.id)!) : [];
    LIBRARY.set(b.id, b);
    for (const letter of shownIn) { BANKS[letter] = b.presets; clearDirtyBank(letter); }
    await saveBank(b).catch(reportLibraryError);
  }
  requestPersistence();
  renderLibrary();
  refreshAfterMetaChange();
}

// ---------------------------------------------------------------------------
// Backup of the whole machine: one click here, then eight exports on the
// Artemis (it has no command to export on request). Each bank is recognised
// by its header, filed in the library, and the backup .zip is downloaded
// when all eight are in.
// ---------------------------------------------------------------------------
function selectArtemisInput(): boolean {
  const sel = document.getElementById('midiPortSelect') as HTMLSelectElement | null;
  if (!sel) return false;
  if (!sel.value) {
    const artemis = Array.from(sel.options).find(o => o.value && /artemis/i.test(o.textContent ?? ''));
    if (artemis) sel.value = artemis.value;
  }
  updateMidiDots();
  return sel.value !== '';
}

function startArtemisBackup(): void {
  if (!selectArtemisInput()) {
    alert('Connect the Artemis by USB and choose it in the IN menu of the MIDI bar, then start the backup again.');
    return;
  }
  if (!isListening()) startListening();
  if (!isListening()) return;
  backupReceived = new Set();
  document.getElementById('libraryOverlay')?.classList.remove('open');
  document.getElementById('backupOverlay')?.classList.add('open');
  renderBackup();
}

function renderBackup(): void {
  const el = document.getElementById('backupModal');
  if (!el || !backupReceived) return;
  const got = backupReceived;
  const next = BANK_LETTERS.find(l => !got.has(l));
  const chips = BANK_LETTERS.map(l => `<div class="bk-chip${got.has(l) ? ' done' : ''}">${l}${got.has(l) ? ' ✓' : ''}</div>`).join('');
  el.innerHTML = '<h2>Backup Artemis</h2>' +
    '<p>The app is listening. The Artemis only exports when asked from its own menu, so do this on the machine for each bank:</p>' +
    '<ol><li>Open the menu and go to <strong>EXPORT</strong>.</li>' +
    `<li>Choose <strong>BANK ${next ?? 'A'}</strong> and wait for its letter to turn green below.</li>` +
    '<li>Repeat for the other banks, in any order.</li></ol>' +
    `<div class="bk-chips">${chips}</div>` +
    `<p class="help-note" id="backupStatus">${got.size} of 8 banks received.</p>` +
    '<p>Each bank is filed in the Library as it arrives. When all eight are in, the backup .zip downloads by itself.</p>' +
    `<div class="lib-actions"><button class="hdr-btn" onclick="finishArtemisBackup(true)"${got.size ? '' : ' disabled'}>Stop and download what was received</button>` +
    '<button class="hdr-btn" onclick="finishArtemisBackup(false)">Cancel</button></div>';
}

function finishArtemisBackup(download: boolean): void {
  backupReceived = null;
  document.getElementById('backupOverlay')?.classList.remove('open');
  if (isListening()) stopListening();
  if (download) void downloadLibrary();
}

function toggleHelpModal(): void {
  document.getElementById('helpOverlay')?.classList.toggle('open');
}

function closeHelpModal(): void {
  document.getElementById('helpOverlay')?.classList.remove('open');
}

function setModTab(src: ModSource): void {
  activeModTab = src;
  renderDetail();
}

// ---------------------------------------------------------------------------
// Send to Artemis
// ---------------------------------------------------------------------------
/**
 * Cmd+D: copy the preset into the first free slot of its bank (one holding the
 * init sound), select it, and send it to the Artemis's temporary memory. The
 * machine has no message to write one slot, so the status says which slot to
 * pick when pressing Save there; with Follow on, the Artemis is already on it.
 */
async function duplicateActivePreset(): Promise<void> {
  const letter = activeBank;
  if (!letter || !activePreset()) return void setMidiStatus('No preset selected.');
  const bank = ensureInLibrary(letter);
  if (!bank) return;
  const slot = duplicateInBank(bank, activePresetIdx);
  const machine = machineLetter(bank) ?? letter;
  if (slot === null) {
    return void setMidiStatus(`Bank ${machine} has no free slot (one holding the init sound): nothing was duplicated.`);
  }
  persist(bank);
  DIRTY_BANKS.add(letter);
  DIRTY_PRESETS.add(`${letter}:${slot}`);
  renderBankTabs();
  selectPreset(slot); // with Follow on, the Artemis moves to the free slot
  const where = `${machine}${String(slot + 1).padStart(2, '0')}`;
  const sendBtn = document.getElementById('sendPresetBtn') as HTMLButtonElement | null;
  if (!sendBtn || sendBtn.disabled) {
    return void setMidiStatus(`Duplicated into ${where}. To store it on the Artemis, select its MIDI output, use Send Preset, then press Save there and choose ${where}.`);
  }
  if (follow.on) await new Promise(resolve => setTimeout(resolve, BANK_SETTLE_MS + 100)); // let the recall land first
  const copy = BANKS[letter]?.[slot];
  if (copy && await sendPreset(copy)) {
    markPresetSent(letter, slot);
    setMidiStatus(`Duplicated into ${where} and sent to the Artemis. Press Save on the Artemis and choose ${where} to store it there.`);
  }
}

async function sendCurrentPreset(): Promise<void> {
  const p = activeBank ? BANKS[activeBank]?.[activePresetIdx] : undefined;
  if (!p || !activeBank) { document.getElementById('midiStatus')!.textContent = 'No preset selected.'; return; }
  const letter = activeBank, slot = activePresetIdx;
  if (await sendPreset(p)) markPresetSent(letter, slot);
}

async function sendCurrentBank(): Promise<void> {
  if (!activeBank || !BANKS[activeBank]) { document.getElementById('midiStatus')!.textContent = 'No bank loaded.'; return; }
  if (!isCompleteBank(BANKS[activeBank]!)) {
    document.getElementById('midiStatus')!.textContent = `Bank ${activeBank} is incomplete: a bank needs 64 presets. Nothing was sent.`;
    return;
  }
  const letter = activeBank;
  if (await sendBank(letter, BANKS[letter]!)) markBanksSaved([letter]);
}

// ---------------------------------------------------------------------------
// Expose to HTML onclick handlers (Vite doesn't expose module scope globally)
// ---------------------------------------------------------------------------
declare global { interface Window { [key: string]: unknown } }
Object.assign(window, {
  switchBank, chooseBank, switchView, selectPreset, toggleCompare, filterList,
  sortTable, setFilter,
  toggleHelpModal, closeHelpModal,
  toggleListen, clearMidiBuffer,
  selectOutputPort, sendCurrentPreset, sendCurrentBank,
  loadFactoryBank, downloadAll, handleFiles,
  setModTab,
  setParam, setPresetName,
  setPresetStars, setPresetStyle, setPresetOrigin, setLibraryBankOrigin,
  toggleLibrary, openLibraryBank, renameLibraryBank, downloadLibraryBank, deleteLibraryBank,
  downloadLibrary, handleLibraryFile, handlePackFile,
  startArtemisBackup, finishArtemisBackup,
  setFollow, setFollowChannel,
  updateMidiDots,
});

// ---------------------------------------------------------------------------
// MIDI callbacks
// ---------------------------------------------------------------------------
initMidiCallbacks({
  onBankLoaded(letter, presets, identified) {
    const note = identified ? updateMachineCopy(letter, presets) : null;
    if (note === null) {
      const bank = addToLibrary(letter, receivedBankName(letter, new Date()), presets);
      if (identified) bank.machineBank = letter;
    }
    clearDirtyBank(letter);
    renderBankTabs();
    switchBank(letter);
    if (backupReceived) {
      backupReceived.add(letter);
      renderBackup();
      if (backupReceived.size === BANK_LETTERS.length) finishArtemisBackup(true);
    }
    return note ?? undefined;
  },
  onPresetLoaded(letter, slot, preset) {
    if (!BANKS[letter]) BANKS[letter] = [];
    BANKS[letter]![slot] = preset;
    DIRTY_PRESETS.delete(`${letter}:${slot}`);
    const libraryBank = ensureInLibrary(letter);
    if (libraryBank) {
      libraryBank.meta[slot] = null; // a different sound: its stars and style do not carry over
      persist(libraryBank);
    }
    renderBankTabs();
    renderSidebar();
    renderView();
    setTimeout(() => {
      const items = document.querySelectorAll('.preset-item');
      const item = items[slot];
      if (item) {
        item.classList.add('flash');
        setTimeout(() => item.classList.remove('flash'), 1000);
      }
    }, 50);
  },
  onStatus(html) {
    const el = document.getElementById('midiStatus');
    if (el) el.innerHTML = html;
    const backupEl = backupReceived ? document.getElementById('backupStatus') : null;
    if (backupEl) backupEl.innerHTML = html;
  },
  getActiveBank: () => activeBank,
  getActivePresetIdx: () => activePresetIdx,
  isBankLoaded: (letter) => !!BANKS[letter],
});

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
const styleFilterEl = document.getElementById('styleFilter');
if (styleFilterEl) {
  styleFilterEl.innerHTML = '<option value="">All styles</option>' +
    STYLES.map(s => `<option value="${escHtml(s)}">${escHtml(s)}</option>`).join('');
}
renderBankTabs();
switchBank('A');
initFollowControls();
initPanelInput();

// Edits are saved in the library as they are made; what leaving can still lose is an edit
// not yet saved (saves wait for the slider to stop), and the browser asks before leaving
// while presets hold edits not yet sent to the Artemis or downloaded. Browsers show their
// own wording in that dialog: a page cannot ask its own question there.
window.addEventListener('beforeunload', e => {
  const unsaved = pendingSaves.size > 0;
  flushSaves();
  if (!unsaved && DIRTY_PRESETS.size === 0 && DIRTY_BANKS.size === 0) return;
  e.preventDefault();
  e.returnValue = ''; // older Chromium needs it set to show the dialog
});
window.addEventListener('pagehide', flushSaves);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushSaves(); });

// Say at once when this browser cannot reach the Artemis.
{
  const warning = browserWarning({ userAgent: navigator.userAgent, hasWebMidi: 'requestMIDIAccess' in navigator });
  const banner = document.getElementById('browserWarning');
  if (warning && banner) {
    banner.querySelector('span')!.textContent = warning;
    banner.classList.add('open');
  }
}

// Up and down arrows walk the preset list, as filtered.
document.addEventListener('keydown', e => {
  if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const target = e.target as HTMLElement | null;
  if (target?.closest('input, select, textarea, [contenteditable="true"], .pn-ctl')) return; // typing, choosing in a menu, or on a panel control
  if (document.querySelector('.help-overlay.open')) return;
  const items = Array.from(document.querySelectorAll<HTMLElement>('#presetList .preset-item'));
  const next = stepSlot(items.map(el => Number(el.dataset.slot)), activePresetIdx, e.key === 'ArrowDown' ? 1 : -1);
  if (next === null) return;
  e.preventDefault();
  if (next === activePresetIdx) return;
  selectPreset(next);
  document.querySelector('#presetList .preset-item.active')?.scrollIntoView({ block: 'nearest' });
});
// Cmd+S (Ctrl+S) sends the preset to the Artemis: edits are already kept in the library,
// so sending is the save left to do. Without the Artemis, say that nothing is lost.
// Cmd+Z undoes the preset's edits one by one, Cmd+0 returns it to its last saved state.
// In a text field Cmd+Z is the field's own undo.
document.addEventListener('keydown', e => {
  const undoKey = isUndoShortcut(e);
  if (!undoKey && !isRevertShortcut(e)) return;
  if (undoKey && (e.target as HTMLElement | null)?.closest?.('input[type=text], input:not([type]), textarea')) return;
  if (document.querySelector('.help-overlay.open')) return;
  e.preventDefault(); // Cmd+0 is also the browser's zoom reset
  if (undoKey) undoEdit(); else revertPreset();
});

// Cmd+D duplicates the preset into a free slot and sends it to the Artemis.
document.addEventListener('keydown', e => {
  if (!isDuplicateShortcut(e) || e.repeat) return;
  if (document.querySelector('.help-overlay.open')) return;
  e.preventDefault(); // not the browser's bookmark
  void duplicateActivePreset();
});

document.addEventListener('keydown', e => {
  if (!isSaveShortcut(e)) return;
  e.preventDefault(); // not the browser's "Save page as"
  if (e.repeat) return;
  const sendBtn = document.getElementById('sendPresetBtn') as HTMLButtonElement | null;
  if (sendBtn && !sendBtn.disabled) { void sendCurrentPreset(); return; }
  flushSaves();
  document.getElementById('midiStatus')!.textContent =
    'Edits are saved in the library as you make them. To send this preset to the Artemis, select its MIDI output port.';
});
initMidi();
restoreLibrary().then(autoLoadBanks);
