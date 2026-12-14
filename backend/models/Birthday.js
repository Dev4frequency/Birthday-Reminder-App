// models/Birthday.js
import mongoose from "mongoose";

const EARLIEST_BIRTHDATE = new Date("1900-01-01T00:00:00.000Z");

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
      required: true,
      trim: true,
      // A name has to fit in an email subject and a card. Without a ceiling the
      // server accepted a megabyte here, which then went into the reminder
      // email and had the whole message rejected by the mail provider — losing
      // the reminders for every other birthday batched into it.
      maxlength: [80, "That name is too long (80 characters maximum)."],
    },
    birthdate: {
      type: Date,
      required: true,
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
    },
  },
  { timestamps: true }
);

const BirthdayModel = mongoose.model("Birthday", birthdaySchema);
export default BirthdayModel;
