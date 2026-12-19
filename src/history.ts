import type { ArtemisPreset } from './types';

/**
 * The edits made to one preset, to take them back: Cmd+Z undoes them one at
 * a time, Cmd+0 returns to the preset as it was last saved (as it was loaded,
 * or as it was last sent to the Artemis or downloaded). The history holds its
 * own copies of the preset, never the preset itself.
 */
export interface EditHistory {
  /** The preset before each edit, the latest last. */
  undo: ArtemisPreset[];
  /** The preset as last saved; null while nothing has been edited since. */
  saved: ArtemisPreset | null;
  /** The setting of the latest edit, and when it was made: a quick run of edits to one setting is one step. */
  lastGroup: string | null;
  lastAt: number;
}

/** Edits of one setting closer together than this (ms) are one step: a drag, a run of arrow keys. */
const RUN_MS = 1000;

const copy = (p: ArtemisPreset): ArtemisPreset => structuredClone(p);
const same = (a: ArtemisPreset, b: ArtemisPreset) => JSON.stringify(a) === JSON.stringify(b);

export function createHistory(): EditHistory {
  return { undo: [], saved: null, lastGroup: null, lastAt: 0 };
}

/** Note the preset as it is (`before`) an edit of `group` (the setting changed) made at `now`. */
export function recordEdit(h: EditHistory, before: ArtemisPreset, group: string, now: number): void {
  if (!h.saved) h.saved = copy(before);
  const run = group === h.lastGroup && now - h.lastAt < RUN_MS;
  if (!run) h.undo.push(copy(before));
  h.lastGroup = group;
  h.lastAt = now;
}

/** The preset before the latest edit, or null when there is nothing to undo. */
export function undo(h: EditHistory): ArtemisPreset | null {
  h.lastGroup = null;
  return h.undo.pop() ?? null;
}

/** The preset as last saved, or null when `current` is already that; undoable. */
export function revert(h: EditHistory, current: ArtemisPreset): ArtemisPreset | null {
  if (!h.saved || same(h.saved, current)) return null;
  h.undo.push(copy(current));
  h.lastGroup = null;
  return copy(h.saved);
}

/** The preset has been sent to the Artemis or downloaded as it is now. */
export function markSaved(h: EditHistory, current: ArtemisPreset): void {
  h.saved = copy(current);
}

/** Whether `current` is the preset as last saved. */
export function isSaved(h: EditHistory, current: ArtemisPreset): boolean {
  return !h.saved || same(h.saved, current);
}
