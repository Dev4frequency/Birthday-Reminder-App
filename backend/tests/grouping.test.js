import test from "node:test";
import assert from "node:assert/strict";

import { groupDueBirthdays } from "../jobs/cronJob.js";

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

const group = (birthdays, force = false) =>
  groupDueBirthdays(birthdays, TODAY, TODAY_KEY, force);

const namesFor = (result, userId = "user-1") =>
  (result.get(userId)?.reminders ?? []).map((r) => r.name);

// ---------------------------------------------------------------------------
// The regression this file was written for.
//
// Delivery used to be recorded as one flag on the user, so the first reminder
// sent on a day marked that user as done and every other birthday due the same
// day was dropped — permanently, because by the next run its reminder day had
// already passed.
// ---------------------------------------------------------------------------
test("two birthdays due the same day both make it into the email", () => {
  const result = group([
    birthday({ name: "Mum" }),
    birthday({ name: "Best Friend" }),
  ]);

  assert.deepEqual(namesFor(result).sort(), ["Best Friend", "Mum"]);
});

test("a birthday already announced today does not repeat", () => {
  const result = group([
    birthday({ name: "Mum", lastNotifiedOn: TODAY_KEY }),
    birthday({ name: "Best Friend" }),
  ]);

  assert.deepEqual(namesFor(result), ["Best Friend"]);
});

test("one announced birthday no longer suppresses the rest", () => {
  // Exactly the old failure: Mum was emailed, so Best Friend and Colleague
  // used to be skipped for ever. They must still be here.
  const result = group([
    birthday({ name: "Mum", lastNotifiedOn: TODAY_KEY }),
    birthday({ name: "Best Friend" }),
    birthday({ name: "Colleague" }),
  ]);

  assert.deepEqual(namesFor(result).sort(), ["Best Friend", "Colleague"]);
});

test("a user with every birthday already announced is dropped entirely", () => {
  const result = group([
    birthday({ name: "Mum", lastNotifiedOn: TODAY_KEY }),
    birthday({ name: "Best Friend", lastNotifiedOn: TODAY_KEY }),
  ]);

  assert.equal(result.size, 0);
});

test("yesterday's delivery does not block today's", () => {
  const result = group([birthday({ name: "Mum", lastNotifiedOn: "2026-07-13" })]);
  assert.deepEqual(namesFor(result), ["Mum"]);
});

// ---------------------------------------------------------------------------
// Grouping and plumbing.
// ---------------------------------------------------------------------------
test("each user gets their own entry", () => {
  const result = group([
    birthday({ userId: "user-1", name: "Mum" }),
    birthday({ userId: "user-2", name: "Dad" }),
  ]);

  assert.equal(result.size, 2);
  assert.deepEqual(namesFor(result, "user-1"), ["Mum"]);
  assert.deepEqual(namesFor(result, "user-2"), ["Dad"]);
});

test("birthdays that are not due today are left out", () => {
  const result = group([
    birthday({ name: "Due" }),
    birthday({ name: "Next Month", birthdate: "1990-08-15" }),
  ]);

  assert.deepEqual(namesFor(result), ["Due"]);
});

test("each reminder carries the id needed to claim it", () => {
  const result = group([birthday({ _id: "abc123", name: "Mum" })]);
  assert.equal(result.get("user-1").reminders[0].id, "abc123");
});

test("the lead time travels with the reminder, for the email wording", () => {
  const result = group([
    birthday({ name: "Today", birthdate: "1990-07-14", notifyBeforeDays: 0 }),
    birthday({ name: "Tomorrow", notifyBeforeDays: 1 }),
  ]);

  const byName = Object.fromEntries(
    result.get("user-1").reminders.map((r) => [r.name, r.daysBefore])
  );
  assert.equal(byName.Today, 0);
  assert.equal(byName.Tomorrow, 1);
});

test("force ignores the ledger and re-sends", () => {
  const result = group(
    [
      birthday({ name: "Mum", lastNotifiedOn: TODAY_KEY }),
      birthday({ name: "Best Friend", lastNotifiedOn: TODAY_KEY }),
    ],
    true
  );

  assert.deepEqual(namesFor(result).sort(), ["Best Friend", "Mum"]);
});

test("an empty collection produces no work", () => {
  assert.equal(group([]).size, 0);
});
