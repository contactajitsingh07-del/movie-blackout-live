import { imageSize } from 'image-size';

// Server-side image validation. Never trusts the file name or the client's
// Content-Type: the real format is sniffed from magic bytes and must agree
// with what the image decoder reports.

export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
export const MIN_WIDTH = 200;
export const MAX_DIMENSION = 4096;

export type SniffedType = { mime: 'image/png' | 'image/jpeg' | 'image/webp'; ext: 'png' | 'jpg' | 'webp' };

export function sniffImageType(buf: Uint8Array): SniffedType | null {
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 && buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a) {
    return { mime: 'image/png', ext: 'png' };
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }
  if (
    buf.length >= 12 &&
    buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 &&
    buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }
  return null;
}

export type ValidationResult =
  | { ok: true; type: SniffedType; width: number; height: number }
  | { ok: false; status: number; error: string };

export function validateImage(buf: Uint8Array): ValidationResult {
  if (buf.length === 0) return { ok: false, status: 400, error: 'The file is empty.' };
  if (buf.length > MAX_UPLOAD_BYTES) return { ok: false, status: 413, error: 'Images must be 2 MB or smaller.' };
  const type = sniffImageType(buf);
  if (!type) return { ok: false, status: 415, error: 'Upload a PNG, JPEG or WebP image.' };
  let dims: { width?: number; height?: number; type?: string };
  try {
    dims = imageSize(buf);
  } catch {
    return { ok: false, status: 422, error: 'The image file is damaged or unreadable.' };
  }
  const decoded = dims.type === 'jpg' ? 'jpg' : dims.type;
  if (decoded !== type.ext) return { ok: false, status: 415, error: 'The file contents don’t match a supported image type.' };
  const { width = 0, height = 0 } = dims;
  if (width < MIN_WIDTH || height < 100) return { ok: false, status: 422, error: `Images must be at least ${MIN_WIDTH}×100 pixels.` };
  if (width > MAX_DIMENSION || height > MAX_DIMENSION) return { ok: false, status: 422, error: `Images can be at most ${MAX_DIMENSION} pixels on each side.` };
  const ratio = width / height;
  if (ratio < 0.5 || ratio > 4) return { ok: false, status: 422, error: 'Use a landscape or square image (between 1:2 and 4:1).' };
  return { ok: true, type, width, height };
}

/** Reads a request body, aborting as soon as it exceeds the limit. */
export async function readLimited(body: ReadableStream<Uint8Array> | null, limit = MAX_UPLOAD_BYTES): Promise<Uint8Array | null> {
  if (!body) return new Uint8Array();
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.byteLength;
  }
  return out;
}
