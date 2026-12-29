import { describe, expect, it } from "vitest";

import { matchesType } from "./file-types";

const bytes = (text: string) => Uint8Array.from(text, (char) => char.charCodeAt(0));

describe("matchesType", () => {
  it("accepts files that are what they say", () => {
    expect(matchesType(bytes("%PDF-1.7"), "application/pdf")).toBe(true);
    expect(matchesType(bytes("\x89PNG\r\n\x1a\n"), "image/png")).toBe(true);
    expect(matchesType(bytes("\0\0\0\x18ftypheic"), "image/heic")).toBe(true);
  });

  it("refuses a page renamed to an image", () => {
    expect(matchesType(bytes("<!doctype html>"), "image/png")).toBe(false);
    expect(matchesType(bytes(""), "application/pdf")).toBe(false);
  });
});
