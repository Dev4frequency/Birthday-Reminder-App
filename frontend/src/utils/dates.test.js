import { test, expect, describe, vi, afterEach } from "vitest";

import {
  startOfToday,
  nextBirthday,
  daysUntilBirthday,
  isBirthdayToday,
  isWithinDays,
  formatBirthday,
  currentAge,
  birthdayMonth,
} from "./dates.js";

// Every test that depends on "today" pins the clock. Without this the suite
// would pass in December and fail in January, which is the exact class of bug
// this module exists to prevent.
const atDate = (iso) => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(iso));
};

afterEach(() => {
  vi.useRealTimers();
});

// ---------------------------------------------------------------------------
// Rule 1: a birthdate is a calendar date, not a moment.
//
// It is stored as UTC midnight, so its month and day must be read with the UTC
// getters. Local getters shift the date a day earlier for anyone west of UTC,
// which displayed a 1 May birthday as 30 April.
// ---------------------------------------------------------------------------
describe("a stored date keeps the calendar day it was saved as", () => {
  test("the month comes back as stored", () => {
    expect(birthdayMonth("1990-05-01T00:00:00.000Z")).toBe(4); // May
  });

  test("formatting does not shift the day backwards", () => {
    expect(formatBirthday("1990-05-01T00:00:00.000Z")).toBe("May 1");
  });

  test("formatting handles the first day of January", () => {
    expect(formatBirthday("1990-01-01T00:00:00.000Z")).toBe("January 1");
  });

  test("an unusable date formats as empty rather than Invalid Date", () => {
    expect(formatBirthday("not a date")).toBe("");
    expect(formatBirthday(null)).toBe("");
    expect(formatBirthday(undefined)).toBe("");
  });

  test("format options can be extended without losing the UTC pin", () => {
    expect(formatBirthday("1990-05-01T00:00:00.000Z", { year: "numeric" })).toBe(
      "May 1, 1990"
    );
  });
});

