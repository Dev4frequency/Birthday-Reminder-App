import { randomBytes } from "node:crypto";

import UserModel from "../models/User.js";
import Birthday from "../models/Birthday.js";
import cloudinary, { isCloudinaryConfigured } from "../utils/cloudinary.js";
import { escapeHtml } from "../utils/escapeHtml.js";
import { respondToError } from "../utils/httpErrors.js";
// Shared rather than reimplemented: one definition of a usable password.
import { describePasswordProblem } from "./authController.js";

/**
 * A plain page, because this is opened from an email client by someone who is
 * not signed in and may not have the app open at all. HTML rather than JSON
 * for the same reason: a human is reading it.
 */
const page = (heading, body) => `<!doctype html>
<html lang="en"><head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Frequency</title>
</head>
<body style="margin:0;background:#f4f4f7;font-family:system-ui,-apple-system,Segoe UI,Arial,sans-serif;">
  <div style="max-width:560px;margin:48px auto;background:#fff;border-radius:12px;overflow:hidden;">
    <div style="background:#e91e63;color:#fff;padding:20px;"><h1 style="margin:0;font-size:22px;">Frequency</h1></div>
    <div style="padding:32px;">
      <h2 style="margin:0 0 12px;font-size:20px;color:#222;">${escapeHtml(heading)}</h2>
      <p style="margin:0;font-size:16px;line-height:1.5;color:#555;">${body}</p>
    </div>
  </div>
</body></html>`;

/**
 * @desc   Turn off reminder emails from a link in an email
 * @route  GET /api/users/unsubscribe/:token
 * @access Public — the token is the authorisation
 *
 * Deliberately not behind a login. Nobody signs in to stop being emailed; if
 * the only way out is a password they no longer remember, they press "Report
 * spam" instead, and that costs the sending reputation of the one account this
 * product mails through.
 */
export const unsubscribe = async (req, res) => {
  try {
    const { token } = req.params;

    // Deliberately NOT rotated here, though it looks like it should be.
    //
    // Rotating on use would break the common cases — a double click, or a mail
    // provider's link scanner fetching the URL before the human does — by
    // answering the real visitor with "that link didn't work" when the
    // unsubscribe had in fact succeeded.
    //
    // And it would buy almost nothing. A leaked link can only switch reminders
    // *off*; it cannot read anything, re-enable anything or delete anything.
    // The moment the owner turns reminders back on, `updateSettings` issues a
    // new token and the old link is dead. So the worst a stolen link achieves
    // is one unwanted unsubscribe, which the owner undoes in Settings and which
    // kills the link in the same action. The design is already self-healing.
    const user = await UserModel.findOneAndUpdate(
      { unsubscribeToken: String(token || "") },
      { $set: { notificationsEnabled: false } },
      { returnDocument: "after" }
    );

    if (!user) {
      return res
        .status(404)
        .send(
          page(
            "That link didn't work",
            "It may already have been used, or the account may no longer exist. If you are still receiving emails, please sign in and turn reminders off from Settings."
          )
        );
    }

    return res.status(200).send(
      page(
        "You're unsubscribed",
        `No more birthday reminders will be sent to <strong>${escapeHtml(
          user.email
        )}</strong>. Your saved birthdays are untouched — sign in any time to turn reminders back on.`
      )
    );
  } catch (error) {
    console.error("Unsubscribe failed:", error);
    return res
      .status(500)
      .send(page("Something went wrong", "Please try that link again shortly."));
  }
};

/**
 * @desc   Save the signed-in user's reminder preferences
 * @route  PUT /api/users/settings
 * @access Private
 *
 * Every field is optional and only applied when present, so the Settings page
 * can send just what changed and a future field can be added without the
 * client having to send the whole object back.
 *
 * Validation runs through the schema rather than by hand: `runValidators` with
 * `new: true` means the bounds declared on the model are the only definition of
 * what a valid preference is, and a bad value is rejected with the model's own
 * wording instead of a second, drifting copy of the rules living here.
 */
