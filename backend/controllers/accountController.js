import { randomBytes } from "node:crypto";

import UserModel from "../models/User.js";
import Birthday from "../models/Birthday.js";
import cloudinary, { isCloudinaryConfigured } from "../utils/cloudinary.js";
import { escapeHtml } from "../utils/escapeHtml.js";
import { respondToError } from "../utils/httpErrors.js";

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
      // Rejected here rather than passed on, because Mongoose casts "" and null
      // to 0 and would store "no notice at all" as though it were asked for.
      if (
        defaultNotifyBeforeDays === "" ||
        defaultNotifyBeforeDays === null ||
        Number.isNaN(Number(defaultNotifyBeforeDays))
      ) {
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
    const birthdays = await Birthday.find(
      { userId: req.user.id },
      "cloudinaryId"
    ).lean();

    // Photos first: if this half fails we would rather retry a delete than
    // leave orphaned images with no record of which account owned them.
    if (isCloudinaryConfigured()) {
      for (const birthday of birthdays) {
        if (!birthday.cloudinaryId) continue;
        try {
          await cloudinary.uploader.destroy(birthday.cloudinaryId);
        } catch (error) {
          // Logged, not fatal. A leftover image must not block a person's
          // right to have their account removed.
          console.error(
            `⚠️ Could not delete image ${birthday.cloudinaryId}:`,
            error.message
          );
        }
      }
    }

    await Birthday.deleteMany({ userId: req.user.id });
    const deleted = await UserModel.findByIdAndDelete(req.user.id);

    if (!deleted) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    console.log(`🗑️ Account deleted, with ${birthdays.length} birthday(s).`);

    return res.status(200).json({
      success: true,
      message: "Your account and all its birthdays have been deleted.",
      deletedBirthdays: birthdays.length,
    });
  } catch (error) {
    return respondToError(res, error, "Couldn't delete your account.");
  }
};
