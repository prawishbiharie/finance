import type { EntryKind } from "@/db/schema/ledger";
import { isIsoDate, type IsoDate } from "@/lib/dates";
import { listedKinds } from "@/lib/labels";

/**
 * Transaction filters as they sit in the URL (`/transactions?…` and its CSV download), so a
 * filtered list can be shared, reloaded and exported as it is.
 *
 *   q        search in description and payee     tag      tag id
 *   type     entry kind                          payee    exact payee name
 *   account  account or category id             receipts "1": only with attachments
 *   from/to  dates, inclusive                    page     list page
 */
export type EntryFilterParams = {
  q?: string;
  kind?: EntryKind;
  accountId?: string;
  tagId?: string;
  payee?: string;
  receipts?: boolean;
  from?: IsoDate;
  to?: IsoDate;
};

/** `?page=` as a page number; 1 for anything that isn't one. */
export function pageNumber(value: unknown) {
  const page = Number(value);
  return Number.isSafeInteger(page) && page > 0 ? page : 1;
}

type RawParams = Record<string, string | string[] | undefined> | URLSearchParams;

function reader(raw: RawParams) {
  return (key: string) => {
    const value = raw instanceof URLSearchParams ? raw.get(key) : raw[key];
    return typeof value === "string" && value.trim() ? value.trim() : undefined;
  };
}

export function parseEntryFilters(raw: RawParams): EntryFilterParams & { page: number } {
  const param = reader(raw);
  const type = param("type");
  let from = param("from");
  let to = param("to");
  // Dates typed the wrong way round still mean the period between them.
  if (isIsoDate(from) && isIsoDate(to) && from > to) [from, to] = [to, from];
  return {
    q: param("q"),
    // Payments of bills are not listed on their own, so they are no type to filter on either.
    kind: type && (listedKinds as string[]).includes(type) ? (type as EntryKind) : undefined,
    accountId: param("account"),
    tagId: param("tag"),
    payee: param("payee"),
    receipts: param("receipts") === "1",
    from: isIsoDate(from) ? from : undefined,
    to: isIsoDate(to) ? to : undefined,
    page: pageNumber(param("page")),
  };
}

/** The URL params for filters (empty ones left out). */
export function entryFilterQuery(filters: EntryFilterParams): Record<string, string | undefined> {
  return {
    q: filters.q,
    type: filters.kind,
    account: filters.accountId,
    tag: filters.tagId,
    payee: filters.payee,
    receipts: filters.receipts ? "1" : undefined,
    from: filters.from,
    to: filters.to,
  };
}

/** How many filters are on in the Filters menu (the search has its own box). */
export function activeFilterCount(filters: EntryFilterParams) {
  return [filters.kind, filters.accountId, filters.tagId, filters.payee, filters.from || filters.to, filters.receipts].filter(Boolean).length;
}

/** "a=1&b=2" from params, leaving out empty values. */
export function toQueryString(params: Record<string, string | undefined>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) search.set(key, value);
  return search.toString();
}

/** The transactions list for a set of filters (always back to page 1). */
export function transactionsHref(filters: EntryFilterParams) {
  const query = toQueryString(entryFilterQuery(filters));
  return query ? `/transactions?${query}` : "/transactions";
}
