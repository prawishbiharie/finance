/** Several workspaces and several people: who can open what, and what each role may do there. */
import { and, count, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { browser, jobs } = vi.hoisted(() => ({
  /** Who is signed in, and the cookie that says which workspace this browser has open. */
  browser: { user: null as null | { id: string; name: string; email: string }, cookie: undefined as string | undefined },
  jobs: [] as [string, unknown][],
}));
const { session } = vi.hoisted(() => ({ session: async () => browser.user && { user: browser.user, session: {} } }));
vi.mock("@/env", () => ({ env: { LOG_LEVEL: "silent", NEXT_PUBLIC_APP_URL: "http://localhost:3000", BETTER_AUTH_SECRET: "a-secret-for-tests-of-32-characters" } }));
vi.mock("@/db", async () => ({ ...(await import("@/test/db")), schema: await import("@/db/schema") }));
vi.mock("@/server/jobs", () => ({ enqueue: async (name: string, data: unknown) => void jobs.push([name, data]) }));
vi.mock("@/server/s3", () => ({ bucket: "finance", storageEnabled: true }));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, cacheLife: () => {} }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: (name: string) => (name === "finance-workspace" && browser.cookie ? { value: browser.cookie } : undefined), set: () => {} }),
}));
vi.mock("@/lib/session", () => ({ getSession: session, getCurrentSession: session }));
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: session } } }));

import { DELETE as deleteFile } from "@/app/api/files/[id]/route";
import { POST as uploadFile } from "@/app/api/files/route";
import { GET as exportTransactions } from "@/app/api/export/transactions/route";
import { POST as importBackup } from "@/app/api/import/backup/route";
import { GET as picture } from "@/app/api/payees/picture/route";
import { GET as workspacePicture } from "@/app/api/workspaces/picture/route";
import { financeAccount, financeAuditEvent, financeEntry, financeFile, financeMember, financePayee, financeRule, financeTag, financeWorkspace, user } from "@/db/schema";
import { accountSchema, flowSchema, payeeDetailsSchema, ruleSchema, tagSchema } from "@/lib/schemas";
import { allows, type MemberRole } from "@/lib/workspaces";
import * as actions from "@/server/actions";
import * as service from "@/server/service";
import * as workspaceActions from "@/server/workspace-actions";
import * as workspaces from "@/server/workspaces";
import { db } from "@/test/db";
import { newPerson, newWorkspace } from "@/test/people";

type Person = Awaited<ReturnType<typeof newPerson>>;
let owner: Person;
let guest: Person;
let home: string;

/** From here on, `person` is at the keyboard with this workspace open. */
function use(person: Person | null, open?: string) {
  browser.user = person;
  browser.cookie = open;
}
async function join(person: Person, workspaceId: string, role: MemberRole) {
  const url = await workspaces.createInvite({ id: workspaceId, name: "Home" }, owner, person.email, role);
  return workspaces.acceptInvite(person, url.split("/").at(-1)!);
}
const names = async (person: Person) => (await workspaces.workspacesOf(person.id)).map(({ name, role }) => `${name}:${role}`);
const download = async () => (await exportTransactions(new Request("http://localhost/api/export/transactions")))!;
const logged = async (workspaceId: string) =>
  (await db.select().from(financeAuditEvent).where(eq(financeAuditEvent.workspaceId, workspaceId)).orderBy(financeAuditEvent.id)).map((event) => event.action);

beforeEach(async () => {
  jobs.length = 0;
  owner = await newPerson("Owner");
  guest = await newPerson("Guest");
  home = await newWorkspace({ name: "Home" }, owner.id);
  use(null);
});

