/** Sign-ins in the audit log, against Better Auth itself: only the ones that really let someone in. */
import { base32 } from "@better-auth/utils/base32";
import { createOTP } from "@better-auth/utils/otp";
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/env", () => ({
  env: { LOG_LEVEL: "silent", NEXT_PUBLIC_APP_URL: "http://localhost:3000", BETTER_AUTH_SECRET: "a-secret-for-tests-of-32-characters", REQUIRE_EMAIL_VERIFICATION: false },
}));
vi.mock("@/db", async () => ({ ...(await import("@/test/db")), schema: await import("@/db/schema") }));
vi.mock("@/server/jobs", () => ({ enqueue: async () => {} }));
vi.mock("@/server/s3", () => ({ bucket: "finance", storageEnabled: false }));

import { financeAuditEvent, financeMember, financeWorkspace } from "@/db/schema";
import { auth } from "@/lib/auth";
import { HOURLY_LIMIT } from "@/server/access-log";
import { db } from "@/test/db";
import { newPerson, newWorkspace } from "@/test/people";

const AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/140.0 Safari/537.36";
const password = "correct horse battery";
const log = async (workspaceId: string) =>
  (await db.select().from(financeAuditEvent).where(eq(financeAuditEvent.workspaceId, workspaceId)).orderBy(financeAuditEvent.id))
    .filter((e) => e.action !== "settings.setup")
    .map((e) => [e.actorName, e.action, e.detail?.device]);

/** A browser: posts to the auth API and keeps its cookies. */
function browser() {
  const jar = new Map<string, string>();
  return async (path: string, body: object) => {
    const response = await auth.handler(
      new Request(`http://localhost:3000/api/auth${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost:3000", "user-agent": AGENT, cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; ") },
        body: JSON.stringify(body),
      }),
    );
    for (const cookie of response.headers.getSetCookie()) {
      const [pair] = cookie.split(";");
      const at = pair.indexOf("=");
      if (/max-age=0/i.test(cookie)) jar.delete(pair.slice(0, at));
      else jar.set(pair.slice(0, at), pair.slice(at + 1));
    }
    return { status: response.status, data: await response.json().catch(() => null) };
  };
}

let email: string;
let me: string;
let books: string;
let mine: ReturnType<typeof browser>;

beforeEach(async () => {
  email = `${crypto.randomUUID()}@example.test`;
  mine = browser();
  const { data } = await mine("/sign-up/email", { name: "Ann", email, password });
  me = data.user.id;
  books = await newWorkspace({}, me);
});

const device = "Chrome on macOS";

describe("sign-ins", () => {
  it("logs who, what and on which device, and a wrong password", async () => {
    expect((await browser()("/sign-in/email", { email, password: "wrong password" })).status).toBe(401);
    await vi.waitFor(async () => expect(await log(books)).toHaveLength(1));
    expect((await browser()("/sign-in/email", { email, password })).status).toBe(200);
    expect(await log(books)).toEqual([["Ann", "access.signin-failed", device], ["Ann", "access.signin", device]]);
    expect((await db.select().from(financeAuditEvent).where(and(eq(financeAuditEvent.workspaceId, books), eq(financeAuditEvent.action, "access.signin"))))[0].detail?.ip).toBeTruthy();
  });

  it("logs a sign-in with a code only once the code is right", async () => {
    const { data } = await mine("/two-factor/enable", { password });
    // The secret in the link is encoded; the code comes from what it stands for.
    const secret = new TextDecoder().decode(base32.decode(new URL(data.totpURI).searchParams.get("secret")!));
    const right = () => createOTP(secret).totp();
    expect((await mine("/two-factor/verify-totp", { code: await right() })).status).toBe(200);
    const other = browser();
    expect((await other("/sign-in/email", { email, password })).data.twoFactorRedirect).toBe(true);
    expect((await other("/two-factor/verify-totp", { code: "000000" })).status).toBe(401);
    await vi.waitFor(async () => expect((await log(books)).map(([, action]) => action)).toEqual(["access.twofactor-on", "access.signin-failed"]));
    expect((await other("/two-factor/verify-totp", { code: await right() })).status).toBe(200);
    expect((await other("/two-factor/disable", { password })).status).toBe(200);
    expect((await log(books)).map(([, action]) => action)).toEqual(["access.twofactor-on", "access.signin-failed", "access.signin", "access.twofactor-off"]);
  });

  it("lists only so many failed attempts an hour", async () => {
    for (let i = 0; i < HOURLY_LIMIT + 2; i++) {
      await browser()("/sign-in/email", { email, password: "wrong password" });
      await vi.waitFor(async () => expect(await log(books)).toHaveLength(Math.min(i + 1, HOURLY_LIMIT)));
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
    const events = await db.select().from(financeAuditEvent).where(and(eq(financeAuditEvent.workspaceId, books), eq(financeAuditEvent.action, "access.signin-failed"))).orderBy(financeAuditEvent.id);
    expect(events.map((e) => e.detail?.more ?? false)).toEqual([false, false, false, false, true]);
    await browser()("/sign-in/email", { email: "nobody@example.test", password: "wrong password" });
  });

  it("logs a reset request, and signing out other devices", async () => {
    await browser()("/request-password-reset", { email });
    await vi.waitFor(async () => expect(await log(books)).toHaveLength(1));
    const other = browser();
    const { data } = await other("/sign-in/email", { email, password });
    expect((await mine("/revoke-session", { token: data.token })).status).toBe(200);
    expect((await mine("/revoke-other-sessions", {})).status).toBe(200);
    expect((await log(books)).map(([, action]) => action)).toEqual(["access.password-reset", "access.signin", "access.signout-device", "access.signout-others"]);
  });

  it("logs a new password, and never the password", async () => {
    expect((await mine("/change-password", { currentPassword: password, newPassword: "another good password", revokeOtherSessions: true })).status).toBe(200);
    expect(await log(books)).toEqual([["Ann", "access.password", device]]);
    expect(JSON.stringify(await db.select().from(financeAuditEvent))).not.toContain("another good password");
  });

  it("logs a member in every workspace they can open, up to when they delete their account", async () => {
    const owner = await newPerson("Owner");
    const [joined, apart] = [await newWorkspace({}, owner.id), await newWorkspace({}, owner.id)];
    await db.insert(financeMember).values({ workspaceId: joined, email, role: "viewer", token: "t", memberId: me, expiresAt: new Date() });
    await mine("/sign-in/email", { email, password });
    expect(await log(books)).toEqual([["Ann", "access.signin", device]]);
    expect((await mine("/delete-user", { password })).status).toBe(200);
    expect(await log(joined)).toEqual([[null, "outside", undefined], ["Ann", "access.signin", device], ["Ann", "member.leave", undefined]]);
    // Their own went with them, and the owner's other one never heard of them.
    expect([await log(books), await log(apart)]).toEqual([[], []]);
    expect(await db.select().from(financeWorkspace).where(eq(financeWorkspace.id, books))).toEqual([]);
  });

  it("logs nothing for someone without a workspace", async () => {
    await db.delete(financeWorkspace).where(eq(financeWorkspace.ownerId, me));
    expect((await browser()("/sign-in/email", { email, password })).status).toBe(200);
    expect(await db.select().from(financeAuditEvent).where(eq(financeAuditEvent.actorId, me))).toEqual([]);
  });
});
