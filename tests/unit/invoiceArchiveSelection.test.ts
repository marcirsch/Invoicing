import { describe, expect, it } from 'vitest';
import {
  reconcileArchiveSelection,
  toggleArchiveSelection,
  toggleVisibleArchiveSelection,
} from '../../src/renderer/components/invoiceArchiveSelection';

describe('archive selection helpers', () => {
  it('toggles one ID reversibly', () => {
    expect(toggleArchiveSelection(new Set(), 'a')).toEqual(new Set(['a']));
    expect(toggleArchiveSelection(new Set(['a']), 'a')).toEqual(new Set());
  });

  it('selects and deselects visible IDs while retaining hidden IDs', () => {
    const selected = new Set(['hidden', 'a']);
    expect(toggleVisibleArchiveSelection(selected, ['a', 'b'])).toEqual(
      new Set(['hidden', 'a', 'b']),
    );
    expect(
      toggleVisibleArchiveSelection(new Set(['hidden', 'a', 'b']), ['a', 'b']),
    ).toEqual(new Set(['hidden']));
    expect(toggleVisibleArchiveSelection(selected, [])).toEqual(selected);
  });

  it('prunes IDs no longer in the refreshed archive', () => {
    expect(
      reconcileArchiveSelection(new Set(['a', 'gone']), ['a', 'b']),
    ).toEqual(new Set(['a']));
  });
});
