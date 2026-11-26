import { describe, expect, it } from 'vitest';
import {
  A4_HEIGHT_PX,
  A4_WIDTH_PX,
  clampManualPreviewScale,
  fitPreviewPage,
  fitPreviewWidth,
  MAX_MANUAL_PREVIEW_SCALE,
  MIN_MANUAL_PREVIEW_SCALE,
} from '../../src/renderer/invoice/previewScale';

describe('invoice preview scale calculations', () => {
  it('fits the page width and never enlarges the initial preview', () => {
    expect(fitPreviewWidth(A4_WIDTH_PX / 2)).toBeCloseTo(0.5);
    expect(fitPreviewWidth(A4_WIDTH_PX * 2)).toBe(1);
  });

  it('fits one full A4 page within the smaller viewport dimension', () => {
    expect(fitPreviewPage(A4_WIDTH_PX, A4_HEIGHT_PX / 2)).toBeCloseTo(0.5);
    expect(fitPreviewPage(A4_WIDTH_PX / 2, A4_HEIGHT_PX)).toBeCloseTo(0.5);
  });

  it('returns zero for a viewport with no usable page area', () => {
    expect(fitPreviewPage(0, 0)).toBe(0);
    expect(fitPreviewWidth(0)).toBe(0);
  });

  it('clamps manual zoom at the minimum and maximum', () => {
    expect(clampManualPreviewScale(0.1)).toBe(MIN_MANUAL_PREVIEW_SCALE);
    expect(clampManualPreviewScale(2)).toBe(MAX_MANUAL_PREVIEW_SCALE);
    expect(clampManualPreviewScale(1.2)).toBeCloseTo(1.2);
  });
});
