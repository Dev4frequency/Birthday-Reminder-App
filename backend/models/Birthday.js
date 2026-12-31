// models/Birthday.js
import mongoose from "mongoose";

const EARLIEST_BIRTHDATE = new Date("1900-01-01T00:00:00.000Z");

/**
 * Invisible characters have no place in a person's name, and two kinds of harm
 * come from allowing them:
 *
 *   - **Spoofing.** U+202E (right-to-left override) and its relatives reorder
 *     everything after them when displayed. A name saved as "Mum‮evil.site"
 *     renders as something else entirely in the reminder email, which is a
 *     ready-made phishing primitive sent from our own verified sender.
 *   - **A hard failure.** A NUL byte reaches MongoDB inside the duplicate
 *     lookup's regular expression, and BSON refuses to serialise it — turning
 *     a malformed name into a 500 from deep inside the driver.
 *
 * Ordinary scripts, accents, emoji and joiners are untouched; only C0/C1
 * controls and the bidirectional overrides are refused.
 */
const CONTROL_CHARACTERS =
  // eslint-disable-next-line no-control-regex
  /[\u0000-\u001F\u007F-\u009F\u200E\u200F\u202A-\u202E\u2066-\u2069]/;

const hasNoControlCharacters = (value) =>
  typeof value !== "string" || !CONTROL_CHARACTERS.test(value);

/**
 * Reduces any accepted date form to midnight UTC on the calendar day meant.
 *
 * A bare `yyyy-mm-dd` is read field by field rather than parsed, because
 * `new Date("1990-7-15")` resolves in the server's local timezone while
 * `new Date("1990-07-15")` resolves in UTC — the same input meaning two
 * different days depending on where the process runs.
 */
const toUTCMidnight = (value) => {
  if (value === null || value === undefined || value === "") return value;

  if (typeof value === "string") {
    const parts = value.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (parts) {
      const [, year, month, day] = parts;
      return new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
    }
  }

  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) return value; // let the cast error speak

  return new Date(
    Date.UTC(
      parsed.getUTCFullYear(),
      parsed.getUTCMonth(),
      parsed.getUTCDate()
    )
  );
};

const birthdaySchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      // Every read of this collection filters by owner, so without an index
      // each one scanned the whole collection.
      index: true,
    },
    name: {
      type: String,
      // Custom message: Mongoose's default is "Path `name` is required.",
      // which names the schema field in a user-facing response.
      required: [true, "A name is required."],
      trim: true,
      // A name has to fit in an email subject and a card. Without a ceiling the
      // server accepted a megabyte here, which then went into the reminder
      // email and had the whole message rejected by the mail provider — losing
      // the reminders for every other birthday batched into it.
      maxlength: [80, "That name is too long (80 characters maximum)."],
      validate: {
        validator: hasNoControlCharacters,
        message: "That name contains characters we can't use.",
      },
    },
    birthdate: {
      type: Date,
      required: [true, "A birth date is required."],
      /**
       * Pinned to UTC midnight, always.
       *
       * Every reminder calculation reads `getUTCMonth()` / `getUTCDate()`, and
       * the frontend documents the same invariant — but nothing enforced it.
       * `"1990-7-15"` (unpadded, which `Date` parses in the *server's* local
       * zone) was stored on an IST host as `1990-07-14T18:30:00.000Z`: the
       * wrong calendar day, so the reminder fired a day early and the list
       * showed the wrong date. The identical request on a UTC host stored it
       * correctly, which is why this hid for so long.
       */
      set: toUTCMidnight,
      validate: [
        {
          validator: (value) => value <= new Date(),
          message: "A birth date can't be in the future.",
        },
        {
          // Nobody using this app was born before photography. A floor keeps
          // typos like "0202-05-01" out, where a slipped digit would otherwise
          // be stored and quietly produce an age in the hundreds.
          validator: (value) => value >= EARLIEST_BIRTHDATE,
          message: "That birth date is too far in the past.",
        },
      ],
    },
    relation: {
      type: String,
      // Explicitly rejected: Mongoose skips enum validation for null on a
      // non-required path, so `PUT {"relation": null}` answered 200 and wiped
      // a stored value to something the UI cannot render or filter.
      validate: {
        validator: (value) => value !== null,
        message: "Pick one of the listed relationships.",
      },
      enum: {
        values: ["Friend", "Family", "Colleague", "Relative", "Partner", "Other"],
        // Mongoose's default message quotes the rejected value and names the
        // schema path, which tells a stranger how the database is shaped.
        message: "Pick one of the listed relationships.",
      },
      default: "Other",
    },
    note: {
      type: String,
      default: "",
      trim: true,
      maxlength: [500, "That note is too long (500 characters maximum)."],
    },
    imageUrl: {
      type: String,
      default: null, // <-- if no image, defaults to null
    },
    cloudinaryId: {
      type: String, // <-- no `required: true`
    },
    notifyBeforeDays: {
      type: Number,
      default: 1,
      min: [0, "Reminder lead time can't be negative."],
      // A year's notice is the most that can be meaningful, and anything past
      // it would push the reminder day into a previous occurrence entirely.
      max: [365, "Reminder lead time can't be more than 365 days."],
      validate: {
        validator: Number.isInteger,
        message: "Reminder lead time must be a whole number of days.",
      },
    },
    /**
     * The `yyyy-mm-dd` on which this particular birthday was last announced.
     *
     * The ledger has to live here rather than on the user. A single flag on the
     * user meant the first reminder sent on a given day marked that user as
     * "done", so every other birthday due the same day was skipped — and the
     * next day their reminder date had passed, so it was never sent at all.
     */
    lastNotifiedOn: {
      type: String,
      default: null,
      // The claim query filters on this for every birthday the job considers.
      index: true,
    },
    /**
     * `name`, lower-cased and with internal whitespace collapsed. Derived,
     * never sent by a client and never read by one.
     *
     * It exists so the *database* can enforce "this person is already saved",
     * rather than leaving it to a check in the controller. That check reads,
     * decides, and only then writes, so two requests arriving together both
     * read "not there" and both insert. The collection proves it: three rows
     * named "Race Condition" with the same timestamp to the second.
     *
     * A unique index on `name` itself would enforce a *weaker* rule than the
     * controller already applies, because MongoDB compares "Mum" and "mum" as
     * different values — and this collection holds "Mum", "mum" and "MUM" for
     * one user. Normalising first means the index enforces exactly the rule the
     * application does, not an approximation of it.
     */
    nameKey: {
      type: String,
      select: false,
    },
  },
  { timestamps: true }
);

/**
 * Characters that are invisible but are not whitespace.
 *
 * `\s` covers NBSP and the BOM, so those were already collapsed — these are
 * not. A name with a zero-width space appended renders identically to one
 * without, so "Nan" and "Nan​" looked like the same person on screen and
 * were two different keys to the index: five visually identical rows for one
 * person on one date, which is precisely the duplication `nameKey` exists to
 * stop. The soft hyphen and the Mongolian vowel separator behave the same way.
 */
const INVISIBLE_CHARACTERS = /[​-‍⁠­᠎﻿]/g;

/**
 * The one definition of "the same name", shared by the index and the lookup.
 *
 * `normalize("NFC")` because the same accented letter has two encodings — "é"
 * as one code point, or "e" followed by a combining acute — and they are equal
 * to a reader and different to a byte comparison. Without it "Zoé" could be
 * saved twice.
 */
export const toNameKey = (value) =>
  typeof value === "string"
    ? value
        .normalize("NFC")
        .replace(INVISIBLE_CHARACTERS, "")
        .trim()
        .replace(/\s+/g, " ")
        .toLowerCase()
    : "";

// On `validate` rather than `save`, so the value is already present when the
// unique index is consulted — and so `doc.validate()` on its own, which both
// controllers call before touching the database, sees the document the save
// will actually write.
birthdaySchema.pre("validate", function deriveNameKey() {
  this.nameKey = toNameKey(this.name);
});

/**
 * The backstop the controller's check cannot be.
 *
 * Partial, because rows written before `nameKey` existed do not have one, and a
 * plain unique index would treat every one of them as the same `null` and
 * refuse to build. New and migrated rows are covered; any legacy row left
 * behind is ignored rather than blocking a deploy.
 */
birthdaySchema.index(
  { userId: 1, nameKey: 1, birthdate: 1 },
  {
    unique: true,
    name: "uniq_user_nameKey_birthdate",
    partialFilterExpression: { nameKey: { $type: "string" } },
  }
);

const BirthdayModel = mongoose.model("Birthday", birthdaySchema);
export default BirthdayModel;
