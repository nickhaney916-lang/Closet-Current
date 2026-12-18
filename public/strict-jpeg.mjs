import createDecoder from './strict-jpeg-core.mjs';

const maxJPEGBytes = 8 * 1024 * 1024;
let decoderPromise;

// Check segment lengths through the last scan. libjpeg can accept illegal
// APP/COM segment lengths without a warning. The bytes after EOI are retained.
function hasCompleteMarkerStream(bytes) {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return false;

  let offset = 2;
  let inScan = false;
  let sawScan = false;
  while (offset < bytes.length) {
    if (inScan) offset = bytes.indexOf(0xff, offset);
    if (offset < 0 || bytes[offset] !== 0xff) return false;

    do { offset++; } while (bytes[offset] === 0xff);
    if (offset >= bytes.length) return false;

    const marker = bytes[offset++];
    const restart = marker >= 0xd0 && marker <= 0xd7;
    if (inScan && (marker === 0 || restart)) continue;
    if (marker === 0xd9) return sawScan;
    if (marker === 0 || marker === 0xd8 || restart) return false;
    if (marker === 1) continue;

    inScan = marker === 0xda;
    sawScan ||= inScan;
    if (offset + 2 > bytes.length) return false;

    const length = bytes[offset] * 256 + bytes[offset + 1];
    if (length < 2 || offset + length > bytes.length) return false;
    offset += length;
  }
  return false;
}

export async function validateJPEG(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 4 ||
      bytes.length > maxJPEGBytes || !hasCompleteMarkerStream(bytes)) return false;

  const decoder = await (decoderPromise ??= createDecoder().catch(error => {
    decoderPromise = undefined;
    throw error;
  }));
  const pointer = decoder._malloc(bytes.length);
  if (!pointer) throw Error('STRICT_JPEG_DECODER_MEMORY');
  try {
    decoder.HEAPU8.set(bytes, pointer);
    return decoder._validate_jpeg(pointer, bytes.length) === 1;
  } finally {
    decoder._free(pointer);
  }
}
