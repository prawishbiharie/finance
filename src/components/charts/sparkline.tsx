/** A tiny trend line with no axes. Decorative: the balance and change beside it say the numbers. */
export function Sparkline({ values, className }: { values: number[]; className?: string }) {
  if (values.length < 2) return <span className={className} aria-hidden="true" />;
  const min = Math.min(...values);
  const spread = Math.max(...values) - min;
  const points = values
    .map((value, i) => `${(i / (values.length - 1)) * 100},${spread === 0 ? 12 : 22 - ((value - min) / spread) * 20}`)
    .join(" ");
  return (
    <span className={className} aria-hidden="true">
      <svg viewBox="0 0 100 24" preserveAspectRatio="none" className="h-6 w-full overflow-visible">
        <polyline
          points={points}
          fill="none"
          strokeWidth="1.5"
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
          className="stroke-muted-foreground"
        />
      </svg>
    </span>
  );
}
