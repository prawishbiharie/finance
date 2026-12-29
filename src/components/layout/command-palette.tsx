"use client";

import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  FilePlus2,
  Monitor,
  Moon,
  Repeat,
  Search,
  Sun,
  Target,
  Undo2,
  Upload,
  type LucideIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { SearchResultGroups, useSearchResults } from "@/components/layout/search-results";
import { openAddTransaction, type AddTransactionRequest } from "@/components/transactions/add-transaction-dialog";
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { useCanEdit } from "@/components/workspace";
import { appNav, settingsNav } from "@/config/nav";
import { cn } from "@/lib/utils";

const OPEN_EVENT = "command-palette:open";

/** Opens the palette from anywhere (the header, mobile bar and menu search buttons use it). */
export function openCommandPalette() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

function isApple() {
  const platform =
    (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform || navigator.platform;
  return /mac|iphone|ipad|ipod/i.test(platform);
}

function subscribeNever() {
  return () => {};
}

/** The palette's shortcut as the keyboard labels it: "⌘K" on Apple devices, "Ctrl K" elsewhere. */
export function useShortcutLabel() {
  return useSyncExternalStore(subscribeNever, isApple, () => false) ? "⌘K" : "Ctrl K";
}

/** A page to go to, or the add-transaction dialog to open. */
const createActions: ({ label: string; icon: LucideIcon } & ({ href: string } | { add: AddTransactionRequest }))[] = [
  { add: { type: "expense" }, label: "Add expense", icon: ArrowUpRight },
  { add: { type: "income" }, label: "Add income", icon: ArrowDownLeft },
  { add: { type: "transfer" }, label: "Add transfer", icon: ArrowLeftRight },
  { add: { type: "refund" }, label: "Record a refund", icon: Undo2 },
  { add: { type: "expense", unpaid: true }, label: "Add bill (you owe it)", icon: FilePlus2 },
  { add: { type: "income", unpaid: true }, label: "Add invoice (owed to you)", icon: FilePlus2 },
  { href: "/recurring?new=1", label: "Add recurring bill or income", icon: Repeat },
  { href: "/goals?new=1", label: "Add goal", icon: Target },
  { href: "/transactions/import", label: "Import a bank file", icon: Upload },
];

/** Search button: a wide field in the menu sheet, an icon in the mobile bar. */
export function SearchButton({ compact, onOpen }: { compact?: boolean; onOpen?: () => void }) {
  const shortcut = useShortcutLabel();
  return (
    <button
      type="button"
      onClick={() => {
        onOpen?.();
        openCommandPalette();
      }}
      aria-label="Search and commands"
      aria-keyshortcuts="Control+K Meta+K"
      className={cn(
        "flex items-center gap-2 text-sm text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
        compact
          ? "size-9 justify-center rounded-md hover:bg-nav-hover"
          : "h-9 w-full rounded-lg border border-border bg-background px-3 hover:bg-accent",
      )}
    >
      <Search className={cn("shrink-0", compact ? "size-[18px]" : "size-4")} />
      {!compact && (
        <>
          <span className="flex-1 text-left">Search</span>
          {/* No keyboard on a touch screen, so no shortcut hint there. */}
          <kbd className="rounded border border-border bg-background px-1.5 font-mono text-[10px] pointer-coarse:hidden">
            {shortcut}
          </kbd>
        </>
      )}
    </button>
  );
}

/** ⌘K / Ctrl+K: find an account, payee, category, tag, goal or transaction, jump to a page, start a transaction or switch theme. Mounted once by the app layout. */
export function CommandPalette() {
  const router = useRouter();
  const { setTheme } = useTheme();
  const canEdit = useCanEdit();
  const [open, setOpen] = useState(false);
  const openRef = useRef(false);
  const [query, setQuery] = useState("");
  const { term, results, searching, failed } = useSearchResults(open ? query : "");
  // The palette has no trigger of its own, so it remembers what had focus and returns there on close.
  const returnFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    openRef.current = open;
  }, [open]);

  useEffect(() => {
    function show() {
      const active = document.activeElement;
      returnFocus.current = active instanceof HTMLElement && active !== document.body ? active : null;
      setQuery("");
      setOpen(true);
    }
    function onKeyDown(event: KeyboardEvent) {
      // Autofill sends keydown events without a key.
      if (event.key?.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        if (openRef.current) setOpen(false);
        else show();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener(OPEN_EVENT, show);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener(OPEN_EVENT, show);
    };
  }, []);

  function run(action: () => void) {
    setOpen(false);
    action();
  }

  // The add dialog takes over: it gets the palette's return target, so closing the palette
  // doesn't pull focus out of the dialog, and closing the dialog lands where the palette would.
  const handedOff = useRef(false);
  function openAdd(request: AddTransactionRequest) {
    handedOff.current = true;
    setOpen(false);
    openAddTransaction(request, returnFocus.current);
  }

  return (
    <CommandDialog
      open={open}
      onOpenChange={setOpen}
      title="Search and commands"
      finalFocus={() => {
        if (handedOff.current) {
          handedOff.current = false;
          return false;
        }
        const target = returnFocus.current;
        // Gone or hidden (the menu sheet closed, the page changed): let the dialog decide.
        return target?.isConnected && target.checkVisibility() ? target : true;
      }}
    >
      <CommandInput
        autoFocus
        value={query}
        onValueChange={setQuery}
        placeholder="Search everything…"
      />
      <CommandList>
        {!searching && !failed && <CommandEmpty>No results found.</CommandEmpty>}
        {(searching || failed) && (
          <p role="status" className="px-2 py-2 text-xs text-muted-foreground">
            {failed ? "Couldn't search your books. Try again." : "Searching…"}
          </p>
        )}
        <SearchResultGroups term={term} results={results} onOpen={(href) => run(() => router.push(href))} />
        {canEdit && (
          <CommandGroup heading="Create">
            {createActions.map(({ label, icon: Icon, ...action }) => (
              <CommandItem
                key={label}
                value={label}
                onSelect={() => ("href" in action ? run(() => router.push(action.href)) : openAdd(action.add))}
              >
                <Icon /> {label}
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        <CommandGroup heading="Pages">
          {appNav.map(({ href, label, icon: Icon }) => (
            <CommandItem key={href} value={`${label} ${href}`} onSelect={() => run(() => router.push(href))}>
              <Icon /> {label}
            </CommandItem>
          ))}
        </CommandGroup>
        <CommandGroup heading="Settings">
          {settingsNav.map(({ href, label, icon: Icon }) => (
            <CommandItem key={href} value={`Settings ${label} ${href}`} onSelect={() => run(() => router.push(href))}>
              <Icon /> {label}
            </CommandItem>
          ))}
        </CommandGroup>
        <CommandGroup heading="Theme">
          <CommandItem onSelect={() => run(() => setTheme("light"))}>
            <Sun /> Light
          </CommandItem>
          <CommandItem onSelect={() => run(() => setTheme("dark"))}>
            <Moon /> Dark
          </CommandItem>
          <CommandItem onSelect={() => run(() => setTheme("system"))}>
            <Monitor /> System
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
