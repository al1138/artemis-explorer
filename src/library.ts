import { classifyPreset } from './classifier';
import type { ArtemisPreset, BankLetter } from './types';

/**
 * The library: named banks kept in the browser, beyond the eight tabs.
 *
 * Ratings and styles live beside the presets (`meta[slot]`), never inside
 * them, so nothing the machine does not know is ever sent to it.
 */
/** Where a sound comes from. */
export type PresetOrigin = 'factory' | 'personal' | 'purchased';
export const ORIGINS: PresetOrigin[] = ['factory', 'personal', 'purchased'];

export interface PresetMeta {
  /** 1 to 5; absent when not rated. */
  stars?: number;
  /** Style chosen by the user; absent to use the automatic one. */
  style?: string;
  /** Origin of this preset when it differs from its bank's; absent to follow the bank. */
  origin?: PresetOrigin;
  /** Name of the sound pack this preset comes from, when it has its own origin. */
  pack?: string;
}

export interface LibraryBank {
  id: string;
  name: string;
  presets: ArtemisPreset[];
  /** Same indices as `presets`; slots may be empty. */
  meta: Array<PresetMeta | null | undefined>;
  /** Origin of the bank's presets unless a preset says otherwise; absent when unknown. */
  origin?: PresetOrigin;
  /** Name of the sound pack the bank comes from, e.g. "Creatures (Limbic Bits)". */
  pack?: string;
  /** The machine bank this is the copy of: receiving that bank again updates it. */
  machineBank?: BankLetter;
  createdAt: string;
  updatedAt: string;
}

/** Which library bank each tab shows. Tabs not listed show their factory bank. */
export type Workspace = Partial<Record<BankLetter, string>>;

export function createLibraryBank(id: string, name: string, presets: ArtemisPreset[], now: Date): LibraryBank {
  const stamp = now.toISOString();
  return { id, name, presets, meta: [], createdAt: stamp, updatedAt: stamp };
}

// ---------------------------------------------------------------------------
// Names
// ---------------------------------------------------------------------------
export function receivedBankName(letter: BankLetter, now: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  const day = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  return `Bank ${letter} · ${day} ${two(now.getHours())}:${two(now.getMinutes())}`;
}

const RECEIVED_NAME = /^Bank ([A-H]) · \d{4}-\d\d-\d\d \d\d:\d\d(?: \(\d+\))?$/;

/** Whether a name is one given automatically to a received bank (the user has not renamed it). */
export function isReceivedBankName(name: string): boolean {
  return RECEIVED_NAME.test(name);
}

/** The machine bank a library bank is the copy of, if any. */
export function machineLetter(bank: LibraryBank): BankLetter | null {
  return bank.machineBank ?? (RECEIVED_NAME.exec(bank.name)?.[1] as BankLetter | undefined) ?? null;
}

/** The library's current copy of a machine bank: the most recently updated one. */
export function machineCopy(banks: LibraryBank[], letter: BankLetter): LibraryBank | undefined {
  return banks
    .filter(b => machineLetter(b) === letter)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
}

export function bankNameFromFile(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, '');
}

export function uniqueBankName(name: string, taken: string[]): string {
  if (!taken.includes(name)) return name;
  let n = 2;
  while (taken.includes(`${name} (${n})`)) n++;
  return `${name} (${n})`;
}

export function pruneWorkspace(workspace: Workspace, knownIds: string[]): Workspace {
  const kept: Workspace = {};
  for (const [letter, id] of Object.entries(workspace) as Array<[BankLetter, string]>) {
    if (knownIds.includes(id)) kept[letter] = id;
  }
  return kept;
}

// ---------------------------------------------------------------------------
// Stars and style
// ---------------------------------------------------------------------------
function metaAt(bank: LibraryBank, slot: number): PresetMeta {
  return (bank.meta[slot] ??= {});
}

/** Rate a preset from 1 to 5; 0 removes the rating. */
export function setStars(bank: LibraryBank, slot: number, stars: number): void {
  const meta = metaAt(bank, slot);
  const n = Math.max(0, Math.min(5, Math.round(stars)));
  if (n === 0) delete meta.stars; else meta.stars = n;
}

/** Choose a preset's style; null goes back to the automatic one. */
export function setStyle(bank: LibraryBank, slot: number, style: string | null): void {
  const meta = metaAt(bank, slot);
  if (style) meta.style = style; else delete meta.style;
}

function writeSource(target: { origin?: PresetOrigin; pack?: string }, origin: PresetOrigin | null, pack?: string): void {
  delete target.origin;
  delete target.pack;
  if (!origin) return;
  target.origin = origin;
  if (pack?.trim()) target.pack = pack.trim();
}

/** Say where every preset of a bank comes from, and from which pack; null for unknown. */
export function setBankOrigin(bank: LibraryBank, origin: PresetOrigin | null, pack?: string): void {
  writeSource(bank, origin, pack);
}

/** Say where one preset comes from; null to follow its bank again. */
export function setOrigin(bank: LibraryBank, slot: number, origin: PresetOrigin | null, pack?: string): void {
  writeSource(metaAt(bank, slot), origin, pack);
}

