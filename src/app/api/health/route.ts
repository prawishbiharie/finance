import { sql } from "drizzle-orm";
import { connection } from "next/server";

import { db } from "@/db";
import { logger } from "@/lib/logger";
import { rateLimitResponse } from "@/lib/rate-limit";

export async function GET(request: Request) {
  await connection(); // always evaluate at request time

  const limited = await rateLimitResponse(request, "health", { limit: 60, windowMs: 60_000 });
  if (limited) return limited;

  const started = performance.now();
  try {
    await db.execute(sql`select 1`);
    return Response.json({
      status: "ok",
      db: "up",
      latencyMs: Math.round(performance.now() - started),
      uptimeSeconds: Math.round(process.uptime()),
    });
  } catch (error) {
    logger.error({ err: error }, "health check failed");
    return Response.json({ status: "error", db: "down" }, { status: 503 });
  }
}
