import {
  ArrowLeftRight,
  Bell,
  CalendarClock,
  CalendarSync,
  ChartColumn,
  ChartPie,
  ClipboardList,
  Coins,
  Database,
  FolderTree,
  House,
  Landmark,
  LayoutDashboard,
  Palette,
  Settings,
  ShieldCheck,
  Store,
  Tag,
  Target,
  UserPlus,
  UserRound,
  Users,
  Wallet,
  Workflow,
  type LucideIcon,
} from "lucide-react";

/**
 * Navigation. The sidebar, mobile menu, command palette and settings menu all read from
 * here, so a new page is one entry.
 */
export type NavItem = {
  href: string;
  label: string;
  description?: string;
  icon: LucideIcon;
};

/** Main sidebar sections. A group without a label has no heading; a foldable one can be closed. */
export const appGroups: { label?: string; foldable?: boolean; items: NavItem[] }[] = [
  {
    items: [
      { href: "/dashboard", label: "Dashboard", description: "Today at a glance", icon: LayoutDashboard },
      { href: "/notifications", label: "Notifications", description: "What needs you, and what is coming", icon: Bell },
    ],
  },
  {
    label: "Money",
    items: [
      { href: "/accounts", label: "Accounts", description: "Balances of your money accounts", icon: Landmark },
      { href: "/transactions", label: "Transactions", description: "Everything in and out", icon: ArrowLeftRight },
      { href: "/upcoming", label: "Upcoming", description: "What is due to be paid or received", icon: CalendarClock },
      { href: "/recurring", label: "Recurring", description: "Bills, subscriptions and income that repeat", icon: CalendarSync },
      { href: "/exchange-rates", label: "Exchange rates", description: "Rates used for totals", icon: Coins },
    ],
  },
  {
    label: "Planning",
    items: [
      { href: "/budget", label: "Budget", description: "A plan per category for each month", icon: Wallet },
      { href: "/goals", label: "Goals", description: "What you are saving towards", icon: Target },
    ],
  },
  {
    label: "Insights",
    items: [
      { href: "/cash-flow", label: "Cash flow", description: "Income against spending, month by month", icon: ChartColumn },
      { href: "/reports", label: "Reports", description: "Spending and income by category or payee", icon: ChartPie },
      { href: "/audit-log", label: "Audit log", description: "Who changed what, and when", icon: ClipboardList },
    ],
  },
  {
    label: "Organise",
    foldable: true,
    items: [
      { href: "/categories", label: "Categories", description: "Income and expense categories", icon: FolderTree },
      { href: "/payees", label: "Payees", description: "Who you pay and get paid by", icon: Store },
      { href: "/tags", label: "Tags", description: "Labels across categories", icon: Tag },
      { href: "/rules", label: "Rules", description: "Fill in categories and tags by payee", icon: Workflow },
    ],
  },
];

/** Every main page in menu order. */
export const appNav: NavItem[] = appGroups.flatMap((group) => group.items);

/** The settings entry at the bottom of the sidebar. */
export const settingsLink: NavItem = { href: "/settings", label: "Settings", icon: Settings };

/** Settings sections (the settings page's own menu): what is yours alone, then what the workspace shares. */
export const settingsGroups: { label: string; items: NavItem[] }[] = [
  {
    label: "Account",
    items: [
      { href: "/settings", label: "Profile", description: "Your name and picture", icon: UserRound },
      { href: "/settings/display", label: "Display", description: "Theme and sidebar", icon: Palette },
      { href: "/settings/notifications", label: "Notifications", description: "What you are notified about", icon: Bell },
      { href: "/settings/security", label: "Security", description: "Password, two-factor and passkeys", icon: ShieldCheck },
    ],
  },
  {
    label: "Workspace",
    items: [
      { href: "/settings/general", label: "General", description: "Workspace name, time zone and base currency", icon: House },
      { href: "/settings/sharing", label: "Members", description: "Who can open this workspace", icon: Users },
      { href: "/settings/data", label: "Data", description: "Back up, restore, import and export", icon: Database },
    ],
  },
];

/** Only for whoever runs the app (`isAppOwner`): what applies to the whole installation. */
export const appSettingsGroup: (typeof settingsGroups)[number] = {
  label: "App",
  items: [{ href: "/settings/sign-up", label: "Sign-up", description: "Who can create an account", icon: UserPlus }],
};

/** Every settings section that everyone has, in menu order. */
export const settingsNav: NavItem[] = settingsGroups.flatMap((group) => group.items);
