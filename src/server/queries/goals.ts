import "server-only";

import { and, asc, eq, sql } from "drizzle-orm";

import { db } from "@/db";
import { financeGoal } from "@/db/schema/ledger";
import { displayName } from "@/lib/accounts";
import { addMonths, type IsoDate } from "@/lib/dates";
import { goalPace, paceMonths } from "@/lib/goals";
import { smallestCoin, toUnits } from "@/lib/money";

import { firstEntryDate, listAccounts } from "./accounts";
import { accountMovements } from "./ledger";

export type GoalWithProgress = Awaited<ReturnType<typeof listGoals>>[number];

/** Goals with their progress: the linked account's balance, or the saved amount. */
export async function listGoals(workspaceId: string, day: IsoDate, { id }: { id?: string } = {}) {
  const [goals, accounts] = await Promise.all([
    db
      .select()
      .from(financeGoal)
      .where(and(eq(financeGoal.workspaceId, workspaceId), id ? eq(financeGoal.id, id) : undefined))
      .orderBy(sql`${financeGoal.targetDate} asc nulls last`, asc(financeGoal.name)),
    listAccounts(workspaceId, { includeArchived: true }),
  ]);
  return goals.map((goal) => {
    const account = goal.accountId ? accounts.find((a) => a.id === goal.accountId) : undefined;
    const saved = account ? (account.balances.get(goal.currency) ?? 0n) : toUnits(goal.savedAmount);
    const target = toUnits(goal.targetAmount);
    const left = target > saved ? target - saved : 0n;
    const monthsLeft = goal.targetDate ? Math.max(0, monthsUntil(day, goal.targetDate)) : null;
    return {
      ...goal,
      accountName: account ? displayName(account, accounts) : null,
      saved,
      target,
      left,
      reached: left === 0n,
      /** Needed per month to reach the target by its date (null without a date or once reached). */
      perMonth: left > 0n && monthsLeft !== null ? shareUp(left, BigInt(Math.max(1, monthsLeft)), goal.currency) : null,
      monthsLeft,
    };
  });
}

/**
 * How fast the account a goal follows has grown, and when the goal is reached at that pace. Its
 * starting balance is not growth. `months` is what it goes by; at 0 it is too early to say.
 */
export async function accountPace(workspaceId: string, { accountId, left }: { accountId: string; left: bigint }, today: IsoDate) {
  const months = paceMonths(await firstEntryDate(workspaceId, accountId), today);
  if (months === 0) return { months, pace: null };
  const moved = await accountMovements(workspaceId, accountId, { after: addMonths(today, -months), until: today });
  return { months, pace: goalPace({ grown: moved.in - moved.out, months, left, today }) };
}

/** Whole months left until `to`, counting the current month when `to` is later this month. */
function monthsUntil(from: IsoDate, to: IsoDate) {
  if (to < from) return 0;
  const [fy, fm] = from.split("-").map(Number);
  const [ty, tm] = to.split("-").map(Number);
  return Math.max(1, (ty - fy) * 12 + (tm - fm));
}

/** `left` over `months`, rounded up to a whole coin: saving that much each month gets there. */
function shareUp(left: bigint, months: bigint, currency: string) {
  const coin = smallestCoin(currency);
  return ((left + months * coin - 1n) / (months * coin)) * coin;
}
