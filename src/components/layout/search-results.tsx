"use client";

import { Search, Target } from "lucide-react";
import { useEffect, useState } from "react";

import { AccountIcon } from "@/components/accounts/account-icon";
import { useFormat } from "@/components/format";
import { Money } from "@/components/money";
import { PayeeAvatar } from "@/components/payee-avatar";
import { CommandGroup, CommandItem } from "@/components/ui/command";
import { accountKinds } from "@/lib/accounts";
import { entryKinds } from "@/lib/labels";
import { payeeHref } from "@/lib/payees";
import { noResults, SEARCH_MIN_LENGTH, type SearchResults } from "@/lib/search";
import { tagDot } from "@/lib/tags";
import { cn } from "@/lib/utils";

/** What matches what is typed, fetched once typing pauses. */
export function useSearchResults(query: string) {
  const term = query.trim().length >= SEARCH_MIN_LENGTH ? query.trim() : "";
  const [answer, setAnswer] = useState<{ term: string; results: SearchResults; failed: boolean }>({
    term: "",
    results: noResults,
    failed: false,
  });

  useEffect(() => {
    if (!term) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/search?q=${encodeURIComponent(term)}`, { signal: controller.signal });
        if (!response.ok) throw new Error(`Search failed: ${response.status}`);
        setAnswer({ term, results: await response.json(), failed: false });
      } catch {
        if (!controller.signal.aborted) setAnswer({ term, results: noResults, failed: true });
      }
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [term]);

  const current = term !== "" && answer.term === term;
  return {
    term,
    results: current ? answer.results : noResults,
    searching: term !== "" && !current,
    failed: current && answer.failed,
  };
}

/**
 * The palette groups for what was found. The server already matched them, so each carries the
 * search term as a keyword to get past the palette's own filter.
 */
export function SearchResultGroups({
  term,
  results,
  onOpen,
}: {
  term: string;
  results: SearchResults;
  onOpen: (href: string) => void;
}) {
  const format = useFormat();
  return (
    <>
      {results.accounts.length > 0 && (
        <CommandGroup heading="Accounts">
          {results.accounts.map((account) => (
            <CommandItem
              key={account.id}
              value={`account ${account.id}`}
              keywords={[term]}
              onSelect={() => onOpen(`/accounts/${account.id}`)}
            >
              <AccountIcon kind={account.kind} className="size-7 [&_svg]:text-current" />
              <span className="truncate">{account.name}</span>
              <span className="ml-auto shrink-0 text-xs text-muted-foreground">{accountKinds[account.kind].label}</span>
            </CommandItem>
          ))}
        </CommandGroup>
      )}
      {results.payees.length > 0 && (
        <CommandGroup heading="Payees">
          {results.payees.map(({ name }, i) => (
            <CommandItem key={name} value={`payee ${i}`} keywords={[term]} onSelect={() => onOpen(payeeHref(name))}>
              <PayeeAvatar name={name} className="size-7 text-xs" />
              <span className="truncate">{name}</span>
            </CommandItem>
          ))}
        </CommandGroup>
      )}
      {results.categories.length > 0 && (
        <CommandGroup heading="Categories">
          {results.categories.map(({ id, name, kind, icon }) => (
            <CommandItem key={id} value={`category ${id}`} keywords={[term]} onSelect={() => onOpen(`/categories/${id}`)}>
              <AccountIcon kind={kind} icon={icon} className="size-7 text-sm" />
              <span className="truncate">{name}</span>
              <span className="ml-auto shrink-0 text-xs text-muted-foreground">{accountKinds[kind].label}</span>
            </CommandItem>
          ))}
        </CommandGroup>
      )}
      {results.tags.length > 0 && (
        <CommandGroup heading="Tags">
          {results.tags.map(({ id, name, color }) => (
            <CommandItem key={id} value={`tag ${id}`} keywords={[term]} onSelect={() => onOpen(`/tags/${id}`)}>
              <span className="grid size-7 shrink-0 place-items-center" aria-hidden="true">
                <span className={cn("size-2.5 rounded-full", tagDot(color))} />
              </span>
              <span className="truncate">{name}</span>
            </CommandItem>
          ))}
        </CommandGroup>
      )}
      {results.goals.length > 0 && (
        <CommandGroup heading="Goals">
          {results.goals.map(({ id, name }) => (
            <CommandItem key={id} value={`goal ${id}`} keywords={[term]} onSelect={() => onOpen(`/goals/${id}`)}>
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-muted">
                <Target />
              </span>
              <span className="truncate">{name}</span>
            </CommandItem>
          ))}
        </CommandGroup>
      )}
      {results.entries.length > 0 && (
        <CommandGroup heading="Transactions">
          {results.entries.map((entry) => {
            const flow = entryKinds[entry.kind].flow;
            const total = BigInt(entry.total);
            return (
              <CommandItem
                key={entry.id}
                value={`entry ${entry.id}`}
                keywords={[term]}
                onSelect={() => onOpen(`/transactions/${entry.id}`)}
              >
                <span className="flex min-w-0 flex-col">
                  <span className="truncate">{entry.description}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    {[format.date(entry.date), entry.counterparty].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <Money
                  value={flow === "out" ? -total : total}
                  currency={entry.currency}
                  sign={flow === "neutral" ? "auto" : "exceptZero"}
                  tone={flow === "neutral" ? "none" : "flow"}
                  className="ml-auto shrink-0"
                />
              </CommandItem>
            );
          })}
          {results.total > results.entries.length && (
            <CommandItem
              value="all matching transactions"
              keywords={[term]}
              onSelect={() => onOpen(`/transactions?q=${encodeURIComponent(term)}`)}
            >
              <Search /> See all {format.count(results.total)} transactions
            </CommandItem>
          )}
        </CommandGroup>
      )}
    </>
  );
}