describe("which workspace is open", () => {
  it("lists their own first and then the ones they joined, and nobody else's", async () => {
    await newWorkspace({ name: "Elsewhere" });
    await newWorkspace({ name: "Business" }, owner.id);
    await join(guest, home, "viewer");
    await newWorkspace({ name: "Mine" }, guest.id);
    expect(await names(owner)).toEqual(["Home:owner", "Business:owner"]);
    expect(await names(guest)).toEqual(["Mine:owner", "Home:viewer"]);
  });

  it("is the one the browser chose, otherwise the one opened last, otherwise the first", async () => {
    const business = await newWorkspace({ name: "Business" }, owner.id);
    const opened = async () => (await workspaces.openWorkspace(owner.id))?.name;
    use(owner);
    expect(await opened()).toBe("Home");
    expect(await workspaceActions.switchWorkspace(business)).toEqual({ ok: true });
    expect(await opened()).toBe("Business");
    use(owner, home);
    expect(await opened()).toBe("Home");
  });

  it("never falls back to another one when the chosen one isn't theirs", async () => {
    const stranger = await newWorkspace({ name: "Stranger" });
    for (const id of [stranger, "made-up", guest.id]) {
      use(owner, id);
      expect(await workspaces.openWorkspace(owner.id)).toBeUndefined();
      expect(await actions.createAccount({ name: "Cat food", kind: "expense" })).toEqual({ ok: false, error: workspaces.NOT_AVAILABLE });
      expect((await download()).status).toBe(403);
    }
    expect(await workspaceActions.switchWorkspace(stranger)).toEqual({ ok: false, error: workspaces.NOT_AVAILABLE });
  });

  it("closes the moment someone is removed", async () => {
    await join(guest, home, "editor");
    use(guest, home);
    expect((await actions.createAccount({ name: "Cat food", kind: "expense" })).ok).toBe(true);
    const [member] = await db.select().from(financeMember).where(eq(financeMember.memberId, guest.id));
    use(owner, home);
    expect((await workspaceActions.removeMember(member.id)).ok).toBe(true);
    use(guest, home);
    expect(await actions.createAccount({ name: "Dog food", kind: "expense" })).toEqual({ ok: false, error: workspaces.NOT_AVAILABLE });
  });
});

describe("roles", () => {
  it("rank from viewing to owning", () => {
    expect((["viewer", "editor", "owner"] as const).map((role) => (["viewer", "editor", "owner"] as const).filter((needed) => allows(role, needed)).length)).toEqual([1, 2, 3]);
  });

  /** What someone who can only view may still call: their own preferences. */
  const personal = ["hideNotice", "showNotice", "updateNoticeSettings", "setGettingStartedHidden"];
  const owners = ["previewBaseCurrency", "updateBaseCurrency", "updateWorkspace"];

  it("refuse a viewer every change, and an editor what is the owner's", async () => {
    await join(guest, home, "viewer");
    use(guest, home);
    const all = Object.entries(actions) as [string, (...input: unknown[]) => Promise<unknown>][];
    expect(all.length).toBeGreaterThan(40);
    const refusals = new Map<string, unknown>();
    // The role is checked before the input, so it doesn't matter that there is none.
    for (const [name, action] of all) refusals.set(name, ((await action({}, {}, {}, {})) as { error?: string }).error);
    for (const [name, error] of refusals) {
      const expected = personal.includes(name) ? undefined : workspaces.refusal(owners.includes(name) ? "owner" : "editor");
      if (expected) expect(error, name).toBe(expected);
      else expect(String(error), name).not.toMatch(/not change it|Only the owner/);
    }

    await db.update(financeMember).set({ role: "editor" }).where(eq(financeMember.memberId, guest.id));
    for (const name of owners) expect(((await (actions as never as Record<string, typeof all[0][1]>)[name]({})) as { error: string }).error, name).toBe(workspaces.refusal("owner"));
    expect((await actions.createAccount({ name: "Cat food", kind: "expense" })).ok).toBe(true);
  });

  it("keep members, invitations and deleting to the owner", async () => {
    await join(guest, home, "editor");
    const [member] = await db.select().from(financeMember).where(eq(financeMember.memberId, guest.id));
    use(guest, home);
    const no = { ok: false, error: workspaces.refusal("owner") };
    expect(await workspaceActions.invitePerson({ email: "friend@example.test", role: "editor" })).toEqual(no);
    expect(await workspaceActions.setMemberRole(member.id, "viewer")).toEqual(no);
    expect(await workspaceActions.removeMember(member.id)).toEqual(no);
    expect(await workspaceActions.deleteWorkspace("Home")).toEqual(no);
    // Nobody becomes an owner by asking for it.
    use(owner, home);
    expect((await workspaceActions.setMemberRole(member.id, "owner" as MemberRole)).ok).toBe(false);
    expect((await workspaceActions.invitePerson({ email: "friend@example.test", role: "owner" as MemberRole })).ok).toBe(false);
    expect((await workspaceActions.setMemberRole(member.id, "viewer")).ok).toBe(true);
    expect(await names(guest)).toEqual(["Home:viewer"]);
    // Someone else's member can't be touched from here.
    use(guest, await newWorkspace({}, guest.id));
    await workspaceActions.setMemberRole(member.id, "editor");
    await workspaceActions.removeMember(member.id);
    expect(await names(guest)).toContain("Home:viewer");
  });

  it("count for uploads, backups and downloads as well", async () => {
    await join(guest, home, "viewer");
    const [file] = await db.insert(financeFile).values({ workspaceId: home, bucket: "finance", key: `${home}/a`, name: "a.pdf", contentType: "application/pdf", size: 1 }).returning();
    const post = (path: string) => new Request(`http://localhost${path}`, { method: "POST", body: "x", headers: { origin: "http://localhost", host: "localhost" } });
    const params = { params: Promise.resolve({ id: file.id }) };
    const said = async (response: Response) => [response.status, (await response.json()).error];
    const [change, own] = [[403, workspaces.refusal("editor")], [403, workspaces.refusal("owner")]];
    const [merge, replace] = ["/api/import/backup?mode=merge&part=tags", "/api/import/backup?mode=replace&confirm=REPLACE"];
    const notABackup = [400, expect.stringMatching(/not a backup/)];
    use(guest, home);
    expect(await said(await uploadFile(post("/api/files")))).toEqual(change);
    expect(await said(await deleteFile(post(`/api/files/${file.id}`), params))).toEqual(change);
    expect(await said(await importBackup(post(merge)))).toEqual(change);
    expect(await said(await importBackup(post(replace)))).toEqual(own);
    expect((await download()).status).toBe(200);

    await db.update(financeMember).set({ role: "editor" }).where(eq(financeMember.memberId, guest.id));
    expect(await said(await importBackup(post(merge)))).toEqual(notABackup);
    expect(await said(await importBackup(post(replace)))).toEqual(own);
    use(owner, home);
    expect(await said(await importBackup(post(replace)))).toEqual(notABackup);
    use(null);
    expect((await download()).status).toBe(401);
  });
});

