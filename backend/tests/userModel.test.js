import test from "node:test";
import assert from "node:assert/strict";

import User from "../models/User.js";

const make = (fields) =>
  new User({
    name: "Test User",
    email: "test@example.com",
    ...fields,
  });

const validate = async (fields) => {
  try {
    await make(fields).validate();
    return null;
  } catch (error) {
    return error;
  }
};

// ---------------------------------------------------------------------------
// Credentials must be `select: false` on the schema, not excluded by hand.
//
// `unsubscribeToken` leaked twice. It disables an account's reminders with no
// authentication at all, so it is a credential — yet it was an ordinary field,
// and the only thing keeping it out of responses was a `-unsubscribeToken`
// string typed into each handler's projection. `getMe` had it. `updateDob` did
// not, so the fix shipped on 15 Dec left the same leak live in a second place
// for a fortnight, and the DOB modal calls that endpoint on first sign-in — so
// the token reached most accounts' browsers anyway.
//
// These tests assert the defence that cannot be forgotten: with `select: false`
// a query has to opt in, so a future handler written with no projection at all
// is safe by default. Deleting `select: false` turns these red.
// ---------------------------------------------------------------------------
const CREDENTIAL_PATHS = [
  "password",
  "resetTokenHash",
  "resetTokenExpiresAt",
  "unsubscribeToken",
];

for (const path of CREDENTIAL_PATHS) {
  test(`${path} is select:false, so no query returns it by accident`, () => {
    const schemaPath = User.schema.path(path);
    assert.ok(schemaPath, `${path} is missing from the schema entirely`);
    assert.equal(
      schemaPath.options.select,
      false,
      `${path} is a credential and must never be returned unless asked for`
    );
  });
}

test("the profile fields a client legitimately needs are NOT hidden", () => {
  // The mirror of the test above: over-hiding would break the app quietly, so
  // pin the fields the frontend actually reads.
  for (const path of [
    "name",
    "email",
    "dob",
    "timeZone",
    "reminderHour",
    "notificationsEnabled",
    "defaultNotifyBeforeDays",
  ]) {
    assert.notEqual(
      User.schema.path(path)?.options?.select,
      false,
      `${path} is read by the client and must stay selectable`
    );
  }
});

// ---------------------------------------------------------------------------
// Defaults. A new account has to be usable before it has touched Settings,
// because nothing in the sign-up flow sets any of these.
// ---------------------------------------------------------------------------
test("a new account gets an unsubscribe token generated for it", () => {
  const doc = make();
  assert.match(
    doc.unsubscribeToken,
    /^[0-9a-f]{64}$/,
    "32 random bytes, hex-encoded"
  );
});

test("two accounts never share an unsubscribe token", () => {
  assert.notEqual(make().unsubscribeToken, make().unsubscribeToken);
});

test("reminders are on by default", () => {
  assert.equal(make().notificationsEnabled, true);
});

test("a new account defaults to 9am in UTC with one day's notice", () => {
  const doc = make();
  assert.equal(doc.reminderHour, 9);
  assert.equal(doc.timeZone, "UTC");
  assert.equal(doc.defaultNotifyBeforeDays, 1);
});

test("dob starts empty rather than guessed", () => {
  assert.equal(make().dob, null);
});

// ---------------------------------------------------------------------------
// The time zone decides *when* mail goes out, so an unknown zone must be
// refused at the boundary rather than silently stored and read back by the
// reminder job, where `Intl` would throw mid-run.
// ---------------------------------------------------------------------------
test("a real IANA zone is accepted", async () => {
  assert.equal(await validate({ timeZone: "Asia/Kolkata" }), null);
});

test("an invented time zone is refused", async () => {
  const error = await validate({ timeZone: "Mars/Olympus" });
  assert.ok(error, "an unknown zone must not reach the database");
  assert.match(error.errors.timeZone.message, /not a known time zone/);
});

// ---------------------------------------------------------------------------
// reminderHour is a real, used value: the job compares it against the user's
// local hour. Out-of-range or fractional values would make "has it reached
// their morning" either never or always true.
// ---------------------------------------------------------------------------
test("reminderHour accepts both ends of the day", async () => {
  assert.equal(await validate({ reminderHour: 0 }), null);
  assert.equal(await validate({ reminderHour: 23 }), null);
});

test("reminderHour refuses 24 and -1", async () => {
  assert.ok(await validate({ reminderHour: 24 }));
  assert.ok(await validate({ reminderHour: -1 }));
});

test("reminderHour refuses a fractional hour", async () => {
  const error = await validate({ reminderHour: 9.5 });
  assert.ok(error);
  assert.match(error.errors.reminderHour.message, /whole number/);
});

// ---------------------------------------------------------------------------
// defaultNotifyBeforeDays is only the starting value for a *new* birthday, but
// the bounds still matter: a year is the most notice that can mean anything,
// and anything beyond it pushes the reminder into a previous occurrence.
// ---------------------------------------------------------------------------
test("defaultNotifyBeforeDays accepts 0 and 365", async () => {
  assert.equal(await validate({ defaultNotifyBeforeDays: 0 }), null);
  assert.equal(await validate({ defaultNotifyBeforeDays: 365 }), null);
});

test("defaultNotifyBeforeDays refuses 366, -1 and 2.5", async () => {
  assert.ok(await validate({ defaultNotifyBeforeDays: 366 }));
  assert.ok(await validate({ defaultNotifyBeforeDays: -1 }));
  assert.ok(await validate({ defaultNotifyBeforeDays: 2.5 }));
});

test("validation messages read as English, not as schema paths", async () => {
  const error = await validate({ defaultNotifyBeforeDays: 366 });
  const message = error.errors.defaultNotifyBeforeDays.message;
  assert.doesNotMatch(message, /path|Path|defaultNotifyBeforeDays/);
});

// ---------------------------------------------------------------------------
// comparePassword is called on every sign-in attempt, including for accounts
// created through Google that have no password at all. Returning false is the
// difference between a clean 401 and a 500 from inside bcrypt.
// ---------------------------------------------------------------------------
test("comparePassword returns false for a Google-only account", async () => {
  const doc = make({ googleId: "google-123" });
  assert.equal(doc.password, undefined);
  assert.equal(await doc.comparePassword("anything"), false);
});

// ---------------------------------------------------------------------------
// Email is the account identifier and the delivery address, so it is stored
// lowercase and trimmed — otherwise "A@x.com" and "a@x.com" become two
// accounts and the unique index never notices.
// ---------------------------------------------------------------------------
test("email is lower-cased and trimmed on the way in", () => {
  const doc = make({ email: "  MiXeD@Example.COM  " });
  assert.equal(doc.email, "mixed@example.com");
});

test("name is trimmed", () => {
  assert.equal(make({ name: "  Yash  " }).name, "Yash");
});

test("an account with no name is refused", async () => {
  const error = await validate({ name: "   " });
  assert.ok(error, "whitespace is not a name");
});