// ---------------------------------------------------------------------------
// Rule 2: "today" is local midnight.
//
// Comparing a midnight-normalised birthday against `new Date()` — which
// carries the current clock time — made today's birthday look like it had
// already passed. It was pushed a year ahead and vanished from the upcoming
// list while still being counted elsewhere.
// ---------------------------------------------------------------------------
describe("today's birthday counts as today", () => {
  test("at one minute past midnight", () => {
    atDate("2027-05-01T00:01:00");
    expect(daysUntilBirthday("1990-05-01T00:00:00.000Z")).toBe(0);
    expect(isBirthdayToday("1990-05-01T00:00:00.000Z")).toBe(true);
  });

  test("at eleven at night, the same day", () => {
    atDate("2027-05-01T23:00:00");
    expect(daysUntilBirthday("1990-05-01T00:00:00.000Z")).toBe(0);
    expect(isBirthdayToday("1990-05-01T00:00:00.000Z")).toBe(true);
  });

  test("startOfToday strips the clock time", () => {
    atDate("2027-05-01T17:42:13.456");
    const t = startOfToday();
    expect([t.getHours(), t.getMinutes(), t.getSeconds(), t.getMilliseconds()]).toEqual([0, 0, 0, 0]);
    expect(t.getDate()).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// The year boundary. A birthday on 1 January, seen from late December, must be
// days away — not 364. The same bug on the server lost reminders every
// January.
// ---------------------------------------------------------------------------
describe("the year boundary", () => {
  test("1 January seen from 31 December is one day away", () => {
    atDate("2026-12-31T10:00:00");
    expect(daysUntilBirthday("1990-01-01T00:00:00.000Z")).toBe(1);
  });

  test("1 January seen from 25 December is seven days away", () => {
    atDate("2026-12-25T10:00:00");
    expect(daysUntilBirthday("1990-01-01T00:00:00.000Z")).toBe(7);
  });

  test("a January birthday is inside a 30-day window from December", () => {
    atDate("2026-12-20T10:00:00");
    expect(isWithinDays("1990-01-05T00:00:00.000Z", 30)).toBe(true);
  });

  test("31 December seen from 1 January is almost a year away, not negative", () => {
    atDate("2027-01-01T10:00:00");
    const days = daysUntilBirthday("1990-12-31T00:00:00.000Z");
    expect(days).toBeGreaterThan(360);
    expect(days).toBeLessThan(366);
  });

  test("nextBirthday rolls into the following year when the date has passed", () => {
    atDate("2027-06-01T10:00:00");
    expect(nextBirthday("1990-03-10T00:00:00.000Z").getFullYear()).toBe(2028);
  });

  test("nextBirthday stays in this year when the date is still ahead", () => {
    atDate("2027-06-01T10:00:00");
    expect(nextBirthday("1990-09-10T00:00:00.000Z").getFullYear()).toBe(2027);
  });
});

// ---------------------------------------------------------------------------
// 29 February. In a common year JavaScript rolls the overflow to 1 March,
// which is the usual convention — but it must still fire exactly once.
// ---------------------------------------------------------------------------
describe("29 February", () => {
  test("in a leap year it stays on the 29th", () => {
    atDate("2028-01-01T10:00:00"); // 2028 is a leap year
    const next = nextBirthday("1992-02-29T00:00:00.000Z");
    expect(next.getMonth()).toBe(1); // February
    expect(next.getDate()).toBe(29);
  });

  test("in a common year it resolves to 1 March", () => {
    atDate("2027-01-01T10:00:00"); // 2027 is not a leap year
    const next = nextBirthday("1992-02-29T00:00:00.000Z");
    expect(next.getMonth()).toBe(2); // March
    expect(next.getDate()).toBe(1);
  });

  test("it is reported as today on 29 February itself", () => {
    atDate("2028-02-29T09:00:00");
    expect(isBirthdayToday("1992-02-29T00:00:00.000Z")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// isWithinDays is what the Dashboard's "upcoming" window is built on.
// ---------------------------------------------------------------------------
describe("the upcoming window", () => {
  test("today is inside the window", () => {
    atDate("2027-05-01T10:00:00");
    expect(isWithinDays("1990-05-01T00:00:00.000Z", 30)).toBe(true);
  });

  test("the last day of the window is inside it", () => {
    atDate("2027-05-01T10:00:00");
    expect(daysUntilBirthday("1990-05-31T00:00:00.000Z")).toBe(30);
    expect(isWithinDays("1990-05-31T00:00:00.000Z", 30)).toBe(true);
  });

  test("one day past the window is outside it", () => {
    atDate("2027-05-01T10:00:00");
    expect(isWithinDays("1990-06-01T00:00:00.000Z", 30)).toBe(false);
  });

  test("an unusable date is never inside the window", () => {
    expect(isWithinDays("not a date", 30)).toBe(false);
    expect(isWithinDays(null, 30)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// currentAge. It can return null, and BirthdayList renders "Age " with nothing
// after it when it does — so the null cases are the ones worth pinning.
// ---------------------------------------------------------------------------
describe("current age", () => {
  test("after this year's birthday has passed", () => {
    atDate("2027-06-01T10:00:00");
    expect(currentAge("1990-03-10T00:00:00.000Z")).toBe(37);
  });

  test("before this year's birthday", () => {
    atDate("2027-01-10T10:00:00");
    expect(currentAge("1990-03-10T00:00:00.000Z")).toBe(36);
  });

  test("on the birthday itself it is the new age", () => {
    atDate("2027-03-10T10:00:00");
    expect(currentAge("1990-03-10T00:00:00.000Z")).toBe(37);
  });

  test("an unusable date gives null, not NaN", () => {
    expect(currentAge("not a date")).toBe(null);
    expect(currentAge(null)).toBe(null);
    expect(currentAge(undefined)).toBe(null);
  });
});

// ---------------------------------------------------------------------------
// Bad input must never throw. These values reach the helpers straight from an
// API response, and one malformed record should not blank a whole page.
// ---------------------------------------------------------------------------
describe("unusable input is handled, not thrown", () => {
  const JUNK = [null, undefined, "", "not a date", {}, [], NaN];

  for (const value of JUNK) {
    test(`daysUntilBirthday(${JSON.stringify(value)}) returns null`, () => {
      expect(daysUntilBirthday(value)).toBe(null);
    });
    test(`nextBirthday(${JSON.stringify(value)}) returns null`, () => {
      expect(nextBirthday(value)).toBe(null);
    });
    test(`isBirthdayToday(${JSON.stringify(value)}) is false`, () => {
      expect(isBirthdayToday(value)).toBe(false);
    });
    test(`birthdayMonth(${JSON.stringify(value)}) returns null`, () => {
      expect(birthdayMonth(value)).toBe(null);
    });
  }

  test("a Date object works as well as a string", () => {
    atDate("2027-05-01T10:00:00");
    expect(daysUntilBirthday(new Date("1990-05-01T00:00:00.000Z"))).toBe(0);
  });
});