export interface PresetSource {
  origin: PresetOrigin | null;
  pack: string | null;
}

/** A preset with its own origin answers for itself; the others follow their bank. */
export function presetSource(bank: LibraryBank, slot: number): PresetSource {
  const own = bank.meta[slot];
  const from = own?.origin ? own : bank;
  return { origin: from.origin ?? null, pack: from.pack ?? null };
}

export function presetOrigin(bank: LibraryBank, slot: number): PresetOrigin | null {
  return presetSource(bank, slot).origin;
}

/** Every pack name used in the given banks, sorted. */
export function packNames(banks: LibraryBank[]): string[] {
  const names = new Set<string>();
  for (const b of banks) {
    if (b.pack) names.add(b.pack);
    for (const m of b.meta) if (m?.pack) names.add(m.pack);
  }
  return [...names].sort((x, y) => x.localeCompare(y));
}

export function presetStyle(preset: ArtemisPreset, meta: PresetMeta | null | undefined): string {
  return meta?.style ?? classifyPreset(preset);
}

export function bankSummary(bank: LibraryBank): { count: number; rated: number; average: number } {
  const stars = bank.meta.map(m => m?.stars ?? 0).filter(s => s > 0);
  const total = stars.reduce((a, b) => a + b, 0);
  return {
    count: bank.presets.filter(p => p !== undefined).length,
    rated: stars.length,
    average: stars.length ? total / stars.length : 0,
  };
}

export interface PresetFilter {
  minStars?: number;
  style?: string;
  origin?: PresetOrigin;
  pack?: string;
}

/** `source` is the preset's effective origin and pack (see presetSource), needed only to filter on them. */
export function matchesFilter(
  preset: ArtemisPreset, meta: PresetMeta | null | undefined, filter: PresetFilter, source: Partial<PresetSource> = {},
): boolean {
  if (filter.origin && source.origin !== filter.origin) return false;
  if (filter.pack && source.pack !== filter.pack) return false;
  if (filter.minStars && (meta?.stars ?? 0) < filter.minStars) return false;
  if (filter.style && presetStyle(preset, meta) !== filter.style) return false;
  return true;
}

// ---------------------------------------------------------------------------
// Backup: one .syx per bank plus a manifest carrying names and ratings
// ---------------------------------------------------------------------------
export const MANIFEST_FILE = 'library.json';
const MANIFEST_FORMAT = 'artemis-explorer-library';

export interface ManifestEntry {
  id: string;
  name: string;
  file: string;
  origin?: PresetOrigin;
  pack?: string;
  machineBank?: BankLetter;
  createdAt: string;
  updatedAt: string;
  meta: Array<PresetMeta | null>;
}

export interface LibraryManifest {
  format: typeof MANIFEST_FORMAT;
  version: 1;
  banks: ManifestEntry[];
}

function safeFileStem(name: string): string {
  return name.replace(/[/\\:*?"<>|]/g, '_').trim() || 'bank';
}

function isEmptyMeta(m: PresetMeta | null | undefined): boolean {
  return !m || (m.stars === undefined && m.style === undefined && m.origin === undefined);
}

export function buildManifest(banks: LibraryBank[]): LibraryManifest {
  const stems: string[] = [];
  const entries = banks.map((b): ManifestEntry => {
    const stem = uniqueBankName(safeFileStem(b.name), stems);
    stems.push(stem);
    return {
      id: b.id, name: b.name, file: `${stem}.syx`,
      ...(b.origin ? { origin: b.origin } : {}),
      ...(b.pack ? { pack: b.pack } : {}),
      ...(b.machineBank ? { machineBank: b.machineBank } : {}),
      createdAt: b.createdAt, updatedAt: b.updatedAt,
      meta: Array.from({ length: b.meta.length }, (_, i) => (isEmptyMeta(b.meta[i]) ? null : { ...b.meta[i] })),
    };
  });
  return { format: MANIFEST_FORMAT, version: 1, banks: entries };
}

/**
 * Rebuild library banks from a manifest and the presets parsed from its
 * files. Banks whose file is missing are skipped.
 */
export function restoreFromManifest(manifest: unknown, presetsByFile: Record<string, ArtemisPreset[]>): LibraryBank[] {
  const m = manifest as Partial<LibraryManifest> | null;
  if (m?.format !== MANIFEST_FORMAT || !Array.isArray(m.banks)) {
    throw new Error('Not an Artemis Explorer library backup.');
  }
  const banks: LibraryBank[] = [];
  for (const e of m.banks) {
    const presets = presetsByFile[e.file];
    if (!presets) continue;
    banks.push({
      id: e.id, name: e.name, presets, meta: Array.isArray(e.meta) ? e.meta : [],
      ...(e.origin && ORIGINS.includes(e.origin) ? { origin: e.origin } : {}),
      ...(typeof e.pack === 'string' && e.pack ? { pack: e.pack } : {}),
      ...(typeof e.machineBank === 'string' && /^[A-H]$/.test(e.machineBank) ? { machineBank: e.machineBank } : {}),
      createdAt: e.createdAt, updatedAt: e.updatedAt,
    });
  }
  return banks;
}
