"use client";

import { Download, Ellipsis, Upload } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Menu, MenuContent, MenuLinkItem, MenuTrigger } from "@/components/ui/menu";
import { EditOnly } from "@/components/workspace";

/** Moving transactions in and out, by name: two arrow icons side by side looked alike. */
export function TransactionDataMenu({ exportHref }: { exportHref: string }) {
  const excelHref = `${exportHref}${exportHref.includes("?") ? "&" : "?"}format=xlsx`;
  return (
    <Menu>
      <MenuTrigger
        render={<Button variant="outline" size="icon" aria-label="Import and export" title="Import and export" />}
      >
        <Ellipsis className="size-4" />
      </MenuTrigger>
      <MenuContent align="end">
        <EditOnly>
          <MenuLinkItem closeOnClick render={<Link href="/transactions/import" />}>
            <Upload className="size-4" /> Import a bank file
          </MenuLinkItem>
        </EditOnly>
        <MenuLinkItem closeOnClick render={<a href={exportHref} download />}>
          <Download className="size-4" /> Download as CSV
        </MenuLinkItem>
        <MenuLinkItem closeOnClick render={<a href={excelHref} download />}>
          <Download className="size-4" /> Download as Excel
        </MenuLinkItem>
      </MenuContent>
    </Menu>
  );
}
