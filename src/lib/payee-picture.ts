/** Payee pictures are kept as small JPEG data URLs on the payee. Safe to import anywhere. */
export const PICTURE_PIXELS = 128;
export const PICTURE_MAX_LENGTH = 100_000;
export const isPicture = (value: string) => value.length <= PICTURE_MAX_LENGTH && /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(value);

/** A website as an https address; null for text that is none. */
export function websiteOf(website: string) {
  const text = website.trim().replace(/^https?:\/\//i, "");
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(\/\S*)?$/i.test(text)) return null;
  return `https://${text}`;
}
