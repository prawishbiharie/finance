/** The dashboard's widgets and how a user has arranged them on its 12-column grid. */

export const GRID_COLUMNS = 12;
/** Pixel height of one grid row, and the space between widgets. */
export const ROW_HEIGHT = 40;
export const GRID_GAP = 16;

export const periods = {
  "7d": "Next 7 days",
  "14d": "Next 14 days",
  "30d": "Next 30 days",
  "60d": "Next 60 days",
  "90d": "Next 90 days",
  latest: "Latest",
  thisMonth: "This month",
  lastMonth: "Last month",
  "3m": "Last 3 months",
  "6m": "Last 6 months",
  "12m": "Last 12 months",
  ytd: "This year",
} as const;
export type Period = keyof typeof periods;

export const metrics = {
  netWorth: "Net worth",
  cash: "Cash available",
  income: "Income",
  spending: "Spending",
  left: "Income minus spending",
} as const;
export type Metric = keyof typeof metrics;

/** Metrics that are a balance today, so a period means nothing to them. */
export const balanceMetrics: Metric[] = ["netWorth", "cash"];

type WidgetType = {
  title: string;
  description: string;
  w: number;
  h: number;
  minW: number;
  minH: number;
  /** Periods it can show, its default first. */
  periods?: Period[];
  /** Can be narrowed to some accounts. */
  accounts?: boolean;
  /** Can estimate everyday spending on top of what is scheduled. */
  everyday?: boolean;
};

const flowPeriods: Period[] = ["thisMonth", "lastMonth", "3m", "6m", "12m", "ytd"];
const trendPeriods: Period[] = ["6m", "3m", "12m", "ytd"];

export const widgetTypes = {
  forecast: { title: "Forecast", description: "Where your cash is heading", w: 12, h: 9, minW: 4, minH: 7, periods: ["30d", "60d", "90d"], accounts: true, everyday: true },
  safeToSpend: { title: "Safe to spend", description: "What is free before your next income", w: 4, h: 8, minW: 3, minH: 6, accounts: true },
  attention: { title: "Needs attention", description: "What to do now", w: 8, h: 8, minW: 4, minH: 4 },
  review: { title: "Month in review", description: "How a month went, and what changed", w: 6, h: 10, minW: 3, minH: 7, periods: ["lastMonth", "thisMonth"] },
  subscriptions: { title: "Subscriptions and bills", description: "Regular costs per month and year", w: 6, h: 9, minW: 3, minH: 5 },
  currencies: { title: "Currencies", description: "What you hold in each, rates and a converter", w: 6, h: 10, minW: 3, minH: 5 },
  figure: { title: "Single figure", description: "One number you choose", w: 3, h: 4, minW: 2, minH: 4, periods: flowPeriods, accounts: true },
  accounts: { title: "Accounts", description: "Balances and their total", w: 6, h: 8, minW: 3, minH: 4, accounts: true },
  netWorthTrend: { title: "Net worth over time", description: "How it has grown or shrunk", w: 6, h: 7, minW: 4, minH: 6, periods: trendPeriods, accounts: true },
  spending: { title: "Spending this month", description: "Day by day, against last month", w: 6, h: 8, minW: 4, minH: 7, accounts: true },
  cashFlow: { title: "Cash flow", description: "Income and spending per month", w: 6, h: 8, minW: 4, minH: 7, periods: trendPeriods, accounts: true },
  categories: { title: "Spending by category", description: "Where the money went", w: 6, h: 8, minW: 3, minH: 5, periods: flowPeriods, accounts: true },
  budget: { title: "Budget", description: "What is left to spend", w: 6, h: 9, minW: 3, minH: 5, periods: ["thisMonth", "lastMonth"] },
  transactions: { title: "Transactions", description: "Your latest entries", w: 6, h: 10, minW: 4, minH: 5, periods: ["latest", "thisMonth", "lastMonth", "3m"], accounts: true },
  upcoming: { title: "Coming up", description: "Bills and income coming up", w: 6, h: 9, minW: 4, minH: 5, periods: ["14d", "7d", "30d"] },
  goals: { title: "Goals", description: "Progress towards your targets", w: 6, h: 7, minW: 3, minH: 4 },
  gettingStarted: { title: "Getting started", description: "Your first steps", w: 6, h: 9, minW: 4, minH: 6 },
} satisfies Record<string, WidgetType>;

export type WidgetTypeId = keyof typeof widgetTypes;
export const widgetType = (type: WidgetTypeId): WidgetType => widgetTypes[type];

export type WidgetSettings = { period?: Period; accounts?: string[]; metric?: Metric; everyday?: boolean };
export type WidgetItem = { id: string; type: WidgetTypeId; x: number; y: number; w: number; h: number; settings: WidgetSettings };
/** `items` are in the order they stack on a phone; their place on the grid is separate. */
export type DashboardLayout = { items: WidgetItem[] };

export const MAX_WIDGETS = 40;

function item(type: WidgetTypeId, x: number, y: number, id: string = type, size: { w?: number; h?: number } = {}): WidgetItem {
  const { w, h } = { ...widgetTypes[type], ...size };
  return { id, type, x, y, w, h, settings: {} };
}

const half = (type: WidgetTypeId, x: 0 | 6, y: number, h: number) => item(type, x, y, type, { w: 6, h });

/**
 * A row per question: what can I spend, what needs doing, what do I have, where did it go.
 * The getting-started list comes last: empty books show it on its own (see the page).
 */
