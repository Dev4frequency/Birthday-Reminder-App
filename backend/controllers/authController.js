import crypto from "crypto";
import bcrypt from "bcryptjs";
import UserModel from "../models/User.js";
import jwt from "jsonwebtoken";
import {
  clientBaseUrl,
  isEmailConfigured,
  sendMail,
} from "../utils/mailer.js";

import { isValidTimeZone, normaliseTimeZone } from "../utils/timezone.js";
import { respondToError } from "../utils/httpErrors.js";
import { escapeHtml } from "../utils/escapeHtml.js";

import { OAuth2Client } from "google-auth-library";
const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

const TOKEN_TTL = "7d";
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_BYTES = 72; // bcrypt ignores anything beyond this.

/**
 * The one definition of what a profile response may not contain.
 *
 * This used to be a string typed out again in every handler that returns a
 * user, and the copies drifted: `getMe` excluded `unsubscribeToken` while
 * `updateDob` did not, so the same credential leak was fixed in one place and
 * left live in the other for a fortnight. One constant means a new handler
 * cannot start out wrong, and changing the rule changes it everywhere.
 *
 * `password`, `resetTokenHash`, `resetTokenExpiresAt` and `unsubscribeToken`
 * are `select: false` on the model and so are already absent — they are not
 * listed here, because repeating them would imply this string is what protects
 * them, and a future handler that forgot the string would still be safe.
 */
const SAFE_USER_PROJECTION =
  "-googleId -__v -passwordChangedAt -reminderSentOn";

/**
 * A real bcrypt comparison against a throwaway hash.
 *
 * Used on every failed sign-in path so that "no such account", "wrong
 * password" and "Google-only account" all cost the same ~80ms. Without it the
 * response time alone told an attacker which addresses are registered.
 */
const DUMMY_HASH = bcrypt.hashSync("frequency-dummy-password", 10);
const compareAgainstDummyHash = () =>
  bcrypt.compare("frequency-dummy-password-x", DUMMY_HASH).catch(() => false);

/**
 * The one place that decides whether a password is usable. Null when it is.
 *
 * Exported so `changePassword` applies the identical rule. A second copy there
 * would drift the first time either is touched, and the failure would be
 * silent: a password the signup form refuses but the change form accepts.
 */
export const describePasswordProblem = (password) => {
  // A JSON number has no `length`, so `password.length < 8` was false and the
  // value reached bcrypt, which rejects non-strings — a 400 turning into a 500.
  if (typeof password !== "string") return "Password must be text.";
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  // bcrypt silently ignores everything past 72 bytes, so a longer password
  // would be accepted and then match on only its first 72.
  if (Buffer.byteLength(password, "utf8") > MAX_PASSWORD_BYTES) {
    return "That password is too long.";
  }
  return null;
};
const RESET_TTL_MS = 60 * 60 * 1000; // 1 hour

/**
 * Keep a returning user's timezone current without making them do anything.
 *
 * People move, and a wrong zone means reminders arrive at the wrong time of
 * day — the one failure this feature exists to prevent. Written only when it
 * has actually changed, so a normal sign-in stays a single read. Never allowed
 * to fail a sign-in: a missed update costs a mistimed email, not access.
 */
const rememberTimeZone = async (user, timeZone) => {
  if (!isValidTimeZone(timeZone) || user.timeZone === timeZone) return;

  try {
    await UserModel.updateOne({ _id: user._id }, { $set: { timeZone } });
  } catch (error) {
    console.error("Could not update the user's timezone:", error.message);
  }
};

// Normalise so "Yash@Gmail.com " and "yash@gmail.com" are the same account.
/**
 * Normalise so "Yash@Gmail.com " and "yash@gmail.com" are the same account.
 *
 * Anything that is not a string is discarded rather than coerced: `String()`
 * on `{toString: 5}` throws "Cannot convert object to primitive value", which
 * turned a hostile body into a 500 before any validation ran. An array was
 * worse — `String(["a@b.co"])` is `"a@b.co"`, so `{"email":["a@b.co"]}`
 * created a real account.
 */
