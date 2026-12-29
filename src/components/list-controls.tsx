"use client";

import { ArrowUpDown } from "lucide-react";
import { createContext, useContext, useState } from "react";

import { SearchBox } from "@/components/search-box";
import { Button } from "@/components/ui/button";
import { Menu, MenuContent, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "@/components/ui/menu";

/*
 * Search, filter and sort for a list that is filtered in the browser. Their controls sit in the app header
 * and the list is in the page, so both read the same state from the provider around the two.
 */

type Controls = {
  query: string;
  setQuery: (query: string) => void;
  sort: string;
  setSort: (sort: string) => void;
  /** The list's one filter; empty when off. */
  filter: string;
  setFilter: (filter: string) => void;
};

const ListControlsContext = createContext<Controls | null>(null);

export function ListControlsProvider({ sort: initial = "", children }: { sort?: string; children: React.ReactNode }) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState(initial);
  const [filter, setFilter] = useState("");
  return <ListControlsContext value={{ query, setQuery, sort, setSort, filter, setFilter }}>{children}</ListControlsContext>;
}

export function useListControls() {
  const controls = useContext(ListControlsContext);
  if (!controls) throw new Error("Put the list and its controls inside a ListControlsProvider.");
  return controls;
}

/** The search of a list that is filtered in the browser. */
export function HeaderSearch({ label }: { label: string }) {
  const { query, setQuery } = useListControls();
  return <SearchBox value={query} label={label} onChange={setQuery} onClear={() => setQuery("")} />;
}

export function SortMenu({ options }: { options: readonly { value: string; label: string }[] }) {
  const { sort, setSort } = useListControls();
  return (
    <Menu>
      <MenuTrigger render={<Button variant="outline" className="max-sm:px-2.5" />}>
        <ArrowUpDown className="size-4" />
        <span className="max-sm:sr-only">Sort</span>
      </MenuTrigger>
      <MenuContent align="end">
        <MenuRadioGroup value={sort} onValueChange={setSort}>
          {options.map((option) => (
            <MenuRadioItem key={option.value} value={option.value}>
              {option.label}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuContent>
    </Menu>
  );
}
