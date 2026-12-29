"use client";

import { ListChecks, Tag, Trash2 } from "lucide-react";
import { createContext, use, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Menu, MenuContent, MenuGroup, MenuGroupLabel, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import { useCanEdit } from "@/components/workspace";
import { categoryIcon } from "@/lib/accounts";
import type { ActionResult } from "@/lib/action";
import type { TagOption } from "@/lib/tags";
import { bulkDelete, bulkSetCategory, bulkTag } from "@/server/actions";

type Selection = {
  /** The transactions on this page. */
  ids: string[];
  selecting: boolean;
  setSelecting: (selecting: boolean) => void;
  selected: string[];
  toggle: (id: string, on: boolean) => void;
  setAll: (on: boolean) => void;
};

const SelectionContext = createContext<Selection | null>(null);

function useSelection() {
  const selection = use(SelectionContext);
  if (!selection) throw new Error("Wrap the list in <SelectionProvider>");
  return selection;
}

/** Lets a list of transactions be ticked and changed together. */
export function SelectionProvider({ ids, children }: { ids: string[]; children: React.ReactNode }) {
  const [selecting, setSelectingState] = useState(false);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  // Only what is on screen: a filter or a page change never leaves hidden rows selected.
  const selected = ids.filter((id) => picked.has(id));

  const value: Selection = {
    ids,
    selecting,
    setSelecting(next) {
      setSelectingState(next);
      setPicked(new Set());
    },
    selected,
    toggle(id, on) {
      setPicked((current) => {
        const next = new Set(current);
        if (on) next.add(id);
        else next.delete(id);
        return next;
      });
    },
    setAll: (on) => setPicked(new Set(on ? ids : [])),
  };
  return <SelectionContext value={value}>{children}</SelectionContext>;
}

/** A row's tick box; nothing until selecting starts. */
export function SelectBox({ id, label }: { id: string; label: string }) {
  const { selecting, selected, toggle } = useSelection();
  if (!selecting) return null;
  return (
    <Checkbox
      className="ml-3 sm:ml-4"
      checked={selected.includes(id)}
      onCheckedChange={(on) => toggle(id, on)}
      aria-label={`Select ${label}`}
    />
  );
}

export function SelectButton() {
  const canEdit = useCanEdit();
  const { selecting, setSelecting } = useSelection();
  if (!canEdit) return null;
  return (
    <Button variant="outline" className="aria-pressed:bg-accent max-sm:px-2.5" aria-pressed={selecting} onClick={() => setSelecting(!selecting)}>
      <ListChecks className="size-4" aria-hidden="true" /> <span className="max-sm:sr-only">{selecting ? "Done" : "Select"}</span>
    </Button>
  );
}

type Category = { id: string; name: string; icon: string | null };

/** What can be done with the ticked transactions. */
export function SelectionBar({ categories, tags }: { categories: Record<"expense" | "income", Category[]>; tags: TagOption[] }) {
  const { ids, selecting, selected, setAll } = useSelection();
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [deleting, setDeleting] = useState(false);
  if (!selecting) return null;

  const count = selected.length;
  const none = count === 0 || pending;
  const all = count > 0 && count === ids.length;

  async function report(result: ActionResult<{ changed: number; skipped: number }>, done: string) {
    if (!result.ok) {
      toast.error(result.error);
      return false;
    }
    const { changed, skipped } = result.data!;
    toast.success(`${changed} ${changed === 1 ? "transaction" : "transactions"} ${done}${skipped ? `, ${skipped} left as they were` : ""}`);
    return true;
  }
  const run = (action: () => Promise<ActionResult<{ changed: number; skipped: number }>>, done: string) =>
    startTransition(async () => void (await report(await action(), done)));

  return (
    <div role="group" aria-label="Selected transactions" className="flex flex-wrap items-center gap-2 border-b border-border bg-muted/60 px-3 py-2 sm:px-4">
      <label className="mr-auto flex items-center gap-2 text-sm font-medium">
        <Checkbox checked={all} indeterminate={count > 0 && !all} onCheckedChange={(on) => setAll(on)} />
        {count ? `${count} selected` : "Select all"}
      </label>

      <Menu>
        <MenuTrigger render={<Button variant="outline" size="sm" disabled={none} />}>Set category</MenuTrigger>
        <MenuContent align="end" className="max-h-80 overflow-y-auto">
          {(["expense", "income"] as const).map((type) => (
            <MenuGroup key={type}>
              <MenuGroupLabel>{type === "expense" ? "Expense" : "Income"}</MenuGroupLabel>
              {categories[type].map((category) => (
                <MenuItem key={category.id} onClick={() => run(() => bulkSetCategory({ ids: selected, categoryId: category.id }), "moved")}>
                  {categoryIcon(category.icon, type)} {category.name}
                </MenuItem>
              ))}
            </MenuGroup>
          ))}
        </MenuContent>
      </Menu>

      {tags.length > 0 && (
        <Menu>
          <MenuTrigger render={<Button variant="outline" size="sm" disabled={none} />}>
            <Tag className="size-4" aria-hidden="true" /> Tags
          </MenuTrigger>
          <MenuContent align="end" className="max-h-80 overflow-y-auto">
            {[false, true].map((remove) => (
              <MenuGroup key={String(remove)}>
                {remove && <MenuSeparator />}
                <MenuGroupLabel>{remove ? "Remove" : "Add"}</MenuGroupLabel>
                {tags.map((tag) => (
                  <MenuItem key={tag.id} onClick={() => run(() => bulkTag({ ids: selected, tagId: tag.id, remove }), remove ? "untagged" : "tagged")}>
                    {tag.name}
                  </MenuItem>
                ))}
              </MenuGroup>
            ))}
          </MenuContent>
        </Menu>
      )}

      <Button variant="outline" size="sm" disabled={none} onClick={() => setDeleting(true)} className="text-destructive">
        <Trash2 className="size-4" aria-hidden="true" /> Delete
      </Button>
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={`Delete ${count} ${count === 1 ? "transaction" : "transactions"}?`}
        description="A bill or invoice takes its payments with it. You can restore them from the audit log, receipts for up to 30 days."
        confirmLabel="Delete"
        destructive
        onConfirm={async () => report(await bulkDelete({ ids: selected }), "deleted")}
      />
    </div>
  );
}
