import { readdirSync } from "node:fs";

import { expect, it } from "vitest";

import { config } from "@/proxy";

it("sends signed-out visitors of every page of the app to the sign-in page", () => {
  const pages = readdirSync("src/app/(app)", { withFileTypes: true }).filter((entry) => entry.isDirectory());
  const guarded = config.matcher.map((path) => path.split("/")[1]);
  expect(pages.map((page) => page.name).filter((name) => !guarded.includes(name))).toEqual([]);
});