describe("apart from each other", () => {
  it("one person's workspaces share nothing", async () => {
    const business = await newWorkspace({ name: "Business", baseCurrency: "USD" }, owner.id);
    use(owner, home);
    const accounts = await db.select().from(financeAccount).where(eq(financeAccount.workspaceId, home));
    const id = (name: string) => accounts.find((account) => account.name === name)!.id;
    const flow = flowSchema.parse({ type: "expense", currency: "EUR", date: "2026-03-02", description: "Shop", amount: "20", settled: true, categoryId: id("Groceries"), accountId: id("Cash") });
    const recorded = await actions.saveFlow(flow as never);
    expect(recorded.ok).toBe(true);

    use(owner, business);
    // The same accounts and transactions are not there to use, change or delete.
    expect((await actions.saveFlow(flow as never)).ok).toBe(false);
    const [entry] = await db.select().from(financeEntry).where(eq(financeEntry.workspaceId, home));
    expect((await actions.deleteEntry(entry.id)).ok).toBe(false);
    const entries = async (workspaceId: string) => (await db.select({ n: count() }).from(financeEntry).where(eq(financeEntry.workspaceId, workspaceId)))[0].n;
    expect([await entries(home), await entries(business)]).toEqual([1, 0]);
  });

  it("a payee's picture comes from the workspace in its address, if they can open that", async () => {
    const business = await newWorkspace({ name: "Business" }, owner.id);
    const data = (text: string) => `data:image/jpeg;base64,${Buffer.from(text).toString("base64")}`;
    await db.insert(financePayee).values([{ workspaceId: home, name: "Shop", picture: data("home") }, { workspaceId: business, name: "Shop", picture: data("business") }]);
    const ask = async (workspaceId: string) => {
      const response = await picture(new Request(`http://localhost/api/payees/picture?workspace=${workspaceId}&name=Shop`));
      return response.ok ? response.text() : response.status;
    };
    use(owner, home);
    expect([await ask(home), await ask(business)]).toEqual(["home", "business"]);
    use(guest);
    expect([await ask(home), await ask("")]).toEqual([403, 403]);
  });
});

