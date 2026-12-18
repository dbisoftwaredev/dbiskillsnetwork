import {
  ACCEPTED_IMAGE_TYPES,
  ASPECT_PRESETS,
  IMAGE_PROFILES,
  IMAGE_QUALITY,
  computeNextScaleDimensions,
} from './image-math.mjs';

export { ACCEPTED_IMAGE_TYPES, ASPECT_PRESETS, IMAGE_PROFILES, IMAGE_QUALITY, computeNextScaleDimensions };

export type ImageProfileId = keyof typeof IMAGE_PROFILES;
export type AspectPresetId = 'landscape' | 'card' | 'square' | 'original' | 'custom';

export type CropPixels = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type PreparedImageResult = {
  blob: Blob;
  mimeType: 'image/webp' | 'image/jpeg';
  width: number;
  height: number;
  bytes: number;
};

function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

async function renderCroppedCanvas(
  image: HTMLImageElement,
  cropPixels: CropPixels,
  rotateDeg: number,
  targetWidth: number,
  targetHeight: number,
): Promise<HTMLCanvasElement> {
  const rad = (rotateDeg * Math.PI) / 180;
  const sin = Math.abs(Math.sin(rad));
  const cos = Math.abs(Math.cos(rad));
  const rotatedW = Math.round(image.naturalWidth * cos + image.naturalHeight * sin);
  const rotatedH = Math.round(image.naturalWidth * sin + image.naturalHeight * cos);

  const stage = document.createElement('canvas');
  stage.width = Math.max(1, rotatedW);
  stage.height = Math.max(1, rotatedH);
  const stageCtx = stage.getContext('2d');
  if (!stageCtx) throw new Error('Unable to initialize image canvas.');

  stageCtx.translate(stage.width / 2, stage.height / 2);
  stageCtx.rotate(rad);
  stageCtx.drawImage(image, -image.naturalWidth / 2, -image.naturalHeight / 2);

  const sx = Math.max(0, Math.min(stage.width - 1, Math.round(cropPixels.x)));
  const sy = Math.max(0, Math.min(stage.height - 1, Math.round(cropPixels.y)));
  const sw = Math.max(1, Math.min(stage.width - sx, Math.round(cropPixels.width)));
  const sh = Math.max(1, Math.min(stage.height - sy, Math.round(cropPixels.height)));

  const out = document.createElement('canvas');
  out.width = Math.max(1, targetWidth);
  out.height = Math.max(1, targetHeight);
  const outCtx = out.getContext('2d');
  if (!outCtx) throw new Error('Unable to initialize output canvas.');
  outCtx.imageSmoothingEnabled = true;
  outCtx.imageSmoothingQuality = 'high';
  outCtx.drawImage(stage, sx, sy, sw, sh, 0, 0, out.width, out.height);
  return out;
}

export async function prepareCroppedImage({
  image,
  cropPixels,
  rotateDeg,
  profileId,
}: {
  image: HTMLImageElement;
  cropPixels: CropPixels;
  rotateDeg: number;
  profileId: ImageProfileId;
}): Promise<PreparedImageResult> {
  const profile = IMAGE_PROFILES[profileId];
  const maxInitialEdge = 2400;
  let width = Math.max(1, Math.round(cropPixels.width));
  let height = Math.max(1, Math.round(cropPixels.height));

  if (Math.max(width, height) > maxInitialEdge) {
    const scale = maxInitialEdge / Math.max(width, height);
    width = Math.max(1, Math.round(width * scale));
    height = Math.max(1, Math.round(height * scale));
  }

  for (let pass = 0; pass < 24; pass += 1) {
    const canvas = await renderCroppedCanvas(image, cropPixels, rotateDeg, width, height);
    let blob = await canvasToBlob(canvas, 'image/webp', IMAGE_QUALITY);
    let mimeType: 'image/webp' | 'image/jpeg' = 'image/webp';
    if (!blob || !blob.type.includes('webp')) {
      blob = await canvasToBlob(canvas, 'image/jpeg', IMAGE_QUALITY);
      mimeType = 'image/jpeg';
    }
    if (!blob) throw new Error('Unable to encode cropped image.');

    if (blob.size <= profile.maxBytes) {
      return {
        blob,
        mimeType,
        width,
        height,
        bytes: blob.size,
      };
    }

    const next = computeNextScaleDimensions(width, height, 0.95, 160);
    if (!next.canShrink) {
      throw new Error(`Image could not be reduced below ${Math.round(profile.maxBytes / 1000)} KB without distorting quality.`);
    }
    width = next.width;
    height = next.height;
  }

  throw new Error(`Image exceeded ${Math.round(profile.maxBytes / 1000)} KB cap after optimization.`);
}
