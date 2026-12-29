/** Opening and closing sign-up, against Better Auth itself: what a page hides, a request can still try. */
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { env } = vi.hoisted(() => ({
  env: { LOG_LEVEL: "silent", NEXT_PUBLIC_APP_URL: "http://localhost:3000", BETTER_AUTH_SECRET: "a-secret-for-tests-of-32-characters", REQUIRE_EMAIL_VERIFICATION: false },
}));
vi.mock("@/env", () => ({ env }));
vi.mock("@/db", async () => ({ ...(await import("@/test/db")), schema: await import("@/db/schema") }));
vi.mock("@/server/jobs", () => ({ enqueue: async () => {} }));
vi.mock("@/server/s3", () => ({ bucket: "finance", storageEnabled: false }));

import { inviteToken } from "@/config/routes";
import { appSettings, financeAuditEvent, financeMember, user } from "@/db/schema";
import { auth } from "@/lib/auth";
import { createInvite as invite, removeMember } from "@/server/workspaces";
import { isAppOwner, setSignUpOpen, signUpOpen } from "@/server/sign-up";
import { db } from "@/test/db";
import { newWorkspace } from "@/test/people";

const password = "correct horse battery";

async function signUp(email: string, callbackURL?: string, path = "/sign-up/email") {
  const response = await auth.handler(
    new Request(`http://localhost:3000/api/auth${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://localhost:3000" },
      body: JSON.stringify({ name: "Someone", email, password, callbackURL }),
    }),
  );
  return { status: response.status, message: (await response.json().catch(() => null))?.message };
}
const exists = async (email: string) => (await db.select().from(user).where(eq(user.email, email))).length === 1;
async function person(email: string) {
  await signUp(email);
  const [{ id, name }] = await db.select().from(user).where(eq(user.email, email));
  return { id, name, email };
}
const linkPath = (url: string) => new URL(url).pathname;

let owner: Awaited<ReturnType<typeof person>>;
let other: typeof owner;
let books: string;
const createInvite = (from: typeof owner, email: string) => invite({ id: books, name: "Test" }, from, email, "editor");

beforeEach(async () => {
  await db.delete(user);
  await db.delete(appSettings);
  owner = await person("owner@example.test");
  other = await person("other@example.test");
  books = await newWorkspace({}, owner.id);
});

describe("sign-up", () => {
  it("is open until the first account closes it, and only that one can", async () => {
    expect(await signUpOpen()).toBe(true);
    expect([await isAppOwner(owner.id), await isAppOwner(other.id)]).toEqual([true, false]);
    await expect(setSignUpOpen(other, false)).rejects.toThrow("Only the first account");
    expect(await signUpOpen()).toBe(true);

    await setSignUpOpen(owner, false);
    expect(await signUpOpen()).toBe(false);
    await setSignUpOpen(owner, true);
    expect((await signUp("late@example.test")).status).toBe(200);
    const log = await db.select().from(financeAuditEvent).where(eq(financeAuditEvent.workspaceId, books)).orderBy(financeAuditEvent.id);
    expect(log.map((event) => event.action)).toEqual(["settings.setup", "access.signup-closed", "access.signup-open"]);
  });

  it("refuses everyone once closed, whatever they send, and still lets people sign in", async () => {
    await setSignUpOpen(owner, false);
    for (const callbackURL of [undefined, "/dashboard", "/invite/made-up", "/invite/"]) {
      const { status, message } = await signUp("stranger@example.test", callbackURL);
      expect([status, message]).toEqual([403, expect.stringContaining("Sign-up is closed")]);
    }
    await signUp("stranger@example.test", undefined, "/sign-up/email/");
    await signUp("stranger@example.test", undefined, "/sign-up//email");
    expect(await exists("stranger@example.test")).toBe(false);
    // The same answer for an address that has an account: it doesn't tell who does.
    expect((await signUp(other.email)).status).toBe(403);
    await expect(auth.api.signInEmail({ body: { email: other.email, password } })).resolves.toMatchObject({ user: { id: other.id } });
  });

  it("says it is closed when addresses have to be verified too", async () => {
    await setSignUpOpen(owner, false);
    const options = auth.options.emailAndPassword;
    options.requireEmailVerification = true;
    try {
      expect((await signUp("stranger@example.test")).status).toBe(403);
    } finally {
      options.requireEmailVerification = false;
    }
  });

  it("lets someone invited in through their link, with their own address only", async () => {
    await setSignUpOpen(owner, false);
    const link = linkPath(await createInvite(owner, "Partner@example.test"));
    expect((await signUp("stranger@example.test", link)).status).toBe(403);
    expect((await signUp("partner@example.test")).status).toBe(403);
    expect((await signUp("PARTNER@example.test", link)).status).toBe(200);
    expect(await exists("partner@example.test")).toBe(true);
  });

  it("asks for the address an invitation was sent to while sign-up is open too", async () => {
    const link = linkPath(await createInvite(owner, "partner@example.test"));
    const typo = await signUp("partnr@example.test", link);
    expect([typo.status, typo.message]).toEqual([403, "Use the email address your invitation was sent to."]);
    expect(await exists("partnr@example.test")).toBe(false);
    expect((await signUp("partner@example.test", link)).status).toBe(200);
    // A link that leads nowhere doesn't stop anyone.
    expect((await signUp("another@example.test", "/invite/made-up")).status).toBe(200);
  });

  it("refuses an invitation that has expired or was withdrawn", async () => {
    await setSignUpOpen(owner, false);
    const expired = linkPath(await createInvite(owner, "late@example.test"));
    await db.update(financeMember).set({ expiresAt: new Date(Date.now() - 1000) });
    expect((await signUp("late@example.test", expired)).status).toBe(403);
    const withdrawn = linkPath(await createInvite(owner, "late@example.test"));
    const [pending] = await db.select().from(financeMember);
    await removeMember(books, pending.id);
    expect((await signUp("late@example.test", withdrawn)).status).toBe(403);
    expect(await exists("late@example.test")).toBe(false);
  });

  it("passes to the next oldest account, and opens again when none is left", async () => {
    await setSignUpOpen(owner, false);
    await db.delete(user).where(eq(user.id, owner.id));
    expect([await isAppOwner(other.id), await signUpOpen()]).toEqual([true, false]);
    await db.delete(user);
    expect(await signUpOpen()).toBe(true);
    expect((await signUp("first@example.test")).status).toBe(200);
    // It is still closed for the next one: that was their predecessor's choice, and now theirs.
    expect((await signUp("second@example.test")).status).toBe(403);
  });
});

it("finds the token only in an invitation's own path", () => {
  expect(inviteToken("/invite/aB-_9")).toBe("aB-_9");
  for (const path of ["/invite/", "/invite/a/b", "//evil.test/invite/a", "https://evil.test/invite/a", "/dashboard", undefined, ["/invite/a"]]) expect(inviteToken(path)).toBeUndefined();
});
