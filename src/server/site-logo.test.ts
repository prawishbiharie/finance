import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { allowedUrl, iconLinks, imageType, isPublicAddress } = await import("./site-logo");
const { websiteOf } = await import("@/lib/payee-picture");

describe("fetching a payee's logo", () => {
  it("only reaches the public internet", () => {
    for (const address of ["127.0.0.1", "10.1.2.3", "192.168.1.1", "172.20.0.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "nonsense"]) {
      expect(isPublicAddress(address), address).toBe(false);
    }
    expect(isPublicAddress("93.184.216.34")).toBe(true);
    expect(isPublicAddress("2606:2800:220:1:248:1893:25c8:1946")).toBe(true);
    for (const url of ["http://example.com", "https://localhost", "https://127.0.0.1", "https://[::1]", "https://example.com:8080", "https://a:b@example.com"]) {
      expect(allowedUrl(new URL(url)), url).toBe(false);
    }
    expect(allowedUrl(new URL("https://example.com/shop"))).toBe(true);
  });

  it("tells a website from a phone number", () => {
    expect(websiteOf("example.com")).toBe("https://example.com");
    expect(websiteOf("http://www.example.co.uk/shop")).toBe("https://www.example.co.uk/shop");
    for (const contact of ["+1 555 0100", "555.0100", "ask at the desk", ""]) expect(websiteOf(contact), contact).toBeNull();
  });

  it("picks the best icon a page names", () => {
    const html = `<link rel="icon" href="/small.png" sizes="16x16"><link rel='apple-touch-icon' href='touch.png'><link rel=icon sizes=96x96 href=/big.png><link rel="icon" href="/logo.svg"><link rel="stylesheet" href="a.css">`;
    expect(iconLinks(html, new URL("https://example.com/")).map((url) => url.pathname)).toEqual(["/touch.png", "/big.png", "/small.png"]);
    expect(imageType(Buffer.from("\x89PNG\r\n", "latin1"))).toBe("image/png");
    expect(imageType(Buffer.from("<svg></svg>"))).toBeNull();
  });
});
