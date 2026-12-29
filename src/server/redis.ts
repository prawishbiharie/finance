import "server-only";

import Redis, { type RedisOptions } from "ioredis";

import { env } from "@/env";
import { logger } from "@/lib/logger";

/** Redis is optional: without `REDIS_URL` the app keeps everything in its own process. */
export const redisEnabled = Boolean(env.REDIS_URL);

let lastWarning = 0;

/** A new connection. Errors are logged once a minute at most: ioredis retries on its own. */
export function connectRedis(options: RedisOptions = {}) {
  const client = new Redis(env.REDIS_URL!, options);
  client.on("error", (error) => {
    if (Date.now() - lastWarning < 60_000) return;
    lastWarning = Date.now();
    logger.warn({ err: error }, "redis is unreachable; carrying on without it");
  });
  return client;
}

const globalForRedis = globalThis as unknown as { redis?: Redis };

/**
 * The shared connection, or null without Redis. Commands give up quickly, so a Redis that is
 * down slows a request by a moment instead of hanging it.
 */
export function redis() {
  if (!redisEnabled) return null;
  globalForRedis.redis ??= connectRedis({ maxRetriesPerRequest: 1, commandTimeout: 500 });
  return globalForRedis.redis;
}
