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

test("a user is not picked up before their hour arrives", () => {
  // 03:30 UTC is 09:00 in India and 20:30 the previous day in Los Angeles.
  const instant = new Date("2026-07-15T03:30:00.000Z");
  const picked = usersDueNow(
    [
      user({ _id: "india", timeZone: "Asia/Kolkata" }),   // local 09:00 -> due
      user({ _id: "la", timeZone: "America/Los_Angeles" }), // local 20:30 prev day -> due (hour 20 >= 9)
      user({ _id: "nz", timeZone: "Pacific/Auckland" }),  // local 15:30 -> due
      user({ _id: "early", timeZone: "Asia/Kolkata", reminderHour: 23 }), // not yet
    ],
    instant,
    false
  ).map((u) => u._id);

  assert.ok(picked.includes("india"));
  assert.ok(!picked.includes("early"), "23:00 has not arrived at 09:00 local");
});

// ---------------------------------------------------------------------------
// The window, not a single instant.
//
// Requiring localHour === reminderHour gave each user exactly one chance a day,
// so a missed run, a daylight-saving skip, or a birthday added later in the day
// lost the reminder permanently — the reminder date passes and it is never due
// again. The ledger is what prevents repeats, not the narrowness of the gate.
// ---------------------------------------------------------------------------
test("a user missed at their hour is still picked up later the same day", () => {
  const person = user({ timeZone: "UTC", reminderHour: 9 });

  const atTheirHour = usersDueNow([person], new Date("2026-07-15T09:00:00.000Z"), false);
  const anHourLate = usersDueNow([person], new Date("2026-07-15T10:00:00.000Z"), false);
  const muchLater = usersDueNow([person], new Date("2026-07-15T21:00:00.000Z"), false);

  assert.equal(atTheirHour.length, 1, "due at their hour");
  assert.equal(anHourLate.length, 1, "a skipped run must not lose the day");
  assert.equal(muchLater.length, 1, "still recoverable late in the day");
});

test("a daylight-saving spring-forward no longer skips a user", () => {
  // Local hour 2 does not exist in New York on 14 March 2027 — the clocks jump
  // 02:00 -> 03:00. An exact-hour gate matched nothing all day.
  const person = user({ timeZone: "America/New_York", reminderHour: 2 });
  let matchedOnce = false;

  for (let hour = 0; hour < 24; hour += 1) {
    const instant = new Date(
      `2027-03-14T${String(hour).padStart(2, "0")}:00:00.000Z`
    );
    if (usersDueNow([person], instant, false).length) matchedOnce = true;
  }

  assert.ok(matchedOnce, "the skipped hour must not cost the whole day");
});

test("the window still excludes users whose hour is in the future", () => {
  // 02:00 UTC: it is 07:30 in India, before a 09:00 reminder hour.
  const instant = new Date("2026-07-15T02:00:00.000Z");
  assert.equal(
    usersDueNow([user({ timeZone: "Asia/Kolkata", reminderHour: 9 })], instant, false)
      .length,
    0
  );
});

test("force ignores the clock entirely", () => {
  const instant = new Date("2026-07-15T03:30:00.000Z");
  assert.equal(
    usersDueNow([user({ timeZone: "Asia/Kolkata", reminderHour: 23 })], instant, true)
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

test("an out-of-range reminder hour falls back to the 9am default", () => {
  const instant = new Date("2026-07-15T08:00:00.000Z"); // 08:00 UTC
  assert.equal(
    usersDueNow([user({ timeZone: "UTC", reminderHour: 99 })], instant, false).length,
    0,
    "99 is not a real hour; the default 9 has not arrived at 08:00"
  );
  assert.equal(
    usersDueNow([user({ timeZone: "UTC", reminderHour: 99 })],
      new Date("2026-07-15T09:00:00.000Z"), false).length,
    1
  );
});
