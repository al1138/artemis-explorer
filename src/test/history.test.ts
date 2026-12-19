import { describe, it, expect } from 'vitest';
import { createHistory, recordEdit, undo, revert, markSaved, isSaved } from '../history';
import type { ArtemisPreset } from '../types';

const preset = (cut: number, name: string | null = null): ArtemisPreset =>
  ({ name, base: { lpf_cut: cut } } as unknown as ArtemisPreset);

describe('undo', () => {
  it('goes back one edit at a time, as far as the first', () => {
    const h = createHistory();
    recordEdit(h, preset(0.1), 'lpf_cut', 0);
    recordEdit(h, preset(0.2, 'A'), 'name', 10_000);
    recordEdit(h, preset(0.2, 'AB'), 'lpf_reson', 20_000);
    expect(undo(h)).toEqual(preset(0.2, 'AB'));
    expect(undo(h)).toEqual(preset(0.2, 'A'));
    expect(undo(h)).toEqual(preset(0.1));
    expect(undo(h)).toBeNull();
  });

  it('takes back a whole drag in one go: edits of the same setting in a quick run', () => {
    const h = createHistory();
    recordEdit(h, preset(0.1), 'lpf_cut', 0);
    recordEdit(h, preset(0.11), 'lpf_cut', 50);
    recordEdit(h, preset(0.12), 'lpf_cut', 100);
    expect(undo(h)).toEqual(preset(0.1));
    expect(undo(h)).toBeNull();
  });

  it('keeps apart two moves of a setting separated by a pause', () => {
    const h = createHistory();
    recordEdit(h, preset(0.1), 'lpf_cut', 0);
    recordEdit(h, preset(0.5), 'lpf_cut', 5000);
    expect(undo(h)).toEqual(preset(0.5));
  });

  it('keeps apart an edit made just after an undo', () => {
    const h = createHistory();
    recordEdit(h, preset(0.1), 'lpf_cut', 0);
    undo(h);
    recordEdit(h, preset(0.1), 'lpf_cut', 10);
    recordEdit(h, preset(0.15), 'lpf_reson', 20);
    expect(undo(h)).toEqual(preset(0.15));
  });

  it('keeps its own copies: later changes to the preset do not reach them', () => {
    const h = createHistory();
    const p = preset(0.1);
    recordEdit(h, p, 'lpf_cut', 0);
    (p.base as Record<string, unknown>)['lpf_cut'] = 0.9;
    expect(undo(h)).toEqual(preset(0.1));
  });
});

describe('revert', () => {
  it('goes back to the preset as it was before the first edit', () => {
    const h = createHistory();
    recordEdit(h, preset(0.1), 'lpf_cut', 0);
    recordEdit(h, preset(0.2), 'lpf_reson', 5000);
    expect(revert(h, preset(0.3))).toEqual(preset(0.1));
  });

  it('goes back to the preset as it was last sent or downloaded', () => {
    const h = createHistory();
    recordEdit(h, preset(0.1), 'lpf_cut', 0);
    markSaved(h, preset(0.2));
    recordEdit(h, preset(0.2), 'lpf_reson', 5000);
    expect(revert(h, preset(0.3))).toEqual(preset(0.2));
  });

  it('can itself be undone', () => {
    const h = createHistory();
    recordEdit(h, preset(0.1), 'lpf_cut', 0);
    revert(h, preset(0.3));
    expect(undo(h)).toEqual(preset(0.3));
  });

  it('has nothing to do when the preset is as saved', () => {
    const h = createHistory();
    expect(revert(h, preset(0.1))).toBeNull();
    recordEdit(h, preset(0.1), 'lpf_cut', 0);
    expect(revert(h, preset(0.1))).toBeNull();
  });
});

describe('isSaved', () => {
  it('tells whether the preset is back to its saved state', () => {
    const h = createHistory();
    expect(isSaved(h, preset(0.1))).toBe(true); // nothing edited
    recordEdit(h, preset(0.1), 'lpf_cut', 0);
    expect(isSaved(h, preset(0.2))).toBe(false);
    expect(isSaved(h, preset(0.1))).toBe(true);
  });
});
