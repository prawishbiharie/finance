import { websiteOf } from "@/lib/payee-picture";

/** Payee facts. Safe to import anywhere. */
export const payeeKinds = { shop: "Shop", company: "Company", person: "Person" } as const;
export type PayeeKind = keyof typeof payeeKinds;

/** Names differing only in capitals are the same payee. */
export const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** A payee to choose, found by any of its names. */
export type PayeeChoice = { name: string; aliases: string[] };

/** Other names, each once and without the payee's own. */
export const otherNames = (names: string[], own: string) =>
  names.filter((name, i) => !sameName(name, own) && names.findIndex((other) => sameName(other, name)) === i);

/** The payee with this name, or else the one that is also called so. */
export const payeeCalled = <T extends PayeeChoice>(payees: T[], name: string) =>
  payees.find((payee) => sameName(payee.name, name)) ?? payees.find((payee) => payee.aliases.some((alias) => sameName(alias, name)));

/** What was set for a payee, for its new transactions. */
export type PayeeDefault = { name: string; categoryId: string | null; accountId: string | null };

export function payeeDefault(defaults: PayeeDefault[], name: string | undefined) {
  return name?.trim() ? defaults.find((payee) => sameName(payee.name, name)) : undefined;
}

/** What the last transaction with a payee had, by lower-case name and by which way the money went. */
export type LastTime = { categoryId?: string; accountId?: string; currency?: string };
export type LastTimes = Record<string, Partial<Record<"expense" | "income", LastTime>>>;

/**
 * What a new transaction takes from its payee: what was set for it, or else what the last one had.
 * Only what can be chosen now.
 */
export function payeeFill(
  preset: Omit<PayeeDefault, "name"> | undefined,
  last: LastTime | undefined,
  options: { categories: { id: string }[]; accounts: { id: string; currency?: string | null }[] },
) {
  const account = (id: string | null | undefined) => options.accounts.find((a) => a.id === id);
  const [own, used] = [account(preset?.accountId), account(last?.accountId)];
  return {
    categoryId: [preset?.categoryId, last?.categoryId].find((id) => options.categories.some((c) => c.id === id)) ?? undefined,
    account: own ? { id: own.id, currency: own.currency } : used && { id: used.id, currency: last!.currency ?? used.currency },
  };
}

/** Where to pay a payee. */
export type PayTo = { bank: string | null; accountNumber: string };

/** A phone number or email address as a link; null for other text. */
export function contactHref(contact: string) {
  const text = contact.trim();
  if (/^[\w.+-]+@[\w-]+(\.[\w-]+)+$/.test(text)) return `mailto:${text}`;
  const number = text.replace(/[\s().-]/g, "");
  return /^\+?\d{3,15}$/.test(number) ? `tel:${number}` : null;
}

/** Payees from before a website had a field of its own kept it with the phone number. */
export const ownWebsite = <T extends { contact?: string | null; website?: string | null }>(payee: T): T =>
  payee.contact && !payee.website && websiteOf(payee.contact) ? { ...payee, contact: null, website: payee.contact } : payee;

export const payeeHref = (name: string) => `/payees/view?name=${encodeURIComponent(name)}`;

/** For the header's sort menu. */
export const payeeSorts = [
  { value: "name", label: "Name" },
  { value: "total", label: "Highest total" },
  { value: "entries", label: "Most transactions" },
  { value: "last", label: "Recently used" },
] as const;
