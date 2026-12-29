import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/env", () => ({ env: { LOG_LEVEL: "silent", NEXT_PUBLIC_APP_URL: "http://localhost:3000" } }));
vi.mock("@/db", () => import("@/test/db"));

import { financeAccount, financeRule } from "@/db/schema";
import { today } from "@/lib/dates";
import { budgetSchema, rateSchema, ruleSchema } from "@/lib/schemas";
import { previewBaseCurrency, updateBaseCurrency } from "@/server/base-currency";
import * as queries from "@/server/queries";
import * as service from "@/server/service";
import { db } from "@/test/db";
import { newWorkspace } from "@/test/people";

const day = today("UTC");
let me: string;
let category: string;

beforeEach(async () => {
  me = await newWorkspace();
  [{ id: category }] = await db.select().from(financeAccount).where(eq(financeAccount.workspaceId, me)).then((rows) => rows.filter((row) => row.name === "Groceries"));
});
afterEach(() => vi.unstubAllGlobals());

const feedGives = (rows: unknown[], ok = true) => {
  const feed = vi.fn(async () => Response.json(rows, { status: ok ? 200 : 500 }));
  vi.stubGlobal("fetch", feed);
  return feed;
};
const base = async () => (await service.getSettings(me)).baseCurrency;

async function planned() {
  await service.setBudget(me, budgetSchema.parse({ categoryId: category, month: day, amount: "400" }));
  await service.saveRule(me, ruleSchema.parse({ match: "market", type: "expense", amountOver: "20", payee: "Market" }));
}
async function amounts() {
  const [rule] = await db.select().from(financeRule).where(eq(financeRule.workspaceId, me));
  return [(await queries.budgetFor(me, category, `${day.slice(0, 7)}-01`)) ?? null, rule.amountOver].map(String);
}

describe("changing the base currency", () => {
  it("just changes it when nothing is kept in it", async () => {
    const feed = feedGives([]);
    expect(await previewBaseCurrency(me, { baseCurrency: "SRD" })).toBeNull();
    await updateBaseCurrency(me, { baseCurrency: "SRD" });
    expect(await base()).toBe("SRD");
    expect(feed).not.toHaveBeenCalled();
  });

  it("converts budgets and rule amounts at today's rate", async () => {
    await planned();
    const before = await amounts();
    // 1 SRD costs 0.025 EUR, so 1 EUR is 40 SRD.
    await service.setRate(me, rateSchema.parse({ currency: "SRD", rate: "0.025", date: day }));
    const feed = feedGives([]);
    expect(await previewBaseCurrency(me, { baseCurrency: "SRD" })).toEqual({ from: "EUR", budgets: 1, rules: 1, ownRates: ["SRD"], rate: 40 });
    expect([await base(), await amounts()]).toEqual(["EUR", before]);
    await updateBaseCurrency(me, { baseCurrency: "SRD" });
    expect(await base()).toBe("SRD");
    expect((await amounts()).slice(1)).toEqual(["800.0000"]);
    expect(feed).not.toHaveBeenCalled();
  });

  it("says which rates of your own won't come along", async () => {
    await service.setRate(me, rateSchema.parse({ currency: "USD", rate: "0.9", date: day }));
    const feed = feedGives([]);
    expect(await previewBaseCurrency(me, { baseCurrency: "SRD" })).toEqual({ from: "EUR", budgets: 0, rules: 0, ownRates: ["USD"], rate: undefined });
    expect(feed).not.toHaveBeenCalled();
  });

  it("asks the feed for a rate it doesn't have, and rounds to the new currency", async () => {
    await planned();
    feedGives([{ date: day, base: "JPY", quote: "EUR", rate: 0.0062286 }]);
    await updateBaseCurrency(me, { baseCurrency: "JPY" });
    // Whole yen only.
    for (const amount of (await amounts()).slice(1)) expect(amount).toMatch(/^\d+\.0000$/);
  });

  it("changes nothing without any rate", async () => {
    await planned();
    const before = await amounts();
    feedGives([], false);
    await expect(updateBaseCurrency(me, { baseCurrency: "SRD" })).rejects.toThrow(/no exchange rate/);
    expect([await base(), await amounts()]).toEqual(["EUR", before]);
  });
});
