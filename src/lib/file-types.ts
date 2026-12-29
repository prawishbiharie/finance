const startsWith = (bytes: Uint8Array, signature: number[], offset = 0) =>
  signature.every((byte, index) => bytes[offset + index] === byte);

const ascii = (text: string) => [...text].map((char) => char.charCodeAt(0));

/** HEIC and HEIF are ISO media files: an `ftyp` box naming one of these brands. */
const heifBrands = ["heic", "heix", "hevc", "hevx", "heim", "heis", "mif1", "msf1"];

/** Whether a file's first bytes are those of the type it claims to be. */
export function matchesType(bytes: Uint8Array, type: string) {
  switch (type) {
    case "image/jpeg":
      return startsWith(bytes, [0xff, 0xd8, 0xff]);
    case "image/png":
      return startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case "image/webp":
      return startsWith(bytes, ascii("RIFF")) && startsWith(bytes, ascii("WEBP"), 8);
    case "image/heic":
    case "image/heif":
      return startsWith(bytes, ascii("ftyp"), 4) && heifBrands.some((brand) => startsWith(bytes, ascii(brand), 8));
    case "application/pdf":
      return startsWith(bytes, ascii("%PDF-"));
    default:
      return false;
  }
}
