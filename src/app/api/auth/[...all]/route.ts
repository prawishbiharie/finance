import { toNextJsHandler } from "better-auth/next-js";

import { auth } from "@/lib/auth";
import { rateLimitResponse } from "@/lib/rate-limit";

const handler = toNextJsHandler(auth);

export const GET = handler.GET;

// Brute-force protection: 20 auth mutations per minute per IP.
export async function POST(request: Request) {
  const limited = await rateLimitResponse(request, "auth", { limit: 20, windowMs: 60_000 });
  if (limited) return limited;
  return handler.POST(request);
}
