import { sql } from "drizzle-orm";
import { boolean, check, pgTable } from "drizzle-orm/pg-core";

/** What holds for the whole installation instead of one set of books. At most one row; none means the defaults. */
export const appSettings = pgTable(
  "app_settings",
  {
    id: boolean("id").primaryKey().default(true),
    /** Whether anyone may create an account. Closed, it takes an invitation (see `server/sign-up.ts`). */
    signUpOpen: boolean("sign_up_open").notNull().default(true),
  },
  (t) => [check("app_settings_one_row", sql`${t.id}`)],
);
