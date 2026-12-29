import { redis } from "@/server/redis";

/**
 * Fixed-window rate limiter. With Redis the count is shared by every server instance; without
 * it (or while it is unreachable) each instance counts in memory.
 */
type Entry = { count: number; resetAt: number };

const buckets = new Map<string, Entry>();

export type RateLimitResult = {
  ok: boolean;
  remaining: number;
  resetAt: number;
};

function countInMemory(
  key: string,
  { limit, windowMs }: { limit: number; windowMs: number },
): RateLimitResult {
  const now = Date.now();

  // Opportunistic cleanup so the map cannot grow without bound.
  if (buckets.size > 5000) {
    for (const [k, v] of buckets) if (v.resetAt <= now) buckets.delete(k);
  }

  const entry = buckets.get(key);
  if (!entry || entry.resetAt <= now) {
    const fresh = { count: 1, resetAt: now + windowMs };
    buckets.set(key, fresh);
    return { ok: true, remaining: limit - 1, resetAt: fresh.resetAt };
  }

  entry.count += 1;
  return {
    ok: entry.count <= limit,
    remaining: Math.max(0, limit - entry.count),
    resetAt: entry.resetAt,
  };
}

// Counting and setting the expiry in one step, so a key can never be left without one.
const COUNT = `
local count = redis.call("INCR", KEYS[1])
if count == 1 then redis.call("PEXPIRE", KEYS[1], ARGV[1]) end
return { count, redis.call("PTTL", KEYS[1]) }
`;

export async function rateLimit(key: string, options: { limit: number; windowMs: number }): Promise<RateLimitResult> {
  const client = redis();
  if (client) {
    try {
      const [count, ttl] = (await client.eval(COUNT, 1, `rate:${key}`, options.windowMs)) as [number, number];
      return { ok: count <= options.limit, remaining: Math.max(0, options.limit - count), resetAt: Date.now() + ttl };
    } catch {
      // The connection logs why; a limit per instance is better than none.
    }
  }
  return countInMemory(key, options);
}

/**
 * Best-effort client IP. `x-forwarded-for` is only trustworthy behind a proxy that
 * overwrites it (Vercel, Fly, nginx with `proxy_set_header`); otherwise clients can spoof it.
 */
export function clientIp(request: Request): string {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown"
  );
}

/** Returns a 429 response when the limit is exceeded, otherwise null. */
export async function rateLimitResponse(
  request: Request,
  scope: string,
  options: { limit: number; windowMs: number },
): Promise<Response | null> {
  const result = await rateLimit(`${scope}:${clientIp(request)}`, options);
  if (result.ok) return null;

  const retryAfter = Math.max(1, Math.ceil((result.resetAt - Date.now()) / 1000));
  return Response.json(
    { error: "Too many requests" },
    { status: 429, headers: { "Retry-After": String(retryAfter) } },
  );
}