const normaliseEmail = (email) =>
  typeof email === "string" ? email.trim().toLowerCase() : "";

/**
 * Reads a date of birth, or explains why it can't.
 *
 * `updateDob` validated this properly while `signup` stored `dob || null`
 * unchecked, so the same field could be saved as the year 2099 through one
 * route and refused through the other.
 */
const parseDob = (dob) => {
  if (dob === undefined || dob === null || dob === "") {
    return { value: null };
  }

  // A boolean, a number or an array is not a date, however willingly `Date`
  // accepts it: `new Date(true)` is 1 Jan 1970 plus a millisecond, which
  // passed both range checks and was stored as somebody's birthday.
  if (typeof dob !== "string" && !(dob instanceof Date)) {
    return { error: "That date of birth isn't a valid date." };
  }

  // Read `yyyy-m-d` field by field rather than parsing it, exactly as
  // `Birthday.birthdate` does. `new Date("1990-7-15")` resolves in the
  // server's local zone while `new Date("1990-07-15")` resolves in UTC — so
  // the same date entered on the same screen was stored as 15 July through
  // one route and 14 July through the other.
  if (typeof dob === "string") {
    const parts = dob.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (parts) {
      const [, year, month, day] = parts;
      const utc = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
      if (Number.isNaN(utc.getTime())) {
        return { error: "That date of birth isn't a valid date." };
      }
      if (utc > new Date()) return { error: "A date of birth can't be in the future." };
      if (utc < new Date("1900-01-01T00:00:00.000Z")) {
        return { error: "That date of birth is too far in the past." };
      }
      return { value: utc };
    }
  }

  const parsed = new Date(dob);
  if (Number.isNaN(parsed.getTime())) {
    return { error: "That date of birth isn't a valid date." };
  }
  if (parsed > new Date()) {
    return { error: "A date of birth can't be in the future." };
  }
  if (parsed < new Date("1900-01-01T00:00:00.000Z")) {
    return { error: "That date of birth is too far in the past." };
  }

  return { value: parsed };
};

const isValidEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

const signToken = (user) =>
  jwt.sign(
    { userId: user._id, name: user.name, email: user.email },
    process.env.JWT_SECRET,
    { expiresIn: TOKEN_TTL }
  );

// The single shape every successful auth response uses.
const authPayload = (user) => ({
  success: true,
  token: signToken(user),
  user: {
    id: user._id,
    name: user.name,
    email: user.email,
    dob: user.dob,
    hasGoogleAuth: Boolean(user.googleId),
    // Whether there is a password to re-enter. A Google-linked account may or
    // may not have one, and the client cannot work that out for itself — it
    // decides from this whether to ask for a password before deleting, and
    // whether to offer "change password" at all.
    hasPassword: Boolean(user.password),
    emailVerified: Boolean(user.emailVerified),
  },
});

/**
 * @desc   Create an account with email + password
 * @route  POST /api/users/signup
 * @access Public
 */
