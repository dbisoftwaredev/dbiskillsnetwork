export const IMAGE_QUALITY = 0.97;

export const IMAGE_PROFILES = {
  compact: {
    id: 'compact',
    label: 'Compact (<= 100 KB)',
    maxBytes: 100_000,
    targetBytes: 80_000,
  },
  standard: {
    id: 'standard',
    label: 'Standard (<= 250 KB)',
    maxBytes: 250_000,
    targetBytes: 230_000,
  },
  larger: {
    id: 'larger',
    label: 'Larger (<= 300 KB)',
    maxBytes: 300_000,
    targetBytes: 280_000,
  },
};

export const ASPECT_PRESETS = [
  { id: 'landscape', label: 'Landscape (16:9)', ratio: 16 / 9 },
  { id: 'card', label: 'Card (4:3)', ratio: 4 / 3 },
  { id: 'square', label: 'Square (1:1)', ratio: 1 },
  { id: 'original', label: 'Original', ratio: undefined },
  { id: 'custom', label: 'Custom (W:H)', ratio: undefined },
];

export const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/**
 * Computes gently stepped-down integer dimensions while preserving the crop's aspect ratio.
 */
export function computeNextScaleDimensions(width, height, factor = 0.95, minEdge = 160) {
  if (width <= 0 || height <= 0) {
    throw new Error('Width and height must be positive.');
  }
  const safeFactor = factor > 0 && factor < 1 ? factor : 0.95;
  const minCurrent = Math.min(width, height);
  if (minCurrent <= minEdge) {
    return { width: Math.round(width), height: Math.round(height), canShrink: false };
  }
  const effectiveFactor = Math.max(safeFactor, minEdge / minCurrent);
  const nextWidth = Math.max(1, Math.round(width * effectiveFactor));
  const nextHeight = Math.max(1, Math.round(height * effectiveFactor));
  return {
    width: nextWidth,
    height: nextHeight,
    canShrink: nextWidth < width || nextHeight < height,
  };
}
