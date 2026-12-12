import { describe, it, expect } from 'vitest';
import { artemisPortId } from '../ports';

describe('artemisPortId', () => {
  it('finds the Artemis among the MIDI ports', () => {
    expect(artemisPortId([
      { id: 'a', name: 'IAC Bus 1' }, { id: 'b', name: 'Typhon', manufacturer: 'Dreadbox' },
      { id: 'c', name: 'Artemis', manufacturer: 'Dreadbox' },
    ])).toBe('c');
  });

  it('does not mind the case or what surrounds the name', () => {
    expect(artemisPortId([{ id: 'x', name: 'ARTEMIS MIDI 1' }])).toBe('x');
  });

  it('prefers the port made by Dreadbox when several carry the name', () => {
    expect(artemisPortId([
      { id: 'hub', name: 'Hub Artemis DIN', manufacturer: 'Other' }, { id: 'usb', name: 'Artemis', manufacturer: 'Dreadbox' },
    ])).toBe('usb');
  });

  it('chooses nothing when the Artemis is not there', () => {
    expect(artemisPortId([{ id: 'b', name: 'Typhon', manufacturer: 'Dreadbox' }])).toBeNull();
    expect(artemisPortId([])).toBeNull();
  });
});