describe("invitations", () => {
  it("let in only the invited address, once, with the role that was given", async () => {
    use(owner, home);
    const sent = await workspaceActions.invitePerson({ email: ` ${guest.email.toUpperCase()} `, role: "viewer" });
    const token = (sent as { data: string }).data.split("/").at(-1)!;
    const stranger = await newPerson("Stranger");
    await expect(workspaces.acceptInvite(stranger, token)).rejects.toThrow(/another address/);
    expect(await workspaces.openInvite(token)).toMatchObject({ workspace: "Home", owner: "Owner", role: "viewer" });

    use(guest);
    expect(await workspaceActions.acceptInvite(token)).toEqual({ ok: true, data: home });
    expect(await names(guest)).toEqual(["Home:viewer"]);
    // It is where they start from now on, and the link is used up.
    expect((await workspaces.openWorkspace(guest.id))?.id).toBe(home);
    expect((await workspaceActions.acceptInvite(token)).ok).toBe(false);
    use(owner, home);
    expect(await workspaceActions.invitePerson({ email: guest.email, role: "editor" })).toEqual({ ok: false, error: "They already have access." });
    expect(await workspaceActions.invitePerson({ email: owner.email, role: "editor" })).toEqual({ ok: false, error: "That is your own address." });
    expect(await logged(home)).toEqual(["settings.setup", "member.invite", "member.join"]);
  });

  it("show the links to the owner alone", async () => {
    await workspaces.createInvite({ id: home, name: "Home" }, owner, "later@example.test", "editor");
    await join(guest, home, "editor");
    const seen = async (role: "owner" | "editor") => (await workspaces.membersOf({ id: home, name: "Home", role })).members.map((m) => [m.email, Boolean(m.url)]);
    // Both were invited in the same instant, so in either order.
    expect(Object.fromEntries(await seen("owner"))).toEqual({ "later@example.test": true, [guest.email]: false });
    expect(await seen("editor")).toEqual([[guest.email, false]]);
  });

  it("can be left one by one", async () => {
    const business = await newWorkspace({ name: "Business" }, owner.id);
    await join(guest, home, "editor");
    await join(guest, business, "viewer");
    use(guest, home);
    expect(await workspaceActions.leaveWorkspace()).toEqual({ ok: true, data: business });
    expect(await names(guest)).toEqual(["Business:viewer"]);
    use(guest, business);
    expect(await workspaceActions.leaveWorkspace()).toEqual({ ok: true });
    expect((await logged(home)).at(-1)).toBe("member.leave");
  });
});

describe("making and deleting", () => {
  it("sets someone up once, however often they ask, and adds more on request", async () => {
    use(guest);
    const input = { name: "Guest’s workspace", baseCurrency: "USD", timeZone: "UTC" };
    const [one, two] = await Promise.all([workspaceActions.setupFinance(input), workspaceActions.setupFinance(input)]);
    expect(one).toEqual(two);
    expect(await names(guest)).toEqual(["Guest’s workspace:owner"]);
    const added = await workspaceActions.addWorkspace({ ...input, name: " Club " });
    expect(await names(guest)).toEqual(["Guest’s workspace:owner", "Club:owner"]);
    expect((await workspaces.openWorkspace(guest.id))?.id).toBe((added as { data: string }).data);
    expect(await workspaceActions.addWorkspace({ ...input, name: "  " })).toEqual({ ok: false, error: "Give the workspace a name" });
    expect(await service.getSettings((added as { data: string }).data)).toMatchObject({ name: "Club", ownerId: guest.id, baseCurrency: "USD" });
  });

  it("deletes one with everything in it and its files, and leaves the others alone", async () => {
    const business = await newWorkspace({ name: "Business" }, owner.id);
    await join(guest, business, "editor");
    use(owner, business);
    expect(await workspaceActions.deleteWorkspace("Home")).toEqual({ ok: false, error: "Type the name of the workspace to delete it." });
    expect(jobs.filter(([name]) => name === "delete-prefix")).toEqual([]);
    expect(await workspaceActions.deleteWorkspace("Business")).toEqual({ ok: true, data: home });
    expect(jobs.filter(([name]) => name === "delete-prefix")).toEqual([["delete-prefix", { bucket: "finance", prefix: `${business}/` }]]);
    expect(await db.select().from(financeAccount).where(eq(financeAccount.workspaceId, business))).toEqual([]);
    expect([await logged(business), await names(guest), await names(owner)]).toEqual([[], [], ["Home:owner"]]);
    expect(await db.select().from(financeWorkspace).where(eq(financeWorkspace.id, home))).toHaveLength(1);
    expect(await workspaceActions.deleteWorkspace("Business")).toEqual({ ok: false, error: workspaces.NOT_AVAILABLE });
  });
});

