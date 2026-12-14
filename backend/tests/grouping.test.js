import test from "node:test";
import assert from "node:assert/strict";

import { dueBirthdaysFor, usersDueNow } from "../jobs/cronJob.js";

const day = (iso) => new Date(`${iso}T00:00:00.000Z`);

/** Today, for every case below. A 15 July birthday with a 1-day lead is due. */
const TODAY = day("2026-07-14");
const TODAY_KEY = "2026-07-14";

const birthday = (overrides) => ({
  _id: `id-${Math.random().toString(36).slice(2)}`,
  userId: "user-1",
  name: "Someone",
  birthdate: "1990-07-15",
  notifyBeforeDays: 1,
  lastNotifiedOn: null,
  ...overrides,
});

const due = (birthdays, force = false) =>
  dueBirthdaysFor(birthdays, TODAY, TODAY_KEY, force).map((r) => r.name);

// ---------------------------------------------------------------------------
// The per-birthday ledger.
//
// Delivery used to be recorded as one flag on the user, so the first reminder
// sent on a day marked that user as done and every other birthday due the same
// day was dropped — permanently, because by the next run its reminder day had
// already passed.
// ---------------------------------------------------------------------------
test("two birthdays due the same day both make it into the email", () => {
  assert.deepEqual(
    due([birthday({ name: "Mum" }), birthday({ name: "Best Friend" })]).sort(),
    ["Best Friend", "Mum"]
  );
});

test("a birthday already announced today does not repeat", () => {
  assert.deepEqual(
    due([
      birthday({ name: "Mum", lastNotifiedOn: TODAY_KEY }),
      birthday({ name: "Best Friend" }),
    ]),
    ["Best Friend"]
  );
});

test("one announced birthday no longer suppresses the rest", () => {
  // Exactly the old failure: Mum was emailed, so Best Friend and Colleague
  // used to be skipped for ever. They must still be here.
  assert.deepEqual(
    due([
      birthday({ name: "Mum", lastNotifiedOn: TODAY_KEY }),
      birthday({ name: "Best Friend" }),
      birthday({ name: "Colleague" }),
    ]).sort(),
    ["Best Friend", "Colleague"]
  );
});

test("a user with every birthday already announced gets nothing", () => {
  assert.deepEqual(
    due([
      birthday({ name: "Mum", lastNotifiedOn: TODAY_KEY }),
      birthday({ name: "Best Friend", lastNotifiedOn: TODAY_KEY }),
    ]),
    []
  );
});

test("yesterday's delivery does not block today's", () => {
  assert.deepEqual(
    due([birthday({ name: "Mum", lastNotifiedOn: "2026-07-13" })]),
    ["Mum"]
  );
});

test("birthdays that are not due today are left out", () => {
  assert.deepEqual(
    due([
      birthday({ name: "Due" }),
      birthday({ name: "Next Month", birthdate: "1990-08-15" }),
    ]),
    ["Due"]
  );
});

test("each reminder carries the id needed to claim it", () => {
  const [reminder] = dueBirthdaysFor(
    [birthday({ _id: "abc123", name: "Mum" })],
    TODAY,
    TODAY_KEY,
    false
  );
  assert.equal(reminder.id, "abc123");
});

test("the lead time travels with the reminder, for the email wording", () => {
  const reminders = dueBirthdaysFor(
    [
      birthday({ name: "Today", birthdate: "1990-07-14", notifyBeforeDays: 0 }),
      birthday({ name: "Tomorrow", notifyBeforeDays: 1 }),
    ],
    TODAY,
    TODAY_KEY,
    false
  );
  const byName = Object.fromEntries(reminders.map((r) => [r.name, r.daysBefore]));
  assert.equal(byName.Today, 0);
  assert.equal(byName.Tomorrow, 1);
});

test("force ignores the ledger and re-sends", () => {
  assert.deepEqual(
    due(
      [
        birthday({ name: "Mum", lastNotifiedOn: TODAY_KEY }),
        birthday({ name: "Best Friend", lastNotifiedOn: TODAY_KEY }),
      ],
      true
    ).sort(),
    ["Best Friend", "Mum"]
  );
});

test("an empty list produces no work", () => {
  assert.deepEqual(due([]), []);
});

// ---------------------------------------------------------------------------
// The hour gate. The job runs hourly; each user belongs to exactly one of
// those runs, the one where their own clock says it is their reminder hour.
// ---------------------------------------------------------------------------
const user = (overrides) => ({
  _id: "user-1",
  email: "someone@example.com",
  timeZone: "UTC",
  reminderHour: 9,
  ...overrides,
});

test("only the users whose local hour has arrived are picked up", () => {
  // 03:30 UTC is 09:00 in India and 20:30 the previous day in Los Angeles.
  const instant = new Date("2026-07-15T03:30:00.000Z");
  const picked = usersDueNow(
    [
      user({ _id: "india", timeZone: "Asia/Kolkata" }),
      user({ _id: "la", timeZone: "America/Los_Angeles" }),
      user({ _id: "utc", timeZone: "UTC" }),
    ],
    instant,
    false
  ).map((u) => u._id);

  assert.deepEqual(picked, ["india"]);
});

test("the Los Angeles user is picked up thirteen hours later instead", () => {
  const instant = new Date("2026-07-15T16:00:00.000Z");
  const picked = usersDueNow(
    [
      user({ _id: "india", timeZone: "Asia/Kolkata" }),
      user({ _id: "la", timeZone: "America/Los_Angeles" }),
    ],
    instant,
    false
  ).map((u) => u._id);

  assert.deepEqual(picked, ["la"]);
});

test("a user is picked up exactly once across a whole day of hourly runs", () => {
  const people = [
    user({ _id: "india", timeZone: "Asia/Kolkata", reminderHour: 9 }),
    user({ _id: "la", timeZone: "America/Los_Angeles", reminderHour: 9 }),
    user({ _id: "nz", timeZone: "Pacific/Auckland", reminderHour: 7 }),
  ];
  const counts = { india: 0, la: 0, nz: 0 };

  for (let hour = 0; hour < 24; hour += 1) {
    const instant = new Date(
      `2026-07-15T${String(hour).padStart(2, "0")}:00:00.000Z`
    );
    for (const picked of usersDueNow(people, instant, false)) {
      counts[picked._id] += 1;
    }
  }

  assert.deepEqual(counts, { india: 1, la: 1, nz: 1 });
});

test("force ignores the clock entirely", () => {
  const instant = new Date("2026-07-15T03:30:00.000Z");
  assert.equal(
    usersDueNow([user({ timeZone: "America/Los_Angeles" })], instant, true)
      .length,
    1
  );
});

test("a user with no zone stored is treated as UTC", () => {
  const instant = new Date("2026-07-15T09:00:00.000Z");
  assert.equal(
    usersDueNow([user({ timeZone: undefined })], instant, false).length,
    1
  );
});
