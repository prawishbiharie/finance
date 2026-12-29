import "server-only";

import pino from "pino";

import { siteConfig } from "@/config/site";
import { env } from "@/env";

/** Structured JSON logger. Use `logger.child({ ... })` to attach context. */
export const logger = pino({
  level: env.LOG_LEVEL,
  base: { service: siteConfig.name.toLowerCase() },
  redact: ["req.headers.authorization", "req.headers.cookie", "*.password", "password", "*.token", "token"],
});
