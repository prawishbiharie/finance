import type { AccountKind, EntryKind } from "@/db/schema/ledger";

/** Shorter searches match nearly everything, so they aren't sent. */
export const SEARCH_MIN_LENGTH = 2;

/** What `/api/search` answers with. Amounts are minor units as text (JSON has no bigint). */
export type SearchResults = {
  accounts: { id: string; name: string; kind: AccountKind }[];
  payees: { name: string }[];
  categories: { id: string; name: string; kind: AccountKind; icon: string | null }[];
  tags: { id: string; name: string; color: string }[];
  goals: { id: string; name: string }[];
  entries: {
    id: string;
    description: string;
    counterparty: string | null;
    date: string;
    kind: EntryKind;
    total: string;
    currency: string;
  }[];
  /** All matching transactions, of which `entries` holds the newest few. */
  total: number;
};

export const noResults: SearchResults = { accounts: [], payees: [], categories: [], tags: [], goals: [], entries: [], total: 0 };
