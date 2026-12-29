import { createTransport, type Transporter } from "nodemailer";

import { env } from "@/env";
import { logger } from "@/lib/logger";

export type Email = { to: string; subject: string; text: string };

/** False until SMTP is set up; screens then don't say that an email is on its way. */
export const emailEnabled = Boolean(env.SMTP_HOST);

let transport: Transporter | undefined;

function smtp() {
  // Port 465 is TLS from the start; others upgrade with STARTTLS.
  const secure = env.SMTP_SECURE ?? env.SMTP_PORT === 465;
  return (transport ??= createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure,
    // A password is never sent over an unencrypted connection.
    requireTLS: !secure && Boolean(env.SMTP_USER),
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  }));
}

/**
 * Sends through SMTP (the `SMTP_*` variables); throws when that fails, so a queued email is
 * retried. Without `SMTP_HOST` nothing is sent: in development the text is logged, so a
 * verification or reset link can be copied from the terminal. In production only a warning is,
 * as those links open an account.
 */
export async function sendEmail(email: Email) {
  if (!env.SMTP_HOST) {
    if (process.env.NODE_ENV === "production") {
      logger.warn({ subject: email.subject }, "email not sent: SMTP_HOST is not set");
    } else {
      logger.info({ to: email.to, subject: email.subject }, `email (not sent, SMTP is not configured):\n${email.text}`);
    }
    return;
  }
  const from = env.EMAIL_FROM ?? env.SMTP_USER;
  if (!from) throw new Error("set EMAIL_FROM to the address emails come from");
  await smtp().sendMail({ from, ...email });
}
