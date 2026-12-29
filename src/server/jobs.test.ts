/**
 * Redis is optional, so both sides of the switch are checked: without it, and with an address
 * where nothing answers. A running Redis is not part of these tests.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({ LOG_LEVEL: "silent", REDIS_URL: undefined as string | undefined }));
vi.mock("@/env", () => ({ env }));
const sent = vi.hoisted(() => ({ emails: [] as string[] }));
vi.mock("@/lib/mailer", () => ({ sendEmail: async (email: { to: string }) => void sent.emails.push(email.to) }));
vi.mock("@/server/s3", () => ({ deleteObject: async () => Promise.reject(new Error("storage is down")) }));

async function load(url?: string) {
  vi.resetModules();
  env.REDIS_URL = url;
  delete (globalThis as { redis?: unknown }).redis;
  const [{ rateLimit }, { enqueue }, { redis }] = await Promise.all([
    import("@/lib/rate-limit"),
    import("@/server/jobs"),
    import("@/server/redis"),
  ]);
  return { rateLimit, enqueue, redis };
}

beforeEach(() => {
  sent.emails.length = 0;
});

describe.each([
  ["without Redis", undefined],
  ["with Redis unreachable", "redis://127.0.0.1:1"],
])("%s", (_, url) => {
  it("still limits, counting in memory", async () => {
    const { rateLimit, redis } = await load(url);
    const options = { limit: 2, windowMs: 60_000 };
    const results = [await rateLimit("a", options), await rateLimit("a", options), await rateLimit("a", options)];
    expect(results.map((result) => result.ok)).toEqual([true, true, false]);
    redis()?.disconnect();
  }, 10_000);

  it("runs jobs right away, and a failing one does not throw", async () => {
    const { enqueue, redis } = await load(url);
    await enqueue("email", { to: "someone@example.test", subject: "Hi", text: "" });
    expect(sent.emails).toEqual(["someone@example.test"]);
    await expect(enqueue("delete-object", { bucket: "b", key: "k" })).resolves.toBeUndefined();
    redis()?.disconnect();
  }, 10_000);
});
