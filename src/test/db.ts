/**
 * The real schema on an in-memory Postgres (PGlite), built from the migrations in `drizzle/`.
 * It has one connection, so code that queries `db` inside a transaction hangs here instead of
 * quietly using a second one.
 */
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

import * as schema from "@/db/schema/index";

export const db = drizzle({ client: new PGlite(), schema });

await migrate(db, { migrationsFolder: fileURLToPath(new URL("../../drizzle", import.meta.url)) });

export { schema };
