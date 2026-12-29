import { describe, expect, it } from "vitest";

import { bankOptions, detailSummary } from "./account-details";

describe("bankOptions", () => {
  it("offers a bank of your own first and lists each name once", () => {
    const options = bankOptions([{ details: { institution: "My Bank" } }, { details: { institution: "republic bank" } }, { details: null }]);
    expect(options.slice(0, 2)).toEqual(["My Bank", "republic bank"]);
    expect(options.filter((name) => name.toLowerCase() === "republic bank")).toHaveLength(1);
    expect(options).toContain("Wise");
  });
});

it("names a bank account by its own number, and a card by the card's", () => {
  expect(detailSummary({ institution: "My Bank", accountNumber: "100200300", last4: "4417" })).toBe("My Bank •• 0300");
  expect(detailSummary({ institution: "My Bank", last4: "4417" })).toBe("My Bank •• 4417");
  expect(detailSummary({ last4: "4417" })).toBe("•• 4417");
  expect(detailSummary(null)).toBe("");
});