describe("what a new workspace starts with", () => {
  const input = { name: "New", baseCurrency: "EUR", timeZone: "UTC" };
  const add = async (more: object) => (await workspaceActions.addWorkspace({ ...input, ...more } as never)) as { ok: boolean; data: string; error?: string };
  const accountsOf = async (workspaceId: string) => db.select().from(financeAccount).where(eq(financeAccount.workspaceId, workspaceId));
  const categories = async (workspaceId: string) => (await accountsOf(workspaceId)).filter(({ kind }) => kind === "income" || kind === "expense").map(({ name }) => name).sort();

  it("is personal or business categories, with the accounts the app needs either way", async () => {
    use(owner, home);
    const [personal, business] = [(await add({})).data, (await add({ start: "business" })).data];
    expect(await categories(personal)).toEqual(await categories(home));
    expect(await categories(business)).toEqual(expect.arrayContaining(["Sales", "Wages", "Taxes", "Fees & charges"]));
    expect(await categories(business)).not.toContain("Groceries");
    for (const id of [personal, business]) {
      expect((await accountsOf(id)).filter(({ kind }) => !["income", "expense"].includes(kind)).map(({ kind, system }) => [kind, system]).sort()).toEqual([["cash", false], ["equity", true], ["payable", true], ["receivable", true]]);
    }
    const looks = (await workspaces.workspacesOf(owner.id)).map(({ color }) => color);
    expect(new Set(looks).size).toBe(3);
  });

  it("is a copy of the setup, and nothing of the money", async () => {
    use(owner, home);
    const id = async (workspaceId: string, name: string) => (await accountsOf(workspaceId)).find((account) => account.name === name)!.id;
    await actions.createAccount({ name: "Cat food", kind: "expense" });
    await service.createAccount(home, accountSchema.parse({ name: "Bank", kind: "bank", currency: "EUR", openingBalance: "500", openingDate: "2026-01-01" }));
    await service.setAccountArchived(home, await id(home, "Travel"), true);
    const tagId = await service.saveTag(home, tagSchema.parse({ name: "Pets", color: "teal" }));
    await service.savePayee(home, payeeDetailsSchema.parse({ name: "Pet shop", categoryId: await id(home, "Cat food"), accountId: await id(home, "Bank"), picture: "data:image/jpeg;base64,/9j/AAAA" }));
    const rule = { type: "expense", categoryId: await id(home, "Cat food"), tagId } as const;
    await service.saveRule(home, ruleSchema.parse({ ...rule, match: "pet" }));
    await service.saveRule(home, ruleSchema.parse({ ...rule, match: "zoo", amountOver: "100" }));
    await actions.saveFlow(flowSchema.parse({ type: "expense", currency: "EUR", date: "2026-03-02", description: "Shop", amount: "20", settled: true, categoryId: rule.categoryId, accountId: await id(home, "Cash") }) as never);

    const copy = (await add({ start: "copy", copyFrom: home })).data;
    expect(await categories(copy)).toEqual((await categories(home)).filter((name) => name !== "Travel"));
    expect((await accountsOf(copy)).map(({ name }) => name)).not.toContain("Bank");
    expect(await db.select().from(financeEntry).where(eq(financeEntry.workspaceId, copy))).toEqual([]);
    // Everything points at what is in the copy, not at what it was copied from.
    const [mine] = await db.select().from(financePayee).where(eq(financePayee.workspaceId, copy));
    expect(mine).toMatchObject({ name: "Pet shop", categoryId: await id(copy, "Cat food"), accountId: null, picture: "data:image/jpeg;base64,/9j/AAAA" });
    const [tag] = await db.select().from(financeTag).where(eq(financeTag.workspaceId, copy));
    const rules = await db.select().from(financeRule).where(eq(financeRule.workspaceId, copy)).orderBy(financeRule.position);
    expect(rules.map((r) => [r.match, r.categoryId, r.tagId, r.amountOver])).toEqual([["pet", mine.categoryId, tag.id, null], ["zoo", mine.categoryId, tag.id, "100.0000"]]);
    expect(await logged(copy)).toEqual(["settings.setup"]);

    // 100 euro is not 100 dollar.
    const dollars = (await add({ start: "copy", copyFrom: home, baseCurrency: "USD" })).data;
    expect((await db.select().from(financeRule).where(eq(financeRule.workspaceId, dollars))).map((r) => r.match)).toEqual(["pet"]);
  });

  it("is never a copy of one they can't open", async () => {
    use(guest, await newWorkspace({}, guest.id));
    expect(await add({ start: "copy", copyFrom: home })).toEqual({ ok: false, error: workspaces.NOT_AVAILABLE });
    expect((await add({ start: "copy" })).error).toBe("Choose a workspace to copy");
    expect(await names(guest)).toHaveLength(1);
    await join(guest, home, "viewer");
    expect((await add({ start: "copy", copyFrom: home })).ok).toBe(true);
  });
});

