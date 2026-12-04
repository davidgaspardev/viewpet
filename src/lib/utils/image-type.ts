/**
 * The image type a file really is, read from its first bytes. The MIME type
 * sent with an upload is whatever the client says, so it proves nothing.
 */

/** How many leading bytes `detectImageMime` needs. */
export const IMAGE_SIGNATURE_BYTES = 12;

const SIGNATURES: { mime: string; parts: [offset: number, bytes: number[]][] }[] = [
  { mime: "image/jpeg", parts: [[0, [0xff, 0xd8, 0xff]]] },
  { mime: "image/png", parts: [[0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]]] },
  { mime: "image/gif", parts: [[0, [0x47, 0x49, 0x46, 0x38, 0x37, 0x61]]] }, // GIF87a
  { mime: "image/gif", parts: [[0, [0x47, 0x49, 0x46, 0x38, 0x39, 0x61]]] }, // GIF89a
  // RIFF....WEBP
  { mime: "image/webp", parts: [[0, [0x52, 0x49, 0x46, 0x46]], [8, [0x57, 0x45, 0x42, 0x50]]] },
];

/** `undefined` when the bytes are none of the accepted formats. */
export function detectImageMime(head: Uint8Array): string | undefined {
  return SIGNATURES.find(({ parts }) =>
    parts.every(([offset, bytes]) => bytes.every((byte, i) => head[offset + i] === byte)),
  )?.mime;
}
