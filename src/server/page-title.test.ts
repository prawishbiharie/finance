/** The names browser tabs show, and that they never come from another workspace. */
import { beforeEach, expect, it, vi } from "vitest";

const open = vi.hoisted(() => ({ workspaceId: "" }));
vi.mock("@/env", () => ({ env: { LOG_LEVEL: "silent", NEXT_PUBLIC_APP_URL: "http://localhost:3000" } }));
vi.mock("@/db", () => import("@/test/db"));
vi.mock("@/server/s3", () => ({ bucket: "finance", storageEnabled: false, putObject: async () => {}, deleteObject: async () => {} }));
vi.mock("@/server/queries/context", () => ({ requireFinance: async () => open }));

import { accountSchema, payeeDetailsSchema, tagSchema } from "@/lib/schemas";
import { itemTitle } from "@/server/page-title";
import * as service from "@/server/service";
import { newWorkspace } from "@/test/people";

beforeEach(async () => {
  open.workspaceId = await newWorkspace({ baseCurrency: "EUR" });
});

it("is the item's own name, with the currency where two accounts share it", async () => {
  const me = open.workspaceId;
  const euros = await service.createAccount(me, accountSchema.parse({ name: "Checking", kind: "bank", currency: "EUR" }));
  expect(await itemTitle("account", euros, "Account")).toEqual({ title: "Checking" });
  await service.createAccount(me, accountSchema.parse({ name: "Checking", kind: "bank", currency: "USD" }));
  expect(await itemTitle("account", euros, "Reconcile", (name) => `Reconcile ${name}`)).toEqual({ title: "Reconcile Checking · EUR" });
  await service.addPayee(me, payeeDetailsSchema.parse({ name: "World Tours" }));
  expect(await itemTitle("payee", "world tours", "Payee")).toEqual({ title: "World Tours" });
});

it("stays general for what isn't in the open workspace", async () => {
  const tag = await service.saveTag(open.workspaceId, tagSchema.parse({ name: "Secret", color: "blue" }));
  expect(await itemTitle("tag", tag, "Tag")).toEqual({ title: "Secret" });
  open.workspaceId = await newWorkspace({ baseCurrency: "EUR" });
  expect(await itemTitle("tag", tag, "Tag")).toEqual({ title: "Tag" });
  expect(await itemTitle("payee", "", "Payee")).toEqual({ title: "Payee" });
});
