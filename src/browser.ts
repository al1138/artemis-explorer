/** What the app looks at to tell whether this browser can reach the Artemis. */
export interface BrowserInfo {
  userAgent: string;
  /** Whether `navigator.requestMIDIAccess` exists. */
  hasWebMidi: boolean;
}

/**
 * The warning to show when the page opens in a browser that cannot talk to the
 * Artemis, or null when it can. Browsing, rating and files work everywhere;
 * MIDI needs Chrome or Edge (or another Chromium browser).
 */
export function browserWarning({ userAgent, hasWebMidi }: BrowserInfo): string | null {
  const rest = 'Browsing presets and loading .syx files still work. To receive from the Artemis, send to it or use Follow, open this page in Chrome or Edge.';
  if (/Firefox\//.test(userAgent)) {
    return `Firefox does not show the Artemis: its MIDI support is incomplete. ${rest}`;
  }
  if (!hasWebMidi) return `This browser has no Web MIDI, so the app cannot talk to the Artemis. ${rest}`;
  return null;
}
