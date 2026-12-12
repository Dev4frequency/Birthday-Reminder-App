import test from "node:test";
import assert from "node:assert/strict";

import { isReminderDueToday } from "../jobs/cronJob.js";

/** A UTC midnight date, the only shape the job ever compares against. */
const day = (iso) => new Date(`${iso}T00:00:00.000Z`);

const due = (birthdate, notifyBeforeDays, today) =>
  isReminderDueToday({ birthdate, notifyBeforeDays }, day(today));

/**
 * Walks `days` consecutive days from `start` and returns every date on which a
 * reminder fires. Counting fires over a whole year is the only way to catch
 * both halves of the bug this file exists for: a reminder that never arrives,
 * and a reminder that arrives twice.
 */
const firesOver = (birthdate, notifyBeforeDays, start, days) => {
  const hits = [];
  const cursor = day(start);
  for (let i = 0; i < days; i += 1) {
    const today = new Date(cursor);
    today.setUTCDate(today.getUTCDate() + i);
    if (isReminderDueToday({ birthdate, notifyBeforeDays }, today)) {
      hits.push(today.toISOString().slice(0, 10));
    }
  }
  return hits;
};

// ---------------------------------------------------------------------------
// The regression this file was written for.
//
// `isReminderDueToday` used to build the birthday in the current year only, so
// any reminder day that landed in the previous calendar year could never equal
// today. Every January birthday was silently skipped, for ever, and the larger
// the lead time the more of January vanished.
// ---------------------------------------------------------------------------
test("a 1 January birthday is announced on 31 December", () => {
  assert.equal(due("1990-01-01", 1, "2026-12-31"), true);
});

test("a 1 January birthday with a 2-day lead is announced on 30 December", () => {
  assert.equal(due("1990-01-01", 2, "2026-12-30"), true);
});

test("a 5 January birthday with a week's notice is announced on 29 December", () => {
  assert.equal(due("1990-01-05", 7, "2026-12-29"), true);
});

test("a 20 January birthday with a month's notice is announced on 21 December", () => {
  assert.equal(due("1990-01-20", 30, "2026-12-21"), true);
});

test("every January lead time fires exactly once a year", () => {
  for (const [birthdate, lead] of [
    ["1990-01-01", 0],
    ["1990-01-01", 1],
    ["1990-01-01", 2],
    ["1990-01-05", 7],
    ["1990-01-20", 30],
    ["1990-01-31", 14],
  ]) {
    const hits = firesOver(birthdate, lead, "2026-03-01", 365);
    assert.equal(
      hits.length,
      1,
      `${birthdate} with a ${lead}-day lead fired ${hits.length} times in a year (${hits.join(", ") || "never"})`
    );
  }
});

// ---------------------------------------------------------------------------
// Controls: months that were never broken must keep working.
// ---------------------------------------------------------------------------
test("a mid-year birthday is announced the day before", () => {
  assert.equal(due("1990-07-15", 1, "2026-07-14"), true);
  assert.equal(due("1990-07-15", 1, "2026-07-15"), false);
  assert.equal(due("1990-07-15", 1, "2026-07-13"), false);
});

test("a Christmas birthday is announced on Christmas Eve", () => {
  assert.equal(due("1990-12-25", 1, "2026-12-24"), true);
});

test("a zero-day lead means the birthday itself", () => {
  assert.equal(due("1990-06-10", 0, "2026-06-10"), true);
  assert.equal(due("1990-06-10", 0, "2026-06-09"), false);
});

test("every month of the year fires exactly once", () => {
  for (let month = 1; month <= 12; month += 1) {
    const birthdate = `1990-${String(month).padStart(2, "0")}-15`;
    const hits = firesOver(birthdate, 3, "2026-02-01", 365);
    assert.equal(
      hits.length,
      1,
      `month ${month} fired ${hits.length} times (${hits.join(", ") || "never"})`
    );
  }
});

// ---------------------------------------------------------------------------
// Leap years. A 29 February birthday rolls to 1 March in a common year, which
// is the convention the frontend's utils/dates.js documents and follows.
// ---------------------------------------------------------------------------
test("29 February is announced on 29 February in a leap year", () => {
  assert.equal(due("2000-02-29", 0, "2028-02-29"), true);
});

test("29 February rolls to 1 March in a common year", () => {
  assert.equal(due("2000-02-29", 0, "2027-03-01"), true);
  assert.equal(due("2000-02-29", 0, "2027-02-28"), false);
});

test("a 29 February birthday still fires exactly once in a common year", () => {
  assert.equal(firesOver("2000-02-29", 1, "2027-01-01", 365).length, 1);
});

// ---------------------------------------------------------------------------
// Bad input must be ignored, never crash the whole job.
// ---------------------------------------------------------------------------
test("a missing birthdate is not due", () => {
  assert.equal(isReminderDueToday({}, day("2026-07-14")), false);
  assert.equal(
    isReminderDueToday({ birthdate: null }, day("2026-07-14")),
    false
  );
});

test("an unparseable birthdate is not due", () => {
  assert.equal(due("not-a-date", 1, "2026-07-14"), false);
});

test("a missing lead time defaults to one day", () => {
  assert.equal(
    isReminderDueToday({ birthdate: "1990-07-15" }, day("2026-07-14")),
    true
  );
});

test("a negative lead time is ignored rather than firing late", () => {
  assert.equal(due("1990-07-15", -5, "2026-07-20"), false);
  assert.equal(due("1990-07-15", -5, "2026-07-14"), false);
});

test("a date-typed birthdate behaves the same as a string", () => {
  assert.equal(
    isReminderDueToday(
      { birthdate: new Date("1990-01-01T00:00:00.000Z"), notifyBeforeDays: 1 },
      day("2026-12-31")
    ),
    true
  );
});
