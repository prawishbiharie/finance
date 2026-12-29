import { Banknote, CreditCard, FileClock, HandCoins, Landmark, PiggyBank, Receipt, Scale, TrendingUp, Wallet, WalletCards } from "lucide-react";

import type { AccountKind } from "@/db/schema";
import { categoryIcon } from "@/lib/accounts";
import { cn } from "@/lib/utils";

/** Each kind has its own icon. They are all neutral: colour is kept for what needs attention. */
const icons = {
  bank: Landmark,
  cash: Banknote,
  savings: PiggyBank,
  investment: TrendingUp,
  card: CreditCard,
  prepaid: WalletCards,
  loan: HandCoins,
  receivable: Receipt,
  payable: FileClock,
  equity: Scale,
} as const;

export function AccountIcon({ kind, icon, className }: { kind: AccountKind; icon?: string | null; className?: string }) {
  const shape = "flex size-9 shrink-0 items-center justify-center rounded-full";
  if (kind === "income" || kind === "expense") {
    return (
      <span aria-hidden="true" className={cn(shape, "bg-muted text-base", className)}>
        {categoryIcon(icon, kind)}
      </span>
    );
  }
  const Icon = icons[kind] ?? Wallet;
  return (
    <span aria-hidden="true" className={cn(shape, "bg-muted text-muted-foreground", className)}>
      <Icon className="size-4" />
    </span>
  );
}
