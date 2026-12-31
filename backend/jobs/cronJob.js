// jobs/cronJob.js
import { randomBytes } from "node:crypto";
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
  normaliseReminderHour,
  startOfZonedDayUTC,
  zonedDateAndHour,
} from "../utils/timezone.js";

dotenv.config();

/**
 * How many users to email at once. SMTP round trips dominate the run — about
 * 2.5 seconds each — so sending strictly in sequence put six emails past a
 * serverless function's lifetime. Kept small because a shared mailbox will
 * throttle or disconnect if pushed harder.
 */
const SEND_CONCURRENCY = Number(process.env.REMINDER_CONCURRENCY) || 5;

/**
 * Stop starting new sends after this long and leave the rest for the next run.
 *
 * A run that is killed by the platform mid-loop is the dangerous case: the
 * birthdays it had already claimed stay marked as notified, and no email ever
 * arrives. Finishing early and on purpose is always better, and safe now that
 * the hour gate is a window rather than a single instant.
 */
const JOB_TIME_BUDGET_MS = Number(process.env.REMINDER_BUDGET_MS) || 45_000;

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
 * The users whose local day has reached their reminder hour and who may still
 * be owed an email today.
 *
 * This is a **window**, not an exact match. Requiring `localHour === reminderHour`
 * meant each user had exactly one chance per day, and anything that took that
 * one chance away lost the reminder permanently — the reminder day passes and
 * the next run no longer considers it due. Three ordinary events did that:
 *
 *   - a missed run. A deploy, a cold start, or two minutes of downtime at the
 *     top of the hour. Vercel Cron does not backfill a skipped invocation.
 *   - daylight saving. On a spring-forward day the skipped local hour never
 *     happens at all: 2am does not exist in New York on 14 March 2027, nor 1am
 *     in London on 28 March. A user set to that hour simply never matched.
 *   - a birthday added, or a timezone changed, after the hour had passed.
 *
 * With `>=`, a user missed at 09:00 is picked up at 10:00 instead. Nothing is
 * sent twice, because every birthday carries its own `lastNotifiedOn` ledger
 * and a second run finds nothing left to claim.
 */
export const usersDueNow = (users, instant, force) =>
  users.filter((user) => {
    if (force) return true;
    const { hour } = zonedDateAndHour(instant, user.timeZone);
    return hour >= normaliseReminderHour(user.reminderHour);
  });

const describeLeadTime = (daysBefore) => {
  if (daysBefore <= 0) return "is <strong>today</strong>!";
  if (daysBefore === 1) return "is <strong>tomorrow</strong>!";
  return `is in <strong>${daysBefore} days</strong>!`;
};

/**
 * Null when we have no token to put in it.
 *
 * `unsubscribeToken` has a function default, and Mongoose applies defaults on
 * document creation — but this job reads users with `.lean()`, which skips
 * hydration entirely. Every account created before the field existed therefore
 * yielded `undefined`, and the footer link and `List-Unsubscribe` header both
 * went out pointing at `/api/users/unsubscribe/undefined`. Clicking it matched
 * nothing and returned the "that link didn't work" page, so the opt-out was
 * dead for precisely the long-standing users most likely to want it.
 *
 * `backfillUnsubscribeTokens` below repairs those rows; this guard means that
 * even if one slips through, we omit the link rather than mail a broken one.
 */
const unsubscribeUrl = (user) =>
  user.unsubscribeToken
    ? `${apiBaseUrl()}/api/users/unsubscribe/${user.unsubscribeToken}`
    : null;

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
                                ${
                                  unsubscribeUrl(user)
                                    ? `<p style="margin: 5px 0 0 0;"><a href="${unsubscribeUrl(
                                        user
                                      )}" style="color: #888;">Unsubscribe from birthday reminders</a></p>`
                                    : ""
                                }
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
/**
 * Give every account that predates the field a real unsubscribe token.
 *
 * Done here rather than as a one-off script so it heals itself on any
 * deployment, including ones restored from an older dump. Each row gets its
 * own random value — a shared one would let any recipient unsubscribe
 * everybody.
 */
