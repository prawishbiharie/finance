import { createServer, type AddressInfo } from "node:net";
import { describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({ LOG_LEVEL: "silent" }) as Record<string, unknown>);
vi.mock("@/env", () => ({ env }));

/** Just enough of an SMTP server to receive one message. */
function mailServer() {
  const received: string[] = [];
  const server = createServer((socket) => {
    let data = false;
    socket.write("220 test\r\n");
    socket.on("data", (chunk) => {
      const text = chunk.toString();
      received.push(text);
      if (data) {
        if (!text.endsWith("\r\n.\r\n")) return;
        data = false;
        socket.write("250 queued\r\n");
      } else if (text.startsWith("DATA")) {
        data = true;
        socket.write("354 go on\r\n");
      } else socket.write(text.startsWith("QUIT") ? "221 bye\r\n" : "250 ok\r\n");
    });
  });
  return { server, received };
}

describe("sendEmail", () => {
  it("delivers over SMTP from the configured address", async () => {
    const { server, received } = mailServer();
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    Object.assign(env, { SMTP_HOST: "127.0.0.1", SMTP_PORT: (server.address() as AddressInfo).port, EMAIL_FROM: "Finance <app@example.test>" });

    const { sendEmail } = await import("./mailer");
    await sendEmail({ to: "someone@example.test", subject: "Reset your password", text: "The link" });
    server.close();

    const sent = received.join("");
    expect(sent).toContain("MAIL FROM:<app@example.test>");
    expect(sent).toContain("RCPT TO:<someone@example.test>");
    expect(sent).toContain("Subject: Reset your password");
    expect(sent).toContain("The link");
  });
});
