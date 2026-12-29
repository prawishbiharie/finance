import { describe, expect, it } from "vitest";

import { feeOn, offeredFee, withCardFee, type CardFee } from "@/lib/card-fee";
import { fromUnits, parseAmount } from "@/lib/money";
import { sameParts, splitFor } from "@/lib/splits";

const fees = { id: "fees", name: "Fees & charges" };
const own: CardFee = { percent: "0.9", category: fees };
const line = (categoryId: string, amount: string) => ({ categoryId, amount });

describe("feeOn", () => {
  it("rounds to a whole coin of the currency", () => {
    const fee = (amount: string, percent: string, currency: string) => fromUnits(feeOn(parseAmount(amount)!, percent, currency));
    expect(fee("9.99", "0.90", "USD")).toBe("0.0900");
    expect(fee("100", "0.9", "USD")).toBe("0.9000");
    expect(fee("0.50", "0.9", "USD")).toBe("0.0000");
    expect(fee("0.56", "0.9", "USD")).toBe("0.0100");
    expect(fee("1234567.89", "2.75", "EUR")).toBe("33950.6200");
    expect(fee("1000", "0.95", "JPY")).toBe("10.0000");
  });
});

describe("withCardFee", () => {
  it("puts the fee on a line of its own: 9.99 becomes 10.08", () => {
    expect(withCardFee({ amount: "9.99", categoryId: "fun", splits: [], description: "Film" }, own, "USD")).toEqual({
      amount: "10.08",
      categoryId: "",
      splits: [line("fun", "9.99"), line("fees", "0.09")],
      description: "Film",
    });
  });

  it("adds to a split", () => {
    const splits = [line("fun", "60"), line("food", "40")];
    expect(withCardFee({ amount: "100", categoryId: "", splits }, own, "USD")).toMatchObject({
      amount: "100.90",
      splits: [...splits, line("fees", "0.90")],
    });
    // Without a category for fees, the first line takes it.
    expect(withCardFee({ amount: "100", categoryId: "", splits }, { percent: "0.9" }, "USD")).toMatchObject({
      amount: "100.90",
      splits: [line("fun", "60.90"), line("food", "40")],
    });
    expect(withCardFee({ amount: "100", categoryId: "fun", splits: [] }, { percent: "0.9" }, "USD")).toEqual({ amount: "100.90", categoryId: "fun", splits: [] });
  });

  it("grows both sides when the card has another currency", () => {
    expect(withCardFee({ amount: "9.99", accountAmount: "9.20", categoryId: "fun", splits: [] }, own, "USD", "EUR")).toMatchObject({
      amount: "10.08",
      accountAmount: "9.28",
      splits: [line("fun", "9.99"), line("fees", "0.09")],
    });
  });

  it("adds nothing when the fee is less than a coin, or the amount can't be read", () => {
    const small = { amount: "0.50", categoryId: "fun", splits: [] };
    expect(withCardFee(small, own, "USD")).toMatchObject({ categoryId: "fun", splits: [] });
    const wrong = { amount: "abc", categoryId: "fun", splits: [] };
    expect(withCardFee(wrong, own, "USD")).toBe(wrong);
  });
});

describe("offeredFee", () => {
  const card = { cardFee: "0.90" };

  it("is only there for a card with a fee, and once", () => {
    expect(offeredFee(card, [fees], ["fun"])).toEqual({ percent: "0.90", category: fees });
    expect(offeredFee(card, [fees], ["fun", "fees"])).toBeUndefined();
    expect(offeredFee(undefined, [fees], [])).toBeUndefined();
    expect(offeredFee({ cardFee: null }, [fees], [])).toBeUndefined();
    expect(offeredFee({ cardFee: "0.00" }, [fees], [])).toBeUndefined();
  });

  it("finds a category that is plainly for fees", () => {
    const found = (...names: string[]) => offeredFee(card, names.map((name) => ({ id: name, name })), [])?.category?.name;
    expect(found("Bank charges", "Fees & charges")).toBe("Fees & charges");
    expect(found("Groceries", "bank fees")).toBe("bank fees");
    expect(found("School fees", "Service charges for the flat")).toBeUndefined();
  });
});

describe("splitFor", () => {
  it("lets the first line take the difference", () => {
    const lines = [line("fun", "9.9900"), line("fees", "0.0900")];
    expect(splitFor(lines, parseAmount("12")!)).toEqual([line("fun", "11.9100"), line("fees", "0.0900")]);
    expect(splitFor(lines, parseAmount("0.09")!)).toBeNull();
  });
});

describe("sameParts", () => {
  it("compares typed amounts with saved ones", () => {
    const saved = { amount: "9.9900", categoryId: "fun", splits: null };
    expect(sameParts({ amount: "9.99", categoryId: "fun", splits: [] }, saved, "USD")).toBe(true);
    expect(sameParts({ amount: "9,99", categoryId: "fun" }, saved, "USD")).toBe(true);
    expect(sameParts({ amount: "10", categoryId: "fun" }, saved, "USD")).toBe(false);
    expect(sameParts({ amount: "9.99", categoryId: "food" }, saved, "USD")).toBe(false);
    expect(sameParts({ amount: "9.99", splits: [line("fun", "9.90"), line("fees", "0.09")] }, saved, "USD")).toBe(false);

    const split = { amount: "10.0800", categoryId: "fun", splits: [line("fun", "9.9900"), line("fees", "0.0900")] };
    expect(sameParts({ amount: "10.08", splits: [line("fun", "9.99"), line("fees", "0.09")] }, split, "USD")).toBe(true);
    expect(sameParts({ amount: "10.08", splits: [line("fun", "9.98"), line("fees", "0.10")] }, split, "USD")).toBe(false);
  });
});
