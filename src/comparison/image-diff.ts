import {
  DEFAULT_COMPARISON_SETTINGS,
  type VisualDiffSummary,
} from "./comparison-types";

export interface PixelBuffer {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export interface PixelDiffResult {
  width: number;
  height: number;
  totalPixels: number;
  changedPixels: number;
  changedPercentage: number;
  diffData: Uint8ClampedArray;
}

/**
 * Pure pixel-by-pixel comparison between two RGBA buffers.
 * Highlights changed pixels in a readable coral-red over a dimmed grayscale
 * background of the "after" image.
 */
export function computePixelDiff(
  before: PixelBuffer,
  after: PixelBuffer,
  threshold: number = DEFAULT_COMPARISON_SETTINGS.pixelThreshold,
): PixelDiffResult {
  const width = Math.max(before.width, after.width);
  const height = Math.max(before.height, after.height);
  const totalPixels = width * height;
  const diffData = new Uint8ClampedArray(totalPixels * 4);
  let changedPixels = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const outIdx = (y * width + x) * 4;
      const inBefore = x < before.width && y < before.height;
      const inAfter = x < after.width && y < after.height;

      if (!inBefore || !inAfter) {
        // Out-of-overlap region when dimensions differ
        diffData[outIdx] = 217;
        diffData[outIdx + 1] = 164;
        diffData[outIdx + 2] = 85;
        diffData[outIdx + 3] = 255;
        changedPixels += 1;
        continue;
      }

      const bIdx = (y * before.width + x) * 4;
      const aIdx = (y * after.width + x) * 4;

      const dr = Math.abs(before.data[bIdx] - after.data[aIdx]);
      const dg = Math.abs(before.data[bIdx + 1] - after.data[aIdx + 1]);
      const db = Math.abs(before.data[bIdx + 2] - after.data[aIdx + 2]);
      const da = Math.abs(before.data[bIdx + 3] - after.data[aIdx + 3]);

      const maxDelta = Math.max(dr, dg, db, da);
      if (maxDelta > threshold) {
        changedPixels += 1;
        diffData[outIdx] = 239;
        diffData[outIdx + 1] = 95;
        diffData[outIdx + 2] = 108;
        diffData[outIdx + 3] = 255;
      } else {
        const lum = Math.round(
          (after.data[aIdx] * 0.299 +
            after.data[aIdx + 1] * 0.587 +
            after.data[aIdx + 2] * 0.114) *
            0.35,
        );
        diffData[outIdx] = lum;
        diffData[outIdx + 1] = lum;
        diffData[outIdx + 2] = lum;
        diffData[outIdx + 3] = 255;
      }
    }
  }

  const changedPercentage =
    totalPixels === 0
      ? 0
      : Math.round((changedPixels / totalPixels) * 10000) / 100;

  return {
    width,
    height,
    totalPixels,
    changedPixels,
    changedPercentage,
    diffData,
  };
}

function loadImageFromBlob(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not decode screenshot image for comparison."));
    };
    img.src = url;
  });
}

function drawToBuffer(
  img: HTMLImageElement,
  targetWidth: number,
  targetHeight: number,
): PixelBuffer {
  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("2D canvas context is unavailable for pixel comparison.");
  }
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
  const imageData = ctx.getImageData(0, 0, targetWidth, targetHeight);
  return {
    width: imageData.width,
    height: imageData.height,
    data: imageData.data,
  };
}

/**
 * Generates a pixel-level visual diff between two screenshot Blobs in the
 * browser, downscaling proportionally when larger than `maxDimension`.
 */
export async function compareScreenshots(
  beforeBlob: Blob,
  afterBlob: Blob,
  options: {
    threshold?: number;
    maxDimension?: number;
  } = {},
): Promise<VisualDiffSummary> {
  const threshold =
    options.threshold ?? DEFAULT_COMPARISON_SETTINGS.pixelThreshold;
  const maxDimension =
    options.maxDimension ?? DEFAULT_COMPARISON_SETTINGS.maxDiffDimension;

  const [beforeImg, afterImg] = await Promise.all([
    loadImageFromBlob(beforeBlob),
    loadImageFromBlob(afterBlob),
  ]);

  const origBefore = { width: beforeImg.naturalWidth, height: beforeImg.naturalHeight };
  const origAfter = { width: afterImg.naturalWidth, height: afterImg.naturalHeight };
  const dimensionsMismatch =
    origBefore.width !== origAfter.width ||
    origBefore.height !== origAfter.height;

  const maxSrcDim = Math.max(
    origBefore.width,
    origBefore.height,
    origAfter.width,
    origAfter.height,
    1,
  );
  const scale = maxSrcDim > maxDimension ? maxDimension / maxSrcDim : 1;
  const downscaled = scale < 1;

  const bW = Math.max(1, Math.round(origBefore.width * scale));
  const bH = Math.max(1, Math.round(origBefore.height * scale));
  const aW = Math.max(1, Math.round(origAfter.width * scale));
  const aH = Math.max(1, Math.round(origAfter.height * scale));

  const bufBefore = drawToBuffer(beforeImg, bW, bH);
  const bufAfter = drawToBuffer(afterImg, aW, aH);
  const diff = computePixelDiff(bufBefore, bufAfter, threshold);

  let diffDataUrl: string | null = null;
  if (typeof document !== "undefined") {
    const outCanvas = document.createElement("canvas");
    outCanvas.width = diff.width;
    outCanvas.height = diff.height;
    const ctx = outCanvas.getContext("2d");
    if (ctx) {
      const clamped = new Uint8ClampedArray(diff.diffData);
      const imageData = new ImageData(clamped, diff.width, diff.height);
      ctx.putImageData(imageData, 0, 0);
      diffDataUrl = outCanvas.toDataURL("image/png");
    }
  }

  return {
    width: diff.width,
    height: diff.height,
    originalBeforeSize: origBefore,
    originalAfterSize: origAfter,
    downscaled,
    dimensionsMismatch,
    totalPixels: diff.totalPixels,
    changedPixels: diff.changedPixels,
    changedPercentage: diff.changedPercentage,
    threshold,
    diffDataUrl,
  };
}
