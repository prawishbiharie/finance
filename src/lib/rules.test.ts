import { describe, expect, it } from "vitest";

import { amountInBase, applyRules, type Rule } from "./rules";

const rule = (values: Partial<Rule>): Rule => ({
  id: "r",
  match: "market",
  type: "expense",
  amountOver: null,
  categoryId: null,
  tagId: null,
  payee: null,
  enabled: true,
  ...values,
});

describe("applyRules", () => {
  it("matches payee or description, ignoring case", () => {
    const rules = [rule({ categoryId: "food" })];
    expect(applyRules(rules, { type: "expense", payee: "City MARKET" }).categoryId).toBe("food");
    expect(applyRules(rules, { type: "expense", description: "market run" }).categoryId).toBe("food");
    expect(applyRules(rules, { type: "expense", payee: "Cinema" }).categoryId).toBeUndefined();
    expect(applyRules(rules, { type: "income", payee: "Market" }).categoryId).toBeUndefined();
  });

  it("lets a later rule win and adds up tags", () => {
    const rules = [rule({ categoryId: "food", tagId: "a" }), rule({ categoryId: "home", tagId: "b" }), rule({ tagId: "a" })];
    expect(applyRules(rules, { type: "expense", payee: "market" })).toEqual({
      categoryId: "home",
      payee: undefined,
      tagIds: ["a", "b"],
    });
  });

  it("leaves a rule that is off out", () => {
    const rules = [rule({ categoryId: "food", tagId: "a", enabled: false })];
    expect(applyRules(rules, { type: "expense", payee: "market" })).toEqual({ categoryId: undefined, payee: undefined, tagIds: [] });
  });

  it("can ask for an amount above a floor", () => {
    const rules = [rule({ categoryId: "food", amountOver: "20.0000" })];
    expect(applyRules(rules, { type: "expense", payee: "market", amount: "20.01" }).categoryId).toBe("food");
    expect(applyRules(rules, { type: "expense", payee: "market", amount: "20" }).categoryId).toBeUndefined();
    expect(applyRules(rules, { type: "expense", payee: "market", amount: "" }).categoryId).toBeUndefined();
  });
});

describe("amountInBase", () => {
  it("converts what was typed, and gives nothing without a rate", () => {
    const rates = { USD: "0.5000000000" };
    expect(amountInBase("12.50", "EUR", "EUR", rates)).toBe("12.50");
    expect(Number(amountInBase("100", "USD", "EUR", rates))).toBe(50);
    expect(amountInBase("100", "GBP", "EUR", rates)).toBeUndefined();
    expect(amountInBase("", "USD", "EUR", rates)).toBeUndefined();
  });
});
