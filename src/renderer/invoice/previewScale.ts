export const A4_WIDTH_PX = (210 * 96) / 25.4;
export const A4_HEIGHT_PX = (297 * 96) / 25.4;
export const MIN_MANUAL_PREVIEW_SCALE = 0.5;
export const MAX_MANUAL_PREVIEW_SCALE = 1.5;
export const MANUAL_PREVIEW_SCALE_STEP = 0.1;

/** Calculates the initial or resized fit-to-width scale, capped at 100%. */
export function fitPreviewWidth(availableWidth: number): number {
  return Math.min(1, Math.max(0, availableWidth / A4_WIDTH_PX));
}

/** Calculates a fit-page scale when the preview viewport has a bounded height. */
export function fitPreviewPage(
  availableWidth: number,
  availableHeight: number,
): number {
  return Math.min(
    fitPreviewWidth(availableWidth),
    Math.max(0, availableHeight / A4_HEIGHT_PX),
  );
}

/** Keeps manual preview zoom within its supported range. */
export function clampManualPreviewScale(scale: number): number {
  return Math.min(
    MAX_MANUAL_PREVIEW_SCALE,
    Math.max(MIN_MANUAL_PREVIEW_SCALE, scale),
  );
}
