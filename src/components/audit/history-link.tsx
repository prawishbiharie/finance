"use client";

import { ClipboardList } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { MenuLinkItem } from "@/components/ui/menu";
import { auditHref, type AuditFilterParams } from "@/lib/audit-filters";

/** "History" in the ⋯ menu of an item: the audit log with only its own changes. */
export function HistoryMenuItem({ filters }: { filters: AuditFilterParams }) {
  return (
    <MenuLinkItem render={<Link href={auditHref(filters)} />}>
      <ClipboardList className="size-4" /> History
    </MenuLinkItem>
  );
}

/** The same for a page whose actions are buttons. */
export function HistoryButton({ filters, name }: { filters: AuditFilterParams; name: string }) {
  return (
    <Button variant="outline" size="icon" aria-label={`History of ${name}`} title="History" render={<Link href={auditHref(filters)} />}>
      <ClipboardList className="size-4" />
    </Button>
  );
}