export const signup = async (req, res) => {
  try {
    // Read inside the try, and tolerate a missing body.
    //
    // No parser matches `Content-Type: text/plain`, so `req.body` is
    // `undefined` and destructuring it threw — turning a malformed request
    // into "Internal server error". `normaliseEmail` sat outside the try too,
    // so `{"email":{"toString":5}}` did the same. Both are the caller's
    // mistake and must read as one.
    const { name, dob, password } = req.body ?? {};
    const email = normaliseEmail(req.body?.email);

    if (!name || !email || !password) {
      return res.status(400).json({
        success: false,
        message: "Name, email and password are required.",
      });
    }

    if (!isValidEmail(email)) {
      return res
        .status(400)
        .json({ success: false, message: "Please enter a valid email address." });
    }

    const passwordProblem = describePasswordProblem(password);
    if (passwordProblem) {
      return res.status(400).json({ success: false, message: passwordProblem });
    }

    const dobResult = parseDob(dob);
    if (dobResult.error) {
      return res.status(400).json({ success: false, message: dobResult.error });
    }

    const existing = await UserModel.findOne({ email });
    if (existing) {
      return res.status(409).json({
        success: false,
        message: "An account with this email already exists. Please sign in.",
      });
    }

    // The pre-save hook hashes the password.
    const user = await UserModel.create({
      name: typeof name === "string" ? name.trim() : name,
      dob: dobResult.value,
      email,
      password,
      // Reminders are only useful at the right time of day, and only the
      // client knows where the user is. Anything we don't recognise falls
      // back to UTC rather than rejecting an otherwise valid signup.
      timeZone: normaliseTimeZone(req.body?.timeZone),
    });

    // Deliberately not awaited for its result as a condition of success. The
    // account is real either way; what an unverified address loses is mail,
    // not access, and failing the signup because SMTP hiccuped would be a
    // worse outcome than an unverified account the user can re-trigger.
    await sendVerificationEmail(user).catch(() => false);

    return res.status(201).json(authPayload(user));
  } catch (error) {
    // Unique index race: two signups for the same email at once.
    if (error?.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "An account with this email already exists. Please sign in.",
      });
    }

    /**
     * A schema rejection is the caller's problem, not ours.
     *
     * This used to answer 500 for anything that was not a duplicate key, so the
     * moment `User.name` grew a length limit a 5,000-character name became
     * "Internal server error" — a message that tells the user nothing and
     * invites them to try the identical request again. `respondToError` turns a
     * ValidationError into a 400 carrying the model's own wording, which is the
     * same treatment every birthday route already gives.
     */
    return respondToError(res, error, "Internal server error");
  }
};

/**
 * @desc   Sign in with email + password
 * @route  POST /api/users/login
 * @access Public
 */
export const login = async (req, res) => {
  try {
    const { password } = req.body ?? {};
    const email = normaliseEmail(req.body?.email);

    if (!email || !password) {
      return res
        .status(400)
        .json({ success: false, message: "Email and password are required." });
    }

    // `password` is select:false on the schema, so ask for it explicitly.
    const user = await UserModel.findOne({ email }).select("+password");

    // Deliberately identical message for "no such user" and "wrong password"
    // so the endpoint can't be used to discover which emails are registered.
    const invalid = () =>
      res
        .status(401)
        .json({ success: false, message: "Incorrect email or password." });

    // A non-string password used to reach bcrypt, which rejects it by
    // throwing — producing a 500 for an existing account and a 401 for an
    // unknown one. That difference was a clean, unauthenticated oracle for
    // "does this address have an account", which is exactly what the shared
    // message above exists to hide.
    if (typeof password !== "string") {
      await compareAgainstDummyHash();
      return invalid();
    }

    if (!user || !user.password) {
      // Still spend the time a real comparison would. Skipping it returned in
      // ~5ms for an unknown address against ~87ms for a known one — a 17x
      // difference anyone can measure with a stopwatch, no timing attack
      // required. Google-only accounts take this path too, because a distinct
      // 409 was itself a third way to confirm an address.
      await compareAgainstDummyHash();
      return invalid();
    }

    const matches = await user.comparePassword(password);
    if (!matches) return invalid();

    await rememberTimeZone(user, req.body?.timeZone);

    return res.status(200).json(authPayload(user));
  } catch (error) {
    console.error("Login error:", error);
    return res
      .status(500)
      .json({ success: false, message: "Internal server error" });
  }
};

/**
 * @desc   Sign in / sign up with a Google account
 * @route  POST /api/users/google-login
 * @access Public
 */
