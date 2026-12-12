// jobs/cronJob.js
import dotenv from "dotenv";
import Birthday from "../models/Birthday.js";
import User from "../models/User.js";
import connectDB from "../config/db.js";
import { isEmailConfigured, sendMail } from "../utils/mailer.js";

dotenv.config();

/** Today at midnight UTC. Birthdates are stored as UTC midnight, so every
 *  comparison in this job stays in UTC and ignores the server's timezone. */
const startOfTodayUTC = () => {
  const now = new Date();
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  );
};

/** `yyyy-mm-dd`, used to record which day a user was last emailed. */
const dateKey = (date) => date.toISOString().slice(0, 10);

/**
 * The day we should warn about a birthday falling in `year`: the birthday
 * itself, shifted back by `daysBefore`.
 *
 * 29 February is deliberately left to `Date.UTC` to normalise — in a common
 * year it rolls to 1 March, which is the same convention the frontend uses in
 * `utils/dates.js`.
 */
const reminderDayFor = (birthDate, year, daysBefore) => {
  const occurrence = new Date(
    Date.UTC(year, birthDate.getUTCMonth(), birthDate.getUTCDate())
  );
  occurrence.setUTCDate(occurrence.getUTCDate() - daysBefore);
  return occurrence;
};

/**
 * Is today the day we should warn this user about this birthday?
 * `notifyBeforeDays` is per-birthday, so the reminder day is the birthday
 * shifted back by that many days.
 *
 * Both this year's and next year's occurrence are checked, because subtracting
 * the lead time can push the reminder into the previous calendar year. Testing
 * only the current year silently lost every January birthday: on 31 Dec 2026 a
 * 1 Jan birthday was compared against 31 Dec 2025, and on 1 Jan 2027 against
 * 31 Dec 2026 — so it never matched, in any year. The larger the lead time the
 * more of January disappeared, and nothing anywhere reported it.
 */
export const isReminderDueToday = (birthday, todayUTC) => {
  if (!birthday.birthdate) return false;

  const birthDate = new Date(birthday.birthdate);
  if (Number.isNaN(birthDate.getTime())) return false;

  const daysBefore = Number(birthday.notifyBeforeDays ?? 1);
  if (!Number.isFinite(daysBefore) || daysBefore < 0) return false;

  const thisYear = todayUTC.getUTCFullYear();
  return [thisYear, thisYear + 1].some(
    (year) =>
      reminderDayFor(birthDate, year, daysBefore).getTime() ===
      todayUTC.getTime()
  );
};

/**
 * Collects today's due birthdays into one entry per user, so each user gets a
 * single email covering all of them.
 *
 * Skips any birthday already announced today. That check used to live on the
 * user as one `reminderSentOn` flag, which meant the first reminder of the day
 * marked the whole user as done: if a friend and your mother shared a reminder
 * day, you heard about one of them and never about the other, because by the
 * next run that reminder date had passed. The ledger is per birthday now.
 */
export const groupDueBirthdays = (birthdays, todayUTC, todayKey, force) => {
  const dueByUser = new Map();

  for (const birthday of birthdays) {
    if (!isReminderDueToday(birthday, todayUTC)) continue;
    if (!force && birthday.lastNotifiedOn === todayKey) continue;

    const key = String(birthday.userId);
    if (!dueByUser.has(key)) {
      dueByUser.set(key, { userId: birthday.userId, reminders: [] });
    }
    dueByUser.get(key).reminders.push({
      id: birthday._id,
      name: birthday.name,
      daysBefore: birthday.notifyBeforeDays ?? 1,
    });
  }

  return dueByUser;
};

const describeLeadTime = (daysBefore) => {
  if (daysBefore <= 0) return "is <strong>today</strong>!";
  if (daysBefore === 1) return "is <strong>tomorrow</strong>!";
  return `is in <strong>${daysBefore} days</strong>!`;
};

const buildEmailHtml = (user, reminders) => {
  const reminderListHtml = reminders
    .map(
      (r) =>
        `<div style="background-color: #ffffff; border-left: 4px solid #e91e63; padding: 15px; margin-bottom: 10px; border-radius: 4px;">
                        <p style="margin: 0; font-size: 16px; color: #333;">
                            <strong>${
                              r.name
                            }</strong>'s birthday ${describeLeadTime(
          r.daysBefore
        )}
                        </p>
                    </div>`
    )
    .join("");

  return `
                    <div style="font-family: Arial, 'Helvetica Neue', Helvetica, sans-serif; background-color: #f4f4f7; padding: 20px; text-align: center;">
                        <div style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 8px; overflow: hidden;">
                            <div style="background-color: #e91e63; color: #ffffff; padding: 20px;">
                                <h1 style="margin: 0; font-size: 24px;">Frequency</h1>
                            </div>
                            <div style="padding: 30px; text-align: left;">
                                <h2 style="font-size: 20px; color: #333;">Hey ${
                                  user.name || "there"
                                },</h2>
                                <p style="font-size: 16px; color: #555; line-height: 1.5;">
                                    Here are your friendly birthday reminders for today:
                                </p>
                                <div style="margin-top: 20px;">
                                    ${reminderListHtml}
                                </div>
                                <p style="font-size: 16px; color: #555; line-height: 1.5; margin-top: 30px;">
                                    Have a great day!
                                </p>
                            </div>
                            <div style="background-color: #f4f4f7; padding: 20px; font-size: 12px; color: #888;">
                                <p style="margin: 0;">You received this email because you use Frequency.</p>
                                <p style="margin: 5px 0 0 0;">&copy; ${new Date().getFullYear()} Frequency. All rights reserved.</p>
                            </div>
                        </div>
                    </div>`;
};

