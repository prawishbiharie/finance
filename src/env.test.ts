import { afterEach, describe, expect, it, vi } from "vitest";

const example = "replace-with-at-least-32-random-characters";

async function load(mode: string, secret: string) {
  vi.resetModules();
  vi.stubEnv("NODE_ENV", mode);
  vi.stubEnv("DATABASE_URL", "postgres://localhost/finance");
  vi.stubEnv("BETTER_AUTH_SECRET", secret);
  return (await import("./env")).env.BETTER_AUTH_SECRET;
}

describe("the auth secret", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("can't be the public example on a live app", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(load("production", example)).rejects.toThrow("Invalid environment variables");
    await expect(load("production", "a".repeat(44))).resolves.toBe("a".repeat(44));
  });

  it("can be the example while developing", async () => {
    await expect(load("development", example)).resolves.toBe(example);
  });
});