export const googleLogin = async (req, res) => {
  const { credential } = req.body ?? {};

  try {
    if (!process.env.GOOGLE_CLIENT_ID) {
      return res.status(503).json({
        success: false,
        message: "Google sign-in is not configured on this server.",
      });
    }

    const ticket = await client.verifyIdToken({
      idToken: credential,
      audience: process.env.GOOGLE_CLIENT_ID,
    });

    const payload = ticket.getPayload();
    const { email, name, sub, email_verified: emailVerified } = payload || {};

    if (!email || !sub) {
      return res
        .status(400)
        .json({ success: false, message: "Incomplete Google credentials" });
    }

    /**
     * Below, an existing password account is linked to this Google identity on
     * a matching email alone. Without this check that is an account takeover:
     * anyone running a Google Workspace domain can mint a genuinely
     * Google-signed token whose `email` claim is an address they do not own,
     * with `email_verified` false. Google's integration guidance says to
     * reject those, and this is exactly why.
     */
    if (emailVerified !== true) {
      return res.status(403).json({
        success: false,
        message: "That Google account's email address isn't verified.",
      });
    }

    let user = await UserModel.findOne({ email: normaliseEmail(email) });

    if (!user) {
      user = await UserModel.create({
        name: (name || email.split("@")[0]).slice(0, 80),
        email: normaliseEmail(email),
        dob: null,
        googleId: sub,
        // Google has already proven this address belongs to whoever just
        // signed in; asking them to confirm it again would be theatre.
        emailVerified: true,
        timeZone: normaliseTimeZone(req.body?.timeZone),
      });
    } else {
      // A Google account whose `sub` differs from the one we stored is a
      // different person on the same address — which happens when a Workspace
      // admin deletes a leaver and recreates the address for someone new.
      // Signing them in would hand over the original owner's data.
      if (user.googleId && user.googleId !== sub) {
        return res.status(403).json({
          success: false,
          message: "That Google account doesn't match this one.",
        });
      }

      if (!user.googleId) {
        /**
         * An existing password account on the same address.
         *
         * Linking the two unconditionally was an account-takeover path. Nobody
         * had to prove they owned an address to sign up with it, so an attacker
         * could register `victim@example.com`, wait, and the moment the real
         * owner signed in with Google the two documents became one — with the
         * attacker's password still on it, still working, now against the
         * victim's data.
         *
         * Who is the real owner here is not ambiguous. Google has
         * cryptographic proof of this address; an unverified password account
         * has none. So the Google identity takes the account, and the
         * unverified password is revoked in the same write.
         *
         * For the overwhelmingly common case — one person who signed up with a
         * password, never got round to confirming, and later clicks "Sign in
         * with Google" — this is seamless: it is their account either way, and
         * they simply stop having a password they had never confirmed. For an
         * attacker it is the end of their access.
         *
         * A password account that *is* verified is left alone: its owner has
         * proven the address too, so the two are linked as before.
         */
        if (!user.emailVerified) {
          console.warn(
            `🔐 Google sign-in claimed unverified password account ${user._id}; password revoked.`
          );
          user.password = undefined;
          // Every token minted for the old password is refused from here on:
          // `authMiddleware` rejects anything issued before this moment.
          user.passwordChangedAt = new Date();
        }

        user.googleId = sub;
        user.emailVerified = true;
        user.verifyTokenHash = null;
        user.verifyTokenExpiresAt = null;
        await user.save();
      } else if (!user.emailVerified) {
        // Already linked, so Google has vouched for it before; keep the flag
        // in step for accounts created before this field existed.
        user.emailVerified = true;
        await user.save();
      }
      await rememberTimeZone(user, req.body?.timeZone);
    }

    return res.status(200).json(authPayload(user));
  } catch (error) {
    console.error("Google login error:", error.message);
    return res.status(401).json({
      success: false,
      message: "Google login failed",
      error: process.env.NODE_ENV === "development" ? error.message : undefined,
    });
  }
};

