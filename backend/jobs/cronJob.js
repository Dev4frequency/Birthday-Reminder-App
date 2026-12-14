// jobs/cronJob.js
import dotenv from "dotenv";
import Birthday from "../models/Birthday.js";
import User from "../models/User.js";
import connectDB from "../config/db.js";
import {
  apiBaseUrl,
  isEmailConfigured,
  sendMail,
} from "../utils/mailer.js";
import { escapeHtml } from "../utils/escapeHtml.js";
import {
  isReminderHourNow,
  startOfZonedDayUTC,
  zonedDateAndHour,
} from "../utils/timezone.js";

dotenv.config();

/** `yyyy-mm-dd`, used to record which day a birthday was last announced. */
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
 * Which of one user's birthdays should be announced on their `todayUTC`.
 *
 * "Today" is now a per-user value — midnight in *their* zone — so this works on
 * one user's birthdays at a time rather than the whole collection at once.
 *
 * Birthdays already announced today are skipped. That check used to live on the
 * user as one `reminderSentOn` flag, which meant the first reminder of the day
 * marked the whole user as done: if a friend and your mother shared a reminder
 * day, you heard about one of them and never about the other, because by the
 * next run that reminder date had passed. The ledger is per birthday now.
 */
export const dueBirthdaysFor = (birthdays, todayUTC, todayKey, force) =>
  birthdays
    .filter((birthday) => isReminderDueToday(birthday, todayUTC))
    .filter((birthday) => force || birthday.lastNotifiedOn !== todayKey)
    .map((birthday) => ({
      id: birthday._id,
      name: birthday.name,
      daysBefore: birthday.notifyBeforeDays ?? 1,
    }));

/**
 * The users for whom it is currently their chosen reminder hour, in their own
 * zone. The job runs every hour and each user matches exactly one of those runs
 * per day, which is what makes a single worldwide schedule correct.
 *
 * `force` bypasses the clock entirely, for manual triggers and testing.
 */
export const usersDueNow = (users, instant, force) =>
  users.filter(
    (user) =>
      force || isReminderHourNow(instant, user.timeZone, user.reminderHour)
  );

const describeLeadTime = (daysBefore) => {
  if (daysBefore <= 0) return "is <strong>today</strong>!";
  if (daysBefore === 1) return "is <strong>tomorrow</strong>!";
  return `is in <strong>${daysBefore} days</strong>!`;
};

const unsubscribeUrl = (user) =>
  `${apiBaseUrl()}/api/users/unsubscribe/${user.unsubscribeToken}`;

const buildEmailHtml = (user, reminders) => {
  const reminderListHtml = reminders
    .map(
      (r) =>
        `<div style="background-color: #ffffff; border-left: 4px solid #e91e63; padding: 15px; margin-bottom: 10px; border-radius: 4px;">
                        <p style="margin: 0; font-size: 16px; color: #333;">
                            <strong>${escapeHtml(
                              r.name
                            )}</strong>'s birthday ${describeLeadTime(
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
                                <h2 style="font-size: 20px; color: #333;">Hey ${escapeHtml(
                                  user.name || "there"
                                )},</h2>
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
                                <p style="margin: 5px 0 0 0;">
                                    <a href="${unsubscribeUrl(user)}" style="color: #888;">Unsubscribe from birthday reminders</a>
                                </p>
                                <p style="margin: 5px 0 0 0;">&copy; ${new Date().getFullYear()} Frequency. All rights reserved.</p>
                            </div>
                        </div>
                    </div>`;
};

/**
 * Emails every user whose local clock has just reached their reminder hour and
 * who has a birthday due on their local today — one email per user covering
 * all of their due birthdays.
 *
 * Intended to run **hourly**. Each user matches exactly one run per day, the
 * one where it is their own morning; a daily run cannot be right for more than
 * a single zone.
 *
 * Pass `{ force: true }` to ignore both the clock and the per-birthday ledger,
 * which is only useful for manual triggers and testing.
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

    const now = new Date();

    // Users first, not birthdays. Only the users whose local clock has just
    // reached their reminder hour can possibly need an email this run, and
    // that is a small slice of the table — roughly a twenty-fourth of it.
    //
    // The hour has to be worked out in JS because "is it 9am where they live"
    // depends on the zone's current daylight-saving state, which isn't a value
    // we can index. The projection keeps the scan cheap; if this ever becomes
    // the bottleneck, store a UTC send-minute alongside the zone and index it.
    // `notificationsEnabled` is part of the query, not a later filter: an
    // unsubscribed account should never even be considered.
    const allUsers = await User.find(
      { notificationsEnabled: { $ne: false } },
      "name email timeZone reminderHour unsubscribeToken"
    ).lean();

    const candidates = usersDueNow(allUsers, now, force);

    if (candidates.length === 0) {
      console.log("🕘 No users are in their reminder hour right now.");
      return { ...status, message: "No users in their reminder hour." };
    }

    // One query for every candidate's birthdays, rather than one query each.
    const birthdays = await Birthday.find(
      { userId: { $in: candidates.map((user) => user._id) } },
      "userId name birthdate notifyBeforeDays lastNotifiedOn"
    ).lean();

    const byUser = new Map();
    for (const birthday of birthdays) {
      const key = String(birthday.userId);
      if (!byUser.has(key)) byUser.set(key, []);
      byUser.get(key).push(birthday);
    }

    for (const user of candidates) {
      // Each user's own midnight. A birthday "today" in Auckland is not the
      // same calendar day as "today" in Los Angeles, and the whole point of
      // this job is to be right about which day it is for the person reading.
      const todayUTC = startOfZonedDayUTC(now, user.timeZone);
      const todayKey = dateKey(todayUTC);

      const reminders = dueBirthdaysFor(
        byUser.get(String(user._id)) ?? [],
        todayUTC,
        todayKey,
        force
      );

      if (reminders.length === 0) continue;

      // Claim these birthdays before sending, in one conditional write. Two
      // overlapping runs — a scheduler retry after a timeout, say — would
      // otherwise both read "not sent yet" and both email. Whichever run wins
      // the write sends; the other sees nothing left to claim and stands down.
      let claimed = reminders;
      if (!force) {
        const ids = reminders.map((r) => r.id);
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
        claimed = reminders.filter((r) => mineIds.has(String(r.id)));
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
          // Mail clients surface this as a one-click "Unsubscribe" button next
          // to the sender. Offering it is what keeps people from reaching for
          // "Report spam" instead, which is what actually destroys deliverability.
          unsubscribeUrl: unsubscribeUrl(user),
        });

        await User.updateOne(
          { _id: user._id },
          { $set: { reminderSentOn: todayKey } }
        );

        const local = zonedDateAndHour(now, user.timeZone);
        console.log(
          `👍 Sent to ${user.email} — ${local.date} ${String(local.hour).padStart(2, "0")}:00 ${user.timeZone || "UTC"}.`
        );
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
