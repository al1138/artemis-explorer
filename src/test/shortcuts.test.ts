import { describe, it, expect } from 'vitest';
import { isSaveShortcut } from '../shortcuts';

const key = (k: string, mods: Partial<{ metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean }> = {}) =>
  ({ key: k, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...mods });

describe('isSaveShortcut', () => {
  it('is Cmd+S on a Mac and Ctrl+S elsewhere', () => {
    expect(isSaveShortcut(key('s', { metaKey: true }))).toBe(true);
    expect(isSaveShortcut(key('s', { ctrlKey: true }))).toBe(true);
  });
  it('ignores the case of the letter (Caps Lock)', () => {
    expect(isSaveShortcut(key('S', { metaKey: true }))).toBe(true);
  });
  it('is not a plain S, typed in a name', () => {
    expect(isSaveShortcut(key('s'))).toBe(false);
  });
  it('leaves Shift and Alt variants to the browser', () => {
    expect(isSaveShortcut(key('s', { metaKey: true, shiftKey: true }))).toBe(false);
    expect(isSaveShortcut(key('s', { ctrlKey: true, altKey: true }))).toBe(false);
  });
  it('is not another letter', () => {
    expect(isSaveShortcut(key('d', { metaKey: true }))).toBe(false);
  });
});

import { isUndoShortcut, isRevertShortcut } from '../shortcuts';

describe('isUndoShortcut', () => {
  it('is Cmd+Z (Ctrl+Z), not Shift+Cmd+Z', () => {
    expect(isUndoShortcut(key('z', { metaKey: true }))).toBe(true);
    expect(isUndoShortcut(key('z', { ctrlKey: true }))).toBe(true);
    expect(isUndoShortcut(key('z', { metaKey: true, shiftKey: true }))).toBe(false);
    expect(isUndoShortcut(key('z'))).toBe(false);
  });
});

describe('isRevertShortcut', () => {
  it('is Cmd+0 (Ctrl+0)', () => {
    expect(isRevertShortcut(key('0', { metaKey: true }))).toBe(true);
    expect(isRevertShortcut(key('0', { ctrlKey: true }))).toBe(true);
    expect(isRevertShortcut(key('0'))).toBe(false);
  });

  it('is the 0 key on a French keyboard too, where it types à', () => {
    expect(isRevertShortcut({ ...key('à', { metaKey: true }), code: 'Digit0' })).toBe(true);
  });
});

import { isDuplicateShortcut } from '../shortcuts';

describe('isDuplicateShortcut', () => {
  it('is Cmd+D (Ctrl+D), not with Shift or Alt', () => {
    expect(isDuplicateShortcut(key('d', { metaKey: true }))).toBe(true);
    expect(isDuplicateShortcut(key('D', { ctrlKey: true }))).toBe(true);
    expect(isDuplicateShortcut(key('d', { metaKey: true, shiftKey: true }))).toBe(false);
    expect(isDuplicateShortcut(key('d', { metaKey: true, altKey: true }))).toBe(false);
    expect(isDuplicateShortcut(key('d'))).toBe(false);
  });
});
