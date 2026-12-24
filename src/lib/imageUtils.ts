import { SCHEMA_LIMITS } from '../types/models';

export interface CompressedImage {
  dataUrl: string;
  mimeType: 'image/jpeg';
  fileName: string;
}

/**
 * Compresses any uploaded garment image to a clean JPEG data URL sized safely
 * within Firestore's document limits while preserving crisp fabric/detail clarity.
 */
export async function compressImageFile(file: File): Promise<CompressedImage> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please upload an image file (JPG, PNG, or WebP).');
  }

  const originalDataUrl = await readFileAsDataUrl(file);
  const img = await loadImage(originalDataUrl);

  let maxDim = 1080;
  let quality = 0.82;
  let output = renderToJpeg(img, maxDim, quality);

  // Iteratively tighten compression if needed to remain well below schema maxLength.
  while (output.length > SCHEMA_LIMITS.assetDataUrlMax && maxDim >= 520) {
    quality = Math.max(0.55, quality - 0.1);
    if (quality <= 0.56) {
      maxDim -= 160;
      quality = 0.78;
    }
    output = renderToJpeg(img, maxDim, quality);
  }

  if (output.length > SCHEMA_LIMITS.assetDataUrlMax) {
    throw new Error('Image is too detailed to fit. Please try a smaller photo.');
  }

  const baseName = file.name.replace(/\.[^/.]+$/, '') || 'garment-photo';
  return {
    dataUrl: output,
    mimeType: 'image/jpeg',
    fileName: `${baseName.slice(0, 180)}.jpg`,
  };
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load the selected image.'));
    img.src = src;
  });
}

function renderToJpeg(img: HTMLImageElement, maxDim: number, quality: number): string {
  const ratio = Math.min(1, maxDim / Math.max(img.width, img.height));
  const width = Math.max(1, Math.round(img.width * ratio));
  const height = Math.max(1, Math.round(img.height * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Image processing is not supported in this browser.');

  // Fill with white so transparent PNG garment photos render cleanly in JPEG.
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  return canvas.toDataURL('image/jpeg', quality);
}

/**
 * Loads the brand logo asset as a PNG data URL for embedding inside generated PDFs.
 */
export async function loadStaticImageAsDataUrl(url: string): Promise<string | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const blob = await response.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export function getImageDimensions(dataUrl: string): Promise<{ width: number; height: number }> {
  return loadImage(dataUrl).then((img) => ({ width: img.width, height: img.height }));
}
