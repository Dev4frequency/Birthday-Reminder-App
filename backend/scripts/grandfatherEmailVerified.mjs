/**
 * Marks accounts that existed *before* email confirmation did as confirmed.
 *
 * Without this, adding `emailVerified` turned reminders off for everybody.
 * The field defaults to `false` and the reminder job now requires `true`
 * (`jobs/cronJob.js`), so every account created before the field existed went
 * silently dark — no error, no log, no bounce, just nobody ever hearing about
 * a birthday again. That is the worst failure this product has, and it arrives
 * with no symptom at all.
 *
 * ## Why grandfathering is the right answer here, and when it is not
 *
 * It is not free. An address squatted before confirmation existed keeps its
 * claim, which is exactly the hole the feature was built to close. The trade
 * is only worth making because these accounts pre-date the rule: they were
 * created under a system that never offered them a way to confirm, so holding
 * them to it punishes the honest majority for a risk that applies to a few.
 *
 * So the cutoff is explicit and the default is conservative:
 *
 *   - Only accounts created **before** `--before` are touched. Anything
 *     created after confirmation shipped must confirm like everyone else.
 *   - Accounts that already have the field — `true` or `false` — are left
 *     alone. A `false` written since the feature shipped is a real decision.
 *
 * An app with a large user base should prefer a confirmation campaign to this.
 * For one that has not launched, this is the honest migration.
 *
 * ## Usage
 *
 *   node scripts/grandfatherEmailVerified.mjs                    # show me
 *   node scripts/grandfatherEmailVerified.mjs --apply            # do it
 *   node scripts/grandfatherEmailVerified.mjs --before 2026-12-31 --apply
 *
 * Dry run by default. Safe to run twice: the second pass matches nothing.
 */
import dotenv from "dotenv";
dotenv.config();

import mongoose from "mongoose";
import User from "../models/User.js";

const APPLY = process.argv.includes("--apply");

/** The day email confirmation shipped. Everything older pre-dates the rule. */
const DEFAULT_CUTOFF = "2026-12-31";

const cutoffArg = process.argv.indexOf("--before");
const cutoff = new Date(
  cutoffArg !== -1 ? process.argv[cutoffArg + 1] : DEFAULT_CUTOFF
);

const main = async () => {
  if (!process.env.MONGO_URL) {
    console.error("MONGO_URL is not set.");
    process.exit(1);
  }
  if (Number.isNaN(cutoff.getTime())) {
    console.error("--before needs a date, e.g. 2026-12-31");
    process.exit(1);
  }

  await mongoose.connect(process.env.MONGO_URL, { autoIndex: false });
  console.log(
    APPLY
      ? "MODE: APPLY — changes will be written"
      : "MODE: dry run — nothing will be changed"
  );
  console.log(`cutoff: accounts created before ${cutoff.toISOString()}\n`);

  // `$exists: false` only. An account whose field is explicitly `false` was
  // created after the rule and has been asked to confirm; overriding that
  // would hand back the very claim the feature takes away.
  const filter = {
    emailVerified: { $exists: false },
    createdAt: { $lt: cutoff },
  };

  const candidates = await User.find(filter, "email createdAt").lean();
  console.log(`accounts predating the field: ${candidates.length}`);
  candidates
    .slice(0, 10)
    .forEach((u) =>
      console.log(`   ${u.email}  created ${u.createdAt?.toISOString().slice(0, 10)}`)
    );
  if (candidates.length > 10) console.log(`   …and ${candidates.length - 10} more`);

  if (candidates.length && APPLY) {
    const result = await User.updateMany(filter, {
      $set: { emailVerified: true },
    });
    console.log(`\n  marked ${result.modifiedCount} as confirmed`);
  }

  // Report the state the reminder job will actually see, which is the only
  // number that matters here.
  const mailable = await User.countDocuments({
    notificationsEnabled: { $ne: false },
    emailVerified: true,
  });
  const withReminders = await User.countDocuments({
    notificationsEnabled: { $ne: false },
  });
  console.log(
    `\nthe reminder job can now reach ${mailable} of ${withReminders} accounts that want mail`
  );
  if (mailable === 0 && withReminders > 0) {
    console.log("  ⚠️  zero — nobody will receive a reminder.");
  }

  await mongoose.disconnect();
};

main().catch(async (error) => {
  console.error("\nFAILED:", error.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