const backfillUnsubscribeTokens = async () => {
  const stale = await User.find(
    { $or: [{ unsubscribeToken: { $exists: false } }, { unsubscribeToken: null }] },
    "_id"
  ).lean();

  if (stale.length === 0) return;

  await User.bulkWrite(
    stale.map(({ _id }) => ({
      updateOne: {
        filter: { _id },
        update: { $set: { unsubscribeToken: randomBytes(32).toString("hex") } },
      },
    }))
  );

  console.log(`🔑 Issued unsubscribe tokens to ${stale.length} older account(s).`);
};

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
    // Users the time budget pushed to the next run. Reported so a monitor can
    // tell "nothing was due" apart from "we ran out of time", which look
    // identical in a sent/failed count alone.
    deferred: 0,
  };

  try {
    await connectDB();
    console.log("🗄️ Database connected for cron job.");

    await backfillUnsubscribeTokens();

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
    //
    // The hour has to be worked out in JS because "has it reached 9am where
    // they live" depends on the zone's current daylight-saving state, which is
    // not a value we can index.
    //
    // `+unsubscribeToken` is required, not decorative: the field is
    // `select: false` on the model because it is a credential, so this is the
    // one place in the codebase that opts into reading it — to put the
    // unsubscribe link in the email it belongs in.
    //
    // `emailVerified` is part of the query for a reason beyond tidiness.
    // Anyone could previously sign up as someone else's address, and this job
    // would then post that stranger's inbox a reminder they never asked for —
    // from our one sending account, which is how a domain's reputation is lost.
    // An address nobody has confirmed gets no mail.
    const allUsers = await User.find(
      { notificationsEnabled: { $ne: false }, emailVerified: true },
      "name email timeZone reminderHour +unsubscribeToken"
    ).lean();

    const candidates = usersDueNow(allUsers, now, force);

    if (candidates.length === 0) {
      console.log("🕘 No users have reached their reminder hour yet.");
      return { ...status, message: "No users due right now." };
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

    /** Everything one user needs, or null when they are owed nothing. */
    const prepare = (user) => {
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
      return reminders.length ? { user, todayKey, reminders } : null;
    };

    /**
     * Claim one user's due birthdays, send, and record the result.
     *
     * Claiming is per birthday with `findOneAndUpdate`, because that is the
     * only form that reports *which* documents this run actually won.
     * `updateMany` returns a count, so the previous code re-read by
     * `lastNotifiedOn: todayKey` and swept up birthdays a *different*
     * overlapping run had just claimed — then emailed about them too, and on
     * failure rolled back a delivery that run had already completed.
     *
     * The claim is a short-lived lock written before the send and cleared if
     * the send fails, so an overlapping run stands down rather than
     * duplicating, and a transient SMTP error leaves the birthday eligible for
     * the next hourly run instead of marking it delivered.
     */
    const processUser = async ({ user, todayKey, reminders }) => {
      let claimed = reminders;

      if (!force) {
        const won = [];
        for (const reminder of reminders) {
          // `returnDocument: "before"` and the projection together are what
          // make the rollback below possible: the value being overwritten is
          // only knowable here, at the moment it is overwritten.
          const document = await Birthday.findOneAndUpdate(
            { _id: reminder.id, lastNotifiedOn: { $ne: todayKey } },
            { $set: { lastNotifiedOn: todayKey } },
            {
              returnDocument: "before",
              projection: { _id: 1, lastNotifiedOn: 1 },
            }
          );
          if (document) {
            won.push({ ...reminder, previousNotifiedOn: document.lastNotifiedOn ?? null });
          }
        }
        claimed = won;
      }

      if (claimed.length === 0) {
        console.log(`⏭️  ${user._id} already notified today; skipping.`);
        status.skipped++;
        return;
      }

      try {
        await sendMail({
          to: user.email,
          subject: `🎉 You have ${claimed.length} birthday reminder(s) today!`,
          html: buildEmailHtml(user, claimed),
          // Mail clients surface this as a one-click "Unsubscribe" button next
          // to the sender. Offering it is what keeps people from reaching for
          // "Report spam" instead, which is what actually destroys deliverability.
          ...(user.unsubscribeToken
            ? { unsubscribeUrl: unsubscribeUrl(user) }
            : {}),
        });
      } catch (emailError) {
        console.error(
          `❌ Failed to send email to ${user._id}:`,
          emailError.message
        );

        // Release only what this run claimed, and only if it still holds it,
        // so a later run retries today rather than recording a delivery that
        // never happened.
        //
        // Each row is restored to the value this run replaced, not to `null`.
        // Writing `null` was a quiet data loss: `lastNotifiedOn` is the record
        // of when this birthday was last announced, so a send that failed today
        // erased the fact that one succeeded last year — and the proof of it
        // was gone precisely when something had already gone wrong. Different
        // rows carry different previous values, so this is a bulkWrite rather
        // than one updateMany.
        if (!force) {
          await Birthday.bulkWrite(
            claimed.map((reminder) => ({
              updateOne: {
                filter: { _id: reminder.id, lastNotifiedOn: todayKey },
                update: {
                  $set: { lastNotifiedOn: reminder.previousNotifiedOn ?? null },
                },
              },
            })),
            { ordered: false }
          ).catch((rollbackError) =>
            console.error(
              "❌ Could not release the reminder claim:",
              rollbackError.message
            )
          );
        }

        status.failed++;
        return;
      }

      // The mail is gone. Nothing after this point may be treated as a send
      // failure: `reminderSentOn` is informational, and letting a database
      // hiccup here roll back the claim would re-send an email that already
      // arrived.
      try {
        await User.updateOne(
          { _id: user._id },
          { $set: { reminderSentOn: todayKey } }
        );
      } catch (bookkeepingError) {
        console.error(
          "⚠️ Sent, but could not update reminderSentOn:",
          bookkeepingError.message
        );
      }

      const local = zonedDateAndHour(now, user.timeZone);
      console.log(
        `👍 Sent to ${user._id} — ${local.date} ${String(local.hour).padStart(2, "0")}:00 ${user.timeZone || "UTC"}.`
      );
      status.sent++;
    };

    const work = candidates.map(prepare).filter(Boolean);

    if (work.length === 0) {
      console.log("📭 Nothing due for anyone right now.");
      return { ...status, message: "No reminders due." };
    }

    // Sent a few at a time, with a wall-clock budget. One SMTP round trip is
    // roughly 2.5 seconds, so sending strictly in sequence inside the request
    // meant six emails took sixteen seconds — past a serverless function's
    // limit, after which the process is killed mid-loop and every birthday it
    // had already claimed is marked delivered without an email ever being sent.
    // Bounded concurrency keeps the provider happy; the budget means the run
    // ends on its own terms and the rest are picked up by the next one, which
    // the `>=` window above now guarantees will happen.
    const deadline = Date.now() + JOB_TIME_BUDGET_MS;
    let index = 0;

    const worker = async () => {
      while (index < work.length) {
        if (Date.now() > deadline) {
          status.deferred = work.length - index;
          index = work.length;
          return;
        }
        const item = work[index++];
        // Isolated per user: one failed claim or send must not abandon
        // everybody queued behind it.
        try {
          await processUser(item);
        } catch (error) {
          console.error(`❌ Error processing ${item.user._id}:`, error.message);
          status.failed++;
        }
      }
    };

    await Promise.all(
      Array.from({ length: Math.min(SEND_CONCURRENCY, work.length) }, worker)
    );

    if (status.deferred) {
      console.log(
        `⏳ ${status.deferred} user(s) deferred to the next run (time budget reached).`
      );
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
