// Camera JPEGs in Adobe RGB. A camera set to Adobe RGB says so only in EXIF (interoperability
// index "R03", file names starting with "_") and embeds no profile, so browsers and sharp read
// the values as sRGB and the colours look washed out. imageHeader.mjs finds such files; their
// values are converted here, for the editor and for the gallery's images.

// Adobe RGB (1998) samples to linear light, and linear sRGB to 8-bit sRGB.
const ADOBE_LINEAR = Float32Array.from({ length: 256 }, (_, value) => (value / 255) ** (563 / 256));
const SRGB_STEPS = 16384;
const SRGB_ENCODED = Uint8Array.from({ length: SRGB_STEPS + 1 }, (_, step) => {
  const value = step / SRGB_STEPS;
  return Math.round(255 * (value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055));
});
const encoded = (value) => SRGB_ENCODED[Math.min(SRGB_STEPS, Math.max(0, Math.round(value * SRGB_STEPS)))];

/** Converts straight RGBA8 pixels from Adobe RGB to sRGB in place (both have the same white). */
export function adobeToSrgb(data) {
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b] = [ADOBE_LINEAR[data[i]], ADOBE_LINEAR[data[i + 1]], ADOBE_LINEAR[data[i + 2]]];
    data[i] = encoded(1.39835574 * r - 0.39835574 * g);
    data[i + 1] = encoded(g);
    data[i + 2] = encoded(1.04292899 * b - 0.04292899 * g);
  }
}

/**
 * The header a file is decoded with. Edits saved before the editor recognised these files
 * (document version 21) read them as sRGB and keep that look.
 * :param header: readImageHeader() result
 * :param adobeRgb: whether the edit, or the image layer, reads the file as Adobe RGB
 */
export const decodeHeader = (header, adobeRgb) => (header.adobeRgb && !adobeRgb ? { ...header, adobeRgb: false } : header);
