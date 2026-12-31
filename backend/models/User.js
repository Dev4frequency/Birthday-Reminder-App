import crypto from "node:crypto";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";

import {
  DEFAULT_REMINDER_HOUR,
  DEFAULT_TIME_ZONE,
  isValidTimeZone,
} from "../utils/timezone.js";

const SALT_ROUNDS = 10;

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      // Bounded for the same reason `Birthday.name` is: this value is
      // interpolated into the heading of every reminder email and every
      // password-reset email. Unbounded, a 50,000-character name had the whole
      // message rejected by the mail provider — losing the reminders for every
      // birthday batched into it, not just this account's.
      maxlength: [80, "That name is too long (80 characters maximum)."],
    },
    dob: {
      type: Date,
      required: false,
      default: null,
    },
    email: {
      type: String,
      required: true,
      // `unique` already builds the index; adding `index: true` as well made
      // Mongoose warn about a duplicate index on the same field.
      unique: true,
      lowercase: true,
      trim: true,
      // The format check lived only in the signup controller, so every other
      // path that creates a user — Google sign-in among them — could write
      // something that is not an address into the field we post mail to.
      maxlength: [254, "That email address is too long."],
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Please enter a valid email address."],
    },
    // Not required: accounts created through Google sign-in have no password.
    // `select: false` keeps the hash out of every query unless asked for.
    password: {
      type: String,
      required: false,
      select: false,
    },
    googleId: {
      type: String,
      default: null,
    },
    /**
     * Whether this address has been proven to belong to whoever is using it.
     *
     * Nothing proved it before, and that was an account-takeover path rather
     * than an inconvenience: anyone could sign up as `victim@example.com` with
     * a password of their choosing, and when the real owner later signed in
     * with Google the two were silently merged into one document — leaving the
     * attacker's password working against the victim's data.
     *
     * Google sign-in sets this immediately, because Google has already proven
     * it. A password signup has to follow the link in an email.
     */
    emailVerified: {
      type: Boolean,
      default: false,
    },
    // Only a SHA-256 hash is stored, exactly as for password resets: the raw
    // token exists solely in the emailed link, so a dump of this collection
    // cannot be used to verify someone else's address.
    verifyTokenHash: {
      type: String,
      default: null,
      select: false,
      index: true,
      sparse: true,
    },
    verifyTokenExpiresAt: {
      type: Date,
      default: null,
      select: false,
    },
    // `yyyy-mm-dd` of the last reminder email. Informational only — the job
    // dedupes on each Birthday's own `lastNotifiedOn`, because one flag per
    // user meant the first reminder of a day suppressed all the others.
    reminderSentOn: {
      type: String,
      default: null,
    },
    /**
     * Where the user is, as an IANA zone such as "Asia/Kolkata".
     *
     * Reminders are useless at the wrong time of day, and "the wrong time of
     * day" is different for every user. Captured from the browser on sign-up
     * and sign-in; UTC only if we genuinely don't know.
     */
    timeZone: {
      type: String,
      default: DEFAULT_TIME_ZONE,
      validate: {
        validator: isValidTimeZone,
        message: (props) => `"${props.value}" is not a known time zone.`,
      },
    },
    // Local hour (0-23) at which this user wants their reminders.
    reminderHour: {
      type: Number,
      default: DEFAULT_REMINDER_HOUR,
      min: 0,
      max: 23,
      validate: {
        validator: Number.isInteger,
        message: "Reminder hour must be a whole number between 0 and 23.",
      },
    },
    /**
     * Whether this account wants reminder emails at all.
     *
     * There was previously no way to stop them. Someone who drifted away from
     * the app kept receiving mail with no off switch and no account deletion,
     * so their only recourse was Gmail's "Report spam" — which damages the
     * sending reputation of the one account the whole product sends through,
     * degrading delivery for every other user.
     */
    notificationsEnabled: {
      type: Boolean,
      default: true,
      // Indexed because the reminder job filters on it on every single run —
      // hourly, forever — and without this that is a full collection scan each
      // time, growing with every account that ever signs up.
      index: true,
    },
    /**
     * How many days' notice to put on a *newly added* birthday.
     *
     * The lead time itself belongs to each birthday — you want a week's notice
     * for your mother and a day for a colleague — so this is only the starting
     * value the add form is pre-filled with. Settings previously showed a
     * "remind me N days before" control that looked global and wrote nowhere,
     * which is the kind of control that teaches people not to trust the page.
     * Existing birthdays are deliberately untouched when this changes.
     */
    defaultNotifyBeforeDays: {
      type: Number,
      default: 1,
      min: [0, "Reminder lead time can't be negative."],
      max: [365, "Reminder lead time can't be more than 365 days."],
      validate: {
        validator: Number.isInteger,
        message: "Reminder lead time must be a whole number of days.",
      },
    },
    /**
     * Lets the unsubscribe link in an email work without signing in — nobody
     * logs in to stop being emailed. Random, per-account, and rotated whenever
     * it is used or reminders are turned back on, so an old link can neither be
     * replayed nor silently re-disable them later.
     *
     * `select: false` because this is a credential, not a profile field: it
     * disables someone's reminders with **no authentication at all**. It leaked
     * twice from hand-written projections — fixed in `getMe` on 15 Dec, still
     * live in `updateDob` until today — because the defence was a `-field`
     * string repeated per handler, and the next handler someone writes starts
     * out wrong. Excluding it here inverts that: a query has to ask for it
     * on purpose. The one caller that legitimately needs it does
     * (`jobs/cronJob.js`), and a test asserts no response carries it.
     */
    unsubscribeToken: {
      type: String,
      default: () => crypto.randomBytes(32).toString("hex"),
      index: true,
      select: false,
    },
    // When the password last changed. Tokens issued before this moment are
    // refused, so resetting a password signs out every other device.
    passwordChangedAt: {
      type: Date,
      default: null,
    },
    /**
     * The moment every existing session was deliberately ended.
     *
     * Signing out was client-side only — `localStorage.removeItem` — so a token
     * copied from a shared machine stayed valid for the rest of its seven days
     * no matter what the user did about it, unless they changed their password.
     *
     * Per-device revocation would need a `jti` denylist or a session
     * collection; this is deliberately the blunter thing, and the endpoint is
     * named for what it actually does rather than implying more.
     */
    sessionsValidFrom: {
      type: Date,
      default: null,
      /**
       * `select: false` for the same reason `unsubscribeToken` has it, and it
       * was missed for the opposite one: the comment on SAFE_USER_PROJECTION
       * argues the credential fields need not be named there *because* they
       * are hidden at the model. This field was neither — not listed, not
       * hidden — so it shipped in every response from `/me` and `/dob`.
       *
       * It is a revocation timestamp. Telling a client exactly when every
       * session was last cut gives away nothing useful to its owner and
       * something to anyone else holding the response.
       */
      select: false,
    },
    // Password reset stores only a SHA-256 hash of the token. The raw token
    // exists solely in the emailed link, so a dump of this collection can't be
    // used to take over accounts.
    resetTokenHash: {
      type: String,
      default: null,
      select: false,
      // Every password reset looks an account up by this value, and it is the
      // only field in that query. Sparse, because the overwhelming majority of
      // accounts have none and there is no reason to index a column of nulls.
      index: true,
      sparse: true,
    },
    resetTokenExpiresAt: {
      type: Date,
      default: null,
      select: false,
      /**
       * Indexed, but deliberately **not** a TTL index.
       *
       * A TTL index deletes the *document* when the date passes, and the
       * document here is the user's entire account — so `expireAfterSeconds`
       * on this field would quietly delete everyone who ever requested a
       * password reset and didn't use it. The index exists so that finding
       * and clearing stale tokens is cheap when something does so; expiry is
       * already enforced at read time by `resetPassword`, which matches on
       * `resetTokenExpiresAt: { $gt: now }`.
       */
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

// Hash on save, but only when the password actually changed — otherwise an
// unrelated profile update would re-hash the existing hash and lock the user out.
//
// Note the lack of a `next` callback: Mongoose 9 stopped passing one to async
// hooks, so returning resolves the hook and throwing rejects the save.
userSchema.pre("save", async function hashPassword() {
  if (!this.isModified("password") || !this.password) return;

  this.password = await bcrypt.hash(this.password, SALT_ROUNDS);
  this.passwordChangedAt = new Date();
});

userSchema.methods.comparePassword = function comparePassword(candidate) {
  if (!this.password) return Promise.resolve(false);
  return bcrypt.compare(candidate, this.password);
};

const UserModel = mongoose.model("User", userSchema);
export default UserModel;
