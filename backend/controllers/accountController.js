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

    const user = await UserModel.findOneAndUpdate(
      { unsubscribeToken: String(token || "") },
      { $set: { notificationsEnabled: false } },
      { new: true }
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
 * @desc   Turn reminder emails back on
 * @route  POST /api/users/notifications
 * @access Private
 */
export const setNotifications = async (req, res) => {
  try {
    const { enabled } = req.body;

    if (typeof enabled !== "boolean") {
      return res
        .status(400)
        .json({ success: false, message: "`enabled` must be true or false." });
    }

    const update = { notificationsEnabled: enabled };

    // Re-subscribing retires the old unsubscribe link. Without this, a stale
    // email in the archive could silently switch reminders off again months
    // later, and the user would have no idea why they stopped.
    if (enabled) {
      const { randomBytes } = await import("node:crypto");
      update.unsubscribeToken = randomBytes(32).toString("hex");
    }

    const user = await UserModel.findByIdAndUpdate(req.user.id, update, {
      new: true,
      select: "notificationsEnabled",
    });

    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    return res.status(200).json({
      success: true,
      notificationsEnabled: user.notificationsEnabled,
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
