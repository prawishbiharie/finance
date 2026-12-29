import { auditKinds, auditSubjects, type AuditKind, type AuditSubject } from "@/lib/audit";
import { isIsoDate, type IsoDate } from "@/lib/dates";
import { pageNumber, toQueryString } from "@/lib/entry-filters";

/**
 * Filters of the audit log as they sit in the URL (`/audit-log?…` and its download).
 *
 *   q     search in names          who   the person's id     from/to  dates, inclusive
 *   type  what it is about         action  added, changed…    item     one item's own history
 */
export type AuditFilterParams = {
  q?: string;
  who?: string;
  type?: AuditSubject;
  action?: AuditKind;
  from?: IsoDate;
  to?: IsoDate;
  item?: string;
};

export function parseAuditFilters(raw: Record<string, string | string[] | undefined> | URLSearchParams): AuditFilterParams & { page: number } {
  const param = (key: string) => {
    const value = raw instanceof URLSearchParams ? raw.get(key) : raw[key];
    return typeof value === "string" && value.trim() ? value.trim() : undefined;
  };
  const [type, action] = [param("type"), param("action")];
  let [from, to] = [param("from"), param("to")];
  // Dates typed the wrong way round still mean the period between them.
  if (isIsoDate(from) && isIsoDate(to) && from > to) [from, to] = [to, from];
  return {
    q: param("q"),
    who: param("who"),
    type: type && Object.hasOwn(auditSubjects, type) ? (type as AuditSubject) : undefined,
    action: action && Object.hasOwn(auditKinds, action) ? (action as AuditKind) : undefined,
    from: isIsoDate(from) ? from : undefined,
    to: isIsoDate(to) ? to : undefined,
    item: param("item"),
    page: pageNumber(param("page")),
  };
}

/** How many filters are on in the Filters menu (the search has its own box). */
export const auditFilterCount = ({ who, type, action, from, to }: AuditFilterParams) => [who, type, action, from || to].filter(Boolean).length;

export function auditHref(filters: AuditFilterParams) {
  const query = toQueryString(filters);
  return query ? `/audit-log?${query}` : "/audit-log";
}
