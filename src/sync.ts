import { sameName, soundDifferences } from './pack';
import type { LibraryBank, PresetMeta } from './library';
import type { ArtemisPreset } from './types';

/**
 * Bringing the library's copy of a machine bank up to date.
 *
 * The Artemis cannot be asked for its content: a bank only arrives when the
 * user exports it. What can be done is to make that export update the copy
 * the library already has, instead of piling up a new one, and to keep what
 * the machine does not know of (stars, style, origin) on the presets that
 * are still there, wherever they moved.
 */

/** A same-named preset differing in more settings than this is another sound. */
const MAX_EDITED_SETTINGS = 40;
/** In the same slot, this few differences is a retouch even under a new name. */
const MAX_RENAMED_EDIT = 8;

export interface SlotRef {
  slot: number;
  name: string | null;
}

export interface UpdatePlan {
  /** Metadata for the received presets, same indices. */
  meta: Array<PresetMeta | null>;
  /** Presets found as they were, in the same slot. */
  unchanged: number;
  /** Received slots holding a sound that was in another slot. */
  moved: SlotRef[];
  /** Received slots holding a retouched version of a known preset. */
  edited: SlotRef[];
  /** Received slots holding a sound the library copy did not have. */
  added: SlotRef[];
  /** Slots of the library copy whose sound is nowhere in the received bank. */
  removed: SlotRef[];
}

const ref = (presets: ArtemisPreset[], slot: number): SlotRef => ({ slot, name: presets[slot]?.name ?? null });
const copyMeta = (m: PresetMeta | null | undefined): PresetMeta | null => (m && Object.keys(m).length ? { ...m } : null);

/** What updating `bank` with the bank `received` from the machine would do. Changes nothing. */
export function planUpdate(bank: LibraryBank, received: ArtemisPreset[]): UpdatePlan {
  const old = bank.presets;
  const plan: UpdatePlan = {
    meta: received.map(() => null), unchanged: 0, moved: [], edited: [], added: [], removed: [],
  };
  const oldTaken = new Set<number>();
  const pending = new Set<number>(received.map((_, i) => i));
  const pair = (slot: number, from: number) => {
    plan.meta[slot] = copyMeta(bank.meta[from]);
    oldTaken.add(from);
    pending.delete(slot);
  };
  const diff = (slot: number, from: number) => {
    const a = old[from], b = received[slot];
    return a && b ? soundDifferences(a, b) : Infinity;
  };
  const freeOld = () => old.map((_, j) => j).filter(j => !oldTaken.has(j));

  // 1. Same sound, same slot.
  const inPlace: number[] = [];
  for (const i of [...pending]) {
    if (diff(i, i) === 0) { pair(i, i); plan.unchanged++; inPlace.push(i); }
  }
  // 2. Same sound, another slot.
  for (const i of [...pending]) {
    const from = freeOld().find(j => diff(i, j) === 0);
    if (from === undefined) continue;
    pair(i, from);
    // One more copy of a sound that stayed put (init presets, mostly) is not worth a line.
    const duplicate = inPlace.some(k => soundDifferences(received[k]!, received[i]!) === 0);
    if (duplicate) plan.unchanged++; else plan.moved.push(ref(received, i));
  }
  // 3. Retouched in place.
  for (const i of [...pending]) {
    if (oldTaken.has(i) || !old[i] || !received[i]) continue;
    const d = diff(i, i);
    if (d <= MAX_RENAMED_EDIT || (sameName(old[i]!, received[i]!) && d <= MAX_EDITED_SETTINGS)) {
      pair(i, i);
      plan.edited.push(ref(received, i));
    }
  }
  // 4. Retouched and moved: told by its name.
  for (const i of [...pending]) {
    const from = freeOld().find(j => old[j] && sameName(old[j]!, received[i]!) && diff(i, j) <= MAX_EDITED_SETTINGS);
    if (from !== undefined) { pair(i, from); plan.edited.push(ref(received, i)); }
  }
  // 5. The rest is new.
  for (const i of pending) plan.added.push(ref(received, i));

  for (const j of freeOld()) {
    const gone = old[j];
    if (!gone?.base) continue;
    if (!received.some(p => p && soundDifferences(gone, p) === 0)) plan.removed.push(ref(old, j));
  }
  return plan;
}

/** Whether the update would drop a version of a sound the library copy holds. */
export function isLossy(plan: UpdatePlan): boolean {
  return plan.edited.length > 0 || plan.removed.length > 0;
}

/** Make `bank` the bank `received` from the machine, as planned. */
export function applyUpdate(bank: LibraryBank, received: ArtemisPreset[], plan: UpdatePlan, now: Date): void {
  bank.presets = received;
  bank.meta = plan.meta;
  bank.updatedAt = now.toISOString();
}

/** The update in a line, e.g. "1 new, 2 changed, 61 unchanged". */
export function updateSummary(plan: UpdatePlan): string {
  const parts = [
    [plan.added.length, 'new'], [plan.edited.length, 'changed'], [plan.moved.length, 'moved'],
    [plan.removed.length, 'gone'],
  ].filter(([n]) => (n as number) > 0);
  if (!parts.length) return 'no change';
  return [...parts, [plan.unchanged, 'unchanged']].map(([n, word]) => `${n} ${word}`).join(', ');
}
