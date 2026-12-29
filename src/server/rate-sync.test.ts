import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/env", () => ({ env: { LOG_LEVEL: "silent", NEXT_PUBLIC_APP_URL: "http://localhost:3000" } }));
vi.mock("@/db", () => import("@/test/db"));

import { financeRate } from "@/db/schema";
import { today } from "@/lib/dates";
import { accountSchema, rateSchema } from "@/lib/schemas";
import { syncRates } from "@/server/rate-sync";
import * as service from "@/server/service";
import { db } from "@/test/db";
import { newWorkspace } from "@/test/people";

describe("syncRates", () => {
  it("adds missing rates and keeps a hand-typed one apart", async () => {
    const me = await newWorkspace({ timeZone: "Europe/Amsterdam" });
    const day = today("Europe/Amsterdam");
    const feed = vi.fn(async () => Response.json([{ date: day, base: "USD", quote: "EUR", rate: 0.8 }]));
    vi.stubGlobal("fetch", feed);

    // Nothing in another currency: the feed isn't asked.
    expect(await syncRates(me)).toBe(0);
    expect(feed).not.toHaveBeenCalled();

    await service.createAccount(me, accountSchema.parse({ name: "Dollars", kind: "bank", currency: "USD" }));
    expect(await syncRates(me)).toBe(1);

    await service.setRate(me, rateSchema.parse({ currency: "USD", rate: "0.9", date: day }));
    expect(await syncRates(me, { force: true })).toBe(0);
    const rows = await db.select().from(financeRate).where(eq(financeRate.workspaceId, me));
    expect(rows.map((row) => [row.source, Number(row.rate)]).sort()).toEqual([["auto", 0.8], ["manual", 0.9]]);
    vi.unstubAllGlobals();
  });
});
