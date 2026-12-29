/**
 * The facts about a money account beyond its name and currency: which bank, which card, what
 * loan. Which of them a kind has, how the form labels them and how they are shown. All optional.
 * Safe to import anywhere.
 */
/** A starting list; any other name can be typed, and is offered from then on. */
const banks = [
  "ABN AMRO",
  "Bank of America",
  "Chase",
  "Citibank",
  "De Surinaamsche Bank",
  "Finabank",
  "Godo",
  "Hakrinbank",
  "HSBC",
  "ING",
  "Payoneer",
  "PayPal",
  "Rabobank",
  "Republic Bank",
  "Revolut",
  "Southern Commercial Bank",
  "Surinaamse Postspaarbank",
  "Wise",
];

/** The bank dropdown: the ones on your accounts first, then the rest of the starting list. */
export function bankOptions(accounts: { details?: AccountDetails | null }[]) {
  const own = accounts.flatMap((account) => account.details?.institution ?? []).sort((a, b) => a.localeCompare(b));
  // Each name once, however it is capitalised: your own spelling, being first, wins.
  return [...own, ...banks].filter((name, i, all) => all.findIndex((other) => other.toLowerCase() === name.toLowerCase()) === i);
}

export const cardNetworks = [
  { value: "mastercard", label: "Mastercard" },
  { value: "visa", label: "Visa" },
  { value: "amex", label: "American Express" },
  { value: "other", label: "Other" },
];

export const detailKeys = [
  "institution",
  "accountNumber",
  "holder",
  "interestRate",
  "cardNetwork",
  "last4",
  "expiry",
  "cardFee",
  "creditLimit",
  "lowBalance",
  "statementDay",
  "dueDay",
  "originalAmount",
  "monthlyPayment",
  "endDate",
  "notes",
] as const;

export type DetailKey = (typeof detailKeys)[number];
export type AccountDetails = Partial<Record<DetailKey, string>>;

const byKind: Record<string, DetailKey[]> = {
  bank: ["institution", "accountNumber", "holder", "cardNetwork", "last4", "expiry", "cardFee", "lowBalance", "notes"],
  savings: ["institution", "accountNumber", "holder", "interestRate", "notes"],
  investment: ["institution", "accountNumber", "holder", "notes"],
  card: ["institution", "holder", "cardNetwork", "last4", "expiry", "cardFee", "creditLimit", "statementDay", "dueDay", "notes"],
  prepaid: ["institution", "holder", "cardNetwork", "last4", "expiry", "cardFee", "lowBalance", "notes"],
  loan: ["institution", "accountNumber", "originalAmount", "interestRate", "monthlyPayment", "endDate", "notes"],
  cash: ["lowBalance", "notes"],
};

export const detailsOf = (kind: string): DetailKey[] => byKind[kind] ?? [];

/** On a bank account the card fields describe its debit card, which spends from the account. */
export function detailLabel(key: DetailKey, kind: string): string {
  const debit = kind === "bank" ? "Debit card" : "Card";
  const labels: Record<DetailKey, string> = {
    institution: kind === "loan" ? "Lender" : kind === "card" || kind === "prepaid" ? "Issued by" : "Bank",
    accountNumber: kind === "loan" ? "Loan number" : "Account number",
    holder: kind === "card" || kind === "prepaid" ? "Cardholder" : "Account holder",
    interestRate: "Interest rate (% a year)",
    cardNetwork: kind === "bank" ? "Debit card" : "Network",
    last4: `${debit} last 4 digits`,
    expiry: `${debit} expires (MM/YY)`,
    cardFee: `${debit} fee (%)`,
    creditLimit: "Credit limit",
    lowBalance: "Warn me when below",
    statementDay: "Statement day of the month",
    dueDay: "Payment due day of the month",
    originalAmount: "Amount borrowed",
    monthlyPayment: "Monthly payment",
    endDate: "Paid off by",
    notes: "Notes",
  };
  return labels[key];
}

/** Changes of type that keep the account's history meaningful. */
const swappable = ["bank", "savings", "card", "prepaid"];
export const kindChoices = (kind: string) => (swappable.includes(kind) ? swappable : [kind]);

/** Kinds that one bank often holds in several currencies, so they can be added together. */
export const multiCurrencyKinds = ["bank", "savings", "investment"];

/** The short line under an account's name in lists: its bank and the ending of its number, or of its card's. */
export function detailSummary(details: AccountDetails | null | undefined) {
  const ending = details?.accountNumber?.slice(-4) || details?.last4;
  return [details?.institution, ending && `•• ${ending}`].filter(Boolean).join(" ");
}
