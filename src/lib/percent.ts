/**
 * `part` as a percentage of `whole`, to one decimal and rounded half away from zero, worked out
 * in bigint so large amounts stay exact. Null when there is no whole to compare with.
 */
export function percentOf(part: bigint, whole: bigint): number | null {
  if (whole === 0n) return null;
  const negative = part < 0n !== whole < 0n;
  const p = part < 0n ? -part : part;
  const w = whole < 0n ? -whole : whole;
  const tenths = (p * 1000n + w / 2n) / w;
  return Number(negative ? -tenths : tenths) / 10;
}