/**
 * Emails every user who has a birthday reminder due today — one email per user
 * covering all of their due birthdays.
 *
 * Pass `{ force: true }` to re-send even to users already emailed today.
 */
export const runBirthdayReminders = async ({ force = false } = {}) => {
  console.log("⏰ Starting birthday reminder job...");

  if (!isEmailConfigured()) {
    console.error("❌ Email configuration is missing.");
    return { success: false, message: "Email configuration missing." };
  }

  const status = {
    success: true,
    message: "Job finished.",
    sent: 0,
    failed: 0,
    skipped: 0,
  };

  try {
    await connectDB();
    console.log("🗄️ Database connected for cron job.");

    const todayUTC = startOfTodayUTC();
    const todayKey = dateKey(todayUTC);

    // One query for all birthdays, then group the due ones by user. The old
    // version loaded every user and ran a separate Birthday query per user —
    // fine for ten users, N+1 round trips for a thousand.
    const birthdays = await Birthday.find(
      {},
      "userId name birthdate notifyBeforeDays lastNotifiedOn"
    ).lean();

    const dueByUser = groupDueBirthdays(birthdays, todayUTC, todayKey, force);

    if (dueByUser.size === 0) {
      console.log("📭 No reminders due today.");
      return { ...status, message: "No reminders due today." };
    }

    // A second query, for only the users who actually need an email.
    const userIds = [...dueByUser.values()].map((entry) => entry.userId);
    const users = await User.find({ _id: { $in: userIds } }, "name email").lean();

    for (const user of users) {
      const entry = dueByUser.get(String(user._id));
      if (!entry) continue;

      // Claim these birthdays before sending, in one conditional write. Two
      // overlapping runs — a scheduler retry after a timeout, say — would
      // otherwise both read "not sent yet" and both email. Whichever run wins
      // the write sends; the other sees nothing left to claim and stands down.
      let claimed = entry.reminders;
      if (!force) {
        const ids = entry.reminders.map((r) => r.id);
        const claim = await Birthday.updateMany(
          { _id: { $in: ids }, lastNotifiedOn: { $ne: todayKey } },
          { $set: { lastNotifiedOn: todayKey } }
        );

        if (claim.modifiedCount === 0) {
          console.log(`⏭️  ${user.email} already notified today; skipping.`);
          status.skipped++;
          continue;
        }

        // Re-read so the email lists exactly what this run claimed, never a
        // birthday another run is already emailing about.
        const mine = await Birthday.find(
          { _id: { $in: ids }, lastNotifiedOn: todayKey },
          "_id"
        ).lean();
        const mineIds = new Set(mine.map((b) => String(b._id)));
        claimed = entry.reminders.filter((r) => mineIds.has(String(r.id)));
      }

      if (claimed.length === 0) {
        status.skipped++;
        continue;
      }

      try {
        await sendMail({
          to: user.email,
          subject: `🎉 You have ${claimed.length} birthday reminder(s) today!`,
          html: buildEmailHtml(user, claimed),
        });

        await User.updateOne(
          { _id: user._id },
          { $set: { reminderSentOn: todayKey } }
        );

        console.log(`👍 Email sent successfully to ${user.email}.`);
        status.sent++;
      } catch (emailError) {
        console.error(
          `❌ Failed to send email to ${user.email}:`,
          emailError.message
        );

        // Release the claim so a later run retries today rather than marking
        // these as delivered when nothing arrived.
        if (!force) {
          await Birthday.updateMany(
            { _id: { $in: claimed.map((r) => r.id) } },
            { $set: { lastNotifiedOn: null } }
          ).catch((rollbackError) =>
            console.error(
              "❌ Could not release the reminder claim:",
              rollbackError.message
            )
          );
        }

        status.failed++;
      }
    }
  } catch (error) {
    console.error("❌ A critical error occurred in the reminder job:", error);
    // Keep the per-user counters — they describe work that really happened
    // before the failure.
    status.success = false;
    status.message = error.message;
  }

  // A send that threw is a failure, not a footnote. Previously only the outer
  // catch could clear this flag, so a revoked mail password produced
  // `sent: 0, failed: 300, success: true` and an HTTP 200 — the scheduler's
  // health check stayed green while every reminder silently died.
  if (status.success && status.failed > 0) {
    status.success = false;
    status.message = `${status.failed} reminder email(s) failed to send.`;
  }

  console.log(
    `📊 Job summary: ${status.sent} sent, ${status.failed} failed, ${status.skipped} skipped.`
  );
  return status;
};
