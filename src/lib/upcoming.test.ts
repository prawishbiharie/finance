import { describe, expect, it } from "vitest";

import { daysBetween } from "@/lib/dates";
import { occurrences } from "@/lib/recurring";
import { parseUpcomingPeriod, upcomingPageHref, upcomingSections, upcomingUntil } from "@/lib/upcoming";

describe("how far ahead Upcoming looks", () => {
  it("runs to the end of the month, or 3 or 12 months from today", () => {
    expect(upcomingUntil("thisMonth", "2026-12-28")).toBe("2026-12-31");
    expect(upcomingUntil("nextMonth", "2026-12-28")).toBe("2027-01-31");
    expect(upcomingUntil("nextMonth", "2027-01-31")).toBe("2027-02-28");
    expect(upcomingUntil("3m", "2026-12-28")).toBe("2027-03-27");
    expect(upcomingUntil("12m", "2026-12-28")).toBe("2027-12-27");
  });

  it("has a yearly cost once and a monthly one 12 times in 12 months, also when due today", () => {
    for (const today of ["2026-12-28", "2027-01-01", "2027-06-15"]) {
      const until = upcomingUntil("12m", today);
      const schedule = { nextDate: today, anchorDay: Number(today.slice(8)), endDate: null };
      expect(occurrences({ ...schedule, frequency: "yearly" }, until, 520)).toHaveLength(1);
      expect(occurrences({ ...schedule, frequency: "monthly" }, until, 520)).toHaveLength(12);
    }
  });

  it("keeps to the usual period for anything else in the address", () => {
    for (const value of [undefined, "", "2y", "toString", ["3m", "12m"]]) expect(parseUpcomingPeriod(value)).toBe("nextMonth");
    expect(parseUpcomingPeriod("12m")).toBe("12m");
    expect(upcomingPageHref({ period: "nextMonth" })).toBe("/upcoming");
    expect(upcomingPageHref({ view: "bills", status: "paid", period: "3m" })).toBe("/upcoming?view=bills&status=paid&period=3m");
  });
});

describe("the sections of Upcoming", () => {
  const titles = (today: string, until: string, dates: (string | null)[]) =>
    upcomingSections(dates.map((date) => ({ date, dueIn: date && daysBetween(today, date) }) as { date: string | null; dueIn: number | null }), today, until).map(
      (section) => [section.title, section.items.length],
    );

  it("go by month after the next 7 days, with every item in one", () => {
    expect(
      titles("2026-12-10", "2027-12-09", ["2026-12-01", "2026-12-10", "2026-12-17", "2026-12-18", "2026-12-31", "2027-01-01", "2027-02-01", "2027-02-28", "2027-12-09", null]),
    ).toEqual([["Overdue", 1], ["Next 7 days", 2], ["Later this month", 2], ["Next month", 1], ["February 2027", 2], ["December 2027", 1], ["No due date", 1]]);
  });

  it("don't promise 7 days when the month ends sooner", () => {
    expect(titles("2026-12-28", "2026-12-31", ["2026-12-28", "2026-12-31"])).toEqual([["This month", 2]]);
    expect(titles("2026-12-28", "2027-01-31", ["2026-12-28", "2027-01-04", "2027-01-05"])).toEqual([["Next 7 days", 2], ["Next month", 1]]);
  });
});
