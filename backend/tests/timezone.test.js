import test from "node:test";
import assert from "node:assert/strict";

import {
  DEFAULT_REMINDER_HOUR,
  DEFAULT_TIME_ZONE,
  isReminderHourNow,
  isValidTimeZone,
  normaliseReminderHour,
  normaliseTimeZone,
  startOfZonedDayUTC,
  zonedDateAndHour,
} from "../utils/timezone.js";

const at = (iso) => new Date(iso);

// ---------------------------------------------------------------------------
// Validation. A bad zone has to be caught at the edge, because deep inside the
// reminder job it would throw far away from whatever stored it.
// ---------------------------------------------------------------------------
test("real IANA zones are accepted", () => {
  for (const zone of [
    "UTC",
    "Asia/Kolkata",
    "America/New_York",
    "Pacific/Auckland",
    "Europe/London",
  ]) {
    assert.equal(isValidTimeZone(zone), true, zone);
  }
});

test("junk is rejected", () => {
  for (const zone of ["", "   ", "Mars/Olympus", null, undefined, 42, {}]) {
    assert.equal(isValidTimeZone(zone), false, JSON.stringify(zone));
  }
});

test("legacy aliases are accepted, because they resolve to real zones", () => {
  // Node maps "IST" to Asia/Calcutta — a deterministic alias with the same
  // offset as Asia/Kolkata, not a guess. Rejecting it would break clients that
  // send the older name for no benefit.
  assert.equal(isValidTimeZone("IST"), true);
  const instant = new Date("2026-07-15T12:00:00.000Z");
  assert.deepEqual(
    zonedDateAndHour(instant, "IST"),
    zonedDateAndHour(instant, "Asia/Kolkata")
  );
});

test("an unusable zone falls back to UTC instead of throwing", () => {
  assert.equal(normaliseTimeZone("Mars/Olympus"), DEFAULT_TIME_ZONE);
  assert.equal(normaliseTimeZone(undefined), DEFAULT_TIME_ZONE);
  assert.equal(normaliseTimeZone("Asia/Kolkata"), "Asia/Kolkata");
});

test("the reminder hour is clamped to a real hour of the day", () => {
  assert.equal(normaliseReminderHour(0), 0);
  assert.equal(normaliseReminderHour(23), 23);
  assert.equal(normaliseReminderHour(24), DEFAULT_REMINDER_HOUR);
  assert.equal(normaliseReminderHour(-1), DEFAULT_REMINDER_HOUR);
  assert.equal(normaliseReminderHour(9.5), DEFAULT_REMINDER_HOUR);
  assert.equal(normaliseReminderHour("nine"), DEFAULT_REMINDER_HOUR);
  assert.equal(normaliseReminderHour(undefined), DEFAULT_REMINDER_HOUR);
});

// ---------------------------------------------------------------------------
// The core of the bug this file exists for: one instant is a different day,
// and a different hour, depending on where you are standing.
// ---------------------------------------------------------------------------
test("one instant is a different calendar day in different zones", () => {
  // 03:30 UTC on 15 July.
  const instant = at("2026-07-15T03:30:00.000Z");

  assert.deepEqual(zonedDateAndHour(instant, "UTC"), {
    date: "2026-07-15",
    hour: 3,
  });
  // India is +5:30 — already 09:00 on the 15th.
  assert.deepEqual(zonedDateAndHour(instant, "Asia/Kolkata"), {
    date: "2026-07-15",
    hour: 9,
  });
  // Los Angeles is -7 in July — still the 14th.
  assert.deepEqual(zonedDateAndHour(instant, "America/Los_Angeles"), {
    date: "2026-07-14",
    hour: 20,
  });
  // Auckland is +12 in July — already the 15th, mid-afternoon.
  assert.deepEqual(zonedDateAndHour(instant, "Pacific/Auckland"), {
    date: "2026-07-15",
    hour: 15,
  });
});

test("the user's today is expressed as a UTC-midnight date", () => {
  const instant = at("2026-07-15T03:30:00.000Z");

  assert.equal(
    startOfZonedDayUTC(instant, "America/Los_Angeles").toISOString(),
    "2026-07-14T00:00:00.000Z"
  );
  assert.equal(
    startOfZonedDayUTC(instant, "Asia/Kolkata").toISOString(),
    "2026-07-15T00:00:00.000Z"
  );
});

test("daylight saving is handled, not approximated", () => {
  // New York is UTC-5 in January and UTC-4 in July. A fixed offset would get
  // one of these wrong.
  assert.equal(
    zonedDateAndHour(at("2026-01-15T12:00:00.000Z"), "America/New_York").hour,
    7
  );
  assert.equal(
    zonedDateAndHour(at("2026-07-15T12:00:00.000Z"), "America/New_York").hour,
    8
  );
});

test("midnight reads as hour 0, never 24", () => {
  assert.equal(zonedDateAndHour(at("2026-07-15T00:00:00.000Z"), "UTC").hour, 0);
});

// ---------------------------------------------------------------------------
// The hour gate: each user matches exactly one hourly run per day.
// ---------------------------------------------------------------------------
test("it is 9am in India at 03:30 UTC", () => {
  const instant = at("2026-07-15T03:30:00.000Z");
  assert.equal(isReminderHourNow(instant, "Asia/Kolkata", 9), true);
  assert.equal(isReminderHourNow(instant, "UTC", 9), false);
});

test("the same instant is a different user's hour somewhere else", () => {
  // 16:00 UTC is 09:00 in Los Angeles in July.
  const instant = at("2026-07-15T16:00:00.000Z");
  assert.equal(isReminderHourNow(instant, "America/Los_Angeles", 9), true);
  assert.equal(isReminderHourNow(instant, "Asia/Kolkata", 9), false);
});

test("a user matches exactly one hour in a 24-hour sweep", () => {
  for (const [zone, hour] of [
    ["Asia/Kolkata", 9],
    ["America/Los_Angeles", 9],
    ["Pacific/Auckland", 7],
    ["UTC", 0],
    ["Europe/London", 23],
  ]) {
    let matches = 0;
    for (let i = 0; i < 24; i += 1) {
      const instant = at(
        `2026-07-15T${String(i).padStart(2, "0")}:00:00.000Z`
      );
      if (isReminderHourNow(instant, zone, hour)) matches += 1;
    }
    assert.equal(matches, 1, `${zone} @${hour} matched ${matches} hours`);
  }
});

test("an unknown zone is treated as UTC rather than never matching", () => {
  const instant = at("2026-07-15T09:00:00.000Z");
  assert.equal(isReminderHourNow(instant, "Mars/Olympus", 9), true);
});

test("a missing reminder hour defaults to 9am local", () => {
  const instant = at("2026-07-15T03:30:00.000Z"); // 09:00 in India
  assert.equal(isReminderHourNow(instant, "Asia/Kolkata", undefined), true);
});