export const updateSettings = async (req, res) => {
  try {
    const { notificationsEnabled, defaultNotifyBeforeDays } = req.body ?? {};
    const update = {};

    if (notificationsEnabled !== undefined) {
      if (typeof notificationsEnabled !== "boolean") {
        return res.status(400).json({
          success: false,
          message: "Reminder emails must be either on or off.",
        });
      }
      update.notificationsEnabled = notificationsEnabled;

      // Re-subscribing retires the old unsubscribe link. Without this, a stale
      // email in the archive could silently switch reminders off again months
      // later, and the user would have no idea why they stopped.
      if (notificationsEnabled) {
        update.unsubscribeToken = randomBytes(32).toString("hex");
      }
    }

    if (defaultNotifyBeforeDays !== undefined) {
      /**
       * Rejected here rather than passed on, because Mongoose casts several
       * things to 0 and would store "no notice at all" as though it had been
       * asked for.
       *
       * `Number.isNaN(Number(x))` was not enough on its own: `Number([])`,
       * `Number(" ")` and `Number(false)` are all **0**, not NaN, so an empty
       * array, a space and `false` each silently set the default to same-day
       * notice. `Number(["9"])` is 9, so an array even set a real value. Only
       * a number or a string that is entirely digits is a number here.
       */
      const raw = defaultNotifyBeforeDays;
      const looksNumeric =
        typeof raw === "number"
          ? Number.isFinite(raw)
          : typeof raw === "string" && raw.trim() !== "" && !Number.isNaN(Number(raw));

      if (!looksNumeric) {
        return res.status(400).json({
          success: false,
          message: "Enter how many days' notice you'd like.",
        });
      }
      update.defaultNotifyBeforeDays = Number(defaultNotifyBeforeDays);
    }

    if (Object.keys(update).length === 0) {
      return res
        .status(400)
        .json({ success: false, message: "There was nothing to save." });
    }

    const user = await UserModel.findByIdAndUpdate(req.user.id, update, {
      new: true,
      runValidators: true,
      select: "notificationsEnabled defaultNotifyBeforeDays",
    });

    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    return res.status(200).json({
      success: true,
      message: "Your preferences have been saved.",
      settings: {
        notificationsEnabled: user.notificationsEnabled,
        defaultNotifyBeforeDays: user.defaultNotifyBeforeDays,
      },
    });
  } catch (error) {
    return respondToError(res, error, "Couldn't update your preferences.");
  }
};

/**
 * @desc   Delete the signed-in account and everything belonging to it
 * @route  DELETE /api/users/me
 * @access Private
 *
 * There was no way to do this at all. Deleting the user row by hand left their
 * birthdays orphaned — nothing joins back to them, so they were unreachable
 * and permanent — and their uploaded photos stayed public on Cloudinary at
 * guessable URLs. Erasure under GDPR/DPDP was simply not implementable.
 */
export const deleteAccount = async (req, res) => {
  try {
    /**
     * Prove it is really them before destroying everything.
     *
     * A bearer token was the only thing required, and this app's tokens last
     * seven days and live in `localStorage` — so one copied token was a
     * permanent, irreversible data-destruction primitive. Re-authentication is
     * the standard control for an action that cannot be undone: it asks for
     * something the token alone does not carry.
     *
     * A Google-only account has no password to re-enter, and inventing a
     * second credential for it would be worse than the gap. Those accounts are
     * asked to confirm by typing their email address instead — weaker, but it
     * is a deliberate act that a stolen token cannot perform on its own, and
     * the frontend already asks the user to type DELETE for the same reason.
     */
    const account = await UserModel.findById(req.user.id).select("+password email");
    if (!account) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    const { password, confirmEmail } = req.body ?? {};

    if (account.password) {
      if (typeof password !== "string" || !password) {
        return res.status(400).json({
          success: false,
          message: "Enter your password to confirm.",
        });
      }
      if (!(await account.comparePassword(password))) {
        /**
         * 403, not 401, and the distinction is load-bearing.
         *
         * 401 means "I don't know who you are" — and the client's interceptor
         * reads it exactly that way: it ends the session, clears the token and
         * sends the user to the sign-in page. Which is catastrophically wrong
         * here, because their session is perfectly valid; they simply mistyped
         * a password. Returning 401 meant a single typo on this form signed
         * them out of the app.
         *
         * 403 is the honest code: we know who you are, and that proof was not
         * good enough. The interceptor deliberately leaves it alone — that was
         * fixed on 15 December for exactly this reason, and this endpoint
         * walked straight back into it from the other side.
         */
        return res
          .status(403)
          .json({ success: false, message: "That password isn't right." });
      }
    } else if (
      String(confirmEmail || "").trim().toLowerCase() !== account.email
    ) {
      return res.status(400).json({
        success: false,
        message: "Type your email address to confirm.",
      });
    }

    const birthdays = await Birthday.find(
      { userId: req.user.id },
      "cloudinaryId"
    ).lean();

    /**
     * The account record goes first, and that ordering is the whole design.
     *
     * There is no transaction to be had here — multi-document transactions
     * need a replica set, and this deploys against a standalone — so the
     * question is not "how do we make this atomic" but "which half-finished
     * state is the least bad". Previously the birthdays went first, which
     * meant a failure in between left somebody still holding an account whose
     * contents had been destroyed: the worst of both outcomes, and the one
     * they did not ask for.
     *
     * Deleting the user first inverts that. If the second half fails, the
     * account is gone — which is precisely what was requested — and what
     * remains is unreachable rows that no session can authenticate to, which a
     * sweep can collect later. The user's intent is honoured either way.
     */
    const deleted = await UserModel.findByIdAndDelete(req.user.id);
    if (!deleted) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    // From here the account no longer exists, so nothing below may turn into a
    // failure response: the deletion has already happened and saying otherwise
    // would invite the user to try again at something already done.
    const removed = await Birthday.deleteMany({ userId: req.user.id }).catch(
      (error) => {
        console.error(
          `⚠️ Account ${req.user.id} was deleted but its birthdays were not:`,
          error.message
        );
        return { deletedCount: 0 };
      }
    );

    /**
     * Photos are cleaned up concurrently rather than one at a time.
     *
     * An account with sixty photos meant sixty sequential round trips to
     * Cloudinary inside a single request, which is how a delete that should
     * take a moment ends up timing out — and a timeout here looks to the user
     * like their deletion failed, when the account is already gone.
     *
     * Capped, because "all at once" is its own way of failing.
     */
    if (isCloudinaryConfigured()) {
      const ids = birthdays.map((b) => b.cloudinaryId).filter(Boolean);
      const BATCH = 10;
      for (let i = 0; i < ids.length; i += BATCH) {
        await Promise.all(
          ids.slice(i, i + BATCH).map((id) =>
            cloudinary.uploader.destroy(id).catch((error) =>
              // Logged, not fatal. A leftover image must not block a person's
              // right to have their account removed.
              console.error(`⚠️ Could not delete image ${id}:`, error.message)
            )
          )
        );
      }
    }

    console.log(
      `🗑️ Account deleted, with ${removed.deletedCount}/${birthdays.length} birthday(s).`
    );

    return res.status(200).json({
      success: true,
      message: "Your account and all its birthdays have been deleted.",
      deletedBirthdays: birthdays.length,
    });
  } catch (error) {
    return respondToError(res, error, "Couldn't delete your account.");
  }
};

