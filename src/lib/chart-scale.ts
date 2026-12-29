/** Step for about `count` gridlines: 1, 2, 2.5 or 5 times a power of ten. */
function niceStep(span: number, count = 4) {
  const raw = span / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  const n = raw / power;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * power;
}

/**
 * Round gridline values that cover `values`, and `at(value)`: where a value sits between the
 * lowest (0) and highest (1) gridline. `zeroBased` always takes in zero (bars, running totals);
 * otherwise the scale fits the data, and a flat line gets room above and below.
 */
export function niceScale(values: number[], { zeroBased = false }: { zeroBased?: boolean } = {}) {
  let min = values.length ? Math.min(...values) : 0;
  let max = values.length ? Math.max(...values) : 0;
  if (zeroBased) {
    min = Math.min(0, min);
    max = Math.max(0, max);
  }
  // Nothing to show at all: a 0 to 1 axis rather than one in fractions of a cent.
  const step = niceStep(max - min || Math.abs(max) || 4);
  let lo = Math.floor(min / step) * step;
  let hi = Math.max(lo + step, Math.ceil(max / step) * step);
  if (min === max && !zeroBased) {
    lo -= step;
    hi = lo + 2 * step;
  }
  const ticks = Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, i) => lo + i * step);
  return { lo, hi, ticks, at: (value: number) => (value - lo) / (hi - lo) };
}

export type ChartScale = ReturnType<typeof niceScale>;

/** Decimals it takes to write a gridline's value in full when shortened: 1 for 2,500 ("2.5K"), 4 for 2,312,500. */
export function decimalsFor(tick: number) {
  const size = Math.abs(tick);
  const short = size / 1000 ** Math.min(4, Math.max(0, Math.floor(Math.log10(size || 1) / 3)));
  let decimals = 1;
  while (decimals < 6 && Math.abs(short - Number(short.toFixed(decimals))) > 1e-9 * short) decimals++;
  return decimals;
}
