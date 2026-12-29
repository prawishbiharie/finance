/** The kinds of notification, as settings switch them on and off. */
export const noticeKinds = {
  due: { label: "Bills and payments", description: "Bills, invoices and recurring items that are due or overdue." },
  low: { label: "Running short", description: "An account about to go below zero, or below the level you set on it." },
  limit: { label: "Card limits", description: "A credit card that has used 80% or more of its limit." },
  price: { label: "Price changes", description: "A recurring payment that cost more or less than usual." },
  budget: { label: "Budgets", description: "A category over its budget, or nearly through it with much of the month left." },
  goal: { label: "Goals behind", description: "A goal that will miss its date at the rate you are saving." },
  double: { label: "Possible double entries", description: "The same amount, payee and date recorded twice." },
  check: { label: "Balances to check", description: "An account not compared with a statement for a while." },
  rate: { label: "Old exchange rates", description: "A rate your totals use that is out of date." },
  stale: { label: "Nothing recorded lately", description: "A week without new transactions, so the other warnings may be behind." },
} as const;

export type NoticeKind = keyof typeof noticeKinds;
export const noticeKindKeys = Object.keys(noticeKinds) as [NoticeKind, ...NoticeKind[]];

/** What someone is told about until they choose for themselves. */
export const defaultNoticeSettings: { noticeDays: number; noticeIncome: boolean; noticeOff: string[] } = { noticeDays: 7, noticeIncome: true, noticeOff: [] };

export const noticeGroups = { now: "Act now", watch: "Keep an eye on", soon: "Coming up" } as const;
export type NoticeGroup = keyof typeof noticeGroups;
export const noticeGroupKeys = Object.keys(noticeGroups) as NoticeGroup[];
