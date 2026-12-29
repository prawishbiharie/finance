import { describe, expect, it } from "vitest";

import { contactHref, otherNames, ownWebsite, payeeCalled, payeeFill } from "./payees";

describe("payee names", () => {
  it("goes by its own name before another's other name", () => {
    const payees = [{ name: "A", aliases: ["B", "C"] }, { name: "B", aliases: [] }];
    expect([" a ", "b", "c", "d"].map((name) => payeeCalled(payees, name)?.name)).toEqual(["A", "B", "A", undefined]);
    expect(otherNames(["x", "X ", "Own", "y"], "own")).toEqual(["x", "y"]);
  });
});

describe("what a payee fills in", () => {
  const options = { categories: [{ id: "food" }, { id: "rent" }], accounts: [{ id: "srd", currency: "SRD" }, { id: "usd", currency: "USD" }] };

  it("prefers what was set over the last time", () => {
    const last = { categoryId: "rent", accountId: "srd", currency: "USD" };
    expect(payeeFill({ categoryId: "food", accountId: "usd" }, last, options)).toEqual({ categoryId: "food", account: { id: "usd", currency: "USD" } });
    expect(payeeFill({ categoryId: null, accountId: null }, last, options)).toEqual({ categoryId: "rent", account: { id: "srd", currency: "USD" } });
    expect(payeeFill(undefined, { accountId: "usd" }, options)).toEqual({ categoryId: undefined, account: { id: "usd", currency: "USD" } });
  });

  it("leaves out what can't be chosen: archived, or of the other type", () => {
    expect(payeeFill({ categoryId: "salary", accountId: "gone" }, { categoryId: "food", accountId: "srd", currency: "SRD" }, options)).toEqual({ categoryId: "food", account: { id: "srd", currency: "SRD" } });
    expect(payeeFill(undefined, { categoryId: "gone", accountId: "gone" }, options)).toEqual({ categoryId: undefined, account: undefined });
    expect(payeeFill(undefined, undefined, options)).toEqual({ categoryId: undefined, account: undefined });
  });
});

describe("how to reach a payee", () => {
  it("links a phone number or email address, and nothing else", () => {
    expect(["+597 555-0100", "(020) 555 01 00", "112", " pay@shop.example "].map(contactHref)).toEqual(["tel:+5975550100", "tel:0205550100", "tel:112", "mailto:pay@shop.example"]);
    expect(["ask at the desk", "a@b", "a@b.example?bcc=c@d.example", "12", "", "555 0100 ext 3"].map(contactHref)).toEqual([null, null, null, null, null, null]);
  });

  it("moves a website out of the field it once shared", () => {
    expect(ownWebsite({ contact: "https://shop.example/contact" })).toEqual({ contact: null, website: "https://shop.example/contact" });
    for (const payee of [{ contact: "+597 555 0100", website: null }, { contact: "pay@shop.example" }, { contact: "a.example", website: "b.example" }, { contact: null }]) expect(ownWebsite(payee)).toEqual(payee);
  });
});
