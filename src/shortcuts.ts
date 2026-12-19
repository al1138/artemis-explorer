/** The keys of a keyboard event that a shortcut looks at. */
export interface KeyPress {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  /** The physical key, whatever the keyboard layout types with it. */
  code?: string;
}

/** Cmd+S on a Mac, Ctrl+S elsewhere: send the current preset to the Artemis. */
export function isSaveShortcut(e: KeyPress): boolean {
  return e.key.toLowerCase() === 's' && (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey;
}

const command = (e: KeyPress) => (e.metaKey || e.ctrlKey) && !e.altKey;

/** Cmd+Z (Ctrl+Z): undo the latest edit of the preset. */
export function isUndoShortcut(e: KeyPress): boolean {
  return command(e) && !e.shiftKey && e.key.toLowerCase() === 'z';
}

/** Cmd+0 (Ctrl+0): return the preset to its last saved state. The 0 key types à on a French keyboard. */
export function isRevertShortcut(e: KeyPress): boolean {
  return command(e) && !e.shiftKey && (e.key === '0' || e.code === 'Digit0' || e.code === 'Numpad0');
}

/** Cmd+D (Ctrl+D): duplicate the preset into a free slot of its bank. */
export function isDuplicateShortcut(e: KeyPress): boolean {
  return command(e) && !e.shiftKey && e.key.toLowerCase() === 'd';
}