export const defaultLayout: DashboardLayout = {
  items: [
    item("safeToSpend", 0, 0, "safeToSpend", { w: 5, h: 8 }),
    item("forecast", 5, 0, "forecast", { w: 7, h: 8 }),
    half("attention", 0, 8, 8),
    half("upcoming", 6, 8, 8),
    half("accounts", 0, 16, 9),
    half("transactions", 6, 16, 9),
    half("budget", 0, 25, 9),
    half("categories", 6, 25, 9),
    item("gettingStarted", 0, 34, "gettingStarted", { w: 12 }),
  ],
};

/** The period a widget shows: its own choice, or the type's default. */
export function periodOf({ type, settings }: Pick<WidgetItem, "type" | "settings">): Period | undefined {
  const allowed = widgetType(type).periods;
  return allowed && (settings.period && allowed.includes(settings.period) ? settings.period : allowed[0]);
}

const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
type Box = { x: number; y: number; w: number; h: number };

/** Top to bottom, then left to right. */
export function inReadingOrder<T extends Box>(items: T[]): T[] {
  return [...items].sort((a, b) => a.y - b.y || a.x - b.x);
}

/** Moves every widget up as far as it goes, as the grid does while editing. Keeps the list's order. */
export function compact<T extends Box>(items: T[]): T[] {
  const placed = new Map<T, T>();
  for (const next of inReadingOrder(items)) {
    let y = 0;
    for (const other of placed.values()) if (next.x < other.x + other.w && other.x < next.x + next.w) y = Math.max(y, other.y + other.h);
    placed.set(next, { ...next, y });
  }
  return items.map((item) => placed.get(item)!);
}

/** Where a new widget of this size fits first, reading the grid from the top. */
export function freeSpot(items: Box[], w: number, h: number): { x: number; y: number } {
  for (let y = 0; ; y++) {
    for (let x = 0; x + w <= GRID_COLUMNS; x++) {
      if (!items.some((other) => overlaps({ x, y, w, h }, other))) return { x, y };
    }
  }
}

/** The list after moving one item a step earlier or later (the order on a phone). */
export function moveInList<T extends { id: string }>(items: T[], id: string, by: -1 | 1): T[] {
  const from = items.findIndex((i) => i.id === id);
  const to = from + by;
  if (from < 0 || to < 0 || to >= items.length) return items;
  const next = [...items];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

const whole = (value: unknown, min: number, max: number, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : fallback;

function toSettings(type: WidgetTypeId, stored: unknown): WidgetSettings {
  const value = (stored ?? {}) as Record<string, unknown>;
  const spec = widgetType(type);
  const settings: WidgetSettings = {};
  if (spec.periods?.includes(value.period as Period)) settings.period = value.period as Period;
  if (spec.accounts && Array.isArray(value.accounts)) {
    const ids = value.accounts.filter((id): id is string => typeof id === "string" && id.length <= 64).slice(0, 50);
    if (ids.length > 0) settings.accounts = [...new Set(ids)];
  }
  if (spec.everyday && value.everyday === false) settings.everyday = false;
  if (type === "figure" && typeof value.metric === "string" && Object.hasOwn(metrics, value.metric)) settings.metric = value.metric as Metric;
  return settings;
}

/** The first dashboard was two columns of fixed widgets; keep what and where that user had. */
function fromColumns(left: unknown[], right: unknown[], hidden: unknown[]): DashboardLayout {
  const renamed: Record<string, WidgetTypeId> = { netWorth: "accounts" };
  const items: WidgetItem[] = [];
  const seen = new Set<string>();
  for (const [x, list] of [[0, left], [6, right]] as const) {
    let y = 0;
    for (const old of list) {
      if (typeof old !== "string" || hidden.includes(old)) continue;
      const type = renamed[old] ?? old;
      // The four summary tiles are single figures now, and were hidden unless switched on.
      if (old === "summary") {
        (["netWorth", "income", "cash", "left"] as const).forEach((metric, i) => {
          items.push({ ...item("figure", x + (i % 2) * 3, y + Math.floor(i / 2) * 4, `figure-${metric}`), settings: { metric } });
        });
        y += 8;
        continue;
      }
      if (!Object.hasOwn(widgetTypes, type) || seen.has(type)) continue;
      seen.add(type);
      const next = item(type as WidgetTypeId, x, y);
      items.push(next);
      y += next.h;
    }
  }
  return { items: inReadingOrder(items) };
}

/** A stored layout, made safe: unknown widgets are dropped and sizes kept within the grid. */
export function toLayout(stored: unknown): DashboardLayout {
  const value = (stored ?? {}) as Record<string, unknown>;
  if (Array.isArray(value.left) && Array.isArray(value.right)) {
    return fromColumns(value.left, value.right, Array.isArray(value.hidden) ? value.hidden : []);
  }
  if (!Array.isArray(value.items)) return defaultLayout;
  const ids = new Set<string>();
  const items: WidgetItem[] = [];
  for (const raw of value.items.slice(0, MAX_WIDGETS) as Record<string, unknown>[]) {
    const { id, type } = raw ?? {};
    if (typeof id !== "string" || !id || id.length > 64 || ids.has(id)) continue;
    if (typeof type !== "string" || !Object.hasOwn(widgetTypes, type)) continue;
    const spec = widgetType(type as WidgetTypeId);
    ids.add(id);
    const w = whole(raw.w, spec.minW, GRID_COLUMNS, spec.w);
    items.push({
      id,
      type: type as WidgetTypeId,
      w,
      h: whole(raw.h, spec.minH, 40, spec.h),
      x: whole(raw.x, 0, GRID_COLUMNS - w, 0),
      y: whole(raw.y, 0, 2000, 0),
      settings: toSettings(type as WidgetTypeId, raw.settings),
    });
  }
  return { items };
}