// Only the hash of a reset token is stored, so the token in the emailed link is
// the single copy that can actually be used.
const hashToken = (token) =>
  crypto.createHash("sha256").update(String(token)).digest("hex");

/** Kept as a named alias so the reset code below still reads as it did. */
const hashResetToken = hashToken;

const VERIFY_TTL_MS = 24 * 60 * 60 * 1000; // a day

const verifyEmailHtml = (name, link) => `
  <div style="font-family: Arial, 'Helvetica Neue', Helvetica, sans-serif; background-color:#f4f4f7; padding:20px;">
    <div style="max-width:560px; margin:0 auto; background:#fff; border-radius:8px; overflow:hidden;">
      <div style="background:#9333ea; color:#fff; padding:20px;">
        <h1 style="margin:0; font-size:22px;">Frequency</h1>
      </div>
      <div style="padding:30px;">
        <h2 style="font-size:20px; color:#333; margin:0 0 12px;">Hi ${escapeHtml(name || "there")},</h2>
        <p style="font-size:16px; color:#555; line-height:1.5;">
          Confirm this is your email address and we'll start sending your birthday reminders here.
        </p>
        <p style="margin:28px 0;">
          <a href="${link}" style="background:#9333ea; color:#fff; padding:12px 22px; border-radius:8px; text-decoration:none; font-weight:600;">Confirm my email</a>
        </p>
        <p style="font-size:14px; color:#888; line-height:1.5;">
          This link works for 24 hours. If you didn't create a Frequency account,
          you can ignore this — nothing will be sent to you.
        </p>
      </div>
    </div>
  </div>`;

/**
 * Issues a fresh verification link and emails it.
 *
 * Never throws. A signup must not fail because the mail server is briefly
 * unreachable — the account exists, the user can ask for the link again, and
 * until they follow it the only thing they lose is reminder email.
 */
const sendVerificationEmail = async (user) => {
  if (!isEmailConfigured()) return false;

  const rawToken = crypto.randomBytes(32).toString("hex");
  user.verifyTokenHash = hashToken(rawToken);
  user.verifyTokenExpiresAt = new Date(Date.now() + VERIFY_TTL_MS);
  await user.save();

  const link = `${clientBaseUrl()}/verify-email/${rawToken}`;
  try {
    await sendMail({
      to: user.email,
      subject: "Confirm your email address",
      html: verifyEmailHtml(user.name, link),
    });
    return true;
  } catch (error) {
    console.error("Could not send the verification email:", error.message);
    return false;
  }
};

const resetEmailHtml = (name, link) => `
  <div style="font-family: Arial, 'Helvetica Neue', Helvetica, sans-serif; background-color: #f4f4f7; padding: 20px;">
    <div style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 8px; overflow: hidden;">
      <div style="background-color: #e91e63; color: #ffffff; padding: 20px; text-align: center;">
        <h1 style="margin: 0; font-size: 24px;">Frequency</h1>
      </div>
      <div style="padding: 30px;">
        <h2 style="font-size: 20px; color: #333;">Hey ${escapeHtml(
          name || "there"
        )},</h2>
        <p style="font-size: 16px; color: #555; line-height: 1.5;">
          We received a request to reset your Frequency password. Click the
          button below to choose a new one. This link expires in one hour.
        </p>
        <p style="text-align: center; margin: 32px 0;">
          <a href="${link}" style="background-color: #e91e63; color: #ffffff; padding: 14px 28px; border-radius: 6px; text-decoration: none; font-weight: bold; display: inline-block;">
            Reset my password
          </a>
        </p>
        <p style="font-size: 14px; color: #888; line-height: 1.5;">
          If you didn't ask for this, you can safely ignore this email — your
          password stays as it is.
        </p>
      </div>
    </div>
  </div>`;

/**
 * @desc   Email a password reset link
 * @route  POST /api/users/forgot-password
 * @access Public
 */
