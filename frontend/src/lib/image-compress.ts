const MAX_LONG_EDGE_PX = 1600;
const TARGET_MAX_BYTES = 1_000_000;
const INITIAL_QUALITY = 0.8;
const QUALITY_STEPS = [0.8, 0.68, 0.56, 0.45] as const;

export interface CompressedReceiptImage {
  blob: Blob;
  filename: string;
  width: number;
  height: number;
  originalBytes: number;
}

function toJpegFilename(originalName: string): string {
  const base = originalName.replace(/\.[^.]+$/, "").trim() || "receipt";
  return `${base}.jpg`;
}

function loadImage(file: File): Promise<{
  source: ImageBitmap | HTMLImageElement;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === "function") {
    return createImageBitmap(file).then((bitmap) => ({
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      cleanup: () => bitmap.close(),
    }));
  }

  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        source: img,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Could not read this image file."));
    };
    img.src = objectUrl;
  });
}

function canvasToJpegBlob(
  canvas: HTMLCanvasElement,
  quality: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("Could not compress this image."));
          return;
        }
        resolve(blob);
      },
      "image/jpeg",
      quality,
    );
  });
}

/**
 * Resizes and compresses a receipt photo in memory (<=1600px long edge,
 * JPEG ~0.8, targeting <1 MB). Never uploads or persists the image.
 */
export async function compressReceiptImage(
  file: File,
): Promise<CompressedReceiptImage> {
  if (file.type && !file.type.startsWith("image/")) {
    throw new Error("Please pick a JPEG, PNG, or WebP photo of a receipt.");
  }

  const loaded = await loadImage(file);
  try {
    const scale = Math.min(
      1,
      MAX_LONG_EDGE_PX / Math.max(loaded.width, loaded.height, 1),
    );
    let targetWidth = Math.max(1, Math.round(loaded.width * scale));
    let targetHeight = Math.max(1, Math.round(loaded.height * scale));

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Image compression is unavailable in this browser.");
    }

    const draw = (w: number, h: number) => {
      canvas.width = w;
      canvas.height = h;
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(loaded.source, 0, 0, w, h);
    };

    draw(targetWidth, targetHeight);

    let blob = await canvasToJpegBlob(canvas, INITIAL_QUALITY);
    if (blob.size > TARGET_MAX_BYTES) {
      for (const quality of QUALITY_STEPS.slice(1)) {
        blob = await canvasToJpegBlob(canvas, quality);
        if (blob.size <= TARGET_MAX_BYTES) break;
      }
    }

    // One gentle downscale pass if a very dense photo is still over 1 MB.
    if (blob.size > TARGET_MAX_BYTES && Math.max(targetWidth, targetHeight) > 1000) {
      const shrink = 1000 / Math.max(targetWidth, targetHeight);
      targetWidth = Math.max(1, Math.round(targetWidth * shrink));
      targetHeight = Math.max(1, Math.round(targetHeight * shrink));
      draw(targetWidth, targetHeight);
      blob = await canvasToJpegBlob(canvas, 0.72);
    }

    return {
      blob,
      filename: toJpegFilename(file.name),
      width: targetWidth,
      height: targetHeight,
      originalBytes: file.size,
    };
  } finally {
    loaded.cleanup();
  }
}
