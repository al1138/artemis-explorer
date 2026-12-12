import { describe, it, expect } from 'vitest';
import { browserWarning } from '../browser';

const CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const EDGE = CHROME + ' Edg/131.0.0.0';
const FIREFOX = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0';
const SAFARI = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';

describe('browserWarning', () => {
  it('has nothing to say in Chrome or Edge', () => {
    expect(browserWarning({ userAgent: CHROME, hasWebMidi: true })).toBeNull();
    expect(browserWarning({ userAgent: EDGE, hasWebMidi: true })).toBeNull();
  });

  it('warns that MIDI is missing in a browser without Web MIDI, such as Safari', () => {
    const text = browserWarning({ userAgent: SAFARI, hasWebMidi: false });
    expect(text).toMatch(/cannot talk to the Artemis/);
    expect(text).toMatch(/Chrome or Edge/);
  });

  it('warns in Firefox even though it announces Web MIDI: it does not show the Artemis', () => {
    const text = browserWarning({ userAgent: FIREFOX, hasWebMidi: true });
    expect(text).toMatch(/Firefox/);
    expect(text).toMatch(/Chrome or Edge/);
  });

  it('warns in any browser lacking Web MIDI, whatever it calls itself', () => {
    expect(browserWarning({ userAgent: CHROME, hasWebMidi: false })).toMatch(/Chrome or Edge/);
  });
});