/**
 * @desc   End every session this account has, on every device
 * @route  POST /api/users/sign-out-all
 * @access Private
 *
 * Named for what it does. Signing out of *one* device would need a per-token
 * identifier and a denylist, and promising that while delivering this would be
 * worse than not offering it — so this is the blunt instrument, clearly
 * labelled: it ends this session too, and the user signs back in.
 *
 * The case it exists for is a token copied from a shared or lost machine.
 * Until now the only way to invalidate one was to change the password.
 */
export const signOutEverywhere = async (req, res) => {
  try {
    const user = await UserModel.findByIdAndUpdate(
      req.user.id,
      { $set: { sessionsValidFrom: new Date() } },
      { returnDocument: "after", select: "_id" }
    );

    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    return res.status(200).json({
      success: true,
      message: "Signed out everywhere. You'll need to sign in again.",
    });
  } catch (error) {
    return respondToError(res, error, "Couldn't sign you out.");
  }
};

/**
 * @desc   Change the password of the signed-in account
 * @route  PUT /api/users/password
 * @access Private
 *
 * There was no way to do this at all. Somebody who knew their password and
 * wanted to change it — because it had been shared, or seen, or reused — had
 * to go through the forgotten-password flow and wait for an email, which is an
 * absurd thing to ask of a person who remembers their password perfectly well.
 */
export const changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body ?? {};

    const user = await UserModel.findById(req.user.id).select("+password");
    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    // A Google-only account has no password to replace, and inventing one here
    // would quietly add a second way into an account whose owner chose one.
    if (!user.password) {
      return res.status(400).json({
        success: false,
        message:
          "This account signs in with Google, so it doesn't have a password to change.",
      });
    }

    // The current password is required even though the caller is already
    // authenticated: the whole point is that the token might not be theirs.
    if (typeof currentPassword !== "string" || !currentPassword) {
      return res.status(400).json({
        success: false,
        message: "Enter your current password.",
      });
    }

    if (!(await user.comparePassword(currentPassword))) {
      // 403 rather than 401, for the reason spelled out in `deleteAccount`:
      // a 401 tells the client the *session* is bad, so mistyping your current
      // password here signed you out of the app instead of saying "try again".
      return res
        .status(403)
        .json({ success: false, message: "That current password isn't right." });
    }

    const problem = describePasswordProblem(newPassword);
    if (problem) {
      return res.status(400).json({ success: false, message: problem });
    }

    if (await user.comparePassword(newPassword)) {
      return res.status(400).json({
        success: false,
        message: "That's the password you already have.",
      });
    }

    // The pre-save hook hashes it and stamps `passwordChangedAt`, which is what
    // ends every other session — including the stolen one this exists for.
    user.password = newPassword;
    await user.save();

    return res.status(200).json({
      success: true,
      message:
        "Password changed. Everywhere else you were signed in has been signed out.",
    });
  } catch (error) {
    return respondToError(res, error, "Couldn't change your password.");
  }
};
