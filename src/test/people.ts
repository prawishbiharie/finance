import { user } from "@/db/schema";
import { createWorkspace } from "@/server/service";
import { db } from "@/test/db";

export async function newPerson(name = "Test") {
  const id = crypto.randomUUID();
  const email = `${id}@example.test`;
  await db.insert(user).values({ id, name, email });
  return { id, name, email };
}

/**
 * A workspace with an owner of its own, so tests never see each other's rows. Returns the
 * workspace's id, which is never the owner's: code that mixes the two up finds nothing.
 */
export async function newWorkspace(settings: { name?: string; baseCurrency?: string; timeZone?: string } = {}, ownerId?: string) {
  return createWorkspace(ownerId ?? (await newPerson()).id, { name: "Test", baseCurrency: "EUR", timeZone: "UTC", ...settings });
}