export const forgotPassword = async (req, res) => {
  // `req.body?.email`, because no parser matches an unexpected Content-Type
  // and `req.body` is then `undefined` — reading `.email` off it threw, and
  // the caller got "Internal server error" for sending the wrong header.
  const email = normaliseEmail(req.body?.email);

  // Always the same answer whether or not the account exists, so this endpoint
  // can't be used to find out who is registered.
  const genericOk = () =>
    res.status(200).json({
      success: true,
      message:
        "If an account exists for that email, a reset link is on its way.",
    });

  try {
    if (!email || !isValidEmail(email)) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid email address.",
      });
    }

    if (!isEmailConfigured()) {
      return res.status(503).json({
        success: false,
        message:
          "Password reset is unavailable because email is not configured on this server.",
      });
    }

    const user = await UserModel.findOne({ email });
    if (!user) return genericOk();

    const rawToken = crypto.randomBytes(32).toString("hex");
    user.resetTokenHash = hashResetToken(rawToken);
    user.resetTokenExpiresAt = new Date(Date.now() + RESET_TTL_MS);
    // The pre-save hook only re-hashes when `password` itself changed, so
    // saving here leaves the existing password untouched.
    await user.save();

    const link = `${clientBaseUrl()}/reset-password/${rawToken}`;

    try {
      await sendMail({
        to: user.email,
        subject: "Reset your Frequency password",
        html: resetEmailHtml(user.name, link),
      });
    } catch (mailError) {
      // Don't leave a live token behind if the email never went out.
      user.resetTokenHash = null;
      user.resetTokenExpiresAt = null;
      await user.save();

      console.error("Failed to send reset email:", mailError.message);
      return res.status(502).json({
        success: false,
        message: "We couldn't send the reset email. Please try again later.",
      });
    }

    return genericOk();
  } catch (error) {
    console.error("Forgot password error:", error);
    return res
      .status(500)
      .json({ success: false, message: "Internal server error" });
  }
};

/**
 * @desc   Set a new password using a reset token
 * @route  POST /api/users/reset-password/:token
 * @access Public
 */
export const resetPassword = async (req, res) => {
  const { token } = req.params;
  const { password } = req.body;

  try {
    if (!token || !password) {
      return res.status(400).json({
        success: false,
        message: "A reset token and a new password are required.",
      });
    }

    const passwordProblem = describePasswordProblem(password);
    if (passwordProblem) {
      return res
        .status(400)
        .json({ success: false, message: passwordProblem });
    }

    // Matching on the hash and the expiry together means an expired token is
    // simply no longer found.
    const user = await UserModel.findOne({
      resetTokenHash: hashResetToken(token),
      resetTokenExpiresAt: { $gt: new Date() },
    }).select("+password +resetTokenHash +resetTokenExpiresAt");

    if (!user) {
      return res.status(400).json({
        success: false,
        message:
          "This reset link is invalid or has expired. Please request a new one.",
      });
    }

    user.password = password; // hashed by the pre-save hook
    // Single use: clear the token so the same link can't be replayed.
    user.resetTokenHash = null;
    user.resetTokenExpiresAt = null;
    await user.save();

    // Signing them straight in saves a redundant trip through the login form.
    return res.status(200).json(authPayload(user));
  } catch (error) {
    console.error("Reset password error:", error);
    return res
      .status(500)
      .json({ success: false, message: "Internal server error" });
  }
};

/**
 * @desc   Current signed-in user
 * @route  GET /api/users/me
 * @access Private
 */
export const getMe = async (req, res) => {
  try {
    // `+password` only so its *presence* can be reported; the value is deleted
    // from the object below and never leaves this function.
    const user = await UserModel.findById(req.user.id).select(
      `${SAFE_USER_PROJECTION} +password`
    );

    if (!user) {
      return res
        .status(404)
        .json({ success: false, message: "User not found" });
    }

    const profile = user.toObject();
    profile.hasPassword = Boolean(profile.password);
    delete profile.password;

    res.status(200).json({ success: true, user: profile });
  } catch (error) {
    console.error("Error fetching profile:", error);
    res.status(500).json({ success: false, message: "Server error" });
  }
};

