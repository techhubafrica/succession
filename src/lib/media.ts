/**
 * Strict image data-URL validator with case-insensitive SVG blocking and magic-byte verification.
 * Accepts ONLY PNG, JPEG, and WebP base64 data URLs.
 */

const DATA_URL_RE = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/;

function hasValidMagicBytes(mime: string, header: Buffer): boolean {
  if (header.length < 12) return false;
  if (mime === "png") {
    return (
      header[0] === 0x89 &&
      header[1] === 0x50 &&
      header[2] === 0x4e &&
      header[3] === 0x47 &&
      header[4] === 0x0d &&
      header[5] === 0x0a &&
      header[6] === 0x1a &&
      header[7] === 0x0a
    );
  }
  if (mime === "jpeg") {
    return header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
  }
  if (mime === "webp") {
    return (
      header.subarray(0, 4).toString("ascii") === "RIFF" &&
      header.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }
  return false;
}

export function validateImageDataUrl(
  value: string | undefined | null,
  label = "The image",
  maxBase64Length = 1_800_000,
): { ok: true } | { ok: false; error: string } {
  if (!value) return { ok: true };
  if (value.length > maxBase64Length) {
    return { ok: false, error: `${label} is too large. Please use a smaller PNG, JPEG, or WebP image.` };
  }
  const match = DATA_URL_RE.exec(value.trim());
  if (!match) {
    return { ok: false, error: `${label} must be a valid PNG, JPEG, or WebP image (SVG and HTML files are not allowed).` };
  }
  const mime = match[1];
  const b64 = match[2];
  // Decode only the first 24 base64 characters (18 bytes) to verify magic bytes efficiently
  const header = Buffer.from(b64.slice(0, 24), "base64");
  if (!hasValidMagicBytes(mime, header)) {
    return { ok: false, error: `${label} file signature does not match a valid ${mime.toUpperCase()} image.` };
  }
  return { ok: true };
}

