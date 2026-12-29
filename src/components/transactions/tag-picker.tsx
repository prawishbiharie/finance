"use client";

import { Plus, Settings2, Tag, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { AddTagDialog } from "@/components/settings/tag-dialog";
import { TagChip } from "@/components/tag-chip";
import { Button } from "@/components/ui/button";
import { Menu, MenuCheckboxItem, MenuContent, MenuItem, MenuLinkItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { tagDot, type TagOption } from "@/lib/tags";
import { cn } from "@/lib/utils";

/**
 * Tags of a transaction: the chosen ones as chips (each removable), and a menu to tick more.
 * A tag made with "Add tag" is ticked straight away; the page refreshes its options by itself.
 */
export function TagPicker({
  tags,
  value,
  onChange,
  id,
}: {
  tags: TagOption[];
  value: string[];
  onChange: (ids: string[]) => void;
  id?: string;
}) {
  const [creating, setCreating] = useState(false);
  const selected = value.map((tagId) => tags.find((tag) => tag.id === tagId)).filter((tag) => tag !== undefined);
  const toggle = (tagId: string, on: boolean) =>
    onChange(on ? [...value.filter((v) => v !== tagId), tagId] : value.filter((v) => v !== tagId));

  return (
    <div className="flex flex-col gap-2">
      <span id={id} className="text-sm font-medium">
        Tags (optional)
      </span>
      <div role="group" aria-labelledby={id} className="flex flex-wrap items-center gap-1.5">
        {selected.map((tag) => (
          <TagChip key={tag.id} name={tag.name} color={tag.color} className="py-1 pr-1">
            <button
              type="button"
              aria-label={`Remove tag ${tag.name}`}
              onClick={() => toggle(tag.id, false)}
              className="relative flex size-4 items-center justify-center rounded-full text-muted-foreground outline-none after:absolute after:-inset-1.5 hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="size-3" />
            </button>
          </TagChip>
        ))}
        <Menu>
          <MenuTrigger
            render={
              <Button type="button" variant="outline" size="sm" className={cn("h-7 rounded-full", selected.length > 0 && "px-2")} />
            }
          >
            {selected.length > 0 ? <Plus className="size-3.5" /> : <Tag className="size-3.5" />}
            {selected.length > 0 ? <span className="sr-only">Add tags</span> : "Add tags"}
          </MenuTrigger>
          <MenuContent align="start" className="max-h-72 min-w-52 overflow-y-auto">
            {tags.length === 0 && <p className="px-2 py-1.5 text-sm text-muted-foreground">No tags yet</p>}
            {tags.map((tag) => (
              <MenuCheckboxItem
                key={tag.id}
                checked={value.includes(tag.id)}
                onCheckedChange={(checked) => toggle(tag.id, checked)}
              >
                <span className={cn("size-2 shrink-0 rounded-full", tagDot(tag.color))} aria-hidden="true" />
                <span className="truncate">{tag.name}</span>
              </MenuCheckboxItem>
            ))}
            <MenuSeparator />
            <MenuItem onClick={() => setCreating(true)}>
              <Plus className="size-4" /> Add tag
            </MenuItem>
            <MenuLinkItem render={<Link href="/tags" />}>
              <Settings2 className="size-4" /> Manage tags
            </MenuLinkItem>
          </MenuContent>
        </Menu>
      </div>
      <AddTagDialog
        open={creating}
        onOpenChange={setCreating}
        onCreated={(tag) => onChange([...value, tag.id])}
      />
    </div>
  );
}
