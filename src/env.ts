import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

/**
 * Validated environment variables. This file is imported from `next.config.ts`,
 * so a missing or malformed variable fails `next dev` / `next build` immediately.
 * Set SKIP_ENV_VALIDATION=1 to bypass (e.g. in Docker builds without secrets).
 */
export const env = createEnv({
  server: {
    DATABASE_URL: z.url(),
    // Signs verification links and cookies. The example value is public, so a live app refuses it.
    BETTER_AUTH_SECRET: z
      .string()
      .min(32)
      .refine((v) => process.env.NODE_ENV !== "production" || !v.startsWith("replace-with"), "Set your own secret: openssl rand -base64 32"),
    // Optional. Set it to share rate limits between servers and run background jobs through Redis.
    REDIS_URL: z.url().optional(),
    LOG_LEVEL: z
      .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
      .default("info"),
    // "true" blocks sign-in until the email is verified. Needs a real mailer (src/lib/mailer.ts).
    REQUIRE_EMAIL_VERIFICATION: z
      .enum(["true", "false"])
      .default("false")
      .transform((v) => v === "true"),
    // Email (see .env.example). Nothing is sent until SMTP_HOST is set.
    SMTP_HOST: z.string().optional(),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
    // TLS from the start. Unset: on for port 465, otherwise STARTTLS.
    SMTP_SECURE: z
      .enum(["true", "false"])
      .optional()
      .transform((v) => (v === undefined ? undefined : v === "true")),
    SMTP_USER: z.string().optional(),
    SMTP_PASSWORD: z.string().optional(),
    EMAIL_FROM: z.string().optional(),
    // Object storage (see .env.example). Uploads are disabled until the keys are set.
    S3_ENDPOINT: z.url().optional(),
    S3_REGION: z.string().default("us-east-1"),
    S3_ACCESS_KEY_ID: z.string().optional(),
    S3_SECRET_ACCESS_KEY: z.string().optional(),
    S3_FORCE_PATH_STYLE: z
      .enum(["true", "false"])
      .default("false")
      .transform((v) => v === "true"),
    S3_BUCKET: z
      .string()
      .regex(/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/, "a valid bucket name: lowercase letters, digits, dots and dashes")
      .default("finance"),
    ERROR_TRACKING_TRACES_SAMPLE_RATE: z.coerce.number().min(0).max(1).default(0),
  },
  client: {
    NEXT_PUBLIC_APP_URL: z.url().default("http://localhost:3000"),
    // Any Sentry-protocol backend: GlitchTip, Bugsink, self-hosted Sentry, sentry.io.
    NEXT_PUBLIC_ERROR_TRACKING_DSN: z.url().optional(),
  },
  runtimeEnv: {
    DATABASE_URL: process.env.DATABASE_URL,
    BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
    REDIS_URL: process.env.REDIS_URL,
    LOG_LEVEL: process.env.LOG_LEVEL,
    REQUIRE_EMAIL_VERIFICATION: process.env.REQUIRE_EMAIL_VERIFICATION,
    SMTP_HOST: process.env.SMTP_HOST,
    SMTP_PORT: process.env.SMTP_PORT,
    SMTP_SECURE: process.env.SMTP_SECURE,
    SMTP_USER: process.env.SMTP_USER,
    SMTP_PASSWORD: process.env.SMTP_PASSWORD,
    EMAIL_FROM: process.env.EMAIL_FROM,
    S3_ENDPOINT: process.env.S3_ENDPOINT,
    S3_REGION: process.env.S3_REGION,
    S3_ACCESS_KEY_ID: process.env.S3_ACCESS_KEY_ID,
    S3_SECRET_ACCESS_KEY: process.env.S3_SECRET_ACCESS_KEY,
    S3_FORCE_PATH_STYLE: process.env.S3_FORCE_PATH_STYLE,
    S3_BUCKET: process.env.S3_BUCKET,
    ERROR_TRACKING_TRACES_SAMPLE_RATE: process.env.ERROR_TRACKING_TRACES_SAMPLE_RATE,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    NEXT_PUBLIC_ERROR_TRACKING_DSN: process.env.NEXT_PUBLIC_ERROR_TRACKING_DSN,
  },
  skipValidation: !!process.env.SKIP_ENV_VALIDATION,
  emptyStringAsUndefined: true,
});
