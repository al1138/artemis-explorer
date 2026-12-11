import { classifyPreset } from './classifier';
import type { ArtemisPreset, BankLetter } from './types';

/**
 * The library: named banks kept in the browser, beyond the eight tabs.
 *
 * Ratings and styles live beside the presets (`meta[slot]`), never inside
 * them, so nothing the machine does not know is ever sent to it.
 */
export interface PresetMeta {
  /** 1 to 5; absent when not rated. */
  stars?: number;
  /** Style chosen by the user; absent to use the automatic one. */
  style?: string;
}

export interface LibraryBank {
  id: string;
  name: string;
  presets: ArtemisPreset[];
  /** Same indices as `presets`; slots may be empty. */
  meta: Array<PresetMeta | null | undefined>;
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
}

export function matchesFilter(preset: ArtemisPreset, meta: PresetMeta | null | undefined, filter: PresetFilter): boolean {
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
  return !m || (m.stars === undefined && m.style === undefined);
}

export function buildManifest(banks: LibraryBank[]): LibraryManifest {
  const stems: string[] = [];
  const entries = banks.map((b): ManifestEntry => {
    const stem = uniqueBankName(safeFileStem(b.name), stems);
    stems.push(stem);
    return {
      id: b.id, name: b.name, file: `${stem}.syx`,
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
      createdAt: e.createdAt, updatedAt: e.updatedAt,
    });
  }
  return banks;
}
