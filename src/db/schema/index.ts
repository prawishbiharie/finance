/**
 * Every table in the app: settings of the app itself, auth (Better Auth), workspaces, the ledger, uploaded files and the audit log. drizzle-kit
 * reads this file to generate migrations; the Drizzle client and Better Auth adapter get it.
 * Relative paths only: drizzle-kit does not resolve the `@/` alias.
 */
export * from "./app";
export * from "./audit";
export * from "./auth";
export * from "./files";
export * from "./ledger";
export * from "./workspace";
