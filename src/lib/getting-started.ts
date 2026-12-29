/** The cookie that remembers the dashboard's getting-started list was dismissed. */
export const GETTING_STARTED_COOKIE = "finance-setup-dismissed";

/** The workspaces the cookie names. From before there were several it just says "1", for all of them. */
const dismissed = (cookie: string | undefined) => (cookie ? cookie.split(".") : []);
export const isDismissed = (cookie: string | undefined, workspaceId: string) => dismissed(cookie).some((id) => id === "1" || id === workspaceId);
/** The cookie's new value. Keeps the last few, so it never grows too long to send. */
export const withDismissed = (cookie: string | undefined, workspaceId: string, hidden: boolean) =>
  [...dismissed(cookie).filter((id) => id !== "1" && id !== workspaceId), ...(hidden ? [workspaceId] : [])].slice(-20).join(".");

export type SetupStepKey = "account" | "transaction" | "budget" | "recurring" | "goal" | "receipt";

/**
 * The first steps, in the order they make sense; each is done once the data exists. A step goes
 * to a page (`href`) or opens the add-transaction dialog (`addTransaction`).
 */
export const setupSteps: ({ key: SetupStepKey; icon: string; title: string; description: string; action: string } & (
  | { href: string }
  | { addTransaction: true }
))[] = [
  {
    key: "account",
    icon: "🏦",
    title: "Add your accounts",
    description: "Bank accounts, cards, savings and loans, with today’s balance.",
    href: "/accounts",
    action: "Add an account",
  },
  {
    key: "transaction",
    icon: "🧾",
    title: "Record a transaction",
    description: "Something you bought or a payment that came in.",
    addTransaction: true,
    action: "Add a transaction",
  },
  {
    key: "budget",
    icon: "🗺️",
    title: "Set a budget",
    description: "Plan what you want to spend per category this month.",
    href: "/budget",
    action: "Open budget",
  },
  {
    key: "recurring",
    icon: "🔁",
    title: "Add a recurring bill or income",
    description: "Rent, subscriptions or your salary, so you see what is coming.",
    href: "/recurring?new=1",
    action: "Add recurring",
  },
  {
    key: "goal",
    icon: "🎯",
    title: "Create a savings goal",
    description: "A holiday, a buffer or a big purchase, and how you are doing.",
    href: "/goals?new=1",
    action: "Add a goal",
  },
  {
    key: "receipt",
    icon: "📎",
    title: "Attach a receipt",
    description: "Add a photo or PDF to a transaction so you can find it later.",
    href: "/transactions",
    action: "Open transactions",
  },
];
