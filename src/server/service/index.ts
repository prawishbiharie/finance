import "server-only";

/**
 * All finance writes, by subject. Every function takes the open workspace's id, checks ownership
 * of whatever it touches and runs in one transaction, named in the audit log. Expected problems
 * throw `FinanceError` (shown to the user); anything else is a bug.
 *
 * What the files share but the rest of the app shouldn't call is left out here: `core`,
 * `documents`, `refunds`, `write-entry`, `write-flow` and `remove-entry` work inside a
 * transaction that is already open.
 */
export { FinanceError } from "./core";
export * from "./accounts";
export * from "./budget";
export * from "./bulk";
export * from "./entries";
export * from "./goals";
export * from "./import";
export * from "./notices";
export * from "./payees";
export * from "./rates";
export * from "./reconciliation";
export * from "./recurring";
export * from "./restore";
export * from "./rules";
export * from "./settings";
export * from "./tags";