describe("handing over", () => {
  const memberId = async (person: Person) => (await db.select().from(financeMember).where(eq(financeMember.memberId, person.id)))[0]?.id;

  it("makes a member the owner and the owner someone who can edit", async () => {
    await join(guest, home, "viewer");
    const friend = await newPerson("Friend");
    await join(friend, home, "viewer");
    use(owner, home);
    expect(await workspaceActions.handOverWorkspace(await memberId(guest))).toEqual({ ok: true });
    expect([await names(owner), await names(guest), await names(friend)]).toEqual([["Home:editor"], ["Home:owner"], ["Home:viewer"]]);
    // From the next request on, what was the owner's is the other one's.
    const no = { ok: false, error: workspaces.refusal("owner") };
    expect(await workspaceActions.deleteWorkspace("Home")).toEqual(no);
    expect(await workspaceActions.handOverWorkspace(await memberId(friend))).toEqual(no);
    expect((await actions.createAccount({ name: "Cat food", kind: "expense" })).ok).toBe(true);
    const seen = await workspaces.membersOf({ id: home, name: "Home", role: "owner" });
    expect([seen.owner.id, seen.members.map((m) => [m.email, m.role]).sort()]).toEqual([guest.id, [[friend.email, "viewer"], [owner.email, "editor"]].sort()]);

    const [event] = await db.select().from(financeAuditEvent).where(and(eq(financeAuditEvent.workspaceId, home), eq(financeAuditEvent.action, "member.owner")));
    expect(event).toMatchObject({ actorName: "Owner", detail: { what: "Guest" } });

    // And back again.
    use(guest, home);
    expect((await workspaceActions.handOverWorkspace(await memberId(owner))).ok).toBe(true);
    expect([await names(owner), await names(guest)]).toEqual([["Home:owner"], ["Home:editor"]]);
  });

  it("leaves the workspace to the others when the one who had it deletes their account", async () => {
    await join(guest, home, "editor");
    expect(await workspaces.sharedOf([home, await newWorkspace({}, owner.id)])).toEqual(new Set([home]));
    use(owner, home);
    await workspaceActions.handOverWorkspace(await memberId(guest));
    await db.delete(user).where(eq(user.id, owner.id));
    expect(await names(guest)).toEqual(["Home:owner"]);
    expect((await db.select().from(financeAccount).where(eq(financeAccount.workspaceId, home))).length).toBeGreaterThan(10);
  });

  it("is only to someone who is in it", async () => {
    await workspaces.createInvite({ id: home, name: "Home" }, owner, "later@example.test", "editor");
    const [invited] = await db.select().from(financeMember).where(eq(financeMember.workspaceId, home));
    const business = await newWorkspace({ name: "Business" }, owner.id);
    await join(guest, business, "editor");
    use(owner, home);
    for (const id of [invited.id, await memberId(guest), guest.id, "made-up"]) {
      expect(await workspaceActions.handOverWorkspace(id)).toEqual({ ok: false, error: "They are not in this workspace any more." });
    }
    expect(await names(owner)).toEqual(["Home:owner", "Business:owner"]);
    expect((await logged(home)).at(-1)).toBe("member.invite");
  });

  it("happens once when it is asked twice at the same time", async () => {
    const friend = await newPerson("Friend");
    await join(guest, home, "editor");
    await join(friend, home, "editor");
    use(owner, home);
    const answers = await Promise.all([memberId(guest), memberId(friend)].map(async (id) => workspaceActions.handOverWorkspace(await id)));
    expect(answers.filter(({ ok }) => ok)).toHaveLength(1);
    expect([...(await names(guest)), ...(await names(friend)), ...(await names(owner))].sort()).toEqual(["Home:editor", "Home:editor", "Home:owner"]);
  });
});

