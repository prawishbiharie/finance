/** `%text%` for ILIKE, with the text's own % and _ matched literally (a search for "50%"). */
export function likePattern(text: string) {
  return `%${text.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}