/**
 * @desc   Update the signed-in user's date of birth
 * @route  PUT /api/users/dob
 * @access Private
 */
export const updateDob = async (req, res) => {
  try {
    const { dob } = req.body ?? {};

    if (!dob) {
      return res.status(400).json({ message: "Date of birth is required" });
    }

    const dobResult = parseDob(dob);
    if (dobResult.error) {
      return res.status(400).json({ message: dobResult.error });
    }

    const updatedUser = await UserModel.findByIdAndUpdate(
      req.user.id,
      { dob: dobResult.value },
      {
        returnDocument: "after",
        // Every other update on this model validates; this one did not, so a
        // value the schema would refuse could still be written here. The
        // `parseDob` guard above covers today's cases, but the model is meant
        // to be the last word on what is storable.
        runValidators: true,
        select: SAFE_USER_PROJECTION,
      }
    );

    if (!updatedUser) {
      return res.status(404).json({ message: "User not found" });
    }

    return res.json({
      message: "Date of birth updated successfully",
      user: updatedUser,
    });
  } catch (error) {
    console.error("Error updating DOB:", error);
    return res.status(500).json({ message: "Server error" });
  }
};

/**
 * @desc   Confirm an email address from the link we sent
 * @route  POST /api/users/verify-email/:token
 * @access Public — the token in the path is the authorisation
 */
export const verifyEmail = async (req, res) => {
  try {
    const token = String(req.params.token || "");
    if (!token) {
      return res
        .status(400)
        .json({ success: false, message: "That link is missing its code." });
    }

    // Matched together with the expiry, so an expired token is simply not
    // found rather than being found and then refused — the two cases are
    // indistinguishable to a caller either way, and this one is a single read.
    const user = await UserModel.findOne({
      verifyTokenHash: hashToken(token),
      verifyTokenExpiresAt: { $gt: new Date() },
    }).select("+verifyTokenHash +verifyTokenExpiresAt");

    if (!user) {
      return res.status(400).json({
        success: false,
        message:
          "This confirmation link is invalid or has expired. Sign in and ask for a new one.",
      });
    }

    user.emailVerified = true;
    // Single use: the link cannot be replayed from a browser history or a
    // forwarded message.
    user.verifyTokenHash = null;
    user.verifyTokenExpiresAt = null;
    await user.save();

    return res.status(200).json({
      success: true,
      message: "Thanks — your email address is confirmed.",
      user: { id: user._id, email: user.email, emailVerified: true },
    });
  } catch (error) {
    console.error("Verify email error:", error);
    return res
      .status(500)
      .json({ success: false, message: "Internal server error" });
  }
};

/**
 * @desc   Send the confirmation link again
 * @route  POST /api/users/resend-verification
 * @access Private
 */
export const resendVerification = async (req, res) => {
  try {
    const user = await UserModel.findById(req.user.id).select(
      "+verifyTokenHash +verifyTokenExpiresAt"
    );
    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    if (user.emailVerified) {
      return res.status(200).json({
        success: true,
        message: "That address is already confirmed.",
      });
    }

    if (!isEmailConfigured()) {
      return res.status(503).json({
        success: false,
        message: "Email isn't configured on this server yet.",
      });
    }

    const sent = await sendVerificationEmail(user);
    return res.status(sent ? 200 : 502).json({
      success: sent,
      message: sent
        ? "Confirmation link sent. Check your inbox."
        : "We couldn't send that just now. Please try again shortly.",
    });
  } catch (error) {
    console.error("Resend verification error:", error);
    return res
      .status(500)
      .json({ success: false, message: "Internal server error" });
  }
};
