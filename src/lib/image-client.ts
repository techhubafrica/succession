"use client";

export type ClientImageKind = "logo" | "cover" | "avatar";

const ALLOWED_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Could not read that image."));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not decode that image."));
    img.src = src;
  });
}

/**
 * Validates and optimizes PNG/JPEG/WebP images on the client before upload so large
 * high-resolution logos or banners never fail server payload limits, while preserving
 * transparent PNG backgrounds for logos.
 */
export async function optimizeImageFileToDataUrl(
  file: File,
  kind: ClientImageKind = "logo",
): Promise<string> {
  if (!ALLOWED_TYPES.has(file.type)) {
    throw new Error("Use a PNG, JPEG, or WebP image. SVG files are not allowed.");
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const maxDim = kind === "cover" ? 1600 : 512;
  const maxDataUrlLen = 1_400_000;

  // Small already-compatible files can pass through directly unless they exceed dimensions
  try {
    const img = await loadImage(rawDataUrl);
    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    if (!width || !height) return rawDataUrl;

    const needsResize = width > maxDim || height > maxDim;
    if (!needsResize && rawDataUrl.length <= maxDataUrlLen) {
      return rawDataUrl;
    }

    const scale = Math.min(1, maxDim / Math.max(width, height));
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return rawDataUrl;

    ctx.clearRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    // Keep PNG for logos (preserves alpha transparency); use JPEG for photographic covers
    if (kind === "logo" && (file.type === "image/png" || file.type === "image/webp")) {
      const pngUrl = canvas.toDataURL("image/png");
      if (pngUrl.length <= maxDataUrlLen) return pngUrl;
      const webpUrl = canvas.toDataURL("image/webp", 0.9);
      if (webpUrl.startsWith("data:image/webp") && webpUrl.length <= maxDataUrlLen) return webpUrl;
    }

    for (const quality of [0.88, 0.78, 0.65]) {
      const jpegUrl = canvas.toDataURL("image/jpeg", quality);
      if (jpegUrl.length <= maxDataUrlLen) return jpegUrl;
    }

    return canvas.toDataURL("image/jpeg", 0.55);
  } catch {
    return rawDataUrl;
  }
}