describe("an address of another workspace", () => {
  it("is found among their own, and nobody else's", async () => {
    const business = await newWorkspace({ name: "Business" }, owner.id);
    const stranger = await newWorkspace({ name: "Stranger" });
    const accountIn = async (workspaceId: string) => (await db.select().from(financeAccount).where(eq(financeAccount.workspaceId, workspaceId)))[0].id;
    const tag = await service.saveTag(business, tagSchema.parse({ name: "Pets", color: "teal" }));
    await service.savePayee(business, payeeDetailsSchema.parse({ name: "Pet & zoo" }));
    const [event] = await db.select().from(financeAuditEvent).where(eq(financeAuditEvent.workspaceId, business));
    const [account, theirs] = [await accountIn(business), await accountIn(stranger)];
    use(owner, home);
    const where = async (address: string) => {
      const result = await workspaceActions.findElsewhere(address);
      return result.ok ? (result.data?.name ?? null) : result.error;
    };
    for (const address of [`/accounts/${account}`, `/accounts/${account}/reconcile?date=2026-01-01`, `/tags/${tag}`, `/audit-log/${event.id}`, "/payees/view?name=pet%20%26%20zoo"]) {
      expect(await where(address), address).toBe("Business");
    }
    // Someone else's, one in the open workspace, another kind of thing, and nonsense.
    for (const address of [`/accounts/${theirs}`, `/accounts/${await accountIn(home)}`, `/goals/${account}`, "/payees/view", "/audit-log/x", "/settings/sign-up", "//", ""]) {
      expect(await where(address), address).toBeNull();
    }
    use(guest);
    expect(await where(`/accounts/${account}`)).toBeNull();
    use(null);
    expect(await where(`/accounts/${account}`)).toBe("You need to be signed in.");
  });
});

describe("a workspace's picture", () => {
  it("is for those who can open it, at an address that changes with it", async () => {
    use(owner, home);
    const link = async () => (await workspaces.workspacesOf(owner.id))[0].picture;
    const save = (look: object) => actions.updateWorkspace({ name: "Home", timeZone: "UTC", color: "teal", ...look });
    const ask = async () => (await workspacePicture(new Request(`http://localhost/api/workspaces/picture?workspace=${home}`))).status;
    expect([await link(), await ask()]).toEqual([undefined, 404]);
    expect((await save({ picture: "data:image/png;base64,AAAA" })).ok).toBe(false);
    expect((await save({ picture: "data:image/jpeg;base64,/9j/AAAA" })).ok).toBe(true);
    const first = await link();
    expect([first, await ask()]).toEqual([expect.stringContaining(`workspace=${home}&v=`), 200]);
    // Saving something else keeps it.
    expect((await save({})).ok).toBe(true);
    expect(await ask()).toBe(200);
    use(guest);
    expect(await ask()).toBe(403);
    use(owner, home);
    await save({ picture: "" });
    expect([await link(), await ask()]).toEqual([undefined, 404]);
  });
});
