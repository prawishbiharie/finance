/** The audit log: that nothing that changes the books can stay out of it, and that it can't be changed. */
import { readdirSync, readFileSync } from "node:fs";

import { and, eq, gt, max, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/env", () => ({ env: { LOG_LEVEL: "silent", NEXT_PUBLIC_APP_URL: "http://localhost:3000" } }));
vi.mock("@/db", () => import("@/test/db"));
vi.mock("@/server/s3", () => ({ bucket: "finance", storageEnabled: true, putObject: async () => {}, deleteObject: async () => {} }));

import { financeAccount, financeAuditChange, financeAuditEvent, financeEntry, financePosting, financeWorkspace } from "@/db/schema";
import { auditFields, auditLeftOut } from "@/lib/audit-describe";
import { db } from "@/test/db";
import { newWorkspace } from "@/test/people";

/** Tables of the books that are not logged, and why. */
const NOT_LOGGED = {
  finance_audit_event: "the log itself",
  finance_audit_change: "the log itself",
  finance_file: "logged when it is attached to a transaction or taken off",
  finance_dashboard: "how one person arranged their dashboard: a display preference",
  finance_notice_settings: "what one person wants to be notified about: a display preference",
  finance_notice_state: "what one person snoozed: a display preference",
};

/** Code that writes without naming what it does, and why that is right. */
const UNNAMED = {
  "audit.ts": "where changes are named",
  "backup.ts": "reads a backup in one go",
  "dashboard.ts": "how someone arranged their dashboard: a display preference",
  "format-actions.ts": "how someone wants dates and amounts written: a display preference",
  "files.ts": "uploads, logged once they are on a transaction",
  "rate-sync.ts": "published exchange rates, which the app fetches by itself",
  "service/notices.ts": "what one person snoozed, and wants to be notified about",
  "workspaces.ts": "where someone starts, and deleting a workspace, whose log goes with it",
  "sign-up.ts": "a setting of the app, not of the books; logged like a sign-in",
};

let me: string;
/** The last line before the test, about setting up. */
let start: number;
const events = (workspaceId = me) =>
  db.select().from(financeAuditEvent).where(and(eq(financeAuditEvent.workspaceId, workspaceId), gt(financeAuditEvent.id, start))).orderBy(financeAuditEvent.id);

beforeEach(async () => {
  me = await newWorkspace();
  [{ start }] = await db.select({ start: max(financeAuditEvent.id).mapWith(Number) }).from(financeAuditEvent);
});

describe("the database", () => {
  it("logs every table of the books, or says why not", async () => {
    const { rows } = await db.execute<{ name: string; logged: boolean }>(sql`
      select c.relname as name, exists (select 1 from pg_trigger t where t.tgrelid = c.oid and t.tgname = 'Audit' and t.tgenabled <> 'D') as logged
      from pg_class c where c.relkind = 'r' and c.relname like 'finance%'`);
    expect(rows.length).toBeGreaterThan(15);
    expect(rows.filter((row) => !row.logged).map((row) => row.name).sort()).toEqual(Object.keys(NOT_LOGGED).sort());
  });

  it("says every column of them in words, or leaves it out on purpose", async () => {
    const { rows } = await db.execute<{ table: string; column: string }>(sql`
      select c.table_name as table, c.column_name as column from information_schema.columns c
      where exists (select 1 from pg_trigger t where t.tgrelid = to_regclass(c.table_name) and t.tgname = 'Audit')`);
    const known = (table: string) => [...Object.keys(auditFields[table] ?? {}), ...auditLeftOut];
    expect(rows.length).toBeGreaterThan(100);
    expect(rows.filter(({ table, column }) => !known(table).includes(column))).toEqual([]);
    const real = new Set(rows.map(({ table, column }) => `${table}.${column}`));
    const described = Object.entries(auditFields).flatMap(([table, fields]) => Object.keys(fields).map((column) => `${table}.${column}`));
    expect(described.filter((name) => !real.has(name))).toEqual([]);
  });

  it("logs a change nobody named, with the row before and after and amounts exact", async () => {
    const [a, b] = await db.insert(financeAccount).values([
      { workspaceId: me, name: "A", kind: "bank", type: "asset", currency: "EUR" },
      { workspaceId: me, name: "B", kind: "bank", type: "asset", currency: "EUR" },
    ]).returning();
    await db.transaction(async (tx) => {
      const [entry] = await tx.insert(financeEntry).values({ workspaceId: me, kind: "transfer", date: "2025-01-01", description: "Move", currency: "EUR" }).returning();
      const line = { workspaceId: me, entryId: entry.id, currency: "EUR" };
      await tx.insert(financePosting).values([
        { ...line, accountId: a.id, amount: "9999999999999999.1234", weight: "9999999999999999.1234" },
        { ...line, accountId: b.id, amount: "-9999999999999999.1234", weight: "-9999999999999999.1234" },
      ]);
    });
    await db.update(financeAccount).set({ name: "A" }).where(eq(financeAccount.id, a.id));
    await db.delete(financeEntry).where(eq(financeEntry.workspaceId, me));

    const list = await events();
    // The update changed nothing, so it is not there.
    expect(list.map((event) => [event.action, event.actorName])).toEqual([["outside", null], ["outside", null], ["outside", null]]);
    const last = await db.select().from(financeAuditChange).where(eq(financeAuditChange.eventId, list[2].id)).orderBy(financeAuditChange.id);
    expect(last.map((row) => [row.table, row.label, row.after])).toEqual([
      ["finance_entry", "Move", null],
      ["finance_posting", expect.any(String), null],
      ["finance_posting", expect.any(String), null],
    ]);
    expect(last.map((row) => row.before?.amount).sort()).toEqual(["-9999999999999999.1234", "9999999999999999.1234", undefined]);
    expect(last[0].before).not.toHaveProperty("workspace_id");
  });

  it("refuses to change, delete or empty the log", async () => {
    await db.insert(financeAccount).values({ workspaceId: me, name: "A", kind: "bank", type: "asset", currency: "EUR" });
    const refused = /can not be changed/;
    const cause = (work: Promise<unknown>) => work.then(() => "allowed", (error) => String(error.cause ?? error));
    expect(await cause(db.update(financeAuditEvent).set({ actorName: "Someone else" }))).toMatch(refused);
    expect(await cause(db.delete(financeAuditEvent))).toMatch(refused);
    expect(await cause(db.update(financeAuditChange).set({ after: null }))).toMatch(refused);
    expect(await cause(db.delete(financeAuditChange))).toMatch(refused);
    expect(await cause(db.execute(sql`truncate finance_audit_event cascade`))).toMatch(refused);
    expect(await events()).toHaveLength(1);
  });

  it("goes with the workspace it belongs to, and only that one", async () => {
    const other = await newWorkspace();
    for (const workspaceId of [me, other]) await db.insert(financeAccount).values({ workspaceId, name: "A", kind: "bank", type: "asset", currency: "EUR" });
    await db.delete(financeWorkspace).where(eq(financeWorkspace.id, me));
    expect([await events(me), (await events(other)).map((event) => event.action)]).toEqual([[], ["settings.setup", "outside"]]);
  });
});

it("names every change the app makes itself", () => {
  const files = readdirSync("src/server", { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"));
  expect(files.length).toBeGreaterThan(30);
  const writes = files.filter((name) => /\bdb\s*\.\s*(transaction|insert|update|delete|execute)\(/.test(readFileSync(`src/server/${name}`, "utf8")));
  expect(writes.sort()).toEqual(expect.arrayContaining(["audit.ts"]));
  expect(writes.filter((name) => !(name in UNNAMED))).toEqual([]);
});
