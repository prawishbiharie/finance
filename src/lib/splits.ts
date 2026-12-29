import { fromUnits, parseAmount, toUnits } from "@/lib/money";

/** One category's part of an amount split over several. */
export type SplitLine = { categoryId: string; amount: string };

/** The same split for another total: the first line takes the difference. Null when nothing is left for it. */
export function splitFor(lines: SplitLine[], total: bigint): SplitLine[] | null {
  const [first, ...rest] = lines;
  const left = rest.reduce((sum, line) => sum - toUnits(line.amount), total);
  return left > 0n ? [{ ...first, amount: fromUnits(left) }, ...rest] : null;
}

type Categorised = { amount: string; categoryId?: string; splits?: SplitLine[] | null };

/** Whether what is typed says the same as what was saved: "900" is the saved "900.0000". */
export function sameParts(typed: Categorised, saved: Categorised, currency: string) {
  const parts = ({ amount, categoryId, splits }: Categorised) => (splits?.length ? splits : [{ categoryId: categoryId ?? "", amount }]);
  const [now, before] = [parts(typed), parts(saved)];
  return (
    now.length === before.length &&
    now.every((line, i) => line.categoryId === before[i].categoryId && parseAmount(line.amount, currency) === toUnits(before[i].amount))
  );
}
